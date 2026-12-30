import React, { useState, useEffect } from "react";
import { Table, Button, Spinner, Form, Card, Modal } from "react-bootstrap";
import { useNavigate } from "react-router-dom";
import Swal from "sweetalert2";
import XLSXStyle from "xlsx-js-style";

import { listarAceites, registrarCompraAPI, registrarConsumoAPI, borrarAceite, editarCompraAPI, borrarCompraAPI, editarAceite } from "../../../../../helpers/queriesAceites";
import { listarMaquinas } from "../../../../../helpers/queriesMaquinas";
import { normTexto } from "../../../../../helpers/normTexto.js";

import AsyncButton from "../../../../shared/AsyncButton";
import AceiteCompraModal from "./AceiteCompraModal";
import AceiteConsumoModal from "./AceiteConsumoModal";

// Mismo criterio que la gota roja de aviso (listarStockBajo en el backend):
// 50 litros o menos; grasa e hidráulico 68 avisan solo con la alarma a mano.
const esAlarmaManual = (tipo) => /^\s*(grasa|hidr[aá]ulico\s*68)\b/i.test(tipo);
const enAlarma = ({ tipo, saldo, alarmaManual }) =>
  esAlarmaManual(tipo) ? alarmaManual : Math.round(saldo * 100) / 100 <= 50;

