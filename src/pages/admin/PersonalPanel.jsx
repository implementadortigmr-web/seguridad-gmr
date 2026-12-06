import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Edit3, Plus, QrCode, RefreshCw, Save, Search, Trash2, UserPlus } from 'lucide-react';
import { QRCodeCanvas } from 'qrcode.react';
import CatalogTable from '../../components/CatalogTable';
import FormModal from '../../components/admin/FormModal';
import DataLoadingState from '../../components/DataLoadingState';
import EventualesTools from './EventualesTools';
import { useAuth } from '../../context/AuthContext';
import { useFeedback } from '../../context/FeedbackContext';
import { puedeVerPropiedad } from '../../../shared/asistenciaDomain';
import { puedeCapturarIdentificacion } from '../../../shared/perfilesAcceso.js';
import './personalCatalogo.css';
import { consultarFotoPersonalEventual } from '../../services/eventualesRegistroService';
import {
  guardarPersonal,
  buscarEventualExistente,
  vincularEventualPropiedades,
  eliminarEventual,
  listarPersonalPorTipo,
  listarPuestos,
} from '../../services/personasAdminService';

const EVENTUAL_EMPTY = {
  nombre: '',
  telefono: '',
  propiedadesPermitidas: [],
  area: '',
  puestoId: '',
  tarifaPersonalizada: '',
  encargadoNombre: '',
  grupoNombre: '',
  activo: true,
};

const PRACTICANTE_EMPTY = {
  nombre: '',
  telefono: '',
  propiedadesPermitidas: [],
  school: '',
  career: '',
  area: '',
  supervisor: '',
  startDate: '',
  endDate: '',
  targetHours: '',
  initialAccumulatedHours: '0',
  activo: true,
};

