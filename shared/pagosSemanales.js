// Phase 1: calculations match the existing operational weekly report, not a legal payroll determination.
import { rangoSemanaISO, resumirSemanaEventuales, semanaISOActual, turnoProgramadoTexto } from './eventualesNomina.js';
import { tiempoMs } from './operacionEventuales.js';

export const VERSION_CALCULO_PAGOS = 1;
export function rangoPagoSemanal(semana) {
  if (!/^20\d{2}-W(?:0[1-9]|[1-4]\d|5[0-3])$/.test(String(semana || ''))) throw new Error('Selecciona una semana ISO válida.');
  const rango = rangoSemanaISO(semana);
  const [a,m,d] = rango.desde.split('-').map(Number);
  if (semanaISOActual(new Date(a,m-1,d,12)) !== semana) throw new Error('Esta semana ISO no existe.');
  return rango;
}
const text = value => String(value ?? '');
const cents = value => Math.round(Number(value)*100);
export function construirCorteSemanal(rows, rango, zona, bloqueosOrigen = []) {
  const bloqueos = [...bloqueosOrigen];
  const sorted = [...rows].sort((a,b) => text(a.id).localeCompare(text(b.id),'en'));
  for (const row of sorted) {
    if (!row.id || !row.empleadoId || !row.empleadoNombre || !rango.dias.includes(row.fechaJornada)) bloqueos.push(`Registro incompleto: ${row.id || 'sin ID'}.`);
    if (!Number.isFinite(Number(row.tarifaHoraAplicada)) || Number(row.tarifaHoraAplicada)<0) bloqueos.push(`Tarifa inválida: ${row.id}.`);
  }
  const summary = resumirSemanaEventuales(sorted,rango);
  const personas = summary.personas.map(p => {
    const jornadas = p.jornadas.map(j => {
      const c = j.calculoPago;
      if (c.pendiente || c.requiereRevision) bloqueos.push(`Jornada pendiente de resolver: ${p.nombre}, ${j.fechaJornada}.`);
      if (c.pagable && c.horasPagables > 0 && c.tarifa <= 0) bloqueos.push(`Tarifa en cero: ${p.nombre}, ${j.fechaJornada}.`);
      if (!Number.isFinite(c.total) || c.total<0 || !Number.isSafeInteger(cents(c.total))) bloqueos.push(`Importe inválido: ${j.id}.`);
      return { id:text(j.id), fecha:text(j.fechaJornada), puesto:text(j.puestoNombre), turno:turnoProgramadoTexto(j),
        entradaMs:tiempoMs(j.entradaEn), salidaMs:tiempoMs(j.salidaEn), estado:text(j.estado),
        programaId:text(j.programacionId), respaldoId:text(j.respaldoId), revisionValidada:j.revisionValidada===true,
        sinSalidaResuelta:c.sinSalidaResuelta, requiereRevision:c.requiereRevision, pendiente:c.pendiente,
        minutos:c.minutos, horasPagables:c.horasPagables, normales:c.horasNormales, extra:c.horasExtra,
        tarifa:c.tarifa, pagoNormal:c.pagoNormal, pagoExtra:c.pagoExtra, importe:c.total };
    });
    return { empleadoId:text(p.empleadoId), nombre:p.nombre, puesto:p.puesto, dias:p.dias,
      horasPagables:p.horasPagables, horasNormales:p.horasNormales, horasExtra:p.horasExtra,
      pagoNormal:p.pagoNormal, pagoExtra:p.pagoExtra, importeCentavos:cents(p.total), pendientes:p.pendientes, jornadas };
  }).sort((a,b)=>a.empleadoId.localeCompare(b.empleadoId,'en') || a.nombre.localeCompare(b.nombre,'es'));
  const totalCentavos = personas.reduce((n,p)=>n+p.importeCentavos,0);
  const totalReporteCentavos = cents(summary.totals.total);
  if (!personas.length || !(totalCentavos > 0)) bloqueos.push('No hay importes positivos para autorizar.');
  if (!Number.isSafeInteger(totalCentavos) || totalCentavos !== totalReporteCentavos) bloqueos.push('Hay una diferencia de redondeo con el total semanal. Revisa los importes antes de autorizar.');
  return { versionCalculo:VERSION_CALCULO_PAGOS, desde:rango.desde, hasta:rango.hasta, zona,
    personas, totalCentavos, totalReporteCentavos, totalJornadas:sorted.length, pendientes:summary.totals.pendientes,
    bloqueos:[...new Set(bloqueos)] };
}
