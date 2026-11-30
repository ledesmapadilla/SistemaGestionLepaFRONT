import React from "react";
import { Modal, Button, Table } from "react-bootstrap";

const formatNum = (n) =>
  Number(n).toLocaleString("es-AR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

const formatARS = (n) =>
  Number(n || 0).toLocaleString("es-AR", { style: "currency", currency: "ARS" });

// Bloque de un componente del precio: filas de datos + subtotal con la cuenta
const Bloque = ({ titulo, filas, cuenta, subtotal }) => (
  <Table bordered size="sm" className="text-start align-middle mb-2">
    <thead className="table-dark">
      <tr>
        <th colSpan="2">{titulo}</th>
      </tr>
    </thead>
    <tbody>
      {filas.map(([label, valor]) => (
        <tr key={label}>
          <td>{label}</td>
          <td className="text-end">{valor}</td>
        </tr>
      ))}
      <tr>
        <td>
          <strong>Subtotal</strong>{" "}
          {cuenta && <small className="text-muted">({cuenta})</small>}
        </td>
        <td className="text-end">
          <strong>{formatARS(subtotal)}</strong>
        </td>
      </tr>
    </tbody>
  </Table>
);

const Total = ({ label, cuenta, total }) => (
  <div className="bg-success bg-opacity-25 rounded p-2 mt-3">
    <div className="d-flex justify-content-between align-items-center">
      <span className="fw-bold fs-6">{label}</span>
      <span className="fw-bold fs-5">{formatARS(total)}</span>
    </div>
    {cuenta && <div className="small text-muted text-end">{cuenta}</div>}
  </div>
);

const DetallePrecioModal = ({ show, onHide, detalle }) => {
  if (!detalle) return null;

  const sinGasoil = detalle.columna === "sinGasoil";
  const labelTotal = sinGasoil ? "PRECIO SIN GASOIL (por hora)" : "PRECIO COMPLETO";

  return (
    <Modal show={show} onHide={onHide} centered>
      <Modal.Header closeButton className="justify-content-center">
        <Modal.Title className="w-100 text-center">
          {sinGasoil ? "Cálculo sin gasoil" : "Cálculo precio"} - {detalle.maquina}
        </Modal.Title>
      </Modal.Header>

      <Modal.Body>
        {detalle.tipo === "sullair" && (
          <>
            <Bloque
              titulo="Componente 1 - Repuestos (Sullair)"
              filas={[
                [`Valor ${detalle.sullairVar || "Sullair"} (USD)`, `USD ${formatNum(detalle.sullair)}`],
                ["Dólar oficial venta", `$ ${formatNum(detalle.dolar)}`],
              ]}
              cuenta={`${formatNum(detalle.sullair)} × ${formatNum(detalle.dolar)} / 200`}
              subtotal={detalle.comp1}
            />

            {!sinGasoil && (
              <Bloque
                titulo="Componente 2 - Gasoil"
                filas={[
                  ["Consumo (lts/día)", formatNum(detalle.consumo)],
                  ["Precio gasoil", `$ ${formatNum(detalle.precioGasoil)}`],
                ]}
                cuenta={`${formatNum(detalle.consumo)} × ${formatNum(detalle.precioGasoil)} / 8 hs`}
                subtotal={detalle.comp2}
              />
            )}

            <Bloque
              titulo="Componente 3 - Mano de obra"
              filas={[
                ["Promedio valor hora del personal", `$ ${formatNum(detalle.promedioHora)}`],
                ["% Costos indirectos", `${detalle.porcIndirectos}%`],
              ]}
              cuenta={`${formatNum(detalle.promedioHora)} + ${detalle.porcIndirectos}%`}
              subtotal={detalle.comp3}
            />

            <Total
              label={labelTotal}
              cuenta={
                sinGasoil
                  ? `${formatARS(detalle.comp1)} + ${formatARS(detalle.comp3)}`
                  : `${formatARS(detalle.comp1)} + ${formatARS(detalle.comp2)} + ${formatARS(detalle.comp3)}`
              }
              total={sinGasoil ? detalle.comp1 + detalle.comp3 : detalle.total}
            />
          </>
        )}

        {detalle.tipo === "porcentaje" && (
          <>
            <Bloque
              titulo="Porcentaje sobre el precio de la PC200"
              filas={[
                ["Precio completo PC200", formatARS(detalle.precioPC200)],
                ["Porcentaje aplicado", `${detalle.porcentaje}%`],
              ]}
              cuenta={`${formatARS(detalle.precioPC200)} × ${detalle.porcentaje}%`}
              subtotal={detalle.completo ?? detalle.total}
            />

            {sinGasoil && (
              <Bloque
                titulo="Menos gasoil por hora"
                filas={[
                  ["Consumo (lts/día)", formatNum(detalle.consumo)],
                  ["Precio gasoil", `$ ${formatNum(detalle.precioGasoil)}`],
                ]}
                cuenta={`${formatNum(detalle.consumo)} × ${formatNum(detalle.precioGasoil)} / 8 hs`}
                subtotal={detalle.gasoilHora}
              />
            )}

            <Total
              label={labelTotal}
              cuenta={
                sinGasoil
                  ? `${formatARS(detalle.completo)} − ${formatARS(detalle.gasoilHora)}`
                  : null
              }
              total={detalle.total}
            />
          </>
        )}

        {detalle.tipo === "km" && (
          <>
            <Bloque
              titulo="Gasoil por kilómetro"
              filas={[
                ["Consumo gasoil por km (lts)", formatNum(detalle.consumoKm)],
                ["Precio gasoil", `$ ${formatNum(detalle.precioGasoil)}`],
              ]}
              cuenta={`${formatNum(detalle.consumoKm)} × ${formatNum(detalle.precioGasoil)}`}
              subtotal={detalle.consumoKm * detalle.precioGasoil}
            />
            <Total
              label={`${labelTotal} (mínimo ${detalle.kmBase} km)`}
              cuenta={`${formatARS(detalle.consumoKm * detalle.precioGasoil)} por km × ${detalle.kmBase} km`}
              total={detalle.total}
            />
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
