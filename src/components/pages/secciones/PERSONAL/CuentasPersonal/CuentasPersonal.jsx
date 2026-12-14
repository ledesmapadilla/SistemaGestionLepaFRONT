import { useState, useEffect, useMemo, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { Button, Modal, Form, Table, Spinner } from "react-bootstrap";
import Swal from "sweetalert2";
import { listarPersonal, editarPersonal } from "../../../../../helpers/queriesPersonal.js";
import { ordenarPersonal } from "../../../../../helpers/ordenPersonal.js";
import AsyncButton from "../../../../shared/AsyncButton.jsx";

// Montos en pesos; sin dato se muestra "-".
const fmtMonto = (n) =>
  n === null || n === undefined
    ? "-"
    : Number(n).toLocaleString("es-AR", { style: "currency", currency: "ARS", minimumFractionDigits: 2 });

// Montos que se cargan desde Editar, en el orden de las columnas.
const CAMPOS_MONTO = [
  { campo: "aguinaldoJunio", label: "Aguinaldo junio" },
  { campo: "aguinaldoDiciembre", label: "Aguinaldo diciembre" },
  { campo: "pagos", label: "Pagos" },
  { campo: "anticipos", label: "Anticipos" },
];

// Datos de un año (no se arrastran a otros años).
const datoAnio = (p, y) =>
  (p.cuentasAnio || []).find((c) => Number(c.anio) === Number(y)) || { anio: y, observaciones: "" };

// Celda que se edita al tocarla: Enter o salir del campo guarda, Escape cancela.
const CeldaEditable = ({ editando, valor, onAbrir, onCambiar, onCerrar, children }) => {
  const cancelar = useRef(false);
  if (!editando) {
    return (
      <span onClick={onAbrir} title="Tocá para editar" style={{ cursor: "pointer", padding: "0 6px", display: "inline-block", minWidth: 24 }}>
        {children}
      </span>
    );
  }
  return (
    <Form.Control
      size="sm"
      type="text"
      autoFocus
      style={{ width: "100%" }}
      value={valor}
      onChange={(e) => onCambiar(e.target.value)}
      onFocus={(e) => e.target.select()}
      onBlur={() => {
        const guardar = !cancelar.current;
        cancelar.current = false;
        onCerrar(guardar);
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
        if (e.key === "Escape") {
          cancelar.current = true;
          e.currentTarget.blur();
        }
      }}
    />
  );
};

const CuentasPersonal = () => {
  const navigate = useNavigate();
  const anioActual = new Date().getFullYear();
  const anios = Array.from({ length: 10 }, (_, i) => 2026 + i);

  const [anio, setAnio] = useState(anios.includes(anioActual) ? anioActual : anios[0]);
  const [loading, setLoading] = useState(true);
  const [listaPersonal, setListaPersonal] = useState([]);
  const [editandoId, setEditandoId] = useState(null); // observaciones en edición
  const [valorCelda, setValorCelda] = useState("");
  const guardando = useRef(false);
  const [viendoId, setViendoId] = useState(null);
  const [editarId, setEditarId] = useState(null);
  const [formEditar, setFormEditar] = useState({});

  useEffect(() => {
    const cargar = async () => {
      const res = await listarPersonal("?campos=nombre,activo,cuentasAnio");
      if (res?.ok) setListaPersonal(await res.json());
      setLoading(false);
    };
    cargar();
  }, []);

  // Montos del año cargados a mano. Saldo = aguinaldos − pagos − anticipos,
  // solo si hay algún monto cargado.
  const filas = useMemo(() => {
    const activos = listaPersonal.filter((p) => p.activo !== false);
    return ordenarPersonal(activos, (p) => p.nombre).map((p) => {
      const d = datoAnio(p, anio);
      const montos = CAMPOS_MONTO.map(({ campo }) => d[campo] ?? null);
      const [aguinaldoJunio, aguinaldoDiciembre, pagos, anticipos] = montos;
      const hayMontos = montos.some((m) => m !== null);
      return {
        _id: p._id,
        nombre: p.nombre,
        cuentasAnio: p.cuentasAnio || [],
        aguinaldoJunio,
        aguinaldoDiciembre,
        pagos,
        anticipos,
        saldo: hayMontos
          ? Number(aguinaldoJunio || 0) + Number(aguinaldoDiciembre || 0) - Number(pagos || 0) - Number(anticipos || 0)
          : null,
        observaciones: d.observaciones || "",
      };
    });
  }, [listaPersonal, anio]);

  // Guarda el dato del año de una persona; si queda todo vacío, borra la entrada.
  const guardarDatoAnio = async (fila, cambio) => {
    const nuevo = { ...datoAnio(fila, anio), ...cambio, anio };
    const otros = fila.cuentasAnio.filter((c) => Number(c.anio) !== Number(anio));
    const vacio = CAMPOS_MONTO.every(({ campo }) => nuevo[campo] === null || nuevo[campo] === undefined) && !(nuevo.observaciones || "").trim();
    const cuentasAnio = vacio ? otros : [...otros, nuevo];
    const res = await editarPersonal(fila._id, { cuentasAnio });
    if (!res?.ok) {
      Swal.fire("Error", "No se pudo guardar.", "error");
      return false;
    }
    setListaPersonal((prev) => prev.map((p) => (p._id === fila._id ? { ...p, cuentasAnio } : p)));
    return true;
  };

  const abrirEditar = (fila) => {
    const form = { observaciones: fila.observaciones };
    CAMPOS_MONTO.forEach(({ campo }) => {
      form[campo] = fila[campo] === null ? "" : String(fila[campo]);
    });
    setFormEditar(form);
    setEditarId(fila._id);
  };

  const guardarEditar = async () => {
    const fila = filas.find((f) => f._id === editarId);
    if (!fila) return;
    const cambio = { observaciones: formEditar.observaciones.trim() };
    for (const { campo, label } of CAMPOS_MONTO) {
      const txt = String(formEditar[campo]).trim();
      if (txt === "") {
        cambio[campo] = null;
        continue;
      }
      const n = Number(txt);
      if (!Number.isFinite(n) || n < 0) {
        Swal.fire("Atención", `Ingresá un monto válido en ${label}.`, "warning");
        return;
      }
      cambio[campo] = n;
    }
    if (await guardarDatoAnio(fila, cambio)) setEditarId(null);
  };

  const abrirCelda = (fila) => {
    if (guardando.current) return;
    setEditandoId(fila._id);
    setValorCelda(fila.observaciones);
  };

  // Observaciones del año elegido; si quedan vacías se borra la entrada del año.
  const cerrarCelda = async (fila, guardar) => {
    if (guardando.current || !editandoId) return;
    const texto = valorCelda.trim();
    if (!guardar || texto === fila.observaciones) return setEditandoId(null);

    guardando.current = true;
    await guardarDatoAnio(fila, { observaciones: texto });
    guardando.current = false;
    setEditandoId(null);
  };

  const viendo = viendoId ? filas.find((f) => f._id === viendoId) || null : null;

  return (
    <div className="container mt-4" style={{ maxWidth: 1250 }}>
      <div className="d-flex align-items-center justify-content-between mb-3">
        <h2 className="mb-0">Cuentas personal</h2>
        <div className="d-flex gap-2">
          <Button variant="outline-success" onClick={() => navigate(-1)}>Volver</Button>
        </div>
      </div>

      <div className="d-flex align-items-center gap-3 mb-3">
        <Form.Select value={anio} onChange={(e) => setAnio(Number(e.target.value))} style={{ width: 100 }}>
          {anios.map((a) => (
            <option key={a} value={a}>{a}</option>
          ))}
        </Form.Select>
      </div>

      {loading ? (
        <Spinner animation="border" className="d-block mx-auto my-5" />
      ) : (
        <div style={{ maxHeight: "65vh", overflowY: "auto" }}>
          <Table striped bordered hover className="text-center align-middle mb-0" size="sm">
            <thead className="table-dark" style={{ position: "sticky", top: 0, zIndex: 1 }}>
              <tr>
                <th>Personal</th>
                <th>Aguinaldo junio</th>
                <th>Aguinaldo diciembre</th>
                <th>Pagos</th>
                <th>Anticipos</th>
                <th>Saldo</th>
                <th>Observaciones</th>
                <th>Acciones</th>
              </tr>
            </thead>
            <tbody>
              {filas.map((f) => (
                <tr key={f._id}>
                  <td className="text-start ps-3">{f.nombre}</td>
                  <td>{fmtMonto(f.aguinaldoJunio)}</td>
                  <td>{fmtMonto(f.aguinaldoDiciembre)}</td>
                  <td>{fmtMonto(f.pagos)}</td>
                  <td>{fmtMonto(f.anticipos)}</td>
                  <td>{fmtMonto(f.saldo)}</td>
                  <td className="text-start" style={{ minWidth: 180, maxWidth: 260 }}>
                    <CeldaEditable
                      editando={editandoId === f._id}
                      valor={valorCelda}
                      onAbrir={() => abrirCelda(f)}
                      onCambiar={setValorCelda}
                      onCerrar={(guardar) => cerrarCelda(f, guardar)}
                    >
                      <span
                        title={f.observaciones}
                        style={{ display: "inline-block", maxWidth: 240, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", verticalAlign: "middle" }}
                      >
                        {f.observaciones || "-"}
                      </span>
                    </CeldaEditable>
                  </td>
                  <td>
                    <div className="d-flex gap-1 justify-content-center align-items-center">
                      <Button size="sm" variant="outline-success" onClick={() => setViendoId(f._id)}>Ver</Button>
                      <Button size="sm" variant="outline-warning" onClick={() => abrirEditar(f)}>Editar</Button>
                    </div>
                  </td>
                </tr>
              ))}
              {filas.length === 0 && (
                <tr>
                  <td colSpan={8} className="text-muted py-3">No hay personal activo.</td>
                </tr>
              )}
            </tbody>
          </Table>
        </div>
      )}

      {/* Modal Ver */}
      <Modal show={!!viendo} onHide={() => setViendoId(null)} centered>
        <Modal.Header closeButton>
          <Modal.Title>Cuenta {anio} de {viendo?.nombre}</Modal.Title>
        </Modal.Header>
        <Modal.Body>
          <Table bordered size="sm" className="text-center align-middle mb-3 mx-auto" style={{ maxWidth: 420 }}>
            <tbody>
              <tr><td className="text-start">Aguinaldo junio</td><td>{fmtMonto(viendo?.aguinaldoJunio)}</td></tr>
              <tr><td className="text-start">Aguinaldo diciembre</td><td>{fmtMonto(viendo?.aguinaldoDiciembre)}</td></tr>
              <tr><td className="text-start">Pagos</td><td>{fmtMonto(viendo?.pagos)}</td></tr>
              <tr><td className="text-start">Anticipos</td><td>{fmtMonto(viendo?.anticipos)}</td></tr>
              <tr><td className="text-start">Saldo</td><td>{fmtMonto(viendo?.saldo)}</td></tr>
            </tbody>
          </Table>
          {viendo?.observaciones && (
            <p className="text-center mb-0" style={{ color: "#adb5bd" }}>Observaciones: {viendo.observaciones}</p>
          )}
        </Modal.Body>
        <Modal.Footer>
          <Button variant="outline-secondary" onClick={() => setViendoId(null)}>Cerrar</Button>
        </Modal.Footer>
      </Modal>

      {/* Modal Editar */}
      <Modal show={!!editarId} onHide={() => setEditarId(null)} centered>
        <Modal.Header closeButton>
          <Modal.Title>Editar cuenta {anio} de {filas.find((f) => f._id === editarId)?.nombre}</Modal.Title>
        </Modal.Header>
        <Modal.Body>
          {CAMPOS_MONTO.map(({ campo, label }) => (
            <Form.Group className="mb-3" key={campo}>
              <Form.Label>{label}</Form.Label>
              <Form.Control
                type="number"
                min="0"
                step="0.01"
                placeholder="Sin cargar"
                value={formEditar[campo] ?? ""}
                onFocus={(e) => e.target.select()}
                onChange={(e) => setFormEditar((prev) => ({ ...prev, [campo]: e.target.value }))}
              />
            </Form.Group>
          ))}
          <Form.Group>
            <Form.Label>Observaciones</Form.Label>
            <Form.Control
              as="textarea"
              rows={2}
              value={formEditar.observaciones ?? ""}
              onChange={(e) => setFormEditar((prev) => ({ ...prev, observaciones: e.target.value }))}
            />
          </Form.Group>
        </Modal.Body>
        <Modal.Footer>
          <Button variant="outline-secondary" onClick={() => setEditarId(null)}>Cancelar</Button>
          <AsyncButton variant="outline-success" onClick={guardarEditar}>Guardar</AsyncButton>
        </Modal.Footer>
      </Modal>
    </div>
  );
};

export default CuentasPersonal;
