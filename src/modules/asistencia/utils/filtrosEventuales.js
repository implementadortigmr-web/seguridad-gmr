import { revisionJornada } from '../../../../shared/operacionEventuales.js';

// Pure presentation helpers: do not alter the weekly summary, payment, or export data.
export const FILTROS_RESUMEN_INICIALES = Object.freeze({ busqueda: '', puesto: '', estado: '' });
export const FILTROS_DETALLE_INICIALES = Object.freeze({ busqueda: '', personaId: '', puesto: '', fecha: '', estado: '', orden: 'nombre' });
export const TAMANOS_PAGINA_EVENTUALES = [10, 25, 50, 100];

export function normalizarFiltroEventuales(value) {
  return String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleUpperCase('es-MX').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

function coincideBusqueda(persona, query, jornada) {
  const normalized = normalizarFiltroEventuales(query);
  const terms = normalized.split(/\s+/).filter(Boolean);
  if (!terms.length) return true;
  const names = [persona?.nombre, jornada?.empleadoNombre].filter(Boolean).map(normalizarFiltroEventuales);
  const codes = [persona?.clave, jornada?.claveEmpleado].filter(Boolean).map(normalizarFiltroEventuales);
  return names.some(name => terms.every(term => name.includes(term))) || codes.some(code => code.includes(normalized));
}

const puestoDe = (persona, jornada) => String(jornada?.puestoNombre || persona?.puesto || 'Sin puesto');

export function opcionesPuestosEventuales(personas) {
  const puestos = new Map();
  for (const persona of personas || []) {
    for (const jornada of persona.jornadas || []) {
      const label = puestoDe(persona, jornada);
      const value = normalizarFiltroEventuales(label);
      if (value && !puestos.has(value)) puestos.set(value, label);
    }
    if (!persona.jornadas?.length && persona.puesto) {
      const value = normalizarFiltroEventuales(persona.puesto);
      if (value && !puestos.has(value)) puestos.set(value, persona.puesto);
    }
  }
  return [...puestos].map(([value, label]) => ({ value, label })).sort((a,b) => a.label.localeCompare(b.label, 'es'));
}

export function filtrarResumenEventuales(personas, filtros = FILTROS_RESUMEN_INICIALES) {
  return (personas || []).filter(persona => {
    if (!coincideBusqueda(persona, filtros.busqueda)) return false;
    if (filtros.puesto && !(persona.jornadas?.length ? persona.jornadas : [null]).some(jornada => normalizarFiltroEventuales(puestoDe(persona,jornada)) === filtros.puesto)) return false;
    if (filtros.estado === 'pendientes' && !persona.pendientes) return false;
    if (filtros.estado === 'sin_pendientes' && persona.pendientes) return false;
    return true;
  });
}

export function estadoFiltroJornada(jornada) {
  if (revisionJornada(jornada).requiereRevision) return 'revision';
  return jornada?.estado || 'otro';
}

export function filtrarDetalleEventuales(personas, filtros = FILTROS_DETALLE_INICIALES) {
  const detalle = [];
  for (const persona of personas || []) {
    if (filtros.personaId && persona.id !== filtros.personaId) continue;
    for (const jornada of persona.jornadas || []) {
      if (!coincideBusqueda(persona, filtros.busqueda, jornada)) continue;
      if (filtros.puesto && normalizarFiltroEventuales(puestoDe(persona,jornada)) !== filtros.puesto) continue;
      if (filtros.fecha && jornada.fechaJornada !== filtros.fecha) continue;
      if (filtros.estado === 'pendientes' && !jornada.calculoPago?.pendiente) continue;
      if (filtros.estado && filtros.estado !== 'pendientes' && estadoFiltroJornada(jornada) !== filtros.estado) continue;
      detalle.push({ persona, jornada });
    }
  }
  if (filtros.orden === 'reciente' || filtros.orden === 'antiguo') {
    const dir = filtros.orden === 'reciente' ? -1 : 1;
    detalle.sort((a,b) => dir * String(a.jornada.fechaJornada || '').localeCompare(String(b.jornada.fechaJornada || '')) || a.persona.nombre.localeCompare(b.persona.nombre,'es'));
  }
  return detalle;
}

export function paginarEventuales(rows, page, pageSize) {
  const size = TAMANOS_PAGINA_EVENTUALES.includes(Number(pageSize)) ? Number(pageSize) : 25;
  const total = rows.length;
  const paginas = Math.max(1, Math.ceil(total / size));
  const pagina = Math.min(paginas, Math.max(1, Math.trunc(Number(page) || 1)));
  const inicio = (pagina - 1) * size;
  return { pagina, paginas, total, pageSize: size, desde: total ? inicio + 1 : 0, hasta: Math.min(total, inicio + size), rows: rows.slice(inicio, inicio + size) };
}
