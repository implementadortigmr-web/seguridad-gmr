import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import { fixture } from './helpers/firebaseFixture.mjs';

const semana = { propiedadId: 'hrm', semana: '2026-W49' };
const rutaJornada = 'asistenciaJornadas/jornada_prueba';
const rutaAuditoria = 'asistenciaAuditoria/anulacion_jornada_prueba';
const rutaCorte = `pagosSemanalesEventuales/pag_${createHash('sha256').update('hrm\u00002026-W49').digest('hex').slice(0, 32)}`;
const entrada = { solicitudId: 'jornada_prueba', empleadoId: 'carlos', propiedadId: 'hrm', tipo: 'entrada' };
const codigo = (code) => (error) => error.code === code;

async function datosDePrueba() {
  const entorno = fixture();
  entorno.setNow(Date.parse('2026-12-02T16:00:00Z'));
  await entorno.call('asistenciaRegistrarMovimiento', entrada, 'guardia');
  const jornada = { ...entorno.docs.get(rutaJornada), estado: 'salida_pendiente' };
  entorno.docs.set(rutaJornada, jornada);
  entorno.setNow(Date.parse('2026-12-09T16:00:00Z'));
  const solicitud = {
    ...semana, jornadaId: 'jornada_prueba', empleadoId: 'carlos', versionEsperada: jornada.actualizadoEn.toMillis(),
  };
  return { ...entorno, jornada, solicitud };
}

test('archivar una jornada de prueba la retira del corte y conserva los importes reales y su respaldo', async () => {
  const { docs, call, jornada, solicitud, Timestamp } = await datosDePrueba();
  const real = {
    ...jornada, empleadoId: 'otro', empleadoNombre: 'Eventual de referencia', estado: 'completa',
    minutos: 480, salidaEn: Timestamp.fromMillis(jornada.entradaEn.toMillis() + 8 * 3600000),
  };
  docs.set('asistenciaJornadas/real', real);
  const ficha = docs.get('asistenciaPersonal/carlos');
  const movimiento = docs.get('asistenciaMovimientos/jornada_prueba');
  const antes = (await call('pagosConsultarSemana', semana)).vivo.corte;
  assert.equal(antes.pendientes, 1);

  assert.deepEqual(await call('asistenciaAnularJornadaPrueba', solicitud), { ok: true, repetida: false });
  assert.equal(docs.has(rutaJornada), false);
  assert.deepEqual(docs.get(rutaAuditoria).anterior, jornada);
  assert.equal(docs.get(rutaAuditoria).por, 'admin');
  assert.equal(docs.get('asistenciaPersonal/carlos'), ficha);
  assert.equal(docs.get('asistenciaJornadas/real'), real);
  assert.equal(docs.get('asistenciaMovimientos/jornada_prueba'), movimiento);
  assert.equal(docs.get('asistenciaEstado/carlos').jornadaAbiertaId, null);

  const despues = (await call('pagosConsultarSemana', semana)).vivo.corte;
  assert.deepEqual(despues.personas.map((persona) => persona.empleadoId), ['otro']);
  assert.equal(despues.pendientes, 0);
  assert.equal(despues.totalCentavos, antes.totalCentavos);
  assert.equal((await call('asistenciaRegistrarMovimiento', entrada, 'guardia')).repetido, true);
  assert.equal(docs.has(rutaJornada), false);
  const nueva = await call('asistenciaRegistrarMovimiento', { ...entrada, solicitudId: 'nueva_entrada' }, 'guardia');
  assert.equal(nueva.jornadaId, 'nueva_entrada');
});

test('solo un administrador activo puede retirar el registro exacto y vigente', async () => {
  const { docs, call, solicitud, jornada } = await datosDePrueba();
  for (const actor of ['guardia', 'rh', 'solicitante']) {
    await assert.rejects(call('asistenciaAnularJornadaPrueba', solicitud, actor), codigo('permission-denied'));
  }
  for (const cambio of [{ empleadoId: 'otro' }, { propiedadId: 'otra' }, { semana: '2026-W48' }]) {
    await assert.rejects(call('asistenciaAnularJornadaPrueba', { ...solicitud, ...cambio }), codigo('failed-precondition'));
  }
  await assert.rejects(call('asistenciaAnularJornadaPrueba', { ...solicitud, versionEsperada: 0 }), codigo('aborted'));
  docs.set('usuarios/admin', { ...docs.get('usuarios/admin'), activo: false });
  await assert.rejects(call('asistenciaAnularJornadaPrueba', solicitud), codigo('permission-denied'));
  assert.equal(docs.get(rutaJornada), jornada);
  assert.equal(docs.has(rutaAuditoria), false);
});

