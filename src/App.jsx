import { lazy, Suspense, useState } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { Capacitor } from '@capacitor/core';
import { ShieldCheck } from 'lucide-react';
import { AuthProvider, useAuth } from './context/AuthContext';
import MessageBox from './components/MessageBox';
import { routeForProfile } from './utils/roles';
import LoginPage from './pages/LoginPage';
const GuardiaDashboard = lazy(() => import('./pages/guardia/GuardiaDashboard'));
const SupervisorDashboard = lazy(() => import('./pages/SupervisorDashboard'));
const AdminDashboard = lazy(() => import('./pages/admin/AdminDashboard'));
const RHDashboard = lazy(() => import('./pages/rh/RHDashboard'));
const RhVanDashboard = lazy(() => import('./pages/rh/RhVanDashboard'));
const SolicitudesPersonalDashboard = lazy(() => import('./pages/solicitante/SolicitudesPersonalDashboard'));
const NominasDashboard = lazy(() => import('./pages/nominas/NominasDashboard'));
const AsistenciaDashboard = lazy(() => import('./modules/asistencia/AsistenciaDashboard'));
const RegistroEventualPage = lazy(() => import('./pages/public/RegistroEventualPage'));

function LoadingPage() {
  return <main className="loading-page"><ShieldCheck size={44} /><div className="spinner-ring" /><p>Validando acceso...</p></main>;
}
function platformRoute(profile) { return routeForProfile(profile, Capacitor.isNativePlatform()); }
function AccesoNoDisponible() {
  const { logout } = useAuth();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function salir() {
    if (busy) return;
    setBusy(true); setError('');
    try { await logout(); }
    catch { setError('No se pudo cerrar sesion. Intenta nuevamente.'); }
    finally { setBusy(false); }
  }
  return <main className="loading-page"><ShieldCheck size={40} /><h2>Acceso no disponible aqui</h2>
    <p>{Capacitor.isNativePlatform() ? 'Tu cuenta no tiene permisos de operación en la APK. Contacta a Administración.' : 'Tu cuenta no tiene permisos para el portal web. Contacta a Administración.'}</p>
    {error && <MessageBox type="error">{error}</MessageBox>}<button type="button" className="secondary-button" onClick={salir} disabled={busy}>Cerrar sesion y cambiar de cuenta</button></main>;
}
function Home() {
  const { profile, loading } = useAuth();
  if (loading) return <LoadingPage />;
  if (!profile) return <LoginPage mode={Capacitor.isNativePlatform() ? 'guardia' : 'admin'} />;
  const destino = platformRoute(profile);
  if (!destino) return <AccesoNoDisponible />;
  return <Navigate to={destino} replace />;
}
function ProtectedRoute({ path, children }) {
  const { profile, loading } = useAuth();
  if (loading) return <LoadingPage />;
  if (!profile) return <Navigate to="/" replace />;
  const destino = platformRoute(profile);
  if (!destino) return <AccesoNoDisponible />;
  if (destino !== path) return <Navigate to={destino} replace />;
  return children;
}
function AppRoutes() {
  return <Routes>
    <Route path="/registro-eventual" element={<RegistroEventualPage />} />
    <Route path="/" element={<Home />} />
    <Route path="/admin-login" element={<Home />} />
    <Route path="/login" element={<Home />} />
    <Route path="/admin" element={<ProtectedRoute path="/admin" allowedRoles={['administrador']}><AdminDashboard /></ProtectedRoute>} />
    <Route path="/supervisor" element={<ProtectedRoute path="/supervisor" allowedRoles={['supervisor']}><SupervisorDashboard /></ProtectedRoute>} />
    <Route path="/rh" element={<ProtectedRoute path="/rh" allowedRoles={['rh']}><RHDashboard /></ProtectedRoute>} />
    <Route path="/rh-van" element={<ProtectedRoute path="/rh-van"><RhVanDashboard /></ProtectedRoute>} />
    <Route path="/solicitudes-personal" element={<ProtectedRoute path="/solicitudes-personal" allowedRoles={['solicitante']}><SolicitudesPersonalDashboard /></ProtectedRoute>} />
    <Route path="/nominas" element={<ProtectedRoute path="/nominas" allowedRoles={['nominas']}><NominasDashboard /></ProtectedRoute>} />
    <Route path="/guardia" element={<ProtectedRoute path="/guardia" allowedRoles={['guardia']}><GuardiaDashboard /></ProtectedRoute>} />
    <Route path="/asistencia" element={<ProtectedRoute path="/asistencia" allowedRoles={['asistencia']}><Suspense fallback={<LoadingPage />}><AsistenciaDashboard /></Suspense></ProtectedRoute>} />
    <Route path="/portal" element={<ProtectedRoute path="/portal"><RHDashboard flexible /></ProtectedRoute>} />
    <Route path="*" element={<Navigate to="/" replace />} />
  </Routes>;
}
export default function App() { return <AuthProvider><Suspense fallback={<LoadingPage />}><AppRoutes /></Suspense></AuthProvider>; }
