import test from 'node:test';
import assert from 'node:assert/strict';
import {resumirSemanaEventuales,rangoSemanaISO} from '../src/modules/asistencia/utils/eventualesNomina.js';
import {filtrarResumenEventuales,filtrarDetalleEventuales,paginarEventuales,opcionesPuestosEventuales,estadoFiltroJornada} from '../src/modules/asistencia/utils/filtrosEventuales.js';
const rango=rangoSemanaISO('2026-W49');
const completa=(id,empleadoId,nombre,puesto,fecha,extra={})=>({id,empleadoId,empleadoNombre:nombre,claveEmpleado:'QR-'+empleadoId,puestoNombre:puesto,fechaJornada:fecha,entradaEn:fecha+'T07:00:00Z',salidaEn:fecha+'T15:00:00Z',tarifaHoraAplicada:100,estado:'completa',...extra});
const summary=()=>resumirSemanaEventuales([completa('a','a','Adán López','Mesero','2026-12-01'),completa('b','a','Adán López','Seguridad','2026-12-02'),completa('c','b','Adán López','Cocina','2026-12-01'),completa('d','c','María Torres','Mesero','2026-12-02',{salidaEn:null,estado:'salida_pendiente',requiereRevision:true})],rango);
test('búsqueda sin acentos y por clave; selección de persona por identificador conserva homónimos',()=>{
 const s=summary();assert.equal(filtrarResumenEventuales(s.personas,{busqueda:'adan lopez'}).length,2);assert.equal(filtrarResumenEventuales(s.personas,{busqueda:'qr-a'}).length,1);
 assert.deepEqual(filtrarDetalleEventuales(s.personas,{personaId:'a'}).map(x=>x.jornada.id),['a','b']);
});
test('filtros combinados por puesto, fecha y estado mantienen datos originales y totales',()=>{
 const s=summary(),original=JSON.stringify(s);assert.equal(s.totals.total,2400);assert.equal(filtrarResumenEventuales(s.personas,{puesto:'SEGURIDAD'})[0].total,1600);
 assert.deepEqual(filtrarDetalleEventuales(s.personas,{puesto:'SEGURIDAD',fecha:'2026-12-02',estado:'completa'}).map(x=>x.jornada.id),['b']);
 assert.equal(filtrarResumenEventuales(s.personas,{estado:'pendientes'}).length,1);assert.equal(filtrarDetalleEventuales(s.personas,{estado:'revision'}).length,1);assert.equal(filtrarDetalleEventuales(s.personas,{estado:'pendientes'}).length,1);
 assert.deepEqual(opcionesPuestosEventuales(s.personas).map(x=>x.value),['COCINA','MESERO','SEGURIDAD']);assert.equal(JSON.stringify(s),original);
});
test('paginación cubre todo el catálogo y se ajusta al reducir filtros',()=>{
 const rows=Array.from({length:135},(_,i)=>i);const last=paginarEventuales(rows,14,10);assert.equal(last.desde,131);assert.equal(last.hasta,135);assert.equal(last.rows.length,5);assert.deepEqual(Array.from({length:14},(_,i)=>paginarEventuales(rows,i+1,10).rows).flat(),rows);assert.equal(paginarEventuales([1],14,25).pagina,1);assert.equal(paginarEventuales([],14,25).desde,0);
});
test('orden cronológico de detalle no modifica el orden de los registros originales',()=>{
 const s=summary();const before=JSON.stringify(s);const detail=filtrarDetalleEventuales(s.personas,{orden:'reciente'});assert.equal(detail[0].jornada.fechaJornada,'2026-12-02');assert.equal(JSON.stringify(s),before);assert.equal(estadoFiltroJornada(detail.find(x=>x.jornada.id==='d').jornada),'revision');
});
