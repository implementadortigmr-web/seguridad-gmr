import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { ShieldCheck, AlertCircle, BriefcaseBusiness, CalendarRange, Clock3, FileClock, GraduationCap, LogOut, Menu, Users, X } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import MessageBox from '../../components/MessageBox';
import DataLoadingState from '../../components/DataLoadingState';
import { listarPropiedadesAsistencia } from '../../modules/asistencia/services/asistenciaService';
import { PERMISOS, tienePermiso, puedeConsultarRequisiciones, puedeConsultarPagosEventuales, puedeAccederExpedientes, identificarPerfilAcceso, PERFILES_ACCESO } from '../../../shared/perfilesAcceso';
import { permisosPropiedades } from '../../../shared/asistenciaDomain.js';
import '../supervisor.css';

const ExpedientesConfidencialesPanel = lazy(() => import('../admin/ExpedientesConfidencialesPanel'));
const PersonalPanel = lazy(() => import('../admin/PersonalPanel'));
const PuestosPanel = lazy(() => import('../admin/PuestosPanel'));
const HorariosPanel = lazy(() => import('../admin/HorariosPanel'));
const PlaneacionPersonalPanel = lazy(() => import('../admin/PlaneacionPersonalPanel'));
const RequisicionesPersonalPanel = lazy(() => import('../admin/RequisicionesPersonalPanel'));
const ValidacionPagosPanel = lazy(() => import('../admin/reportes/ValidacionPagosPanel'));
const ReporteAsistenciaTipoPanel = lazy(() => import('../admin/reportes/ReporteAsistenciaTipoPanel'));

const ReportesPanel = lazy(() => import('../admin/reportes/ReportesPanel'));
const IncidenciasRevisionPanel = lazy(() => import('../admin/incidencias/IncidenciasRevisionPanel'));
const SEGURIDAD = { label: 'Seguridad', items: [
  { id: 'recorridos', label: 'Reporte de recorridos', permiso: PERMISOS.REPORTES_RECORRIDOS, icon: <ShieldCheck size={17} /> },
  { id: 'incidencias', label: 'Incidencias', permiso: PERMISOS.REPORTES_INCIDENCIAS, icon: <AlertCircle size={17} /> },
] };

const GROUPS = [
  {
    label: 'Recursos Humanos',
    items: [
      { id: 'personal', label: 'Personal', permiso: PERMISOS.ADMINISTRAR_PERSONAL, icon: <Users size={17} /> },
      { id: 'expedientes', label: 'Expedientes confidenciales', icon: <ShieldCheck size={17} /> },
      { id: 'puestos', label: 'Puestos', permiso: PERMISOS.ADMINISTRAR_PUESTOS, icon: <BriefcaseBusiness size={17} /> },
      { id: 'horarios', label: 'Horarios', permiso: PERMISOS.ADMINISTRAR_HORARIOS, icon: <Clock3 size={17} /> },
      { id: 'requisiciones', label: 'Requisiciones de personal', permisos: [PERMISOS.AUTORIZAR_REQUISICIONES_PERSONAL, PERMISOS.PLANEACION_PERSONAL], icon: <FileClock size={17} /> },
      { id: 'planeacion', label: 'Planeación de personal', permiso: PERMISOS.PLANEACION_PERSONAL, icon: <CalendarRange size={17} /> },
    ],
  },
  {
    label: 'Asistencia y pagos',
    items: [
      { id: 'eventuales', label: 'Eventuales y pagos', permiso: PERMISOS.REPORTES_EVENTUALES, icon: <FileClock size={17} /> },
      { id: 'validacion_pagos', label: 'Validación de pagos', icon: <FileClock size={17} /> },
      { id: 'practicantes', label: 'Practicantes', permiso: PERMISOS.REPORTES_PRACTICANTES, icon: <GraduationCap size={17} /> },
      { id: 'mexico', label: 'Asistencia México', permiso: PERMISOS.REPORTES_MEXICO, icon: <Users size={17} /> },
    ],
  },
];

