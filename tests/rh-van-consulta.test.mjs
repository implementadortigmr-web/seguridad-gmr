import assert from 'node:assert/strict';
import test from 'node:test';
import { fixture } from './helpers/firebaseFixture.mjs';
import { expandirPerfilAcceso, PERMISOS } from '../shared/perfilesAcceso.js';
import { routeForProfile } from '../src/utils/roles.js';

const semana = { propiedadId: 'hrm', semana: '2026-W45' };
const error = code => fallo => fallo.code === code;
const consulta = (h, data = semana, usuario = 'van') => h.call('rhVanConsultarSemana', data, usuario);
const qr = (h, clave, data = semana, usuario = 'van') => h.call('rhVanBuscarQr', { ...data, clave }, usuario);

function datosDePrueba(opciones) {
  const h = fixture(opciones);
  h.setNow(Date.parse('2026-11-09T16:00:00Z'));
  h.docs.set('usuarios/van', { ...expandirPerfilAcceso('rh_van'), activo: true, propiedadesPermitidas: ['hrm'] });
  h.docs.set('asistenciaClaves/EVGMR-TEST', { empleadoId: 'carlos' });
  function jornada(fecha, entrada, salida, extra = {}) {
    return {
      empleadoId: 'carlos', empleadoNombre: 'CARLOS DE PRUEBA', claveEmpleado: 'EVGMR-TEST',
      propiedadId: 'hrm', tipoPersonal: 'eventual', puestoNombre: 'Mesero', tarifaHoraAplicada: 100,
      entradaEn: h.Timestamp.fromDate(new Date(`${fecha}T${entrada}:00-06:00`)),
      salidaEn: h.Timestamp.fromDate(new Date(`${fecha}T${salida}:00-06:00`)),
      fechaJornada: fecha, estado: 'completa', fotoSalida: 'no-incluir', ...extra,
    };
  }
  h.docs.set('asistenciaJornadas/a', jornada('2026-11-04', '18:00', '21:00'));
  h.docs.set('asistenciaJornadas/b', jornada('2026-11-04', '06:00', '16:00', {
    horaInicioPlanificada: '06:00', horaFinPlanificada: '16:00', minutosTurnoPlanificado: 600,
  }));
  h.docs.set('asistenciaJornadas/c', jornada('2026-11-08', '07:00', '16:00'));
  h.docs.set('asistenciaJornadas/x', jornada('2026-11-03', '07:00', '15:00', { propiedadId: 'otra', empleadoId: 'externo' }));
  h.docs.set('asistenciaJornadas/y', jornada('2026-11-09', '07:00', '15:00'));
  h.docs.set('asistenciaJornadas/z', jornada('2026-11-06', '07:00', '15:00', { tipoPersonal: 'practicante' }));
  h.docs.set('asistenciaClaves/EVGMR-EXTERNO', { empleadoId: 'externo' });
  return h;
}

test('Administración crea un perfil RH Van con propiedades explícitas y acceso a la misma consulta en web y APK', async () => {
  const h = datosDePrueba({ auth: { createUser: async ({ email }) => ({ uid: 'van_nuevo', email }) } });
  const alta = { nombre: 'RH Van Piloto', acceso: 'piloto@example.com', clave: 'soloPrueba987',
    perfilAcceso: 'rh_van', propiedadesPermitidas: ['hrm'] };
  await assert.rejects(h.call('seguridadGuardarUsuarioSistema', { ...alta, propiedadesPermitidas: ['*'] }), error('invalid-argument'));
  await h.call('seguridadGuardarUsuarioSistema', alta);
  const usuario = h.docs.get('usuarios/van_nuevo');
  assert.equal(usuario.rol, 'rh_van');
  assert.deepEqual(usuario.permisosSistema, [PERMISOS.CONSULTAR_RH_VAN]);
  assert.equal(routeForProfile(usuario, true), '/rh-van');
  assert.equal(routeForProfile(usuario), '/rh-van');
  assert.equal(routeForProfile({ ...usuario, permisosSistema: [] }, true), '');
  assert.equal(routeForProfile(h.docs.get('usuarios/guardia'), true), '/guardia');
});

test('La consulta agrupa por persona y fecha, conserva jornadas del mismo día y filtra por semana y propiedad', async () => {
  const h = datosDePrueba();
  const inicial = h.docs.size;
  const resultado = await consulta(h);
  assert.equal(resultado.revision, null);
  assert.equal(resultado.estado, 'borrador');
  assert.equal(resultado.totalJornadas, 3);
  assert.equal(resultado.totalCentavos, 220000);
  assert.equal(resultado.personas.length, 1);
  const [persona] = resultado.personas;
  assert.equal(persona.diasTrabajados, 2);
  assert.deepEqual(persona.jornadas.map(j => j.id), ['b', 'a', 'c']);
  assert.deepEqual(persona.jornadas.map(j => [j.normales, j.extra]), [[10, 0], [3, 0], [8, 1]]);
  assert.doesNotMatch(JSON.stringify(resultado), /EVGMR-TEST|no-incluir|expedientes|respaldoId/);
  assert.equal(h.docs.size, inicial);
});

