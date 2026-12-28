// Gota roja en la pestaña lateral izquierda, debajo de Reunión. Aparece solo si
// algún aceite tiene poco stock (el límite lo define el backend) y lleva a
// Movimientos de Aceites.
import { useEffect, useSyncExternalStore } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { listarStockBajo, EVENTO_ACEITES } from "../../helpers/queriesAceites";
import { hoverPestana, TRANSICION_PESTANA } from "./pestanaLateral";

const FONDO = "#f1f3f5";
const FONDO_HOVER = "#dee2e6";
const SOMBRA = "3px 4px 12px rgba(0,0,0,0.2)";
const SOMBRA_HOVER = "5px 6px 16px rgba(0,0,0,0.32)";

// Al navegar se vuelve a consultar solo si pasó este tiempo.
const VIGENCIA_MS = 5 * 60 * 1000;

// El dato vive fuera del componente: si se cambia de pantalla mientras la
// consulta está en curso, la respuesta igual actualiza la gota.
let ultimaConsulta = 0;
let nroConsulta = 0;
let bajosActuales = [];
const suscriptores = new Set();
const suscribir = (fn) => {
  suscriptores.add(fn);
  return () => suscriptores.delete(fn);
};
const leerBajos = () => bajosActuales;

const consultar = async () => {
  ultimaConsulta = Date.now();
  const nro = ++nroConsulta;
  try {
    const resp = await listarStockBajo();
    if (!resp?.ok) throw new Error("No se pudo consultar el stock de aceites");
    const datos = await resp.json();
    if (nro !== nroConsulta) return; // ya hay una consulta más nueva
    bajosActuales = datos;
    suscriptores.forEach((fn) => fn());
  } catch (error) {
    if (nro === nroConsulta) ultimaConsulta = 0; // reintenta al cambiar de pantalla
    console.error("Error consultando stock de aceites:", error);
  }
};

export default function AvisoAceite() {
  const bajos = useSyncExternalStore(suscribir, leerBajos);
  const { pathname } = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    if (Date.now() - ultimaConsulta > VIGENCIA_MS) consultar();
  }, [pathname]);

  // Compras, consumos y ediciones avisan para actualizar la gota al instante.
  useEffect(() => {
    window.addEventListener(EVENTO_ACEITES, consultar);
    return () => window.removeEventListener(EVENTO_ACEITES, consultar);
  }, []);

  if (bajos.length === 0) return null;

  const detalle = `Stock bajo de aceite: ${bajos
    .map((a) => `${a.tipo} (${a.stock.toLocaleString("es-AR")} lts)`)
    .join(", ")}`;

  return (
    <button
      type="button"
      title={detalle}
      aria-label={detalle}
      onClick={() => navigate("/consumo-aceites")}
      {...hoverPestana({
        lado: "izquierda",
        fondo: FONDO,
        fondoHover: FONDO_HOVER,
        sombra: SOMBRA,
        sombraHover: SOMBRA_HOVER,
      })}
      style={{
        position: "fixed",
        top: "calc(25% + 74px)",
        transform: "translateY(-50%)",
        left: 0,
        width: "48px",
        height: "64px",
        borderRadius: "0 16px 16px 0",
        backgroundColor: FONDO,
        border: "1px solid #dee2e6",
        borderLeft: "none",
        boxShadow: SOMBRA,
        transition: TRANSICION_PESTANA,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        cursor: "pointer",
        zIndex: 1040,
      }}
    >
      <i className="bi bi-droplet-fill" style={{ fontSize: "1.6rem", color: "#dc3545" }} />
    </button>
  );
}
