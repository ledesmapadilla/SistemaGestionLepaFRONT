import { useState, useEffect, useMemo, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { Button, Modal, Form, Table, Spinner, Badge } from "react-bootstrap";
import Swal from "sweetalert2";
import { listarPersonal, editarPersonal } from "../../../../../helpers/queriesPersonal.js";
import { listarVacacionesAsistencia } from "../../../../../helpers/queriesAsistencia.js";
import { ordenarPersonal } from "../../../../../helpers/ordenPersonal.js";
import { normTexto } from "../../../../../helpers/normTexto.js";
import { listarEscalasVacaciones } from "../../../../../helpers/queriesEscalaVacaciones.js";
import { useAuth } from "../../../../../context/AuthContext";
import AsyncButton from "../../../../shared/AsyncButton.jsx";

// Igual que Asistencia y Gastos Semanales: sin acentos ni puntuación, para que
// "Di Farco, Juan" (alta) y "Di Farco Juan" (asistencia) sean la misma persona.
const normNombre = (s) => normTexto((s || "").replace(/[.,;]/g, " "));

// Tramos de antigüedad; la escala guarda los días de cada uno en este orden.
const TRAMOS = ["Hasta 5 años", "De 5 a 10 años", "De 10 a 20 años", "Más de 20 años"];
const ESCALA_LEY = [14, 21, 28, 35];

// Rige la escala guardada con el año más alto que no pase del elegido: así un
// cambio queda para ese año y los siguientes, sin tocar los anteriores.
const escalaVigente = (escalas, anio) => {
  const previas = escalas.filter((e) => Number(e.anio) <= Number(anio));
  return previas.length ? previas[previas.length - 1].dias.map(Number) : ESCALA_LEY;
};

// Días que corresponden por antigüedad al 31 de diciembre del año elegido.
const diasPorAntiguedad = (fechaAlta, anio, escala) => {
  if (!fechaAlta) return escala[0];
  const [y, m, d] = fechaAlta.split("-").map(Number);
  const ref = new Date(anio, 11, 31);
  const cumple = (anios) => new Date(y + anios, m - 1, d) < ref;
  if (cumple(20)) return escala[3];
  if (cumple(10)) return escala[2];
  if (cumple(5)) return escala[1];
  return escala[0];
};

// Primer año que lleva la planilla: no hay pendientes de antes.
const ANIO_INICIO = 2026;

// Días de una persona en un año. Una edición a mano rige desde su año en
// adelante (la de año más alto que no pase del elegido); sin edición, por
// antigüedad. Los años previos al de alta no tienen días.
const diasDelAnio = (p, y, escalas) => {
  const calculados = diasPorAntiguedad(p.fechaAlta, y, escalaVigente(escalas, y));
  if (p.fechaAlta && Number(p.fechaAlta.slice(0, 4)) > y) {
    return { dias: 0, calculados: 0, editado: false };
  }
  const previas = (p.vacaciones || [])
    .filter((v) => Number(v.anio) <= y)
    .sort((a, b) => a.anio - b.anio);
  const vigente = previas[previas.length - 1];
  return vigente
    ? { dias: Number(vigente.dias), calculados, editado: true }
    : { dias: calculados, calculados, editado: false };
};

// Antigüedad a hoy en años con un decimal (meses cumplidos / 12), solo para
// mostrar. Ej.: 15 años y 2 meses → "15,2 años"; 4 meses → "4 meses".
const textoAntiguedad = (fechaAlta) => {
  if (!fechaAlta) return "-";
  const [y, m, d] = fechaAlta.split("-").map(Number);
  const hoy = new Date();
  let meses = (hoy.getFullYear() - y) * 12 + (hoy.getMonth() - (m - 1));
  if (hoy.getDate() < d) meses -= 1;
  if (meses < 0) return "-";
  // Menos de un año: en meses enteros.
  if (meses < 12) return `${meses} ${meses === 1 ? "mes" : "meses"}`;
  const anios = (meses / 12).toLocaleString("es-AR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  return `${anios} años`;
};

const fmtFecha = (f) => (f ? f.split("-").reverse().join("/") : "-");
const DIAS_SEMANA = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];
const diaSemana = (f) => {
  const [y, m, d] = f.split("-").map(Number);
  return DIAS_SEMANA[new Date(y, m - 1, d).getDay()];
};

// Saldo como píldora, igual que en Horas compensadas: verde si le quedan
// días, rojo si se pasó, gris si está en cero.
const SaldoBadge = ({ dias }) => (
  <Badge
    pill
    bg={dias > 0 ? "success" : dias < 0 ? "danger" : "secondary"}
    style={{ fontWeight: 400, fontSize: "0.9rem", minWidth: 48, padding: "0.35em 0.8em" }}
  >
    {dias}
  </Badge>
);

// Ajuste de saldo y observaciones de un año (no se arrastran a otros años).
const datoAnio = (p, y) =>
  (p.vacacionesAnio || []).find((v) => Number(v.anio) === Number(y)) || { anio: y, ajusteSaldo: 0, observaciones: "", historialSaldo: [] };

// Celda que se edita al tocarla: Enter o salir del campo guarda, Escape cancela.
const CeldaEditable = ({ editando, tipo = "number", valor, ancho = 70, onAbrir, onCambiar, onCerrar, children }) => {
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
      type={tipo}
      autoFocus
      className={tipo === "number" ? "text-center mx-auto" : ""}
      style={{ width: ancho }}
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

const Vacaciones = () => {
  const navigate = useNavigate();
  const { usuario } = useAuth();
  const anioActual = new Date().getFullYear();
  const anios = Array.from({ length: 10 }, (_, i) => 2026 + i);

  const [anio, setAnio] = useState(anios.includes(anioActual) ? anioActual : anios[0]);
  const [loadingPersonal, setLoadingPersonal] = useState(true);
  const [loadingDias, setLoadingDias] = useState(true);
  const [listaPersonal, setListaPersonal] = useState([]);
  const [diasTomados, setDiasTomados] = useState([]);

  // Edición en línea: qué celda (persona + campo) y su valor mientras se escribe.
  const [celda, setCelda] = useState(null); // { id, campo }
  const [valorCelda, setValorCelda] = useState("");
  const guardando = useRef(false);
  const [viendoId, setViendoId] = useState(null);
  const [tomadosId, setTomadosId] = useState(null); // detalle de días tomados
  // Corrección de saldo pendiente de justificar: { fila, valor }.
  const [pedirJustif, setPedirJustif] = useState(null);
  const [textoJustif, setTextoJustif] = useState("");
  const [errorJustif, setErrorJustif] = useState("");
  const [justifVer, setJustifVer] = useState(null); // registros a mostrar

  const [escalas, setEscalas] = useState([]);

  // Personal y escalas no dependen del año: se piden una sola vez, juntos.
  useEffect(() => {
    const cargar = async () => {
      const [resP, resE] = await Promise.all([
        listarPersonal("?campos=nombre,activo,empresa,fechaAlta,vacaciones,vacacionesAnio"),
        listarEscalasVacaciones(),
      ]);
      if (resP?.ok) setListaPersonal(await resP.json());
      if (resE?.ok) setEscalas(await resE.json());
      setLoadingPersonal(false);
    };
    cargar();
  }, []);

  const escala = useMemo(() => escalaVigente(escalas, anio), [escalas, anio]);
  const pendienteLabel = `Pendiente ${anio - 1}`;

  useEffect(() => {
    const cargar = async () => {
      setLoadingDias(true);
      const res = await listarVacacionesAsistencia(anio);
      setDiasTomados(res?.ok ? await res.json() : []);
      setLoadingDias(false);
    };
    cargar();
  }, [anio]);

  const filas = useMemo(() => {
    // Días tomados por persona, desde el primer año hasta el elegido; un mismo
    // día cargado dos veces cuenta una sola.
    const tomadosPorNombre = {};
    diasTomados.forEach((r) => {
      const k = normNombre(r.personal);
      if (!k) return;
      if (!tomadosPorNombre[k]) tomadosPorNombre[k] = new Map();
      if (!tomadosPorNombre[k].has(r.fecha)) tomadosPorNombre[k].set(r.fecha, r);
    });
    const activos = listaPersonal.filter((p) => p.activo !== false);
    return ordenarPersonal(activos, (p) => p.nombre).map((p) => {
      const vacaciones = p.vacaciones || [];
      const todos = [...(tomadosPorNombre[normNombre(p.nombre)]?.values() || [])];
      const tomadosDe = (y) => todos.filter((r) => r.fecha.startsWith(`${y}-`)).length;
      // Lo pendiente de cada año pasa al siguiente: se acumula el saldo desde
      // el primer año hasta el anterior al elegido.
      // Cada año suma su ajuste de saldo hecho a mano.
      let pendiente = 0;
      for (let y = ANIO_INICIO; y < anio; y++) {
        pendiente += diasDelAnio(p, y, escalas).dias - tomadosDe(y) + Number(datoAnio(p, y).ajusteSaldo || 0);
      }
      const { dias, calculados, editado } = diasDelAnio(p, anio, escalas);
      const detalle = todos.filter((r) => r.fecha.startsWith(`${anio}-`));
      const { ajusteSaldo, observaciones, historialSaldo } = datoAnio(p, anio);
      const saldoCalculado = pendiente + dias - detalle.length;
      return {
        _id: p._id,
        nombre: p.nombre,
        empresa: p.empresa,
        fechaAlta: p.fechaAlta,
        vacaciones,
        vacacionesAnio: p.vacacionesAnio || [],
        dias,
        calculados,
        editado,
        pendiente,
        tomados: detalle.length,
        saldoCalculado,
        ajusteSaldo: Number(ajusteSaldo || 0),
        saldo: saldoCalculado + Number(ajusteSaldo || 0),
        observaciones: observaciones || "",
        historialSaldo: historialSaldo || [],
        detalle,
      };
    });
  }, [listaPersonal, diasTomados, anio, escalas]);

  const abrirCelda = (fila, campo) => {
    if (guardando.current) return;
    setCelda({ id: fila._id, campo });
    setValorCelda(String(fila[campo] ?? ""));
  };

  const guardarPersonal = async (fila, cambios) => {
    guardando.current = true;
    const res = await editarPersonal(fila._id, cambios);
    guardando.current = false;
    setCelda(null);
    if (!res?.ok) {
      Swal.fire("Error", "No se pudo guardar.", "error");
      return;
    }
    setListaPersonal((prev) => prev.map((p) => (p._id === fila._id ? { ...p, ...cambios } : p)));
  };

  // Ajuste y observaciones del año elegido; si quedan vacíos se borra la fila.
  const guardarDatoAnio = (fila, cambio) => {
    const actual = datoAnio(fila, anio);
    const nuevo = {
      anio,
      ajusteSaldo: Number(actual.ajusteSaldo || 0),
      observaciones: actual.observaciones || "",
      historialSaldo: actual.historialSaldo || [],
      ...cambio,
    };
    const otros = fila.vacacionesAnio.filter((v) => Number(v.anio) !== Number(anio));
    const vacio = !nuevo.ajusteSaldo && !nuevo.observaciones.trim() && nuevo.historialSaldo.length === 0;
    return guardarPersonal(fila, { vacacionesAnio: vacio ? otros : [...otros, nuevo] });
  };

  const cerrarCelda = async (fila, guardar) => {
    if (guardando.current || !celda) return;
    const { campo } = celda;
    if (!guardar) {
      setCelda(null);
      return;
    }

    if (campo === "observaciones") {
      const texto = valorCelda.trim();
      if (texto === fila.observaciones) return setCelda(null);
      return guardarDatoAnio(fila, { observaciones: texto });
    }

    const valor = Number(valorCelda);
    if (valorCelda === "" || valor === fila[campo]) return setCelda(null);
    if (!Number.isFinite(valor) || (campo === "dias" && valor < 0)) {
      Swal.fire("Atención", "Ingresá una cantidad de días válida.", "warning");
      return setCelda(null);
    }

    if (campo === "saldo") {
      // Se guarda la diferencia con el calculado: los días que se carguen
      // después en Asistencia lo siguen descontando.
      setCelda(null);
      setTextoJustif("");
      setErrorJustif("");
      setPedirJustif({ fila, valor });
      return;
    }

    // Días: rige desde el año elegido en adelante. Si coincide con lo que
    // regiría sin este cambio (edición de un año anterior o antigüedad), no se guarda.
    const otros = fila.vacaciones.filter((v) => Number(v.anio) !== Number(anio));
    const base = diasDelAnio({ fechaAlta: fila.fechaAlta, vacaciones: otros }, anio, escalas).dias;
    return guardarPersonal(fila, { vacaciones: valor === base ? otros : [...otros, { anio, dias: valor }] });
  };

  const editandoCelda = (fila, campo) => celda?.id === fila._id && celda?.campo === campo;
  const propsCelda = (fila, campo) => ({
    editando: editandoCelda(fila, campo),
    valor: valorCelda,
    onAbrir: () => abrirCelda(fila, campo),
    onCambiar: setValorCelda,
    onCerrar: (guardar) => cerrarCelda(fila, guardar),
  });

  const viendo = viendoId ? filas.find((f) => f._id === viendoId) || null : null;
  const filaTomados = tomadosId ? filas.find((f) => f._id === tomadosId) || null : null;

  // Borrar un cambio de saldo deshace su efecto: se resta su diferencia del ajuste.
  const borrarCambioSaldo = async (fila, idx) => {
    const h = fila.historialSaldo[idx];
    const result = await Swal.fire({
      title: "¿Borrar cambio de saldo?",
      text: `De ${h.anterior} a ${h.nuevo}. El saldo vuelve a descontar esa corrección.`,
      icon: "warning",
      showCancelButton: true,
      customClass: { confirmButton: "swal-btn-danger" },
      confirmButtonText: "Sí, borrar",
      cancelButtonText: "Cancelar",
    });
    if (!result.isConfirmed) return;
    await guardarDatoAnio(fila, {
      ajusteSaldo: fila.ajusteSaldo - (h.nuevo - h.anterior),
      historialSaldo: fila.historialSaldo.filter((_, i) => i !== idx),
    });
  };

  // Borra toda la corrección a mano del año (sirve también para las que se
  // hicieron antes de que existiera el historial).
  const borrarCorreccion = async (fila) => {
    if (fila.ajusteSaldo === 0 && fila.historialSaldo.length === 0) {
      Swal.fire({ icon: "info", title: "Sin correcciones", text: `${fila.nombre} no tiene el saldo corregido a mano en ${anio}.` });
      return;
    }
    const result = await Swal.fire({
      title: "¿Borrar corrección de saldo?",
      text: `El saldo vuelve al calculado (${fila.saldoCalculado}).`,
      icon: "warning",
      showCancelButton: true,
      customClass: { confirmButton: "swal-btn-danger" },
      confirmButtonText: "Sí, borrar",
      cancelButtonText: "Cancelar",
    });
    if (!result.isConfirmed) return;
    await guardarDatoAnio(fila, { ajusteSaldo: 0, historialSaldo: [] });
  };

  const guardarJustificada = async () => {
    const texto = textoJustif.trim();
    if (!texto) {
      setErrorJustif("La justificación es obligatoria");
      return;
    }
    const { fila, valor } = pedirJustif;
    const ahora = new Date();
    const fecha = `${ahora.toLocaleDateString("en-CA")} ${ahora.toTimeString().slice(0, 5)}`;
    const registro = {
      fecha,
      usuario: usuario?.nombre || usuario?.usuario || "",
      anterior: fila.saldo,
      nuevo: valor,
      justificacion: texto,
    };
    // Se guarda la diferencia con el calculado: los días que se carguen
    // después en Asistencia lo siguen descontando.
    await guardarDatoAnio(fila, {
      ajusteSaldo: valor - fila.saldoCalculado,
      historialSaldo: [...fila.historialSaldo, registro],
    });
    setPedirJustif(null);
  };

  const verJustificacion = (registros) => setJustifVer(registros);

  const loading = loadingPersonal || loadingDias;

  return (
    <div className="container mt-4" style={{ maxWidth: 1250 }}>
      <div className="d-flex align-items-center justify-content-between mb-3">
        <h2 className="mb-0">Vacaciones</h2>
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
        <span style={{ fontSize: "0.85rem", color: "#adb5bd" }}>
          Días por antigüedad al 31/12: {TRAMOS.map((t, i) => `${t.toLowerCase()}: ${escala[i]} días`).join(" - ")}
        </span>
      </div>

      {loading ? (
        <Spinner animation="border" className="d-block mx-auto my-5" />
      ) : (
        <div style={{ maxHeight: "65vh", overflowY: "auto" }}>
        <Table striped bordered hover className="text-center align-middle mb-0" size="sm">
          <thead className="table-dark" style={{ position: "sticky", top: 0, zIndex: 1 }}>
            <tr>
              <th>Personal</th>
              <th>Fecha alta</th>
              <th>Antigüedad</th>
              <th>{pendienteLabel}</th>
              <th>Días {anio}</th>
              <th>Días tomados</th>
              <th>Saldo</th>
              <th>Observaciones</th>
              <th>Acciones</th>
            </tr>
          </thead>
          <tbody>
            {filas.map((f) => (
              <tr key={f._id}>
                <td className="text-start ps-3">
                  {f.nombre}
                  {f.empresa === "TodoVial" && (
                    <span title="TodoVial" style={{ color: "#ffc107", marginLeft: 4 }}>*</span>
                  )}
                </td>
                <td>{fmtFecha(f.fechaAlta)}</td>
                <td>{textoAntiguedad(f.fechaAlta)}</td>
                <td>{f.pendiente || "-"}</td>
                <td>
                  <CeldaEditable {...propsCelda(f, "dias")}>
                    {f.dias}
                    {f.editado && <span style={{ color: "#ffc107", marginLeft: 4 }}>*</span>}
                  </CeldaEditable>
                </td>
                <td>
                  <span onClick={() => setTomadosId(f._id)} title="Tocá para ver el detalle" style={{ cursor: "pointer", padding: "0 6px", display: "inline-block", minWidth: 24 }}>
                    {f.tomados || "-"}
                  </span>
                </td>
                <td>
                  <CeldaEditable {...propsCelda(f, "saldo")}>
                    <SaldoBadge dias={f.saldo} />
                    {f.ajusteSaldo !== 0 && <span style={{ color: "#ffc107", marginLeft: 4 }}>*</span>}
                  </CeldaEditable>
                </td>
                <td className="text-start" style={{ minWidth: 180, maxWidth: 260 }}>
                  <CeldaEditable {...propsCelda(f, "observaciones")} tipo="text" ancho="100%">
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
                  </div>
                </td>
              </tr>
            ))}
            {filas.length === 0 && (
              <tr>
                <td colSpan={9} className="text-muted py-3">No hay personal activo.</td>
              </tr>
            )}
          </tbody>
        </Table>
        </div>
      )}
      {!loading && filas.some((f) => f.editado || f.ajusteSaldo !== 0) && (
        <p className="mt-2 mb-0" style={{ fontSize: "0.8rem", color: "#adb5bd" }}>
          <span style={{ color: "#ffc107" }}>*</span> Editado a mano. Los días rigen desde el año en que se cambiaron en adelante; el saldo corregido pasa al año siguiente.
        </p>
      )}

      {/* Modal Ver */}
      <Modal show={!!viendo} onHide={() => setViendoId(null)} centered size="lg">
        <Modal.Header closeButton>
          <Modal.Title>Vacaciones {anio} de {viendo?.nombre}</Modal.Title>
        </Modal.Header>
        <Modal.Body>
          <div className="d-flex justify-content-center gap-4 mb-3" style={{ fontSize: "1.05rem" }}>
            <span>{pendienteLabel}: {viendo?.pendiente}</span>
            <span>Días {anio}: {viendo?.dias}</span>
            <span>Tomados: {viendo?.tomados}</span>
            <span>Saldo: <SaldoBadge dias={viendo?.saldo ?? 0} /></span>
          </div>
          <Table bordered size="sm" className="text-center align-middle mb-3 mx-auto" style={{ maxWidth: 520 }}>
            <tbody>
              <tr><td className="text-start">{pendienteLabel}</td><td>{viendo?.pendiente}</td><td></td></tr>
              <tr><td className="text-start">+ Días {anio}</td><td>{viendo?.dias}</td><td></td></tr>
              <tr>
                <td className="text-start">− Días tomados</td>
                <td>
                  <Button size="sm" variant="outline-info" onClick={() => setTomadosId(viendo?._id)} title="Ver el detalle de los días tomados" style={{ minWidth: 40, padding: "0 10px" }}>
                    {viendo?.tomados}
                  </Button>
                </td>
                <td></td>
              </tr>
              <tr><td className="text-end">= Saldo</td><td>{viendo?.saldoCalculado}</td><td></td></tr>
              <tr>
                <td className="text-start">{viendo?.ajusteSaldo < 0 ? "−" : "+"} Corrección de saldo a mano</td>
                <td>{Math.abs(viendo?.ajusteSaldo ?? 0)}</td>
                <td style={{ width: 110 }}>
                  <div className="d-flex gap-1 justify-content-center align-items-center">
                  <AsyncButton
                    size="sm"
                    variant="outline-danger"
                    spinner={false}
                    style={{ fontSize: "0.7rem", padding: "0.05rem 0.4rem" }}
                    onClick={() => borrarCorreccion(viendo)}
                  >
                    Borrar
                  </AsyncButton>
                  <Button
                    size="sm"
                    variant="outline-info"
                    title="Ver justificación"
                    style={{ fontSize: "0.7rem", padding: "0.05rem 0.4rem" }}
                    onClick={() => verJustificacion(viendo?.historialSaldo || [])}
                  >
                    <i className="bi bi-eye"></i>
                  </Button>
                  </div>
                </td>
              </tr>
              <tr><td className="text-start">= Saldo definitivo</td><td><SaldoBadge dias={viendo?.saldo ?? 0} /></td><td></td></tr>
            </tbody>
          </Table>
          {viendo?.historialSaldo.length > 0 && (
            <>
              <h6 className="text-center fw-normal">Cambios de saldo</h6>
              <Table striped bordered hover className="text-center align-middle mb-3" size="sm">
                <thead className="table-dark">
                  <tr>
                    <th>Fecha</th>
                    <th>Usuario</th>
                    <th>Anterior</th>
                    <th>Nuevo</th>
                    <th>Diferencia</th>
                    <th>Acciones</th>
                  </tr>
                </thead>
                <tbody>
                  {viendo.historialSaldo.map((h, idx) => ({ h, idx })).reverse().map(({ h, idx }) => (
                    <tr key={idx}>
                      <td>{fmtFecha(h.fecha.slice(0, 10))} {h.fecha.slice(11)}</td>
                      <td>{h.usuario || "-"}</td>
                      <td>{h.anterior}</td>
                      <td>{h.nuevo}</td>
                      <td style={{ color: h.nuevo - h.anterior >= 0 ? "#198754" : "#dc3545" }}>
                        {h.nuevo - h.anterior > 0 ? "+" : ""}{h.nuevo - h.anterior}
                      </td>
                      <td>
                        <div className="d-flex gap-1 justify-content-center align-items-center">
                        <AsyncButton size="sm" variant="outline-danger" onClick={() => borrarCambioSaldo(viendo, idx)}>
                          Borrar
                        </AsyncButton>
                        <Button size="sm" variant="outline-info" title="Ver justificación" onClick={() => verJustificacion([h])}>
                          <i className="bi bi-eye"></i>
                        </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            </>
          )}
          {viendo?.observaciones && (
            <p className="text-center mb-3" style={{ color: "#adb5bd" }}>Observaciones: {viendo.observaciones}</p>
          )}
        </Modal.Body>
        <Modal.Footer>
          <Button variant="outline-secondary" onClick={() => setViendoId(null)}>Cerrar</Button>
        </Modal.Footer>
      </Modal>

      {/* Modal Días tomados */}
      <Modal show={!!filaTomados} onHide={() => setTomadosId(null)} centered>
        <Modal.Header closeButton>
          <Modal.Title>Días tomados {anio} de {filaTomados?.nombre}</Modal.Title>
        </Modal.Header>
        <Modal.Body>
          {filaTomados?.detalle.length === 0 ? (
            <p className="text-center text-muted my-4">No tiene días de vacaciones cargados en {anio}.</p>
          ) : (
            <div style={{ maxHeight: "55vh", overflowY: "auto" }}>
              <Table striped bordered hover className="text-center align-middle mb-0" size="sm">
                <thead className="table-dark" style={{ position: "sticky", top: 0, zIndex: 1 }}>
                  <tr>
                    <th>#</th>
                    <th>Fecha</th>
                    <th>Día</th>
                    <th>Observaciones</th>
                  </tr>
                </thead>
                <tbody>
                  {filaTomados?.detalle.map((r, i) => (
                    <tr key={r.fecha}>
                      <td>{i + 1}</td>
                      <td>{fmtFecha(r.fecha)}</td>
                      <td>{diaSemana(r.fecha)}</td>
                      <td className="text-start">{r.observaciones || "-"}</td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            </div>
          )}
        </Modal.Body>
        <Modal.Footer>
          <Button variant="outline-secondary" onClick={() => setTomadosId(null)}>Cerrar</Button>
        </Modal.Footer>
      </Modal>

      {/* Modal Justificación de la corrección de saldo */}
      <Modal show={!!pedirJustif} onHide={() => setPedirJustif(null)} centered>
        <Modal.Header closeButton>
          <Modal.Title>Justificación</Modal.Title>
        </Modal.Header>
        <Modal.Body>
          <p className="mb-3">
            Saldo de {pedirJustif?.fila.nombre}: de {pedirJustif?.fila.saldo} a {pedirJustif?.valor}
          </p>
          <Form.Group>
            <Form.Label>Justificación*</Form.Label>
            <Form.Control
              as="textarea"
              rows={3}
              autoFocus
              placeholder="¿Por qué se corrige el saldo?"
              value={textoJustif}
              isInvalid={!!errorJustif}
              onChange={(e) => {
                setTextoJustif(e.target.value);
                if (errorJustif) setErrorJustif("");
              }}
            />
            <Form.Control.Feedback type="invalid">{errorJustif}</Form.Control.Feedback>
          </Form.Group>
        </Modal.Body>
        <Modal.Footer>
          <Button variant="outline-secondary" onClick={() => setPedirJustif(null)}>Cancelar</Button>
          <AsyncButton variant="outline-success" onClick={guardarJustificada}>Guardar</AsyncButton>
        </Modal.Footer>
      </Modal>

      {/* Modal Ver justificación */}
      <Modal show={!!justifVer} onHide={() => setJustifVer(null)} centered>
        <Modal.Header closeButton>
          <Modal.Title>Justificación</Modal.Title>
        </Modal.Header>
        <Modal.Body>
          {justifVer?.length === 0 ? (
            <p className="text-center text-muted my-3">Sin justificaciones registradas.</p>
          ) : (
            justifVer?.map((h, i) => (
              <div key={i} className={i < justifVer.length - 1 ? "mb-3 pb-3 border-bottom border-secondary" : ""}>
                <div style={{ fontSize: "0.8rem", color: "#adb5bd" }}>
                  {fmtFecha(h.fecha.slice(0, 10))} {h.fecha.slice(11)} · {h.usuario || "-"} · de {h.anterior} a {h.nuevo}
                </div>
                <div style={{ whiteSpace: "pre-wrap" }}>{h.justificacion || "Sin justificación"}</div>
              </div>
            ))
          )}
        </Modal.Body>
        <Modal.Footer>
          <Button variant="outline-secondary" onClick={() => setJustifVer(null)}>Cerrar</Button>
        </Modal.Footer>
      </Modal>
    </div>
  );
};

export default Vacaciones;
