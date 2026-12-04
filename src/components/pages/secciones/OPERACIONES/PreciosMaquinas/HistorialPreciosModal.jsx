import React, { useMemo, useState } from "react";
import { Modal, Button, Table, Form } from "react-bootstrap";
import { fechaHoraLista } from "./fechaLista.js";

const formatARS = (n) =>
  Number(n).toLocaleString("es-AR", { style: "currency", currency: "ARS" });

const fechaDMY = (yyyyMmDd) => {
  const [y, m, d] = (yyyyMmDd || "").split("-");
  return d ? `${d}/${m}/${y}` : yyyyMmDd;
};

// `listas` viene ordenado de la más reciente a la más vieja; la primera es la vigente.
const HistorialPreciosModal = ({ show, onHide, listas, onBorrarLista }) => {
  const [listaSeleccionada, setListaSeleccionada] = useState(null);
  const [fechaBuscada, setFechaBuscada] = useState("");
  const [desdeBusqueda, setDesdeBusqueda] = useState("");

  const handleClose = () => {
    setListaSeleccionada(null);
    setDesdeBusqueda("");
    onHide();
  };

  // Lista vigente en una fecha: la última guardada hasta el final de ese día
  // (hora local). Si la fecha es anterior a todas, no hay lista.
  const vigenteEn = (yyyyMmDd) => {
    const [y, m, d] = yyyyMmDd.split("-").map(Number);
    const finDelDia = new Date(y, m - 1, d, 23, 59, 59, 999);
    return listas.find((l) => new Date(l.fecha) <= finDelDia) || null;
  };

  const resultadoBusqueda = useMemo(
    () => (fechaBuscada ? vigenteEn(fechaBuscada) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [fechaBuscada, listas]
  );

  if (listaSeleccionada) {
    const pc200 = listaSeleccionada.items.find((i) => i.maquina === "PC200");
    const baseCompleto = pc200?.completo || 0;
    const esVigente = listas[0] && listas[0].nombre === listaSeleccionada.nombre;

    return (
      <Modal show={show} onHide={handleClose} centered size="lg">
        <Modal.Header closeButton className="justify-content-center">
          <Modal.Title className="w-100 text-center">
            Precios del {fechaHoraLista(listaSeleccionada.fecha)}
            {esVigente && <span className="text-success" style={{ fontSize: "0.8em" }}> (vigente)</span>}
          </Modal.Title>
        </Modal.Header>
        <Modal.Body>
          {desdeBusqueda && (
            <p className="text-center text-muted mb-2">
              Lista vigente el {fechaDMY(desdeBusqueda)}
            </p>
          )}
          <Table striped bordered hover className="text-center align-middle">
            <thead className="table-dark">
              <tr>
                <th>% Teórico</th>
                <th>Máquina</th>
                <th>Completo</th>
                <th>Sin Gasoil</th>
                <th>% Real</th>
              </tr>
            </thead>
            <tbody>
              {listaSeleccionada.items.map((item) => (
                <tr key={item._id}>
                  <td>{item.porcentajeTeorico}%</td>
                  <td>{item.maquina}</td>
                  <td>{item.completo ? formatARS(item.completo) : "-"}</td>
                  <td>{item.sinGasoil ? formatARS(item.sinGasoil) : "-"}</td>
                  <td>
                    {baseCompleto && item.completo
                      ? `${((item.completo / baseCompleto) * 100).toFixed(0)}%`
                      : "-"}
                  </td>
                </tr>
              ))}
            </tbody>
          </Table>
        </Modal.Body>
        <Modal.Footer className="justify-content-center">
          <Button
            variant="outline-primary"
            onClick={() => {
              setListaSeleccionada(null);
              setDesdeBusqueda("");
            }}
          >
            Volver
          </Button>
          <Button variant="outline-secondary" onClick={handleClose}>
            Cerrar
          </Button>
        </Modal.Footer>
      </Modal>
    );
  }

  return (
    <Modal show={show} onHide={handleClose} centered>
      <Modal.Header closeButton className="justify-content-center">
        <Modal.Title className="w-100 text-center">Historial de precios</Modal.Title>
      </Modal.Header>
      <Modal.Body>
        {/* Buscar la lista que regía en una fecha */}
        <div className="d-flex justify-content-center align-items-center gap-2 mb-3">
          <span className="text-muted text-nowrap">Lista vigente el</span>
          <Form.Control
            type="date"
            size="sm"
            style={{ width: "170px" }}
            value={fechaBuscada}
            onChange={(e) => setFechaBuscada(e.target.value)}
          />
          <Button
            size="sm"
            variant="outline-success"
            disabled={!resultadoBusqueda}
            onClick={() => {
              setDesdeBusqueda(fechaBuscada);
              setListaSeleccionada(resultadoBusqueda);
            }}
          >
            Ver
          </Button>
        </div>
        {fechaBuscada && !resultadoBusqueda && (
          <p className="text-center text-muted">No hay listas guardadas hasta esa fecha.</p>
        )}

        {listas.length === 0 ? (
          <p className="text-center text-muted">No hay listas guardadas</p>
        ) : (
          <div style={{ maxHeight: "55vh", overflowY: "auto" }}>
            <Table bordered hover className="text-center align-middle mb-0">
              <thead className="table-dark" style={{ position: "sticky", top: 0, zIndex: 1 }}>
                <tr>
                  <th>Desde</th>
                  <th>Hasta</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {listas.map((lista, i) => {
                  // Cada lista rige desde que se guardó hasta que se guardó la siguiente.
                  const siguiente = i > 0 ? listas[i - 1] : null;
                  const resaltada = resultadoBusqueda && resultadoBusqueda.nombre === lista.nombre;
                  return (
                    <tr key={lista.nombre} className={resaltada ? "table-success" : ""}>
                      <td>{fechaHoraLista(lista.fecha)}</td>
                      <td>
                        {siguiente ? (
                          fechaHoraLista(siguiente.fecha)
                        ) : (
                          <span className="text-success">Vigente</span>
                        )}
                      </td>
                      <td className="d-flex gap-1 justify-content-center">
                        <Button
                          size="sm"
                          variant="outline-success"
                          onClick={() => setListaSeleccionada(lista)}
                        >
                          Ver
                        </Button>
                        {siguiente && (
                          <Button
                            size="sm"
                            variant="outline-danger"
                            onClick={() => onBorrarLista(fechaHoraLista(lista.fecha), lista.items.map((it) => it._id))}
                          >
                            Borrar
                          </Button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </Table>
          </div>
        )}
      </Modal.Body>
      <Modal.Footer className="justify-content-center">
        <Button variant="outline-secondary" onClick={handleClose}>
          Cerrar
        </Button>
      </Modal.Footer>
    </Modal>
  );
};

export default HistorialPreciosModal;
