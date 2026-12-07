import { getDownloadURL, ref, uploadBytes } from "firebase/storage";
import { localDb } from "./offlineDb";
import { storage } from "./firebase";
import { compressImage, createThumbnail } from "../utils/image";

function limpiarRuta(valor = "") {
  return String(valor || "")
    .trim()
    .replace(/[^\w.-]/g, "_")
    .slice(0, 100);
}

function safeArray(value) {
  return Array.isArray(value) ? value : [];
}

function dataUrlToBlob(dataUrl = "") {
  if (!dataUrl || typeof dataUrl !== "string") {
    throw new Error("Firma inválida.");
  }

  const partes = dataUrl.split(",");
  const encabezado = partes[0] || "";
  const base64 = partes[1] || "";

  const mimeMatch = encabezado.match(/data:(.*?);base64/);
  const mime = mimeMatch?.[1] || "image/png";

  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);

  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }

  return new Blob([bytes], { type: mime });
}

async function sincronizarArchivoPunto({ ruta, campo, evidencia, generarImagen, metadata }) {
  const destino = ref(storage, ruta);
  const recuperando = evidencia[campo] === ruta;
  if (recuperando) {
    try {
      return await getDownloadURL(destino);
    } catch (error) {
      if (error.code !== "storage/object-not-found") {
        throw errorDeFoto("consultar el enlace", error);
      }
    }
  }

  const imagen = await generarImagen();
  try {
    await uploadBytes(destino, imagen, { contentType: "image/jpeg", customMetadata: metadata });
  } catch (error) {
    throw errorDeFoto("subir la imagen", error);
  }
  if (evidencia.id) {
    await localDb.evidencias.update(evidencia.id, { [campo]: ruta });
  }
  try {
    return await getDownloadURL(destino);
  } catch (error) {
    throw errorDeFoto("consultar el enlace", error);
  }
}

function errorDeFoto(etapa, causa) {
  const error = new Error(`Tu recorrido sigue guardado en el celular. Falló el paso de ${etapa} (${causa.code || "sin código"}).`, { cause: causa });
  error.code = causa.code;
  return error;
}

export async function subirFotoEvidencia({ evidencia, ejecucion, evidenciaId }) {
  if (!evidencia?.foto) {
    return {
      fotoSincronizada: false,
      fotoUrl: "",
      fotoStoragePath: "",
      fotoThumbUrl: "",
      fotoThumbStoragePath: "",
    };
  }

  const propiedadId = limpiarRuta(
    evidencia.propiedadId || ejecucion.propiedadId
  );
  const guardiaId = limpiarRuta(evidencia.guardiaId || ejecucion.guardiaId);
  const ejecucionId = limpiarRuta(ejecucion.id || evidencia.ejecucionId);
  const puntoId = limpiarRuta(evidencia.puntoId);

  const archivoBase = `${String(evidencia.puntoOrden || 0).padStart(
    2,
    "0"
  )}_${puntoId}_${encodeURIComponent(evidenciaId)}`;

  const fotoPath = `evidencias/${propiedadId}/${guardiaId}/${ejecucionId}/${archivoBase}.jpg`;
  const thumbPath = `evidencias/${propiedadId}/${guardiaId}/${ejecucionId}/${archivoBase}_thumb.jpg`;

  let fotoOptimizada;
  const obtenerFoto = async () => {
    fotoOptimizada ??= await compressImage(evidencia.foto);
    return fotoOptimizada;
  };
  const metadata = { ejecucionId, puntoId, guardiaId, propiedadId };
  const fotoUrl = await sincronizarArchivoPunto({
    ruta: fotoPath, campo: "avanceFoto", evidencia, generarImagen: obtenerFoto,
    metadata: { ...metadata, tipo: "foto_original" },
  });
  const fotoThumbUrl = await sincronizarArchivoPunto({
    ruta: thumbPath, campo: "avanceMiniatura", evidencia,
    generarImagen: async () => createThumbnail(await obtenerFoto()),
    metadata: { ...metadata, tipo: "thumbnail" },
  });

  return {
    fotoSincronizada: true,
    fotoUrl,
    fotoStoragePath: fotoPath,
    fotoThumbUrl,
    fotoThumbStoragePath: thumbPath,
  };
}

