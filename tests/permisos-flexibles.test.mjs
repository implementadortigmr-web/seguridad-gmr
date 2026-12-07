import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {fixture} from './helpers/firebaseFixture.mjs';
import {PERMISOS as P, CATALOGO_PERMISOS, permisosAsignablesParaRol, permisosEfectivos, tienePermiso, puedeOperarAPK, puedeSolicitarRequisicion, puedeAutorizarRequisicion} from '../shared/perfilesAcceso.js';
import {routeForProfile} from '../src/utils/roles.js';
const base = {propiedadId:'hrm', departamentoSolicitante:'Cocina', puestoId:'mesero', horarioId:'dia', cantidadPersonas:2, fechaDesde:'2026-10-30',fechaHasta:'2026-10-31',motivo:'Fin de semana',descripcionCausa:'Apoyo a la operación.',formaPago:'Efectivo',personasPropuestas:''};
const supervisor = (extra={}) => ({rol:'supervisor',perfilAcceso:'supervisor',nombre:'Supervisor prueba',activo:true,propiedadesPermitidas:['hrm'],permisosSistema:[P.REPORTES_RECORRIDOS,P.REPORTES_INCIDENCIAS],...extra});
const read = p => fs.readFileSync(new URL('../'+p, import.meta.url),'utf8');
async function grant(h, permisos, uid='supervisor') { return h.call('seguridadActualizarPermisosUsuario',{uid,permisosSistema:permisos}); }

