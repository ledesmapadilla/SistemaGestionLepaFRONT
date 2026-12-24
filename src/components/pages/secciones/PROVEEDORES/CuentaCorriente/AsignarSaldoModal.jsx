import { useState } from "react";
import { Modal, Table, Form, Button } from "react-bootstrap";
import Swal from "sweetalert2";
import AsyncButton from "../../../../shared/AsyncButton";
import { crearAsignacionSaldo, borrarAsignacionSaldo } from "../../../../../helpers/queriesPagosProveedores";

// Anota contra qué factura ya pagada fue la plata que le pagamos de más a un
// proveedor. Es informativo: el saldo de la cuenta corriente no cambia.

const formatoMoneda = (valor) =>
  Number(valor).toLocaleString("es-AR", { style: "currency", currency: "ARS" });

const formatearFecha = (fecha) => (fecha ? fecha.substring(0, 10).split("-").reverse().join("-") : "-");

const parseMonto = (val) => parseFloat(String(val ?? "").replace(",", ".").trim()) || 0;

const AsignarSaldoModal = ({ onHide, proveedor, saldoAFavor, facturas, onCambio }) => {
  const asignaciones = facturas.flatMap((f) => (f.asignaciones || []).map((a) => ({ ...a, factura: f })));
  const asignado = asignaciones.reduce((s, a) => s + a.monto, 0);
  const disponible = Math.round((saldoAFavor - asignado) * 100) / 100;
  // De más nueva a más vieja, solo las ya pagadas.
  const pagadas = facturas.filter((f) => f.estadoPago === "Pagada").reverse();

  const [facturaId, setFacturaId] = useState("");
  // null = todavía no lo tocó: se propone todo lo que queda sin asignar.
  const [monto, setMonto] = useState(null);
  const [observaciones, setObservaciones] = useState("");
  const montoTexto = monto ?? (disponible > 0 ? disponible.toFixed(2) : "");

  const guardar = async () => {
    const valor = parseMonto(montoTexto);
    if (!facturaId) return Swal.fire("Atención", "Elegí una factura.", "warning");
    if (!(valor > 0)) return Swal.fire("Atención", "Ingresá un monto mayor a 0.", "warning");
    if (valor > disponible + 0.01)
      return Swal.fire("Atención", `El monto supera lo que queda sin asignar (${formatoMoneda(disponible)}).`, "warning");

    const res = await crearAsignacionSaldo({
      proveedor,
      factura: facturaId,
      monto: valor,
      observaciones: observaciones.trim(),
    });
    if (!res?.ok) {
      const err = await res?.json().catch(() => ({}));
      return Swal.fire("Error", err?.msg || "No se pudo asignar el saldo.", "error");
    }
    setFacturaId("");
    setMonto(null);
    setObservaciones("");
    await onCambio();
  };

  const borrar = async (id) => {
    const { isConfirmed } = await Swal.fire({
      title: "¿Borrar asignación?",
      text: "La plata vuelve a quedar sin asignar",
      icon: "warning",
      showCancelButton: true,
      customClass: { confirmButton: "swal-btn-danger" },
      confirmButtonText: "Sí, borrar",
      cancelButtonText: "Cancelar",
    });
    if (!isConfirmed) return;
    const res = await borrarAsignacionSaldo(id);
    if (!res?.ok) return Swal.fire("Error", "No se pudo borrar la asignación.", "error");
    await onCambio();
  };

  return (
    <Modal show onHide={onHide} size="lg" centered>
      <Modal.Header closeButton>
        <Modal.Title>Asignar saldo de {proveedor}</Modal.Title>
      </Modal.Header>
      <Modal.Body>
        <div className="d-flex gap-4 mb-3">
          <span>Nos debe: {formatoMoneda(saldoAFavor)}</span>
          <span>Asignado: {formatoMoneda(asignado)}</span>
          <span>Sin asignar: {formatoMoneda(Math.max(0, disponible))}</span>
        </div>
        <p className="small text-muted">
          Deja anotado contra qué factura fue el pago de más. El saldo de la cuenta corriente no cambia.
        </p>
        {disponible < -0.01 && (
          <p className="small text-warning">
            Hay más asignado que lo que nos debe hoy. Borrá las asignaciones que ya no correspondan.
          </p>
        )}

        {disponible > 0.01 && (
          <div className="d-flex gap-2 mb-3 align-items-center">
            <Form.Select size="sm" value={facturaId} onChange={(e) => setFacturaId(e.target.value)}>
              <option value="">{pagadas.length ? "Seleccionar factura pagada..." : "Sin facturas pagadas"}</option>
              {pagadas.map((f) => (
                <option key={f._id} value={f._id}>
                  {f.numeroFactura} — {formatearFecha(f.fecha)} — {formatoMoneda(f.debito)}{f.obra ? ` — ${f.obra}` : ""}
                </option>
              ))}
            </Form.Select>
            <Form.Control
              size="sm"
              type="text"
              placeholder="Monto"
              style={{ width: "140px", flexShrink: 0 }}
              value={montoTexto}
              onFocus={(e) => e.target.select()}
              onChange={(e) => setMonto(e.target.value)}
            />
            <Form.Control
              size="sm"
              type="text"
              placeholder="Observaciones (opcional)"
              value={observaciones}
              onChange={(e) => setObservaciones(e.target.value)}
            />
            <AsyncButton size="sm" variant="outline-success" onClick={guardar}>Asignar</AsyncButton>
          </div>
        )}

        {asignaciones.length > 0 && (
          <Table striped bordered hover size="sm" className="text-center align-middle mb-0">
            <thead className="table-dark">
              <tr>
                <th>Asignado el</th>
                <th>Factura</th>
                <th>Obra</th>
                <th>Monto</th>
                <th>Observaciones</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {asignaciones.map((a) => (
                <tr key={a._id}>
                  <td>{formatearFecha(a.fecha)}</td>
                  <td>{a.factura.numeroFactura}</td>
                  <td>{a.factura.obra || "-"}</td>
                  <td>{formatoMoneda(a.monto)}</td>
                  <td>{a.observaciones || "-"}</td>
                  <td>
                    <AsyncButton size="sm" variant="outline-danger" onClick={() => borrar(a._id)}>Borrar</AsyncButton>
                  </td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Modal.Body>
      <Modal.Footer>
        <Button variant="outline-secondary" onClick={onHide}>Cerrar</Button>
      </Modal.Footer>
    </Modal>
  );
};

export default AsignarSaldoModal;
