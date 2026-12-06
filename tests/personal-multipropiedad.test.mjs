import test from 'node:test';
import assert from 'node:assert/strict';
import { fixture } from './helpers/firebaseFixture.mjs';
import { readFileSync } from 'node:fs';

function setup() {
  const f = fixture();
  f.docs.set('usuarios/rh', { rol: 'rh', activo: true, nombre: 'RH HRM', propiedadesPermitidas: ['hrm'], permisosSistema: [f.permisos.PERMISOS.ADMINISTRAR_PERSONAL] });
  f.docs.set('usuarios/rhOtra', { rol: 'rh', activo: true, nombre: 'RH otra', propiedadesPermitidas: ['otra'], permisosSistema: [f.permisos.PERMISOS.ADMINISTRAR_PERSONAL] });
  f.docs.set('propiedades/mexico', { nombre: 'Mexico', codigo: 'MEXICO', activo: true });
  f.docs.set('configuracionAsistencia/mexico', { propiedadId: 'mexico' });
  f.docs.set('asistenciaPersonal/carlos', { ...f.docs.get('asistenciaPersonal/carlos'), nombre: 'Adán López', telefono: '415-123-4567', qr: 'EVGMR-TEST', fotoRostroPath: 'eventuales/rostros/carlos.jpg' });
  f.docs.set('asistenciaClaves/EVGMR-TEST', { empleadoId: 'carlos', clave: 'EVGMR-TEST', tipo: 'eventual' });
  return f;
}
const create = (nombre, ids, extra = {}) => ({ nombre, telefono: '4151230000', tipo: 'eventual', puestoId: 'mesero', propiedadesPermitidas: ids, activo: true, ...extra });
const link = (ids = ['otra'], extra = {}) => ({ empleadoId: 'carlos', nombre: 'Adan Lopez', propiedadesPermitidas: ids, confirmaIdentidad: true, ...extra });

test('RH solo lista sus fichas pero busca coincidencia global exacta sin exponer QR, tarifa ni telefono completo', async () => {
  const f = setup();
  let r = await f.call('asistenciaListarPersonal', { tipo: 'eventual', catalogoCompleto: true }, 'rhOtra');
  assert.equal(r.rows.length, 0);
  r = await f.call('asistenciaBuscarEventualExistente', { nombre: '  ADAN    LOPEZ  ' }, 'rhOtra');
  assert.equal(r.total, 1);
  assert.equal(r.rows[0].id, 'carlos');
  assert.equal(r.rows[0].telefonoTerminacion, '4567');
  assert.deepEqual(r.rows[0].propiedades.map(p => p.id), ['hrm']);
  for (const key of ['telefono', 'clave', 'qr', 'tarifaPersonalizada', 'fotoRostroPath']) assert.equal(key in r.rows[0], false);
  assert.equal((await f.call('asistenciaBuscarEventualExistente', { nombre: 'Adan' }, 'rhOtra')).rows.length, 0);
  await assert.rejects(f.call('asistenciaBuscarEventualExistente', { nombre: 'Adan Lopez' }, 'guardia'), e => e.code === 'permission-denied');
});

test('vincular eventual a otro hotel mantiene clave, datos y propiedades previas, con auditoria e idempotencia', async () => {
  const f = setup();
  const before = f.docs.get('asistenciaPersonal/carlos');
  const result = await f.call('asistenciaVincularEventualPropiedades', link(), 'rhOtra');
  assert.deepEqual(result.agregadas, ['otra']);
  const after = f.docs.get('asistenciaPersonal/carlos');
  assert.deepEqual(after.propiedadesPermitidas, ['hrm', 'otra']);
  for (const k of ['nombre','clave','qr','fotoRostroPath','telefono','puestoId','tarifaPersonalizada','propiedadId','activo']) assert.equal(after[k], before[k]);
  assert.equal(f.docs.get('asistenciaClaves/EVGMR-TEST').empleadoId, 'carlos');
  const rows = (await f.call('asistenciaListarPersonal', { tipo:'eventual', catalogoCompleto:true }, 'rhOtra')).rows;
  assert.equal(rows[0].id,'carlos');
  assert.deepEqual(rows[0].propiedadesNombres,['Hotel de prueba','Otra']);
  assert.deepEqual((await f.call('asistenciaVincularEventualPropiedades', link(), 'rhOtra')).agregadas, []);
  assert.equal([...f.docs.entries()].filter(([k,v]) => k.startsWith('asistenciaAuditoria/') && v.accion==='vincular_propiedades_eventual').length,1);
});

