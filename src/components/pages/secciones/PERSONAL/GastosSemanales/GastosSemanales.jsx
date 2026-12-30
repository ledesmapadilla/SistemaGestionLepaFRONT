import { useState, useEffect, useCallback, useRef } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Button, Table, Form, Spinner, Modal } from "react-bootstrap";
import { listarPersonal } from "../../../../../helpers/queriesPersonal.js";
import { listarAsistenciaRango } from "../../../../../helpers/queriesAsistencia.js";
import { obtenerGastoSemanalPorSemana, guardarGastoSemanal } from "../../../../../helpers/queriesGastoSemanal.js";
import { obtenerCuentaCorrienteProveedor } from "../../../../../helpers/queriesCuentaCorrienteProveedor.js";
import { crearPagoEfectivoProveedor, borrarPagoProveedor } from "../../../../../helpers/queriesPagosProveedores.js";
import { difMinDia, minAusenteCompensado, minsAHHMM, colorDif, esDiaLibre, trabajaCincoDias, pagaDiaLibre } from "../../../../../helpers/jornadaUtils.js";
import { semanalVigente, valorHoraDe } from "../../../../../helpers/semanalUtils.js";
import { ordenarPersonal } from "../../../../../helpers/ordenPersonal.js";
import AsyncButton from "../../../../shared/AsyncButton.jsx";
import XLSXStyle from "xlsx-js-style";
import Swal from "sweetalert2";
import "../../../../../styles/clientes.css";
import { mismoTexto as mismoNombre, unicosTexto } from "../../../../../helpers/normTexto.js";

const getMonday = (date) => {
  const d = new Date(date);
  const day = d.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diff);
  d.setHours(0, 0, 0, 0);
  return d;
};

const formatFecha = (date) =>
  `${String(date.getDate()).padStart(2, "0")}/${String(date.getMonth() + 1).padStart(2, "0")}`;