async function subirFotoIncidencia({ incidencia, foto, index }) {
  const propiedadId = limpiarRuta(incidencia.propiedadId);
  const guardiaId = limpiarRuta(incidencia.guardiaId);
  const incidenciaId = limpiarRuta(incidencia.id);
  const tipo = limpiarRuta(incidencia.tipo || "incidencia");

  const fotoLocal = foto?.foto || foto?.file || foto?.archivo || foto;

  if (!fotoLocal) {
    return null;
  }

  const orden = foto?.orden || index + 1;

  const archivoBase = `${String(orden).padStart(
    2,
    "0"
  )}_${tipo}_${Date.now()}`;

  const fotoPath = `incidencias/${propiedadId}/${guardiaId}/${incidenciaId}/fotos/${archivoBase}.jpg`;
  const thumbPath = `incidencias/${propiedadId}/${guardiaId}/${incidenciaId}/fotos/${archivoBase}_thumb.jpg`;

  const fotoRef = ref(storage, fotoPath);
  const thumbRef = ref(storage, thumbPath);

  const fotoOptimizada = await compressImage(fotoLocal);
  const thumbnail = await createThumbnail(fotoOptimizada);

  await Promise.all([
    uploadBytes(fotoRef, fotoOptimizada, {
      contentType: "image/jpeg",
      customMetadata: {
        incidenciaId,
        guardiaId,
        propiedadId,
        tipo: "incidencia_foto",
        orden: String(orden),
      },
    }),

    uploadBytes(thumbRef, thumbnail, {
      contentType: "image/jpeg",
      customMetadata: {
        incidenciaId,
        guardiaId,
        propiedadId,
        tipo: "incidencia_thumbnail",
        orden: String(orden),
      },
    }),
  ]);

  const [fotoUrl, fotoThumbUrl] = await Promise.all([
    getDownloadURL(fotoRef),
    getDownloadURL(thumbRef),
  ]);

  return {
    id: foto?.id || `${incidenciaId}_foto_${orden}`,
    orden,
    nombreArchivo: foto?.nombreArchivo || `foto_${orden}.jpg`,
    fotoSincronizada: true,
    fotoUrl,
    fotoStoragePath: fotoPath,
    fotoThumbUrl,
    fotoThumbStoragePath: thumbPath,
  };
}

async function subirFirmaIncidencia({ incidencia, nombreFirma, firmaDataUrl }) {
  if (!firmaDataUrl || typeof firmaDataUrl !== "string") {
    return null;
  }

  if (firmaDataUrl.startsWith("http")) {
    return {
      url: firmaDataUrl,
      storagePath: "",
      sincronizada: true,
    };
  }

  const propiedadId = limpiarRuta(incidencia.propiedadId);
  const guardiaId = limpiarRuta(incidencia.guardiaId);
  const incidenciaId = limpiarRuta(incidencia.id);
  const firmaNombreLimpio = limpiarRuta(nombreFirma);

  const firmaBlob = dataUrlToBlob(firmaDataUrl);

  const firmaPath = `incidencias/${propiedadId}/${guardiaId}/${incidenciaId}/firmas/${firmaNombreLimpio}_${Date.now()}.png`;
  const firmaRef = ref(storage, firmaPath);

  await uploadBytes(firmaRef, firmaBlob, {
    contentType: "image/png",
    customMetadata: {
      incidenciaId,
      guardiaId,
      propiedadId,
      tipo: `firma_${firmaNombreLimpio}`,
    },
  });

  const url = await getDownloadURL(firmaRef);

  return {
    url,
    storagePath: firmaPath,
    sincronizada: true,
  };
}

export async function subirArchivosIncidencia({ incidencia, onProgress }) {
  if (!incidencia?.id) {
    throw new Error("La incidencia no tiene ID.");
  }

  const fotosLocales = safeArray(incidencia.fotos);
  const firmasLocales = incidencia.firmas || {};

  const fotos = [];

  for (let index = 0; index < fotosLocales.length; index += 1) {
    onProgress?.({
      mensaje: `Subiendo foto ${index + 1} de ${fotosLocales.length}...`,
    });

    const fotoSubida = await subirFotoIncidencia({
      incidencia,
      foto: fotosLocales[index],
      index,
    });

    if (fotoSubida) {
      fotos.push(fotoSubida);
    }
  }

  const firmas = {};

  const nombresFirmas = Object.keys(firmasLocales).filter(
    (nombre) => firmasLocales[nombre]
  );

  for (let index = 0; index < nombresFirmas.length; index += 1) {
    const nombreFirma = nombresFirmas[index];

    onProgress?.({
      mensaje: `Subiendo firma ${index + 1} de ${nombresFirmas.length}...`,
    });

    const firmaSubida = await subirFirmaIncidencia({
      incidencia,
      nombreFirma,
      firmaDataUrl: firmasLocales[nombreFirma],
    });

    if (firmaSubida) {
      firmas[nombreFirma] = firmaSubida;
    }
  }

  return {
    fotos,
    firmas,
    totalFotos: fotos.length,
    totalFirmas: Object.keys(firmas).length,
  };
}