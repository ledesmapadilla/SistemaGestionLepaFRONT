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
import XLSXStyle from "xlsx-js-style";

// Montos en pesos; sin dato se muestra "-".
const fmtMonto = (n) =>
  n === null || n === undefined
    ? "-"
    : Number(n).toLocaleString("es-AR", { style: "currency", currency: "ARS", minimumFractionDigits: 2 });

// Monto con los negativos en rojo (negativo = debe el personal).
const Monto = ({ n }) => (
  <span style={Number(n) < 0 ? { color: "#dc3545" } : undefined}>{fmtMonto(n)}</span>
);

// Detalles que se cargan de a un movimiento desde su modal (tocando la celda).
// `campo`: array en cuentasAnio[] donde se guardan los cargados a mano.
const DETALLES = {
  anticipos: { campo: "anticiposManuales", titulo: "Anticipos", boton: "Otro anticipo", singular: "anticipo" },
  pagos: { campo: "pagosDetalle", titulo: "Pagos", boton: "Otro pago", singular: "pago" },
};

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

// Excel con el formato estándar del proyecto: fila 1 título, fila 2 fecha,
// fila 3 headers, datos desde la fila 4, todo centrado; montos con $.
// hojas: [{ nombre, titulo, columnas: [{ header, wch, moneda?, izq? }], filas: [[...]] }]
const FMT_MONEDA = '"$"#,##0.00';
const exportarExcel = (hojas, archivo) => {
  const libro = XLSXStyle.utils.book_new();
  const centro = { horizontal: "center", vertical: "center" };
  const izquierda = { horizontal: "left", vertical: "center" };
  hojas.forEach(({ nombre, titulo, columnas, filas }) => {
    const ws = {};
    const ref = (c, r) => XLSXStyle.utils.encode_cell({ c, r });
    ws[ref(0, 0)] = { v: titulo, t: "s", s: { font: { bold: true, sz: 14 }, alignment: izquierda } };
    ws[ref(0, 1)] = { v: `Fecha: ${new Date().toLocaleDateString("es-AR")}`, t: "s", s: { alignment: izquierda } };
    columnas.forEach((col, c) => {
      ws[ref(c, 2)] = { v: col.header, t: "s", s: { font: { bold: true }, alignment: centro } };
    });
    filas.forEach((fila, i) => {
      fila.forEach((v, c) => {
        const col = columnas[c];
        const alignment = col.izq ? izquierda : centro;
        if (col.moneda && typeof v === "number") {
          ws[ref(c, i + 3)] = { v, t: "n", z: FMT_MONEDA, s: { alignment, numFmt: FMT_MONEDA } };
        } else {
          ws[ref(c, i + 3)] = { v: v === null || v === undefined || v === "" ? "-" : String(v), t: "s", s: { alignment } };
        }
      });
    });
    ws["!ref"] = XLSXStyle.utils.encode_range({ s: { c: 0, r: 0 }, e: { c: columnas.length - 1, r: filas.length + 2 } });
    ws["!cols"] = columnas.map((col) => ({ wch: col.wch }));
    XLSXStyle.utils.book_append_sheet(libro, ws, nombre);
  });
  XLSXStyle.writeFile(libro, archivo);
};

// Movimientos de la cuenta de un año (c = cuentaDe(p, y)), ordenados por fecha:
// deuda año anterior (si `conDeuda`), aguinaldos (a favor), pagos y anticipos
// (en contra). La deuda va a favor si es positiva y en contra si es negativa.
const movimientosDeCuenta = (c, y, conDeuda) =>
  [
    ...(conDeuda && c.deudaAnterior !== null
      ? [{
          anio: y,
          fecha: `${y}-01-01`,
          concepto: "Deuda año anterior",
          ...(c.deudaAnterior >= 0 ? { aFavor: c.deudaAnterior } : { enContra: -c.deudaAnterior }),
          detalle: c.deudaAnteriorManual ? "Cargada a mano" : "Saldo del año anterior",
        }]
      : []),
    ...(c.aguinaldoJunio !== null
      ? [{ anio: y, fecha: fechaAguinaldo(y, "06"), concepto: "Aguinaldo junio", aFavor: c.aguinaldoJunio, detalle: c.aguinaldoJunioManual ? "Cargado a mano" : "" }]
      : []),
    ...(c.aguinaldoDiciembre !== null
      ? [{ anio: y, fecha: fechaAguinaldo(y, "12"), concepto: "Aguinaldo diciembre", aFavor: c.aguinaldoDiciembre, detalle: c.aguinaldoDiciembreManual ? "Cargado a mano" : "" }]
      : []),
    ...c.detallePagos.map((m) => ({ anio: y, fecha: m.fecha, concepto: "Pago", enContra: m.monto, detalle: m.detalle })),
    ...c.detalleAnticipos.map((m) => ({
      anio: y,
      fecha: m.fecha,
      concepto: m.manual ? "Anticipo" : "Anticipo (Gastos Semanales)",
      enContra: m.monto,
      detalle: m.detalle,
    })),
  ].sort((a, b) => String(a.fecha || "").localeCompare(String(b.fecha || "")));

