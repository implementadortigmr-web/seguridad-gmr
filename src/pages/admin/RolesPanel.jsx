import CatalogTable from '../../components/CatalogTable';

const ROLES = [
  ['Administrador', 'Acceso total a configuración y reportes.'],
  ['Supervisor de seguridad', 'Consulta recorridos e incidencias según propiedades asignadas.'],
  ['Recursos Humanos', 'Base: administra Eventuales/Practicantes, requisiciones, Planeación y reportes de Asistencia.'],
  ['Solicitante de personal', 'Base: crea y consulta sus propias requisiciones.'],
  ['Validador de pagos de Eventuales', 'Autoriza o devuelve los cortes semanales de sus propiedades. No consulta INE.'],
  ['Tesorería de Eventuales', 'Consulta cortes y expedientes de identificación de sus propiedades; no entrega efectivo todavía.'],
  ['Nóminas', 'Base: consulta Asistencia México. Conserva la propiedad México asignada.'],
  ['Seguridad', 'Opera rondines, incidencias y asistencia cuando su perfil lo autoriza.'],
  ['Seguridad México', 'Base: cuenta de checador restringida a la propiedad México.'],
];

export default function RolesPanel() {
  return (
    <section>
      <h2>Roles</h2>
      <p className="muted admin-intro">
        Los perfiles son plantillas iniciales. En Permisos, el Administrador puede asignar o retirar permisos individuales de los grupos operativos. Los permisos confidenciales de INE están limitados a los perfiles autorizados. Las propiedades y las funciones exclusivas de Administración siguen protegidas.
      </p>
      <CatalogTable columns={['Rol', 'Descripción']} rows={ROLES} />
    </section>
  );
}