test('vinculacion rechaza permisos ajenos, Mexico, identidad no confirmada y ficha inactiva', async () => {
  const f = setup();
  await assert.rejects(f.call('asistenciaVincularEventualPropiedades', link(['hrm']), 'rhOtra'), e=>e.code==='permission-denied');
  await assert.rejects(f.call('asistenciaVincularEventualPropiedades', link(['mexico'])), e=>e.code==='failed-precondition');
  await assert.rejects(f.call('asistenciaVincularEventualPropiedades', link(['otra'],{confirmaIdentidad:false}), 'rhOtra'), e=>e.code==='invalid-argument');
  await assert.rejects(f.call('asistenciaVincularEventualPropiedades', link(['otra'],{nombre:'Otra Persona'}), 'rhOtra'), e=>e.code==='not-found');
  f.docs.set('asistenciaPersonal/carlos',{...f.docs.get('asistenciaPersonal/carlos'),activo:false});
  await assert.rejects(f.call('asistenciaVincularEventualPropiedades', link(), 'rhOtra'), e=>e.code==='failed-precondition');
  assert.deepEqual(f.docs.get('asistenciaPersonal/carlos').propiedadesPermitidas,['hrm']);
});

test('alta manual bloquea nombre duplicado historico de otro hotel sin importar acentos, espacios o telefono', async () => {
  const f = setup();
  await assert.rejects(f.call('asistenciaGuardarPersonal', create('ADAN   LOPEZ',['otra']), 'rhOtra'), e=>e.code==='already-exists');
  assert.equal([...f.docs.keys()].filter(k=>k.startsWith('asistenciaPersonal/')).length,1);
});

test('altas simultaneas en dos propiedades reservan un unico nombre y QR', async () => {
  const f=setup();
  const result=await Promise.allSettled([
    f.call('asistenciaGuardarPersonal',create('María   Torres Reyes',['hrm']),'rh'),
    f.call('asistenciaGuardarPersonal',create('MARIA TORRES REYES',['otra']),'rhOtra'),
  ]);
  assert.equal(result.filter(r=>r.status==='fulfilled').length,1);
  assert.equal(result.filter(r=>r.status==='rejected'&&r.reason.code==='already-exists').length,1);
  const people=[...f.docs.entries()].filter(([k,v])=>k.startsWith('asistenciaPersonal/')&&v.nombreNormalizado==='MARIA TORRES REYES');
  assert.equal(people.length,1);
  assert.equal([...f.docs.entries()].filter(([k,v])=>k.startsWith('asistenciaNombresEventuales/')&&v.nombreNormalizado==='MARIA TORRES REYES').length,1);
});

test('RH de una sola propiedad no puede editar una ficha ajena o compartida', async () => {
  const f=setup();
  const edit=create('Adan Lopez',['otra'],{empleadoId:'carlos'});
  await assert.rejects(f.call('asistenciaGuardarPersonal',edit,'rhOtra'),e=>e.code==='permission-denied');
  await f.call('asistenciaVincularEventualPropiedades',link(),'rhOtra');
  await assert.rejects(f.call('asistenciaGuardarPersonal',edit,'rhOtra'),e=>e.code==='permission-denied');
  await assert.rejects(f.call('asistenciaGuardarPersonal',create('Adan Lopez',['hrm'],{empleadoId:'carlos'}),'rh'),e=>e.code==='permission-denied');
  assert.deepEqual(f.docs.get('asistenciaPersonal/carlos').propiedadesPermitidas,['hrm','otra']);
});

test('formulario de edicion antiguo no puede borrar un vinculo nuevo inadvertidamente', async () => {
  const f=setup();
  await f.call('asistenciaVincularEventualPropiedades',link(),'rhOtra');
  await assert.rejects(f.call('asistenciaGuardarPersonal',create('Adan Lopez',['hrm'],{empleadoId:'carlos',propiedadesOriginales:['hrm']})),e=>e.code==='failed-precondition');
  assert.deepEqual(f.docs.get('asistenciaPersonal/carlos').propiedadesPermitidas,['hrm','otra']);
  await f.call('asistenciaGuardarPersonal',create('Adán López',['hrm','otra'],{empleadoId:'carlos',propiedadesOriginales:['hrm','otra']}));
  assert.deepEqual(f.docs.get('asistenciaPersonal/carlos').propiedadesPermitidas,['hrm','otra']);
});

test('catalogo de Personal devuelve todas las filas autorizadas sin tope de 600, reportes conservan contrato', async () => {
  const f=setup();
  for(let i=0;i<620;i++) f.docs.set(`asistenciaPersonal/e${i}`,{nombre:`PERSONA ${String(i).padStart(4,'0')}`,tipo:'eventual',activo:true,propiedadId:'hrm',propiedadesPermitidas:['hrm']});
  f.docs.set('asistenciaPersonal/otro',{nombre:'OTRA PERSONA',tipo:'eventual',activo:true,propiedadId:'otra',propiedadesPermitidas:['otra']});
  const result=await f.call('asistenciaListarPersonal',{tipo:'eventual',catalogoCompleto:true},'rh');
  assert.equal(result.rows.length,621);
  assert(result.rows.some(r=>r.id==='e619'));
  assert(!result.rows.some(r=>r.id==='otro'));
  assert.equal((await f.call('asistenciaListarPersonal',{tipo:'eventual'})).rows.length,600);
});