function normalizar(valor = '') {
  return String(valor || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .replace(/\s+/g, ' ')
    .toUpperCase();
}

function esMexico(propiedad) {
  const texto = `${propiedad?.codigo || ''} ${propiedad?.nombre || ''}`;
  return normalizar(texto).includes('MEXICO');
}

function propiedadesDePersona(item) {
  if (Array.isArray(item?.propiedadesPermitidas) && item.propiedadesPermitidas.length) {
    return item.propiedadesPermitidas;
  }
  return item?.propiedadId ? [item.propiedadId] : [];
}

export default function PersonalPanel({ propiedades = [], setMessage, defaultTab = 'eventual', onAbrirExpediente }) {
  const { profile } = useAuth();
  const feedback = useFeedback();
  const esAdmin = profile?.rol === 'administrador';
  const [tab, setTab] = useState(defaultTab);
  const [rows, setRows] = useState([]);
  const [puestos, setPuestos] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState('');
  const [propertyFilter, setPropertyFilter] = useState('');
  const [jobFilter, setJobFilter] = useState('');
  const [stateFilter, setStateFilter] = useState('');
  const [pageSize, setPageSize] = useState(25);
  const [page, setPage] = useState(1);
  const [lookup, setLookup] = useState(null);
  const [lookupBusy, setLookupBusy] = useState(false);
  const lookupSeq = useRef(0);
  const loadSeq = useRef(0);
  const [open, setOpen] = useState(false);
  const [capturarDespues, setCapturarDespues] = useState(false);
  const [editingId, setEditingId] = useState('');
  const [originalProperties, setOriginalProperties] = useState([]);
  const [form, setForm] = useState(EVENTUAL_EMPTY);
  const [qrPerson, setQrPerson] = useState(null);
  const [qrFoto, setQrFoto] = useState('');
  const qrRef = useRef(null);

  const activeProperties = useMemo(
    () => (Array.isArray(propiedades) ? propiedades : []).filter((p) => p.activo === true),
    [propiedades]
  );

  const selectableProperties = useMemo(
    () => activeProperties.filter((p) => !esMexico(p) && puedeVerPropiedad(profile, p.id)),
    [activeProperties, profile]
  );

  const activeJobs = useMemo(
    () => puestos.filter((p) => p.activo !== false),
    [puestos]
  );

  const selectedJob = useMemo(
    () => activeJobs.find((p) => p.id === form.puestoId) || null,
    [activeJobs, form.puestoId]
  );

  const filtered = useMemo(() => {
    const q = normalizar(search);
    return rows.filter((item) => {
      const properties = propiedadesDePersona(item);
      const propertyOk = !propertyFilter || properties.includes(propertyFilter);
      const jobOk = !jobFilter || tab !== 'eventual' || item.puestoId === jobFilter;
      const status = item.eliminado === true ? 'eliminado' : item.activo !== false ? 'activo' : 'inactivo';
      const stateOk = stateFilter ? status === stateFilter : status !== 'eliminado';
      const textOk = !q || [item.nombre, item.telefono, item.clave, item.puestoNombre,
        item.encargadoNombre, item.school, item.career, item.supervisor,
        ...properties, ...(item.propiedadesNombres || [])].some(v => normalizar(v).includes(q));
      return propertyOk && jobOk && stateOk && textOk;
    });
  }, [rows, search, propertyFilter, jobFilter, stateFilter, tab]);

  const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const currentPage = Math.min(page, pages);
  const visibleRows = filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  const jobOptions = useMemo(() => {
    const map = new Map(puestos.map(p => [p.id, p.nombre]));
    rows.forEach(p => { if (p.puestoId && !map.has(p.puestoId)) map.set(p.puestoId, p.puestoNombre || p.puestoId); });
    return [...map.entries()].sort((a,b) => String(a[1]).localeCompare(String(b[1]), 'es'));
  }, [rows, puestos]);

  function clearFilters() { setSearch(''); setPropertyFilter(''); setJobFilter(''); setStateFilter(''); setPage(1); }
  function clearLookup() { lookupSeq.current++; setLookup(null); setLookupBusy(false); }
  function puedeEditarEventual(item) {
    const ids = propiedadesDePersona(item);
    return item.eliminado !== true && (esAdmin || (ids.length > 0 && ids.every(id => puedeVerPropiedad(profile, id))));
  }

  function propertyName(id) {
    return activeProperties.find((p) => p.id === id)?.nombre || id || 'Sin propiedad';
  }

  function propertyNames(item) {
    const ids = propiedadesDePersona(item);
    return ids.length ? ids.map((id, i) => item.propiedadesNombres?.[i] || propertyName(id)).join(', ') : 'Sin propiedades';
  }

  async function load(type = tab) {
    const request = ++loadSeq.current;
    setLoading(true);
    try {
      const peoplePromise = listarPersonalPorTipo(type, '', { catalogoCompleto: true });
      const jobsPromise = type === 'eventual'
        ? (puestos.length ? Promise.resolve(puestos) : listarPuestos())
        : Promise.resolve(puestos);

      const [people, jobs] = await Promise.all([peoplePromise, jobsPromise]);
      if (request !== loadSeq.current) return;
      setRows(people);
      if (type === 'eventual') setPuestos(jobs);
    } catch (e) {
      if (request === loadSeq.current) setMessage?.(e?.message || 'No fue posible cargar personal.');
    } finally {
      if (request === loadSeq.current) setLoading(false);
    }
  }

  useEffect(() => {
    load(tab);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab]);

  function changeTab(next) {
    if (next === tab) return;
    loadSeq.current++;
    setTab(next);
    setRows([]);
    setLoading(true);
    clearFilters();
    clearLookup();
    setEditingId('');
    setOpen(false);
    setForm(next === 'eventual' ? EVENTUAL_EMPTY : PRACTICANTE_EMPTY);
  }

  function nuevo() {
    setCapturarDespues(false);
    clearLookup();
    setEditingId('');
    setForm({ ...(tab === 'eventual' ? EVENTUAL_EMPTY : PRACTICANTE_EMPTY), propiedadesPermitidas: selectableProperties.length === 1 ? [selectableProperties[0].id] : [] });
    setOpen(true);
  }

  function editar(item) {
    clearLookup();
    if (tab === 'eventual' && !puedeEditarEventual(item)) { setMessage?.('La ficha es compartida. Solicita a Administración que edite los datos generales.'); return; }
    setEditingId(item.id);
    setOriginalProperties(propiedadesDePersona(item));
    const properties = tab === 'eventual' ? propiedadesDePersona(item) : propiedadesDePersona(item).filter((id) => selectableProperties.some((p) => p.id === id));

    if (tab === 'eventual') {
      setForm({
        nombre: item.nombre || '',
        telefono: item.telefono || '',
        propiedadesPermitidas: properties,
        area: item.area || '',
        puestoId: item.puestoId || '',
        tarifaPersonalizada: item.tarifaPersonalizada ?? '',
        encargadoNombre: item.encargadoNombre || '',
        grupoNombre: item.grupoNombre || '',
        activo: item.activo !== false,
      });
    } else {
      setForm({
        nombre: item.nombre || '',
        telefono: item.telefono || '',
        propiedadesPermitidas: properties,
        school: item.school || '',
        career: item.career || '',
        area: item.area || '',
        supervisor: item.supervisor || '',
        startDate: item.startDate || '',
        endDate: item.endDate || '',
        targetHours: String(item.targetHours ?? ''),
        initialAccumulatedHours: String(item.initialAccumulatedHours ?? 0),
        activo: item.activo !== false,
      });
    }
    setOpen(true);
  }

  function toggleProperty(id) {
    setForm((current) => {
      const selected = Array.isArray(current.propiedadesPermitidas)
        ? current.propiedadesPermitidas
        : [];
      return {
        ...current,
        propiedadesPermitidas: selected.includes(id)
          ? selected.filter((item) => item !== id)
          : [...selected, id],
      };
    });
  }

  async function buscarCoincidencias(nombre = form.nombre) {
    const normalized = normalizar(nombre);
    if (normalized.length < 3) { setMessage?.('Escribe el nombre completo para buscar.'); return; }
    const seq = ++lookupSeq.current;
    setLookupBusy(true);
    try {
      const result = await buscarEventualExistente(nombre);
      if (seq === lookupSeq.current) setLookup({ nombre: normalized, rows: result?.rows || [], total: result?.total || 0 });
    } catch (e) {
      if (seq === lookupSeq.current) { setLookup(null); setMessage?.(e?.message || 'No fue posible buscar el eventual.'); }
    } finally { if (seq === lookupSeq.current) setLookupBusy(false); }
  }

  async function vincular(item) {
    if (busy || lookupBusy || !item.activo) return;
    if (normalizar(form.nombre) !== normalizar(item.nombre)) { setMessage?.('Busca nuevamente el nombre completo.'); return; }
    if (!form.propiedadesPermitidas?.length) { setMessage?.('Selecciona la propiedad que deseas agregar.'); return; }
    const ids = [...form.propiedadesPermitidas];
    const ok = await feedback.confirm({ title: 'Vincular eventual existente', message: `Confirma que ${item.nombre} es la misma persona. Se agregará acceso a ${ids.map(propertyName).join(', ')} conservando su QR, puesto, tarifa y propiedades anteriores.`, confirmText: 'Confirmar y vincular', type: 'warning' });
    if (!ok) return;
    setBusy(true);
    try {
      const result = await vincularEventualPropiedades({ empleadoId: item.id, nombre: item.nombre, propiedadesPermitidas: ids, confirmaIdentidad: true });
      clearLookup(); setOpen(false); await load('eventual');
      setMessage?.(result?.agregadas?.length ? 'Eventual vinculado correctamente. Conserva su código QR original.' : 'El eventual ya estaba vinculado a las propiedades seleccionadas.');
    } catch (e) { setMessage?.(e?.message || 'No fue posible vincular el eventual.'); }
    finally { setBusy(false); }
  }

  async function cambiarEliminacion(item, accion) {
    if (!esAdmin || busy || item.activo !== false) return;
    const restoring = accion === 'restaurar';
    const ok = await feedback.confirm({ title: restoring ? 'Restaurar eventual' : 'Eliminar eventual del catálogo', message: restoring ? `¿Restaurar la ficha de ${item.nombre}? Quedará inactiva hasta que la actives.` : `¿Eliminar a ${item.nombre} del catálogo operativo? Su QR no permitirá nuevas checadas. Se conservarán sus jornadas, pagos y respaldo histórico.`, confirmText: restoring ? 'Restaurar' : 'Eliminar', type: restoring ? 'warning' : 'danger' });
    if (!ok) return;
    setBusy(true);
    try { await eliminarEventual(item.id, accion); await load('eventual'); setMessage?.(restoring ? 'Eventual restaurado como inactivo.' : 'Eventual eliminado del catálogo. Historial conservado.'); }
    catch(e) { setMessage?.(e?.message || 'No fue posible completar la operación.'); }
    finally { setBusy(false); }
  }

  async function save(event) {
    event.preventDefault();
    if (busy || lookupBusy) return;
    if (tab === 'eventual' && !editingId && lookup?.rows?.length && lookup.nombre === normalizar(form.nombre)) { setMessage?.('Ya existe una ficha con ese nombre. Confirma la identidad y vincúlala en lugar de crear otra.'); return; }

    if (!form.propiedadesPermitidas?.length) {
      setMessage?.('Selecciona al menos una propiedad.');
      return;
    }

    setBusy(true);
    setMessage?.('');

    try {
      const payload = {
        ...form,
        tipo: tab,
        empleadoId: editingId || undefined,
        ...(tab === 'eventual' && editingId ? { propiedadesOriginales: originalProperties } : {}),
      };

      if (tab === 'practicante') {
        payload.targetHours = Number(form.targetHours || 0);
        payload.initialAccumulatedHours = Number(form.initialAccumulatedHours || 0);
      }

      const result = await guardarPersonal(payload);
      const irAExpediente = tab === 'eventual' && !editingId && capturarDespues && puedeCapturarIdentificacion(profile) && result?.empleadoId && onAbrirExpediente; 
      setOpen(false);
      setEditingId('');
      clearLookup();
      if (irAExpediente) {
        onAbrirExpediente({ propiedadId: form.propiedadesPermitidas[0], empleadoId: result.empleadoId });
        return;
      }
      await load(tab);
      setMessage?.(`${tab === 'eventual' ? 'Eventual' : 'Practicante'} guardado correctamente.`);
    } catch (e) {
      setMessage?.(e?.message || 'No fue posible guardar el registro.');
      if (tab === 'eventual' && !editingId && String(e?.code || '').endsWith('already-exists')) await buscarCoincidencias(form.nombre);
    } finally {
      setBusy(false);
    }
  }

  function qrSubtitle(person) {
    if (!person) return '';
    if (person.tipo === 'eventual') return person.puestoNombre || 'Eventual';
    if (person.tipo === 'practicante') {
      return [person.career || 'Practicante', person.area].filter(Boolean).join(' · ');
    }
    return person.area || 'Personal';
  }

  async function abrirCredencial(persona) {
    setQrFoto(''); setQrPerson(persona);
    if (persona.tipo !== 'eventual' || !persona.fotoRostroPath) return;
    try { const result = await consultarFotoPersonalEventual(persona.id); setQrFoto(result.fotoRostro || ''); }
    catch { setQrFoto(''); }
  }

  async function downloadQr() {
    const qrCanvas = qrRef.current?.querySelector('canvas');
    if (!qrCanvas || !qrPerson) return;

    const width = 760;
    const height = 980;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);

    // Encabezado corporativo oscuro para que el logo blanco conserve contraste.
    ctx.fillStyle = '#10283a';
    ctx.fillRect(0, 0, width, 170);

    try {
      const logo = await new Promise((resolve, reject) => {
        const image = new Image();
        image.onload = () => resolve(image);
        image.onerror = reject;
        image.src = '/brand/gmr-logo.png';
      });
      const maxW = 510;
      const maxH = 92;
      const scale = Math.min(maxW / logo.width, maxH / logo.height);
      const drawW = logo.width * scale;
      const drawH = logo.height * scale;
      ctx.drawImage(logo, (width - drawW) / 2, (170 - drawH) / 2, drawW, drawH);
    } catch {
      ctx.fillStyle = '#ffffff';
      ctx.font = '700 28px Arial';
      ctx.textAlign = 'center';
      ctx.fillText('MEXICO REAL CORPORATIVO', width / 2, 96);
    }

    if (qrFoto) {
      try {
        const image = await new Promise((resolve, reject) => {
          const i = new Image(); i.onload = () => resolve(i); i.onerror = reject; i.src = qrFoto;
        });
        ctx.drawImage(image, (width - 150) / 2, 178, 150, 150);
      } catch { /* Descarga QR sin la foto si no puede cargarla */ }
    }
    const qrSize = qrFoto ? 335 : 430;
    ctx.drawImage(qrCanvas, (width - qrSize) / 2, qrFoto ? 335 : 205, qrSize, qrSize);

    ctx.fillStyle = '#112b3c';
    ctx.textAlign = 'center';
    ctx.font = '700 38px Arial';
    const name = String(qrPerson.nombre || 'Personal').toLocaleUpperCase('es-MX').slice(0, 42);
    ctx.fillText(name, width / 2, 700);

    ctx.fillStyle = '#1f5d75';
    ctx.font = '700 28px Arial';
    ctx.fillText(qrSubtitle(qrPerson).slice(0, 48), width / 2, 755);

    ctx.fillStyle = '#697586';
    ctx.font = '500 20px Arial';
    ctx.fillText('Presenta este código para registrar entrada y salida', width / 2, 845);

    const link = document.createElement('a');
    link.download = `${qrPerson.nombre}-credencial-qr.png`.replace(/\s+/g, '_');
    link.href = canvas.toDataURL('image/png');
    link.click();
  }

  const eventualColumns = ['Nombre', 'Propiedades', 'Puesto', 'Encargado', 'Tarifa', 'Estado', 'Acciones'];
  const practColumns = ['Nombre', 'Propiedades', 'Escuela / Carrera', 'Horas objetivo', 'Estado', 'Acciones'];

  return (
    <section>
      <div className="catalog-toolbar">
        <div>
          <h2>Personal</h2>
          <p className="muted">
            RH administra eventuales y practicantes. Estas fichas no crean una cuenta de acceso al sistema.
          </p>
        </div>
        <button type="button" className="primary-button" onClick={nuevo}>
          <Plus size={17} />
          {tab === 'eventual' ? 'Nuevo eventual' : 'Nuevo practicante'}
        </button>
      </div>

      <div className="catalog-segmented-tabs">
        <button
          type="button"
          className={tab === 'eventual' ? 'active' : ''}
          onClick={() => changeTab('eventual')}
        >
          Eventuales
        </button>
        <button
          type="button"
          className={tab === 'practicante' ? 'active' : ''}
          onClick={() => changeTab('practicante')}
        >
          Practicantes
        </button>
      </div>

      {tab === 'eventual' && (
        <EventualesTools
          propiedades={selectableProperties}
          puestos={activeJobs}
          personas={rows}
          onImported={() => load('eventual')}
          setMessage={setMessage}
        />
      )}

      <div className="personal-filters">
        <label className="field-label personal-search">Buscar personal
          <input className="text-input" placeholder="Nombre, teléfono, clave QR, puesto..." value={search} onChange={e => { setSearch(e.target.value); setPage(1); }} />
        </label>
        <label className="field-label">Propiedad
          <select className="text-input" value={propertyFilter} onChange={e => { setPropertyFilter(e.target.value); setPage(1); }}>
            <option value="">Todas las permitidas</option>
            {selectableProperties.map(p => <option key={p.id} value={p.id}>{p.nombre}</option>)}
          </select>
        </label>
        {tab === 'eventual' && <label className="field-label">Puesto
          <select className="text-input" value={jobFilter} onChange={e => { setJobFilter(e.target.value); setPage(1); }}>
            <option value="">Todos los puestos</option>
            {jobOptions.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </select>
        </label>}
        <label className="field-label">Estado
          <select className="text-input" value={stateFilter} onChange={e => { setStateFilter(e.target.value); setPage(1); }}>
            <option value="">Todos</option><option value="activo">Activos</option><option value="inactivo">Inactivos</option>
            {esAdmin && tab === 'eventual' && <option value="eliminado">Eliminados</option>}
          </select>
        </label>
        <button type="button" className="secondary-button personal-clear" onClick={clearFilters}>Limpiar filtros</button>
      </div>
      <div className="personal-pagebar">
        <span className="muted" aria-live="polite">{loading ? 'Consultando registros…' : `${filtered.length} registros encontrados`}</span>
        <div className="personal-pagecontrols">
          <label className="personal-pagesize">Por página <select className="text-input" value={pageSize} onChange={e => { setPageSize(Number(e.target.value)); setPage(1); }}>
            {[10,25,50,100].map(n => <option key={n} value={n}>{n}</option>)}
          </select></label>
          <button type="button" className="secondary-button" disabled={loading || busy} onClick={() => load(tab)}><RefreshCw size={15}/> Actualizar</button>
        </div>
      </div>
      {loading ? (
        <DataLoadingState title={tab === 'eventual' ? 'Cargando eventuales...' : 'Cargando practicantes...'} detail="Consultando personal, propiedades y puestos." />
      ) : !filtered.length ? (
        <div className="empty-state">No hay registros que coincidan con los filtros seleccionados.</div>
      ) : (
        <div className="personal-catalog-table">
          <CatalogTable columns={tab === 'eventual' ? eventualColumns : practColumns}
            rows={visibleRows.map(item => tab === 'eventual' ? [
              String(item.nombre || '').toLocaleUpperCase('es-MX'),
              propertyNames(item), item.puestoNombre || 'Sin puesto', item.encargadoNombre || '—',
              `$${Number(item.tarifaPersonalizada ?? item.tarifaBase ?? 0).toFixed(2)}`,
              <span className={`personal-status ${item.eliminado === true ? 'deleted' : item.activo !== false ? 'active' : 'inactive'}`} key="estado">{item.eliminado === true ? 'Eliminado' : item.activo !== false ? 'Activo' : 'Inactivo'}</span>,
              <div className="table-actions personal-row-actions" key={item.id}>
                {item.eliminado === true ? (esAdmin && <button type="button" className="mini-button" disabled={busy} onClick={() => cambiarEliminacion(item, 'restaurar')}><RefreshCw size={14}/> Restaurar</button>) : <>
                  {puedeEditarEventual(item) ? <button type="button" className="mini-button" disabled={busy} onClick={() => editar(item)}><Edit3 size={14}/> Editar</button> : <small className="muted" title="Los datos generales los administra una cuenta con acceso a todas sus propiedades.">Ficha compartida</small>}
                  <button type="button" className="mini-button" onClick={() => abrirCredencial(item)}><QrCode size={14}/> QR</button>
                  {esAdmin && item.activo === false && <button type="button" className="mini-button personal-delete" disabled={busy} onClick={() => cambiarEliminacion(item, 'eliminar')}><Trash2 size={14}/> Eliminar</button>}
                </>}
              </div>,
            ] : [
              item.nombre, propertyNames(item), `${item.school || '-'} · ${item.career || '-'}`, `${Number(item.targetHours || 0)} h`,
              item.activo !== false ? 'Activo' : 'Inactivo',
              <div className="table-actions" key={item.id}>
                <button type="button" className="mini-button" onClick={() => editar(item)}><Edit3 size={14}/> Editar</button>
                <button type="button" className="mini-button" onClick={() => abrirCredencial(item)}><QrCode size={14}/> QR</button>
              </div>,
            ])} />
        </div>
      )}
      {!loading && filtered.length > 0 && <div className="personal-pagebar personal-pagination">
        <span className="muted">Mostrando {(currentPage - 1) * pageSize + 1}–{Math.min(currentPage * pageSize, filtered.length)} de {filtered.length}</span>
        <div className="personal-pagecontrols">
          <button type="button" className="secondary-button" disabled={currentPage <= 1} onClick={() => setPage(currentPage - 1)}><ChevronLeft size={16}/> Anterior</button>
          <span>Página {currentPage} de {pages}</span>
          <button type="button" className="secondary-button" disabled={currentPage >= pages} onClick={() => setPage(currentPage + 1)}>Siguiente <ChevronRight size={16}/></button>
        </div>
      </div>}

      <FormModal
        open={open}
        title={
          editingId
            ? `Editar ${tab === 'eventual' ? 'eventual' : 'practicante'}`
            : `Nuevo ${tab === 'eventual' ? 'eventual' : 'practicante'}`
        }
        subtitle="Completa la información del personal."
        onClose={() => { if (!busy) { clearLookup(); setOpen(false); } }}
        busy={busy}
      >
        <form onSubmit={save} className="modal-form-grid">
          {tab === 'eventual' && !editingId && onAbrirExpediente && puedeCapturarIdentificacion(profile) && <label className="checkbox-card form-full"><input type="checkbox" checked={capturarDespues} onChange={e=>setCapturarDespues(e.target.checked)}/><span>Ir al expediente confidencial después de guardar (opcional). La identificación no es requisito del alta.</span></label>}
          <label className="field-label">
            Nombre completo
            <input
              className="text-input"
              required
              maxLength={160}
              value={form.nombre}
              onChange={(e) => { clearLookup(); setForm({ ...form, nombre: tab === 'eventual' ? e.target.value.toLocaleUpperCase('es-MX') : e.target.value }); }}
            />
          </label>

          <label className="field-label">
            Teléfono
            <input
              className="text-input"
              maxLength={40}
              value={form.telefono}
              onChange={(e) => setForm({ ...form, telefono: e.target.value })}
            />
          </label>

          <div className="form-full">
            <p className="field-label">Propiedades</p>
            {editingId && tab === 'eventual' && form.propiedadesPermitidas.some(id => !selectableProperties.some(p => p.id === id)) && <small className="helper-text">Se conservarán las propiedades previamente vinculadas que no estén disponibles en esta lista.</small>}
            <div className="checkbox-grid">
              {selectableProperties.map((p) => (
                <label className="checkbox-card" key={p.id}>
                  <input
                    type="checkbox"
                    checked={form.propiedadesPermitidas.includes(p.id)}
                    onChange={() => toggleProperty(p.id)}
                  />
                  <span>
                    <strong>{p.nombre}</strong>
                    <small>{p.codigo || p.id}</small>
                  </span>
                </label>
              ))}
            </div>
          </div>

          {tab === 'eventual' && !editingId && <div className="form-full personal-lookup">
            <div className="personal-lookup-head">
              <div><strong>¿Ya está registrado en otra propiedad?</strong><small>Busca por nombre completo antes de crear una ficha. Selecciona arriba las propiedades que deseas agregar.</small></div>
              <button type="button" className="secondary-button" disabled={busy || lookupBusy || normalizar(form.nombre).length < 3} onClick={() => buscarCoincidencias()}><Search size={16}/> {lookupBusy ? 'Buscando…' : 'Buscar existente'}</button>
            </div>
            {lookup && !lookup.rows.length && <p className="muted personal-lookup-note">No se encontraron coincidencias exactas. Puedes continuar con el alta.</p>}
            {lookup?.rows?.length > 0 && <div className="personal-matches">
              <p className="personal-lookup-note"><strong>{lookup.total} coincidencia(s).</strong> Comprueba que sea la misma persona. No se creará otro QR.</p>
              {lookup.rows.map(item => <div className="personal-match" key={item.id}>
                <div><strong>{String(item.nombre || '').toLocaleUpperCase('es-MX')}</strong><small>{item.puestoNombre || 'Sin puesto'} · {item.eliminado ? 'Eliminado' : item.activo ? 'Activo' : 'Inactivo'}</small>
                  <small>Propiedades: {item.propiedades.map(p => p.nombre).join(', ') || 'Sin propiedades'}</small>
                  {item.telefonoTerminacion && <small>Teléfono terminado en {item.telefonoTerminacion}</small>}
                </div>
                {item.activo ? <button type="button" className="primary-button" disabled={busy || lookupBusy || !form.propiedadesPermitidas.length} onClick={() => vincular(item)}><UserPlus size={15}/> Vincular</button> : <small className="muted">Solicita revisión de Administración</small>}
              </div>)}
              {lookup.total > lookup.rows.length && <small>Hay más coincidencias. Solicita revisión de Administración.</small>}
            </div>}
          </div>}

          {tab === 'practicante' && <label className="field-label">
            Área
            <input
              className="text-input"
              maxLength={100}
              value={form.area}
              onChange={(e) => setForm({ ...form, area: e.target.value })}
            />
          </label>}

          {tab === 'eventual' ? (
            <>
              <label className="field-label">
                Puesto
                <select
                  className="text-input"
                  required
                  value={form.puestoId}
                  onChange={(e) => setForm({ ...form, puestoId: e.target.value })}
                >
                  <option value="">Selecciona un puesto</option>
                  {activeJobs.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.nombre}
                    </option>
                  ))}
                </select>
                {selectedJob && (
                  <span className="helper-text">
                    Tarifa actual del puesto: ${Number(selectedJob.tarifaHora || 0).toFixed(2)} / hora
                  </span>
                )}
              </label>

              <label className="field-label">
                Tarifa especial (opcional)
                <input
                  className="text-input"
                  type="number"
                  min="0"
                  step="0.01"
                  value={form.tarifaPersonalizada}
                  onChange={(e) => setForm({ ...form, tarifaPersonalizada: e.target.value })}
                />
                <span className="helper-text">
                  Si queda vacía se utiliza la tarifa actual del puesto.
                </span>
              </label>

              <label className="field-label">
                Encargado / responsable (opcional)
                <input
                  className="text-input"
                  maxLength={160}
                  value={form.encargadoNombre}
                  onChange={(e) => setForm({ ...form, encargadoNombre: e.target.value })}
                />
              </label>

            </>
          ) : (
            <>
              <label className="field-label">
                Escuela
                <input
                  className="text-input"
                  required
                  value={form.school}
                  onChange={(e) => setForm({ ...form, school: e.target.value })}
                />
              </label>
              <label className="field-label">
                Carrera
                <input
                  className="text-input"
                  required
                  value={form.career}
                  onChange={(e) => setForm({ ...form, career: e.target.value })}
                />
              </label>
              <label className="field-label">
                Jefe / responsable
                <input
                  className="text-input"
                  required
                  value={form.supervisor}
                  onChange={(e) => setForm({ ...form, supervisor: e.target.value })}
                />
              </label>
              <label className="field-label">
                Fecha inicio
                <input
                  className="text-input"
                  type="date"
                  value={form.startDate}
                  onChange={(e) => setForm({ ...form, startDate: e.target.value })}
                />
              </label>
              <label className="field-label">
                Fecha fin prevista
                <input
                  className="text-input"
                  type="date"
                  value={form.endDate}
                  onChange={(e) => setForm({ ...form, endDate: e.target.value })}
                />
              </label>
              <label className="field-label">
                Horas por cumplir
                <input
                  className="text-input"
                  type="number"
                  min="0.1"
                  step="0.1"
                  required
                  value={form.targetHours}
                  onChange={(e) => setForm({ ...form, targetHours: e.target.value })}
                />
              </label>
              <label className="field-label">
                Horas previas reconocidas
                <input
                  className="text-input"
                  type="number"
                  min="0"
                  step="0.1"
                  value={form.initialAccumulatedHours}
                  onChange={(e) => setForm({ ...form, initialAccumulatedHours: e.target.value })}
                />
              </label>
            </>
          )}

          <label className="field-label">
            Estado
            <select
              className="text-input"
              value={form.activo ? 'true' : 'false'}
              onChange={(e) => setForm({ ...form, activo: e.target.value === 'true' })}
            >
              <option value="true">Activo</option>
              <option value="false">Inactivo</option>
            </select>
          </label>

          <div className="admin-form-modal-actions form-full">
            <button className="primary-button" disabled={busy || lookupBusy || (!editingId && tab === 'eventual' && Boolean(lookup?.rows?.length))}>
              <Save size={16} />
              {busy ? 'Guardando...' : 'Guardar'}
            </button>
          </div>
        </form>
      </FormModal>

      <FormModal
        open={Boolean(qrPerson)}
        title="Código QR"
        subtitle="Identificación para registrar entrada y salida."
        onClose={() => setQrPerson(null)}
        width="420px"
      >
        {qrPerson && (
          <div className="qr-person-card" ref={qrRef}>
            <div className="qr-person-badge">
              <div className="qr-brand-panel">
                <img src="/brand/gmr-logo.png" alt="México Real Corporativo" className="qr-corporate-logo" />
              </div>
              {qrFoto && <img src={qrFoto} alt="Foto del eventual" className="public-eventual-photo" />}
              <QRCodeCanvas
                value={qrPerson.qr || qrPerson.clave}
                size={220}
                level="M"
                includeMargin
              />
              <h4>{qrPerson.nombre}</h4>
              <span className="qr-role">{qrSubtitle(qrPerson)}</span>
            </div>
            <button type="button" className="primary-button" onClick={downloadQr}>
              Descargar credencial QR
            </button>
          </div>
        )}
      </FormModal>
    </section>
  );
}
