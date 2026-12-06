import { useEffect, useMemo, useState } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight, RefreshCcw, Search, FileClock, CheckCircle2 } from 'lucide-react';
import { useAuth } from '../../../context/AuthContext';
import { useFeedback } from '../../../context/FeedbackContext';
import DataLoadingState from '../../../components/DataLoadingState';
import MessageBox from '../../../components/MessageBox';
import { listarPropiedadesAsistencia, llamarAsistencia } from '../../../modules/asistencia/services/asistenciaService';
import { dinero, semanaISOActual } from '../../../modules/asistencia/utils/eventualesNomina';
import { normalizarFiltroEventuales, paginarEventuales, TAMANOS_PAGINA_EVENTUALES } from '../../../modules/asistencia/utils/filtrosEventuales';
import './validacionPagos.css';

const estados = { borrador:'Sin enviar', pendiente:'Pendiente de autorización', devuelta:'Devuelta a RH', autorizada:'Autorizada' };
const acciones = { enviada:'Envío a validación', devuelta:'Devuelta a RH', autorizada:'Autorización', autorizacion_retirada:'Autorización retirada' };
const importe = centavos => dinero(Number(centavos || 0)/100);
const h = value => Number(value || 0).toLocaleString('es-MX',{maximumFractionDigits:2});
const fechaHora = (ms,zona) => ms==null?'—':new Date(ms).toLocaleString('es-MX',{timeZone:zona,day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit',hour12:false});
const errorTexto = error => error?.message || 'No fue posible consultar la semana.';

function DetalleCorte({ corte }) {
  const [search,setSearch]=useState('');
  const [puesto,setPuesto]=useState('');
  const [page,setPage]=useState(1);
  const [size,setSize]=useState(10);
  const [open,setOpen]=useState('');
  const personas=useMemo(()=>[...corte.personas].sort((a,b)=>a.nombre.localeCompare(b.nombre,'es')),[corte]);
  const puestos=useMemo(()=>[...new Set(personas.flatMap(p=>[p.puesto,...p.jornadas.map(j=>j.puesto)].filter(Boolean)))].sort((a,b)=>a.localeCompare(b,'es')),[personas]);
  const filtered=useMemo(()=>personas.filter(p=>{
    const query=normalizarFiltroEventuales(search);
    return (!query || query.split(' ').every(t=>normalizarFiltroEventuales(p.nombre).includes(t))) && (!puesto || p.puesto===puesto || p.jornadas.some(j=>j.puesto===puesto));
  }),[personas,search,puesto]);
  const pg=paginarEventuales(filtered,page,size);
  return <>
    <div className="vp-kpis">
      <div><span>Importe del corte</span><strong>{importe(corte.totalCentavos)}</strong></div>
      <div><span>Eventuales con importe</span><strong>{personas.filter(p=>p.importeCentavos>0).length}</strong></div>
      <div><span>Jornadas</span><strong>{corte.totalJornadas}</strong></div>
      <div className={corte.pendientes?'vp-warning':''}><span>Turnos pendientes</span><strong>{corte.pendientes}</strong></div>
    </div>
    {!!corte.bloqueos.length && <details className="vp-alert" open><summary>Revisar antes de enviar ({corte.bloqueos.length})</summary><ul>{corte.bloqueos.map((b,i)=><li key={i}>{b}</li>)}</ul></details>}
    <div className="vp-table-title"><div><h3>Importes por eventual</h3><p>Selecciona un nombre para revisar sus jornadas. Los filtros no alteran el total.</p></div></div>
    <div className="vp-filters">
      <label>Buscar eventual<div className="vp-search"><Search size={17}/><input value={search} onChange={e=>{setSearch(e.target.value);setPage(1);setOpen('');}} placeholder="Nombre del eventual"/></div></label>
      <label>Puesto<select value={puesto} onChange={e=>{setPuesto(e.target.value);setPage(1);setOpen('');}}><option value="">Todos</option>{puestos.map(p=><option key={p}>{p}</option>)}</select></label>
      <button type="button" className="secondary-button" onClick={()=>{setSearch('');setPuesto('');setPage(1);setOpen('');}}>Limpiar</button>
    </div>
    <div className="vp-table-wrap"><table className="vp-table"><thead><tr><th>Eventual / puesto</th><th>Jornadas</th><th>Hrs. normales</th><th>Hrs. extra</th><th>Importe</th></tr></thead>
      <tbody>{pg.rows.map((p,i)=>{const key=p.empleadoId||`${p.nombre}-${i}`;return <PaymentRow key={key} p={p} expanded={open===key} toggle={()=>setOpen(old=>old===key?'':key)} zona={corte.zona}/>;})}{!pg.rows.length&&<tr><td colSpan={5}>No hay resultados.</td></tr>}</tbody>
      <tfoot><tr><th colSpan={4}>Total del corte completo</th><th>{importe(corte.totalCentavos)}</th></tr></tfoot>
    </table></div>
    <div className="vp-pagination"><span>{pg.desde}–{pg.hasta} de {pg.total} personas</span><label>Por página <select value={size} onChange={e=>{setSize(Number(e.target.value));setPage(1);setOpen('');}}>{TAMANOS_PAGINA_EVENTUALES.map(n=><option key={n}>{n}</option>)}</select></label><div><button type="button" className="secondary-button" aria-label="Página anterior" disabled={pg.pagina<=1} onClick={()=>{setPage(pg.pagina-1);setOpen('');}}><ChevronLeft size={16}/></button><span>{pg.pagina}/{pg.paginas}</span><button type="button" className="secondary-button" aria-label="Página siguiente" disabled={pg.pagina>=pg.paginas} onClick={()=>{setPage(pg.pagina+1);setOpen('');}}><ChevronRight size={16}/></button></div></div>
  </>;
}
function PaymentRow({p,expanded,toggle,zona}) {
  return <><tr><td><button type="button" className="vp-person" aria-expanded={expanded} onClick={toggle}>{p.nombre}</button><small>{p.puesto}</small></td><td>{p.dias}</td><td>{h(p.horasNormales)}</td><td>{h(p.horasExtra)}</td><td><strong>{importe(p.importeCentavos)}</strong></td></tr>
  {expanded&&<tr><td colSpan={5} className="vp-detail"><h4>Jornadas de {p.nombre}</h4><div className="vp-table-wrap"><table className="vp-table vp-detail-table"><thead><tr><th>Fecha / puesto</th><th>Turno</th><th>Entrada</th><th>Salida</th><th>Estado</th><th>Normal / extra</th><th>Tarifa</th><th>Importe</th></tr></thead><tbody>{[...p.jornadas].sort((a,b)=>a.fecha.localeCompare(b.fecha)||Number(a.entradaMs)-Number(b.entradaMs)).map(j=><tr key={j.id}><td>{j.fecha}<small>{j.puesto}</small></td><td>{j.turno}</td><td>{fechaHora(j.entradaMs,zona)}</td><td>{fechaHora(j.salidaMs,zona)}</td><td>{j.requiereRevision?'En revisión':j.sinSalidaResuelta?'Sin salida resuelta':j.pendiente?'Pendiente':j.estado}</td><td>{h(j.normales)} / {h(j.extra)}</td><td>{dinero(j.tarifa)}</td><td>{dinero(j.importe)}</td></tr>)}</tbody></table></div></td></tr>}</>;
}
function SemanaValidacion({ propiedad, semana }) {
  const {profile}=useAuth();
  const feedback=useFeedback();
  const [data,setData]=useState(null);
  const [loading,setLoading]=useState(true);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [refresh,setRefresh]=useState(0);
  const [motivo,setMotivo]=useState('');
  const [historico,setHistorico]=useState('');
  const [sinEntrega,setSinEntrega]=useState(false);
  useEffect(()=>{
    let alive=true;
    setLoading(true);setError('');setData(null);
    llamarAsistencia('pagosConsultarSemana',{propiedadId:propiedad.id,semana,...(historico?{revisionConsulta:Number(historico)}:{})})
      .then(r=>{if(alive)setData(r);}).catch(e=>{if(alive)setError(errorTexto(e));}).finally(()=>{if(alive)setLoading(false);});
    return()=>{alive=false;};
  },[propiedad.id,semana,refresh,historico]);
  const actual=data?.version;
  const anterior=data?.revisionHistorica;
  const vista=historico ? (anterior || actual) : (data?.vivo || actual);
  const corte=vista?.corte;
  const propio=data?.solicitanteId===profile?.id;
  const puedeEnviar=Boolean(data?.puedePreparar && ['borrador','devuelta'].includes(data.estado) && data.semanaTerminada && data.vivo && !data.vivo.corte.bloqueos.length && !data.errorVerificacion);
  const puedeDevolver=data?.puedeValidar && data.estado==='pendiente' && !propio;
  const puedeRetirar=data?.puedeValidar && data.estado==='autorizada' && !propio;
  async function actuar(accion) {
    if(busy || loading || !data || historico) return;
    const enviar=accion==='enviar';
    const message=accion==='autorizar'?`Autorizar ${importe(actual.corte.totalCentavos)} de ${propiedad.nombre}, ${semana}. No implica entrega de dinero.`:enviar?`Enviar ${importe(data.vivo.corte.totalCentavos)} de ${propiedad.nombre}, ${semana}, a otra persona para validar.`:accion==='retirar'?'Retirar la autorización únicamente si no se entregó dinero. El historial se conservará.':'Devolver a RH para revisar y generar una nueva versión.';
    const ok=await feedback.confirm({title:enviar?'Enviar a validación':accion==='autorizar'?'Autorizar corte semanal':accion==='retirar'?'Retirar autorización':'Devolver corte',message,confirmText:'Confirmar'});
    if(!ok)return;
    setBusy(true);setError('');
    try {
      await llamarAsistencia(enviar?'pagosEnviarValidacion':'pagosResolverValidacion',{propiedadId:propiedad.id,semana,revision:data.revision,estadoEsperado:data.estado,huellaEsperada:enviar?data.vivo.huella:actual.huella,...(!enviar?{accion,motivo,confirmoSinEntrega:sinEntrega}:{})});
      feedback.success('Operación registrada correctamente.');setMotivo('');setSinEntrega(false);setRefresh(x=>x+1);
    }catch(e){setError(errorTexto(e));feedback.error(errorTexto(e));}
    finally{setBusy(false);}
  }
  return <div className="vp-week" aria-busy={loading||busy}>
    <div className="vp-status-head"><div><h3>{propiedad.nombre} · {semana}</h3>{data&&<p>{data.rango.desde} al {data.rango.hasta} · {data.revision?`Versión ${data.revision}`:'Cálculo actual'}</p>}</div><button type="button" className="secondary-button" disabled={loading||busy} onClick={()=>setRefresh(x=>x+1)}><RefreshCcw size={16}/> Actualizar</button></div>
    {error&&<MessageBox type="error">{error}</MessageBox>}
    {loading?<DataLoadingState title="Consultando corte semanal..." detail="Verificando jornadas y autorización en el servidor."/>:data&&<>
      <div className="vp-state-line"><span className={`vp-state ${data.estado}`}>{estados[data.estado]||data.estado}</span><span>{data.semanaTerminada?'Semana terminada':'Semana en curso o futura · solo consulta'}</span></div>
      {data.estado==='autorizada'&&<div className="vp-notice"><CheckCircle2 size={18}/> Autorización registrada. Esta etapa no libera efectivo ni registra pagos entregados.</div>}
      {data.desactualizado&&<div className="vp-alert">Las jornadas cambiaron desde el envío. La versión guardada se conserva; no puede utilizarse como corte actualizado. {data.estado==='pendiente'?'Devuélvela para que RH prepare otra versión.':'Antes de cualquier entrega, revisa la autorización.'}</div>}
      {data.errorVerificacion&&<div className="vp-alert">No fue posible comprobar el corte actual: {data.errorVerificacion}</div>}
      {data.revision>0&&<label className="vp-history-picker">Versión a consultar <select disabled={busy} value={historico} onChange={e=>setHistorico(e.target.value)}><option value="">Vista actual</option>{Array.from({length:data.revision},(_,i)=>i+1).map(n=><option key={n} value={n} disabled={n===data.revision && !data.vivo}>Versión {n}</option>)}</select></label>}
      {historico&&<div className="vp-notice">Consulta histórica de solo lectura. Regresa a Vista actual para realizar acciones.</div>}
      {corte?<DetalleCorte key={`${vista.huella}:${historico}`} corte={corte}/>:<div className="empty-state">No hay un corte enviado para esta semana. RH debe prepararlo y enviarlo a validación.</div>}
      {!historico&&<div className="vp-actions">
        {propio&&data.estado==='pendiente'&&<p className="muted">Otra cuenta con permiso de validación debe autorizar este corte.</p>}
        {data.puedePreparar&&['borrador','devuelta'].includes(data.estado)&&<button type="button" className="primary-button" disabled={!puedeEnviar||busy||!!error} onClick={()=>actuar('enviar')}>Enviar a validación</button>}
        {puedeDevolver&&<button type="button" className="primary-button" disabled={!data.puedeAutorizar||busy||!!error} onClick={()=>actuar('autorizar')}>Autorizar corte</button>}
        {(puedeDevolver||puedeRetirar)&&<div className="vp-return"><label>Motivo de {puedeRetirar?'retiro':'devolución'}<textarea value={motivo} maxLength={500} rows={3} onChange={e=>setMotivo(e.target.value)} placeholder="Describe qué debe revisarse..." disabled={busy}/></label>{puedeRetirar&&<label className="vp-checkbox"><input type="checkbox" checked={sinEntrega} onChange={e=>setSinEntrega(e.target.checked)}/> Confirmo que no se ha entregado efectivo por este corte.</label>}<button type="button" className="secondary-button" disabled={busy||motivo.trim().length<5||(puedeRetirar&&!sinEntrega)} onClick={()=>actuar(puedeRetirar?'retirar':'devolver')}>{puedeRetirar?'Retirar autorización':'Devolver a RH'}</button></div>}
      </div>}
      {!!data.historial.length&&<section className="vp-history"><h3>Historial de validación</h3>{[...data.historial].reverse().map((e,i)=><div key={i}><strong>{acciones[e.accion]||e.accion} · V{e.revision}</strong><small>{e.usuarioNombre} · {fechaHora(Date.parse(e.fecha),actual?.corte?.zona||'America/Mexico_City')}</small>{e.motivo&&<p>{e.motivo}</p>}</div>)}</section>}
    </>}
  </div>;
}
export default function ValidacionPagosPanel() {
  const {profile}=useAuth();
  const [properties,setProperties]=useState([]);
  const [selected,setSelected]=useState('');
  const [semana,setSemana]=useState(()=>semanaISOActual());
  const [error,setError]=useState('');
  const [loading,setLoading]=useState(true);
  useEffect(()=>{
    let alive=true;setLoading(true);setError('');
    listarPropiedadesAsistencia(profile).then(rows=>{if(!alive)return;const filtered=rows.filter(p=>!normalizarFiltroEventuales(`${p.codigo||''} ${p.nombre||''}`).includes('MEXICO'));setProperties(filtered);setSelected(old=>filtered.some(p=>p.id===old)?old:filtered[0]?.id||'');}).catch(e=>alive&&setError(errorTexto(e))).finally(()=>alive&&setLoading(false));
    return()=>{alive=false;};
  },[profile]);
  const propiedad=properties.find(p=>p.id===selected);
  return <section className="vp-panel"><div className="vp-header"><div><span>CONTROL DE PAGOS · ETAPA 1</span><h2>Validación de pagos de Eventuales</h2><p>Prepara y autoriza el corte semanal antes de entregar efectivo. No modifica el reporte ni registra pagos.</p></div><FileClock size={30}/></div>
    {error&&<MessageBox type="error">{error}</MessageBox>}
    {loading?<DataLoadingState title="Cargando propiedades..."/>:<><div className="vp-toolbar"><label>Propiedad<select value={selected} onChange={e=>setSelected(e.target.value)}>{properties.map(p=><option key={p.id} value={p.id}>{p.nombre}</option>)}</select></label><label>Semana<input type="week" value={semana} onChange={e=>{if(e.target.value)setSemana(e.target.value);}}/></label><button type="button" className="secondary-button" onClick={()=>setSemana(semanaISOActual())}><CalendarDays size={17}/> Semana actual</button></div>{propiedad?<SemanaValidacion key={`${propiedad.id}:${semana}`} propiedad={propiedad} semana={semana}/>:<div className="empty-state">No tienes propiedades operativas asignadas.</div>}</>}
  </section>;
}
