import React, { useEffect, useState } from "react";
import { Modal, Button, Table, Spinner } from "react-bootstrap";
import { obtenerHistorialGasoil } from "../../../../../helpers/precioGasoil.js";

const formatoMoneda = (valor) => {
  if (valor === "" || valor === null || valor === undefined) return "";
  return new Intl.NumberFormat("es-AR", {
    style: "currency",
    currency: "ARS",
    minimumFractionDigits: 0,
  }).format(Number(valor));
};

// Precio del gasoil vigente hoy: el de fecha más reciente que no sea futura.
// Sale de la página Gasoil (variable "Gasoil"); la obra ya no lo guarda.
const gasoilVigenteHoy = (historial) => {
  const hoy = new Date().toLocaleDateString("en-CA");
  const ordenado = (historial || [])
    .filter((h) => h?.fecha)
    .sort((a, b) => a.fecha.localeCompare(b.fecha));
  return [...ordenado].reverse().find((h) => h.fecha.slice(0, 10) <= hoy) || ordenado.at(-1) || null;
};

const fechaDMY = (f) => {
  const [y, m, d] = (f || "").slice(0, 10).split("-");
  return d ? `${d}/${m}/${y}` : f;
};

const ListaPreciosModal = ({ show, onClose, precios, nombreObra }) => {
  const [gasoil, setGasoil] = useState(null);
  const [cargandoGasoil, setCargandoGasoil] = useState(true);

  useEffect(() => {
    let vivo = true;
    obtenerHistorialGasoil().then((historial) => {
      if (!vivo) return;
      setGasoil(gasoilVigenteHoy(historial));
      setCargandoGasoil(false);
    });
    return () => { vivo = false; };
  }, []);

  return (
    <Modal show={show} onHide={onClose} size="xl" centered>
      <Modal.Header closeButton>
        <Modal.Title>
          Lista de precios:
          {nombreObra && (
            <span className=" text-warning"> {nombreObra}</span>
          )}
        </Modal.Title>
      </Modal.Header>

      <Modal.Body>
        <div className="table-responsive">
          <Table striped bordered hover className="align-middle text-center">
            <thead className="table-dark">
              <tr>
                <th>Clasificación</th>
                <th>Trabajo o máquina</th>
                <th>Precio (sin IVA)</th>
                <th>Unidad</th>
                <th>Observaciones</th>
                <th>Fecha</th>
              </tr>
            </thead>

            <tbody>
              {precios?.length === 0 ? (
                <tr>
                  <td colSpan="6">No hay precios cargados</td>
                </tr>
              ) : (
                precios.map((item, index) => (
                  <tr key={index}>
                    <td>{item.clasificacion}</td>
                    <td>{item.trabajo}</td>
                    <td>{formatoMoneda(item.precio)}</td>
                    <td>{item.unidad}</td>
                    <td>{(item.observaciones === "No definido por el momento" || item.observaciones === "-") ? "" : item.observaciones}</td>
                    <td>{item.fecha ? new Date(item.fecha).toLocaleDateString("es-AR") : "-"}</td>
                  </tr>
                ))
              )}
            </tbody>
          </Table>
        </div>

        <div className="d-flex justify-content-center align-items-center gap-2 mt-2">
          <span className="text-muted">Precio gasoil</span>
          <span className="px-3 py-1 border rounded bg-body-tertiary text-nowrap">
            {cargandoGasoil ? (
              <Spinner animation="border" size="sm" />
            ) : gasoil ? (
              formatoMoneda(gasoil.valor)
            ) : (
              "Sin cargar"
            )}
          </span>
          {gasoil && (
            <span className="text-muted" style={{ fontSize: "0.85rem" }}>
              vigente desde el {fechaDMY(gasoil.fecha)}
            </span>
          )}
        </div>
      </Modal.Body>

      <Modal.Footer className="justify-content-center">
        <Button variant="outline-secondary" onClick={onClose}>
          Cerrar
        </Button>
      </Modal.Footer>
    </Modal>
  );
};

export default ListaPreciosModal;
