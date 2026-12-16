import { useEffect, useState, useRef, useMemo } from "react";
import { Table, Button, Modal, Spinner, Form } from "react-bootstrap";
import XLSXStyle from "xlsx-js-style";
import { useLocation, useNavigate } from "react-router-dom";
import RemitosModal from "./RemitosModal";
import Swal from "sweetalert2";
import {
  listarRemitosPorObra,
  eliminarRemito,
} from "../../../../../helpers/queriesRemitos";
import { obtenerObra } from "../../../../../helpers/queriesObras";

import "../../../../../styles/verRemitos.css";

const estiloX = {
  position: "absolute",
  right: "34px",
  top: "50%",
  transform: "translateY(-50%)",
  cursor: "pointer",
  color: "#fff",
  fontSize: "14px",
  fontWeight: "900",
  zIndex: 5,
  userSelect: "none",
};

const fechaRemito = (r) => r.items?.[0]?.fecha || r.fecha || "";
const fechaKey = (r) => fechaRemito(r).toString().slice(0, 10);

const VerRemitos = () => {
  const [itemEditando, setItemEditando] = useState(null);
  const [remitoEditando, setRemitoEditando] = useState(null);

  const navigate = useNavigate();
  const location = useLocation();
  const { obraId, obraNombre, razonsocial, modalidad } = location.state || {};

  const [loading, setLoading] = useState(true);
  const [remitos, setRemitos] = useState([]);
  const [filtroRemito, setFiltroRemito] = useState("");
  const [fechaDesde, setFechaDesde] = useState("");
  const [fechaHasta, setFechaHasta] = useState("");
  const [precios, setPrecios] = useState(location.state?.precios || []);
  const [modalidadState, setModalidadState] = useState(location.state?.modalidad || "");
  const [showModalRemito, setShowModalRemito] = useState(false);
  const [obsSeleccionada, setObsSeleccionada] = useState("");
  const [remitoVer, setRemitoVer] = useState(null);
  const tableContainerRef = useRef(null);

  const cargarRemitos = async () => {
    if (!obraId) return;

    try {
      const data = await listarRemitosPorObra(obraId);
      setRemitos(data || []);
    } catch (error) {
      console.error("ERROR AL CARGAR REMITOS:", error);
      setRemitos([]);
    } finally {
      setLoading(false);
    }
  };

  const cargarPrecios = async () => {
    if (!obraId) return;
    try {
      const obra = await obtenerObra(obraId);
      if (obra) {
        if (obra.precio) setPrecios(obra.precio);
        if (obra.modalidad) setModalidadState(obra.modalidad);
      }
    } catch (error) {
      console.error("Error al cargar precios:", error);
    }
  };

  useEffect(() => {
    cargarRemitos();
    cargarPrecios();
  }, [obraId]);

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

  const remitosFiltrados = useMemo(
    () =>
      remitos
        .filter((r) => {
          if (filtroRemito && !String(r.remito).includes(filtroRemito)) return false;
          const f = fechaKey(r);
          if (fechaDesde && (!f || f < fechaDesde)) return false;
          if (fechaHasta && (!f || f > fechaHasta)) return false;
          return true;
        })
        .sort((a, b) => new Date(fechaRemito(b)) - new Date(fechaRemito(a))),
    [remitos, filtroRemito, fechaDesde, fechaHasta],
  );

  // Totales de lo que está a la vista: $ total y cantidad agrupada por unidad.
  // El ítem "Precio de la obra" (remito automático 9000+ de precio cerrado) es
  // el precio global de la obra y va aparte: los remitos de obra propia son
  // solo indicativos para la gestión interna y no se suman al global.
  const totalesFiltro = useMemo(() => {
    let importe = 0;
    let importeGlobal = 0;
    let hayGlobal = false;
    const porUnidad = {};
    remitosFiltrados.forEach((r) => {
      (r.items || []).forEach((i) => {
        const cant = Number(i.cantidad || 0);
        const subtotal = cant * Number(i.precioUnitario || 0);
        if (i.servicio === "Precio de la obra") {
          hayGlobal = true;
          importeGlobal += subtotal;
          return;
        }
        importe += subtotal;
        const unidad = i.unidad || "-";
        porUnidad[unidad] = (porUnidad[unidad] || 0) + cant;
      });
    });
    const unidades = Object.entries(porUnidad).filter(([, cant]) => cant);
    return { importe, importeGlobal, hayGlobal, unidades };
  }, [remitosFiltrados]);

  const handleEditarItem = (remito, item) => {
    setItemEditando({
      ...item,
      fecha: item.fecha || remito.fecha,
    });
    setRemitoEditando({ ...remito });
    setShowModalRemito(true);
  };

  const handleEliminarRemito = async (remitoId) => {
    const result = await Swal.fire({
      title: "¿Seguro querés borrar este remito?",
      icon: "warning",
      showCancelButton: true,
      customClass: { confirmButton: 'swal-btn-danger' },
      confirmButtonText: "Sí, borrar",
      cancelButtonText: "Cancelar",
    });

    if (!result.isConfirmed) return;

    await eliminarRemito(remitoId);

    await Swal.fire({
      icon: "success",
      title: "Eliminado",
      timer: 1000,
      showConfirmButton: false,
    });

    cargarRemitos();
  };

  if (!obraId) return <p>Obra no seleccionada.</p>;
  if (loading) return <Spinner animation="border" className="d-block mx-auto my-5" />;

  const formatoMiles = (valor) => {
    if (valor === undefined || valor === null) return "-";
    return new Intl.NumberFormat("es-AR").format(valor);
  };

  const calcularTotalNoFacturado = () => {
    return remitos
      .filter((remito) => remito.estado === "Sin facturar")
      .reduce((total, remito) => {
        const subtotalRemito = remito.items.reduce((sum, item) => {
          return sum + item.cantidad * item.precioUnitario;
        }, 0);
        return total + subtotalRemito;
      }, 0);
  };
  // Calcula el total absoluto de todos los remitos cargados
  const calcularTotalObra = () => {
    return remitos.reduce((total, remito) => {
      const subtotalRemito = remito.items.reduce((sum, item) => {
        if (item.servicio === "Precio de la obra") return sum;
        return sum + item.cantidad * item.precioUnitario;
      }, 0);
      return total + subtotalRemito;
    }, 0);
  };

  const totalObra = calcularTotalObra();

  const mostrarFechaDMY = (fecha) => {
    if (!fecha) return "-";
    const soloFecha = fecha.toString().slice(0, 10);
    const [y, m, d] = soloFecha.split("-");
    if (!y || !m || !d) return "-";
    return `${d}-${m}-${y}`;
  };

  const totalFacturado = remitos.reduce((sum, r) => sum + (r.montoFacturado || 0), 0);

  const totalNoFacturado = modalidadState === "Precio cerrado"
    ? (() => {
        const preciosArray = precios || [];
        const precioCerradoObj = preciosArray.find((p) => p.clasificacion === "Precio cerrado");
        const precioCerrado = precioCerradoObj ? Number(precioCerradoObj.precio || 0) : 0;
        return Math.max(0, precioCerrado - totalFacturado);
      })()
    : calcularTotalNoFacturado();

  const exportarExcel = () => {
    const headers = ["N° Remito", "Fecha", "Maquinista", "Máquina", "Servicio", "Cantidad", "Unidad", "$ Unitario", "$ Total", "Estado", "Observaciones"];
    const cols = ["A","B","C","D","E","F","G","H","I","J","K"];
    const currencyFmt = '"$"#,##0.00';
    const centerAlign = { horizontal: "center", vertical: "center" };
    const leftAlign = { horizontal: "left", vertical: "center" };
    const colWidths = [12, 12, 18, 16, 16, 10, 10, 14, 14, 14, 24];

    const filas = remitos
      .slice()
      .sort((a, b) => new Date(fechaRemito(b)) - new Date(fechaRemito(a)))
      .flatMap((remito) =>
      remito.items.map((item) => [
        remito.remito,
        mostrarFechaDMY(item.fecha || remito.fecha),
        item.personal || "-",
        item.maquina || "-",
        item.servicio || "-",
        item.cantidad,
        item.unidad,
        item.precioUnitario,
        item.cantidad * item.precioUnitario,
        remito.estado,
        item.observaciones || "-",
      ])
    );

    const ws = {};

    // Fila 1: título
    ws["A1"] = { v: "LISTADO DE REMITOS", t: "s", s: { font: { bold: true, sz: 14 }, alignment: leftAlign } };
    // Fila 2: fecha de emisión
    ws["A2"] = { v: `Fecha: ${new Date().toLocaleDateString("es-AR")}`, t: "s", s: { alignment: leftAlign } };
    // Fila 3: razón social
    ws["A3"] = { v: `Razón Social: ${razonsocial}`, t: "s", s: { font: { bold: true }, alignment: leftAlign } };
    // Fila 4: obra
    ws["A4"] = { v: `Obra: ${obraNombre}`, t: "s", s: { font: { bold: true }, alignment: leftAlign } };
    // Fila 5: vacía, Fila 6: headers

    headers.forEach((h, i) => {
      ws[`${cols[i]}6`] = { v: h, t: "s", s: { font: { bold: true }, alignment: centerAlign } };
    });

    // Filas desde la 7: datos
    // Columnas con moneda: H(7)=$ Unitario, I(8)=$ Total
    const currencyCols = new Set([7, 8]);
    filas.forEach((fila, rowIdx) => {
      fila.forEach((val, colIdx) => {
        const isCurrency = currencyCols.has(colIdx) && val !== null && val !== "-";
        ws[`${cols[colIdx]}${rowIdx + 7}`] = {
          v: val ?? "-",
          t: isCurrency ? "n" : typeof val === "number" ? "n" : "s",
          s: { alignment: centerAlign, ...(isCurrency ? { numFmt: currencyFmt } : {}) },
          ...(isCurrency ? { z: currencyFmt } : {}),
        };
      });
    });

    ws["!ref"] = `A1:${cols[cols.length - 1]}${filas.length + 6}`;
    ws["!cols"] = colWidths.map((wch) => ({ wch }));

    const libro = XLSXStyle.utils.book_new();
    XLSXStyle.utils.book_append_sheet(libro, ws, "Remitos");
    XLSXStyle.writeFile(libro, `Remitos_${obraNombre}.xlsx`);
  };

  return (
    <div className="container mt-3 px-4" style={{ flex: 1, display: "flex", flexDirection: "column", overflow: "hidden", minHeight: 0 }}>
      <h6 className="text-center mb-2">Remitos</h6>
      <div className="row align-items-center mb-2">
        <div className="col-4">
          <h6 className="mb-1">Razón social: <span className="nombreTitulos">{razonsocial}</span></h6>
          <h6 className="mb-0">Obra: <span className="nombreTitulos">{obraNombre}</span></h6>
        </div>

        <div className="col-4 text-center">
          <h6 className="mb-1">
            {modalidadState === "Precio cerrado" ? "Total obra propia" : "Total Obra"}:{" "}
            <span className="text-gray">${formatoMiles(totalObra)} + iva</span>
          </h6>
          <h6 className="mb-0">Sin facturar: <span className="text-gray">${formatoMiles(totalNoFacturado)} + iva</span></h6>
        </div>

        <div className="col-4 d-flex flex-column gap-2 align-items-end">
          <div className="d-flex gap-2">
            <Button size="sm" variant="outline-light" onClick={exportarExcel}>Excel</Button>
            <Button size="sm" variant="outline-success" onClick={() => navigate(-1)}>Volver</Button>
            <Button size="sm" variant="outline-primary" onClick={() => setShowModalRemito(true)}>Cargar Remito</Button>
          </div>
        </div>
      </div>
      <div className="d-flex flex-wrap gap-2 mb-2 align-items-center">
        <Form.Control
          size="sm"
          type="search"
          placeholder="N° Remito..."
          value={filtroRemito}
          onChange={(e) => setFiltroRemito(e.target.value)}
          style={{ width: "170px" }}
        />
        <span className="small text-muted ms-2">Desde</span>
        <div style={{ position: "relative", width: "170px" }}>
          <Form.Control
            size="sm"
            type="date"
            value={fechaDesde}
            max={fechaHasta || undefined}
            onChange={(e) => setFechaDesde(e.target.value)}
          />
          {fechaDesde && (
            <span onClick={() => setFechaDesde("")} style={estiloX}>✕</span>
          )}
        </div>
        <span className="small text-muted">Hasta</span>
        <div style={{ position: "relative", width: "170px" }}>
          <Form.Control
            size="sm"
            type="date"
            value={fechaHasta}
            min={fechaDesde || undefined}
            onChange={(e) => setFechaHasta(e.target.value)}
          />
          {fechaHasta && (
            <span onClick={() => setFechaHasta("")} style={estiloX}>✕</span>
          )}
        </div>
      </div>

      <div ref={tableContainerRef} style={{ flex: 1, overflowY: "auto", minHeight: 0 }} className="table-responsive">
        <Table striped bordered hover className="align-middle text-center tabla-remitos">
          <thead className="table-dark">
            <tr>
              <th>N° Remito</th>
              <th>Fecha</th>
              <th>Maquinista</th>
              <th>Máquina</th>
              <th>Servicio</th>
              <th>Cant.</th>
              <th>Unidad</th>
              <th>$ un</th>
              <th>$ total</th>
              <th>Estado</th>
              <th>Observaciones</th>
              <th>Acciones</th>
            </tr>
          </thead>
          <tbody>
            {remitosFiltrados.length > 0 ? (
              remitosFiltrados.map((remito) => {
                const items = remito.items;
                const item0 = items[0];

                const totalImporte = items.reduce(
                  (sum, i) => sum + i.cantidad * i.precioUnitario,
                  0,
                );
                const totalCantidad = items.reduce(
                  (sum, i) => sum + Number(i.cantidad || 0),
                  0,
                );
                const campo = (fn) => {
                  const valores = items.map(fn).filter(Boolean);
                  if (!valores.length) return "-";
                  const todos = valores.every((v) => v === valores[0]);
                  return todos ? valores[0] : "Varios";
                };

                const campoPrecio = (fn) => {
                  const valores = items.map(fn).filter((v) => v != null && v !== 0);
                  if (!valores.length) return null;
                  const todos = valores.every((v) => v === valores[0]);
                  return todos ? valores[0] : null;
                };

                const obsTexto = items
                  .map((i) => i.observaciones)
                  .filter(Boolean)
                  .join(" / ");

                const precioUnitarioComun = campoPrecio((i) => i.precioUnitario);

                return (
                  <tr key={remito._id}>
                    <td>{remito.remito}</td>
                    <td className="fecha-col">
                      {mostrarFechaDMY(item0.fecha || remito.fecha)}
                    </td>
                    <td>{campo((i) => i.personal)}</td>
                    <td>{campo((i) => i.maquina)}</td>
                    <td>{campo((i) => i.servicio)}</td>
                    <td>{totalCantidad || "-"}</td>
                    <td>{campo((i) => i.unidad)}</td>
                    <td>
                      {precioUnitarioComun
                        ? `$${formatoMiles(precioUnitarioComun)}`
                        : "-"}
                    </td>
                    <td>
                      {totalImporte
                        ? `$${formatoMiles(totalImporte)}`
                        : "Sin definir"}
                    </td>
                    <td>{remito.estado}</td>
                    <td>
                      {obsTexto ? (
                        <Button
                          variant="outline-success"
                          size="sm"
                          onClick={() => setObsSeleccionada(obsTexto)}
                        >
                          Ver
                        </Button>
                      ) : (
                        "-"
                      )}
                    </td>
                    <td>
                      <div className="d-flex justify-content-center gap-1">
                        <Button
                          variant="outline-warning"
                          size="sm"
                          onClick={() => handleEditarItem(remito, item0)}
                        >
                          Editar
                        </Button>
                        <Button
                          variant="outline-success"
                          size="sm"
                          onClick={() => setRemitoVer(remito)}
                        >
                          Ver
                        </Button>
                        <Button
                          variant="outline-danger"
                          size="sm"
                          onClick={() => handleEliminarRemito(remito._id)}
                        >
                          Borrar
                        </Button>
                      </div>
                    </td>
                  </tr>
                );
              })
            ) : (
              <tr>
                <td colSpan="13">No hay remitos</td>
              </tr>
            )}
          </tbody>
          {remitosFiltrados.length > 0 && (
            <tfoot className="table-dark">
              <tr>
                <td colSpan={5} className="text-end fw-bold">
                  {totalesFiltro.hayGlobal
                    ? "Remitos de obra propia:"
                    : `Total (${remitosFiltrados.length} remito${remitosFiltrados.length === 1 ? "" : "s"}):`}
                </td>
                {totalesFiltro.unidades.length > 1 ? (
                  <td colSpan={2} className="fw-bold">
                    {totalesFiltro.unidades
                      .map(([unidad, cant]) => `${formatoMiles(cant)} ${unidad}`)
                      .join(" / ")}
                  </td>
                ) : (
                  <>
                    <td className="fw-bold">
                      {totalesFiltro.unidades.length ? formatoMiles(totalesFiltro.unidades[0][1]) : "-"}
                    </td>
                    <td className="fw-bold">{totalesFiltro.unidades[0]?.[0] || "-"}</td>
                  </>
                )}
                <td></td>
                <td className="fw-bold">${formatoMiles(totalesFiltro.importe)}</td>
                <td colSpan={3}></td>
              </tr>
              {/* Precio cerrado: el global va en su propia fila, sin sumarse a
                  los remitos de obra propia (que son indicativos). */}
              {totalesFiltro.hayGlobal && (
                <tr>
                  <td colSpan={8} className="text-end fw-bold">
                    Precio de la obra (global):
                  </td>
                  <td className="fw-bold">${formatoMiles(totalesFiltro.importeGlobal)}</td>
                  <td colSpan={3}></td>
                </tr>
              )}
            </tfoot>
          )}
        </Table>
      </div>

      <RemitosModal
        show={showModalRemito}
        onCancel={() => {
          setShowModalRemito(false);
          setItemEditando(null);
          setRemitoEditando(null);
        }}
        obra={{
          _id: obraId,
          nombreobra: obraNombre,
          razonsocial,
          precio: precios,
          modalidad,
        }}
        itemEditando={itemEditando}
        remitoEditando={remitoEditando}
        onCreated={(remitoActualizado) => {
          if (remitoActualizado) {
            setRemitos((prev) =>
              prev.map((r) =>
                r._id === remitoActualizado._id ? remitoActualizado : r,
              ),
            );
          } else {
            cargarRemitos(); // fallback (crear remito)
          }

          setShowModalRemito(false);
          setItemEditando(null);
          setRemitoEditando(null);
        }}
      />

      <Modal show={!!remitoVer} onHide={() => setRemitoVer(null)} size="xl" centered>
        <Modal.Header closeButton>
          <Modal.Title>Remito N° {remitoVer?.remito}</Modal.Title>
        </Modal.Header>
        <Modal.Body>
          <div className="d-flex gap-4 mb-3 text-muted small">
            <span><strong>Fecha:</strong> {mostrarFechaDMY(remitoVer?.items?.[0]?.fecha || remitoVer?.fecha)}</span>
            <span><strong>Estado:</strong> {remitoVer?.estado}</span>
          </div>
          <Table striped bordered hover className="text-center align-middle">
            <thead className="table-dark">
              <tr>
                <th>Fecha</th>
                <th>Maquinista</th>
                <th>$/hs</th>
                <th>Máquina</th>
                <th>Servicio</th>
                <th>Cant.</th>
                <th>Unidad</th>
                <th>$ Unitario</th>
                <th>$ Total</th>
                <th>Observaciones</th>
              </tr>
            </thead>
            <tbody>
              {(remitoVer?.items || []).map((item, idx) => (
                <tr key={idx}>
                  <td>{mostrarFechaDMY(item.fecha || remitoVer.fecha)}</td>
                  <td>{item.personal || "-"}</td>
                  <td>{item.costoHoraPersonal ? `$${formatoMiles(item.costoHoraPersonal)}` : "-"}</td>
                  <td>{item.maquina || "-"}</td>
                  <td>{item.servicio || "-"}</td>
                  <td>{item.cantidad}</td>
                  <td>{item.unidad || "-"}</td>
                  <td>{item.precioUnitario ? `$${formatoMiles(item.precioUnitario)}` : "-"}</td>
                  <td>{item.cantidad && item.precioUnitario ? `$${formatoMiles(item.cantidad * item.precioUnitario)}` : "-"}</td>
                  <td>{item.observaciones || "-"}</td>
                </tr>
              ))}
            </tbody>
            <tfoot style={{ borderTop: "2px solid #ffc107" }}>
              <tr>
                <td colSpan={8} className="text-end fw-bold">Total:</td>
                <td className="fw-bold">
                  ${formatoMiles((remitoVer?.items || []).reduce((sum, i) => sum + i.cantidad * i.precioUnitario, 0))}
                </td>
                <td></td>
              </tr>
            </tfoot>
          </Table>
        </Modal.Body>
        <Modal.Footer>
          <Button variant="outline-secondary" onClick={() => setRemitoVer(null)}>Cerrar</Button>
        </Modal.Footer>
      </Modal>

      <Modal
        show={!!obsSeleccionada}
        onHide={() => setObsSeleccionada("")}
        centered
      >
        <Modal.Header closeButton className="border-bottom border-warning">
          <Modal.Title>Observaciones</Modal.Title>
        </Modal.Header>
        <Modal.Body>{obsSeleccionada}</Modal.Body>
        <Modal.Footer>
          <Button variant="outline-secondary" onClick={() => setObsSeleccionada("")}>
            Cerrar
          </Button>
        </Modal.Footer>
      </Modal>
    </div>
  );
};

export default VerRemitos;
