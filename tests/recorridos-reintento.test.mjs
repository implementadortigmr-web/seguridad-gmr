import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const archivo = nombre => readFile(new URL("../src/services/" + nombre, import.meta.url), "utf8");
const modulo = fuente => "data:text/javascript;base64," + Buffer.from(fuente).toString("base64");

// Ejecuta los servicios de la APK contra adaptadores en memoria.
test("rechazo al leer miniatura, reapertura, fallo del lote y reintento conservan una sola foto y un cierre atómico", async () => {
  const objetos = new Set();
  const documentos = new Map();
  const local = { id: "ev1", foto: {}, puntoId: "p1", puntoNombre: "Entrada" };
  let negarLectura = true;
  let negarCommit = true;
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
    writeBatch: () => {
      const cambios = [];
      return {
        set: (ruta, datos) => cambios.push([ruta, datos]),
        commit: async () => {
          if (negarCommit) throw new Error("Fallo de confirmación");
          for (const [ruta, datos] of cambios) documentos.set(ruta, datos);
        },
      };
    },
  };
  try {
    const storage = (await archivo("storageService.js")).replace(/^import .*?;\r?\n/gm, "");
    const storageURL = modulo("const { storage, localDb, ref, uploadBytes, getDownloadURL, compressImage, createThumbnail } = globalThis.gmrPrueba;\n" + storage);
    const reporte = (await archivo("reportSyncService.js")).replace(/^import [\s\S]*?;\r?\n/gm, "");
    const { subirRecorridoConFotos } = await import(modulo(
      "import {subirFotoEvidencia} from " + JSON.stringify(storageURL) + ";\n" +
      "const { db, doc, Timestamp, serverTimestamp, writeBatch } = globalThis.gmrPrueba;\n" + reporte));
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
    negarCommit = false;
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
