import React from "react";
import { Modal, Button, Table } from "react-bootstrap";

const formatNum = (n) =>
  Number(n).toLocaleString("es-AR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

const formatARS = (n) =>
  Number(n).toLocaleString("es-AR", { style: "currency", currency: "ARS" });

const DetallePrecioModal = ({ show, onHide, detalle }) => {
  if (!detalle) return null;

  const sinGasoil = detalle.columna === "sinGasoil";
  const labelTotal = sinGasoil ? "PRECIO SIN GASOIL" : "PRECIO COMPLETO";

  return (
    <Modal show={show} onHide={onHide} centered>
      <Modal.Header closeButton className="justify-content-center">
        <Modal.Title className="w-100 text-center">Detalle cálculo precio - {detalle.maquina}</Modal.Title>
      </Modal.Header>

      <Modal.Body>
        {detalle.tipo === "sullair" && (
          <>
            <Table bordered size="sm" className="text-start align-middle mb-2">
              <thead className="table-dark">
                <tr>
                  <th colSpan="2" className="fw-normal">Componente 1 - Repuestos (Sullair)</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>Valor Sullair (USD)</td>
                  <td className="text-end">USD {formatNum(detalle.sullair)}</td>
                </tr>
                <tr>
                  <td>Dólar oficial venta</td>
                  <td className="text-end">$ {formatNum(detalle.dolar)}</td>
                </tr>
                <tr>
                  <td>
                    Subtotal{" "}
                    <small className="text-muted">
                      ({formatNum(detalle.sullair)} x {formatNum(detalle.dolar)} / 200)
                    </small>
                  </td>
                  <td className="text-end">{formatARS(detalle.comp1)}</td>
                </tr>
              </tbody>
            </Table>

            {!sinGasoil && (
              <Table bordered size="sm" className="text-start align-middle mb-2">
                <thead className="table-dark">
                  <tr>
                    <th colSpan="2" className="fw-normal">Componente 2 - Gasoil</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td>Consumo (lts/hora)</td>
                    <td className="text-end">{formatNum(detalle.consumo)}</td>
                  </tr>
                  <tr>
                    <td>Precio gasoil</td>
                    <td className="text-end">$ {formatNum(detalle.precioGasoil)}</td>
                  </tr>
                  <tr>
                    <td>
                      Subtotal{" "}
                      <small className="text-muted">
                        ({formatNum(detalle.consumo)} x {formatNum(detalle.precioGasoil)} / 8)
                      </small>
                    </td>
                    <td className="text-end">{formatARS(detalle.comp2)}</td>
                  </tr>
                </tbody>
              </Table>
            )}

            <Table bordered size="sm" className="text-start align-middle mb-2">
              <thead className="table-dark">
                <tr>
                  <th colSpan="2" className="fw-normal">Componente 3 - Mano de obra</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>Promedio salarial/hora</td>
                  <td className="text-end">$ {formatNum(detalle.promedioHora)}</td>
                </tr>
                <tr>
                  <td>% Costos indirectos</td>
                  <td className="text-end">{detalle.porcIndirectos}%</td>
                </tr>
                <tr>
                  <td>Subtotal</td>
                  <td className="text-end">{formatARS(detalle.comp3)}</td>
                </tr>
              </tbody>
            </Table>

            <div className="d-flex justify-content-between align-items-center bg-success bg-opacity-25 rounded p-2 mt-3">
              <span className="fs-6">{labelTotal}</span>
              <span className="fs-5">
                {formatARS(sinGasoil ? detalle.comp1 + detalle.comp3 : detalle.total)}
              </span>
            </div>
          </>
        )}

        {detalle.tipo === "porcentaje" && (
          <>
            <Table bordered size="sm" className="text-start align-middle mb-2">
              <thead className="table-dark">
                <tr>
                  <th colSpan="2" className="fw-normal">Cálculo por porcentaje sobre PC200</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>Precio completo PC200</td>
                  <td className="text-end">{formatARS(detalle.precioPC200)}</td>
                </tr>
                <tr>
                  <td>Porcentaje aplicado</td>
                  <td className="text-end">{detalle.porcentaje}%</td>
                </tr>
              </tbody>
            </Table>

            {sinGasoil && (
              <Table bordered size="sm" className="text-start align-middle mb-2">
                <thead className="table-dark">
                  <tr>
                    <th colSpan="2" className="fw-normal">Menos gasoil</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td>Consumo (lts/hora)</td>
                    <td className="text-end">{formatNum(detalle.consumo)}</td>
                  </tr>
                  <tr>
                    <td>Precio gasoil</td>
                    <td className="text-end">$ {formatNum(detalle.precioGasoil)}</td>
                  </tr>
                  <tr>
                    <td>
                      Subtotal{" "}
                      <small className="text-muted">
                        ({formatNum(detalle.consumo)} x {formatNum(detalle.precioGasoil)} / 8)
                      </small>
                    </td>
                    <td className="text-end">{formatARS(detalle.gasoilHora)}</td>
                  </tr>
                </tbody>
              </Table>
            )}

            <div className="d-flex justify-content-between align-items-center bg-success bg-opacity-25 rounded p-2 mt-3">
              <span className="fs-6">{labelTotal}</span>
              <span className="fs-5">{formatARS(detalle.total)}</span>
            </div>

            {detalle.maquina === "Carretón grande" && (
              <p className="text-muted mt-3 mb-0" style={{ fontSize: "0.72rem" }}>
                El precio cubre hasta {detalle.kmBase || 50} km contando solo los km de ida (no ida + vuelta).
              </p>
            )}
          </>
        )}

        {detalle.tipo === "km" && (
          <>
            <Table bordered size="sm" className="text-start align-middle mb-2">
              <thead className="table-dark">
                <tr>
                  <th colSpan="2" className="fw-normal">Cálculo por kilómetro</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>Consumo gasoil/km (lts)</td>
                  <td className="text-end">{formatNum(detalle.consumoKm)}</td>
                </tr>
                <tr>
                  <td>Precio gasoil</td>
                  <td className="text-end">$ {formatNum(detalle.precioGasoil)}</td>
                </tr>
                <tr>
                  <td>Distancia base</td>
                  <td className="text-end">{detalle.kmBase} km</td>
                </tr>
              </tbody>
            </Table>

            <div className="d-flex justify-content-between align-items-center bg-success bg-opacity-25 rounded p-2 mt-3">
              <span className="fs-6">{labelTotal}</span>
              <span className="fs-5">{formatARS(detalle.total)}</span>
            </div>

            <p className="text-muted mt-3 mb-0" style={{ fontSize: "0.72rem" }}>
              Se cobran {formatNum(detalle.consumoKm)} lts de gasoil por km, contando solo los km de ida (no ida + vuelta).
            </p>
          </>
        )}
      </Modal.Body>

      <Modal.Footer className="justify-content-center">
        <Button variant="outline-secondary" onClick={onHide}>
          Cerrar
        </Button>
      </Modal.Footer>
    </Modal>
  );
};

export default DetallePrecioModal;
