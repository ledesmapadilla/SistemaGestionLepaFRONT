import { useState, useEffect, useMemo, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { Button, Card, Col, Container, Form, Modal, Row, Spinner, Table } from "react-bootstrap";
import Swal from "sweetalert2";
import XLSXStyle from "xlsx-js-style";
import { obtenerTodosPendientes, guardarPendientes } from "../../../../helpers/queriesPendientes";
import { obtenerTodasReparaciones, guardarReparaciones } from "../../../../helpers/queriesReparaciones";
import { listarMaquinas } from "../../../../helpers/queriesMaquinas";
import { usePendientesModal } from "../../../../context/PendientesModalContext";
import { agregarTareaSemana } from "../../../../helpers/queriesTareasSemana";
import { normTexto } from "../../../../helpers/normTexto";
import {
  RESPONSABLES, ESTADOS, ESTADOS_REPUESTO, COLOR_ESTADO, PARTES, hoy, lunesSiguiente, sabadoDeSemana, parseFechaLocal,
  derivarFilasReparaciones, aplicarEdicionDerivada, aplicarTareaAReparaciones,
  aplicarReparacionATareas, docDeMaquina,
} from "./pendientesUtils";
import { useAuth } from "../../../../context/AuthContext";
import TarjetaVercel from "../../../shared/TarjetaVercel";

// El recuadro de uso de Vercel es solo para Nacho (como borrar cheques).
const esNacho = (usuario) =>
  String(usuario?.usuario || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .includes("nacho");

// Tareas que se listan en cada tarjeta antes de cortar con la leyenda "+ N tareas más".
// El tope existe para que el panel entre en una pantalla sin scroll.
const TAREAS_VISIBLES = 3;

// Línea vertical a los costados de la tarjeta: la mitad del alto, centrada.
const ESTILO_LINEA_LATERAL = {
  position: "absolute",
  top: "25%",
  height: "50%",
  width: "1px",
  backgroundColor: "rgba(255, 255, 255, 0.2)",
};

// Estilo estándar del proyecto para el botón ✕ que limpia un select de filtro.
const estiloX = {
  position: "absolute", right: "10px", top: "50%",
  transform: "translateY(-50%)", cursor: "pointer",
  color: "#fff", fontSize: "14px", fontWeight: "900",
  zIndex: 5, userSelect: "none",
};

const filaVacia = () => ({
  id: crypto.randomUUID(),
  fecha: hoy(),
  maquina: "",
  tarea: "",
  trabajoARealizar: "",
  trabajoRealizado: "",
  parte: "",
  estado: "Pendiente",
  observaciones: "",
});

// Celdas de texto largo: respetan los saltos de línea y cortan palabras largas.
const TEXTO_CELDA = { wordBreak: "break-word", whiteSpace: "pre-wrap" };

export default function Pendientes() {
  const navigate = useNavigate();
  const pendientesModal = usePendientesModal();
  const { usuario } = useAuth();
  const [modalResp, setModalResp] = useState(null);   // responsable abierto
  const [tareasPorResp, setTareasPorResp] = useState({});
  // Docs de reparaciones por máquina (fuente de las filas derivadas de Zamorano).
  const [docsReparaciones, setDocsReparaciones] = useState([]);
  // Todas las máquinas (mismas tarjetas que Mantenimiento > Reparaciones).
  const [maquinas, setMaquinas] = useState([]);
  const [editandoId, setEditandoId] = useState(null);
  const [derivadoEdit, setDerivadoEdit] = useState({}); // borrador de edición de fila derivada
  const [nuevas, setNuevas] = useState(() => new Set()); // tareas manuales nuevas sin guardar
  const cancelarRef = useRef(() => {});
  const [cargando, setCargando] = useState(true);
  // Filtros del modal. Por defecto se ven las activas (no terminadas/colocadas).
  const [filtroEstado, setFiltroEstado] = useState("activas");
  const [filtroMaquina, setFiltroMaquina] = useState("");
  const [filtroTarea, setFiltroTarea] = useState("");

  useEffect(() => {
    const cargar = async () => {
      try {
        const [resPend, resReps, resMaq] = await Promise.all([
          obtenerTodosPendientes(),
          obtenerTodasReparaciones(),
          listarMaquinas(),
        ]);

        if (resMaq?.ok) {
          const dataMaq = await resMaq.json();
          setMaquinas(Array.isArray(dataMaq) ? dataMaq : []);
        }

        if (resPend?.ok) {
          const data = await resPend.json();
          const mapa = {};
          (Array.isArray(data) ? data : []).forEach((doc) => {
            mapa[doc.responsable] = (doc.tareas || []).map((t) => ({
              ...t,
              id: t.id || crypto.randomUUID(),
            }));
          });
          setTareasPorResp(mapa);
        }

        if (resReps?.ok) {
          const docs = await resReps.json();
          setDocsReparaciones(Array.isArray(docs) ? docs : []);
        }
      } catch (error) {
        console.error("Error al cargar pendientes:", error);
      } finally {
        setCargando(false);
      }
    };
    cargar();
  }, []);

  // Salir del modo edición con Esc (descartando la fila nueva incompleta).
  useEffect(() => {
    const onKey = (e) => { if (e.key === "Escape") cancelarRef.current(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Si se abrió desde el resumen para un responsable, abrir su planilla directo.
  useEffect(() => {
    const nombre = pendientesModal?.respInicial;
    if (nombre) {
      const r = RESPONSABLES.find((x) => x.nombre === nombre);
      if (r) abrir(r);
      pendientesModal.consumirResp();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const tareas = modalResp ? tareasPorResp[modalResp.nombre] || [] : [];

  // Filas derivadas de reparaciones y repuestos (ver derivarFilasReparaciones).
  const derivadas = useMemo(() => derivarFilasReparaciones(docsReparaciones), [docsReparaciones]);

  // Filas de reparaciones/repuestos del responsable abierto (tolerante a espacios).
  const filasDerivadas = modalResp
    ? derivadas.filter((d) => (d.responsable || "").trim() === modalResp.nombre.trim())
    : [];

  // Máquinas para el select al cargar una tarea (todas las tarjetas de Reparaciones).
  // Las camionetas (Fiat, Nissan, Ranger) van juntas al final del listado.
  const CAMIONETAS = ["Fiat", "Nissan", "Ranger"];
  const maquinasReparaciones = [...new Set(maquinas.map((m) => m.maquina).filter(Boolean))]
    .sort((a, b) => {
      const ca = CAMIONETAS.indexOf(a);
      const cb = CAMIONETAS.indexOf(b);
      if (ca !== -1 && cb !== -1) return ca - cb;
      if (ca !== -1) return 1;
      if (cb !== -1) return -1;
      return a.localeCompare(b, "es", { numeric: true });
    });

  // Opciones de los filtros (a partir de todas las filas del responsable abierto).
  const filasModal = [...filasDerivadas, ...tareas];
  const maquinasUnicas = [...new Set(filasModal.map((f) => f.maquina).filter(Boolean))].sort();

  const coincideFiltro = (f) =>
    (filtroEstado === "" ||
      (filtroEstado === "activas"
        ? ["Pedido", "Pendiente", "En proceso"].includes(f.estado)
        : f.estado === filtroEstado)) &&
    (filtroMaquina === "" || f.maquina === filtroMaquina) &&
    // Buscador de problema: coincidencia parcial, sin mayúsculas, acentos ni espacios de más.
    normTexto(f.tarea).includes(normTexto(filtroTarea));

  const derivadasFiltradas = filasDerivadas.filter((f) => f.id === editandoId || coincideFiltro(f));
  const tareasFiltradas = tareas.filter((f) => f.id === editandoId || coincideFiltro(f));

  // Filas de la planilla en una sola lista, de la fecha más reciente a la más vieja.
  // Las derivadas de reparaciones/repuestos se distinguen de las manuales por tener `tipo`.
  const filasPlanilla = [...derivadasFiltradas, ...tareasFiltradas].sort((a, b) =>
    (b.fecha || "").localeCompare(a.fecha || "")
  );

  const setTareas = (nuevas) =>
    setTareasPorResp((prev) => ({ ...prev, [modalResp.nombre]: nuevas }));

  // Guarda en la base las tareas del responsable (guardado automático).
  const persistir = async (nuevas) => {
    const res = await guardarPendientes(modalResp.nombre, nuevas);
    if (!res?.ok) {
      Swal.fire({ icon: "error", title: "Error", text: "No se pudieron guardar los cambios" });
    }
    return res;
  };

  // Si la tarea está vinculada a una reparación (reparacionId), copia sus campos
  // comunes a esa reparación y guarda su máquina (sincronización interna).
  const sincronizarReparacionDesdeTarea = async (tarea) => {
    if (!tarea) return;
    const { docs, maquinas } = aplicarTareaAReparaciones(docsReparaciones, tarea);
    if (maquinas.length === 0) return;
    setDocsReparaciones(docs);
    await Promise.all(maquinas.map((mid) => guardarReparaciones(mid, docDeMaquina(docs, mid)?.reparaciones || [])));
  };

  // Inverso: sincroniza la(s) tarea(s) vinculadas a esta reparación (por vínculo
  // o por máquina + nombre).
  const sincronizarTareaDesdeReparacion = async (rep, maquinaNombre) => {
    if (!rep) return;
    const { mapa, responsables } = aplicarReparacionATareas(tareasPorResp, rep, maquinaNombre);
    if (responsables.length === 0) return;
    setTareasPorResp(mapa);
    await Promise.all(responsables.map((resp) => guardarPendientes(resp, mapa[resp])));
  };

  // Si la fila en edición es nueva y sin guardar, la descarta (evita que quede
  // una tarea incompleta —p. ej. sin máquina— y se persista en el próximo guardado).
  const descartarSiNueva = () => {
    if (editandoId && nuevas.has(editandoId)) {
      setTareas(tareas.filter((t) => t.id !== editandoId));
      setNuevas((prev) => { const n = new Set(prev); n.delete(editandoId); return n; });
    }
  };
  cancelarRef.current = () => { descartarSiNueva(); setEditandoId(null); };

  const limpiarFiltros = () => { setFiltroEstado("activas"); setFiltroMaquina(""); setFiltroTarea(""); };
  const abrir = (r) => { setModalResp(r); setEditandoId(null); limpiarFiltros(); };
  const cerrar = () => {
    descartarSiNueva();
    setModalResp(null);
    setEditandoId(null);
    limpiarFiltros();
    // Si Pendientes se abrió como modal (botón del foco), cerrar la planilla del
    // responsable cierra también ese modal contenedor. En la página /pendientes
    // el contenedor no está abierto, así que esto no tiene efecto.
    pendientesModal?.cerrar();
  };

  // Navega al módulo de reparaciones abriendo la máquina (y los repuestos) correspondientes.
  const irAReparaciones = (t) => {
    pendientesModal?.cerrar();
    navigate("/mantenimiento/reparaciones", {
      state: { maquinaId: t.maquinaId, repuestosDe: t.tipo === "repuesto" ? t.reparacionId : undefined },
    });
  };

  // Vincula la fila a "Tareas para la semana" del responsable abierto. Pide solo
  // el desde (obligatorio, sugiere el lunes que viene); el hasta es el sábado de esa semana.
  // El desde tiene que ser lunes: min (un lunes) + step="7" hace que el almanaque
  // solo habilite los lunes.
  const aSemanal = async (t) => {
    const escapar = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
    const titulo = escapar(t.maquina ? `${t.maquina} - ${t.tarea || ""}` : t.tarea || "");
    const { value: semana } = await Swal.fire({
      title: "Tarea para la semana",
      html: `
        <div class="text-start mb-2">${titulo}</div>
        <label class="text-start">Desde<input id="sem-desde" type="date" class="form-control" min="2024-01-01" step="7" value="${lunesSiguiente()}"></label>`,
      showCancelButton: true,
      confirmButtonText: "Agregar",
      cancelButtonText: "Cancelar",
      preConfirm: () => {
        const desde = document.getElementById("sem-desde").value;
        if (!desde) {
          Swal.showValidationMessage("La fecha desde es obligatoria");
          return false;
        }
        if (parseFechaLocal(desde).getDay() !== 1) {
          Swal.showValidationMessage("La fecha desde tiene que ser un lunes");
          return false;
        }
        return { desde, hasta: sabadoDeSemana(desde) };
      },
    });
    if (!semana) return;

    const res = await agregarTareaSemana(modalResp.nombre, {
      id: crypto.randomUUID(),
      origenId: t.id,
      tipo: t.tipo || "",
      desde: semana.desde,
      hasta: semana.hasta,
      fecha: t.fecha || "",
      maquina: t.maquina || "",
      tarea: t.tarea || "",
      estado: t.estado || "Pendiente",
      fechaTerminado: t.fechaTerminado || "",
      observaciones: t.observaciones || "",
    });
    if (res?.ok) {
      Swal.fire({ position: "center", icon: "success", title: "Agregada a la semana", showConfirmButton: false, timer: 1200, timerProgressBar: true });
    } else if (res?.status === 409) {
      Swal.fire({ icon: "info", title: "Ya está cargada", text: "Esta tarea ya está en esa semana." });
    } else {
      Swal.fire({ icon: "error", title: "Error", text: "No se pudo agregar la tarea a la semana" });
    }
  };

  // Exporta a Excel las tareas visibles del responsable abierto.
  const exportarExcelPendientes = () => {
    const nombre = modalResp?.nombre || "";
    const filas = [...derivadasFiltradas, ...tareasFiltradas];
    const headers = ["Fecha", "Máquina", "Problema", "Trabajo a realizar", "Trabajo realizado", "Parte", "Estado"];
    const cols = ["A", "B", "C", "D", "E", "F", "G"];
    const centerAlign = { horizontal: "center", vertical: "center" };
    const leftAlign = { horizontal: "left", vertical: "center" };

    const ws = {};
    ws["A1"] = { v: `TAREAS PENDIENTES - ${nombre.toUpperCase()}`, t: "s", s: { font: { bold: true, sz: 14 }, alignment: leftAlign } };
    ws["A2"] = { v: `Fecha: ${new Date().toLocaleDateString("es-AR")}`, t: "s", s: { alignment: leftAlign } };
    headers.forEach((h, i) => {
      ws[`${cols[i]}3`] = { v: h, t: "s", s: { font: { bold: true }, alignment: centerAlign } };
    });
    filas.forEach((f, idx) => {
      const row = idx + 4;
      const vals = [
        f.fecha ? f.fecha.split("-").reverse().join("/") : "-",
        f.maquina || "-",
        f.tarea || "-",
        f.trabajoARealizar || "-",
        f.trabajoRealizado || "-",
        f.parte || "-",
        f.estado || "-",
      ];
      vals.forEach((v, i) => {
        ws[`${cols[i]}${row}`] = { v: v ?? "-", t: "s", s: { alignment: i >= 2 && i <= 4 ? leftAlign : centerAlign } };
      });
    });

    ws["!ref"] = `A1:G${filas.length + 3}`;
    ws["!cols"] = [{ wch: 12 }, { wch: 16 }, { wch: 34 }, { wch: 34 }, { wch: 34 }, { wch: 14 }, { wch: 14 }];

    const libro = XLSXStyle.utils.book_new();
    XLSXStyle.utils.book_append_sheet(libro, ws, "Pendientes");
    XLSXStyle.writeFile(libro, `Pendientes_${nombre}.xlsx`);
  };

  const editarDerivado = (t) => {
    setEditandoId(t.id);
    setDerivadoEdit({
      fecha: t.fecha || "",
      tarea: t.tarea || "",
      // Los repuestos no tienen campos de trabajo: no se mandan, así no se pisan.
      ...(t.tipo === "reparacion"
        ? { trabajoARealizar: t.trabajoARealizar || "", trabajoRealizado: t.trabajoRealizado || "", parte: t.parte || "" }
        : {}),
      estado: t.estado,
      observaciones: t.observaciones || "",
    });
  };

  // Persiste los docs de reparaciones de la máquina afectada y avisa.
  const persistirDocsReparaciones = async (nuevosDocs, maquinaId, titulo) => {
    setDocsReparaciones(nuevosDocs);
    const docAfectado = nuevosDocs.find((d) => String(d.maquina?._id) === String(maquinaId));
    const res = await guardarReparaciones(maquinaId, docAfectado?.reparaciones || []);
    if (res?.ok) {
      Swal.fire({ position: "center", icon: "success", title: titulo, showConfirmButton: false, timer: 1200, timerProgressBar: true });
    } else {
      Swal.fire({ icon: "error", title: "Error", text: "No se pudieron guardar los cambios" });
    }
    return res;
  };

  // Guarda todos los campos editados en la reparación o repuesto de origen.
  const guardarDerivado = async (t) => {
    const nuevosDocs = aplicarEdicionDerivada(docsReparaciones, t, derivadoEdit);
    setEditandoId(null);
    const docAf = docDeMaquina(nuevosDocs, t.maquinaId);
    // Guardado y sincronización (si la reparación está vinculada a una tarea) en paralelo.
    await Promise.all([
      persistirDocsReparaciones(nuevosDocs, t.maquinaId, "Guardado"),
      t.tipo === "reparacion"
        ? sincronizarTareaDesdeReparacion(docAf?.reparaciones?.[t.reparacionIndex], t.maquina)
        : Promise.resolve(),
    ]);
  };

  // Borra la reparación (o el repuesto) de origen.
  const borrarDerivado = async (t) => {
    const { isConfirmed } = await Swal.fire({
      title: t.tipo === "repuesto" ? "¿Eliminar repuesto?" : "¿Eliminar reparación?",
      icon: "warning",
      showCancelButton: true,
      customClass: { confirmButton: "swal-btn-danger" },
      confirmButtonText: "Sí, borrar",
      cancelButtonText: "Cancelar",
    });
    if (!isConfirmed) return;
    const nuevosDocs = docsReparaciones.map((doc) => {
      if (String(doc.maquina?._id) !== String(t.maquinaId)) return doc;
      let reparaciones;
      if (t.tipo === "reparacion") {
        reparaciones = (doc.reparaciones || []).filter((r, ri) => ri !== t.reparacionIndex);
      } else {
        reparaciones = (doc.reparaciones || []).map((r, ri) =>
          ri !== t.reparacionIndex ? r : { ...r, repuestos: (r.repuestos || []).filter((rep, pi) => pi !== t.repuestoIndex) }
        );
      }
      return { ...doc, reparaciones };
    });
    setEditandoId((prev) => (prev === t.id ? null : prev));
    await persistirDocsReparaciones(nuevosDocs, t.maquinaId, t.tipo === "repuesto" ? "Repuesto eliminado" : "Reparación eliminada");
  };

  const agregar = () => {
    const nueva = filaVacia();
    setTareas([...tareas, nueva]);
    setEditandoId(nueva.id);
    setNuevas((prev) => new Set(prev).add(nueva.id));
  };
  const editar = (id, campo, valor) =>
    setTareas(tareas.map((t) => {
      if (t.id !== id) return t;
      const actualizada = { ...t, [campo]: valor };
      // Al pasar a "Terminado" se congela el conteo guardando la fecha; si se
      // reabre la tarea, se limpia para que vuelva a sumar.
      if (campo === "estado") {
        actualizada.fechaTerminado = valor === "Terminado" ? (t.fechaTerminado || hoy()) : "";
      }
      return actualizada;
    }));

  const finalizarEdicion = async () => {
    const id = editandoId;
    const fila = tareas.find((t) => t.id === id);
    if (fila && !(fila.tarea || "").trim()) {
      return Swal.fire({ icon: "warning", title: "Atención", text: "El problema es obligatorio." });
    }
    if (fila && !(fila.maquina || "").trim()) {
      return Swal.fire({ icon: "warning", title: "Atención", text: "La máquina es obligatoria." });
    }
    setEditandoId(null);
    setNuevas((prev) => { const n = new Set(prev); n.delete(id); return n; });
    // Guardado y sincronización en paralelo.
    const [res] = await Promise.all([
      persistir(tareas),
      sincronizarReparacionDesdeTarea(fila),
    ]);
    if (res?.ok) {
      Swal.fire({ position: "center", icon: "success", title: "Guardado", showConfirmButton: false, timer: 1200, timerProgressBar: true });
    }
  };

  const borrar = async (id) => {
    const { isConfirmed } = await Swal.fire({
      title: "¿Eliminar tarea?",
      icon: "warning",
      showCancelButton: true,
      customClass: { confirmButton: "swal-btn-danger" },
      confirmButtonText: "Sí, borrar",
    });
    if (!isConfirmed) return;
    const nuevas = tareas.filter((t) => t.id !== id);
    setTareas(nuevas);
    setEditandoId((prev) => (prev === id ? null : prev));
    await persistir(nuevas);
    Swal.fire({ position: "center", icon: "success", title: "Tarea eliminada", showConfirmButton: false, timer: 1200, timerProgressBar: true });
  };

  // Devuelve las tareas activas del responsable, de la más reciente a la más vieja.
  // Las fechas son "YYYY-MM-DD", así que se ordenan comparando el string.
  const obtenerTareasActivasDeResponsable = (nombre) => {
    const derivadasResp = derivadas.filter((d) => (d.responsable || "").trim() === nombre.trim());
    const manuales = tareasPorResp[nombre] || [];
    return [...derivadasResp, ...manuales]
      .filter((t) => t.estado === "Pendiente" || t.estado === "En proceso")
      .sort((a, b) => (b.fecha || "").localeCompare(a.fecha || ""));
  };

  return (
    <Container className="py-4" style={{ maxWidth: 1240 }}>
      <h2 className="mb-4 fw-bold text-center">Pendientes</h2>

      {/* Tarjetas a la izquierda y, para Nacho, el uso de Vercel/MongoDB a la
          derecha: así se ve todo sin scroll. En pantallas chicas baja abajo. */}
      <div className="d-flex flex-wrap flex-lg-nowrap justify-content-center align-items-start gap-4">
      <div style={{ flex: "1 1 560px", maxWidth: 900, minWidth: 0 }}>
      <Row xs={1} sm={2} md={3} lg={3} className="g-3 mx-auto justify-content-center" style={{ maxWidth: 900 }}>
        {RESPONSABLES.map((r) => {
          const activeTasks = obtenerTareasActivasDeResponsable(r.nombre);

          return (
            <Col key={r.nombre}>
              <Card
                className="h-100 shadow-sm border-0 position-relative"
                style={{ cursor: "pointer", transition: "transform 0.15s, box-shadow 0.15s" }}
                onClick={() => abrir(r)}
                onMouseEnter={(e) => {
                  e.currentTarget.style.transform = "translateY(-4px)";
                  e.currentTarget.style.boxShadow = "0 8px 20px rgba(0,0,0,0.15)";
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.transform = "translateY(0)";
                  e.currentTarget.style.boxShadow = "";
                }}
              >
                {/* Líneas de cierre: media altura, centradas, a cada lado. Separan tarjeta de tarjeta. */}
                <div style={{ ...ESTILO_LINEA_LATERAL, left: 0 }} />
                <div style={{ ...ESTILO_LINEA_LATERAL, right: 0 }} />

                <Card.Body className="d-flex flex-column align-items-center text-center py-3">
                  <div
                    className="rounded-circle d-flex align-items-center justify-content-center mb-2"
                    style={{ width: 44, height: 44, backgroundColor: r.color + "1a" }}
                  >
                    <i className="bi bi-person-fill fs-5" style={{ color: r.color }} />
                  </div>
                  <Card.Title
                    className="fw-normal mb-2 d-flex align-items-center justify-content-center gap-2"
                    style={{ fontSize: "1rem" }}
                  >
                    {r.nombre}
                    {activeTasks.length > 0 && (
                      <span
                        className="badge rounded-pill text-white fw-bold"
                        title="Tareas pendientes o en proceso"
                        style={{ backgroundColor: r.color, fontSize: "0.7rem" }}
                      >
                        {activeTasks.length}
                      </span>
                    )}
                  </Card.Title>

                  {activeTasks.length === 0 ? (
                    <span className="text-muted fst-italic small">Sin pendientes</span>
                  ) : (
                    <div className="text-start w-100" style={{ fontSize: "0.8rem", lineHeight: 1.5 }}>
                      {activeTasks.slice(0, TAREAS_VISIBLES).map((t) => (
                        <div key={t.id} className="text-truncate" style={{ color: "#adb5bd" }}>
                          • {t.maquina ? `${t.maquina} - ${t.tarea}` : t.tarea}
                        </div>
                      ))}
                      {activeTasks.length > TAREAS_VISIBLES && (
                        <div className="fst-italic" style={{ color: "#adb5bd" }}>
                          + {activeTasks.length - TAREAS_VISIBLES}{" "}
                          {activeTasks.length - TAREAS_VISIBLES === 1 ? "tarea más" : "tareas más"}
                        </div>
                      )}
                    </div>
                  )}
                </Card.Body>
                <div style={{ height: 4, backgroundColor: r.color, borderRadius: "0 0 .375rem .375rem" }} />
              </Card>
            </Col>
          );
        })}
      </Row>

      {/* ── Tareas para la semana: tarjeta aparte, de media grilla y con otro estilo.
          Lleva a la página TareasSemana. ── */}
      <div className="mx-auto mt-3" style={{ maxWidth: 450 }}>
        <Card
          className="shadow-sm"
          style={{
            cursor: "pointer",
            border: "1px dashed rgba(32, 201, 151, 0.6)",
            background: "linear-gradient(135deg, rgba(32,201,151,0.12), rgba(32,201,151,0.04))",
            transition: "transform 0.15s, box-shadow 0.15s",
          }}
          onClick={() => {
            pendientesModal?.cerrar();
            navigate("/pendientes/semana");
          }}
          onMouseEnter={(e) => {
            e.currentTarget.style.transform = "translateY(-4px)";
            e.currentTarget.style.boxShadow = "0 8px 20px rgba(0,0,0,0.15)";
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.transform = "translateY(0)";
            e.currentTarget.style.boxShadow = "";
          }}
        >
          <Card.Body className="d-flex align-items-center justify-content-center gap-3 py-2">
            <div
              className="rounded-circle d-flex align-items-center justify-content-center"
              style={{ width: 44, height: 44, backgroundColor: "rgba(32,201,151,0.15)" }}
            >
              <i className="bi bi-calendar-week fs-5" style={{ color: "#20c997" }} />
            </div>
            <div className="text-start">
              <div className="fw-normal" style={{ fontSize: "1.05rem" }}>Tareas para la semana</div>
              <div className="small" style={{ color: "#adb5bd" }}>Planificación semanal del equipo</div>
            </div>
            <i className="bi bi-chevron-right ms-2" style={{ color: "#20c997" }} />
          </Card.Body>
        </Card>
      </div>
      </div>

      {/* ── Uso de Vercel y MongoDB: solo Nacho ── */}
      {esNacho(usuario) && <TarjetaVercel vertical />}
      </div>

      {/* ── Modal de tareas del responsable ── */}
      <Modal show={!!modalResp} onHide={cerrar} centered scrollable dialogClassName="modal-planilla">
        <Modal.Header closeButton>
          <Modal.Title>Pendientes - {modalResp?.nombre}</Modal.Title>
        </Modal.Header>
        <Modal.Body>
          <div className="d-flex justify-content-between align-items-center mb-3">
            <span className="text-muted">Fecha: {new Date().toLocaleDateString("es-AR")}</span>
            <div className="d-flex gap-2">
              <Button size="sm" variant="outline-light" onClick={exportarExcelPendientes}>Excel</Button>
              <Button size="sm" variant="outline-primary" onClick={agregar}>Agregar tarea</Button>
            </div>
          </div>

          {!cargando && (
            <div className="d-flex gap-2 mb-3 flex-wrap">
              <div className="position-relative" style={{ width: 270 }}>
                <Form.Select
                  size="sm"
                  value={filtroEstado}
                  onChange={(e) => setFiltroEstado(e.target.value)}
                  style={{ minWidth: 0, ...(filtroEstado !== "" ? { backgroundImage: "none" } : {}) }}
                >
                  <option value="activas">Pedido / Pendiente / En proceso</option>
                  <option value="Pedido">Pedido</option>
                  <option value="Pendiente">Pendiente</option>
                  <option value="En proceso">En proceso</option>
                  <option value="En taller">En taller</option>
                  <option value="Colocado">Colocado</option>
                  <option value="Terminado">Terminado</option>
                  <option value="">Todos</option>
                </Form.Select>
                {filtroEstado !== "" && (
                  <span onClick={() => setFiltroEstado("")} style={estiloX}>✕</span>
                )}
              </div>
              <div className="position-relative" style={{ width: 200 }}>
                <Form.Select
                  size="sm"
                  value={filtroMaquina}
                  onChange={(e) => setFiltroMaquina(e.target.value)}
                  style={{ minWidth: 0, ...(filtroMaquina ? { backgroundImage: "none" } : {}) }}
                >
                  <option value="">Máquina (todas)</option>
                  {maquinasUnicas.map((m) => (<option key={m} value={m}>{m}</option>))}
                </Form.Select>
                {filtroMaquina && (
                  <span onClick={() => setFiltroMaquina("")} style={estiloX}>✕</span>
                )}
              </div>
              <div className="position-relative" style={{ width: 280 }}>
                <Form.Control
                  size="sm"
                  placeholder="Buscar problema..."
                  value={filtroTarea}
                  onChange={(e) => setFiltroTarea(e.target.value)}
                  style={{ minWidth: 0, paddingRight: "1.8rem" }}
                />
                {filtroTarea && (
                  <span onClick={() => setFiltroTarea("")} style={estiloX}>✕</span>
                )}
              </div>
            </div>
          )}

          {cargando ? (
            <Spinner animation="border" className="d-block mx-auto my-4" />
          ) : (
          <div style={{ maxHeight: "60vh", overflowY: "auto" }}>
            <Table striped bordered hover size="sm" className="text-center align-middle mb-0" style={{ tableLayout: "fixed", width: "100%", fontSize: "0.85rem" }}>
              <thead className="table-dark" style={{ position: "sticky", top: 0, zIndex: 1 }}>
                <tr>
                  <th style={{ width: 90 }}>Fecha</th>
                  <th style={{ width: 120 }}>Máquina</th>
                  <th>Problema</th>
                  <th>Trabajo a realizar</th>
                  <th>Trabajo realizado</th>
                  <th style={{ width: 110 }}>Parte</th>
                  <th style={{ width: 100 }}>Estado</th>
                  <th style={{ width: 275 }}>Acciones</th>
                </tr>
              </thead>
              <tbody>
                {filasPlanilla.length === 0 && (
                  <tr>
                    <td colSpan={8} className="text-muted py-3">Sin tareas cargadas</td>
                  </tr>
                )}
                {filasPlanilla.map((t) => {
                  // Fila derivada de una reparación o repuesto.
                  if (t.tipo) {
                  const enEdicion = editandoId === t.id;
                  const esReparacion = t.tipo === "reparacion";
                  const setDer = (campo) => (e) => setDerivadoEdit((p) => ({ ...p, [campo]: e.target.value }));
                  // Trabajo a realizar / realizado: solo las reparaciones los tienen.
                  const textoDerivado = (campo) =>
                    !esReparacion ? (
                      <span className="text-muted">-</span>
                    ) : enEdicion ? (
                      <Form.Control as="textarea" rows={2} size="sm" value={derivadoEdit[campo] || ""} onChange={setDer(campo)} />
                    ) : (
                      t[campo] || "-"
                    );
                  return (
                  <tr key={t.id} style={{ backgroundColor: "#fbfbf3" }}>
                    <td>
                      {enEdicion && esReparacion ? (
                        <Form.Control size="sm" type="date" value={derivadoEdit.fecha || ""} onChange={setDer("fecha")} />
                      ) : (
                        t.fecha ? t.fecha.split("-").reverse().join("/") : "-"
                      )}
                    </td>
                    <td>{t.maquina || "-"}</td>
                    <td className="text-start" style={TEXTO_CELDA}>
                      {enEdicion ? (
                        <Form.Control as="textarea" rows={2} size="sm" value={derivadoEdit.tarea || ""} onChange={setDer("tarea")} />
                      ) : (
                        t.tarea || "-"
                      )}
                    </td>
                    <td className="text-start" style={TEXTO_CELDA}>{textoDerivado("trabajoARealizar")}</td>
                    <td className="text-start" style={TEXTO_CELDA}>{textoDerivado("trabajoRealizado")}</td>
                    <td>
                      {enEdicion && esReparacion ? (
                        <Form.Select size="sm" value={derivadoEdit.parte || ""} onChange={setDer("parte")}>
                          <option value="">—</option>
                          {PARTES.map((p) => (<option key={p} value={p}>{p}</option>))}
                        </Form.Select>
                      ) : (
                        (esReparacion && t.parte) || "-"
                      )}
                    </td>
                    <td>
                      {enEdicion ? (
                        <Form.Select size="sm" value={derivadoEdit.estado} onChange={setDer("estado")}>
                          {(t.tipo === "repuesto" ? ESTADOS_REPUESTO : ESTADOS).map((s) => (
                            <option key={s} value={s}>{s}</option>
                          ))}
                        </Form.Select>
                      ) : (
                        <span style={{ color: COLOR_ESTADO[t.estado] || "#dee2e6", fontWeight: 600 }}>{t.estado || "-"}</span>
                      )}
                    </td>
                    <td>
                      <div className="d-flex gap-1 justify-content-center align-items-center flex-nowrap">
                        {enEdicion ? (
                          <Button size="sm" className="btn-compacto" variant="outline-success" onClick={() => guardarDerivado(t)}>Listo</Button>
                        ) : (
                          <Button size="sm" className="btn-compacto" variant="outline-warning" onClick={() => editarDerivado(t)}>Editar</Button>
                        )}
                        <Button size="sm" className="btn-compacto" variant="outline-danger" onClick={() => borrarDerivado(t)}>Borrar</Button>
                        <Button
                          size="sm"
                          className="btn-compacto"
                          variant={t.tipo === "repuesto" ? "outline-info" : "outline-secondary"}
                          onClick={() => irAReparaciones(t)}
                        >
                          {t.tipo === "repuesto" ? "Repuestos" : "Reparación"}
                        </Button>
                        <Button size="sm" className="btn-compacto" variant="outline-light" disabled={enEdicion} onClick={() => aSemanal(t)}>A semanal</Button>
                      </div>
                    </td>
                  </tr>
                  );
                  }

                  // Fila de tarea manual.
                  const editando = editandoId === t.id;
                  const textoManual = (campo) =>
                    editando ? (
                      <Form.Control as="textarea" rows={2} size="sm" value={t[campo] || ""} onChange={(e) => editar(t.id, campo, e.target.value)} />
                    ) : (
                      t[campo] || "-"
                    );
                  return (
                      <tr key={t.id}>
                        <td>
                          {editando ? (
                            <Form.Control size="sm" type="date" value={t.fecha} onChange={(e) => editar(t.id, "fecha", e.target.value)} />
                          ) : (
                            t.fecha ? t.fecha.split("-").reverse().join("/") : "-"
                          )}
                        </td>
                        <td>
                          {editando ? (
                            <Form.Select
                              size="sm"
                              value={t.maquina || ""}
                              onChange={(e) => editar(t.id, "maquina", e.target.value)}
                            >
                              <option value="">Seleccionar...</option>
                              {maquinasReparaciones.map((m) => (<option key={m} value={m}>{m}</option>))}
                              <option value="Otra">Otra</option>
                            </Form.Select>
                          ) : (
                            t.maquina || "-"
                          )}
                        </td>
                        <td className="text-start" style={TEXTO_CELDA}>{textoManual("tarea")}</td>
                        <td className="text-start" style={TEXTO_CELDA}>{textoManual("trabajoARealizar")}</td>
                        <td className="text-start" style={TEXTO_CELDA}>{textoManual("trabajoRealizado")}</td>
                        <td>
                          {editando ? (
                            <Form.Select size="sm" value={t.parte || ""} onChange={(e) => editar(t.id, "parte", e.target.value)}>
                              <option value="">—</option>
                              {PARTES.map((p) => (<option key={p} value={p}>{p}</option>))}
                            </Form.Select>
                          ) : (
                            t.parte || "-"
                          )}
                        </td>
                        <td>
                          {editando ? (
                            <Form.Select size="sm" value={t.estado} onChange={(e) => editar(t.id, "estado", e.target.value)}>
                              {ESTADOS.map((s) => (<option key={s} value={s}>{s}</option>))}
                            </Form.Select>
                          ) : (
                            <span style={{ color: COLOR_ESTADO[t.estado] || "#dee2e6", fontWeight: 600 }}>{t.estado || "-"}</span>
                          )}
                        </td>
                        <td>
                          <div className="d-flex gap-1 justify-content-center flex-nowrap">
                            {editando ? (
                              <Button size="sm" className="btn-compacto" variant="outline-success" onClick={finalizarEdicion}>Listo</Button>
                            ) : (
                              <Button size="sm" className="btn-compacto" variant="outline-warning" onClick={() => setEditandoId(t.id)}>Editar</Button>
                            )}
                            <Button size="sm" className="btn-compacto" variant="outline-danger" onClick={() => borrar(t.id)}>Borrar</Button>
                            <Button size="sm" className="btn-compacto" variant="outline-light" disabled={editando} onClick={() => aSemanal(t)}>A semanal</Button>
                          </div>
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
          <Button variant="outline-secondary" onClick={cerrar}>Cerrar</Button>
        </Modal.Footer>
      </Modal>
    </Container>
  );
}
