import { useEffect, useState } from "react";
import { Table, Form, Spinner, Button } from "react-bootstrap";
// Importamos useNavigate para poder redirigir
import { useNavigate, useLocation } from "react-router-dom";
import Swal from "sweetalert2";
import { listarObras, editarObra } from "../../../../../helpers/queriesObras.js";
import { listarRemitosPorObra } from "../../../../../helpers/queriesRemitos.js";
import { listarGastosPorObra } from "../../../../../helpers/queriesGastos.js";
import { listarPersonal } from "../../../../../helpers/queriesPersonal.js";
import { listarAceites } from "../../../../../helpers/queriesAceites.js";
import { listarPagosProveedoresPorObra } from "../../../../../helpers/queriesPagosProveedores";
import { valorHoraVigente, valorJornalVigente } from "../../../../../helpers/semanalUtils.js";
import { listarCargasGasoil } from "../../../../../helpers/queriesCargaGasoil.js";
import {
  obtenerHistorialGasoil,
  cargasDeObraValorizadas,
  precioGasoilVigente,
} from "../../../../../helpers/precioGasoil.js";
import "../../../../../styles/verRemitos.css";
import CostoObraTabla from "./CostoObraTabla"; 
import { mismoTexto } from "../../../../../helpers/normTexto.js";

// Color del estado y texto/variante del botón según en qué punto del análisis está la obra
const estiloEstado = (estado) => {
  if (estado === "Terminada +") return { clase: "text-success", variante: "outline-success", label: "Analizada +" };
  if (estado === "Terminada -") return { clase: "text-danger", variante: "outline-danger", label: "Analizada -" };
  if (estado === "Terminada, sin análisis") return { clase: "text-primary", variante: "outline-primary", label: "Sin info" };
  return { clase: "", variante: "outline-primary", label: "Análisis" };
};

