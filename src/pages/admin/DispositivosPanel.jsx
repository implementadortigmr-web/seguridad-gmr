import RestriccionesRecorridosPanel from "./RestriccionesRecorridosPanel";

// El catálogo histórico permanece intacto en Firestore; esta vista administra
// exclusivamente el filtro operativo de propiedades por celular.
export default function DispositivosPanel({ userId, propiedades }) {
  return <section><RestriccionesRecorridosPanel userId={userId} propiedades={propiedades} /></section>;
}
