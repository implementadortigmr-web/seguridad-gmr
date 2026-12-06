import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {fixture} from './helpers/firebaseFixture.mjs';
import {PERMISOS as P, tienePermiso, expandirPerfilAcceso, puedeConsultarPagosEventuales} from '../shared/perfilesAcceso.js';
import {rangoPagoSemanal, construirCorteSemanal} from '../shared/pagosSemanales.js';
import {prepararFilas, resumirSemanaEventuales} from '../shared/eventualesNomina.js';
import {routeForProfile} from '../src/utils/roles.js';
const params={propiedadId:'hrm',semana:'2026-W44'};
function setup() {
 const h=fixture();h.setNow(Date.parse('2026-11-02T16:00:00Z'));
 const rh=h.docs.get('usuarios/rh');h.docs.set('usuarios/rh',{...rh,permisosFlexibles:true,permisosSistema:[...rh.permisosSistema,P.PREPARAR_PAGOS_EVENTUALES]});
 h.docs.set('usuarios/validador',{...expandirPerfilAcceso('validador_pagos'),nombre:'Validador',activo:true,propiedadesPermitidas:['hrm']});
 h.docs.set('usuarios/consulta',{rol:'supervisor',activo:true,propiedadesPermitidas:['hrm'],permisosFlexibles:true,permisosSistema:[P.CONSULTAR_PAGOS_EVENTUALES]});
 const journey=(date,extra={})=>({empleadoId:'carlos',empleadoNombre:'Carlos de prueba',claveEmpleado:'EVGMR-TEST',tipoPersonal:'eventual',propiedadId:'hrm',fechaJornada:date,puestoNombre:'Mesero',estado:'completa',tarifaHoraAplicada:100,entradaEn:h.Timestamp.fromMillis(Date.parse(`${date}T13:00:00Z`)),salidaEn:h.Timestamp.fromMillis(Date.parse(`${date}T21:00:00Z`)),...extra});
 h.docs.set('asistenciaJornadas/j1',journey('2026-10-26'));
 h.docs.set('asistenciaJornadas/j2',journey('2026-10-27'));
 h.docs.set('asistenciaJornadas/j3',journey('2026-10-28',{propiedadId:'otra'}));
 h.docs.set('asistenciaJornadas/j4',journey('2026-10-29',{tipoPersonal:'practicante'}));
 h.docs.set('asistenciaJornadas/j5',journey('2026-11-02'));
 return {...h,journey};
}
const consulta=(h,uid='rh',args=params)=>h.call('pagosConsultarSemana',args,uid);
const envio=(h,v,uid='rh',extra={})=>h.call('pagosEnviarValidacion',{...params,revision:v.revision,estadoEsperado:v.estado,huellaEsperada:v.vivo?.huella,...extra},uid);
const resolver=(h,v,accion='autorizar',uid='validador',extra={})=>h.call('pagosResolverValidacion',{...params,revision:v.revision,estadoEsperado:v.estado,huellaEsperada:v.version?.huella,accion,...extra},uid);
const code=c=>e=>e.code===c;
const read=p=>fs.readFileSync(new URL('../'+p,import.meta.url),'utf8');

