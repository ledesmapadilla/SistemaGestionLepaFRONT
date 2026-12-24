import { useState, useEffect } from "react";
import { Modal, Form, Button, Spinner } from "react-bootstrap";
import Swal from "sweetalert2";
import AsyncButton from "../../../../shared/AsyncButton";
import { imputarPagoProveedor, listarPagosProveedores } from "../../../../../helpers/queriesPagosProveedores";
import { listarFacturasProveedores } from "../../../../../helpers/queriesFacturasProveedores";
import { mismoTexto } from "../../../../../helpers/normTexto.js";

// Usa la plata de un pago que quedó a cuenta corriente para pagar una factura
// pendiente del proveedor. A diferencia de "Asignar saldo a factura", esto sí
// paga la factura.

const formatoMoneda = (valor) =>
  Number(valor).toLocaleString("es-AR", { style: "currency", currency: "ARS" });

const formatearFecha = (fecha) => (fecha ? fecha.substring(0, 10).split("-").reverse().join("-") : "-");

const parseMonto = (val) => parseFloat(String(val ?? "").replace(",", ".").trim()) || 0;

const totalFactura = (f) =>
  f.tipoFactura === "Factura X" || f.tipoFactura === "Factura B" ? f.total : f.total * 1.21;

const ImputarPagoModal = ({ onHide, pagoId, proveedor, fecha, disponible, onImputado }) => {
  const [facturas, setFacturas] = useState(null); // null = cargando
  const [facturaId, setFacturaId] = useState("");
  const [monto, setMonto] = useState("");

  useEffect(() => {
    const cargar = async () => {
      try {
        const [pendientes, pagos] = await Promise.all([
          listarFacturasProveedores("Pendiente"),
          listarPagosProveedores(proveedor),
        ]);
        const pagado = {};
        pagos.forEach((p) => (p.pagos || []).forEach((i) => {
          const id = i.factura?._id;
          if (id) pagado[id] = (pagado[id] || 0) + (i.montoPagado || 0);
        }));
        setFacturas(
          pendientes
            .filter((f) => f.tipoFactura !== "Nota de Crédito" && mismoTexto(f.proveedor, proveedor))
            .map((f) => ({ ...f, saldo: totalFactura(f) - (pagado[f._id] || 0) }))
            .filter((f) => f.saldo > 0.01)
            .sort((a, b) => a.fecha.localeCompare(b.fecha))
        );
      } catch (error) {
        console.error(error);
        setFacturas([]);
        Swal.fire("Error", "No se pudieron cargar las facturas del proveedor.", "error");
      }
    };
    cargar();
  }, [proveedor]);

  const elegida = facturas?.find((f) => f._id === facturaId);

  const elegir = (id) => {
    setFacturaId(id);
    const f = facturas.find((x) => x._id === id);
    setMonto(f ? Math.min(f.saldo, disponible).toFixed(2) : "");
  };

  const guardar = async () => {
    const valor = parseMonto(monto);
    if (!elegida) return Swal.fire("Atención", "Elegí una factura.", "warning");
    if (!(valor > 0)) return Swal.fire("Atención", "Ingresá un monto mayor a 0.", "warning");
    if (valor > disponible + 0.01)
      return Swal.fire("Atención", `El monto supera lo que quedó a cuenta corriente (${formatoMoneda(disponible)}).`, "warning");
    if (valor > elegida.saldo + 0.01)
      return Swal.fire("Atención", `El monto supera el saldo de la factura (${formatoMoneda(elegida.saldo)}).`, "warning");

    const res = await imputarPagoProveedor(pagoId, { factura: facturaId, monto: valor });
    if (!res?.ok) {
      const err = await res?.json().catch(() => ({}));
      return Swal.fire("Error", err?.msg || "No se pudo asignar la factura.", "error");
    }
    await onImputado();
    Swal.fire({ icon: "success", title: "Factura asignada", timer: 1500, showConfirmButton: false });
  };

  return (
    <Modal show onHide={onHide} size="lg" centered>
      <Modal.Header closeButton>
        <Modal.Title>Asignar factura — {proveedor}</Modal.Title>
      </Modal.Header>
      <Modal.Body>
        <p>
          Pago del {formatearFecha(fecha)}: quedan {formatoMoneda(disponible)} a cuenta corriente.
        </p>
        {facturas === null ? (
          <Spinner animation="border" className="d-block mx-auto my-3" />
        ) : facturas.length === 0 ? (
          <p className="text-muted mb-0">Este proveedor no tiene facturas pendientes.</p>
        ) : (
          <div className="d-flex gap-2 align-items-center">
            <Form.Select size="sm" value={facturaId} onChange={(e) => elegir(e.target.value)}>
              <option value="">Seleccionar factura...</option>
              {facturas.map((f) => (
                <option key={f._id} value={f._id}>
                  {f.tipoFactura} N° {f.numeroFactura} — {formatearFecha(f.fecha)} — Saldo: {formatoMoneda(f.saldo)}
                </option>
              ))}
            </Form.Select>
            <Form.Control
              size="sm"
              type="text"
              placeholder="Monto"
              style={{ width: "150px", flexShrink: 0 }}
              value={monto}
              onFocus={(e) => e.target.select()}
              onChange={(e) => setMonto(e.target.value)}
            />
            <AsyncButton size="sm" variant="outline-success" onClick={guardar}>Asignar</AsyncButton>
          </div>
        )}
      </Modal.Body>
      <Modal.Footer>
        <Button variant="outline-secondary" onClick={onHide}>Cerrar</Button>
      </Modal.Footer>
    </Modal>
  );
};

export default ImputarPagoModal;