export default function RHDashboard({ flexible = false }) {
  const { profile, logout } = useAuth();
  const scope = useMemo(() => permisosPropiedades(profile), [profile]);
  const perfilNombre = flexible ? (PERFILES_ACCESO.find(p => p.value === identificarPerfilAcceso(profile))?.label || 'Portal GMR') : 'Recursos Humanos';
  const allowedGroups = useMemo(
    () => (flexible ? [SEGURIDAD, ...GROUPS] : GROUPS)
      .map((group) => ({
        ...group,
        items: group.items.filter((item) => item.id === 'requisiciones' ? puedeConsultarRequisiciones(profile) : item.id === 'validacion_pagos' ? puedeConsultarPagosEventuales(profile) : item.id === 'expedientes' ? puedeAccederExpedientes(profile) : tienePermiso(profile, item.permiso)),
      }))
      .filter((group) => group.items.length),
    [profile, flexible]
  );
  const allowedItems = useMemo(
    () => allowedGroups.flatMap((group) => group.items),
    [allowedGroups]
  );
  const [tab, setTab] = useState('');
  const [open, setOpen] = useState(false);
  const [properties, setProperties] = useState([]);
  const [message, setMessage] = useState('');
  const [expedienteInicial, setExpedienteInicial] = useState(null);
  const [loadingProperties, setLoadingProperties] = useState(true);

  useEffect(() => {
    if (!allowedItems.length) {
      setTab('');
      return;
    }
    if (!allowedItems.some((item) => item.id === tab)) setTab(allowedItems[0].id);
  }, [allowedItems, tab]);

  useEffect(() => {
    let alive = true;
    setLoadingProperties(true);
    listarPropiedadesAsistencia(profile)
      .then((rows) => alive && setProperties(rows))
      .catch((error) => alive && setMessage(error?.message || 'No fue posible cargar propiedades.'))
      .finally(() => alive && setLoadingProperties(false));
    return () => { alive = false; };
  }, [profile]);

  const current = allowedItems.find((item) => item.id === tab);

  function renderContent() {
    if (!current) {
      return <div className="empty-state">Esta cuenta no tiene módulos asignados.</div>;
    }
    if (tab === 'expedientes') return <ExpedientesConfidencialesPanel initialTarget={expedienteInicial} />;
    if (tab === 'validacion_pagos') return <ValidacionPagosPanel />;
    if (tab === 'recorridos') return <ReportesPanel propiedades={properties} propiedadesPermitidas={scope} />;
    if (tab === 'incidencias') return <IncidenciasRevisionPanel profile={profile} propiedades={properties} permisosPropiedades={scope} />;
    if (tab === 'personal') {
      return <PersonalPanel propiedades={properties} setMessage={setMessage} onAbrirExpediente={target=>{setExpedienteInicial(target);setTab('expedientes');setMessage('');}} />;
    }
    if (tab === 'puestos') {
      return <PuestosPanel setMessage={setMessage} />;
    }
    if (tab === 'horarios') {
      return <HorariosPanel setMessage={setMessage} />;
    }
    if (tab === 'requisiciones') {
      return <RequisicionesPersonalPanel />;
    }
    if (tab === 'planeacion') {
      return <PlaneacionPersonalPanel propiedades={properties} setMessage={setMessage} />;
    }
    return (
      <ReporteAsistenciaTipoPanel
        tipoPersonal={tab === 'eventuales' ? 'eventual' : tab === 'practicantes' ? 'practicante' : 'personal_mexico'}
      />
    );
  }

  return (
    <div className="app-page">
      <header className="admin-main-header">
        <div className="admin-header-left">
          {allowedItems.length > 1 && (
            <button type="button" className="admin-menu-button" onClick={() => setOpen(true)}>
              <Menu size={19} /> Menú
            </button>
          )}
          <div className="admin-header-brand"><strong>{perfilNombre} GMR</strong></div>
        </div>
        <button type="button" className="header-logout-button" onClick={logout}><LogOut size={18} />Salir</button>
      </header>

      <main className="admin-dashboard-page">
        <div className="admin-topbar-title">
          <p className="eyebrow">{perfilNombre}</p>
          <h1>{current?.label || 'Acceso restringido'}</h1>
        </div>
        {message && <MessageBox>{message}</MessageBox>}
        <section className="admin-panel-card">
          {loadingProperties && ['personal', 'planeacion', 'recorridos', 'incidencias'].includes(tab) ? (
            <DataLoadingState title="Cargando propiedades..." detail="Preparando el catálogo de personal." />
          ) : (
            <Suspense fallback={<DataLoadingState title="Cargando sección..." />}>
              {renderContent()}
            </Suspense>
          )}
        </section>
      </main>

      <div className={`admin-sidebar-overlay ${open ? 'show' : ''}`} onClick={() => setOpen(false)} />
      <aside className={`admin-drawer ${open ? 'open' : ''}`}>
        <div className="admin-drawer-header">
          <strong>{perfilNombre}</strong>
          <button className="admin-drawer-close" onClick={() => setOpen(false)}><X size={18} /></button>
        </div>
        <nav className="admin-drawer-nav grouped">
          {allowedGroups.map((group) => (
            <div className="admin-menu-group" key={group.label}>
              <div className="admin-menu-group-title"><span>{group.label}</span></div>
              {group.items.map((item) => (
                <button key={item.id} className={tab === item.id ? 'active' : ''} onClick={() => { setExpedienteInicial(null);setTab(item.id); setOpen(false); setMessage(''); }}>
                  {item.icon}<span>{item.label}</span>
                </button>
              ))}
            </div>
          ))}
        </nav>
      </aside>
    </div>
  );
}
