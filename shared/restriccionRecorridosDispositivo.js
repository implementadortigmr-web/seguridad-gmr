// Restricción operativa de recorridos, independiente de los permisos de usuario.
export const COLECCION_RESTRICCIONES_RECORRIDOS = 'restriccionesRecorridosDispositivo';

export function idDispositivoValido(id) {
  return typeof id === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(id) && id !== 'dispositivo-alpha';
}

export function idsPropiedadesRecorridos(value) {
  return Array.isArray(value) ? [...new Set(value.filter(id => typeof id === 'string' && id.trim() && id !== '*' && id !== 'todas'))] : [];
}

export function normalizarRestriccionRecorridos(data) {
  // Una inexistencia confirmada en servidor equivale a modo habitual.
  if (data == null || data.activo === false) return { activo: false, propiedadesIds: [] };
  // Un documento activo defectuoso no debe ampliar los permisos.
  return { activo: true, propiedadesIds: idsPropiedadesRecorridos(data.propiedadesIds) };
}

export function propiedadesRecorridosEfectivas(permisosUsuario, restriccion) {
  const usuario = Array.isArray(permisosUsuario) ? permisosUsuario : [];
  if (!restriccion) return []; // Aún no se conoce la configuración.
  if (!restriccion.activo) return [...new Set(usuario.filter(Boolean))];
  const permitidas = idsPropiedadesRecorridos(restriccion.propiedadesIds);
  return usuario.includes('*') ? permitidas : permitidas.filter(id => usuario.includes(id));
}

export function propiedadRecorridoPermitida(permisos, propiedadId) {
  return typeof propiedadId === 'string' && propiedadId.length > 0 && Array.isArray(permisos)
    && (permisos.includes('*') || permisos.includes(propiedadId));
}
