import { PERMISOS, PERMISOS_APK, PERMISOS_PORTAL, puedeConsultarRhVan, puedeOperarAPK, tienePermiso, tienePermisosFlexibles } from '../../shared/perfilesAcceso.js';

export function routeForRole(rol) {
  const normalizedRole = String(rol || '').trim().toLowerCase();

  if (normalizedRole === 'administrador') return '/admin';
  if (normalizedRole === 'supervisor') return '/supervisor';
  if (['validador_pagos', 'tesoreria'].includes(normalizedRole)) return '/portal';
  if (normalizedRole === 'rh_van') return '/rh-van';
  if (normalizedRole === 'rh') return '/rh';
  if (normalizedRole === 'solicitante') return '/solicitudes-personal';
  if (normalizedRole === 'nominas') return '/nominas';
  if (normalizedRole === 'guardia') return '/guardia';
  if (normalizedRole === 'asistencia') return '/asistencia';

  return '/';
}

export function routeForProfile(profile, native = false) {
  if (!profile || profile.activo !== true) return '';
  const role = profile.rol;
  if (role === 'rh_van') return puedeConsultarRhVan(profile) ? routeForRole(role) : '';
  if (!tienePermisosFlexibles(profile)) {
    if (role === 'validador_pagos' && !tienePermiso(profile, PERMISOS.VALIDAR_PAGOS_EVENTUALES)) return '';
    if (role === 'tesoreria' && ![PERMISOS.CONSULTAR_PAGOS_EVENTUALES, PERMISOS.CONSULTAR_IDENTIFICACION].some(p => tienePermiso(profile,p))) return ''; 
    const roles = native ? ['guardia', 'asistencia'] : ['administrador', 'supervisor', 'rh', 'solicitante', 'nominas', 'validador_pagos', 'tesoreria'];
    return roles.includes(role) ? routeForRole(role) : '';
  }
  if (native) {
    const granted = PERMISOS_APK.filter(p => puedeOperarAPK(profile, p));
    if (!granted.length) return '';
    return ['asistencia', 'nominas'].includes(role) && granted.length === 1 && granted[0] === PERMISOS.OPERAR_ASISTENCIA
      ? '/asistencia' : '/guardia';
  }
  return PERMISOS_PORTAL.some(p => p !== PERMISOS.RESOLVER_TURNOS_EVENTUALES && tienePermiso(profile, p)) ? '/portal' : '';
}
