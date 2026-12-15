// Detalle de una factura de cliente (remitos, descuento, IVA, observaciones).
// Lo usan Facturación (botón Ver) y Cuenta Corriente (clic en el N° de factura).
import { Button, Table, Modal, Spinner } from "react-bootstrap";

const formatoMoneda = (valor) => {
  if (valor === undefined || valor === null) return "-";
  return Number(valor).toLocaleString("es-AR", { style: "currency", currency: "ARS" });
};

const formatearFecha = (fecha) => {
  if (!fecha) return "-";
  const p = fecha.split("-");
  return p.length === 3 ? `${p[2]}-${p[1]}-${p[0]}` : fecha;
};

const labelEstado = (e) => {
  if (e === "Pendiente") return "Impaga";
  if (e === "Anulada") return "Anulada";
  return e ?? "-";
};

const calcularTotalRemito = (items = []) =>
  items.reduce((sum, item) => sum + Number(item.cantidad) * Number(item.precioUnitario), 0);

const FacturaDetalleModal = ({ show, factura, cargando = false, onHide }) => {
  const subtotal = factura?.total ?? 0;
  const ivaRate = factura?.tipoFactura === "Factura X" ? 0 : 0.21;

  return (
    <Modal show={show} onHide={onHide} size="lg" centered>
      <Modal.Header closeButton>
        <Modal.Title>
          {factura ? `Factura ${factura.numeroFactura} — ${factura.cliente}` : "Factura"}
        </Modal.Title>
      </Modal.Header>
      <Modal.Body>
        {cargando ? (
          <div className="text-center py-4"><Spinner animation="border" /></div>
        ) : !factura ? (
          <div className="text-center text-muted py-4">No se encontró la factura.</div>
        ) : (
          <>
            <div className="d-flex gap-4 mb-3 text-muted small">
              <span><strong>Fecha:</strong> {formatearFecha(factura.fecha)}</span>
              <span><strong>Tipo:</strong> {factura.tipoFactura}</span>
              <span><strong>Estado:</strong> {labelEstado(factura.estadoPago)}</span>
              {factura.facturaAsociada && (
                <span><strong>Factura asociada:</strong> {factura.facturaAsociada}</span>
              )}
            </div>
            <Table striped bordered hover className="text-center align-middle">
              <thead className="table-dark">
                <tr>
                  <th>N° Remito</th>
                  <th>Fecha</th>
                  <th>Obra</th>
                  <th>Subtotal</th>
                </tr>
              </thead>
              <tbody>
                {(factura.remitos || []).map((r) => {
                  const entrada = (factura.montosPorRemito || []).find(
                    (m) => m.remitoId?.toString() === r._id?.toString()
                  );
                  const montoFila = entrada ? entrada.monto : calcularTotalRemito(r.items);
                  return (
                    <tr key={r._id}>
                      <td>{r.remito}</td>
                      <td>{formatearFecha(r.fecha)}</td>
                      <td className="text-muted" title={r.obra?.nombreobra}>{r.obra?.nombreobra}</td>
                      <td>{formatoMoneda(montoFila)}</td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot style={{ borderTop: "2px solid #ffc107" }}>
                {factura.descuento?.monto > 0 && (
                  <>
                    <tr>
                      <td colSpan={3} className="text-end">Subtotal remitos:</td>
                      <td>{formatoMoneda(subtotal + factura.descuento.monto)}</td>
                    </tr>
                    <tr>
                      <td colSpan={3} className="text-end">
                        Descuento / bonificación (sin IVA):
                        {factura.descuento.observacion && (
                          <span className="ms-2 text-muted" style={{ fontSize: "0.8rem" }}>{factura.descuento.observacion}</span>
                        )}
                      </td>
                      <td className="text-warning">− {formatoMoneda(factura.descuento.monto)}</td>
                    </tr>
                  </>
                )}
                <tr>
                  <td colSpan={3} className="text-end">Subtotal factura:</td>
                  <td>{formatoMoneda(subtotal)}</td>
                </tr>
                <tr>
                  <td colSpan={3} className="text-end">IVA {ivaRate === 0 ? "0%" : "21%"}:</td>
                  <td>{formatoMoneda(subtotal * ivaRate)}</td>
                </tr>
                <tr>
                  <td colSpan={3} className="text-end fw-bold">Total factura:</td>
                  <td className="fw-bold">{formatoMoneda(subtotal * (1 + ivaRate))}</td>
                </tr>
              </tfoot>
            </Table>
            {factura.observaciones?.trim() && (
              <div className="mt-3">
                <div className="text-muted small mb-1">Observaciones</div>
                <div style={{ whiteSpace: "pre-wrap", color: "#adb5bd" }}>{factura.observaciones}</div>
              </div>
            )}
          </>
        )}
      </Modal.Body>
      <Modal.Footer>
        <Button variant="outline-secondary" onClick={onHide}>Cerrar</Button>
      </Modal.Footer>
    </Modal>
  );
};

export default FacturaDetalleModal;
