import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, ChevronLeft, ChevronRight, LogOut, ScanLine, Search, X } from 'lucide-react';
import { Scanner, setZXingModuleOverrides } from '@yudiel/react-qr-scanner';
import lectorQrUrl from 'zxing-wasm/reader/zxing_reader.wasm?url';
import { dinero, horaTexto, semanaISOActual } from '../../../shared/eventualesNomina.js';
import { fechaSalidaTexto } from '../../../shared/operacionEventuales.js';
import { useAuth } from '../../context/AuthContext';
import { llamarAsistencia } from '../../modules/asistencia/services/asistenciaService';
import { filtrarResumenEventuales, paginarEventuales } from '../../modules/asistencia/utils/filtrosEventuales';
import './rhVan.css';

setZXingModuleOverrides({
  locateFile: (archivo, ruta) => archivo === 'zxing_reader.wasm' ? lectorQrUrl : `${ruta}${archivo}`,
});

const fechaCorta = new Intl.DateTimeFormat('es-MX', {
  day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC',
});
function fechaTexto(fecha) {
  const dia = new Date(`${fecha}T00:00:00Z`);
  return Number.isNaN(dia.getTime()) ? (fecha || 'Sin fecha') : fechaCorta.format(dia);
}
const horasTexto = new Intl.NumberFormat('es-MX', { maximumFractionDigits: 2 });
const descripcionEstado = {
  borrador: 'Cálculo de la semana',
  pendiente: 'Corte en validación',
  devuelta: 'Corte devuelto',
  autorizada: 'Corte autorizado',
};
const idPersona = persona => persona.empleadoId ? `persona-${persona.empleadoId}` : `jornada-${persona.jornadas[0].id}`;

function DialogoQr({ onCerrar, onBuscar }) {
  const dialogo = useRef(null);
  const buscando = useRef(false);
  const [clave, setClave] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [camaraDisponible, setCamaraDisponible] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const elemento = dialogo.current;
    elemento.showModal();
    return () => elemento.close();
  }, []);

  async function buscar(codigo) {
    if (!codigo.trim() || buscando.current) return;
    buscando.current = true;
    setOcupado(true);
    setError('');
    try {
      await onBuscar(codigo);
    } catch (fallo) {
      setError(fallo.message || 'No se pudo consultar el QR.');
    } finally {
      buscando.current = false;
      setOcupado(false);
    }
  }

  return (
    <dialog className="rhvan-dialogo" ref={dialogo} aria-labelledby="rhvan-qr-titulo" onCancel={event => {
      event.preventDefault();
      if (!buscando.current) onCerrar();
    }}>
      <header>
        <h2 id="rhvan-qr-titulo">Escanear QR</h2>
        <button type="button" className="rhvan-icono" aria-label="Cerrar lector QR" onClick={onCerrar} disabled={ocupado}><X size={20} /></button>
      </header>
      {camaraDisponible ? (
        <div className="rhvan-camara">
          <Scanner
            constraints={{ facingMode: 'environment' }}
            formats={['qr_code']}
            paused={ocupado}
            onScan={resultados => buscar(resultados[0]?.rawValue || '')}
            onError={() => setCamaraDisponible(false)}
          />
        </div>
      ) : <p role="status">Cámara no disponible. Puedes ingresar el código de la credencial.</p>}
      <form onSubmit={event => { event.preventDefault(); buscar(clave); }}>
        <label>
          Código de la credencial
          <input value={clave} onChange={event => setClave(event.target.value)} maxLength={64} autoComplete="off" autoCapitalize="characters" disabled={ocupado} />
        </label>
        <button className="rhvan-primario" disabled={ocupado || !clave.trim()}>{ocupado ? 'Buscando…' : 'Buscar código'}</button>
      </form>
      {error && <p className="rhvan-error" role="alert">{error}</p>}
    </dialog>
  );
}

