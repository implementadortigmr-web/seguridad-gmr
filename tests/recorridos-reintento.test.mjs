import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const archivo = nombre => readFile(new URL("../src/services/" + nombre, import.meta.url), "utf8");
const modulo = fuente => "data:text/javascript;base64," + Buffer.from(fuente).toString("base64");

// Ejecuta los servicios de la APK contra adaptadores en memoria.
test("rechazo al leer miniatura, reapertura, fallo al guardar y reintento conservan una sola foto y confirman el cierre", async () => {
  const objetos = new Set();
  const documentos = new Map();
  const local = { id: "ev1", foto: {}, puntoId: "p1", puntoNombre: "Entrada" };
  let negarLectura = true;
  let negarEscritura = true;
  let cargas = 0;
  globalThis.gmrPrueba = {
    storage: {}, db: {}, Timestamp: {}, serverTimestamp: () => 100,
    ref: (_, ruta) => ruta, doc: (_, coleccion, id) => coleccion + "/" + id,
    compressImage: async foto => foto, createThumbnail: async foto => foto,
    uploadBytes: async ruta => { cargas++; objetos.add(ruta); },
    getDownloadURL: async ruta => {
      if (negarLectura && ruta.endsWith("_thumb.jpg")) {
        throw Object.assign(new Error(), { code: "storage/unauthorized" });
      }
      assert.ok(objetos.has(ruta));
      return "url:" + ruta;
    },
    localDb: { evidencias: { update: async (id, campos) => {
      assert.equal(id, local.id);
      Object.assign(local, campos);
    } } },
    setDoc: async (ruta, datos, opciones) => {
      assert.equal(opciones.merge, true);
      if (negarEscritura) throw new Error("Fallo de confirmación");
      documentos.set(ruta, datos);
    },
  };
  try {
    const storage = (await archivo("storageService.js")).replace(/^import .*?;\r?\n/gm, "");
    const storageURL = modulo("const { storage, localDb, ref, uploadBytes, getDownloadURL, compressImage, createThumbnail } = globalThis.gmrPrueba;\n" + storage);
    const reporte = (await archivo("reportSyncService.js")).replace(/^import [\s\S]*?;\r?\n/gm, "");
    const { subirRecorridoConFotos } = await import(modulo(
      "import {subirFotoEvidencia} from " + JSON.stringify(storageURL) + ";\n" +
      "const { db, doc, Timestamp, serverTimestamp, setDoc } = globalThis.gmrPrueba;\n" + reporte));
    const ejecutar = () => subirRecorridoConFotos({
      ejecucion: { id: "r1", guardiaId: "g1", propiedadId: "hrm", plantillaId: "ruta" },
      evidencias: [{ ...local }],
    });
    await assert.rejects(ejecutar, /consultar el enlace.*storage\/unauthorized/);
    assert.equal(documentos.size, 0);
    assert.equal(objetos.size, 2);
    negarLectura = false;
    await assert.rejects(ejecutar, /Fallo de confirmación/);
    assert.equal(documentos.size, 0);
    negarEscritura = false;
    await ejecutar();
    assert.equal(cargas, 2);
    assert.equal(documentos.size, 2);
    const recorrido = documentos.get("ejecucionesRecorridos/r1");
    assert.equal(recorrido.sincronizado, true);
    assert.equal(recorrido.totalFotos, 1);
    const evidencia = documentos.get("evidenciasPuntos/ev1");
    assert.equal(evidencia.fotoThumbUrl, "url:" + local.avanceMiniatura);
    assert.equal("avanceFoto" in evidencia, false);
  } finally {
    delete globalThis.gmrPrueba;
  }
});

test("un recorrido de 38 evidencias reintenta por ID y confirma el encabezado al final", async () => {
  const documentos = new Map();
  const confirmadas = [];
  let fallarEvidencia = true;
  const cabecera = "ejecucionesRecorridos/r38";
  globalThis.gmrEscriturasPrueba = {
    db: {},
    doc: (_, coleccion, id) => coleccion + "/" + id,
    serverTimestamp: () => 100,
    subirFotoEvidencia: async () => ({ fotoSincronizada: true }),
    setDoc: async (ruta, data, opciones) => {
      assert.equal(opciones.merge, true);
      if (fallarEvidencia && ruta === "evidenciasPuntos/ev4") {
        throw new Error("Fallo temporal de confirmación");
      }
      if (ruta === cabecera) assert.equal(documentos.size, 38);
      confirmadas.push(ruta);
      documentos.set(ruta, data);
    },
  };

  try {
    const fuente = (await archivo("reportSyncService.js")).replace(/^import [\s\S]*?;\r?\n/gm, "");
    const { subirRecorridoConFotos } = await import(modulo(
      "const { db, doc, serverTimestamp, subirFotoEvidencia, setDoc } = globalThis.gmrEscriturasPrueba;\n" + fuente));
    const carga = {
      ejecucion: { id: "r38", guardiaId: "g1", propiedadId: "hrm", plantillaId: "ruta" },
      evidencias: Array.from({ length: 38 }, (_, i) => ({
        id: `ev${i}`, puntoId: `p${i}`, puntoNombre: `Punto ${i}`,
      })),
    };
    await assert.rejects(subirRecorridoConFotos(carga), /Fallo temporal/);
    assert.ok(documentos.size > 0 && documentos.size < 38);
    assert.equal(documentos.has(cabecera), false);

    fallarEvidencia = false;
    const resultado = await subirRecorridoConFotos(carga);
    assert.equal(resultado.totalEvidencias, 38);
    assert.equal(resultado.totalFotos, 38);
    assert.equal(documentos.size, 39);
    assert.equal(documentos.get(cabecera).sincronizado, true);
    assert.equal(documentos.get(cabecera).totalEvidencias, 38);
    assert.equal(confirmadas.at(-1), cabecera);
  } finally {
    delete globalThis.gmrEscriturasPrueba;
  }
});
