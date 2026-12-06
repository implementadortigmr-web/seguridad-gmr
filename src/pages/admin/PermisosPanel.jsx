import { useEffect, useMemo, useState } from 'react';
import { RotateCcw, Save, ShieldCheck, UserRoundCog } from 'lucide-react';
import { useFeedback } from '../../context/FeedbackContext';
import './permisosFlexibles.css';
import {
  CATALOGO_PERMISOS,
  identificarPerfilAcceso,
  permisosEfectivos,
  puedeSolicitarRequisicion,
  puedeAutorizarRequisicion,
  permisosPerfil,
  permisosAsignablesParaRol,
  PERMISOS_APK,
  PERMISOS,
  PERFILES_ACCESO,
} from '../../../shared/perfilesAcceso';
import { actualizarPermisosUsuario } from '../../services/personasAdminService';

function nombrePerfil(user) {
  const value = identificarPerfilAcceso(user);
  return PERFILES_ACCESO.find((item) => item.value === value)?.label || user?.rol || 'Sin perfil';
}

export default function PermisosPanel({ usuarios = [], setMessage }) {
  const feedback = useFeedback();
  const [selectedId, setSelectedId] = useState('');
  const [draft, setDraft] = useState([]);
  const [busy, setBusy] = useState(false);
  const [localMessage, setLocalMessage] = useState('');
  const [search, setSearch] = useState('');

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (Array.isArray(usuarios) ? usuarios : [])
      .filter((user) => !q || [user.nombre, user.correo, user.usuario, user.rol].some((value) => String(value || '').toLowerCase().includes(q)))
      .sort((a, b) => String(a.nombre || '').localeCompare(String(b.nombre || ''), 'es'));
  }, [usuarios, search]);

  const selected = useMemo(() => rows.find((user) => user.id === selectedId) || (usuarios || []).find((user) => user.id === selectedId) || null, [rows, usuarios, selectedId]);
  const perfil = selected ? identificarPerfilAcceso(selected) : '';
  const admin = selected?.rol === 'administrador';
  const base = useMemo(() => permisosPerfil(perfil), [perfil]);
  const extras = draft.filter(p => !base.includes(p)).length;
  const asignables = useMemo(() => permisosAsignablesParaRol(selected?.rol), [selected?.rol]);

  useEffect(() => {
    if (!selected) {
      setDraft([]);
      return;
    }
    const actuales = permisosEfectivos(selected);
    // Los accesos de compatibilidad que antes eran implícitos se muestran
    // marcados para que el primer guardado no los retire por accidente.
    if (selected.rol !== 'administrador') {
      if (puedeSolicitarRequisicion(selected)) actuales.push(PERMISOS.SOLICITAR_PERSONAL);
      if (puedeAutorizarRequisicion(selected)) actuales.push(PERMISOS.AUTORIZAR_REQUISICIONES_PERSONAL);
    }
    setDraft([...new Set(actuales)]);
    setLocalMessage('');
  }, [selected]);

  const grupos = useMemo(() => {
    const map = new Map();
    CATALOGO_PERMISOS
      .forEach((permiso) => {
        const list = map.get(permiso.grupo) || [];
        list.push(permiso);
        map.set(permiso.grupo, list);
      });
    return [...map.entries()];
  }, []);

  function toggle(value) {
    if (admin || busy || !asignables.includes(value)) return;
    setDraft((current) => current.includes(value) ? current.filter((item) => item !== value) : [...current, value]);
  }

  function resetPreset() {
    if (!selected || admin) return;
    setDraft(permisosPerfil(perfil));
    setLocalMessage('Se restauraron los permisos base del perfil. Guarda para aplicar el cambio.');
  }

  async function save() {
    if (!selected || admin || busy) return;
    if (draft.includes(PERMISOS.RESOLVER_TURNOS_EVENTUALES) && !draft.includes(PERMISOS.REPORTES_EVENTUALES)) {
      feedback.warning('Para revisar o corregir jornadas desde el portal, habilita también Reporte semanal de Eventuales y pagos.');
      return;
    }
    const ok = await feedback.confirm({ title: 'Guardar permisos del usuario', message: `Se guardarán ${draft.length} permisos para ${selected.nombre || selected.correo}.`, details: `${extras} permisos adicionales al perfil base. No se cambiarán sus propiedades ni su perfil.`, confirmText: 'Guardar permisos' });
    if (!ok) return;
    setBusy(true);
    setLocalMessage('');
    setMessage?.('');
    try {
      await actualizarPermisosUsuario({ uid: selected.id, permisosSistema: draft });
      setLocalMessage('Permisos guardados. Pide al usuario cerrar sesión y volver a ingresar con conexión.');
      feedback.success('Permisos del usuario actualizados correctamente.');
    } catch (error) {
      setLocalMessage(error?.message || 'No fue posible guardar los permisos.');
      feedback.error(error?.message || 'No fue posible guardar los permisos.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="permission-editor">
      <div className="catalog-toolbar">
        <div>
          <h2>Permisos</h2>
          <p className="muted admin-intro">
            El perfil define los accesos iniciales. Selecciona un usuario y agrega o retira permisos de cualquier grupo sin cambiar su perfil ni sus propiedades.
          </p>
        </div>
      </div>

      {localMessage && <p className="muted" role="status">{localMessage}</p>}

      <div className="permission-editor-layout">
        <aside className="permission-users-card">
          <label className="field-label">
            Buscar usuario
            <input className="text-input" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Nombre, correo o rol..." />
          </label>
          <div className="permission-user-list">
            {rows.map((user) => (
              <button key={user.id} type="button" className={selectedId === user.id ? 'active' : ''} onClick={() => setSelectedId(user.id)}>
                <span>{user.nombre || user.correo}</span>
                <small>{nombrePerfil(user)}</small>
              </button>
            ))}
            {!rows.length && <div className="empty-state">No hay usuarios con ese filtro.</div>}
          </div>
        </aside>

        <div className="permission-detail-card">
          {!selected ? (
            <div className="permission-empty"><UserRoundCog size={38} /><h3>Selecciona un usuario</h3><p>Podrás agregar o quitar permisos sin cambiar su propiedad asignada.</p></div>
          ) : (
            <>
              <div className="permission-user-header">
                <div>
                  <span className="eyebrow">{nombrePerfil(selected)}</span>
                  <h3>{selected.nombre || selected.correo}</h3>
                  <p>{selected.correo || selected.usuario || ''}</p>
                </div>
                <ShieldCheck size={30} />
              </div>

              {admin ? <div className="permission-admin-note">El Administrador conserva acceso total y no se puede restringir desde este panel.</div> : <>
                <div className="permission-flex-summary"><strong>{draft.length} de {CATALOGO_PERMISOS.length} permisos activos</strong><span>{extras} adicionales al perfil</span></div>
                <p className="permission-flex-note">Los permisos de Portal y APK se eligen por separado. Las propiedades asignadas al usuario y al dispositivo no se amplían. Usuarios, permisos, dispositivos y catálogos generales siguen siendo exclusivos del Administrador.</p>
              </>}

              <div className="permission-groups">
                {grupos.map(([grupo, permisos]) => (
                  <section key={grupo} className="permission-group-card">
                    <h4>{grupo} <small>{permisos.filter(p => admin || draft.includes(p.value)).length}/{permisos.length}</small></h4>
                    <div className="permission-check-grid">
                      {permisos.map((permiso) => {
                        const checked = admin || draft.includes(permiso.value) || draft.includes('*');
                        return (
                          <label key={permiso.value} className={`permission-check ${checked ? 'checked' : ''}`}>
                            <input type="checkbox" checked={checked} disabled={admin || busy || !asignables.includes(permiso.value)} onChange={() => toggle(permiso.value)} />
                            <span className="permission-flex-label"><span>{permiso.label}</span><small>{!admin && !asignables.includes(permiso.value) ? 'Restringido por perfil' : admin || base.includes(permiso.value) ? 'Del perfil base' : checked ? 'Permiso adicional' : PERMISOS_APK.includes(permiso.value) ? 'Disponible · APK' : 'Disponible · Portal'}</small></span>
                          </label>
                        );
                      })}
                    </div>
                  </section>
                ))}
              </div>

              {!admin && (
                <div className="permission-actions">
                  <button type="button" className="secondary-button" onClick={resetPreset} disabled={busy}><RotateCcw size={16} />Restablecer perfil</button>
                  <button type="button" className="primary-button" onClick={save} disabled={busy}><Save size={16} />{busy ? 'Guardando...' : 'Guardar permisos'}</button>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </section>
  );
}