test('La autorización de RH Van se comprueba por llamada y alcanza únicamente sus propiedades de Eventuales', async () => {
  const h = datosDePrueba();
  h.docs.set('propiedades/mexico', { nombre: 'México', activo: true });
  h.docs.set('configuracionAsistencia/mexico', { propiedadId: 'mexico' });
  h.docs.set('propiedades/inactiva', { nombre: 'Cerrado', activo: false });
  const perfil = { ...h.docs.get('usuarios/van'), propiedadesPermitidas: ['hrm', 'mexico', 'inactiva'] };
  h.docs.set('usuarios/van', perfil);
  const propiedades = await h.call('rhVanListarPropiedades', {}, 'van');
  assert.deepEqual(propiedades.propiedades.map(p => p.id), ['hrm']);
  await assert.rejects(consulta(h, { ...semana, propiedadId: 'otra' }), error('permission-denied'));
  await assert.rejects(consulta(h, { ...semana, propiedadId: 'mexico' }), error('failed-precondition'));
  await assert.rejects(consulta(h, semana, 'rh'), error('permission-denied'));
  await assert.rejects(consulta(h, semana, 'guardia'), error('permission-denied'));
  await assert.rejects(h.call('pagosConsultarSemana', semana, 'van'), error('permission-denied'));
  await assert.rejects(h.call('expedientesListarPersonal', semana, 'van'), error('permission-denied'));
  await assert.rejects(h.call('asistenciaConsultarEmpleado', { propiedadId: 'hrm', clave: 'EVGMR-TEST' }, 'van'), error('permission-denied'));
  h.docs.set('usuarios/van', { ...perfil, activo: false });
  await assert.rejects(qr(h, 'EVGMR-TEST'), error('permission-denied'));
  h.docs.set('usuarios/van', { ...perfil, permisosSistema: [] });
  await assert.rejects(consulta(h), error('permission-denied'));
});

test('El QR devuelve una sola ficha del corte, admite claves antiguas y evita resultados de otras sedes o semanas', async () => {
  const h = datosDePrueba();
  assert.deepEqual(await qr(h, ' evgmr-test '), { empleadoId: 'carlos' });
  await assert.rejects(qr(h, 'EVGMR-EXTERNO'), error('not-found'));
  await assert.rejects(qr(h, 'EVGMR-TEST', { ...semana, semana: '2026-W44' }), error('not-found'));
  await assert.rejects(qr(h, 'https://example.com'), error('invalid-argument'));
  h.docs.delete('asistenciaClaves/EVGMR-TEST');
  assert.deepEqual(await qr(h, 'EVGMR-TEST'), { empleadoId: 'carlos' });
  h.docs.set('asistenciaPersonal/repetido', { tipo: 'eventual', clave: 'EVGMR-TEST', propiedadId: 'hrm' });
  h.docs.set('asistenciaJornadas/d', { ...h.docs.get('asistenciaJornadas/b'), empleadoId: 'repetido' });
  await assert.rejects(qr(h, 'EVGMR-TEST'), error('not-found'));
});

test('Una semana autorizada se consulta en su versión guardada y el lector comprueba que sigue vigente', async () => {
  const h = datosDePrueba();
  h.docs.set('usuarios/validador', { ...expandirPerfilAcceso('validador_pagos'), activo: true, propiedadesPermitidas: ['hrm'] });
  const borrador = await h.call('pagosConsultarSemana', semana);
  await h.call('pagosEnviarValidacion', { ...semana, revision: 0, estadoEsperado: 'borrador', huellaEsperada: borrador.vivo.huella });
  const enviada = await h.call('pagosConsultarSemana', semana, 'validador');
  await h.call('pagosResolverValidacion', { ...semana, revision: 1, estadoEsperado: 'pendiente',
    huellaEsperada: enviada.version.huella, accion: 'autorizar' }, 'validador');
  h.docs.delete('asistenciaJornadas/b');
  const resultado = await consulta(h);
  assert.equal(resultado.estado, 'autorizada');
  assert.equal(resultado.revision, 1);
  assert.equal(resultado.totalCentavos, 220000);
  await assert.rejects(qr(h, 'EVGMR-TEST'), error('aborted'));
  assert.deepEqual(await qr(h, 'EVGMR-TEST', { ...semana, revision: 1 }), { empleadoId: 'carlos' });
});