const AceiteTabla = () => {
  const navigate = useNavigate();
  const [aceites, setAceites] = useState([]);
  const [maquinas, setMaquinas] = useState([]);
  const [loading, setLoading] = useState(true);

  const [showCompraModal, setShowCompraModal] = useState(false);
  const [showConsumoModal, setShowConsumoModal] = useState(false);
  const [showEditConsumoModal, setShowEditConsumoModal] = useState(false);
  const [showResumen, setShowResumen] = useState(false);
  const [resumenDesde, setResumenDesde] = useState("");
  const [resumenHasta, setResumenHasta] = useState("");
  const [consumoAEditar, setConsumoAEditar] = useState(null);
  const [showEditCompraModal, setShowEditCompraModal] = useState(false);
  const [compraAEditar, setCompraAEditar] = useState(null);

  const [filtroTipo, setFiltroTipo] = useState("");
  const [filtroMaquina, setFiltroMaquina] = useState("");

  useEffect(() => {
    cargarDatos();
  }, []);

  const cargarDatos = async () => {
    try {
      const [respAceites, respMaquinas] = await Promise.all([
        listarAceites(),
        listarMaquinas()
      ]);
      if (respAceites?.ok) setAceites(await respAceites.json());
      if (respMaquinas?.ok) setMaquinas(await respMaquinas.json());
    } catch (error) {
      console.error("Error cargando datos:", error);
    } finally {
      setLoading(false);
    }
  };

  const mostrarFechaDMY = (fecha) => {
    if (!fecha) return "-";
    const cleanFecha = fecha.includes("T") ? fecha.split("T")[0] : fecha;
    const parts = cleanFecha.split("-");
    if (parts.length !== 3) return "-";
    const [y, m, d] = parts;
    return `${d}-${m}-${y}`;
  };

  // Calcular saldo por tipo de aceite
  const resumen = aceites.map((aceite) => {
    let saldo = 0;
    (aceite.movimientos || []).forEach((mov) => {
      if (mov.tipoMov === "INGRESO") {
        saldo += mov.litros;
      } else {
        saldo -= mov.litros;
      }
    });
    return { _id: aceite._id, tipo: aceite.tipo, saldo, alarmaManual: !!aceite.alarmaManual };
  });

  // Aplanar movimientos: la tabla muestra consumos (SALIDA) y compras (INGRESO)
  const movimientos = [];
  aceites.forEach((aceite) => {
    (aceite.movimientos || []).forEach((mov) => {
      movimientos.push({ ...mov, tipoAceite: aceite.tipo, aceiteId: aceite._id });
    });
  });
  movimientos.sort((a, b) => new Date(b.fecha) - new Date(a.fecha));
  const esCompra = (m) => m.tipoMov === "INGRESO";
  const consumos = movimientos.filter((m) => !esCompra(m));
  // En las compras, la columna Máquina muestra el proveedor
  const textoMaquina = (m) =>
    esCompra(m) ? `Compra${m.proveedor ? ` - ${m.proveedor}` : ""}` : m.maquina || "-";

  // Listas únicas para filtros
  const tiposUnicos = [...new Set(movimientos.map((m) => m.tipoAceite))];
  const maquinasUnicas = [...new Set(consumos.map((c) => c.maquina).filter(Boolean))];

  // Resumen: litros consumidos por máquina y tipo de aceite (solo filtra por
  // las fechas del modal, no por los filtros de la tabla)
  const porMaquina = {};
  consumos.forEach((c) => {
    const dia = (c.fecha || "").slice(0, 10);
    if (resumenDesde && dia < resumenDesde) return;
    if (resumenHasta && dia > resumenHasta) return;
    const clave = normTexto(c.maquina);
    if (!porMaquina[clave]) porMaquina[clave] = { maquina: c.maquina || "Sin máquina", litros: {} };
    const { litros } = porMaquina[clave];
    litros[c.tipoAceite] = (litros[c.tipoAceite] || 0) + (Number(c.litros) || 0);
  });
  // "Ajuste" no es una máquina: va siempre al final y en rojo
  const esAjuste = (r) => normTexto(r.maquina) === normTexto("Ajuste");
  const resumenMaquinas = Object.values(porMaquina).sort((a, b) =>
    esAjuste(a) - esAjuste(b) || a.maquina.localeCompare(b.maquina, "es", { numeric: true })
  );
  const tiposResumen = [...new Set(consumos.map((c) => c.tipoAceite))].sort((a, b) => a.localeCompare(b, "es", { numeric: true }));

  // Filtrar movimientos
  const movimientosFiltrados = movimientos.filter((c) => {
    if (filtroTipo && c.tipoAceite !== filtroTipo) return false;
    if (filtroMaquina && c.maquina !== filtroMaquina) return false;
    return true;
  });

  // --- ALARMA MANUAL ---
  const cambiarAlarma = async (item) => {
    const resp = await editarAceite(item._id, { alarmaManual: !item.alarmaManual });
    if (resp?.ok) await cargarDatos();
    else Swal.fire("Error", "No se pudo cambiar la alarma", "error");
  };

  // --- COMPRA ---
  const handleCompra = async (datos) => {
    try {
      // Buscar el aceite que coincida con el tipo seleccionado
      const aceite = aceites.find((a) => a.tipo === datos.tipoAceite);
      if (!aceite) {
        Swal.fire("Error", "No se encontró el tipo de aceite", "error");
        return;
      }
      const resp = await registrarCompraAPI(aceite._id, datos);
      if (resp?.ok) {
        Swal.fire({ icon: "success", title: "Compra registrada", timer: 2000, showConfirmButton: false });
        setShowCompraModal(false);
        cargarDatos();
      } else {
        const err = await resp.json();
        Swal.fire("Error", err.msg || "No se pudo registrar", "error");
      }
    } catch (error) {
      Swal.fire("Error", "Error de conexión", "error");
    }
  };

  // --- CONSUMO ---
  const handleConsumo = async (datos) => {
    try {
      const aceite = aceites.find((a) => a.tipo === datos.tipoAceite);
      if (!aceite) {
        Swal.fire("Error", "No se encontró el tipo de aceite", "error");
        return;
      }
      const resp = await registrarConsumoAPI(aceite._id, datos);
      if (resp?.ok) {
        Swal.fire({ icon: "success", title: "Consumo registrado", timer: 2000, showConfirmButton: false });
        setShowConsumoModal(false);
        cargarDatos();
      } else {
        const err = await resp.json();
        Swal.fire("Error", err.msg || "No se pudo registrar", "error");
      }
    } catch (error) {
      Swal.fire("Error", "Error de conexión", "error");
    }
  };

  // --- BORRAR ---
  const handleBorrar = async (id) => {
    const result = await Swal.fire({
      title: "¿Borrar aceite?",
      icon: "warning",
      showCancelButton: true,
      customClass: { confirmButton: 'swal-btn-danger' },
      confirmButtonText: "Sí, borrar",
      cancelButtonText: "Cancelar",
    });
    if (result.isConfirmed) {
      const resp = await borrarAceite(id);
      if (resp?.ok) {
        Swal.fire({ icon: "success", title: "Aceite borrado", timer: 2000, showConfirmButton: false });
        cargarDatos();
      } else {
        Swal.fire("Error", "No se pudo eliminar", "error");
      }
    }
  };

  // --- EXCEL ---
  const exportarExcel = () => {
    const centro = { alignment: { horizontal: "center", vertical: "center" } };
    const izquierda = { alignment: { horizontal: "left", vertical: "center" } };
    const headers = ["Fecha", "Tipo Aceite", "Litros", "Máquina", "Observaciones"];

    const ws = XLSXStyle.utils.aoa_to_sheet([
      [{ v: "Movimientos de Aceites", t: "s", s: { ...izquierda, font: { bold: true, sz: 14 } } }],
      [{ v: `Fecha: ${new Date().toLocaleDateString("es-AR")}`, t: "s", s: izquierda }],
      headers.map((h) => ({ v: h, t: "s", s: { ...centro, font: { bold: true } } })),
      ...movimientosFiltrados.map((c) => [
        { v: mostrarFechaDMY(c.fecha), t: "s", s: centro },
        { v: c.tipoAceite || "-", t: "s", s: centro },
        { v: Number(c.litros) || 0, t: "n", s: centro },
        { v: textoMaquina(c), t: "s", s: centro },
        { v: c.observaciones || "-", t: "s", s: centro },
      ]),
    ]);
    ws["!cols"] = [{ wch: 14 }, { wch: 24 }, { wch: 10 }, { wch: 22 }, { wch: 40 }];

    const wb = XLSXStyle.utils.book_new();
    XLSXStyle.utils.book_append_sheet(wb, ws, "Movimientos");
    XLSXStyle.writeFile(wb, "MovimientosAceites.xlsx");
  };

  // --- EDITAR CONSUMO ---
  const abrirEditarConsumo = (c) => {
    setConsumoAEditar(c);
    setShowEditConsumoModal(true);
  };

  const handleEditarConsumo = async (datos) => {
    try {
      const resp = await editarCompraAPI(consumoAEditar.aceiteId, consumoAEditar._id, {
        fecha: datos.fecha,
        tipoAceite: datos.tipoAceite,
        cantidad: datos.litros,
        maquina: datos.maquina,
        obra: datos.obra,
        observaciones: datos.observaciones,
      });
      if (resp?.ok) {
        Swal.fire({ icon: "success", title: "Consumo actualizado", timer: 2000, showConfirmButton: false });
        setShowEditConsumoModal(false);
        setConsumoAEditar(null);
        cargarDatos();
      } else {
        const err = await resp?.json().catch(() => null);
        Swal.fire("Error", err?.msg || "No se pudo actualizar", "error");
      }
    } catch (error) {
      Swal.fire("Error", "Error de conexión", "error");
    }
  };

  // --- EDITAR COMPRA ---
  const abrirEditarCompra = (c) => {
    setCompraAEditar(c);
    setShowEditCompraModal(true);
  };

  const handleEditarCompra = async (datos) => {
    try {
      const resp = await editarCompraAPI(compraAEditar.aceiteId, compraAEditar._id, datos);
      if (resp?.ok) {
        Swal.fire({ icon: "success", title: "Compra actualizada", timer: 2000, showConfirmButton: false });
        setShowEditCompraModal(false);
        setCompraAEditar(null);
        cargarDatos();
      } else {
        const err = await resp?.json().catch(() => null);
        Swal.fire("Error", err?.msg || "No se pudo actualizar", "error");
      }
    } catch {
      Swal.fire("Error", "Error de conexión", "error");
    }
  };

  // --- BORRAR MOVIMIENTO (consumo o compra) ---
  const handleBorrarMovimiento = async (c) => {
    const result = await Swal.fire({
      title: esCompra(c) ? "¿Borrar esta compra?" : "¿Borrar este consumo?",
      icon: "warning",
      showCancelButton: true,
      customClass: { confirmButton: 'swal-btn-danger' },
      confirmButtonText: "Sí, borrar",
      cancelButtonText: "Cancelar",
    });
    if (result.isConfirmed) {
      const resp = await borrarCompraAPI(c.aceiteId, c._id);
      if (resp?.ok) {
        Swal.fire({ icon: "success", title: esCompra(c) ? "Compra borrada" : "Consumo borrado", timer: 2000, showConfirmButton: false });
        cargarDatos();
      } else {
        Swal.fire("Error", "No se pudo borrar", "error");
      }
    }
  };

  if (loading) return <Spinner animation="border" className="d-block mx-auto my-5" />;

  return (
    <>
    <div className="w-75 mx-auto my-2">
      <h6 className="text-center mb-3">Movimientos de Aceites</h6>

      <div className="d-flex justify-content-between align-items-center mb-3">
        <div className="d-flex gap-2">
          <Button size="sm" variant="outline-primary" onClick={() => setShowCompraModal(true)}>Compra de Aceite</Button>
          <Button size="sm" variant="outline-danger" onClick={() => setShowConsumoModal(true)}>Consumo de Aceite</Button>
          <Button size="sm" variant="outline-info" onClick={() => setShowResumen(true)}>Resumen</Button>
        </div>
        <div className="d-flex gap-2">
          <Button size="sm" variant="outline-light" onClick={exportarExcel}>Excel</Button>
          <Button size="sm" variant="outline-success" onClick={() => navigate(-1)}>Volver</Button>
        </div>
      </div>

      <div className="d-flex flex-wrap gap-2 mb-3">
        {resumen.map((item) => (
          <Card key={item._id} className={`flex-fill text-center ${enAlarma(item) ? "border-danger" : ""}`} style={{ minWidth: 170 }}>
            <Card.Body className="p-2">
              <div className="small text-muted">Stock {item.tipo}</div>
              <div className="fs-4 text-success">{item.saldo.toLocaleString("es-AR")} lts</div>
              <Button size="sm" variant="outline-primary" className="mt-1 py-0 px-2" style={{ fontSize: "0.7rem" }} onClick={() => navigate(`/compras-aceites?tipo=${encodeURIComponent(item.tipo)}`)}>Ver detalle de compra</Button>
              {esAlarmaManual(item.tipo) && (
                <AsyncButton size="sm" variant={item.alarmaManual ? "outline-secondary" : "outline-danger"} className="mt-1 ms-1 py-0 px-2" style={{ fontSize: "0.7rem" }} onClick={() => cambiarAlarma(item)}>
                  {item.alarmaManual ? "Quitar alarma" : "Activar alarma"}
                </AsyncButton>
              )}
            </Card.Body>
          </Card>
        ))}
      </div>

      <div className="d-flex gap-2 mb-3">
        <div className="position-relative" style={{ width: 200 }}>
          <Form.Select size="sm" value={filtroTipo} onChange={(e) => setFiltroTipo(e.target.value)} style={filtroTipo ? { backgroundImage: "none" } : {}}>
            <option value="">Tipo de Aceite (todos)</option>
            {tiposUnicos.map((t) => <option key={t} value={t}>{t}</option>)}
          </Form.Select>
          {filtroTipo && <button type="button" className="btn btn-sm text-warning position-absolute top-50 translate-middle-y end-0 me-1 p-0 border-0 fw-bold" aria-label="Limpiar" onClick={() => setFiltroTipo("")}>✕</button>}
        </div>
        <div className="position-relative" style={{ width: 200 }}>
          <Form.Select size="sm" value={filtroMaquina} onChange={(e) => setFiltroMaquina(e.target.value)} style={filtroMaquina ? { backgroundImage: "none" } : {}}>
            <option value="">Máquina (todas)</option>
            {maquinasUnicas.map((m) => <option key={m} value={m}>{m}</option>)}
          </Form.Select>
          {filtroMaquina && <button type="button" className="btn btn-sm text-warning position-absolute top-50 translate-middle-y end-0 me-1 p-0 border-0 fw-bold" aria-label="Limpiar" onClick={() => setFiltroMaquina("")}>✕</button>}
        </div>
      </div>

      <div style={{ maxHeight: "60vh", overflowY: "auto" }}>
        <Table striped bordered hover className="text-center align-middle mb-0" size="sm">
          <thead className="table-dark" style={{ position: "sticky", top: 0, zIndex: 1 }}>
            <tr>
              <th>Fecha</th>
              <th>Tipo Aceite</th>
              <th>Litros</th>
              <th>Máquina</th>
              <th>Observaciones</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {movimientosFiltrados.length === 0 ? (
              <tr><td colSpan="6" className="py-3">No hay movimientos registrados</td></tr>
            ) : (
              movimientosFiltrados.map((c, i) => {
                const color = esCompra(c) ? "text-info" : esAjuste(c) ? "text-danger" : "";
                return (
                <tr key={c._id || i}>
                  <td className={color}>{mostrarFechaDMY(c.fecha)}</td>
                  <td className={color}>{c.tipoAceite}</td>
                  <td className={color}>{c.litros}</td>
                  <td className={color}>{textoMaquina(c)}</td>
                  <td className={color}>{c.observaciones || "-"}</td>
                  <td>
                    <div className="d-flex gap-1 justify-content-center">
                      <Button size="sm" variant="outline-warning" onClick={() => (esCompra(c) ? abrirEditarCompra(c) : abrirEditarConsumo(c))}>Editar</Button>
                      <Button size="sm" variant="outline-danger" onClick={() => handleBorrarMovimiento(c)}>Borrar</Button>
                    </div>
                  </td>
                </tr>
                );
              })
            )}
          </tbody>
        </Table>
      </div>
    </div>

      <Modal show={showResumen} onHide={() => setShowResumen(false)} centered size="lg">
        <Modal.Header closeButton>
          <Modal.Title className="w-100 text-center">Consumo de aceites por máquina</Modal.Title>
        </Modal.Header>
        <Modal.Body>
          <div className="d-flex flex-wrap gap-3 mb-3">
            <div className="d-flex align-items-center gap-2">
              <Form.Label htmlFor="resumenDesde" className="mb-0 small">Desde</Form.Label>
              <Form.Control id="resumenDesde" size="sm" type="date" style={{ width: 150 }} max={resumenHasta || undefined} value={resumenDesde} onChange={(e) => setResumenDesde(e.target.value)} />
              {resumenDesde && <button type="button" className="btn btn-sm text-warning p-0 border-0" aria-label="Limpiar" onClick={() => setResumenDesde("")}>✕</button>}
            </div>
            <div className="d-flex align-items-center gap-2">
              <Form.Label htmlFor="resumenHasta" className="mb-0 small">Hasta</Form.Label>
              <Form.Control id="resumenHasta" size="sm" type="date" style={{ width: 150 }} min={resumenDesde || undefined} value={resumenHasta} onChange={(e) => setResumenHasta(e.target.value)} />
              {resumenHasta && <button type="button" className="btn btn-sm text-warning p-0 border-0" aria-label="Limpiar" onClick={() => setResumenHasta("")}>✕</button>}
            </div>
          </div>
          <div style={{ maxHeight: "60vh", overflowY: "auto" }}>
            <Table striped bordered hover className="text-center align-middle mb-0" size="sm">
              <thead className="table-dark" style={{ position: "sticky", top: 0, zIndex: 1 }}>
                <tr>
                  <th>Máquina</th>
                  {tiposResumen.map((t) => <th key={t}>{t} (lts)</th>)}
                </tr>
              </thead>
              <tbody>
                {resumenMaquinas.length === 0 ? (
                  <tr><td colSpan={tiposResumen.length + 1} className="py-3">No hay consumos registrados</td></tr>
                ) : (
                  resumenMaquinas.map((r) => (
                    <tr key={r.maquina}>
                      <td className={esAjuste(r) ? "text-danger" : ""}>{r.maquina}</td>
                      {tiposResumen.map((t) => <td key={t} className={esAjuste(r) ? "text-danger" : ""}>{r.litros[t] ? r.litros[t].toLocaleString("es-AR") : "-"}</td>)}
                    </tr>
                  ))
                )}
              </tbody>
            </Table>
          </div>
        </Modal.Body>
        <Modal.Footer>
          <Button size="sm" variant="outline-success" onClick={() => setShowResumen(false)}>Cerrar</Button>
        </Modal.Footer>
      </Modal>

      <AceiteCompraModal
        show={showCompraModal}
        onHide={() => setShowCompraModal(false)}
        onSubmit={handleCompra}
      />

      <AceiteConsumoModal
        show={showConsumoModal}
        onHide={() => setShowConsumoModal(false)}
        onSubmit={handleConsumo}
      />

      <AceiteConsumoModal
        show={showEditConsumoModal}
        onHide={() => { setShowEditConsumoModal(false); setConsumoAEditar(null); }}
        onSubmit={handleEditarConsumo}
        editando={true}
        consumo={consumoAEditar}
      />

      <AceiteCompraModal
        show={showEditCompraModal}
        onHide={() => { setShowEditCompraModal(false); setCompraAEditar(null); }}
        onSubmit={handleEditarCompra}
        editando={true}
        compra={compraAEditar}
      />
    </>
  );
};

export default AceiteTabla;
