import { useState, useEffect, useMemo, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { Button, Modal, Form, Table, Spinner } from "react-bootstrap";
import Swal from "sweetalert2";
import { listarPersonal, editarPersonal } from "../../../../../helpers/queriesPersonal.js";
import { ordenarPersonal, esSocio } from "../../../../../helpers/ordenPersonal.js";
import AsyncButton from "../../../../shared/AsyncButton.jsx";
import { valorSemanalVigente } from "../../../../../helpers/semanalUtils.js";
import { normTexto } from "../../../../../helpers/normTexto.js";
import { listarAnticiposPersonal } from "../../../../../helpers/queriesGastoSemanal.js";

// Montos en pesos; sin dato se muestra "-".
const fmtMonto = (n) =>
  n === null || n === undefined
    ? "-"
    : Number(n).toLocaleString("es-AR", { style: "currency", currency: "ARS", minimumFractionDigits: 2 });

// Clave de nombre igual que en Gastos Semanales (sin acentos, mayúsculas ni
// puntuación), para cruzar los anticipos de ahí con el alta del personal.
const claveNombre = (s) =>
  normTexto(s).replace(/[.,;]/g, " ").replace(/\s+/g, " ").trim();

// Fila de totales: fondo distinto, línea amarilla arriba y números en amarillo
// (sin negrita), para que no se confunda con una fila más.
const ESTILO_TOTAL = {
  background: "#3a3f45",
  color: "#ffc107",
  borderTop: "2px solid #ffc107",
  fontSize: "0.82rem",
};

const fmtFecha = (f) => (f ? f.split("-").reverse().join("/") : "-");

// Montos que se cargan a mano desde Editar. Los aguinaldos se calculan solos,
// pero se pueden corregir a mano (`calculado`: vacío = vuelve al calculado).
// Los anticipos salen de Gastos Semanales (extras "A cuenta personal").
// `negativo`: admite montos negativos. La deuda del año anterior es el saldo
// que quedó: positivo = la empresa le debe; negativo = el empleado debe.
const CAMPOS_MONTO = [
  { campo: "deudaAnterior", label: "Deuda año anterior (saldo; negativo si debe el empleado)", negativo: true },
  { campo: "aguinaldoJunio", label: "Aguinaldo junio", calculado: true },
  { campo: "aguinaldoDiciembre", label: "Aguinaldo diciembre", calculado: true },
  { campo: "pagos", label: "Pagos" },
];

// Aguinaldo (a favor): aparece desde el 1 de junio / 1 de diciembre del año y
// vale el doble del semanal vigente a esa fecha. Tope: nadie cobra más que
// Narese (el doble de su semanal a la misma fecha).
const PERSONA_TOPE = "narese";
const fechaAguinaldo = (anio, mes) => `${anio}-${mes}-01`;
const hoyStr = () => new Date().toLocaleDateString("en-CA");

const aguinaldoDe = (semanal, fecha, tope) => {
  if (hoyStr() < fecha) return null;
  const base = 2 * valorSemanalVigente(semanal, fecha);
  if (base <= 0) return null;
  return tope > 0 ? Math.min(base, tope) : base;
};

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
  // Campo de monto con foco en Editar: con foco se ve el número pelado, sin foco
  // con formato de moneda.
  const [campoFocusado, setCampoFocusado] = useState(null);

  useEffect(() => {
    const cargar = async () => {
      const res = await listarPersonal("?campos=nombre,activo,semanal,cuentasAnio");
      if (res?.ok) setListaPersonal(await res.json());
      setLoading(false);
    };
    cargar();
  }, []);

  // Anticipos del año: extras "A cuenta personal" de Gastos Semanales.
  const [anticiposAnio, setAnticiposAnio] = useState([]);
  const [anticipoDetalleId, setAnticipoDetalleId] = useState(null);
  useEffect(() => {
    let vigente = true;
    listarAnticiposPersonal(anio)
      .then((data) => vigente && setAnticiposAnio(Array.isArray(data) ? data : []))
      .catch(() => vigente && setAnticiposAnio([]));
    return () => {
      vigente = false;
    };
  }, [anio]);

  // Anticipos agrupados por nombre (mismo criterio de nombre que Gastos Semanales).
  const anticiposPorPersona = useMemo(() => {
    const mapa = {};
    anticiposAnio.forEach((a) => {
      (mapa[claveNombre(a.personal)] ||= []).push(a);
    });
    return mapa;
  }, [anticiposAnio]);

  // Tope de cada aguinaldo del año: el doble del semanal de Narese a esa fecha.
  const topes = useMemo(() => {
    const narese = listaPersonal.find((p) => normTexto(p.nombre).includes(PERSONA_TOPE));
    const topeA = (mes) => (narese ? 2 * valorSemanalVigente(narese.semanal, fechaAguinaldo(anio, mes)) : 0);
    return { junio: topeA("06"), diciembre: topeA("12"), hayNarese: !!narese };
  }, [listaPersonal, anio]);

  // A favor: aguinaldos calculados. En contra: pagos (a mano) y anticipos.
  // Saldo = aguinaldos − pagos − anticipos, solo si hay algún monto.
  const filas = useMemo(() => {
    // Nacho y Agustín no van en esta tabla: tienen su propio botón arriba.
    const activos = listaPersonal.filter((p) => p.activo !== false && !esSocio(p.nombre));
    return ordenarPersonal(activos, (p) => p.nombre).map((p) => {
      const d = datoAnio(p, anio);
      // Aguinaldo cargado a mano en Editar pisa al calculado.
      const aguinaldoJunioCalc = aguinaldoDe(p.semanal, fechaAguinaldo(anio, "06"), topes.junio);
      const aguinaldoDiciembreCalc = aguinaldoDe(p.semanal, fechaAguinaldo(anio, "12"), topes.diciembre);
      const aguinaldoJunio = d.aguinaldoJunio ?? aguinaldoJunioCalc;
      const aguinaldoDiciembre = d.aguinaldoDiciembre ?? aguinaldoDiciembreCalc;
      const deudaAnterior = d.deudaAnterior ?? null;
      const pagos = d.pagos ?? null;
      const detalleAnticipos = anticiposPorPersona[claveNombre(p.nombre)] || [];
      const anticipos = detalleAnticipos.length
        ? detalleAnticipos.reduce((s, a) => s + (Number(a.monto) || 0), 0)
        : null;
      const hayMontos = [deudaAnterior, aguinaldoJunio, aguinaldoDiciembre, pagos, anticipos].some((m) => m !== null);
      return {
        _id: p._id,
        nombre: p.nombre,
        cuentasAnio: p.cuentasAnio || [],
        deudaAnterior,
        aguinaldoJunio,
        aguinaldoDiciembre,
        aguinaldoJunioCalc,
        aguinaldoDiciembreCalc,
        aguinaldoJunioManual: d.aguinaldoJunio != null,
        aguinaldoDiciembreManual: d.aguinaldoDiciembre != null,
        pagos,
        anticipos,
        detalleAnticipos,
        saldo: hayMontos
          ? Number(deudaAnterior || 0) + Number(aguinaldoJunio || 0) + Number(aguinaldoDiciembre || 0) - Number(pagos || 0) - Number(anticipos || 0)
          : null,
        observaciones: d.observaciones || "",
      };
    });
  }, [listaPersonal, anio, topes, anticiposPorPersona]);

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
    // Se precargan solo los valores guardados a mano (el aguinaldo calculado
    // se muestra como sugerencia, así no queda fijo sin querer).
    const d = datoAnio(fila, anio);
    CAMPOS_MONTO.forEach(({ campo }) => {
      form[campo] = d[campo] === null || d[campo] === undefined ? "" : String(d[campo]);
    });
    setFormEditar(form);
    setEditarId(fila._id);
  };

  const guardarEditar = async () => {
    const fila = filas.find((f) => f._id === editarId);
    if (!fila) return;
    const cambio = { observaciones: formEditar.observaciones.trim() };
    for (const { campo, label, negativo } of CAMPOS_MONTO) {
      const txt = String(formEditar[campo]).trim();
      if (txt === "") {
        cambio[campo] = null;
        continue;
      }
      const n = Number(txt.replace(",", "."));
      if (!Number.isFinite(n) || (n < 0 && !negativo)) {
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

  // Aguinaldo editable tocando el monto en la tabla. Vacío = vuelve al calculado.
  const [editandoAg, setEditandoAg] = useState(null); // { id, campo }
  const [valorAg, setValorAg] = useState("");

  const abrirAguinaldo = (fila, campo) => {
    if (guardando.current) return;
    setEditandoAg({ id: fila._id, campo });
    setValorAg(fila[campo] === null ? "" : String(fila[campo]));
  };

  const cerrarAguinaldo = async (fila, campo, guardar) => {
    if (guardando.current || !editandoAg) return;
    const txt = valorAg.trim();
    const n = txt === "" ? null : Number(txt.replace(",", "."));
    if (!guardar) return setEditandoAg(null);
    if (n !== null && (!Number.isFinite(n) || n < 0)) {
      setEditandoAg(null);
      Swal.fire("Atención", "Ingresá un monto válido.", "warning");
      return;
    }
    // Sin cambios respecto de lo que se ve: no se guarda (así el calculado no
    // queda fijo a mano solo por tocar la celda).
    if (n === fila[campo] || (n === null && !fila[`${campo}Manual`])) return setEditandoAg(null);
    guardando.current = true;
    await guardarDatoAnio(fila, { [campo]: n });
    guardando.current = false;
    setEditandoAg(null);
  };

  // Punto rojo a la izquierda de Personal (igual que Gastos Semanales): las
  // filas marcadas suman su saldo en el recuadro de arriba a la derecha.
  const [seleccionados, setSeleccionados] = useState(() => new Set());
  const alternarSeleccion = (id) =>
    setSeleccionados((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const sumaSeleccion = useMemo(
    () => filas.filter((f) => seleccionados.has(f._id)).reduce((s, f) => s + (Number(f.saldo) || 0), 0),
    [filas, seleccionados]
  );

  // Totales de cada columna (null si nadie tiene dato en esa columna).
  const totales = useMemo(() => {
    const sumar = (campo) => {
      const conDato = filas.filter((f) => f[campo] !== null && f[campo] !== undefined);
      return conDato.length ? conDato.reduce((s, f) => s + Number(f[campo]), 0) : null;
    };
    return Object.fromEntries(
      ["deudaAnterior", "aguinaldoJunio", "aguinaldoDiciembre", "pagos", "anticipos", "saldo"].map((c) => [c, sumar(c)])
    );
  }, [filas]);

  const viendo = viendoId ? filas.find((f) => f._id === viendoId) || null : null;

  return (
    <div className="container mt-3" style={{ maxWidth: 1250, fontSize: "0.8rem" }}>
      <div className="d-flex align-items-center justify-content-between mb-2 position-relative">
        <h5 className="mb-0">Cuentas personal</h5>
        {/* Página propia de Agustín y Nacho: todavía no existe (lleva al 404).
            Centrado en la página, sin depender del ancho del título ni de Volver. */}
        <Button
          size="sm"
          variant="outline-info"
          className="position-absolute start-50 translate-middle-x"
          onClick={() => navigate("/personal/cuentas/agustin-nacho")}
        >
          Agustín y Nacho
        </Button>
        <div className="d-flex gap-2">
          <Button size="sm" variant="outline-success" onClick={() => navigate(-1)}>Volver</Button>
        </div>
      </div>

      <div className="d-flex align-items-center gap-3 mb-2">
        <Form.Select size="sm" value={anio} onChange={(e) => setAnio(Number(e.target.value))} style={{ width: 100 }}>
          {anios.map((a) => (
            <option key={a} value={a}>{a}</option>
          ))}
        </Form.Select>
        <small style={{ color: "#adb5bd" }}>
          Aguinaldo = 2 × semanal vigente al 1/6 y al 1/12.
          {topes.hayNarese
            ? ` Tope (Narese): junio ${topes.junio > 0 ? fmtMonto(topes.junio) : "-"} · diciembre ${topes.diciembre > 0 ? fmtMonto(topes.diciembre) : "-"}.`
            : " No se encontró a Narese en el personal: sin tope."}
        </small>
        <div className="ms-auto d-flex align-items-center gap-2" style={{ borderLeft: "1px solid #495057", paddingLeft: "1rem" }}>
          <span className="text-muted">
            Suma saldo (<span style={{ color: "#dc3545" }}>●</span>):
          </span>
          <div style={{ minWidth: 120, padding: "2px 10px", border: "1px solid #495057", borderRadius: 4, background: "#2b3035", color: "#ffc107", textAlign: "center" }}>
            {fmtMonto(sumaSeleccion)}
          </div>
        </div>
      </div>

      {loading ? (
        <Spinner animation="border" className="d-block mx-auto my-5" />
      ) : (
        <div style={{ maxHeight: "65vh", overflowY: "auto" }}>
          <Table striped bordered hover className="text-center align-middle mb-0" size="sm" style={{ fontSize: "0.78rem" }}>
            <thead className="table-dark" style={{ position: "sticky", top: 0, zIndex: 1 }}>
              <tr>
                <th rowSpan={2} style={{ width: 28 }}></th>
                <th rowSpan={2} className="align-middle">Personal</th>
                <th rowSpan={2} className="align-middle">Deuda año anterior</th>
                <th colSpan={2}>A favor</th>
                <th colSpan={2}>En contra</th>
                <th rowSpan={2} className="align-middle">Saldo</th>
                <th rowSpan={2} className="align-middle">Observaciones</th>
                <th rowSpan={2} className="align-middle">Acciones</th>
              </tr>
              <tr>
                <th>Aguinaldo junio</th>
                <th>Aguinaldo diciembre</th>
                <th>Pagos</th>
                <th>Anticipos</th>
              </tr>
            </thead>
            <tbody>
              {filas.map((f) => (
                <tr key={f._id}>
                  <td>
                    <span
                      onClick={() => alternarSeleccion(f._id)}
                      title="Marcar para sumar el saldo"
                      style={{ cursor: "pointer", fontSize: 15, color: seleccionados.has(f._id) ? "#dc3545" : "#495057", userSelect: "none", lineHeight: 1 }}
                    >●</span>
                  </td>
                  <td className="text-start ps-2">{f.nombre}</td>
                  <td>{fmtMonto(f.deudaAnterior)}</td>
                  {["aguinaldoJunio", "aguinaldoDiciembre"].map((c) => (
                    <td
                      key={c}
                      style={{ minWidth: 130 }}
                      title={f[`${c}Manual`] ? `Cargado a mano (calculado: ${fmtMonto(f[`${c}Calc`])}). Vacío = vuelve al calculado` : "Calculado. Tocá para editar"}
                    >
                      <CeldaEditable
                        editando={editandoAg?.id === f._id && editandoAg?.campo === c}
                        valor={valorAg}
                        onAbrir={() => abrirAguinaldo(f, c)}
                        onCambiar={(v) => setValorAg(v.replace(/[^\d.,]/g, ""))}
                        onCerrar={(guardar) => cerrarAguinaldo(f, c, guardar)}
                      >
                        {fmtMonto(f[c])}
                        {f[`${c}Manual`] && <span className="ms-1" style={{ color: "#ffc107" }}>✎</span>}
                      </CeldaEditable>
                    </td>
                  ))}
                  <td>{fmtMonto(f.pagos)}</td>
                  <td>
                    {f.anticipos !== null ? (
                      <span
                        role="button"
                        title="Ver detalle de anticipos"
                        style={{ cursor: "pointer", textDecoration: "underline", textUnderlineOffset: "3px" }}
                        onClick={() => setAnticipoDetalleId(f._id)}
                      >
                        {fmtMonto(f.anticipos)}
                      </span>
                    ) : (
                      "-"
                    )}
                  </td>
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
                  <td colSpan={10} className="text-muted py-3">No hay personal activo.</td>
                </tr>
              )}
            </tbody>
            {filas.length > 0 && (
              <tfoot style={{ position: "sticky", bottom: 0, zIndex: 1 }}>
                <tr>
                  <td style={ESTILO_TOTAL}></td>
                  <td style={ESTILO_TOTAL} className="text-start ps-2">Totales</td>
                  <td style={ESTILO_TOTAL}>{fmtMonto(totales.deudaAnterior)}</td>
                  <td style={ESTILO_TOTAL}>{fmtMonto(totales.aguinaldoJunio)}</td>
                  <td style={ESTILO_TOTAL}>{fmtMonto(totales.aguinaldoDiciembre)}</td>
                  <td style={ESTILO_TOTAL}>{fmtMonto(totales.pagos)}</td>
                  <td style={ESTILO_TOTAL}>{fmtMonto(totales.anticipos)}</td>
                  <td style={ESTILO_TOTAL}>{fmtMonto(totales.saldo)}</td>
                  <td style={ESTILO_TOTAL}></td>
                  <td style={ESTILO_TOTAL}></td>
                </tr>
              </tfoot>
            )}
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
              <tr><td className="text-start">Deuda año anterior</td><td>{fmtMonto(viendo?.deudaAnterior)}</td></tr>
              <tr><td colSpan={2} className="text-muted small">A favor</td></tr>
              <tr><td className="text-start">Aguinaldo junio</td><td>{fmtMonto(viendo?.aguinaldoJunio)}</td></tr>
              <tr><td className="text-start">Aguinaldo diciembre</td><td>{fmtMonto(viendo?.aguinaldoDiciembre)}</td></tr>
              <tr><td colSpan={2} className="text-muted small">En contra</td></tr>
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

      {/* Modal detalle de anticipos (extras "A cuenta personal" de Gastos Semanales) */}
      {(() => {
        const fila = anticipoDetalleId ? filas.find((f) => f._id === anticipoDetalleId) : null;
        return (
          <Modal show={!!fila} onHide={() => setAnticipoDetalleId(null)} centered>
            <Modal.Header closeButton>
              <Modal.Title>Anticipos {anio} de {fila?.nombre}</Modal.Title>
            </Modal.Header>
            <Modal.Body>
              <Table striped bordered hover size="sm" className="text-center align-middle mb-0">
                <thead className="table-dark">
                  <tr>
                    <th>Fecha</th>
                    <th>Monto</th>
                    <th>Detalle</th>
                  </tr>
                </thead>
                <tbody>
                  {(fila?.detalleAnticipos || []).map((a, i) => (
                    <tr key={i}>
                      <td>{fmtFecha(a.fecha)}</td>
                      <td>{fmtMonto(a.monto)}</td>
                      <td className="text-start">{a.detalle || "-"}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <td className="text-end">Total</td>
                    <td>{fmtMonto(fila?.anticipos)}</td>
                    <td></td>
                  </tr>
                </tfoot>
              </Table>
              <p className="text-center mt-2 mb-0 small" style={{ color: "#adb5bd" }}>
                Se cargan en Gastos Semanales → Extras → "A cuenta personal".
              </p>
            </Modal.Body>
            <Modal.Footer>
              <Button variant="outline-secondary" onClick={() => setAnticipoDetalleId(null)}>Cerrar</Button>
            </Modal.Footer>
          </Modal>
        );
      })()}

      {/* Modal Editar */}
      <Modal show={!!editarId} onHide={() => setEditarId(null)} centered>
        <Modal.Header closeButton>
          <Modal.Title>Editar cuenta {anio} de {filas.find((f) => f._id === editarId)?.nombre}</Modal.Title>
        </Modal.Header>
        <Modal.Body>
          {CAMPOS_MONTO.map(({ campo, label, negativo, calculado }) => {
            const filaEditar = filas.find((f) => f._id === editarId);
            const sugerido = calculado ? filaEditar?.[`${campo}Calc`] : null;
            return (
            <Form.Group className="mb-3" key={campo}>
              <Form.Label>{label}</Form.Label>
              <Form.Control
                type="text"
                inputMode="decimal"
                placeholder={calculado ? (sugerido != null ? `Calculado: ${fmtMonto(sugerido)}` : "Calculado: todavía no corresponde") : "Sin cargar"}
                value={
                  campoFocusado === campo
                    ? formEditar[campo] ?? ""
                    : String(formEditar[campo] ?? "").trim() === "" || !Number.isFinite(Number(String(formEditar[campo]).replace(",", ".")))
                      ? formEditar[campo] ?? ""
                      : fmtMonto(Number(String(formEditar[campo]).replace(",", ".")))
                }
                onFocus={(e) => {
                  setCampoFocusado(campo);
                  const el = e.target;
                  setTimeout(() => el.select(), 0);
                }}
                onBlur={() => setCampoFocusado(null)}
                onChange={(e) => {
                  // Solo dígitos, punto/coma decimal y (si admite) el signo menos.
                  const limpio = e.target.value.replace(negativo ? /[^\d.,-]/g : /[^\d.,]/g, "");
                  setFormEditar((prev) => ({ ...prev, [campo]: limpio }));
                }}
              />
              {calculado && (
                <Form.Text style={{ color: "#adb5bd" }}>Vacío = usa el calculado.</Form.Text>
              )}
            </Form.Group>
            );
          })}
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