const toKey = (date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

// Clave normalizada de nombre: sin acentos, sin mayúsculas, espacios colapsados.
// Igual criterio que Asistencia, para que la misma persona no se duplique por
// diferencias de tipeo (acentos, espacios) entre el alta, asistencia y lo guardado.
const normNombre = (s) =>
  (s || "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[.,;]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

// Formato viejo: `extras` se guardaba como un número (el neto de la semana) en
// vez de un array de filas. Las semanas cargadas con ese formato se convierten a
// una fila única para no perder el monto ni romper los cálculos.
const normalizarExtras = (extras) => {
  if (Array.isArray(extras)) return extras;
  const monto = Number(extras) || 0;
  if (!monto) return [];
  return [
    {
      fecha: "",
      descuentaAumenta: monto > 0 ? "aumenta" : "descuenta",
      monto: Math.abs(monto),
      detalle: "Extras",
    },
  ];
};

// Efecto "cuenta": anticipo a cuenta personal. Se le paga con el semanal (suma
// como "Aumenta") y además queda en contra en Cuentas personal (Anticipos).
const EFECTO_CUENTA = "cuenta";
// Efecto "viaticos": solo para consulta, no suma ni resta en el semanal.
const EFECTO_VIATICOS = "viaticos";
const signoExtra = (e) => {
  if (e.descuentaAumenta === EFECTO_VIATICOS) return 0;
  return e.descuentaAumenta === "aumenta" || e.descuentaAumenta === EFECTO_CUENTA ? 1 : -1;
};
const EFECTOS = {
  aumenta: { label: "Aumenta", color: "#198754" },
  descuenta: { label: "Descuenta", color: "#dc3545" },
  [EFECTO_CUENTA]: { label: "A cuenta personal", color: "#0dcaf0" },
  [EFECTO_VIATICOS]: { label: "Viáticos", color: "#ffc107" },
};
const efectoDe = (e) => EFECTOS[e.descuentaAumenta] || EFECTOS.descuenta;

const netoExtras = (extras) =>
  normalizarExtras(extras).reduce((s, e) => s + signoExtra(e) * (Number(e.monto) || 0), 0);

// Valor de la hora: jornal (semanal / cantJornales) dividido 8 (la hora de
// almuerzo de la jornada de 9 hs no se paga). La fórmula vive en semanalUtils,
// que es de donde la toman también remitos, gastos y el alta de personal.
const valorHora = (r) => valorHoraDe(r.semanal, r.cantJornales);

// Monto por diferencia horaria de la semana. difMin negativo (trabajó de más)
// suma; positivo (trabajó de menos) resta.
const difMonto = (r) => Math.round(-((Number(r.difMin) || 0) / 60) * valorHora(r));

// La diferencia horaria se refleja como una fila de extra automática
// (marcada con auto="dif"), no se suma aparte en calcularPagar.
const AUTO_DIF = "dif";
const sinExtraDif = (extras) => normalizarExtras(extras).filter((e) => e.auto !== AUTO_DIF);
const construirExtraDif = (r, fecha) => {
  const monto = difMonto(r);
  if (!monto) return null;
  const positivo = monto > 0; // trabajó de más -> aumenta
  const hs = minsAHHMM(Math.abs(Number(r.difMin) || 0));
  return {
    fecha,
    descuentaAumenta: positivo ? "aumenta" : "descuenta",
    monto: Math.abs(monto),
    detalle: positivo ? `Hs extras (${hs})` : `Horas descontadas (${hs})`,
    auto: AUTO_DIF,
  };
};
// Reemplaza la fila auto de diferencia por una recalculada (o la quita si es 0).
// Si la fila fue borrada a mano (difOmitida), no se vuelve a generar.
const conExtraDif = (r, fecha) => {
  const base = sinExtraDif(r.extras);
  if (r.difOmitida) return base;
  const auto = construirExtraDif(r, fecha);
  return auto ? [...base, auto] : base;
};

// El ausentismo se descuenta desde Extras: una fila automática "Descuenta" por
// día de falta (auto="aus"), con su fecha. Se recalcula en cada carga desde la
// asistencia, igual que la fila de diferencia horaria. `r.ausentismo` queda
// como total de referencia, pero ya no se resta aparte en calcularPagar.
// Si el detalle por día no coincide con el total, va una sola fila.
const AUTO_AUS = "aus";
const filasAusentismo = (r, fechaDefault) => {
  const total = Math.round(Number(r?.ausentismo) || 0);
  if (!total) return [];
  const dias = Array.isArray(r.ausDias) ? r.ausDias : [];
  const jornal = (Number(r.cantJornales) || 0) > 0 ? (Number(r.semanal) || 0) / Number(r.cantJornales) : 0;
  const filas = dias.map((d) => ({
    fecha: d.fecha,
    descuentaAumenta: "descuenta",
    monto: Math.round(d.cantidad * jornal),
    detalle: d.cantidad < 1 ? "Ausentismo (½ jornada)" : "Ausentismo",
    auto: AUTO_AUS,
  }));
  const suma = filas.reduce((s, f) => s + f.monto, 0);
  if (filas.length && Math.abs(suma - total) <= filas.length) {
    // Ajuste de redondeo: la última fila absorbe la diferencia de centavos.
    filas[filas.length - 1].monto += total - suma;
    return filas;
  }
  return [{ fecha: fechaDefault || "", descuentaAumenta: "descuenta", monto: total, detalle: "Ausentismo", auto: AUTO_AUS }];
};
// Reemplaza las filas automáticas de ausentismo por las recalculadas (van primero).
const conExtraAus = (r, fecha) => [
  ...filasAusentismo(r, fecha),
  ...normalizarExtras(r.extras).filter((e) => e.auto !== AUTO_AUS),
];

const calcularPagar = (r) =>
  (Number(r.semanal) || 0) + netoExtras(r.extras);

// Lo que falta pagarle: A Pagar menos lo ya pagado.
const calcularDeuda = (r) => calcularPagar(r) - (Number(r.pagado) || 0);

const pesos = (n) => {
  const v = Math.round(Number(n)) || 0;
  return v.toLocaleString("es-AR", { style: "currency", currency: "ARS", maximumFractionDigits: 0 });
};

// El mismo punto de la primera columna, para que se lea que el número sale de
// las filas marcadas.
const PuntoSuma = () => (
  <span style={{ color: "#dc3545", fontSize: 14, lineHeight: 1 }}>●</span>
);

const formVacio = () => ({
  fecha: new Date().toLocaleDateString("en-CA"),
  descuentaAumenta: "aumenta",
  monto: 0,
  detalle: "",
});

const CeldaMoneda = ({ value, onChange, textStyle = {}, defaultValue, disabled = false }) => {
  const [editando, setEditando] = useState(false);
  const [editValue, setEditValue] = useState("");

  const iniciarEdicion = () => {
    if (disabled) return;
    const raw = Number(value) === 0 && defaultValue !== undefined ? defaultValue : value;
    setEditValue(Number(raw) === 0 ? "" : pesos(raw));
    setEditando(true);
  };

  const confirmar = () => {
    const parsed = Number(editValue.replace(/[^\d]/g, "")) || 0;
    onChange(parsed);
    setEditando(false);
  };

  if (editando) {
    return (
      <Form.Control
        size="sm"
        type="text"
        value={editValue}
        onChange={(e) => setEditValue(e.target.value)}
        onBlur={confirmar}
        onKeyDown={(e) => { if (e.key === "Enter") e.target.blur(); }}
        autoFocus
        className="text-center"
        style={{ fontSize: "0.72rem" }}
      />
    );
  }
  return (
    <div
      onClick={iniciarEdicion}
      className="text-center"
      style={{ cursor: disabled ? "default" : "pointer", minHeight: 31, padding: "4px 8px", border: "1px solid #495057", borderRadius: 4, background: "#2b3035", color: "#dee2e6", ...textStyle }}
    >
      {pesos(value || 0)}
    </div>
  );
};

const ExtrasModal = ({ show, onHide, personalNombre, extras: extrasInicial, tarifaHora = 0, extraDif = null, difOmitida = false, onGuardar }) => {
  const [extras, setExtras] = useState([]);
  const [editandoIdx, setEditandoIdx] = useState(null);
  const [form, setForm] = useState(formVacio());
  // Calculadora rápida de horas: $/hs (precargado con la tarifa del personal) x horas
  const [precioHora, setPrecioHora] = useState(0);
  const [horasCalc, setHorasCalc] = useState("");
  // La fila automática de diferencia horaria se puede borrar; queda marcada para
  // que no se vuelva a generar al recargar la semana.
  const [omitirDif, setOmitirDif] = useState(false);

  useEffect(() => {
    if (show) {
      setExtras(extrasInicial || []);
      setEditandoIdx(null);
      setPrecioHora(Math.round(tarifaHora) || 0);
      setHorasCalc("");
      setOmitirDif(!!difOmitida);
    }
  }, [show]);

  const totalCalc = Math.round((Number(precioHora) || 0) * (Number(horasCalc) || 0));

  const agregarDesdeCalc = () => {
    if (!totalCalc) return;
    const horasTxt = String(horasCalc).replace(".", ",");
    setExtras((prev) => [...prev, {
      fecha: new Date().toLocaleDateString("en-CA"),
      descuentaAumenta: "aumenta",
      monto: totalCalc,
      detalle: `${horasTxt} hs × ${pesos(precioHora)}`,
    }]);
    setHorasCalc("");
  };

  const iniciarAgregar = () => {
    setForm(formVacio());
    setEditandoIdx("nuevo");
  };

  const iniciarEditar = (idx) => {
    const e = extras[idx];
    setForm({ fecha: e.fecha || new Date().toLocaleDateString("en-CA"), descuentaAumenta: e.descuentaAumenta || "aumenta", monto: e.monto ?? 0, detalle: e.detalle || "" });
    setEditandoIdx(idx);
  };

  const cancelar = () => setEditandoIdx(null);

  const confirmar = () => {
    if (!form.monto) return;
    const entrada = { ...form, monto: Number(form.monto) };
    if (editandoIdx === "nuevo") {
      setExtras((prev) => [...prev, entrada]);
    } else {
      setExtras((prev) => prev.map((e, i) => (i === editandoIdx ? entrada : e)));
    }
    setEditandoIdx(null);
  };

  const borrar = async (idx) => {
    const esAuto = extras[idx]?.auto === AUTO_DIF;
    const res = await Swal.fire({
      title: esAuto ? "¿Borrar las hs extras automáticas?" : "¿Borrar extra?",
      text: esAuto ? "Se sacan de la liquidación de esta semana. Se pueden restaurar desde el mismo modal." : undefined,
      icon: "warning",
      showCancelButton: true,
      confirmButtonColor: "#dc3545",
      cancelButtonColor: "#6c757d",
      confirmButtonText: "Sí, borrar",
      cancelButtonText: "Cancelar",
    });
    if (!res.isConfirmed) return;
    if (esAuto) setOmitirDif(true);
    setExtras((prev) => prev.filter((_, i) => i !== idx));
  };

  const restaurarDif = () => {
    if (!extraDif) return;
    setOmitirDif(false);
    setExtras((prev) => [...sinExtraDif(prev), extraDif]);
  };

  const handleGuardar = async () => {
    await onGuardar(extras, omitirDif);
    onHide();
  };

  const neto = netoExtras(extras);

  const celdasForm = [
    <td key="fecha">
      <Form.Control size="sm" type="date" value={form.fecha} onChange={(e) => setForm((f) => ({ ...f, fecha: e.target.value }))} />
    </td>,
    <td key="efecto">
      <Form.Select size="sm" value={form.descuentaAumenta} onChange={(e) => setForm((f) => ({ ...f, descuentaAumenta: e.target.value }))}>
        <option value="aumenta">Aumenta</option>
        <option value="descuenta">Descuenta</option>
        <option value={EFECTO_VIATICOS}>Viáticos</option>
        {/* "A cuenta personal" ya no se ofrece; solo aparece al editar un extra viejo que lo tenga */}
        {form.descuentaAumenta === EFECTO_CUENTA && (
          <option value={EFECTO_CUENTA}>A cuenta personal</option>
        )}
      </Form.Select>
    </td>,
    <td key="monto">
      <CeldaMoneda value={form.monto} onChange={(v) => setForm((f) => ({ ...f, monto: v }))} />
    </td>,
    <td key="detalle">
      <Form.Control size="sm" type="text" value={form.detalle} onChange={(e) => setForm((f) => ({ ...f, detalle: e.target.value }))} />
    </td>,
    <td key="acciones">
      <div className="d-flex gap-1 justify-content-center align-items-center">
        <Button size="sm" variant="outline-success" onClick={confirmar}>✓</Button>
        <Button size="sm" variant="outline-secondary" onClick={cancelar}>✕</Button>
      </div>
    </td>,
  ];

  return (
    <Modal show={show} onHide={onHide} centered size="lg">
      <Modal.Header closeButton className="py-2">
        <Modal.Title className="mb-0">Extras - {personalNombre}</Modal.Title>
      </Modal.Header>
      <Modal.Body>
        <div className="d-flex justify-content-center align-items-center gap-1 flex-wrap mb-3" style={{ fontSize: "0.68rem" }}>
          <span className="text-muted">$/hs</span>
          <div style={{ width: 78 }}>
            <CeldaMoneda value={precioHora} onChange={setPrecioHora} textStyle={{ minHeight: 26, padding: "2px 4px", fontSize: "0.72rem" }} />
          </div>
          <span className="text-muted">Hs</span>
          <Form.Control
            size="sm"
            type="number"
            min="0"
            step="0.5"
            value={horasCalc}
            onChange={(e) => setHorasCalc(e.target.value)}
            placeholder="0"
            className="text-center"
            style={{ width: 50, fontSize: "0.72rem", padding: "2px 4px" }}
          />
          <span className="text-muted">Total</span>
          <div className="text-center" style={{ minWidth: 78, padding: "2px 4px", border: "1px solid #495057", borderRadius: 4, background: "#2b3035", color: "#ffc107", fontWeight: 600, fontSize: "0.72rem" }}>
            {pesos(totalCalc)}
          </div>
          <Button size="sm" variant="outline-primary" style={{ padding: "1px 10px", fontSize: "0.72rem" }} onClick={agregarDesdeCalc} disabled={!totalCalc || editandoIdx !== null}>Agregar</Button>
        </div>
        <div style={{ maxHeight: "65vh", overflowY: "auto" }}>
          <Table striped bordered hover size="sm" className="text-center align-middle mb-0">
            <thead className="table-dark" style={{ position: "sticky", top: 0, zIndex: 1 }}>
              <tr>
                <th>Fecha</th>
                <th>Efecto</th>
                <th>Monto</th>
                <th style={{ minWidth: 220 }}>Detalle</th>
                <th style={{ width: 130 }}>Acciones</th>
              </tr>
            </thead>
            <tbody>
              {extras.map((e, idx) =>
                editandoIdx === idx ? (
                  <tr key={idx}>{celdasForm}</tr>
                ) : (
                  <tr key={idx}>
                    <td>{e.fecha ? e.fecha.split("-").reverse().join("/") : "-"}</td>
                    <td style={{ color: efectoDe(e).color, fontWeight: 600 }}>
                      {efectoDe(e).label}
                      {e.descuentaAumenta === EFECTO_VIATICOS && (
                        <div className="text-muted" style={{ fontSize: "0.7rem", fontWeight: 400 }}>solo consulta · no suma ni resta</div>
                      )}
                      {e.descuentaAumenta === EFECTO_CUENTA && (
                        <div className="text-muted" style={{ fontSize: "0.7rem", fontWeight: 400 }}>suma al semanal · va a Cuentas personal</div>
                      )}
                    </td>
                    <td>{pesos(e.monto)}</td>
                    <td>{e.detalle || "-"}</td>
                    <td>
                      <div className="d-flex gap-1 justify-content-center align-items-center">
                        {e.auto ? (
                          <span className="text-muted" style={{ fontSize: "0.78rem", fontStyle: "italic" }}>Automático</span>
                        ) : (
                          <Button size="sm" variant="outline-warning" onClick={() => iniciarEditar(idx)} disabled={editandoIdx !== null}>Editar</Button>
                        )}
                        {e.auto !== AUTO_AUS && (
                          <Button size="sm" variant="outline-danger" onClick={() => borrar(idx)} disabled={editandoIdx !== null}>Borrar</Button>
                        )}
                      </div>
                    </td>
                  </tr>
                )
              )}
              {editandoIdx === "nuevo" && <tr>{celdasForm}</tr>}
            </tbody>
          </Table>
        </div>
        <div className="d-flex justify-content-between align-items-center mt-3">
          <div className="d-flex gap-2 align-items-center">
            <Button variant="outline-primary" size="sm" onClick={iniciarAgregar} disabled={editandoIdx !== null}>
              + Agregar
            </Button>
            {omitirDif && extraDif && (
              <Button variant="outline-info" size="sm" onClick={restaurarDif} disabled={editandoIdx !== null}>
                Restaurar {extraDif.detalle}
              </Button>
            )}
          </div>
          <span>
            Neto extras:{" "}
            <strong style={{ color: neto >= 0 ? "#198754" : "#dc3545" }}>{pesos(neto)}</strong>
          </span>
        </div>
      </Modal.Body>
      <Modal.Footer>
        {editandoIdx !== null && (
          <span className="text-warning me-auto" style={{ fontSize: "0.8rem" }}>
            Confirmá la fila con ✓ antes de guardar
          </span>
        )}
        <Button variant="outline-secondary" onClick={onHide}>Cancelar</Button>
        <AsyncButton variant="outline-success" onClick={handleGuardar} disabled={editandoIdx !== null}>Guardar</AsyncButton>
      </Modal.Footer>
    </Modal>
  );
};

const ProveedoresModal = ({ show, onHide, proveedoresGuardados, onGuardar }) => {
  const [filas, setFilas] = useState([]);
  const [filtro, setFiltro] = useState("");
  const [cargando, setCargando] = useState(false);
  const keyRef = useRef(0);

  useEffect(() => {
    if (!show) return;
    let activo = true;
    const cargar = async () => {
      setCargando(true);
      setFiltro("");
      let resumen = [];
      try {
        const data = await obtenerCuentaCorrienteProveedor();
        const movs = Array.isArray(data) ? data : [];
        const provs = unicosTexto(movs.map((m) => m.proveedor));
        resumen = provs
          .map((prov) => {
            const ms = movs.filter((m) => mismoNombre(m.proveedor, prov));
            const debito = ms.reduce((s, m) => s + (m.debito || 0), 0);
            const credito = ms.reduce((s, m) => s + (m.credito || 0), 0);
            return { proveedor: prov, deuda: debito - credito };
          })
          .filter((r) => r.deuda > 0)
          .sort((a, b) => a.proveedor.localeCompare(b.proveedor));
      } catch (e) {
        console.error("Error cargando deudas de proveedores:", e);
      }
      if (!activo) return;

      const guardados = proveedoresGuardados || [];
      const guardadosMap = {};
      guardados.forEach((g) => {
        if (g.proveedor) guardadosMap[g.proveedor.trim().toLowerCase()] = g;
      });
      // Proveedores ya pagados desde la planilla: filas históricas con datos guardados
      // (se excluyen de la deuda en vivo para no restar dos veces el pago)
      const pagadosSet = new Set(
        guardados.filter((g) => (g.marcado || 0) === 2 && g.proveedor && !g.libre).map((g) => g.proveedor.trim().toLowerCase())
      );
      const filasDeuda = resumen
        .filter((r) => !pagadosSet.has(r.proveedor.trim().toLowerCase()))
        .map((r) => {
          const g = guardadosMap[r.proveedor.trim().toLowerCase()];
          return { _k: keyRef.current++, proveedor: r.proveedor, deuda: r.deuda, pago: g?.pago || 0, observaciones: g?.observaciones || "", libre: false, seleccionado: false, marcado: g?.marcado || 0, pagoId: g?.pagoId || "" };
        });
      const enDeuda = new Set(filasDeuda.map((f) => f.proveedor.trim().toLowerCase()));
      const filasExtra = guardados
        .filter((g) => g.libre || !g.proveedor || !enDeuda.has(g.proveedor.trim().toLowerCase()))
        .map((g) => ({ _k: keyRef.current++, proveedor: g.proveedor || "", deuda: g.deuda || 0, pago: g.pago || 0, observaciones: g.observaciones || "", libre: !!g.libre, seleccionado: false, marcado: g.marcado || 0, pagoId: g.pagoId || "" }));
      setFilas([...filasDeuda, ...filasExtra]);
      setCargando(false);
    };
    cargar();
    return () => { activo = false; };
  }, [show]);

  const actualizar = (idx, campo, valor) =>
    setFilas((prev) => prev.map((f, i) => (i === idx ? { ...f, [campo]: valor } : f)));

  const agregar = () =>
    setFilas((prev) => [...prev, { _k: keyRef.current++, proveedor: "", deuda: 0, pago: 0, observaciones: "", libre: true, seleccionado: false, marcado: 0 }]);

  const mapForSave = (arr) => arr
    .filter((f) => (Number(f.pago) || 0) > 0 || f.observaciones || (f.marcado || 0) > 0 || (f.libre && (f.proveedor || Number(f.deuda) > 0)))
    .map((f) => ({
      proveedor: f.proveedor,
      deuda: Number(f.deuda) || 0,
      pago: Number(f.pago) || 0,
      observaciones: f.observaciones || "",
      libre: !!f.libre,
      marcado: f.marcado || 0,
      pagoId: f.pagoId || "",
    }));

  const persistir = (arr) => onGuardar(mapForSave(arr));

  // Para proveedores agregados manualmente (libre): solo cicla el estado visual
  // amarillo/tachado, sin registrar ni anular pagos en la cuenta corriente.
  const toggleMarcadoVisual = (idx) => {
    const siguiente = ((filas[idx]?.marcado || 0) + 1) % 3;
    const nuevas = filas.map((f, i) => (i === idx ? { ...f, marcado: siguiente } : f));
    setFilas(nuevas);
    persistir(nuevas);
  };

  const toggleMarcado = async (idx) => {
    const fila = filas[idx];
    const actual = fila?.marcado || 0;

    if (actual === 2) {
      const res = await Swal.fire({
        icon: "warning",
        title: "¿Desea anular el pago del proveedor?",
        showCancelButton: true,
        confirmButtonText: "Sí, anular",
        cancelButtonText: "Cancelar",
        confirmButtonColor: "#dc3545",
      });
      if (!res.isConfirmed) return;
      if (fila.pagoId) {
        const del = await borrarPagoProveedor(fila.pagoId);
        if (!del?.ok) {
          Swal.fire({ icon: "error", title: "Error", text: "No se pudo anular el pago en la cuenta corriente" });
          return;
        }
      }
      const nuevas = filas.map((f, i) => (i === idx ? { ...f, marcado: 0, pago: 0, pagoId: "" } : f));
      setFilas(nuevas);
      persistir(nuevas);
      return;
    }

    const siguiente = (actual + 1) % 3;

    if (siguiente === 2) {
      if ((Number(fila?.pago) || 0) === 0) {
        Swal.fire({ position: "center", icon: "info", title: "El pago del proveedor está en cero", showConfirmButton: false, timer: 1800, timerProgressBar: true });
        return;
      }
      // Feedback inmediato: tachar al instante mientras se registra el pago
      setFilas(filas.map((f, i) => (i === idx ? { ...f, marcado: 2 } : f)));
      const hoy = new Date().toLocaleDateString("en-CA");
      const resp = await crearPagoEfectivoProveedor({ proveedor: fila.proveedor, monto: Number(fila.pago) || 0, fecha: hoy });
      if (!resp?.ok) {
        const data = await resp?.json().catch(() => null);
        setFilas(filas.map((f, i) => (i === idx ? { ...f, marcado: 1 } : f)));
        Swal.fire({ icon: "error", title: "Error", text: data?.msg || "No se pudo registrar el pago en la cuenta corriente" });
        return;
      }
      const data = await resp.json();
      const pagoId = data?.pago?._id || "";
      const nuevas = filas.map((f, i) => (i === idx ? { ...f, marcado: 2, pagoId } : f));
      setFilas(nuevas);
      persistir(nuevas);
      Swal.fire({ position: "center", icon: "success", title: "Pago de proveedor realizado", showConfirmButton: false, timer: 1800, timerProgressBar: true });
      return;
    }

    const nuevas = filas.map((f, i) => (i === idx ? { ...f, marcado: siguiente } : f));
    setFilas(nuevas);
    persistir(nuevas);
  };

  const borrar = async (idx) => {
    const fila = filas[idx];
    if (fila?.pagoId) {
      const del = await borrarPagoProveedor(fila.pagoId);
      if (!del?.ok) {
        Swal.fire({ icon: "error", title: "Error", text: "No se pudo anular el pago en la cuenta corriente" });
        return;
      }
    }
    const nuevas = filas.filter((_, i) => i !== idx);
    setFilas(nuevas);
    persistir(nuevas);
    Swal.fire({
      position: "center",
      icon: "success",
      title: `Se quitó ${fila?.proveedor || "la fila"} de la planilla`,
      showConfirmButton: false,
      timer: 2000,
      timerProgressBar: true,
    });
  };

  const handleGuardar = async () => {
    await persistir(filas);
    onHide();
  };

  const toggleSel = (idx) =>
    setFilas((prev) => prev.map((f, i) => (i === idx ? { ...f, seleccionado: !f.seleccionado } : f)));

  const totalDeuda = filas.reduce((s, f) => s + (Number(f.deuda) || 0), 0);
  const totalPago = filas.reduce((s, f) => s + (Number(f.pago) || 0), 0);
  const totalSaldo = totalDeuda - totalPago;
  const sumaSeleccion = filas.filter((f) => f.seleccionado).reduce((s, f) => s + (Number(f.pago) || 0), 0);

  const filasVisibles = filas
    .map((f, idx) => ({ f, idx }))
    .filter(({ f }) => f.libre || !filtro || f.proveedor.toLowerCase().includes(filtro.toLowerCase()));

  return (
    <Modal show={show} onHide={onHide} centered size="xl">
      <Modal.Header closeButton>
        <div className="d-flex align-items-center w-100" style={{ marginRight: 32 }}>
          <Modal.Title className="flex-shrink-0">Gastos Proveedores</Modal.Title>
          <div className="flex-grow-1 d-flex justify-content-center">
            <Form.Control
              size="sm"
              type="search"
              placeholder="Buscar proveedor..."
              value={filtro}
              onChange={(e) => setFiltro(e.target.value)}
              style={{ maxWidth: 260 }}
            />
          </div>
        </div>
      </Modal.Header>
      <Modal.Body>
        {cargando ? (
          <Spinner animation="border" className="d-block mx-auto my-5" />
        ) : (
          <>
            <div style={{ display: "grid", gridTemplateColumns: "1fr auto 1fr", alignItems: "center" }} className="mb-2">
              <Button variant="outline-primary" size="sm" onClick={agregar} style={{ justifySelf: "start" }}>+ Agregar fila</Button>
              <div className="d-flex align-items-center gap-2">
                <span className="text-muted" style={{ fontSize: "0.85rem" }}>Total a Pagar</span>
                <div style={{ minWidth: 130, padding: "4px 12px", border: "1px solid #495057", borderRadius: 4, background: "#2b3035", color: "#ffc107", fontWeight: 400, textAlign: "center", fontSize: "0.95rem" }}>
                  {pesos(totalPago)}
                </div>
              </div>
              <div className="d-flex align-items-center gap-2" style={{ justifySelf: "end" }}>
                <span className="text-muted" style={{ fontSize: "0.85rem" }}>Suma</span>
                <div style={{ minWidth: 130, padding: "4px 12px", border: "1px solid #495057", borderRadius: 4, background: "#2b3035", color: "#ffc107", textAlign: "center", fontSize: "0.95rem" }}>
                  {pesos(sumaSeleccion)}
                </div>
              </div>
            </div>
            <div style={{ overflowX: "auto", overflowY: "auto", maxHeight: "60vh" }}>
              <Table striped bordered hover size="sm" className="text-center align-middle mb-0">
                <thead className="table-dark" style={{ position: "sticky", top: 0, zIndex: 1 }}>
                  <tr>
                    <th className="fw-normal" style={{ width: 32 }}></th>
                    <th className="fw-normal" style={{ minWidth: 200 }}>Proveedor</th>
                    <th className="fw-normal" style={{ minWidth: 120 }}>Deuda</th>
                    <th className="fw-normal" style={{ minWidth: 120 }}>Pago</th>
                    <th className="fw-normal" style={{ minWidth: 120 }}>Saldo</th>
                    <th className="fw-normal" style={{ minWidth: 200 }}>Observaciones</th>
                    <th className="fw-normal" style={{ width: 50 }}></th>
                  </tr>
                </thead>
                <tbody>
                  {filasVisibles.map(({ f, idx }) => {
                    const saldo = (Number(f.deuda) || 0) - (Number(f.pago) || 0);
                    return (
                      <tr key={f._k}>
                        <td className="text-center">
                          <span
                            onClick={() => toggleSel(idx)}
                            style={{ cursor: "pointer", fontSize: 18, color: f.seleccionado ? "#dc3545" : "#495057", userSelect: "none", lineHeight: 1 }}
                          >●</span>
                        </td>
                        <td className="text-start">
                          {f.libre ? (
                            <div className="d-flex align-items-center gap-2">
                              <span
                                onClick={() => toggleMarcadoVisual(idx)}
                                title="Marcar"
                                style={{ cursor: "pointer", fontSize: 16, lineHeight: 1, userSelect: "none", color: f.marcado === 1 ? "#ffc107" : f.marcado === 2 ? "#dc3545" : "#adb5bd" }}
                              >{f.marcado === 2 ? "✓" : "●"}</span>
                              <div style={{ position: "relative", flex: 1 }}>
                                <Form.Control
                                  size="sm"
                                  type="text"
                                  value={f.proveedor}
                                  placeholder="Proveedor..."
                                  onChange={(e) => actualizar(idx, "proveedor", e.target.value)}
                                  onKeyDown={(e) => { if (e.key === "Enter") e.target.blur(); }}
                                  style={{ color: f.marcado === 1 ? "#ffc107" : undefined }}
                                />
                                {f.marcado === 2 && (
                                  <span style={{ position: "absolute", left: 0, right: 0, top: "50%", height: "1.5px", background: "#ffc107", pointerEvents: "none" }} />
                                )}
                              </div>
                            </div>
                          ) : (
                            <span
                              onClick={() => toggleMarcado(idx)}
                              style={{ cursor: "pointer", userSelect: "none", color: f.marcado === 1 ? "#ffc107" : "#dee2e6", position: "relative", display: "inline-block" }}
                            >
                              {f.proveedor}
                              {f.marcado === 2 && (
                                <span style={{ position: "absolute", left: 0, right: 0, top: "50%", height: "1.5px", background: "#ffc107", pointerEvents: "none" }} />
                              )}
                            </span>
                          )}
                        </td>
                        <td>
                          {f.libre ? (
                            <CeldaMoneda value={f.deuda} onChange={(v) => actualizar(idx, "deuda", v)} />
                          ) : (
                            pesos(f.deuda || 0)
                          )}
                        </td>
                        <td><CeldaMoneda value={f.pago || 0} onChange={(v) => actualizar(idx, "pago", v)} defaultValue={Number(f.deuda) || 0} disabled={f.marcado === 2} /></td>
                        <td style={{ color: saldo > 0 ? "#ffc107" : saldo < 0 ? "#dc3545" : "#198754" }}>
                          {pesos(saldo)}
                        </td>
                        <td>
                          <Form.Control size="sm" type="text" value={f.observaciones} onChange={(e) => actualizar(idx, "observaciones", e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") e.target.blur(); }} />
                        </td>
                        <td>
                          <span
                            onClick={() => borrar(idx)}
                            style={{ cursor: "pointer", color: "#dc3545", fontWeight: 900, fontSize: 16, userSelect: "none" }}
                          >✕</span>
                        </td>
                      </tr>
                    );
                  })}
                  {filasVisibles.length === 0 && (
                    <tr><td colSpan={7} className="text-muted py-3">Sin proveedores con deuda.</td></tr>
                  )}
                </tbody>
                <tfoot>
                  <tr className="table-dark" style={{ borderTop: "2px solid #ffc107" }}>
                    <td />
                    <td className="text-start">Total</td>
                    <td>{pesos(totalDeuda)}</td>
                    <td>{pesos(totalPago)}</td>
                    <td style={{ color: totalSaldo > 0 ? "#ffc107" : totalSaldo < 0 ? "#dc3545" : "#198754" }}>{pesos(totalSaldo)}</td>
                    <td />
                    <td />
                  </tr>
                </tfoot>
              </Table>
            </div>
          </>
        )}
      </Modal.Body>
      <Modal.Footer>
        <Button variant="outline-secondary" onClick={onHide}>Cancelar</Button>
        <AsyncButton variant="outline-success" onClick={handleGuardar}>Guardar</AsyncButton>
      </Modal.Footer>
    </Modal>
  );
};

const GastosSemanales = () => {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [lunes, setLunes] = useState(() => {
    const semana = searchParams.get("semana");
    if (semana) {
      const [y, m, d] = semana.split("-").map(Number);
      return getMonday(new Date(y, m - 1, d));
    }
    return getMonday(new Date());
  });
  const [loading, setLoading] = useState(true);
  const [registros, setRegistros] = useState([]);
  const [nombresPersonal, setNombresPersonal] = useState(new Set());
  const [asistenciaSemana, setAsistenciaSemana] = useState([]);
  const [verPersonal, setVerPersonal] = useState(null);
  const [verExtras, setVerExtras] = useState(null);
  const [verProveedores, setVerProveedores] = useState(false);
  const [proveedoresGuardados, setProveedoresGuardados] = useState([]);
  const modificado = useRef(false);
  const autoSaveTimer = useRef(null);

  const semanaKey = toKey(lunes);
  // Fecha con la que se sella la fila automática de diferencia horaria (la misma
  // que usa cargarSemana al generarla).
  const sabadoSemana = new Date(lunes);
  sabadoSemana.setDate(sabadoSemana.getDate() + 5);
  const sabadoSemanaKey = toKey(sabadoSemana);
  const domingo = new Date(lunes);
  domingo.setDate(domingo.getDate() + 6);
  const labelSemana = `${formatFecha(lunes)} al ${formatFecha(domingo)}/${domingo.getFullYear()}`;

  const cargarSemana = useCallback(async (fechaLunes) => {
    setLoading(true);
    const key = toKey(fechaLunes);

    // Lunes a domingo. El domingo solo cuenta para quien trabaja 5 días (es su
    // día libre: lo que trabaje se paga todo como extra).
    const diasSemana = Array.from({ length: 7 }, (_, i) => {
      const d = new Date(fechaLunes);
      d.setDate(d.getDate() + i);
      return d;
    });

    const desdeKey = toKey(diasSemana[0]);
    const hastaKey = toKey(diasSemana[diasSemana.length - 1]);

    const [resP, resG, resA] = await Promise.all([
      listarPersonal(),
      obtenerGastoSemanalPorSemana(key),
      listarAsistenciaRango(desdeKey, hastaKey),
    ]);

    const [personal, gastoDoc, asistenciaArr] = await Promise.all([
      resP?.ok ? resP.json() : Promise.resolve([]),
      resG?.ok ? resG.json() : Promise.resolve(null),
      resA?.ok ? resA.json() : Promise.resolve([]),
    ]);

    // Reconstruye el array por día (uno por jornada, null si no hay registro)
    // para conservar el acceso por índice que usa el resto del componente.
    const asistenciaPorFecha = {};
    (asistenciaArr || []).forEach((d) => { if (d?.fecha) asistenciaPorFecha[d.fecha] = d; });
    const asistenciaDocs = diasSemana.map((d) => asistenciaPorFecha[toKey(d)] || null);

    const sabado = new Date(fechaLunes);
    sabado.setDate(sabado.getDate() + 5);
    const sabadoKey = toKey(sabado);
    const lunesKey = toKey(fechaLunes);
    // Fecha de alta del legajo ("YYYY-MM-DD"). `fechaAlta` es el campo que carga
    // el backend al crear; `createdAt` es el respaldo para altas viejas.
    const altaKey = (p) => p.fechaAlta || (p.createdAt ? String(p.createdAt).slice(0, 10) : "");
    const personalVisible = personal.filter((p) => {
      if (altaKey(p) > sabadoKey) {
        return false;
      }
      if (p.activo === false && p.fechaDesactivado && p.fechaDesactivado < lunesKey) {
        return false;
      }
      return true;
    });
    const nombresPersonalDB = new Set(personalVisible.map((p) => normNombre(p.nombre)));

    const jornalMap = {};
    const cantJornalesMap = {};
    personalVisible.forEach((p) => {
      const vigente = semanalVigente(p.semanal, sabadoKey);
      const semanal = vigente ? vigente.valor : 0;
      const cant = vigente ? Number(vigente.cantJornales || 0) : 0;
      jornalMap[normNombre(p.nombre)] = cant > 0 ? semanal / cant : 0;
      cantJornalesMap[normNombre(p.nombre)] = cant;
    });

    // Quien trabaja 5 días tiene libres sábado y domingo: esos días no hay
    // ausentismo; las horas que trabaje se pagan todas como extra (o van a
    // compensar). El valor hora sigue saliendo de su cantJornales del alta.
    const diaLibre = (nombre, d) => esDiaLibre(cantJornalesMap[normNombre(nombre)] || 0, d);
    // Día que no forma parte de la jornada de la persona: su día libre, o el
    // domingo para cualquiera.
    const fueraDeJornada = (nombre, d) => d.getDay() === 0 || diaLibre(nombre, d);

    // Alta a mitad de semana: los días anteriores a la fecha de alta no se pagan,
    // así el "A Pagar" sale proporcional a los días efectivamente trabajados.
    const fechaAltaMap = {};
    personalVisible.forEach((p) => {
      const alta = altaKey(p);
      // Solo interesa cuando el alta cae dentro de la semana que se está viendo.
      if (alta && alta > lunesKey) fechaAltaMap[normNombre(p.nombre)] = alta;
    });
    const esAnteriorAlAlta = (nombre, dKey) => {
      const alta = fechaAltaMap[normNombre(nombre)];
      return !!alta && dKey < alta;
    };

    const ausenciasMap = {};
    const tieneRegistro = new Set(); // `${normNombre}|${dKey}` con registro de asistencia
    // Ausencia ya computada por persona y día, para poder completarla después
    // (altas / bajas) sin contar dos veces el mismo día.
    const ausenciaDia = {};
    const sumarAusencia = (k, dKey, cantidad) => {
      if (cantidad <= 0) return;
      ausenciasMap[k] = (ausenciasMap[k] || 0) + cantidad;
      ausenciaDia[`${k}|${dKey}`] = (ausenciaDia[`${k}|${dKey}`] || 0) + cantidad;
    };
    diasSemana.forEach((d, idx) => {
      const esSabado = d.getDay() === 6;
      const doc = asistenciaDocs[idx];
      if (!doc?.registros) return;
      const dKey = toKey(d);
      doc.registros.forEach((r) => {
        if (!r.personal) return;
        // El domingo de quien no trabaja 5 días no se computa para nada.
        if (d.getDay() === 0 && !diaLibre(r.personal, d)) return;
        const k = normNombre(r.personal);
        tieneRegistro.add(`${k}|${dKey}`);
        if (fueraDeJornada(r.personal, d)) return; // día libre: no hay ausentismo
        if (!ausenciasMap[k]) ausenciasMap[k] = 0;
        // Ausente con "Compensar": va al banco de horas, no se descuenta.
        if (r.ausente && !r.compensar) sumarAusencia(k, dKey, esSabado ? 0.5 : 1);
        if (r.mediaFalta) sumarAusencia(k, dKey, 0.5);
      });
    });

    // Inactivos: los días SIN registro desde su fecha de desactivación cuentan
    // como falta (sábado 0.5, resto 1), así no se les paga días que no trabajaron.
    diasSemana.forEach((d) => {
      const esSabado = d.getDay() === 6;
      const dKey = toKey(d);
      personalVisible.forEach((p) => {
        if (p.activo === false && p.fechaDesactivado && dKey >= p.fechaDesactivado) {
          const k = normNombre(p.nombre);
          if (fueraDeJornada(p.nombre, d)) return; // día libre
          if (!tieneRegistro.has(`${k}|${dKey}`)) {
            sumarAusencia(k, dKey, esSabado ? 0.5 : 1);
          }
        }
      });
    });

    // Altas a mitad de semana: los días anteriores a la fecha de alta se computan
    // como falta completa, así "A Pagar" queda proporcional a los días trabajados
    // (no se paga la semana entera a quien recién entró).
    diasSemana.forEach((d) => {
      const esSabado = d.getDay() === 6;
      const dKey = toKey(d);
      personalVisible.forEach((p) => {
        if (!esAnteriorAlAlta(p.nombre, dKey)) return;
        const k = normNombre(p.nombre);
        if (fueraDeJornada(p.nombre, d)) return; // día libre
        const completo = esSabado ? 0.5 : 1;
        sumarAusencia(k, dKey, completo - (ausenciaDia[`${k}|${dKey}`] || 0));
      });
    });

    // Suma de la Dif. horaria de la semana (jornada esperada - jornada real) por
    // persona. No aplica a los días ausente/media falta (eso ya lo descuenta el
    // ausentismo). Zamorano se computa igual que el resto, con su jornada propia.
    const difMinsMap = {};
    diasSemana.forEach((d, idx) => {
      const doc = asistenciaDocs[idx];
      if (!doc?.registros) return;
      const esSabado = d.getDay() === 6;
      const dKey = toKey(d);
      doc.registros.forEach((r) => {
        if (!r.personal || r.ausente || r.mediaFalta) return;
        if (r.compensar) return; // va a Horas compensadas: no se paga ni se descuenta
        // Día libre (desde DIA_LIBRE_PAGO_DESDE): todo lo trabajado es extra.
        const libre = fueraDeJornada(r.personal, d);
        if (libre && !(diaLibre(r.personal, d) && pagaDiaLibre(d))) return;
        if (esAnteriorAlAlta(r.personal, dKey)) return; // aún no estaba dado de alta
        const dm = difMinDia(r.entra, r.sale, esSabado, r.personal, libre);
        if (dm == null) return;
        const k = normNombre(r.personal);
        difMinsMap[k] = (difMinsMap[k] || 0) + dm;
      });
    });

    // Map normKey -> nombre original, así una misma persona escrita distinto
    // (acentos/espacios/mayúsculas) entre días no genera filas repetidas.
    const nombresEnAsistencia = new Map();
    asistenciaDocs.forEach((doc) => {
      if (!doc?.registros) return;
      doc.registros.forEach((r) => {
        if (!r.personal) return;
        const k = normNombre(r.personal);
        if (!nombresEnAsistencia.has(k)) nombresEnAsistencia.set(k, r.personal.trim());
      });
    });
    // Solo los nombres que NO están en el legajo (los sueltos que se tipean en
    // la planilla). Se compara contra todo el personal, no contra el visible:
    // si no, el que está dado de baja antes de esta semana volvía a entrar por
    // acá, porque sus filas de asistencia siguen guardadas en los días viejos.
    const nombresTodoPersonal = new Set(personal.map((p) => normNombre(p.nombre)));
    const soloEnAsistencia = Array.from(nombresEnAsistencia.entries())
      .filter(([k]) => !nombresTodoPersonal.has(k))
      .map(([, nombre]) => nombre);

    setNombresPersonal(nombresPersonalDB);

    const calcAusentismo = (nombre) => {
      const key = normNombre(nombre);
      const jornal = jornalMap[key] || 0;
      const ausencias = ausenciasMap[key] || 0;
      return Math.round(ausencias * jornal);
    };
    // Detalle por día del ausentismo ([{fecha, cantidad}]), para listarlo en Extras.
    const calcAusDias = (nombre) => {
      const k = normNombre(nombre);
      return diasSemana
        .map((d) => ({ fecha: toKey(d), cantidad: ausenciaDia[`${k}|${toKey(d)}`] || 0 }))
        .filter((x) => x.cantidad > 0);
    };

    const filaDePersonal = (p) => {
      const semanal = semanalVigente(p.semanal, sabadoKey)?.valor || 0;
      const k = normNombre(p.nombre);
      const base = { personal: p.nombre, semanal, ausentismo: calcAusentismo(p.nombre), ausDias: calcAusDias(p.nombre), extras: [], observaciones: "", pagado: 0, marcado: 0, seleccionado: false, difMin: difMinsMap[k] || 0, cantJornales: cantJornalesMap[k] || 0, fechaAlta: fechaAltaMap[k] || "" };
      base.extras = conExtraDif({ ...base, extras: conExtraAus(base, sabadoKey) }, sabadoKey);
      return base;
    };
    const filaSoloAsistencia = (nombre) => {
      const k = normNombre(nombre);
      const base = { personal: nombre, semanal: 0, ausentismo: calcAusentismo(nombre), ausDias: calcAusDias(nombre), extras: [], observaciones: "", pagado: 0, marcado: 0, seleccionado: false, difMin: difMinsMap[k] || 0, cantJornales: cantJornalesMap[k] || 0, fechaAlta: fechaAltaMap[k] || "" };
      base.extras = conExtraDif({ ...base, extras: conExtraAus(base, sabadoKey) }, sabadoKey);
      return base;
    };

    // Valor vigente en la semana vista (no el último cargado): así una semana ya
    // guardada, al recalcularse, toma el semanal que correspondía a esa fecha.
    const semanalActualMap = {};
    personalVisible.forEach((p) => {
      const vigente = semanalVigente(p.semanal, sabadoKey);
      semanalActualMap[normNombre(p.nombre)] = vigente ? vigente.valor : null;
    });

    // Elimina filas repetidas de la misma persona (por nombre normalizado),
    // conservando la primera (las guardadas con datos van primero).
    const dedupPorNombre = (arr) => {
      const vistos = new Set();
      return arr.filter((r) => {
        const k = normNombre(r.personal);
        if (!k || vistos.has(k)) return false;
        vistos.add(k);
        return true;
      });
    };

    // Solo se lista quien tiene al menos un día de asistencia cargado en la
    // semana. El que no aparece en ninguna planilla no va a la liquidación.
    const tieneAlgunaAsistencia = (nombre) => {
      const k = normNombre(nombre);
      return Array.from(tieneRegistro).some((x) => x.startsWith(`${k}|`));
    };

    // Excepción para las filas ya guardadas: si tienen algo cargado a mano no se
    // sacan aunque falte la asistencia, porque el autoguardado escribe esta
    // misma lista y se perderían los datos.
    const tieneDatosCargados = (r) => {
      const extrasManuales = (r.extras || []).filter((e) => e.auto !== AUTO_DIF && e.auto !== AUTO_AUS);
      return extrasManuales.length > 0 || r.pagado > 0 || !!r.observaciones;
    };

    // Está en el legajo pero esta semana no le toca: de baja antes del lunes, o
    // dado de alta después del sábado. Sus filas de asistencia viejas no lo
    // devuelven a la lista.
    const fueraDeLaSemana = (nombre) => {
      const k = normNombre(nombre);
      return nombresTodoPersonal.has(k) && !nombresPersonalDB.has(k);
    };

    if (gastoDoc?.registros?.length) {
      const existentes = gastoDoc.registros.map((r) => {
        const semanalActual = semanalActualMap[normNombre(r.personal)];
        const k = normNombre(r.personal);
        // Fila agregada a mano ("+ Agregar personal") de alguien que no está en
        // el legajo: no hay jornal para calcular el ausentismo, se respeta el
        // que se cargó a mano.
        const manualSinLegajo = r.nuevo && !nombresTodoPersonal.has(k);
        let extras = normalizarExtras(r.extras);
        // Fila manual sin legajo con ausentismo cargado a mano en la vieja
        // columna: pasa a ser un extra "Descuenta" común (editable) y el campo
        // queda en 0, así no se pierde el descuento.
        if (manualSinLegajo && Number(r.ausentismo) > 0) {
          extras = [{ fecha: sabadoKey, descuentaAumenta: "descuenta", monto: Number(r.ausentismo), detalle: "Ausentismo" }, ...extras];
        }
        const fila = {
          ...r,
          extras,
          semanal: semanalActual !== null && semanalActual !== undefined ? semanalActual : r.semanal,
          ausentismo: manualSinLegajo ? 0 : calcAusentismo(r.personal),
          ausDias: manualSinLegajo ? [] : calcAusDias(r.personal),
          difMin: difMinsMap[k] || 0,
          cantJornales: cantJornalesMap[k] || 0,
          fechaAlta: fechaAltaMap[k] || "",
        };
        // Las filas manuales sin legajo no tienen ausentismo automático.
        if (!manualSinLegajo) fila.extras = conExtraAus(fila, sabadoKey);
        fila.extras = conExtraDif(fila, sabadoKey);
        return fila;
      });

      const existentesFiltrados = existentes.filter((r) => {
        // Lo agregado a mano con "+ Agregar personal" se conserva siempre: no
        // tiene asistencia, y si se filtrara el autoguardado lo borraría.
        if (r.nuevo && normNombre(r.personal)) return true;
        // Al que no le toca la semana solo se lo conserva si tiene algo cargado
        // a mano, para no borrar de la base lo que alguien ya escribió.
        if (fueraDeLaSemana(r.personal)) return tieneDatosCargados(r);
        return tieneAlgunaAsistencia(r.personal) || tieneDatosCargados(r);
      });

      const nombresExistentes = new Set(existentesFiltrados.map((r) => normNombre(r.personal)));
      const nuevosDePersonal = personalVisible
        .filter((p) => !nombresExistentes.has(normNombre(p.nombre)))
        .filter((p) => tieneAlgunaAsistencia(p.nombre))
        .map(filaDePersonal);
      const nuevosDeAsistencia = soloEnAsistencia
        .filter((n) => !nombresExistentes.has(normNombre(n)))
        .map(filaSoloAsistencia);
      setRegistros(
        ordenarPersonal(
          dedupPorNombre([...existentesFiltrados, ...nuevosDePersonal, ...nuevosDeAsistencia])
        )
      );
    } else {
      const filasPersonal = personalVisible
        .filter((p) => tieneAlgunaAsistencia(p.nombre))
        .map(filaDePersonal);
      const filasAsistencia = soloEnAsistencia.map(filaSoloAsistencia);
      setRegistros(ordenarPersonal(dedupPorNombre([...filasPersonal, ...filasAsistencia])));
    }
    setAsistenciaSemana(asistenciaDocs);
    setProveedoresGuardados(gastoDoc?.proveedores || []);
    modificado.current = false;
    setLoading(false);
  }, []);

  useEffect(() => {
    cargarSemana(lunes);
  }, [lunes, cargarSemana]);

  const actualizar = (idx, campo, valor) => {
    modificado.current = true;
    setRegistros((prev) =>
      prev.map((r, i) => (i === idx ? { ...r, [campo]: valor } : r))
    );
  };

  const actualizarYGuardar = (idx, campo, valor) => {
    const nuevos = registros.map((r, i) => (i === idx ? { ...r, [campo]: valor } : r));
    setRegistros(nuevos);
    guardarGastoSemanal(semanaKey, nuevos);
  };

  useEffect(() => {
    if (!modificado.current || loading) return;
    clearTimeout(autoSaveTimer.current);
    autoSaveTimer.current = setTimeout(async () => {
      await guardarGastoSemanal(semanaKey, registros);
      modificado.current = false;
    }, 2000);
    return () => clearTimeout(autoSaveTimer.current);
  }, [registros, loading, semanaKey]);

  const estiloFlecha = { width: 34, height: 34 };

  // Flechas ‹ ›: antes de cambiar de semana se guarda lo pendiente de la actual
  // (si no, el autoguardado se cancela y se pierde). La semana queda en la URL.
  const cambiarSemana = async (delta) => {
    clearTimeout(autoSaveTimer.current);
    if (modificado.current) {
      await guardarGastoSemanal(semanaKey, registros);
      modificado.current = false;
    }
    const nuevo = new Date(lunes);
    nuevo.setDate(nuevo.getDate() + delta * 7);
    setLunes(nuevo);
    setSearchParams({ semana: toKey(nuevo) }, { replace: true });
  };

  // Guardado manual: no espera los 2 s del autoguardado (que se cancela para no
  // escribir dos veces).
  const guardarAhora = async () => {
    clearTimeout(autoSaveTimer.current);
    const resp = await guardarGastoSemanal(semanaKey, registros);
    if (!resp?.ok) {
      Swal.fire({ icon: "error", title: "Error", text: "No se pudieron guardar los cambios" });
      return;
    }
    modificado.current = false;
    Swal.fire({ position: "center", icon: "success", title: "Cambios guardados", showConfirmButton: false, timer: 1500, timerProgressBar: true });
  };

  const totalSemanal = registros.reduce((s, r) => s + (Number(r.semanal) || 0), 0);
  const totalExtrasNeto = registros.reduce((s, r) => s + netoExtras(r.extras), 0);
  const totalPagar = registros.reduce((s, r) => s + calcularPagar(r), 0);
  const totalPagado = registros.reduce((s, r) => s + (Number(r.pagado) || 0), 0);
  const totalDeuda = totalPagar - totalPagado;

  // Click en el nombre: normal → amarillo → tachado (pagado) → normal. Al
  // tacharlo, Pagado pasa a ser el total a pagar (aunque ya tuviera un monto
  // parcial cargado, que se guarda en pagadoPrevio). Al destacharlo se le saca
  // ese total y Pagado vuelve a lo que tenía antes (0 si no había nada).
  const ciclarMarcado = (idx) => {
    const nuevos = registros.map((r, i) => {
      if (i !== idx) return r;
      const marcado = ((r.marcado || 0) + 1) % 3;
      if (marcado === 2) return { ...r, marcado, pagadoPrevio: Number(r.pagado) || 0, pagado: calcularPagar(r) };
      if (r.marcado === 2) return { ...r, marcado, pagado: Number(r.pagadoPrevio) || 0, pagadoPrevio: 0 };
      return { ...r, marcado };
    });
    setRegistros(nuevos);
    guardarGastoSemanal(semanaKey, nuevos);
  };
  const totalProveedores = proveedoresGuardados.reduce((s, p) => s + (Number(p.pago) || 0), 0);
  const totalGeneral = totalPagar + totalProveedores;
  // Suma de las filas marcadas con el punto rojo de la primera columna.
  const sumaSeleccion = registros
    .filter((r) => r.seleccionado)
    .reduce((s, r) => s + calcularPagar(r), 0);

  const exportarExcel = () => {
    const titulo = `Gastos Semanales - ${labelSemana}`;
    const headers = ["Personal", "Semanal Teórico", "Extras", "A Pagar", "Pagado", "Deuda", "Observaciones"];
    const cols = "ABCDEFG";
    const moneda = { numFmt: '"$ "#,##0;-"$ "#,##0' };
    const bordeFino = { style: "thin", color: { rgb: "BFBFBF" } };
    const borde = { top: bordeFino, bottom: bordeFino, left: bordeFino, right: bordeFino };
    const cebraA = "FFFFFF";
    const cebraB = "F2F2F2";
    const estCentro = { alignment: { horizontal: "center", vertical: "center" }, border: borde };
    const estIzq = { alignment: { horizontal: "left", vertical: "center" }, border: borde };
    const estHeader = { font: { bold: true, color: { rgb: "FFFFFF" } }, fill: { fgColor: { rgb: "222222" } }, alignment: { horizontal: "center", vertical: "center" }, border: borde };
    const estTitulo = { font: { bold: true, sz: 13 }, alignment: { horizontal: "left", vertical: "center" } };
    const estTotal = { font: { bold: true, color: { rgb: "FFFFFF" } }, fill: { fgColor: { rgb: "222222" } }, alignment: { horizontal: "center", vertical: "center" }, numFmt: '"$ "#,##0;-"$ "#,##0', border: borde };
    const fillFila = (rowIdx) => ({ fill: { fgColor: { rgb: rowIdx % 2 === 0 ? cebraA : cebraB } } });

    const wb = XLSXStyle.utils.book_new();
    const ws = {};

    const hoy = new Date();
    const fechaSerial = Math.round((Date.UTC(hoy.getFullYear(), hoy.getMonth(), hoy.getDate()) - Date.UTC(1899, 11, 30)) / 86400000);

    ws["A1"] = { v: titulo, t: "s", s: estTitulo };
    ws["A2"] = { v: fechaSerial, t: "n", s: { ...estTitulo, numFmt: "DD/MM/YYYY" } };
    ws["A3"] = { v: "", t: "s" };
    headers.forEach((h, i) => { ws[`${cols[i]}4`] = { v: h, t: "s", s: estHeader }; });

    registros.forEach((r, rowIdx) => {
      const row = rowIdx + 5;
      const cebra = fillFila(rowIdx);
      ws[`A${row}`] = { v: r.personal || "", t: "s", s: { ...estIzq, ...cebra } };
      ws[`B${row}`] = { v: Number(r.semanal) || 0, t: "n", s: { ...estCentro, ...moneda, ...cebra } };
      ws[`C${row}`] = { v: netoExtras(r.extras), t: "n", s: { ...estCentro, ...moneda, ...cebra } };
      ws[`D${row}`] = { v: calcularPagar(r), t: "n", s: { ...estCentro, ...moneda, ...cebra } };
      ws[`E${row}`] = { v: Number(r.pagado) || 0, t: "n", s: { ...estCentro, ...moneda, ...cebra } };
      ws[`F${row}`] = { v: calcularDeuda(r), t: "n", s: { ...estCentro, ...moneda, ...cebra } };
      ws[`G${row}`] = { v: r.observaciones || "", t: "s", s: { ...estCentro, ...cebra } };
    });

    const totalRow = registros.length + 5;
    ws[`A${totalRow}`] = { v: "Total", t: "s", s: estTotal };
    ws[`B${totalRow}`] = { v: totalSemanal, t: "n", s: { ...estTotal, ...moneda } };
    ws[`C${totalRow}`] = { v: totalExtrasNeto, t: "n", s: { ...estTotal, ...moneda } };
    ws[`D${totalRow}`] = { v: totalPagar, t: "n", s: { ...estTotal, ...moneda } };
    ws[`E${totalRow}`] = { v: totalPagado, t: "n", s: { ...estTotal, ...moneda } };
    ws[`F${totalRow}`] = { v: totalDeuda, t: "n", s: { ...estTotal, ...moneda } };
    ws[`G${totalRow}`] = { v: "", t: "s", s: estTotal };

    ws["!ref"] = `A1:G${Math.max(totalRow, 4)}`;
    ws["!cols"] = [{ wch: 24 }, { wch: 16 }, { wch: 14 }, { wch: 14 }, { wch: 14 }, { wch: 14 }, { wch: 28 }];

    XLSXStyle.utils.book_append_sheet(wb, ws, "Gastos Semanales");
    XLSXStyle.writeFile(wb, `GastosSemanales_${semanaKey}.xlsx`);
  };

  return (
    <div className="container mt-4 w-75">
      <div className="d-flex justify-content-between align-items-center mb-3">
        <h2 className="d-flex align-items-center gap-2 mb-0">
          Gastos Semanales
          <AsyncButton variant="link" className="p-0 border border-secondary rounded text-warning d-inline-flex align-items-center justify-content-center" style={estiloFlecha} onClick={() => cambiarSemana(-1)} disabled={loading} title="Semana anterior">
            <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M12.5 4 6.5 10l6 6" /></svg>
          </AsyncButton>
          <small className="text-muted" style={{ fontSize: "1rem", fontWeight: 400 }}>{labelSemana}</small>
          <AsyncButton variant="link" className="p-0 border border-secondary rounded text-warning d-inline-flex align-items-center justify-content-center" style={estiloFlecha} onClick={() => cambiarSemana(1)} disabled={loading} title="Semana siguiente">
            <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M7.5 4l6 6-6 6" /></svg>
          </AsyncButton>
        </h2>
        <div className="d-flex gap-2">
          <AsyncButton variant="outline-success" onClick={guardarAhora} disabled={loading}>Guardar</AsyncButton>
          <Button variant="outline-light" onClick={exportarExcel}>Excel</Button>
          <Button variant="outline-primary" onClick={() => navigate("/personal/asistencia")}>Asistencia</Button>
        </div>
      </div>

      {loading ? (
        <Spinner animation="border" className="d-block mx-auto my-5" />
      ) : (
        <>
          {/* Izquierda: los totales de la semana y los botones. Derecha, detrás
              de una línea fina: los dos números que dependen de las filas
              marcadas con el punto verde. */}
          <div className="d-flex align-items-stretch gap-3 mb-2">
            <div className="flex-grow-1">
              <div className="d-flex justify-content-center align-items-center gap-4 mb-3 flex-wrap">
                {[
                  { key: "personal", label: "Total Personal:", valor: totalPagar, principal: false },
                  { key: "proveedores", label: "Total Proveedores:", valor: totalProveedores, principal: false },
                  { key: "general", label: "Total General:", valor: totalGeneral, principal: true },
                ].map((t) => (
                  <div key={t.key} className="d-flex align-items-center gap-2">
                    <span className="text-muted" style={{ fontSize: t.principal ? "0.85rem" : "0.75rem" }}>{t.label}</span>
                    <div style={{ minWidth: t.principal ? 130 : 110, padding: "4px 12px", border: "1px solid #495057", borderRadius: 4, background: "#2b3035", color: t.principal ? "#ffc107" : "#9ca3af", textAlign: "center", fontSize: t.principal ? "0.95rem" : "0.8rem" }}>
                      {pesos(t.valor)}
                    </div>
                  </div>
                ))}
              </div>
              <div className="d-flex gap-2">
                <Button variant="outline-primary" size="sm" onClick={() => {
                  modificado.current = true;
                  setRegistros((prev) => [...prev, { personal: "", semanal: 0, ausentismo: 0, extras: [], observaciones: "", pagado: 0, marcado: 0, seleccionado: false, nuevo: true }]);
                }}>+ Agregar personal</Button>
                <Button variant="outline-info" size="sm" onClick={() => setVerProveedores(true)}>Gastos Proveedores</Button>
              </div>
            </div>

            {/* Grilla de dos columnas para que las cajas queden alineadas entre
                sí aunque las etiquetas midan distinto. */}
            <div
              style={{
                borderLeft: "1px solid #495057",
                paddingLeft: "1rem",
                display: "grid",
                gridTemplateColumns: "auto auto",
                columnGap: 8,
                rowGap: 12,
                alignItems: "center",
                alignContent: "center",
              }}
            >
              <span className="text-muted" style={{ fontSize: "0.85rem", justifySelf: "end" }}>Suma (<PuntoSuma />):</span>
              <div style={{ minWidth: 130, padding: "4px 12px", border: "1px solid #495057", borderRadius: 4, background: "#2b3035", color: "#ffc107", textAlign: "center", fontSize: "0.95rem" }}>
                {pesos(sumaSeleccion)}
              </div>
              {/* Lo que queda por pagar una vez descontadas las filas marcadas. */}
              <span className="text-muted" style={{ fontSize: "0.85rem", justifySelf: "end" }}>Total gral. − (<PuntoSuma />):</span>
              <div style={{ minWidth: 130, padding: "4px 12px", border: "1px solid #495057", borderRadius: 4, background: "#2b3035", color: "#ffc107", textAlign: "center", fontSize: "0.95rem" }}>
                {pesos(totalGeneral - sumaSeleccion)}
              </div>
            </div>
          </div>
          <div style={{ overflowX: "auto", overflowY: "auto", maxHeight: "65vh" }}>
            <Table striped bordered hover size="sm" className="text-center align-middle mb-0">
              <thead className="table-dark" style={{ position: "sticky", top: 0, zIndex: 1 }}>
                <tr>
                  <th style={{ minWidth: 110 }}>Semanal Teórico</th>
                  <th style={{ width: 32 }}></th>
                  <th style={{ minWidth: 160 }}>Personal</th>
                  <th style={{ minWidth: 140 }}>Extras</th>
                  <th style={{ minWidth: 110 }}>Pagar</th>
                  <th style={{ minWidth: 110 }}>Pagado</th>
                  <th style={{ minWidth: 110 }}>Deuda</th>
                  <th style={{ minWidth: 180 }}>Observaciones</th>
                  <th style={{ width: 90 }}></th>
                </tr>
              </thead>
              <tbody>
                {registros.map((r, idx) => (
                  <tr key={idx}>
                    <td><CeldaMoneda value={r.semanal} onChange={(v) => actualizar(idx, "semanal", v)} textStyle={{ fontSize: "0.62rem", color: "#9ca3af" }} /></td>
                    <td className="text-center">
                      <span
                        onClick={() => actualizarYGuardar(idx, "seleccionado", !r.seleccionado)}
                        style={{ cursor: "pointer", fontSize: 18, color: r.seleccionado ? "#dc3545" : "#495057", userSelect: "none", lineHeight: 1 }}
                      >●</span>
                    </td>
                    <td className="text-start fw-semibold">
                      {r.nuevo ? (
                        <Form.Control size="sm" type="text" value={r.personal} placeholder="Nombre..." onChange={(e) => actualizar(idx, "personal", e.target.value)} />
                      ) : (
                        <span
                          onClick={() => ciclarMarcado(idx)}
                          style={{ cursor: "pointer", userSelect: "none", color: r.marcado === 1 ? "#ffc107" : "#dee2e6", position: "relative", display: "inline-block" }}
                        >
                          {r.personal}
                          {r.marcado === 2 && (
                            <span style={{ position: "absolute", left: 0, right: 0, top: "50%", height: "1.5px", background: "#ffc107", pointerEvents: "none" }} />
                          )}
                        </span>
                      )}
                    </td>
                    <td>
                      {r.extras?.length > 0 ? (
                        <span
                          onClick={() => setVerExtras({ idx, nombre: r.personal })}
                          style={{ cursor: "pointer", color: "#ffc107", fontSize: "0.85rem", textDecoration: "underline", textUnderlineOffset: "4px" }}
                        >
                          {pesos(netoExtras(r.extras))}
                        </span>
                      ) : (
                        <div className="d-flex justify-content-center">
                          <Button variant="outline-primary" size="sm" onClick={() => setVerExtras({ idx, nombre: r.personal })}>Agregar</Button>
                        </div>
                      )}
                    </td>
                    {/* Celeste suave para destacar la columna del monto a pagar.
                        Semitransparente para que el rayado de la tabla siga
                        viéndose por debajo. El rojo se reserva para los
                        negativos, que son una anomalía. */}
                    <td style={{ color: calcularPagar(r) < 0 ? "#dc3545" : "#fff", fontSize: "1.1rem", background: "rgba(13, 202, 240, 0.15)" }}>
                      {pesos(calcularPagar(r))}
                    </td>
                    <td><CeldaMoneda value={r.pagado || 0} onChange={(v) => actualizar(idx, "pagado", v)} defaultValue={calcularPagar(r)} textStyle={{ fontSize: "0.82rem" }} /></td>
                    <td style={{ color: calcularDeuda(r) > 0 ? "#dc3545" : calcularDeuda(r) < 0 ? "#198754" : "#adb5bd", fontSize: "0.9rem" }}>
                      {pesos(calcularDeuda(r))}
                    </td>
                    <td>
                      <Form.Control
                        size="sm"
                        type="text"
                        value={r.observaciones}
                        onChange={(e) => actualizar(idx, "observaciones", e.target.value)}
                      />
                    </td>
                    <td>
                      <div className="d-flex gap-1 justify-content-center align-items-center">
                        {r.personal && (
                          <Button variant="outline-success" size="sm" onClick={() => setVerPersonal(r.personal)}>Ver</Button>
                        )}
                        {!nombresPersonal.has((r.personal || "").trim().toLowerCase()) && (
                          <span
                            onClick={async () => {
                              const res = await Swal.fire({
                                title: "¿Quitar de la planilla?",
                                text: `Se quitará ${r.personal || "la fila"} de los gastos semanales`,
                                icon: "warning",
                                showCancelButton: true,
                                confirmButtonColor: "#dc3545",
                                cancelButtonColor: "#6c757d",
                                confirmButtonText: "Sí, borrar",
                                cancelButtonText: "Cancelar",
                              });
                              if (!res.isConfirmed) return;
                              modificado.current = true;
                              setRegistros((prev) => prev.filter((_, i) => i !== idx));
                            }}
                            style={{ cursor: "pointer", color: "#dc3545", fontWeight: 900, fontSize: 16, userSelect: "none" }}
                          >✕</span>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="table-dark" style={{ borderTop: "2px solid #ffc107" }}>
                  <td className="text-center">{pesos(totalSemanal)}</td>
                  <td />
                  <td className="text-start">Total</td>
                  <td className="text-center" style={{ color: totalExtrasNeto >= 0 ? "#198754" : "#dc3545" }}>{pesos(totalExtrasNeto)}</td>
                  <td style={{ color: totalPagar < 0 ? "#dc3545" : "#ffc107" }}>{pesos(totalPagar)}</td>
                  <td className="text-center">{pesos(totalPagado)}</td>
                  <td className="text-center" style={{ color: totalDeuda > 0 ? "#dc3545" : undefined }}>{pesos(totalDeuda)}</td>
                  <td />
                  <td />
                </tr>
              </tfoot>
            </Table>
          </div>
        </>
      )}

      <ExtrasModal
        show={!!verExtras}
        onHide={() => setVerExtras(null)}
        personalNombre={verExtras?.nombre}
        extras={verExtras !== null ? (registros[verExtras.idx]?.extras || []) : []}
        tarifaHora={verExtras !== null ? valorHora(registros[verExtras.idx] || {}) : 0}
        extraDif={verExtras !== null ? construirExtraDif(registros[verExtras.idx] || {}, sabadoSemanaKey) : null}
        difOmitida={verExtras !== null ? !!registros[verExtras.idx]?.difOmitida : false}
        onGuardar={(nuevosExtras, difOmitida) => {
          const nuevos = registros.map((r, i) => (i === verExtras.idx ? { ...r, extras: nuevosExtras, difOmitida } : r));
          setRegistros(nuevos);
          return guardarGastoSemanal(semanaKey, nuevos);
        }}
      />

      <ProveedoresModal
        show={verProveedores}
        onHide={() => setVerProveedores(false)}
        proveedoresGuardados={proveedoresGuardados}
        onGuardar={(nuevos) => {
          setProveedoresGuardados(nuevos);
          return guardarGastoSemanal(semanaKey, undefined, nuevos);
        }}
      />

      <Modal show={!!verPersonal} onHide={() => setVerPersonal(null)} centered size="xl">
        <Modal.Header closeButton>
          <Modal.Title>Asistencia - {verPersonal} - {labelSemana}</Modal.Title>
        </Modal.Header>
        <Modal.Body>
          {(() => {
            const DIAS = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];
            const regGasto = registros.find((x) => normNombre(x.personal) === normNombre(verPersonal || ""));
            // Trabaja 5 días => sábado y domingo son libres: lo trabajado es todo
            // extra. Antes de DIA_LIBRE_PAGO_DESDE la fila queda gris, como antes.
            const cantJornalesVer = Number(regGasto?.cantJornales) || 0;
            const libreVer = (d) => esDiaLibre(cantJornalesVer, d);
            // El domingo solo se muestra a quien trabaja 5 días (es su día libre).
            const diasModal = Array.from({ length: trabajaCincoDias(cantJornalesVer) ? 7 : 6 }, (_, i) => {
              const d = new Date(lunes);
              d.setDate(d.getDate() + i);
              return d;
            });
            const regsModal = diasModal.map((_, idx) =>
              asistenciaSemana[idx]?.registros?.find(
                (r) => r.personal?.trim().toLowerCase() === verPersonal?.trim().toLowerCase()
              )
            );
            // Días anteriores al alta: no computan (la persona todavía no estaba).
            const fechaAltaVer = regGasto?.fechaAlta || "";
            const previoAlAlta = (d) => !!fechaAltaVer && toKey(d) < fechaAltaVer;
            const totalDifMin = regsModal.reduce((s, reg, idx) => {
              if (!reg || reg.ausente || reg.mediaFalta || reg.compensar) return s;
              const d = diasModal[idx];
              if (previoAlAlta(d)) return s;
              const libre = libreVer(d);
              if (libre && !pagaDiaLibre(d)) return s;
              const dm = difMinDia(reg.entra, reg.sale, d.getDay() === 6, verPersonal, libre);
              return dm == null ? s : s + dm;
            }, 0);
            const montoDif = regGasto ? difMonto({ ...regGasto, difMin: totalDifMin }) : 0;
            let totalHorometroStr = null;
            const regsConHorometro = regsModal.filter((r) => r && r.horometro !== "" && r.horometro != null);
            if (regsConHorometro.length > 0) {
              const total = regsConHorometro.reduce((s, r) => s + Number(r.horometro || 0), 0);
              totalHorometroStr = total.toLocaleString("es-AR");
            }
            return (
              <Table striped bordered hover size="sm" className="text-center align-middle mb-0">
                <thead className="table-dark" style={{ position: "sticky", top: 0, zIndex: 1 }}>
                  <tr>
                    <th>Día</th>
                    <th>Estado</th>
                    <th>Entra</th>
                    <th>Sale</th>
                    <th>Dif.</th>
                    <th>Máquina</th>
                    <th>Horómetro</th>
                    <th>Obra</th>
                    <th>Observaciones</th>
                  </tr>
                </thead>
                <tbody>
                  {diasModal.map((d, idx) => {
                    const label = `${DIAS[d.getDay()]} ${formatFecha(d)}`;
                    const reg = regsModal[idx];
                    const libre = libreVer(d);
                    const grisLibre = libre && !pagaDiaLibre(d);
                    const antesDelAlta = previoAlAlta(d);
                    const gris = grisLibre || antesDelAlta;
                    const estiloFila = gris ? { opacity: 0.5, filter: "grayscale(1)" } : undefined;
                    const tituloGris = antesDelAlta ? "Aún no estaba dado de alta" : grisLibre ? "Día libre (trabaja 5 días)" : undefined;
                    if (!reg || antesDelAlta || grisLibre) return (
                      <tr key={idx} style={estiloFila} title={tituloGris}>
                        <td>{label}</td>
                        <td colSpan={8} className="text-muted">{antesDelAlta ? "Sin alta" : grisLibre ? "Día libre" : "Sin registro"}</td>
                      </tr>
                    );
                    const estado = libre ? (reg.entra && reg.sale && !reg.ausente ? "Día libre trabajado" : "Día libre") : reg.ausente ? "Ausente" : reg.mediaFalta ? "Media falta" : "Presente";
                    const colorEstado = libre ? "#0dcaf0" : reg.ausente ? "#dc3545" : reg.mediaFalta ? "#ffc107" : "#198754";
                    const difDia = reg.ausente && reg.compensar
                      ? minAusenteCompensado(reg.personal, d, cantJornalesVer)
                      : reg.ausente || reg.mediaFalta ? null : difMinDia(reg.entra, reg.sale, d.getDay() === 6, reg.personal, libre);
                    return (
                      <tr key={idx} style={estiloFila} title={tituloGris}>
                        <td>{label}</td>
                        <td style={{ color: colorEstado, fontWeight: 600 }}>{estado}</td>
                        <td>{reg.entra || "-"}</td>
                        <td>{reg.sale || "-"}</td>
                        <td
                          style={difDia != null ? { color: reg.compensar ? "#0d6efd" : colorDif(difDia), fontWeight: 600 } : {}}
                          title={reg.compensar ? "Compensa: no se paga ni se descuenta" : undefined}
                        >
                          {difDia != null ? `${minsAHHMM(difDia)}${reg.compensar ? " (comp.)" : ""}` : "-"}
                        </td>
                        <td>{reg.maquina || "-"}</td>
                        <td>{reg.horometro || "-"}</td>
                        <td>{reg.obra || "-"}</td>
                        <td>{reg.observaciones || "-"}</td>
                      </tr>
                    );
                  })}
                </tbody>
                {(totalHorometroStr !== null || totalDifMin !== 0) && (
                  <tfoot>
                    {totalHorometroStr !== null && (
                      <tr className="table-dark fw-bold">
                        <td colSpan={6} className="text-end">Total horómetro</td>
                        <td>{totalHorometroStr}</td>
                        <td colSpan={2} />
                      </tr>
                    )}
                    {totalDifMin !== 0 && (
                      <tr className="table-dark fw-bold">
                        <td colSpan={4} className="text-end">Total Dif.</td>
                        <td style={{ color: colorDif(totalDifMin) }}>{minsAHHMM(totalDifMin)}</td>
                        <td colSpan={4} style={{ color: montoDif >= 0 ? "#198754" : "#dc3545" }}>{pesos(montoDif)}</td>
                      </tr>
                    )}
                  </tfoot>
                )}
              </Table>
            );
          })()}
        </Modal.Body>
        <Modal.Footer>
          <Button variant="outline-secondary" onClick={() => setVerPersonal(null)}>Cerrar</Button>
        </Modal.Footer>
      </Modal>

    </div>
  );
};

export default GastosSemanales;