test('solo administrador elimina una ficha inactiva; conserva jornadas y clave; restaura como inactiva', async () => {
  const f=setup();
  const params={empleadoId:'carlos'};
  await assert.rejects(f.call('asistenciaEliminarEventual',params),e=>e.code==='failed-precondition');
  f.docs.set('asistenciaPersonal/carlos',{...f.docs.get('asistenciaPersonal/carlos'),activo:false});
  const jornada={empleadoId:'carlos',propiedadId:'hrm',estado:'completa',minutos:480,tarifaHoraAplicada:100};
  f.docs.set('asistenciaJornadas/old',jornada);
  await assert.rejects(f.call('asistenciaEliminarEventual',params,'rh'),e=>e.code==='permission-denied');
  await f.call('asistenciaEliminarEventual',params);
  assert.equal(f.docs.get('asistenciaPersonal/carlos').eliminado,true);
  assert.deepEqual(f.docs.get('asistenciaJornadas/old'),jornada);
  assert.equal(f.docs.get('asistenciaClaves/EVGMR-TEST').empleadoId,'carlos');
  assert.equal((await f.call('asistenciaListarPersonal',{tipo:'eventual',catalogoCompleto:true},'rh')).rows.length,0);
  assert.equal((await f.call('asistenciaListarPersonal',{tipo:'eventual',catalogoCompleto:true})).rows[0].eliminado,true);
  assert.equal((await f.call('asistenciaListarPersonal',{tipo:'eventual',propiedadId:'hrm'})).rows[0].id,'carlos');
  await assert.rejects(f.call('asistenciaConsultarEmpleado',{propiedadId:'hrm',clave:'EVGMR-TEST'},'guardia'),e=>e.code==='not-found');
  await assert.rejects(f.call('asistenciaGuardarPersonal',create('Adan Lopez',['hrm'])),e=>e.code==='already-exists');
  await assert.rejects(f.call('asistenciaGuardarPersonal',create('Adan Lopez',['hrm'],{empleadoId:'carlos'})),e=>e.code==='failed-precondition');
  await f.call('asistenciaEliminarEventual',{...params,accion:'restaurar'});
  assert.equal(f.docs.get('asistenciaPersonal/carlos').eliminado,false);
  assert.equal(f.docs.get('asistenciaPersonal/carlos').activo,false);
});

test('eliminacion rechaza jornada pendiente y programacion futura sin modificar la ficha', async () => {
  const f=setup();
  f.docs.set('asistenciaPersonal/carlos',{...f.docs.get('asistenciaPersonal/carlos'),activo:false});
  f.docs.set('asistenciaJornadas/pendiente',{empleadoId:'carlos',estado:'salida_pendiente'});
  await assert.rejects(f.call('asistenciaEliminarEventual',{empleadoId:'carlos'}),e=>e.code==='failed-precondition');
  f.docs.delete('asistenciaJornadas/pendiente');
  f.docs.set('programacionPersonal/future',{empleadoId:'carlos',fecha:'2099-01-01',activo:true});
  await assert.rejects(f.call('asistenciaEliminarEventual',{empleadoId:'carlos'}),e=>e.code==='failed-precondition');
  assert.notEqual(f.docs.get('asistenciaPersonal/carlos').eliminado,true);
});

test('autorregistro posterior a un alta manual detecta nombre normalizado sin duplicarlo', async () => {
  const f=setup();
  await f.call('asistenciaGuardarPersonal',create('María Torres Reyes',['hrm']),'rh');
  const photo=`data:image/jpeg;base64,${Buffer.concat([Buffer.from([0xff,0xd8]),Buffer.alloc(2600,0),Buffer.from([0xff,0xd9])]).toString('base64')}`;
  await assert.rejects(f.call('eventualRegistrarSolicitudPublica',{nombre:'MARIA TORRES REYES',telefono:'4159999999',puestoId:'mesero',aceptaRegistro:true,fotoRostro:photo}), e=>e.code==='already-exists');
});

test('panel contiene filtros, paginacion y acciones reservadas a Administracion', () => {
  const panel=readFileSync(new URL('../src/pages/admin/PersonalPanel.jsx',import.meta.url),'utf8');
  assert.match(panel,/visibleRows = filtered\.slice/);
  assert.match(panel,/\[10,25,50,100\]/);
  assert.match(panel,/Buscar existente/);
  assert.match(panel,/esAdmin && item\.activo === false/);
  assert.match(panel,/vincularEventualPropiedades/);
  assert.match(panel,/catalogoCompleto: true/);
  assert.match(panel,/propiedadesOriginales: originalProperties/);
});
