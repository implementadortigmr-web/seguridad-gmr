import { useCallback, useEffect, useMemo, useState } from 'react';
import { doc, onSnapshot } from 'firebase/firestore';
import { db } from '../../../services/firebase';
import { COLECCION_RESTRICCIONES_RECORRIDOS, idDispositivoValido, normalizarRestriccionRecorridos } from '../../../../shared/restriccionRecorridosDispositivo';

const SIN_FILTRO = { activo: false, propiedadesIds: [] };
const NO_VALIDADA = { restriccion: null, origen: 'pendiente' };

function claveCache(deviceId) {
  return `gmr.recorridos.dispositivo.v1.${db.app.options.projectId}.${deviceId}`;
}

function leerConfirmada(deviceId) {
  try {
    const value = JSON.parse(localStorage.getItem(claveCache(deviceId)) || 'null');
    if (value?.confirmada === true && typeof value.restriccion?.activo === 'boolean'
      && Array.isArray(value.restriccion.propiedadesIds)) {
      return normalizarRestriccionRecorridos(value.restriccion);
    }
  } catch { /* Sin cache, se espera al servidor. */ }
  return null;
}

function guardarConfirmada(deviceId, restriccion) {
  try {
    localStorage.setItem(claveCache(deviceId), JSON.stringify({ confirmada: true, restriccion }));
  } catch { /* Si no hay almacenamiento local, no se presume ausencia de filtro. */ }
}

export function useRestriccionRecorridos({ habilitado, deviceId, profileId }) {
  const [revision, setRevision] = useState(0);
  const [estado, setEstado] = useState(null);
  const clave = `${profileId}:${deviceId}:${revision}`;
  const valido = idDispositivoValido(deviceId);
  const refresh = useCallback(() => setRevision(value => value + 1), []);
  const cache = useMemo(() => habilitado && valido ? leerConfirmada(deviceId) : null, [habilitado, valido, deviceId, revision, profileId]);

  useEffect(() => {
    if (!habilitado || !valido || !profileId) return undefined;
    let vigente = true;
    let confirmada = leerConfirmada(deviceId);
    const ref = doc(db, COLECCION_RESTRICCIONES_RECORRIDOS, deviceId);
    const unsubscribe = onSnapshot(ref, { includeMetadataChanges: true }, (snapshot) => {
      if (!vigente) return;
      if (snapshot.metadata.fromCache || snapshot.metadata.hasPendingWrites) {
        // Una inexistencia local NO demuestra que el administrador no ha configurado el equipo.
        setEstado({ clave, restriccion: confirmada, origen: confirmada ? 'cache' : 'pendiente' });
        return;
      }
      confirmada = normalizarRestriccionRecorridos(snapshot.exists() ? snapshot.data() : null);
      guardarConfirmada(deviceId, confirmada);
      setEstado({ clave, restriccion: confirmada, origen: 'servidor' });
    }, (error) => {
      if (!vigente) return;
      console.warn('No fue posible consultar la restriccion de propiedades:', error);
      const accesoDenegado = error?.code === 'permission-denied' || error?.code === 'unauthenticated';
      // No reutilizar una configuración que el servidor acaba de denegar.
      if (accesoDenegado) {
        confirmada = null;
        try { localStorage.removeItem(claveCache(deviceId)); } catch { /* Sin almacenamiento local. */ }
      }
      setEstado({ clave, restriccion: accesoDenegado ? null : confirmada, origen: accesoDenegado ? 'denegado' : confirmada ? 'cache' : 'error' });
    });
    return () => { vigente = false; unsubscribe(); };
  }, [habilitado, valido, deviceId, profileId, clave]);

  if (!habilitado) return { habilitado: false, restriccion: SIN_FILTRO, origen: 'habitual', refresh };
  if (!valido) return { habilitado: true, ...NO_VALIDADA, origen: 'sin_id', refresh };
  const actual = estado?.clave === clave ? estado : cache ? { restriccion: cache, origen: 'cache' } : NO_VALIDADA;
  return { habilitado: true, ...actual, refresh };
}