// Columna Saldo: líneas laterales blancas para que resalte.
const BORDE_SALDO = { borderLeft: "1px solid #ffffff", borderRight: "1px solid #ffffff" };
// En tablas con bordes colapsados, la línea entre dos celdas la pone la de la
// izquierda: por eso la línea izquierda de Saldo se pinta en la celda anterior.
const BORDE_ANTES_SALDO = { borderRight: "1px solid #ffffff" };
// Letras grises en el cuerpo de la tabla (también en filas rayadas y al pasar
// el mouse); la celda Saldo va en blanco para diferenciarse.
const LETRA_GRIS = {
  "--bs-table-color": "#adb5bd",
  "--bs-table-striped-color": "#adb5bd",
  "--bs-table-hover-color": "#adb5bd",
};

const fmtFecha = (f) => (f ? f.split("-").reverse().join("/") : "-");

// Montos que se cargan a mano desde Editar. Los aguinaldos se calculan solos,
// pero se pueden corregir a mano (`calculado`: vacío = vuelve al calculado).
// Pagos y anticipos se cargan de a uno desde su modal de detalle (DETALLES).
// `negativo`: admite montos negativos. La deuda del año anterior es el saldo
// que quedó: positivo = la empresa le debe; negativo = el empleado debe.
const CAMPOS_MONTO = [
  { campo: "deudaAnterior", label: "Deuda año anterior (saldo del año anterior; negativo si debe el empleado)", negativo: true, calculado: true },
  { campo: "aguinaldoJunio", label: "Aguinaldo junio", calculado: true },
  { campo: "aguinaldoDiciembre", label: "Aguinaldo diciembre", calculado: true },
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

  // Anticipos de Gastos Semanales (extras "A cuenta personal") de cada año,
  // desde el primero hasta el elegido (o el actual, si es mayor): los años
  // anteriores hacen falta para arrastrar el saldo a "Deuda año anterior" y
  // todos para el Historial.
  const [anticiposPorAnio, setAnticiposPorAnio] = useState({});
  const [detalle, setDetalle] = useState(null); // { id, tipo: "pagos" | "anticipos" }
  useEffect(() => {
    let vigente = true;
    const hasta = anios.filter((y) => y <= Math.max(anio, anioActual));
    Promise.all(
      hasta.map((y) =>
        listarAnticiposPersonal(y)
          .then((data) => [y, Array.isArray(data) ? data : []])
          .catch(() => [y, []])
      )
    ).then((pares) => vigente && setAnticiposPorAnio(Object.fromEntries(pares)));
    return () => {
      vigente = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [anio]);

  // Anticipos agrupados por año y por nombre (mismo criterio de nombre que Gastos Semanales).
  const anticiposPorPersona = useMemo(() => {
    const porAnio = {};
    Object.entries(anticiposPorAnio).forEach(([y, lista]) => {
      const mapa = (porAnio[y] = {});
      lista.forEach((a) => {
        (mapa[claveNombre(a.personal)] ||= []).push(a);
      });
    });
    return porAnio;
  }, [anticiposPorAnio]);

  // Tope de cada aguinaldo de un año: el doble del semanal de Narese a esa fecha.
  const narese = useMemo(
    () => listaPersonal.find((p) => normTexto(p.nombre).includes(PERSONA_TOPE)) || null,
    [listaPersonal]
  );
  const topesDe = (y) => {
    const topeA = (mes) => (narese ? 2 * valorSemanalVigente(narese.semanal, fechaAguinaldo(y, mes)) : 0);
    return { junio: topeA("06"), diciembre: topeA("12"), hayNarese: !!narese };
  };
  const topes = topesDe(anio);

  // A favor: aguinaldos calculados. En contra: pagos y anticipos.
  // Saldo = deuda anterior + aguinaldos − pagos − anticipos, solo si hay algún monto.
  // Deuda año anterior: la cargada a mano en Editar o, si no hay, el saldo del
  // año anterior (el primer año, 2026, no tiene anterior).
  // cuentaDe(p, y): la cuenta de una persona en un año (la usan la tabla y el Historial).
  const cuentaDe = useMemo(() => {
    const porFecha = (a, b) => String(a.fecha || "").localeCompare(String(b.fecha || ""));
    const sumaDe = (lista) => (lista.length ? lista.reduce((s, a) => s + (Number(a.monto) || 0), 0) : null);
    const topeA = (y, mes) => (narese ? 2 * valorSemanalVigente(narese.semanal, fechaAguinaldo(y, mes)) : 0);

    const cuenta = (p, y) => {
      const d = datoAnio(p, y);
      // Aguinaldo cargado a mano en Editar pisa al calculado.
      const aguinaldoJunioCalc = aguinaldoDe(p.semanal, fechaAguinaldo(y, "06"), topeA(y, "06"));
      const aguinaldoDiciembreCalc = aguinaldoDe(p.semanal, fechaAguinaldo(y, "12"), topeA(y, "12"));
      const aguinaldoJunio = d.aguinaldoJunio ?? aguinaldoJunioCalc;
      const aguinaldoDiciembre = d.aguinaldoDiciembre ?? aguinaldoDiciembreCalc;
      const deudaAnteriorCalc = y > anios[0] ? cuenta(p, y - 1).saldo : null;
      const deudaAnterior = d.deudaAnterior ?? deudaAnteriorCalc;
      // Pagos: el total suelto que se cargaba antes en Editar (`pagos`) + los
      // cargados de a uno ("Otro pago").
      const detallePagos = [
        ...(d.pagos != null ? [{ fecha: "", monto: d.pagos, detalle: "Cargado antes (total)", previo: true }] : []),
        ...(d.pagosDetalle || []).map((a, idx) => ({ ...a, manual: true, idx })),
      ].sort(porFecha);
      const pagos = sumaDe(detallePagos);
      // Anticipos de Gastos Semanales + los cargados a mano ("Otro anticipo").
      const detalleAnticipos = [
        ...(anticiposPorPersona[y]?.[claveNombre(p.nombre)] || []),
        ...(d.anticiposManuales || []).map((a, idx) => ({ ...a, manual: true, idx })),
      ].sort(porFecha);
      const anticipos = sumaDe(detalleAnticipos);
      const hayMontos = [deudaAnterior, aguinaldoJunio, aguinaldoDiciembre, pagos, anticipos].some((m) => m !== null);
      return {
        _id: p._id,
        nombre: p.nombre,
        cuentasAnio: p.cuentasAnio || [],
        deudaAnterior,
        deudaAnteriorCalc,
        deudaAnteriorManual: d.deudaAnterior != null,
        aguinaldoJunio,
        aguinaldoDiciembre,
        aguinaldoJunioCalc,
        aguinaldoDiciembreCalc,
        aguinaldoJunioManual: d.aguinaldoJunio != null,
        aguinaldoDiciembreManual: d.aguinaldoDiciembre != null,
        pagos,
        anticipos,
        detallePagos,
        detalleAnticipos,
        saldo: hayMontos
          ? Number(deudaAnterior || 0) + Number(aguinaldoJunio || 0) + Number(aguinaldoDiciembre || 0) - Number(pagos || 0) - Number(anticipos || 0)
          : null,
        observaciones: d.observaciones || "",
      };
    };
    return cuenta;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [narese, anticiposPorPersona]);

  const filas = useMemo(() => {
    // Nacho y Agustín no van en esta tabla: tienen su propio botón arriba.
    const activos = listaPersonal.filter((p) => p.activo !== false && !esSocio(p.nombre));
    return ordenarPersonal(activos, (p) => p.nombre).map((p) => cuentaDe(p, anio));
  }, [listaPersonal, anio, cuentaDe]);

  // Historial: la cuenta de una persona en cada año, del primero al actual
  // (o al elegido, si es mayor). Se saltean los años sin ningún monto.
  const [historialId, setHistorialId] = useState(null);
  const historial = useMemo(() => {
    const p = historialId ? listaPersonal.find((x) => x._id === historialId) : null;
    if (!p) return null;
    const filasAnio = anios
      .filter((y) => y <= Math.max(anio, anioActual))
      .map((y) => ({ anio: y, ...cuentaDe(p, y) }))
      .filter((c) => c.saldo !== null || c.observaciones);
    // Detalle de movimientos de todos los años: aguinaldos (a favor), pagos y
    // anticipos (en contra), por año y fecha.
    const movimientos = filasAnio.flatMap((c) => movimientosDeCuenta(c, c.anio, false));
    // Totales: se suman aguinaldos, pagos y anticipos. La deuda anterior no se
    // suma (es arrastre del saldo) y el saldo total es el del último año.
    const sumar = (lista, campo) => {
      const con = lista.filter((x) => x[campo] !== null && x[campo] !== undefined);
      return con.length ? con.reduce((t, x) => t + Number(x[campo]), 0) : null;
    };
    const totales = {
      aguinaldoJunio: sumar(filasAnio, "aguinaldoJunio"),
      aguinaldoDiciembre: sumar(filasAnio, "aguinaldoDiciembre"),
      pagos: sumar(filasAnio, "pagos"),
      anticipos: sumar(filasAnio, "anticipos"),
      saldo: filasAnio.length ? filasAnio[filasAnio.length - 1].saldo : null,
      aFavor: sumar(movimientos, "aFavor"),
      enContra: sumar(movimientos, "enContra"),
    };
    return { nombre: p.nombre, filas: filasAnio, movimientos, totales };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [historialId, listaPersonal, anio, cuentaDe]);

  // Guarda el dato del año de una persona; si queda todo vacío, borra la entrada.
  const guardarDatoAnio = async (fila, cambio) => {
    const nuevo = { ...datoAnio(fila, anio), ...cambio, anio };
    const otros = fila.cuentasAnio.filter((c) => Number(c.anio) !== Number(anio));
    const vacio =
      CAMPOS_MONTO.every(({ campo }) => nuevo[campo] === null || nuevo[campo] === undefined) &&
      nuevo.pagos == null &&
      !(nuevo.observaciones || "").trim() &&
      !(nuevo.anticiposManuales || []).length &&
      !(nuevo.pagosDetalle || []).length;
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

  // Modal de detalle de Pagos o Anticipos (tocando la celda). "Otro pago" /
  // "Otro anticipo" carga uno a mano en cuentasAnio[][DETALLES[tipo].campo].
  const movVacio = () => ({ fecha: hoyStr(), monto: "", detalle: "" });
  const [formMov, setFormMov] = useState(null); // null = form cerrado

  const abrirDetalle = (id, tipo) => {
    setFormMov(null);
    setDetalle({ id, tipo });
  };

  const guardarMov = async (fila, tipo) => {
    const { campo } = DETALLES[tipo];
    const monto = Number(String(formMov.monto).replace(",", "."));
    if (!formMov.fecha) {
      Swal.fire("Atención", "Ingresá la fecha.", "warning");
      return;
    }
    if (!Number.isFinite(monto) || monto <= 0) {
      Swal.fire("Atención", "Ingresá un monto válido.", "warning");
      return;
    }
    const nuevo = { fecha: formMov.fecha, monto, detalle: formMov.detalle.trim() };
    const actuales = datoAnio(fila, anio)[campo] || [];
    // Guardado OK: se cierra el modal (el monto nuevo ya se ve en la tabla).
    if (await guardarDatoAnio(fila, { [campo]: [...actuales, nuevo] })) {
      setFormMov(null);
      setDetalle(null);
    }
  };

  // `mov.previo`: el total de pagos cargado antes en Editar (se borra entero).
  const borrarMov = async (fila, tipo, mov) => {
    const { campo, singular } = DETALLES[tipo];
    const r = await Swal.fire({
      title: `¿Borrar este ${singular}?`,
      icon: "warning",
      showCancelButton: true,
      confirmButtonText: "Sí, borrar",
      cancelButtonText: "Cancelar",
    });
    if (!r.isConfirmed) return;
    const actuales = datoAnio(fila, anio)[campo] || [];
    const cambio = mov.previo ? { pagos: null } : { [campo]: actuales.filter((_, i) => i !== mov.idx) };
    // Borrado OK: se cierra el modal (el monto ya se ve actualizado en la tabla).
    if (await guardarDatoAnio(fila, cambio)) {
      setFormMov(null);
      setDetalle(null);
      const titulo = `${singular.charAt(0).toUpperCase()}${singular.slice(1)} borrado`;
      Swal.fire({ title: titulo, icon: "success", timer: 1500, showConfirmButton: false });
    }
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

  // Excel de la página: todos los movimientos del año elegido, persona por
  // persona (sin totales).
  const exportarPagina = () => {
    const filasXls = filas.flatMap((f) =>
      movimientosDeCuenta(f, anio, true).map((x) => [f.nombre, fmtFecha(x.fecha), x.concepto, x.aFavor, x.enContra, x.detalle])
    );
    if (!filasXls.length) {
      Swal.fire("Atención", "No hay movimientos para exportar.", "info");
      return;
    }
    exportarExcel(
      [
        {
          nombre: `Movimientos ${anio}`,
          titulo: `Cuentas personal ${anio} — movimientos`,
          columnas: [
            { header: "Personal", wch: 30, izq: true },
            { header: "Fecha", wch: 12 },
            { header: "Concepto", wch: 30, izq: true },
            { header: "A favor", wch: 18, moneda: true },
            { header: "En contra", wch: 18, moneda: true },
            { header: "Detalle", wch: 40, izq: true },
          ],
          filas: filasXls,
        },
      ],
      `Cuentas_personal_${anio}_${new Date().toLocaleDateString("en-CA")}.xlsx`
    );
  };

  // Excel del Historial: hoja por año y hoja de movimientos, con totales.
  const exportarHistorial = () => {
    if (!historial) return;
    // Todos los movimientos, año por año (sin totales). La deuda anterior va
    // solo en el primer año o si se cargó a mano (si no, es arrastre).
    const filasXls = historial.filas.flatMap((c, i) =>
      movimientosDeCuenta(c, c.anio, i === 0 || c.deudaAnteriorManual).map((x) => [
        x.anio, fmtFecha(x.fecha), x.concepto, x.aFavor, x.enContra, x.detalle,
      ])
    );
    if (!filasXls.length) {
      Swal.fire("Atención", "No hay movimientos para exportar.", "info");
      return;
    }
    exportarExcel(
      [
        {
          nombre: "Movimientos",
          titulo: `Movimientos de ${historial.nombre}`,
          columnas: [
            { header: "Año", wch: 8 },
            { header: "Fecha", wch: 12 },
            { header: "Concepto", wch: 30, izq: true },
            { header: "A favor", wch: 18, moneda: true },
            { header: "En contra", wch: 18, moneda: true },
            { header: "Detalle", wch: 40, izq: true },
          ],
          filas: filasXls,
        },
      ],
      `Historial_${historial.nombre.replace(/[^\w]+/g, "_")}_${new Date().toLocaleDateString("en-CA")}.xlsx`
    );
  };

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
          <Button size="sm" variant="outline-light" onClick={exportarPagina} disabled={loading || !filas.length}>Excel</Button>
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
        <div style={{ padding: "2px 10px", border: "1px solid #495057", borderRadius: 4, whiteSpace: "nowrap" }}>
          (+) debe Lepa · <span style={{ color: "#dc3545" }}>(−) debe personal</span>
        </div>
        <div className="ms-auto d-flex align-items-center gap-2" style={{ borderLeft: "1px solid #495057", paddingLeft: "1rem" }}>
          <span className="text-muted">
            Suma saldo (<span style={{ color: "#dc3545" }}>●</span>):
          </span>
          <div style={{ minWidth: 120, padding: "2px 10px", border: "1px solid #495057", borderRadius: 4, background: "#2b3035", color: "#ffc107", textAlign: "center" }}>
            <Monto n={sumaSeleccion} />
          </div>
        </div>
      </div>

      {loading ? (
        <Spinner animation="border" className="d-block mx-auto my-5" />
      ) : (
        <div style={{ maxHeight: "65vh", overflowY: "auto" }}>
          <Table striped bordered hover className="text-center align-middle mb-0" size="sm" style={{ fontSize: "0.78rem", ...LETRA_GRIS }}>
            <thead className="table-dark" style={{ position: "sticky", top: 0, zIndex: 1 }}>
              <tr>
                <th rowSpan={2} style={{ width: 28 }}></th>
                <th rowSpan={2} className="align-middle">Personal</th>
                <th rowSpan={2} className="align-middle">Deuda año anterior</th>
                <th colSpan={2}>A favor</th>
                <th colSpan={2} style={BORDE_ANTES_SALDO}>En contra</th>
                <th rowSpan={2} className="align-middle" style={BORDE_SALDO}>Saldo</th>
                <th rowSpan={2} className="align-middle">Observaciones</th>
                <th rowSpan={2} className="align-middle">Acciones</th>
              </tr>
              <tr>
                <th>Aguinaldo junio</th>
                <th>Aguinaldo diciembre</th>
                <th>Pagos</th>
                <th style={BORDE_ANTES_SALDO}>Anticipos</th>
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
                  <td title={f.deudaAnteriorManual ? `Cargada a mano (saldo año anterior: ${fmtMonto(f.deudaAnteriorCalc)})` : "Saldo del año anterior"}>
                    <Monto n={f.deudaAnterior} />
                    {f.deudaAnteriorManual && f.deudaAnteriorCalc !== null && <span className="ms-1" style={{ color: "#ffc107" }}>✎</span>}
                  </td>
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
                        <Monto n={f[c]} />
                        {f[`${c}Manual`] && <span className="ms-1" style={{ color: "#ffc107" }}>✎</span>}
                      </CeldaEditable>
                    </td>
                  ))}
                  {["pagos", "anticipos"].map((tipo) => (
                    <td key={tipo} style={tipo === "anticipos" ? BORDE_ANTES_SALDO : undefined}>
                      {/* Sin datos también se abre, para cargar el primero */}
                      <span
                        role="button"
                        title={f[tipo] !== null ? `Ver detalle de ${tipo}` : `Cargar ${DETALLES[tipo].singular}`}
                        style={{ cursor: "pointer", textDecoration: f[tipo] !== null ? "underline" : "none", textUnderlineOffset: "3px", padding: "0 6px" }}
                        onClick={() => abrirDetalle(f._id, tipo)}
                      >
                        <Monto n={f[tipo]} />
                      </span>
                    </td>
                  ))}
                  <td style={{ ...BORDE_SALDO, color: "#ffffff" }}><Monto n={f.saldo} /></td>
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
                      <Button size="sm" variant="outline-info" onClick={() => setHistorialId(f._id)}>Historial</Button>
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
                  <td style={ESTILO_TOTAL}><Monto n={totales.deudaAnterior} /></td>
                  <td style={ESTILO_TOTAL}><Monto n={totales.aguinaldoJunio} /></td>
                  <td style={ESTILO_TOTAL}><Monto n={totales.aguinaldoDiciembre} /></td>
                  <td style={ESTILO_TOTAL}><Monto n={totales.pagos} /></td>
                  <td style={{ ...ESTILO_TOTAL, ...BORDE_ANTES_SALDO }}><Monto n={totales.anticipos} /></td>
                  <td style={{ ...ESTILO_TOTAL, ...BORDE_SALDO }}><Monto n={totales.saldo} /></td>
                  <td style={ESTILO_TOTAL}></td>
                  <td style={ESTILO_TOTAL}></td>
                </tr>
              </tfoot>
            )}
          </Table>
        </div>
      )}

      {/* Modal Historial: la cuenta de la persona año por año */}
      <Modal show={!!historial} onHide={() => setHistorialId(null)} centered size="xl">
        <Modal.Header closeButton>
          <Modal.Title>Historial de {historial?.nombre}</Modal.Title>
          {/* Excel arriba, para que se vea sin bajar hasta el pie del modal */}
          <Button size="sm" variant="outline-light" className="ms-auto me-2" onClick={exportarHistorial}>Excel</Button>
        </Modal.Header>
        <Modal.Body>
          <Table striped bordered hover size="sm" className="text-center align-middle mb-0" style={{ fontSize: "0.8rem" }}>
            <thead className="table-dark">
              <tr>
                <th>Año</th>
                <th>Deuda año anterior</th>
                <th>Aguinaldo junio</th>
                <th>Aguinaldo diciembre</th>
                <th>Pagos</th>
                <th>Anticipos</th>
                <th>Saldo</th>
                <th>Observaciones</th>
              </tr>
            </thead>
            <tbody>
              {(historial?.filas || []).map((c) => (
                <tr key={c.anio}>
                  <td>{c.anio}</td>
                  <td><Monto n={c.deudaAnterior} /></td>
                  <td><Monto n={c.aguinaldoJunio} /></td>
                  <td><Monto n={c.aguinaldoDiciembre} /></td>
                  <td><Monto n={c.pagos} /></td>
                  <td><Monto n={c.anticipos} /></td>
                  <td><Monto n={c.saldo} /></td>
                  <td className="text-start">{c.observaciones || "-"}</td>
                </tr>
              ))}
              {historial && !historial.filas.length && (
                <tr>
                  <td colSpan={8} className="text-muted py-2">Sin movimientos.</td>
                </tr>
              )}
            </tbody>
            {historial?.filas.length > 0 && (
              <tfoot>
                <tr>
                  <td style={ESTILO_TOTAL}>Totales</td>
                  <td style={ESTILO_TOTAL} title="No se suma: es el saldo que viene de cada año">-</td>
                  <td style={ESTILO_TOTAL}><Monto n={historial.totales.aguinaldoJunio} /></td>
                  <td style={ESTILO_TOTAL}><Monto n={historial.totales.aguinaldoDiciembre} /></td>
                  <td style={ESTILO_TOTAL}><Monto n={historial.totales.pagos} /></td>
                  <td style={ESTILO_TOTAL}><Monto n={historial.totales.anticipos} /></td>
                  <td style={ESTILO_TOTAL} title="Saldo del último año"><Monto n={historial.totales.saldo} /></td>
                  <td style={ESTILO_TOTAL}></td>
                </tr>
              </tfoot>
            )}
          </Table>

          {historial?.movimientos.length > 0 && (
            <>
              <h6 className="mt-4 mb-2">Detalle de movimientos</h6>
              <div style={{ maxHeight: "45vh", overflowY: "auto" }}>
                <Table striped bordered hover size="sm" className="text-center align-middle mb-0" style={{ fontSize: "0.8rem" }}>
                  <thead className="table-dark" style={{ position: "sticky", top: 0, zIndex: 1 }}>
                    <tr>
                      <th>Año</th>
                      <th>Fecha</th>
                      <th>Concepto</th>
                      <th>A favor</th>
                      <th>En contra</th>
                      <th>Detalle</th>
                    </tr>
                  </thead>
                  <tbody>
                    {historial.movimientos.map((m, i) => (
                      <tr key={i}>
                        <td>{m.anio}</td>
                        <td>{fmtFecha(m.fecha)}</td>
                        <td className="text-start">{m.concepto}</td>
                        <td>{m.aFavor != null ? <Monto n={m.aFavor} /> : "-"}</td>
                        <td>{m.enContra != null ? <Monto n={m.enContra} /> : "-"}</td>
                        <td className="text-start">{m.detalle || "-"}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot style={{ position: "sticky", bottom: 0, zIndex: 1 }}>
                    <tr>
                      <td style={ESTILO_TOTAL}></td>
                      <td style={ESTILO_TOTAL}></td>
                      <td style={ESTILO_TOTAL} className="text-start">Totales</td>
                      <td style={ESTILO_TOTAL}><Monto n={historial.totales.aFavor} /></td>
                      <td style={ESTILO_TOTAL}><Monto n={historial.totales.enContra} /></td>
                      <td style={ESTILO_TOTAL}></td>
                    </tr>
                  </tfoot>
                </Table>
              </div>
            </>
          )}
        </Modal.Body>
        <Modal.Footer>
          <Button variant="outline-secondary" onClick={() => setHistorialId(null)}>Cerrar</Button>
        </Modal.Footer>
      </Modal>

      {/* Modal Ver */}
      <Modal show={!!viendo} onHide={() => setViendoId(null)} centered>
        <Modal.Header closeButton>
          <Modal.Title>Cuenta {anio} de {viendo?.nombre}</Modal.Title>
        </Modal.Header>
        <Modal.Body>
          <Table bordered size="sm" className="text-center align-middle mb-3 mx-auto" style={{ maxWidth: 420 }}>
            <tbody>
              <tr><td className="text-start">Deuda año anterior</td><td><Monto n={viendo?.deudaAnterior} /></td></tr>
              <tr><td colSpan={2} className="text-muted small">A favor</td></tr>
              <tr><td className="text-start">Aguinaldo junio</td><td><Monto n={viendo?.aguinaldoJunio} /></td></tr>
              <tr><td className="text-start">Aguinaldo diciembre</td><td><Monto n={viendo?.aguinaldoDiciembre} /></td></tr>
              <tr><td colSpan={2} className="text-muted small">En contra</td></tr>
              <tr><td className="text-start">Pagos</td><td><Monto n={viendo?.pagos} /></td></tr>
              <tr><td className="text-start">Anticipos</td><td><Monto n={viendo?.anticipos} /></td></tr>
              <tr><td className="text-start">Saldo</td><td><Monto n={viendo?.saldo} /></td></tr>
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

      {/* Modal detalle de Pagos o Anticipos (los anticipos incluyen los de Gastos Semanales) */}
      {(() => {
        const fila = detalle ? filas.find((f) => f._id === detalle.id) : null;
        const tipo = detalle?.tipo || "anticipos";
        const cfg = DETALLES[tipo];
        const movs = tipo === "pagos" ? fila?.detallePagos || [] : fila?.detalleAnticipos || [];
        return (
          <Modal show={!!fila} onHide={() => setDetalle(null)} centered size="lg">
            <Modal.Header closeButton>
              <Modal.Title>{cfg.titulo} {anio} de {fila?.nombre}</Modal.Title>
            </Modal.Header>
            <Modal.Body>
              <Table striped bordered hover size="sm" className="text-center align-middle mb-0">
                <thead className="table-dark">
                  <tr>
                    <th>Fecha</th>
                    <th>Monto</th>
                    <th>Detalle</th>
                    <th>Origen</th>
                    <th style={{ width: 40 }}></th>
                  </tr>
                </thead>
                <tbody>
                  {movs.map((a, i) => (
                    <tr key={i}>
                      <td>{fmtFecha(a.fecha)}</td>
                      <td><Monto n={a.monto} /></td>
                      <td className="text-start">{a.detalle || "-"}</td>
                      <td className="text-muted">{a.manual ? "Manual" : a.previo ? "Editar (antes)" : "Gastos Semanales"}</td>
                      <td>
                        {(a.manual || a.previo) && (
                          <AsyncButton size="sm" variant="outline-danger" title={`Borrar ${cfg.singular}`} onClick={() => borrarMov(fila, tipo, a)}>
                            ✕
                          </AsyncButton>
                        )}
                      </td>
                    </tr>
                  ))}
                  {fila && !movs.length && !formMov && (
                    <tr>
                      <td colSpan={5} className="text-muted py-2">Sin {cfg.titulo.toLowerCase()}.</td>
                    </tr>
                  )}
                  {formMov && (
                    <tr>
                      <td>
                        <Form.Control
                          size="sm"
                          type="date"
                          value={formMov.fecha}
                          onChange={(e) => setFormMov((p) => ({ ...p, fecha: e.target.value }))}
                        />
                      </td>
                      <td>
                        <Form.Control
                          size="sm"
                          type="text"
                          inputMode="decimal"
                          placeholder="Monto"
                          autoFocus
                          value={formMov.monto}
                          onFocus={(e) => e.target.select()}
                          onChange={(e) => setFormMov((p) => ({ ...p, monto: e.target.value.replace(/[^\d.,]/g, "") }))}
                        />
                      </td>
                      <td colSpan={2}>
                        <Form.Control
                          size="sm"
                          type="text"
                          placeholder="Detalle"
                          value={formMov.detalle}
                          onChange={(e) => setFormMov((p) => ({ ...p, detalle: e.target.value }))}
                        />
                      </td>
                      <td>
                        <Button size="sm" variant="outline-secondary" title="Cancelar" onClick={() => setFormMov(null)}>✕</Button>
                      </td>
                    </tr>
                  )}
                </tbody>
                <tfoot>
                  <tr>
                    <td className="text-end">Total</td>
                    <td><Monto n={fila?.[tipo]} /></td>
                    <td colSpan={3}></td>
                  </tr>
                </tfoot>
              </Table>
            </Modal.Body>
            <Modal.Footer>
              {formMov ? (
                <AsyncButton variant="outline-success" onClick={() => guardarMov(fila, tipo)}>Guardar {cfg.singular}</AsyncButton>
              ) : (
                <Button variant="outline-info" onClick={() => setFormMov(movVacio())}>{cfg.boton}</Button>
              )}
              <Button variant="outline-secondary" onClick={() => setDetalle(null)}>Cerrar</Button>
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
                placeholder={calculado ? (sugerido != null ? `Calculado: ${fmtMonto(sugerido)}` : campo === "deudaAnterior" ? "Sin saldo del año anterior" : "Calculado: todavía no corresponde") : "Sin cargar"}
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