test('el nuevo perfil solo valida pagos; el RH anterior no recibe permisos nuevos automáticamente',()=>{
 const v={...expandirPerfilAcceso('validador_pagos'),activo:true};assert(tienePermiso(v,P.VALIDAR_PAGOS_EVENTUALES));assert(!tienePermiso(v,P.ADMINISTRAR_PERSONAL));assert(!tienePermiso(v,P.REPORTES_EVENTUALES));assert(!tienePermiso(v,P.PREPARAR_PAGOS_EVENTUALES));assert(puedeConsultarPagosEventuales(v));assert.equal(routeForProfile(v),'/portal');assert.equal(routeForProfile(v,true),'');
 assert(!puedeConsultarPagosEventuales({...expandirPerfilAcceso('rh'),activo:true}));assert.equal(routeForProfile({...v,permisosFlexibles:true,permisosSistema:[]}), '');
});
test('semana ISO válida y cálculo idéntico a reporte; asignaciones de 10h preservadas',()=>{
 const h=setup();const rango=rangoPagoSemanal('2026-W44');assert.equal(rango.desde,'2026-10-26');assert.equal(rango.hasta,'2026-11-01');assert.throws(()=>rangoPagoSemanal('2025-W53'));assert.throws(()=>rangoPagoSemanal('2026-W00'));
 const j=h.journey('2026-10-26',{id:'a',programacionId:'p',salidaEn:h.Timestamp.fromMillis(Date.parse('2026-10-26T23:00:00Z'))});
 const prepared=prepararFilas([j],[],[{id:'p',horaInicio:'07:00',horaFin:'17:00',minutosDuracion:600}]);
 const c=construirCorteSemanal(prepared,rango,'America/Mexico_City');assert.equal(c.totalCentavos,100000);assert.equal(c.personas[0].horasNormales,10);assert.equal(c.personas[0].horasExtra,0);assert.equal(c.totalCentavos,Math.round(resumirSemanaEventuales(prepared,rango).totals.total*100));assert.equal(c.bloqueos.length,0);
});
test('previa calculada en servidor contiene solo propiedad, tipo y semana seleccionados, no contiene QR ni fotos',async()=>{
 const h=setup(),v=await consulta(h);assert.equal(v.estado,'borrador');assert.equal(v.vivo.corte.totalJornadas,2);assert.equal(v.vivo.corte.totalCentavos,160000);assert.equal(v.vivo.corte.personas.length,1);assert.equal(v.vivo.corte.personas[0].empleadoId,'carlos');assert(!JSON.stringify(v).includes('EVGMR-TEST'));assert.equal(v.vivo.corte.bloqueos.length,0);
 assert.equal((await consulta(h,'validador')).vivo,null);assert.equal((await consulta(h,'consulta')).vivo,null);
 await assert.rejects(consulta(h,'guardia'),code('permission-denied'));await assert.rejects(consulta(h,'validador',{...params,propiedadId:'otra'}),code('permission-denied'));
});
test('no se puede enviar semana en curso, abierta o con tarifa inválida',async()=>{
 const h=setup();h.setNow(Date.parse('2026-10-30T16:00:00Z'));let v=await consulta(h);assert.equal(v.semanaTerminada,false);await assert.rejects(envio(h,v),code('failed-precondition'));
 h.setNow(Date.parse('2026-11-02T16:00:00Z'));h.docs.set('asistenciaJornadas/j1',{...h.docs.get('asistenciaJornadas/j1'),estado:'abierta',salidaEn:null});v=await consulta(h);assert(v.vivo.corte.bloqueos.length);await assert.rejects(envio(h,v),code('failed-precondition'));
 h.docs.set('asistenciaJornadas/j1',h.journey('2026-10-26',{tarifaHoraAplicada:0}));v=await consulta(h);assert(v.vivo.corte.bloqueos.some(x=>x.includes('Tarifa en cero')));await assert.rejects(envio(h,v),code('failed-precondition'));
});
test('enviar congela importes, validar con otra cuenta; el cliente no determina el total',async()=>{
 const h=setup();const v=await consulta(h);await assert.rejects(envio(h,v,'validador'),code('permission-denied'));
 const r=await envio(h,v,'rh',{totalCentavos:1});assert.equal(r.revision,1);
 const p=await consulta(h,'validador');assert.equal(p.estado,'pendiente');assert.equal(p.version.corte.totalCentavos,160000);assert.equal(p.puedeAutorizar,true);
 await assert.rejects(resolver(h,p,'autorizar','consulta'),code('permission-denied'));
 await assert.rejects(resolver(h,p,'autorizar','rh'),code('permission-denied'));
 const rh=h.docs.get('usuarios/rh');h.docs.set('usuarios/rh',{...rh,permisosSistema:[...rh.permisosSistema,P.VALIDAR_PAGOS_EVENTUALES]});await assert.rejects(resolver(h,p,'autorizar','rh'),code('permission-denied'));
 await resolver(h,p);const done=await consulta(h,'consulta');assert.equal(done.estado,'autorizada');assert.equal(done.version.corte.totalCentavos,160000);assert.deepEqual(done.historial.map(x=>x.accion),['enviada','autorizada']);assert.equal(done.historial.at(-1).usuarioId,'validador');
 assert.equal([...h.docs.keys()].filter(k=>k.includes('/versionesPago/')).length,1);
});
test('corregir checada después de vista o envío obliga a nueva revisión; mantiene versión histórica',async()=>{
 const h=setup();let v=await consulta(h);h.docs.set('asistenciaJornadas/j1',h.journey('2026-10-26',{tarifaHoraAplicada:120}));await assert.rejects(envio(h,v),code('aborted'));
 v=await consulta(h);await envio(h,v);let p=await consulta(h,'validador');const old=p.version.corte.totalCentavos;h.docs.set('asistenciaJornadas/j2',h.journey('2026-10-27',{tarifaHoraAplicada:150}));p=await consulta(h,'validador');assert.equal(p.desactualizado,true);assert.equal(p.puedeAutorizar,false);await assert.rejects(resolver(h,p),code('failed-precondition'));
 await resolver(h,p,'devolver','validador',{motivo:'Revisar tarifa'});v=await consulta(h);assert.equal(v.estado,'devuelta');assert.equal(v.vivo.corte.totalCentavos,216000);await envio(h,v);p=await consulta(h,'validador');assert.equal(p.revision,2);assert.equal(p.desactualizado,false);await resolver(h,p);
 const oldRead=await consulta(h,'consulta',{...params,revisionConsulta:1});assert.equal(oldRead.revisionHistorica.corte.totalCentavos,old);assert.equal(oldRead.version.corte.totalCentavos,216000);
});
test('retiro requiere constancia de no entrega, mantiene historia y no permite retirar si inició entrega',async()=>{
 const h=setup();await envio(h,await consulta(h));await resolver(h,await consulta(h,'validador'));let v=await consulta(h,'validador');
 await assert.rejects(resolver(h,v,'retirar','validador',{motivo:'Corregir jornada'}),code('failed-precondition'));
 const key=[...h.docs.keys()].find(k=>k.startsWith('pagosSemanalesEventuales/')&&k.split('/').length===2);h.docs.set(key,{...h.docs.get(key),entregaIniciada:true});
 await assert.rejects(resolver(h,v,'retirar','validador',{motivo:'Corregir jornada',confirmoSinEntrega:true}),code('failed-precondition'));
 h.docs.set(key,{...h.docs.get(key),entregaIniciada:false});await resolver(h,v,'retirar','validador',{motivo:'Corregir jornada',confirmoSinEntrega:true});v=await consulta(h);assert.equal(v.estado,'devuelta');assert.equal(v.historial.at(-1).accion,'autorizacion_retirada');assert.equal(v.version.corte.totalCentavos,160000);
});
test('envío y autorización simultáneos solo registran una transición',async()=>{
 const h=setup(),v=await consulta(h);const attempts=await Promise.allSettled([envio(h,v),envio(h,v)]);assert.equal(attempts.filter(x=>x.status==='fulfilled').length,1);const p=await consulta(h,'validador');const auth=await Promise.allSettled([resolver(h,p),resolver(h,p)]);assert.equal(auth.filter(x=>x.status==='fulfilled').length,1);assert.equal((await consulta(h,'validador')).historial.length,2);
});
test('revocación y propiedad se comprueban de nuevo antes de modificar; la autoautorización también aplica a admin',async()=>{
 const h=setup();await envio(h,await consulta(h));let p=await consulta(h,'validador');h.docs.set('usuarios/validador',{...h.docs.get('usuarios/validador'),activo:false});await assert.rejects(resolver(h,p),code('permission-denied'));
 const h2=setup();await envio(h2,await consulta(h2,'admin'),'admin');p=await consulta(h2,'admin');await assert.rejects(resolver(h2,p,'autorizar','admin'),code('permission-denied'));
});
test('vinculación de programación faltante se bloquea salvo snapshot válido; las correcciones resueltas conservan evidencia',async()=>{
 const h=setup();h.docs.set('asistenciaJornadas/j1',h.journey('2026-10-26',{programacionId:'no_existe'}));let v=await consulta(h);assert(v.vivo.corte.bloqueos.some(x=>x.includes('turno asignado')));await assert.rejects(envio(h,v),code('failed-precondition'));
 h.docs.set('asistenciaJornadas/j1',h.journey('2026-10-26',{programacionId:'no_existe',minutosTurnoPlanificado:600,horaInicioPlanificada:'07:00',horaFinPlanificada:'17:00'}));v=await consulta(h);assert.equal(v.vivo.corte.bloqueos.length,0);
});
test('cálculo compartido idéntico entre portal y Functions, colección privada y menú integrado',()=>{
 assert.equal(read('shared/eventualesNomina.js'),read('functions/eventualesNomina.js'));assert.equal(read('shared/pagosSemanales.js'),read('functions/pagosSemanales.js'));assert.match(read('firestore.rules'),/match \/pagosSemanalesEventuales\/\{documento=\*\*\} \{\s*allow read, write: if false/);
 assert.match(read('src/context/AuthContext.jsx'),/VALID_ROLES = .*validador_pagos/);for(const f of ['src/pages/admin/AdminDashboard.jsx','src/pages/rh/RHDashboard.jsx'])assert.match(read(f),/ValidacionPagosPanel/);
});