function DetalleJornadas({ jornadas, zona }) {
  return (
    <ul className="rhvan-jornadas" aria-label="Detalle de jornadas">
      {jornadas.map(jornada => {
        const salidaFecha = fechaSalidaTexto(jornada.salidaMs, zona);
        const cruzaDia = jornada.salidaMs != null && salidaFecha !== jornada.fecha.split('-').reverse().join('/');
        const importe = jornada.pendiente ? 'En revisión' : dinero(jornada.importe);
        return (
          <li key={jornada.id}>
            <div className="rhvan-jornada-titulo">
              <strong>{fechaTexto(jornada.fecha)}</strong>
              <strong>{importe}</strong>
            </div>
            <p>{jornada.puesto || 'Sin puesto'} · {jornada.turno}</p>
            <p>
              Checadas {horaTexto(jornada.entradaMs, zona)} – {horaTexto(jornada.salidaMs, zona)}
              {cruzaDia && ` (salida ${salidaFecha})`}
            </p>
            {jornada.sinSalidaResuelta ? (
              <p>Sin salida registrada · resuelta por RH</p>
            ) : !jornada.pendiente && <p>{horasTexto.format(jornada.normales)} h normales · {horasTexto.format(jornada.extra)} h extra</p>}
          </li>
        );
      })}
    </ul>
  );
}

function PagoPersona({ persona, zona, abierta, onAbrir }) {
  const detalleId = `rhvan-jornadas-${idPersona(persona)}`;
  return (
    <li className="rhvan-persona">
      <button type="button" className="rhvan-persona-boton" aria-controls={detalleId} aria-expanded={abierta} onClick={onAbrir}>
        <span>
          <strong>{persona.nombre}</strong>
          <small>{persona.puesto} · {persona.diasTrabajados} {persona.diasTrabajados === 1 ? 'día' : 'días'} · {persona.jornadas.length} {persona.jornadas.length === 1 ? 'jornada' : 'jornadas'}</small>
        </span>
        <strong className="rhvan-importe">{dinero(persona.importeCentavos / 100)}</strong>
        <ChevronDown size={18} aria-hidden="true" />
      </button>
      <div id={detalleId} hidden={!abierta}>{abierta && <DetalleJornadas jornadas={persona.jornadas} zona={zona} />}</div>
    </li>
  );
}

