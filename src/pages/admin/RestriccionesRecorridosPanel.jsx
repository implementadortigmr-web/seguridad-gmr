import { useState } from 'react';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { Save, X } from 'lucide-react';
import { db } from '../../services/firebase';
import { useFirestoreCollectionState } from '../../hooks/useFirestoreCollection';
import { useFeedback } from '../../context/FeedbackContext';
import { COLECCION_RESTRICCIONES_RECORRIDOS, idDispositivoValido, idsPropiedadesRecorridos } from '../../../shared/restriccionRecorridosDispositivo';
import './restriccionesRecorridos.css';

const INITIAL = { deviceId: '', nombre: '', activo: true, propiedadesIds: [] };

export default function RestriccionesRecorridosPanel({ userId, propiedades }) {
  const feedback = useFeedback();
  const { items, loading, error } = useFirestoreCollectionState(COLECCION_RESTRICCIONES_RECORRIDOS, 'nombre');
  const [form, setForm] = useState(INITIAL);
  const [editing, setEditing] = useState('');
  const [saving, setSaving] = useState(false);
  const activeProperties = propiedades.filter(p => p.activo === true);
  const propertyName = id => propiedades.find(p => p.id === id)?.nombre || id;
  const reset = () => { setForm(INITIAL); setEditing(''); };

  function edit(item) {
    setEditing(item.id);
    setForm({ deviceId: item.id, nombre: item.nombre || '', activo: item.activo === true, propiedadesIds: idsPropiedadesRecorridos(item.propiedadesIds) });
  }

  function toggle(id) {
    setForm(prev => ({ ...prev, propiedadesIds: prev.propiedadesIds.includes(id) ? prev.propiedadesIds.filter(p => p !== id) : [...prev.propiedadesIds, id] }));
  }

  async function save(event) {
    event.preventDefault();
    if (saving || loading || error) return;
    const deviceId = form.deviceId.trim();
    const nombre = form.nombre.trim();
    const propiedadesIds = idsPropiedadesRecorridos(form.propiedadesIds).filter(id => activeProperties.some(p => p.id === id));
    if (!idDispositivoValido(deviceId) || !nombre) return feedback.warning('Captura el ID exacto que muestra la APK y un nombre para identificar el celular.');
    if (form.activo && !propiedadesIds.length) return feedback.warning('Selecciona al menos una propiedad activa para habilitar el filtro.');
    if (!editing && items.some(item => item.id === deviceId)) return feedback.warning('Este celular ya está configurado. Usa Editar en el listado.');
    setSaving(true);
    try {
      const accepted = await feedback.confirm({ type: 'warning', title: form.activo ? 'Activar filtro de propiedades' : 'Desactivar filtro de propiedades', message: form.activo ? `El celular ${nombre} solo permitirá nuevas operaciones de Recorridos, Asistencia e Incidencias en: ${propiedadesIds.map(propertyName).join(', ')}. Antes de cambiar de propiedad, termina los registros de asistencia y sincroniza los recorridos e incidencias pendientes.` : `El celular ${nombre} volverá a utilizar las propiedades permitidas por el usuario.`, confirmText: 'Guardar' });
      if (!accepted) return;
      await setDoc(doc(db, COLECCION_RESTRICCIONES_RECORRIDOS, deviceId), { nombre, activo: form.activo, propiedadesIds, actualizadoEn: serverTimestamp(), actualizadoPor: userId });
      reset();
      feedback.success('Configuración del celular guardada. Actualiza la APK de pruebas con conexión a internet.');
    } catch (err) {
      console.error('Error guardando restriccion de propiedades:', err);
      feedback.error('No se pudo guardar la configuración. Verifica conexión y reglas de Firestore.');
    } finally { setSaving(false); }
  }

  return <section className="device-route-panel">
    <h2>Propiedades permitidas por dispositivo</h2>
    <p className="muted admin-intro">Piloto: el filtro limita Recorridos, Asistencia por QR e Incidencias en los celulares con la APK nueva. No otorga permisos adicionales al usuario.</p>
    <form className="catalog-form wide users-form device-route-form" onSubmit={save}>
      <div><label className="field-label" htmlFor="pilot-device-id">ID del celular (desde la APK)</label><input id="pilot-device-id" className="text-input" value={form.deviceId} onChange={e => setForm(prev => ({ ...prev, deviceId: e.target.value }))} disabled={Boolean(editing) || saving} placeholder="Pega el ID exacto" required maxLength={128} /></div>
      <div><label className="field-label" htmlFor="pilot-device-name">Nombre del celular</label><input id="pilot-device-name" className="text-input" value={form.nombre} onChange={e => setForm(prev => ({ ...prev, nombre: e.target.value }))} placeholder="Celular de pruebas HRM" required maxLength={120} disabled={saving} /></div>
      <label className="checkbox-card form-full"><input type="checkbox" checked={form.activo} onChange={e => setForm(prev => ({ ...prev, activo: e.target.checked }))} disabled={saving} /><span><strong>Restringir propiedades de este celular</strong><small>Desmarca para volver al funcionamiento habitual.</small></span></label>
      <div className="form-full"><span className="field-label">Propiedades permitidas</span><div className="checkbox-grid">
        {activeProperties.map(property => <label key={property.id} className="checkbox-card"><input type="checkbox" checked={form.propiedadesIds.includes(property.id)} onChange={() => toggle(property.id)} disabled={!form.activo || saving} /><span><strong>{property.nombre}</strong><small>{property.codigo || property.id}</small></span></label>)}
        {!activeProperties.length && <p className="muted">No hay propiedades activas disponibles.</p>}
      </div></div>
      <div className="form-actions form-full"><button className="primary-button" type="submit" disabled={saving || loading || Boolean(error)}><Save size={17} />{saving ? 'Guardando...' : editing ? 'Guardar cambios' : 'Guardar configuración'}</button>{editing && <button className="secondary-button" type="button" onClick={reset} disabled={saving}><X size={17}/>Cancelar</button>}</div>
    </form>
    {error ? <p role="alert">No se pudo cargar el catálogo de prueba. Comprueba la conexión y publica las reglas nuevas antes de usarlo.</p> : loading ? <p>Cargando celulares configurados...</p> : items.length ? <div className="device-route-table-wrap"><table className="device-route-table"><thead><tr><th>Celular</th><th>ID</th><th>Propiedades</th><th>Filtro</th><th>Acción</th></tr></thead><tbody>{items.map(item => <tr key={item.id}><td>{item.nombre}</td><td className="device-route-id">{item.id}</td><td>{item.activo ? idsPropiedadesRecorridos(item.propiedadesIds).map(propertyName).join(', ') || 'Sin propiedades' : 'Permisos del usuario'}</td><td>{item.activo ? 'Activo' : 'Desactivado'}</td><td><button className="mini-button" type="button" disabled={saving} onClick={() => edit(item)}>Editar</button></td></tr>)}</tbody></table></div> : <p className="muted">Todavía no hay celulares con configuración de prueba.</p>}
  </section>;
}