test('los permisos operativos son flexibles y los confidenciales y RH Van tienen roles exclusivos',()=>{
 for(const rol of ['supervisor','solicitante','rh','nominas','guardia','asistencia','validador_pagos','tesoreria']) assert.deepEqual(permisosAsignablesParaRol(rol), CATALOGO_PERMISOS.map(p=>p.value).filter(p=>(p!==P.CAPTURAR_IDENTIFICACION||rol==='rh')&&(p!==P.CONSULTAR_IDENTIFICACION||rol==='tesoreria')&&p!==P.CONSULTAR_RH_VAN));
 assert.equal(CATALOGO_PERMISOS.length,21);assert(!permisosAsignablesParaRol('supervisor').includes('*'));
 assert.deepEqual(permisosAsignablesParaRol('rh_van'),[P.CONSULTAR_RH_VAN]);
 assert.equal(read('shared/perfilesAcceso.js'),read('functions/perfilesAcceso.js'));
 assert.equal(read('shared/asistenciaDomain.js'),read('functions/asistenciaDomain.js'));
});
test('los perfiles anteriores no amplían permisos por tener valores antiguos fuera del perfil',()=>{
 const old=supervisor({permisosSistema:[P.REPORTES_RECORRIDOS,P.SOLICITAR_PERSONAL]});
 assert.deepEqual(permisosEfectivos(old),[P.REPORTES_RECORRIDOS]);assert.equal(routeForProfile(old),'/supervisor');assert.equal(puedeSolicitarRequisicion(old),false);
});
test('administrador habilita solicitudes para supervisor y conserva su rol y propiedades',async()=>{
 const h=fixture();h.docs.set('usuarios/supervisor',supervisor());
 await assert.rejects(h.call('requisicionesCrear',base,'supervisor'),e=>e.code==='permission-denied');
 await grant(h,[P.REPORTES_RECORRIDOS,P.REPORTES_INCIDENCIAS,P.SOLICITAR_PERSONAL]);
 const user=h.docs.get('usuarios/supervisor');assert.equal(user.rol,'supervisor');assert.equal(user.permisosFlexibles,true);assert.deepEqual(user.propiedadesPermitidas,['hrm']);assert.equal(routeForProfile(user),'/portal');
 assert.equal((await h.call('requisicionesCatalogos',{},'supervisor')).puedeAutorizar,false);
 const result=await h.call('requisicionesCrear',base,'supervisor');
 await h.call('requisicionesCrear',base,'solicitante');
 assert.deepEqual((await h.call('requisicionesListar',{},'supervisor')).solicitudes.map(x=>x.id),[result.requisicionId]);
 await assert.rejects(h.call('requisicionesCrear',{...base,propiedadId:'otra'},'supervisor'),e=>e.code==='permission-denied');
 await assert.rejects(h.call('requisicionesAutorizar',{requisicionId:result.requisicionId},'supervisor'),e=>e.code==='permission-denied');
 assert([...h.docs.values()].some(x=>x.accion==='actualizar_permisos_usuario'&&x.usuarioId==='supervisor'));
});
test('solicitar y autorizar son permisos independientes al personalizar la cuenta',async()=>{
 const h=fixture();h.docs.set('usuarios/supervisor',supervisor());await grant(h,[P.AUTORIZAR_REQUISICIONES_PERSONAL]);
 const user=h.docs.get('usuarios/supervisor');assert.equal(puedeSolicitarRequisicion(user),false);assert.equal(puedeAutorizarRequisicion(user),true);
 assert.equal((await h.call('requisicionesCatalogos',{},'supervisor')).puedeAutorizar,true);
 await assert.rejects(h.call('requisicionesCrear',base,'supervisor'),e=>e.code==='permission-denied');
 const created=await h.call('requisicionesCrear',base,'solicitante');
 const signed={nombre:'papeleta.pdf',contenido:Buffer.from('%PDF-1.4\n% prueba\n%%EOF').toString('base64')};
 await h.call('requisicionesAutorizar',{requisicionId:created.requisicionId,cantidadesAutorizadas:[1],respaldoFirma:signed,confirmoPapeletaFirmada:true,motivoAjuste:'Autorización parcial de prueba.'},'supervisor');
 assert.equal(h.docs.get('requisicionesPersonal/'+created.requisicionId).estado,'autorizada');
});
test('solo admin modifica permisos, no se puede otorgar comodín ni alterar admin',async()=>{
 const h=fixture();h.docs.set('usuarios/supervisor',supervisor());
 await assert.rejects(h.call('seguridadActualizarPermisosUsuario',{uid:'supervisor',permisosSistema:[P.SOLICITAR_PERSONAL]},'rh'),e=>e.code==='permission-denied');
 await assert.rejects(grant(h,['*']),e=>e.code==='invalid-argument');await assert.rejects(grant(h,['inventado']),e=>e.code==='invalid-argument');
 await assert.rejects(grant(h,[],'admin'),e=>e.code==='failed-precondition');assert.equal(h.docs.get('usuarios/supervisor').permisosFlexibles,undefined);
});
test('revocar permisos explícitos bloquea nuevas operaciones incluso con sesión previa',async()=>{
 const h=fixture();h.docs.set('usuarios/supervisor',supervisor());await grant(h,[P.SOLICITAR_PERSONAL]);await h.call('requisicionesCrear',base,'supervisor');await grant(h,[]);
 assert.equal(routeForProfile(h.docs.get('usuarios/supervisor')),'');await assert.rejects(h.call('requisicionesCrear',base,'supervisor'),e=>e.code==='permission-denied');
});
test('las rutas antiguas se conservan y la APK depende de los permisos explícitos',()=>{
 assert.equal(routeForProfile(supervisor(),true),'');assert.equal(routeForProfile(supervisor({permisosFlexibles:true,permisosSistema:[P.OPERAR_RECORRIDOS]}),true),'/guardia');
 const flex=supervisor({permisosFlexibles:true,permisosSistema:[P.OPERAR_RECORRIDOS]});assert(puedeOperarAPK(flex,P.OPERAR_RECORRIDOS));assert(!puedeOperarAPK(flex,P.OPERAR_ASISTENCIA));
 assert.equal(routeForProfile({rol:'guardia',activo:true},true),'/guardia');assert.equal(routeForProfile({rol:'nominas',activo:true}),'/nominas');assert.equal(routeForProfile({rol:'administrador',activo:true},true),'');
});
test('los permisos de personal no permiten crear personal México ni consultar tipos no concedidos',async()=>{
 const h=fixture();h.docs.set('usuarios/supervisor',supervisor());await grant(h,[P.ADMINISTRAR_PERSONAL]);
 await assert.rejects(h.call('asistenciaGuardarPersonal',{tipo:'personal_mexico'},'supervisor'),e=>e.code==='permission-denied');
 h.docs.set('asistenciaPersonal/mexico',{nombre:'Otro tipo',tipo:'personal_mexico',propiedadId:'hrm',propiedadesPermitidas:['hrm']});
 const result=await h.call('asistenciaListarPersonal',{propiedadId:'hrm'},'supervisor');assert(result.rows.every(r=>r.tipo!=='personal_mexico'));
});
test('reglas contienen el catálogo flexible y protección del ámbito de reportes',()=>{
 const permisosEnReglas = CATALOGO_PERMISOS.filter(p => p.value !== P.CONSULTAR_RH_VAN);
 const reglas = read('firestore.rules');
 assert.match(reglas, /permisosFlexiblesActivos\(\)/);
 for (const permiso of permisosEnReglas) assert(reglas.includes(`'${permiso.value}'`));
 const archivos = read('storage.rules');
 assert.match(archivos, /perfilFlexibleCaptura\(perfil, permisos\)/);
 for (const permiso of ['operacion.recorridos', 'operacion.incidencias', 'operacion.asistencia',
   'reportes.recorridos', 'reportes.incidencias', 'reportes.eventuales', 'reportes.practicantes', 'reportes.mexico']) {
   assert(archivos.includes(`'${permiso}'`));
 }
 assert.match(reglas, /puedeLeerCapturaSeguridad\(perfilActual\(\), resource\.data, 'operacion\.recorridos', 'reportes\.recorridos'\)/);
 assert.match(reglas, /puedeLeerCapturaSeguridad\(perfilActual\(\), resource\.data, 'operacion\.incidencias', 'reportes\.incidencias'\)/);
 assert.match(reglas, /permisoCapturaSeguridad\(perfil, permisoReporte, 'supervisor'\)\s*&& puedeVerPropiedadCaptura\(perfil, datos\)/);
 assert.match(read('src/services/reportesRecorridosService.js'),/where\('propiedadId', '==', id\)/);
 assert.match(read('src/services/incidenciasAdminService.js'),/where\("propiedadId", "==", id\)/);
});