test('la acción protege jornadas pagadas, completas, documentadas o que tuvieron una salida', async () => {
  const { docs, call, solicitud, jornada } = await datosDePrueba();
  for (const cambio of [{ pagado: true }, { estado: 'completa' }, { tipoPersonal: 'practicante' },
    { salidaEn: jornada.entradaEn }, { reabiertaEn: jornada.entradaEn }, { respaldoId: 'documento' },
    { nominaCerrada: true }, { bloqueada: true }]) {
    docs.set(rutaJornada, { ...jornada, ...cambio });
    await assert.rejects(call('asistenciaAnularJornadaPrueba', solicitud), codigo('failed-precondition'));
  }
  docs.set(rutaJornada, jornada);
  docs.set('asistenciaMovimientos/salida_anterior', { jornadaId: solicitud.jornadaId, tipo: 'salida' });
  await assert.rejects(call('asistenciaAnularJornadaPrueba', solicitud), codigo('failed-precondition'));
  assert.equal(docs.has(rutaAuditoria), false);
});

test('el reintento conserva un solo respaldo y respeta una entrada activa distinta', async () => {
  const { docs, call, jornada, solicitud } = await datosDePrueba();
  const estadoSiguiente = { propiedadId: 'hrm', jornadaAbiertaId: 'otra_entrada' };
  docs.set('asistenciaEstado/carlos', estadoSiguiente);
  docs.set(rutaJornada, { ...jornada, programacionId: 'turno' });
  docs.set('programacionPersonal/turno', {
    empleadoId: 'carlos', propiedadId: 'hrm', jornadaId: 'jornada_prueba', vinculadaEn: jornada.entradaEn,
  });
  const respuestas = await Promise.all([
    call('asistenciaAnularJornadaPrueba', solicitud), call('asistenciaAnularJornadaPrueba', solicitud),
  ]);
  assert.deepEqual(respuestas.map((respuesta) => respuesta.repetida), [false, true]);
  assert.equal(docs.get('asistenciaEstado/carlos'), estadoSiguiente);
  assert.equal(docs.get('programacionPersonal/turno').jornadaId, null);
  assert.equal(docs.get(rutaAuditoria).programacionAnterior.id, 'turno');
});

test('protege un corte autorizado y permite retirar una prueba ajena a su versión guardada', async () => {
  const { docs, call, solicitud } = await datosDePrueba();
  const corte = { estado: 'autorizada', revision: 1, totalCentavos: 100000 };
  const version = `${rutaCorte}/versionesPago/1`;
  docs.set(rutaCorte, corte);
  docs.set(version, { corte: { personas: [{ jornadas: [{ id: solicitud.jornadaId }] }] } });
  await assert.rejects(call('asistenciaAnularJornadaPrueba', solicitud), codigo('failed-precondition'));
  const snapshot = { corte: { personas: [{ jornadas: [{ id: 'jornada_real' }] }] } };
  docs.set(version, snapshot);
  await call('asistenciaAnularJornadaPrueba', solicitud);
  assert.equal(docs.get(rutaCorte), corte);
  assert.equal(docs.get(version), snapshot);
});

test('retirar una prueba vinculada como reemplazo requiere quitar primero ese vínculo existente', async () => {
  const { docs, call, solicitud } = await datosDePrueba();
  docs.set('programacionPersonal/cobertura', { reemplazoJornadaId: solicitud.jornadaId });
  await assert.rejects(call('asistenciaAnularJornadaPrueba', solicitud), codigo('failed-precondition'));
  assert.equal(docs.has(rutaJornada), true);
  assert.equal(docs.has(rutaAuditoria), false);
});