function ConsultaRhVan({ profile, logout }) {
  const [catalogo, setCatalogo] = useState({ cargando: true, propiedades: [], error: '' });
  const [intentoCatalogo, setIntentoCatalogo] = useState(0);
  const [propiedadId, setPropiedadId] = useState('');
  const [semana, setSemana] = useState(semanaISOActual);
  const [cargando, setCargando] = useState(false);
  const [corte, setCorte] = useState(null);
  const [error, setError] = useState('');
  const [busqueda, setBusqueda] = useState('');
  const [pagina, setPagina] = useState(1);
  const [personaAbierta, setPersonaAbierta] = useState('');
  const [personaPorQr, setPersonaPorQr] = useState('');
  const [lectorAbierto, setLectorAbierto] = useState(false);
  const [saliendo, setSaliendo] = useState(false);
  const solicitud = useRef(0);
  const propiedadInicial = profile.propiedadId;

  useEffect(() => {
    let vigente = true;
    llamarAsistencia('rhVanListarPropiedades').then(({ propiedades }) => {
      if (!vigente) return;
      setCatalogo({ propiedades, cargando: false, error: '' });
      setPropiedadId(propiedades.find(p => p.id === propiedadInicial)?.id || propiedades[0]?.id || '');
    }).catch(fallo => {
      if (vigente) setCatalogo({ propiedades: [], cargando: false, error: fallo.message || 'No se pudieron cargar las propiedades.' });
    });
    return () => { vigente = false; };
  }, [intentoCatalogo, propiedadInicial]);
  useEffect(() => () => { solicitud.current += 1; }, []);

  const personas = useMemo(() => {
    if (!corte) return [];
    if (personaPorQr) return corte.personas.filter(persona => persona.empleadoId === personaPorQr);
    return filtrarResumenEventuales(corte.personas, { busqueda });
  }, [corte, busqueda, personaPorQr]);
  const vista = paginarEventuales(personas, pagina, 25);

  function limpiarConsulta() {
    solicitud.current += 1;
    setCorte(null);
    setCargando(false);
    setError('');
    setBusqueda('');
    setPersonaPorQr('');
    setPersonaAbierta('');
    setLectorAbierto(false);
    setPagina(1);
  }

  async function consultar(event) {
    event.preventDefault();
    limpiarConsulta();
    const id = solicitud.current;
    setCargando(true);
    try {
      const resultado = await llamarAsistencia('rhVanConsultarSemana', { propiedadId, semana });
      if (id === solicitud.current) setCorte(resultado);
    } catch (fallo) {
      if (id === solicitud.current) setError(fallo.message || 'No se pudo consultar la semana.');
    } finally {
      if (id === solicitud.current) setCargando(false);
    }
  }

  async function buscarQr(clave) {
    const id = solicitud.current;
    try {
      const { empleadoId } = await llamarAsistencia('rhVanBuscarQr', { propiedadId, semana, revision: corte.revision, clave });
      if (id !== solicitud.current) return;
      if (!corte.personas.some(persona => persona.empleadoId === empleadoId)) {
        throw new Error('Las jornadas cambiaron. Vuelve a consultar la semana.');
      }
      setBusqueda('');
      setPagina(1);
      setPersonaPorQr(empleadoId);
      setPersonaAbierta(`persona-${empleadoId}`);
      setLectorAbierto(false);
    } catch (fallo) {
      if (id === solicitud.current && ['functions/permission-denied', 'functions/unauthenticated', 'functions/aborted'].includes(fallo.code)) {
        limpiarConsulta();
        setError(fallo.message);
        return;
      }
      throw fallo;
    }
  }

  async function salir() {
    setSaliendo(true);
    limpiarConsulta();
    try { await logout(); }
    catch {
      setError('No se pudo cerrar la sesión. Intenta de nuevo.');
      setSaliendo(false);
    }
  }

  return (
    <main className="rhvan-page">
      <header className="rhvan-header">
        <div className="rhvan-ancho">
          <div><p>RH Van</p><h1>Pagos semanales</h1></div>
          <button type="button" onClick={salir} disabled={saliendo}><LogOut size={17} /> Salir</button>
        </div>
      </header>
      <div className="rhvan-ancho rhvan-contenido">
        <section className="rhvan-panel" aria-label="Seleccionar semana de Eventuales">
          {catalogo.cargando && <p role="status">Cargando propiedades…</p>}
          {catalogo.error && <>
            <p className="rhvan-error" role="alert">{catalogo.error}</p>
            <button type="button" className="rhvan-secundario" onClick={() => {
              setCatalogo({ ...catalogo, cargando: true, error: '' });
              setIntentoCatalogo(intentoCatalogo + 1);
            }}>Volver a cargar propiedades</button>
          </>}
          {!catalogo.cargando && !catalogo.error && !catalogo.propiedades.length && <p>Tu cuenta todavía no tiene una propiedad asignada para RH Van.</p>}
          {!!catalogo.propiedades.length && (
            <form className="rhvan-consulta" onSubmit={consultar}>
              <label>
                Propiedad
                <select value={propiedadId} onChange={event => { limpiarConsulta(); setPropiedadId(event.target.value); }} required>
                  {catalogo.propiedades.map(p => <option key={p.id} value={p.id}>{p.nombre}</option>)}
                </select>
              </label>
              <label>
                Semana
                <input type="week" value={semana} placeholder="2026-W45" required onChange={event => { limpiarConsulta(); setSemana(event.target.value); }} />
              </label>
              <button className="rhvan-primario" disabled={!propiedadId || !semana || cargando || saliendo}>{cargando ? 'Consultando…' : 'Consultar semana'}</button>
            </form>
          )}
          {error && <p className="rhvan-error" role="alert">{error}</p>}
        </section>
        {corte && (
          <>
            <section className="rhvan-resumen" aria-label="Resumen semanal">
              <div className="rhvan-resumen-titulo">
                <div>
                  <h2>{corte.propiedad.nombre}</h2>
                  <p>Semana {corte.rango.week} · {fechaTexto(corte.rango.desde)} – {fechaTexto(corte.rango.hasta)}</p>
                </div>
                <span>{descripcionEstado[corte.estado] || descripcionEstado.borrador}{corte.revision && ` · Versión ${corte.revision}`}</span>
              </div>
              <dl>
                <div><dt>Personas</dt><dd>{corte.personas.length}</dd></div>
                <div><dt>Jornadas</dt><dd>{corte.totalJornadas}</dd></div>
                <div><dt>Total semanal</dt><dd>{dinero(corte.totalCentavos / 100)}</dd></div>
              </dl>
              {corte.personas.length > 0 && corte.requiereRevision && <p className="rhvan-aviso">Este cálculo tiene jornadas o importes por revisar.</p>}
              {!corte.semanaTerminada && <p className="rhvan-aviso">Semana en curso · importe provisional.</p>}
            </section>
            <section className="rhvan-panel rhvan-resultados" aria-labelledby="rhvan-lista">
              <h2 id="rhvan-lista">Eventuales</h2>
              {!corte.personas.length ? <p>No hay jornadas en la propiedad y semana seleccionadas.</p> : (
                <>
                  <div className="rhvan-buscador">
                    <label>
                      Buscar por nombre
                      <span><Search size={17} /><input type="search" value={busqueda} onChange={event => {
                        setBusqueda(event.target.value);
                        setPersonaPorQr('');
                        setPagina(1);
                      }} /></span>
                    </label>
                    <button type="button" className="rhvan-secundario" onClick={() => setLectorAbierto(true)}><ScanLine size={20} /> Escanear QR</button>
                  </div>
                  {personaPorQr && <button type="button" className="rhvan-secundario" onClick={() => { setPersonaPorQr(''); setPersonaAbierta(''); }}>Ver todas las personas</button>}
                  {vista.total === 0 && <p role="status">No se encontraron personas con ese nombre.</p>}
                  <ul className="rhvan-personas">
                    {vista.rows.map(persona => {
                      const id = idPersona(persona);
                      return <PagoPersona key={id} persona={persona} zona={corte.zona}
                        abierta={personaAbierta === id} onAbrir={() => setPersonaAbierta(personaAbierta === id ? '' : id)} />;
                    })}
                  </ul>
                  {vista.paginas > 1 && (
                    <nav className="rhvan-paginacion" aria-label="Páginas de Eventuales">
                      <button type="button" className="rhvan-icono" aria-label="Página anterior" disabled={vista.pagina === 1} onClick={() => setPagina(vista.pagina - 1)}><ChevronLeft size={19} /></button>
                      <span>{vista.desde}–{vista.hasta} de {vista.total}</span>
                      <button type="button" className="rhvan-icono" aria-label="Página siguiente" disabled={vista.pagina === vista.paginas} onClick={() => setPagina(vista.pagina + 1)}><ChevronRight size={19} /></button>
                    </nav>
                  )}
                </>
              )}
            </section>
          </>
        )}
      </div>
      {corte && lectorAbierto && <DialogoQr onCerrar={() => setLectorAbierto(false)} onBuscar={buscarQr} />}
    </main>
  );
}

export default function RhVanDashboard() {
  const { profile, logout } = useAuth();
  return <ConsultaRhVan key={profile.uid} profile={profile} logout={logout} />;
}
