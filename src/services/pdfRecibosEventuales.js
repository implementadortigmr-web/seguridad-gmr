import { dinero, horaTexto } from '../../shared/eventualesNomina.js';
import { fechaSalidaTexto, tiempoMs } from '../../shared/operacionEventuales.js';

const MARGEN_VERTICAL = 25;
const MARGEN_HORIZONTAL = 28;
const SEPARACION = 14;
const ALTO_TABLA = 22;
const ALTO_RENGLON = 19;
const ALTO_FIRMAS_Y_TOTAL = 108;

function dibujarEncabezado(doc, { propiedad, rango, folio, logo, recibo, totalRecibos, parte, partes, nombre, puesto, margenNombre, y, ancho }) {
  const x = MARGEN_HORIZONTAL;
  doc.setFillColor(16, 40, 58);
  doc.roundedRect(x, y, ancho, 58, 10, 10, 'F');
  doc.rect(x, y + 48, ancho, 10, 'F');
  if (logo) doc.addImage(logo, 'PNG', x + 16, y + 14, 145, 30, undefined, 'FAST');
  doc.setTextColor(255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text(propiedad.nombre, x + (logo ? 178 : 16), y + 24, { maxWidth: logo ? ancho - 323 : ancho - 161 });
  doc.setFontSize(8.5);
  doc.text(`Folio: ${folio}`, x + ancho - 16, y + 18, { align: 'right' });
  doc.setFontSize(8);
  doc.text(`Recibo ${String(recibo).padStart(2, '0')} de ${String(totalRecibos).padStart(2, '0')}`, x + ancho - 16, y + 33, { align: 'right' });
  if (partes > 1) doc.text(`Hoja ${parte} de ${partes}`, x + ancho - 16, y + 47, { align: 'right' });

  doc.setTextColor(30, 35, 42);
  doc.setFontSize(12.5);
  doc.text(nombre, x + ancho / 2, y + 82, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  const linea = y + 104 + margenNombre;
  doc.text(puesto, x + 15, linea);
  doc.text(`Semana: ${rango.week}`, x + 190, linea);
  doc.text(`Periodo: ${rango.desde} a ${rango.hasta}`, x + 300, linea);
}

function dibujarJornadas(doc, jornadas, y, ancho) {
  const x = MARGEN_HORIZONTAL + 15;
  const espacio = ancho - 30;
  const columnas = [
    ['Fecha', 0.17], ['Entrada', 0.1], ['Salida', 0.1], ['Fecha salida', 0.17],
    ['Horas', 0.11], ['Tarifa', 0.17], ['Pago', 0.18],
  ];
  function escribirFila(valores, alto, fondo, texto, estilo, tamano) {
    doc.setFillColor(...fondo);
    doc.rect(x, y, espacio, alto, 'F');
    doc.setTextColor(...texto);
    doc.setFont('helvetica', estilo);
    doc.setFontSize(tamano);
    let cursor = x + 5;
    valores.forEach((valor, i) => {
      doc.text(String(valor), cursor, y + 13);
      cursor += columnas[i][1] * espacio;
    });
    y += alto;
  }
  escribirFila(columnas.map(columna => columna[0]), ALTO_TABLA, [183, 86, 74], [255, 255, 255], 'bold', 8);
  jornadas.forEach((row, indice) => {
    const calc = row.calculoPago;
    escribirFila([
      row.fechaJornada || '-',
      horaTexto(row.entradaEn, row.zonaHoraria),
      horaTexto(row.salidaEn, row.zonaHoraria),
      fechaSalidaTexto(row.salidaEn, row.zonaHoraria),
      calc.pendiente ? '-' : calc.horasPagables.toFixed(2),
      dinero(calc.tarifa),
      calc.pendiente ? '-' : dinero(calc.total),
    ], ALTO_RENGLON, indice % 2 ? [248, 248, 248] : [238, 235, 230], [45, 45, 45], 'normal', 7.8);
  });
  return y;
}

function dibujarTotalYFirmas(doc, persona, y, ancho, fondo) {
  const x = MARGEN_HORIZONTAL;
  const dias = new Set(persona.jornadas.filter(row => row.calculoPago.pagable && row.fechaJornada)
    .map(row => row.fechaJornada)).size;
  const boxY = y + 8;
  doc.setFillColor(238, 235, 230);
  doc.roundedRect(x + 15, boxY, ancho - 30, 54, 6, 6, 'F');
  doc.setTextColor(45, 45, 45);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.text(`Días trabajados: ${dias}`, x + 28, boxY + 18);
  doc.text(`Jornadas: ${persona.jornadas.length}`, x + 140, boxY + 18);
  doc.text(`Horas: ${persona.horasPagables.toFixed(2)}`, x + 227, boxY + 18);
  doc.text(`Normales: ${persona.horasNormales.toFixed(2)}`, x + 320, boxY + 18);
  doc.text(`Extra: ${persona.horasExtra.toFixed(2)}`, x + 435, boxY + 18);
  doc.text(`Sueldo: ${dinero(persona.pagoNormal)}`, x + 28, boxY + 40);
  doc.text(`Horas extra: ${dinero(persona.pagoExtra)}`, x + 210, boxY + 40);
  doc.setTextColor(156, 57, 46);
  doc.text(`Total a pagar: ${dinero(persona.total)}`, x + ancho - 28, boxY + 40, { align: 'right' });

  doc.setDrawColor(180);
  doc.line(x + 45, fondo - 22, x + 220, fondo - 22);
  doc.line(x + ancho - 220, fondo - 22, x + ancho - 45, fondo - 22);
  doc.setTextColor(80);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.text('Firma del empleado', x + 132, fondo - 9, { align: 'center' });
  doc.text('Firma de autorización', x + ancho - 132, fondo - 9, { align: 'center' });
}

export function dibujarRecibosEventuales(doc, { propiedad, rango, summary, folio, logo }) {
  const ancho = doc.internal.pageSize.getWidth() - MARGEN_HORIZONTAL * 2;
  const limite = doc.internal.pageSize.getHeight() - MARGEN_VERTICAL;
  let y = MARGEN_VERTICAL;
  let recibosPagina = 0;

  summary.personas.forEach((persona, indice) => {
    const jornadas = [...persona.jornadas].sort((a, b) =>
      String(a.fechaJornada).localeCompare(String(b.fechaJornada)) || (tiempoMs(a.entradaEn) ?? 0) - (tiempoMs(b.entradaEn) ?? 0)
    );
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12.5);
    const nombre = doc.splitTextToSize(String(persona.nombre || '').toLocaleUpperCase('es-MX'), ancho - 30);
    const margenNombre = (nombre.length - 1) * 15;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    const puesto = doc.splitTextToSize(`Puesto: ${persona.puesto}`, 162);
    const altoEncabezado = 122 + margenNombre + (puesto.length - 1) * 12;
    const capacidad = Math.max(1, Math.floor((limite - MARGEN_VERTICAL - altoEncabezado - ALTO_TABLA - ALTO_FIRMAS_Y_TOTAL) / ALTO_RENGLON));
    const partes = Math.max(1, Math.ceil(jornadas.length / capacidad));

    for (let parte = 1; parte <= partes; parte += 1) {
      const filas = jornadas.slice((parte - 1) * capacidad, parte * capacidad);
      const ultima = parte === partes;
      const alto = altoEncabezado + ALTO_TABLA + filas.length * ALTO_RENGLON + (ultima ? ALTO_FIRMAS_Y_TOTAL : 12);
      if (recibosPagina === 2 || (recibosPagina > 0 && (parte > 1 || y + alto > limite))) {
        doc.addPage();
        y = MARGEN_VERTICAL;
        recibosPagina = 0;
      }
      doc.setDrawColor(210, 214, 219);
      doc.roundedRect(MARGEN_HORIZONTAL, y, ancho, alto, 10, 10, 'S');
      dibujarEncabezado(doc, { propiedad, rango, folio, logo, recibo: indice + 1, totalRecibos: summary.personas.length,
        parte, partes, nombre, puesto, margenNombre, y, ancho });
      const finTabla = dibujarJornadas(doc, filas, y + altoEncabezado, ancho);
      if (ultima) dibujarTotalYFirmas(doc, persona, finTabla, ancho, y + alto);
      y += alto + SEPARACION;
      recibosPagina += 1;
    }
  });
  return doc;
}
