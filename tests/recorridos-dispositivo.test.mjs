import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { idDispositivoValido, normalizarRestriccionRecorridos, propiedadesRecorridosEfectivas, propiedadRecorridoPermitida } from '../shared/restriccionRecorridosDispositivo.js';

const filtro = (...propiedadesIds) => normalizarRestriccionRecorridos({ activo: true, propiedadesIds });
const read = path => fs.readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

test('celular sin filtro confirmado conserva los permisos actuales del usuario', () => {
  assert.deepEqual(propiedadesRecorridosEfectivas(['ab','hrm','hss'], normalizarRestriccionRecorridos(null)), ['ab','hrm','hss']);
  assert.deepEqual(propiedadesRecorridosEfectivas(['*'], normalizarRestriccionRecorridos({ activo: false, propiedadesIds: ['hrm'] })), ['*']);
});
test('celulares diferentes tienen filtros independientes incluso con el mismo usuario', () => {
  const permisos = ['*'];
  assert.deepEqual(propiedadesRecorridosEfectivas(permisos, filtro('ab')), ['ab']);
  assert.deepEqual(propiedadesRecorridosEfectivas(permisos, filtro('hrm')), ['hrm']);
  assert.deepEqual(propiedadesRecorridosEfectivas(permisos, filtro('hss','opp')), ['hss','opp']);
});
test('la restriccion nunca concede propiedades que el usuario no tiene', () => {
  assert.deepEqual(propiedadesRecorridosEfectivas(['hrm','ab'], filtro('hss','hrm')), ['hrm']);
  assert.deepEqual(propiedadesRecorridosEfectivas(['hrm'], filtro('hss')), []);
  assert.deepEqual(propiedadesRecorridosEfectivas([], filtro('hrm')), []);
});
test('un documento activo invalido no habilita todas las propiedades', () => {
  assert.deepEqual(propiedadesRecorridosEfectivas(['*'], filtro('*', 'todas', '', null, 'hrm', 'hrm')), ['hrm']);
  assert.deepEqual(propiedadesRecorridosEfectivas(['*'], normalizarRestriccionRecorridos({ activo: true })), []);
  assert.deepEqual(propiedadesRecorridosEfectivas(['*'], null), []);
});
test('solo se inicia un recorrido de una propiedad autorizada y con ID valido', () => {
  assert.equal(propiedadRecorridoPermitida(['hrm'], 'hrm'), true);
  assert.equal(propiedadRecorridoPermitida(['hrm'], 'ab'), false);
  assert.equal(propiedadRecorridoPermitida([], 'hrm'), false);
  assert.equal(propiedadRecorridoPermitida(['*'], ''), false);
  assert.equal(propiedadRecorridoPermitida(['*'], 'hss'), true);
});
test('solo identificadores concretos de celular y no el identificador anterior de prueba', () => {
  assert.equal(idDispositivoValido('2c780e3c4f81a389'), true);
  assert.equal(idDispositivoValido('GMR-ABCD-1234-ABCD'), true);
  for (const id of ['dispositivo-alpha','',null,'a/b','a b','x'.repeat(129)]) assert.equal(idDispositivoValido(id), false);
});
test('la APK consulta y filtra las tres operaciones sin sustituir los permisos originales', () => {
  const hook = read('src/pages/guardia/hooks/useGuardiaDashboard.js');
  assert.match(hook, /habilitado: isNativeApp\(\) && \(tienePermiso\(profile, PERMISOS\.OPERAR_RECORRIDOS\)[\s\S]*?tienePermiso\(profile, PERMISOS\.OPERAR_INCIDENCIAS\) \|\| puedeRegistrarAsistencia\(profile\)/);
  assert.match(hook, /propiedadesRecorridosEfectivas\(operationalProperties, deviceRoutePolicy\.restriccion\)/);
  assert.match(hook, /const permisos = safeArray\(routeProperties\)\.filter\(Boolean\)/);
  assert.match(hook, /propiedadRecorridoPermitida\(routeScopeRef\.current\.properties, route\.propiedadId\)/);
  assert.match(hook, /const incidentGroups = useMemo[\s\S]*?propiedadRecorridoPermitida\(routeProperties, p.propiedadId\)/);
  assert.doesNotMatch(hook.slice(hook.indexOf('const saveIncident ='), hook.indexOf('const openPauseModal =')), /safeArray\(operationalProperties\)\.find/);
  assert.match(hook, /listarEjecucionesPendientesSync\(profileId\)/);
  assert.match(hook, /listarEjecucionesPausadasLocal\(profileId\)/);
});
test('una lectura de cache no confirma que un celular no tenga configuracion', () => {
  const hook = read('src/pages/guardia/hooks/useRestriccionRecorridos.js');
  assert.match(hook, /snapshot\.metadata\.fromCache \|\| snapshot\.metadata\.hasPendingWrites/);
  assert.match(hook, /restriccion: confirmada, origen: confirmada \? 'cache' : 'pendiente'/);
  assert.match(hook, /guardarConfirmada\(deviceId, confirmada\)/);
  assert.match(hook, /accesoDenegado \? null : confirmada/);
});
test('las reglas nuevas solo permiten administrar el filtro a administracion', () => {
  const rules = read('firestore.rules');
  const match = rules.slice(rules.indexOf('match /restriccionesRecorridosDispositivo/'), rules.indexOf('match /ejecucionesRecorridos/'));
  assert.match(match, /allow get: if estaAutenticado\(\) && puedeLeerFiltroDispositivo\(perfilActual\(\)\)/);
  const acceso = rules.slice(rules.indexOf('function puedeLeerFiltroDispositivo('), rules.indexOf('match /restriccionesRecorridosDispositivo/'));
  assert.match(acceso, /perfil\.activo == true/);
  assert.match(acceso, /permisos\.hasAny\(\['operacion\.recorridos', 'operacion\.incidencias', 'operacion\.asistencia'\]\)/);
  assert.match(match, /allow list: if esAdministrador\(\)/);
  assert.match(match, /allow create, update: if esAdministrador\(\)/);
  assert.match(match, /allow delete: if false/);
});


test('el ID queda tras un icono superior y la vista antigua no se consulta ni se muestra', () => {
  const dashboard = read('src/pages/guardia/GuardiaDashboard.jsx');
  const admin = read('src/pages/admin/AdminDashboard.jsx');
  const devices = read('src/pages/admin/DispositivosPanel.jsx');
  assert.match(dashboard, /className="guardia-brand-row"[\s\S]*?<details className="guardia-device-info">[\s\S]*?<Info size=\{19\}/);
  assert.match(dashboard, /nativeDeviceId/);
  assert.doesNotMatch(dashboard, /Configuración de recorridos del celular/);
  assert.doesNotMatch(admin, /dispositivosState/);
  assert.match(devices, /<RestriccionesRecorridosPanel/);
  assert.doesNotMatch(devices, /guardarDispositivo|CatalogTable/);
});

test('piloto: todas las pantallas operativas usan la misma interseccion y no dependen de plantillas para incidencias', () => {
  const dashboard = read('src/pages/guardia/GuardiaDashboard.jsx');
  const hook = read('src/pages/guardia/hooks/useGuardiaDashboard.js');
  const modulo = read('src/modules/asistencia/AsistenciaModulo.jsx');
  const registro = read('src/modules/asistencia/components/RegistroAsistencia.jsx');
  assert.match(dashboard, /propiedadesCelular=\{guardia.routeProperties\}/);
  assert.match(dashboard, /dispositivoId=\{guardia.deviceInfo\?\.nativeDeviceId/);
  assert.match(dashboard, /groupedRoutes=\{guardia.incidentGroups\}/);
  assert.match(hook, /if \(data.activo === true\) activas.push\(\{ propiedadId: documento.id/);
  assert.match(modulo, /baseProperties.filter\(property => propiedadRecorridoPermitida\(propiedadesCelular, property.id\)\)/);
  assert.match(modulo, /visibleProperties.length === 1 \? visibleProperties\[0\]/);
  assert.match(registro, /scope.filtroCelular \? \{ \.\.\.data, dispositivoId: scope.dispositivoId \} : data/);
  assert.match(registro, /if \(!operacionPermitida\) return/);
});
test('piloto: sincronizacion previa no depende del filtro actual; borrador de asistencia se conserva', () => {
  const hook = read('src/pages/guardia/hooks/useGuardiaDashboard.js');
  const registro = read('src/modules/asistencia/components/RegistroAsistencia.jsx');
  const modulo = read('src/modules/asistencia/AsistenciaModulo.jsx');
  const pendientes = hook.slice(hook.indexOf('const syncPendingExecution'),hook.indexOf('  useEffect(() => {\n    loadDevice();'));
  assert.doesNotMatch(pendientes, /validarNuevaOperacionDispositivo|routeScopeRef/);
  assert.match(pendientes,/subirRecorridoConFotos/);
  assert.match(pendientes,/sincronizarIncidenciasPendientes/);
  assert.match(registro,/nombre === 'asistenciaConsultarSolicitud'\) return llamarAsistencia/);
  assert.match(registro,/if \(draft.enviada \|\| !scopeRef.current.operacionPermitida\)/);
  assert.match(registro,/if \(!descartar\) return/);
  assert.match(modulo,/baseProperties.find\(property => property.id === borradorPropiedadId\)/);
});
test('piloto: las nuevas capturas en linea validan en servidor y las offline no pierden funcionalidad', async () => {
  const source = read('src/services/operacionDispositivoService.js');
  const hook = read('src/pages/guardia/hooks/useGuardiaDashboard.js');
  assert.match(hook, /await validarNuevaOperacionDispositivo\(\{ dispositivoId: deviceInfo\?\.nativeDeviceId, propiedadId: route.propiedadId, operacion: 'recorridos' \}\)/);
  assert.match(hook, /await validarNuevaOperacionDispositivo\(\{ dispositivoId: deviceInfo\?\.nativeDeviceId, propiedadId, operacion: 'incidencias' \}\)/);
  const body = source.replace(/^import .*\n/gm,'').replace('export async function','async function').replace('import.meta.env.VITE_ASISTENCIA_FUNCTIONS_REGION',"'us-central1'");
  let llamadas=0, error=null;
  const navigator={onLine:false};
  const fn = new Function('getApp','getFunctions','httpsCallable','idDispositivoValido','navigator',`${body}\nreturn validarNuevaOperacionDispositivo;`)(()=>({}),()=>({}),()=>async()=>{ llamadas++; if(error) throw error; return {data:{ok:true}}; },idDispositivoValido,navigator);
  const args={dispositivoId:'celHRM',propiedadId:'hrm',operacion:'recorridos'};
  await fn(args); assert.equal(llamadas,0);
  navigator.onLine=true;
  await fn(args); assert.equal(llamadas,1);
  error=Object.assign(new Error('Sin red'),{code:'functions/unavailable'}); await fn(args);
  error=Object.assign(new Error('Denegado'),{code:'functions/permission-denied'}); await assert.rejects(fn(args),/Denegado/);
  await assert.rejects(fn({...args,dispositivoId:'dispositivo-alpha'}),/identificar/);
});