const CostosObra = () => {
  const [obras, setObras] = useState([]);
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();
  // Desde el botón Reunión se entra con { estado: "En curso" } para prefiltrar.
  const location = useLocation();
  const estadoInicial = location.state?.estado ?? "Terminada, para análisis";

  const [busquedaCliente, setBusquedaCliente] = useState("");
  const [filtroEstadoPaso1, setFiltroEstadoPaso1] = useState(estadoInicial);
  const [razonSocialSeleccionada, setRazonSocialSeleccionada] = useState(null);
  const [filtroEstado, setFiltroEstado] = useState(estadoInicial);
  const [obraSeleccionada, setObraSeleccionada] = useState(null);
  const [datosAnalisis, setDatosAnalisis] = useState(null);
  const [loadingAnalisis, setLoadingAnalisis] = useState(false);

  useEffect(() => {
    const cargarDatos = async () => {
      try {
        setLoading(true);
        const respuesta = await listarObras();
        if (respuesta.status === 200) {
          const data = await respuesta.json();
          setObras(data);
        } else {
          setObras([]);
        }
      } catch (error) {
        console.error("Error al cargar obras:", error);
        setObras([]);
      } finally {
        setLoading(false);
      }
    };
    cargarDatos();
  }, []);

  useEffect(() => {
    const main = document.querySelector("main");
    const footer = document.querySelector("footer");
    if (main) {
      const mainTop = main.getBoundingClientRect().top;
      const footerH = footer ? footer.offsetHeight + parseInt(window.getComputedStyle(footer).marginTop || "0") : 0;
      main.style.overflow = "hidden";
      main.style.display = "flex";
      main.style.flexDirection = "column";
      main.style.height = `calc(100vh - ${mainTop}px - ${footerH}px)`;
    }
    return () => {
      if (main) {
        main.style.overflow = "";
        main.style.display = "";
        main.style.flexDirection = "";
        main.style.height = "";
      }
    };
  }, []);

  // Razones sociales únicas (filtradas por estado si se seleccionó uno)
  const obrasParaPaso1 = filtroEstadoPaso1
    ? obras.filter((o) =>
        filtroEstadoPaso1 === "Terminada"
          ? o.estado?.startsWith("Terminada")
          : o.estado === filtroEstadoPaso1
      )
    : obras;

  const razonesUnicas = [...new Set(obrasParaPaso1.map((o) => o.razonsocial).filter(Boolean))]
    .filter((r) => r.toLowerCase().includes(busquedaCliente.trim().toLowerCase()))
    .sort();

  // Obras del cliente seleccionado
  const obrasFiltradas = obras.filter((obra) => {
    if (!obra || !mismoTexto(obra.razonsocial, razonSocialSeleccionada)) return false;
    const coincideEstado =
      filtroEstado === "" ||
      (filtroEstado === "Terminada" ? obra.estado?.startsWith("Terminada") : obra.estado === filtroEstado);
    return coincideEstado;
  });

  const handleAnalisis = async (obra) => {
    setObraSeleccionada(obra);
    setLoadingAnalisis(true);
    setDatosAnalisis(null);

    try {
      const [
        remitosData,
        gastosData,
        personalRes,
        aceitesRes,
        pagosRes,
        cargasGasoilRes,
        historialGasoil,
      ] = await Promise.all([
        listarRemitosPorObra(obra._id),
        listarGastosPorObra(obra._id),
        listarPersonal(),
        listarAceites(),
        listarPagosProveedoresPorObra(obra.nombreobra).catch(() => []),
        listarCargasGasoil({ obra: obra.nombreobra }),
        obtenerHistorialGasoil(),
      ]);

      const remitos = Array.isArray(remitosData) ? remitosData : [];
      
      let gastosArray = [];
      if (gastosData && typeof gastosData.json === "function") {
         if (gastosData.ok) gastosArray = await gastosData.json();
      } else if (Array.isArray(gastosData)) {
         gastosArray = gastosData;
      }
      
      let personalDB = [];
      if (personalRes.ok) {
         personalDB = await personalRes.json();
      }

      const preciosArray = obra.precios || obra.precio || [];

      // Detalle línea por línea de cada número del análisis (lo muestra el modal
      // al tocar el número). Cada línea: { fecha, origen, descripcion, calculo, monto }.
      const fmt = (n) => new Intl.NumberFormat("es-AR").format(Math.round(Number(n || 0) * 100) / 100);
      const detalle = { gasoil: [], manoObra: [], otros: [], facturacion: [] };

      let totalFacturacion = 0;
      if (obra.modalidad === "Precio cerrado") {
        const precioCerradoObj = preciosArray.find(
          (p) => p.clasificacion === "Precio cerrado"
        );
        totalFacturacion = precioCerradoObj ? Number(precioCerradoObj.precio || 0) : 0;
        detalle.facturacion.push({
          fecha: precioCerradoObj?.fecha || "",
          origen: "Precio cerrado",
          descripcion: precioCerradoObj ? "Precio cerrado de la obra" : "Sin precio cerrado definido",
          calculo: "",
          monto: totalFacturacion,
        });
      } else {
        totalFacturacion = remitos.reduce((acc, remito) => {
          const subtotal = (remito.items || []).reduce((sum, item) => {
            const monto = Number(item.cantidad) * Number(item.precioUnitario);
            if (monto) {
              detalle.facturacion.push({
                fecha: item.fecha || remito.fecha,
                origen: `Remito N° ${remito.remito}`,
                descripcion: [item.maquina || item.servicio, item.personal].filter(Boolean).join(" — ") || "-",
                calculo: `${fmt(item.cantidad)} ${item.unidad || ""} × ${fmt(item.precioUnitario)}`,
                monto,
              });
            }
            return sum + monto;
          }, 0);
          return acc + subtotal;
        }, 0);
      }
      // Gasoil de los remitos viejos (hoy ya no se carga por ahí) más las cargas
      // del módulo Gasoil, valorizadas al precio vigente a la fecha de cada una.
      // Mismo criterio que la tabla de Gastos de la obra.
      const gasoilRemitos = remitos.reduce((total, remito) => {
        return total + (remito.items || []).reduce((acc, item) => {
          const litros = parseFloat(item.gasoil || 0);
          if (litros <= 0) return acc;
          // Precio de la página Gasoil vigente a la fecha del ítem (no el de la obra).
          const precioGasoil = precioGasoilVigente(historialGasoil, item.fecha || remito.fecha);
          detalle.gasoil.push({
            fecha: item.fecha || remito.fecha,
            origen: `Remito N° ${remito.remito}`,
            descripcion: item.maquina || "-",
            calculo: `${fmt(litros)} L × ${fmt(precioGasoil)}`,
            monto: litros * precioGasoil,
          });
          return acc + litros * precioGasoil;
        }, 0);
      }, 0);

      let gasoilCargas = 0;
      if (cargasGasoilRes?.ok) {
        const cargasObra = await cargasGasoilRes.json();
        const cargasVal = cargasDeObraValorizadas(
          cargasObra,
          historialGasoil,
          obra.nombreobra,
          obra.razonsocial
        );
        cargasVal.forEach((c) =>
          detalle.gasoil.push({
            fecha: c.fecha,
            origen: "Carga de gasoil",
            descripcion: c.maquina,
            calculo: `${fmt(c.litros)} L × ${fmt(c.precio)}`,
            monto: c.total,
          })
        );
        gasoilCargas = cargasVal.reduce((acc, c) => acc + c.total, 0);
      }

      const totalGasoil = gasoilRemitos + gasoilCargas;

      // Costo de personal por ítem, usando costoHoraPersonal de remitos
      // o el semanal vigente a la fecha del remito como fallback.
      let totalPersonalCalculado = 0;
      remitos.forEach((remito) => {
        if (!remito.items) return;
        remito.items.forEach((item) => {
          if (!item.personal) return;
          const costoHora = Number(item.costoHoraPersonal || 0);
          if (costoHora > 0) {
            const esServicio = item.servicio && item.servicio !== "";
            const cantidad = esServicio ? 8 : Number(item.cantidad || 0);
            totalPersonalCalculado += cantidad * costoHora;
            detalle.manoObra.push({
              fecha: item.fecha || remito.fecha,
              origen: `Remito N° ${remito.remito}`,
              descripcion: `${item.personal} — ${item.maquina || item.servicio || "-"}`,
              calculo: `${fmt(cantidad)} hs × ${fmt(costoHora)}`,
              monto: cantidad * costoHora,
            });
          } else {
            const empleadoEncontrado = personalDB.find(
              (p) => p.nombre.trim().toLowerCase() === item.personal.trim().toLowerCase()
            );
            if (!empleadoEncontrado) return;
            const esServicio = item.servicio && item.servicio !== "";
            const fechaRef = item.fecha || remito.fecha;
            // Servicio = un jornal (un día); máquina = por hora.
            const valorUnitario = esServicio
              ? valorJornalVigente(empleadoEncontrado.semanal, fechaRef)
              : valorHoraVigente(empleadoEncontrado.semanal, fechaRef);
            const cantidad = esServicio ? 1 : Number(item.cantidad || 0);
            totalPersonalCalculado += cantidad * valorUnitario;
            detalle.manoObra.push({
              fecha: fechaRef,
              origen: `Remito N° ${remito.remito}`,
              descripcion: `${item.personal} — ${item.maquina || item.servicio || "-"}`,
              calculo: esServicio
                ? `1 jornal × ${fmt(valorUnitario)}`
                : `${fmt(cantidad)} hs × ${fmt(valorUnitario)}`,
              monto: cantidad * valorUnitario,
            });
          }
        });
      });

      const lineaGasto = (g) => ({
        fecha: g.fecha || (g.createdAt || "").substring(0, 10),
        origen: g.remito && g.remito !== "-" ? `Gasto (remito ${g.remito})` : "Gasto",
        descripcion: [g.item, g.observaciones].filter(Boolean).join(" — ") || "-",
        calculo: `${fmt(g.cantidad)} ${g.unidad || ""} × ${fmt(g.costoUnitario)}`,
        monto: Number((g.costoUnitario || 0) * (g.cantidad || 0)),
      });

      const gastosManoObra = gastosArray.filter(g => {
            const cat = (g.categoria || "").toLowerCase();
            return cat === "mano de obra" || cat === "sueldos" || cat === "personal";
        });
      gastosManoObra.forEach((g) => detalle.manoObra.push(lineaGasto(g)));
      const totalManoObraManual = gastosManoObra
        .reduce((acc, item) => acc + Number((item.costoUnitario || 0) * (item.cantidad || 0)), 0); 

      const totalManoObraFinal = totalPersonalCalculado + totalManoObraManual;

      const gastosOtros = gastosArray.filter(g => {
            const cat = (g.categoria || "").toLowerCase().trim();
            if (cat === "gasoil" || cat === "combustible") return false;
            if (cat === "mano de obra" || cat === "sueldos" || cat === "personal") return false;
            return true;
        });
      gastosOtros.forEach((g) => detalle.otros.push(lineaGasto(g)));
      const totalOtros = gastosOtros
        .reduce((acc, item) => acc + Number((item.costoUnitario || 0) * (item.cantidad || 0)), 0);

      // Sumar los pagos a proveedores que pertenecen a esta obra
      const pagosObra = (pagosRes || []).flatMap((pago) => {
        const itemsObra = (pago.pagos || []).filter((item) => mismoTexto(item.factura?.obra, obra.nombreobra));
        return itemsObra.map((item) => ({
          montoPagado: item.montoPagado || 0,
          fecha: pago.fecha,
          proveedor: pago.proveedor,
          factura: item.factura,
        }));
      });
      pagosObra.forEach((p) =>
        detalle.otros.push({
          fecha: p.fecha,
          origen: "Pago a proveedor",
          descripcion: [
            p.proveedor,
            p.factura?.numeroFactura ? `${p.factura.tipoFactura || "Factura"} N° ${p.factura.numeroFactura}` : "",
            p.factura?.concepto,
          ].filter(Boolean).join(" — "),
          calculo: "",
          monto: p.montoPagado,
        })
      );
      const totalPagosProveedores = pagosObra.reduce((sum, p) => sum + p.montoPagado, 0);
      const totalOtrosConPagos = totalOtros + totalPagosProveedores;

      // --- CÁLCULO ACEITES ---
      let aceitesDB = [];
      if (aceitesRes?.ok) {
        aceitesDB = await aceitesRes.json();
      }

      let totalAceites = 0;
      aceitesDB.forEach((aceite) => {
        const movimientos = aceite.movimientos || [];
        const litrosObra = movimientos
          .filter((m) => m.tipoMov === "SALIDA" && mismoTexto(m.obra, obra.nombreobra))
          .reduce((acc, m) => acc + Number(m.litros || 0), 0);

        if (litrosObra <= 0) return;

        const ultimaCompra = movimientos
          .filter((m) => m.tipoMov === "INGRESO" && m.litros > 0)
          .sort((a, b) => new Date(b.fecha) - new Date(a.fecha))[0];
        const precioPorLitro = ultimaCompra ? Number(ultimaCompra.precio || 0) / Number(ultimaCompra.litros) : 0;

        totalAceites += litrosObra * precioPorLitro;
      });

      setDatosAnalisis({
        gasoil: totalGasoil,
        manoObra: totalManoObraFinal,
        otros: totalOtrosConPagos,
        aceites: totalAceites,
        facturacion: totalFacturacion,
        detalle,
      });

    } catch (error) {
      console.error("Error crítico en análisis:", error);
      setDatosAnalisis({ gasoil: 0, manoObra: 0, otros: 0, aceites: 0, facturacion: 0 });
    } finally {
      setLoadingAnalisis(false);
    }
  };

  const handleVolver = () => {
    setObraSeleccionada(null);
    setDatosAnalisis(null);
  };

  const handleAnalizada = async (comentario, saldoFinal) => {
    if (!obraSeleccionada) return;
    const nuevoEstado = saldoFinal >= 0 ? "Terminada +" : "Terminada -";
    try {
      const resp = await editarObra(obraSeleccionada._id, {
        estado: nuevoEstado,
        comentariosAnalisis: comentario,
        saldoAnalisis: saldoFinal,
      });
      if (resp?.ok) {
        setObras((prev) =>
          prev.map((o) =>
            o._id === obraSeleccionada._id
              ? { ...o, estado: nuevoEstado, comentariosAnalisis: comentario, saldoAnalisis: saldoFinal }
              : o
          )
        );
        handleVolver();
        Swal.fire({
          icon: "success",
          title: "Obra analizada",
          timer: 2000,
          showConfirmButton: false,
        });
      } else {
        Swal.fire({
          icon: "error",
          title: "Error",
          text: "No se pudo marcar la obra como analizada",
        });
      }
    } catch (error) {
      console.error("Error al marcar obra como analizada:", error);
      Swal.fire({
        icon: "error",
        title: "Error inesperado",
        text: "No se pudo procesar la solicitud",
      });
    }
  };

  const handleSinInformacion = async (comentario) => {
    if (!obraSeleccionada) return;
    const nuevoEstado = "Terminada, sin análisis";
    try {
      const resp = await editarObra(obraSeleccionada._id, {
        estado: nuevoEstado,
        comentariosAnalisis: comentario,
      });
      if (resp?.ok) {
        setObras((prev) =>
          prev.map((o) =>
            o._id === obraSeleccionada._id
              ? { ...o, estado: nuevoEstado, comentariosAnalisis: comentario }
              : o
          )
        );
        handleVolver();
        Swal.fire({
          icon: "success",
          title: "Obra analizada",
          timer: 2000,
          showConfirmButton: false,
        });
      } else {
        Swal.fire({
          icon: "error",
          title: "Error",
          text: "No se pudo cambiar el estado de la obra",
        });
      }
    } catch (error) {
      console.error("Error al marcar obra sin análisis:", error);
      Swal.fire({
        icon: "error",
        title: "Error inesperado",
        text: "No se pudo procesar la solicitud",
      });
    }
  };

  const handleVolverAClientes = () => {
    setRazonSocialSeleccionada(null);
    setFiltroEstado(estadoInicial);
    // no reseteamos filtroEstadoPaso1 para mantener el estado elegido al volver
  };

 
  // --- FUNCIÓN PARA IR A VER LOS GASTOS ---
  const handleVerGastos = () => {
    // 1. Buscamos los precios donde sea que estén (singular o plural)
    const listaPrecios = obraSeleccionada.precios || obraSeleccionada.precio || [];

    // 2. Preparamos el objeto EXACTO que GastoTabla espera recibir
    const obraParaEnviar = {
        ...obraSeleccionada,       // Copiamos _id, nombreobra, razonsocial, etc.
        precios: listaPrecios      // FORZAMOS a que la propiedad se llame "precios"
    };

    // 3. Enviamos el objeto corregido
    // REVISA QUE LA RUTA SEA LA CORRECTA (ej: "/gastos", "/gastos-tabla", etc.)
    navigate("/gastos", { state: obraParaEnviar });
  };

  if (loading) return <Spinner animation="border" className="d-block mx-auto my-5" />;

  if (obraSeleccionada) {
    if (loadingAnalisis) {
        return (
            <div className="text-center py-5">
                <Spinner animation="border" variant="primary" />
                <p className="mt-2">Calculando...</p>
            </div>
        );
    }
    return (
        <CostoObraTabla
            obra={obraSeleccionada}
            costos={datosAnalisis}
            onVolver={handleVolver}
            onVerGastos={handleVerGastos}
            onAnalizada={handleAnalizada}
            onSinInformacion={handleSinInformacion}
        />
    );
  }

  // PASO 1: elegir razón social
  if (!razonSocialSeleccionada) {
    return (
      <div style={{ flex: 1, display: "flex", flexDirection: "column", overflow: "hidden", minHeight: 0 }}>
        <div style={{ width: "50%", marginLeft: "auto", marginRight: "auto", display: "flex", flexDirection: "column", flex: 1, minHeight: 0, overflow: "hidden" }}>
          <div className="pt-2 pb-1">
            <h6 className="text-center my-2">Análisis y resultado de cada obra</h6>
            <div className="d-flex justify-content-between align-items-center gap-2 mb-2">
              <Form.Control size="sm" type="search" placeholder="Buscar razón social..." value={busquedaCliente} onChange={(e) => setBusquedaCliente(e.target.value)} style={{ flex: 1 }} />
              <div style={{ position: "relative", width: "210px", flexShrink: 0 }}>
                <Form.Select size="sm" value={filtroEstadoPaso1} onChange={(e) => setFiltroEstadoPaso1(e.target.value)} style={filtroEstadoPaso1 ? { backgroundImage: "none" } : {}}>
                  <option value="">Todos los estados</option>
                  <option value="En curso">En curso</option>
                  <option value="Terminada, para análisis">Terminada, para análisis</option>
                  <option value="Terminada">Terminada</option>
                </Form.Select>
                {filtroEstadoPaso1 && (
                  <span onClick={() => setFiltroEstadoPaso1("")} style={{ position: "absolute", right: "10px", top: "50%", transform: "translateY(-50%)", cursor: "pointer", color: "#6c757d", fontSize: "14px", fontWeight: "900", zIndex: 5, userSelect: "none" }}>✕</span>
                )}
              </div>
              <Button size="sm" variant="outline-success" onClick={() => navigate(-1)}>Volver</Button>
            </div>
          </div>
          <div style={{ flex: 1, overflowY: "auto", minHeight: 0 }}>
            <Table striped bordered hover className="text-center align-middle" size="sm">
              <thead className="table-dark">
                <tr>
                  <th>Razón Social</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {razonesUnicas.length === 0 ? (
                  <tr><td colSpan="2">{filtroEstadoPaso1 ? `No hay clientes con obras en estado "${filtroEstadoPaso1}"` : "No hay clientes"}</td></tr>
                ) : (
                  razonesUnicas.map((razon) => (
                    <tr key={razon}>
                      <td className="text-start ps-3">{razon}</td>
                      <td>
                        <Button size="sm" variant="outline-primary" onClick={() => setRazonSocialSeleccionada(razon)}>Ver obras</Button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </Table>
          </div>
        </div>
      </div>
    );
  }

  const estiloX = { position: "absolute", right: "10px", top: "50%", transform: "translateY(-50%)", cursor: "pointer", color: "#fff", fontSize: "14px", fontWeight: "900", zIndex: 5, userSelect: "none" };
  const selectActivo = { backgroundImage: "none" };

  // PASO 2: obras del cliente seleccionado
  return (
    <div style={{ flex: 1, display: "flex", flexDirection: "column", overflow: "hidden", minHeight: 0 }}>
      <div style={{ width: "50%", marginLeft: "auto", marginRight: "auto", display: "flex", flexDirection: "column", flex: 1, minHeight: 0, overflow: "hidden" }}>
        <div className="pt-2 pb-1">
          <h6 className="text-center my-2">Análisis y resultado de cada obra</h6>
          <h6 className="text-center mb-2">Razón social: <span className="nombreTitulos">{razonSocialSeleccionada}</span></h6>
          <div className="d-flex justify-content-between align-items-center mb-2">
            <div style={{ position: "relative", width: "200px" }}>
              <Form.Select size="sm" value={filtroEstado} onChange={(e) => setFiltroEstado(e.target.value)} style={filtroEstado ? selectActivo : {}}>
                <option value="">Todos los estados</option>
                <option value="En curso">En curso</option>
                <option value="Terminada, para análisis">Terminada, para análisis</option>
                <option value="Terminada">Terminada</option>
              </Form.Select>
              {filtroEstado && <span onClick={() => setFiltroEstado("")} style={estiloX}>✕</span>}
            </div>
            <Button size="sm" variant="outline-success" onClick={handleVolverAClientes}>Volver</Button>
          </div>
        </div>
        <div style={{ flex: 1, overflowY: "auto", minHeight: 0 }}>
          <Table striped bordered hover className="text-center align-middle" size="sm">
            <thead className="table-dark">
              <tr>
                <th>Nombre de la Obra</th>
                <th>Estado</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {obrasFiltradas.length === 0 ? (
                <tr><td colSpan="3">No hay obras para este cliente</td></tr>
              ) : (
                obrasFiltradas.map((obra) => (
                  <tr key={obra._id}>
                    <td>{obra.nombreobra}</td>
                    <td className={estiloEstado(obra.estado).clase}>{obra.estado}</td>
                    <td>
                      <Button
                        size="sm"
                        variant={estiloEstado(obra.estado).variante}
                        onClick={() => handleAnalisis(obra)}
                      >
                        {estiloEstado(obra.estado).label}
                      </Button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </Table>
        </div>
      </div>
    </div>
  );
};

export default CostosObra;