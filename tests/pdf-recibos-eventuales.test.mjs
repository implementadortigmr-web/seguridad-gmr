import assert from 'node:assert/strict';
import test from 'node:test';
import { dinero, rangoSemanaISO, resumirSemanaEventuales } from '../shared/eventualesNomina.js';
import { dibujarRecibosEventuales } from '../src/services/pdfRecibosEventuales.js';
import { PdfDrawingRecorder, visibleText } from './helpers/pdfDrawingRecorder.mjs';

const propiedad = { nombre: 'Hotel Real de Minas' };
const rango = rangoSemanaISO('2026-W45');
const folio = 'EV-HRM-2026-S45';

function jornada(index, empleadoId = 'persona') {
  const fecha = rango.dias[Math.floor(index / 4) % 7];
  const hora = String(5 + index % 4 * 3).padStart(2, '0');
  const entradaEn = new Date(`${fecha}T${hora}:00:00-06:00`);
  return {
    id: `j${index}`, empleadoId, empleadoNombre: empleadoId.toUpperCase(), puestoNombre: 'Servicio',
    fechaJornada: fecha, estado: 'completa', entradaEn,
    salidaEn: new Date(entradaEn.getTime() + 2 * 3600000), tarifaHoraAplicada: 100,
  };
}

function dibujar(jornadas) {
  const doc = new PdfDrawingRecorder();
  doc.internal.pageSize = { getWidth: () => 612, getHeight: () => 792 };
  return dibujarRecibosEventuales(doc, { propiedad, rango, folio, summary: resumirSemanaEventuales(jornadas, rango) });
}

test('El recibo con siete jornadas imprime los siete renglones y distingue fechas de jornadas', () => {
  const doc = dibujar(Array.from({ length: 7 }, (_, i) => jornada(i)));
  const texto = visibleText(doc);
  assert.equal(doc.getNumberOfPages(), 1);
  assert.equal(texto.split('\n').filter(linea => rango.dias.includes(linea)).length, 7);
  assert.match(texto, /Días trabajados: 2\nJornadas: 7/);
  assert.match(texto, /Recibo 01 de 01/);
  assert(texto.includes(`Total a pagar: ${dinero(1400)}`));
});

test('La continuación repite encabezado y folio, imprime el total una sola vez y mantiene el siguiente número de recibo', () => {
  const filas = Array.from({ length: 28 }, (_, i) => jornada(i));
  const doc = dibujar([...filas, jornada(0, 'segunda')]);
  const texto = visibleText(doc);
  assert.equal(texto.split('\n').filter(linea => rango.dias.includes(linea)).length, 29);
  assert.equal(texto.split('\n').filter(linea => linea === 'Recibo 01 de 02').length, 2);
  assert.equal(texto.split('\n').filter(linea => linea === 'Recibo 02 de 02').length, 1);
  assert.match(texto, /Hoja 1 de 2/);
  assert.match(texto, /Hoja 2 de 2/);
  assert.equal(texto.match(/Firma del empleado/g).length, 2);
  assert.equal(texto.match(/Total a pagar/g).length, 2);
  for (const op of doc.pages.flat().filter(op => ['rect', 'roundedRect'].includes(op.op))) {
    assert(op.y >= 25 && op.y + op.h <= 767, JSON.stringify(op));
  }
});
