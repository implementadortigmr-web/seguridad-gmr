import { getApp } from 'firebase/app';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { idDispositivoValido } from '../../shared/restriccionRecorridosDispositivo';

// Solo para nuevas capturas. No llamar desde la sincronización de evidencias
// históricas ni al recuperar un recorrido activo.
export async function validarNuevaOperacionDispositivo({ dispositivoId, propiedadId, operacion }) {
  if (!idDispositivoValido(dispositivoId)) throw new Error('No se pudo identificar el celular. Pulsa Actualizar.');
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
  const functions = getFunctions(getApp(), import.meta.env.VITE_ASISTENCIA_FUNCTIONS_REGION || 'us-central1');
  try {
    const result = await httpsCallable(functions, 'operacionValidarDispositivo', { timeout: 10000 })({ dispositivoId, propiedadId, operacion });
    if (result?.data?.ok !== true) throw new Error('No se pudo validar la operación de este celular.');
  } catch (error) {
    // La app conserva su funcionamiento offline con la última política confirmada.
    // Una denegación explícita del servidor nunca se convierte en permiso offline.
    if (['functions/unavailable', 'functions/deadline-exceeded', 'auth/network-request-failed'].includes(error?.code)) return;
    throw error;
  }
}
