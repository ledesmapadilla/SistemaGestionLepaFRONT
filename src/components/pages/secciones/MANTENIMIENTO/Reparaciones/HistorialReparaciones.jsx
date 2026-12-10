import { useState, useEffect, useMemo } from "react";
import { Container, Button, Table, Form, Spinner } from "react-bootstrap";
import Swal from "sweetalert2";
import XLSXStyle from "xlsx-js-style";
import DetalleRepuestos from "./DetalleRepuestos";
import NuevaReparacionModal from "./NuevaReparacionModal";
import {
  obtenerReparacionesPorMaquina,
  guardarReparaciones,
} from "../../../../../helpers/queriesReparaciones";
import { obtenerTodosPendientes, guardarPendientes } from "../../../../../helpers/queriesPendientes";
import { PARTES, RESPONSABLES } from "../../PENDIENTES/pendientesUtils";
import { normTexto } from "../../../../../helpers/normTexto";

const ESTADOS = ["Pendiente", "En proceso", "Terminado"];
const COLOR_ESTADO = { Pendiente: "#6c757d", "En proceso": "#ffc107", Terminado: "#198754" };
// Reparaciones viejas sin responsable: quedan con Zamorano (regla anterior).
const RESP_DEFECTO = "Zamorano";
const respDe = (f) => f.responsable || f.pendResp || RESP_DEFECTO;
// Celdas de texto largo: respetan los saltos de línea y cortan palabras largas.
const TEXTO_CELDA = { wordBreak: "break-word", whiteSpace: "pre-wrap" };

const hoy = () => new Date().toISOString().split("T")[0];
const filaVacia = () => ({
  id: crypto.randomUUID(),
  fecha: hoy(),
  problema: "",
  trabajoARealizar: "",
  trabajoRealizado: "",
  parte: "",
  responsable: RESP_DEFECTO,
  prioridad: "Normal",
  estado: "Pendiente",
  maquinaParada: false,
  observaciones: "",
});

function HistorialReparaciones({ maquina, onVolver, onCambio, abrirRepuestosDe }) {
  const [filas, setFilas] = useState([]);
  const [docsPendientes, setDocsPendientes] = useState([]); // docs de Pendientes (para editar/borrar sus tareas)
  const [pendEdit, setPendEdit] = useState({}); // borrador de edición de tarea de pendientes
  const [repuestosSel, setRepuestosSel] = useState(null);
  const [cargando, setCargando] = useState(true);
  const [editandoId, setEditandoId] = useState(null);
  const [mostrarNueva, setMostrarNueva] = useState(false); // modal de alta
  const [filtroProblema, setFiltroProblema] = useState("");
  const [filtroParte, setFiltroParte] = useState("");
  const [filtroEstado, setFiltroEstado] = useState("activas");

  useEffect(() => {
    const cargar = async () => {
      setCargando(true);
      try {
        const [res, resPend] = await Promise.all([
          obtenerReparacionesPorMaquina(maquina?._id),
          obtenerTodosPendientes(),
        ]);
        if (res?.ok) {
          const data = await res.json();
          const items = (data?.reparaciones || []).map((r) => ({
            ...r,
            id: r.id || crypto.randomUUID(),
          }));
          setFilas(items);
          // Si venimos desde Pendientes con un repuesto, abrimos su detalle.
          if (abrirRepuestosDe && items.some((f) => f.id === abrirRepuestosDe)) {
            setRepuestosSel(abrirRepuestosDe);
          }
        }
        // Docs de Pendientes (para mostrar/editar/borrar sus tareas por máquina).
        if (resPend?.ok) {
          const docs = await resPend.json();
          setDocsPendientes(Array.isArray(docs) ? docs : []);
        }
      } catch (error) {
        console.error("Error al cargar reparaciones:", error);
      } finally {
        setCargando(false);
      }
    };
    if (maquina?._id) cargar();
    else setCargando(false);
  }, [maquina?._id, abrirRepuestosDe]);

  // Guarda el estado actual de las filas en la base (guardado automático).
  const persistir = async (nuevasFilas) => {
    const res = await guardarReparaciones(maquina?._id, nuevasFilas);
    if (!res?.ok) {
      Swal.fire({ icon: "error", title: "Error", text: "No se pudieron guardar los cambios" });
    } else if (onCambio) {
      onCambio(
        nuevasFilas.some((f) => f.estado === "Pendiente" || f.estado === "En proceso")
      );
    }
    return res;
  };

  // Salir del modo edición con la tecla Esc
  useEffect(() => {
    const onKey = (e) => { if (e.key === "Escape") setEditandoId(null); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Alta desde el modal (NuevaReparacionModal): agrega la fila y la guarda.
  const guardarNueva = async (datos) => {
    const nuevasFilas = [...filas, { ...filaVacia(), ...datos }];
    const res = await persistir(nuevasFilas);
    if (res?.ok) {
      setFilas(nuevasFilas);
      Swal.fire({
        position: "center",
        icon: "success",
        title: "Reparación guardada",
        showConfirmButton: false,
        timer: 1500,
        timerProgressBar: true,
      });
    }
    return res;
  };
  const editar = (id, campo, valor) =>
    setFilas((p) => p.map((f) => (f.id === id ? { ...f, [campo]: valor } : f)));
  const borrar = async (id) => {
    const { isConfirmed } = await Swal.fire({
      title: "¿Eliminar reparación?",
      icon: "warning",
      showCancelButton: true,
      customClass: { confirmButton: "swal-btn-danger" },
      confirmButtonText: "Sí, borrar",
    });
    if (!isConfirmed) return;
    const nuevas = filas.filter((f) => f.id !== id);
    setFilas(nuevas);
    setEditandoId((prev) => (prev === id ? null : prev));
    await persistir(nuevas);
    Swal.fire({
      position: "center",
      icon: "success",
      title: "Reparación eliminada",
      showConfirmButton: false,
      timer: 1500,
      timerProgressBar: true,
    });
  };

  const finalizarEdicion = async () => {
    const fila = filas.find((f) => f.id === editandoId);
    if (fila && !(fila.problema || "").trim()) {
      return Swal.fire({ icon: "warning", title: "Atención", text: "El problema es obligatorio." });
    }
    if (fila && !fila.parte) {
      return Swal.fire({ icon: "warning", title: "Atención", text: "La parte es obligatoria." });
    }
    setEditandoId(null);
    // El guardado y la sincronización van en paralelo (2 llamadas independientes).
    const [res] = await Promise.all([
      persistir(filas),
      sincronizarPendienteDesdeReparacion(fila),
    ]);
    if (res?.ok) {
      Swal.fire({
        position: "center",
        icon: "success",
        title: "Reparación guardada",
        showConfirmButton: false,
        timer: 1500,
        timerProgressBar: true,
      });
    }
  };

  const guardarRepuestos = async (filaId, repuestos) => {
    const nuevasFilas = filas.map((f) =>
      f.id === filaId ? { ...f, repuestos } : f
    );
    setFilas(nuevasFilas);
    return await guardarReparaciones(maquina?._id, nuevasFilas);
  };

  // Buscador de problema: coincidencia parcial, sin mayúsculas, acentos ni espacios de más.
  const buscaProblema = normTexto(filtroProblema);
  // El filtro ofrece todas las partes del listado, más las que existan en datos
  // viejos y ya no estén en PARTES.
  const partesUnicas = useMemo(
    () =>
      [...new Set([...PARTES, ...filas.map((f) => f.parte).filter(Boolean)])].sort((a, b) =>
        a.localeCompare(b)
      ),
    [filas]
  );
  const filasFiltradas = useMemo(
    () =>
      filas.filter(
        (f) =>
          // La fila en edición no se filtra hasta confirmar con "Listo"
          f.id === editandoId ||
          (normTexto(f.problema).includes(buscaProblema) &&
            (!filtroParte || f.parte === filtroParte) &&
            (filtroEstado === "" ||
              (filtroEstado === "activas"
                ? f.estado === "Pendiente" || f.estado === "En proceso"
                : f.estado === filtroEstado)))
      ),
    [filas, buscaProblema, filtroParte, filtroEstado, editandoId]
  );

  // Tareas de Pendientes asignadas a esta máquina (derivadas de los docs).
  const pendientesMaquina = useMemo(() => {
    const nombreMaq = (maquina?.maquina || "").trim().toLowerCase();
    const rows = [];
    docsPendientes.forEach((doc) => {
      (doc.tareas || []).forEach((t) => {
        if ((t.maquina || "").trim().toLowerCase() === nombreMaq) {
          rows.push({
            id: `pend-${doc.responsable}-${t.id}`,
            taskId: t.id,
            responsable: doc.responsable,
            fecha: t.fecha || "",
            problema: t.tarea || "",
            trabajoARealizar: t.trabajoARealizar || "",
            trabajoRealizado: t.trabajoRealizado || "",
            parte: t.parte || "",
            estado: t.estado || "",
            observaciones: t.observaciones || "",
          });
        }
      });
    });
    return rows;
  }, [docsPendientes, maquina?.maquina]);

  const editarPendiente = (t) => {
    setEditandoId(t.id);
    setPendEdit({
      fecha: t.fecha || "",
      problema: t.problema || "",
      trabajoARealizar: t.trabajoARealizar || "",
      trabajoRealizado: t.trabajoRealizado || "",
      parte: t.parte || "",
      estado: t.estado || "Pendiente",
      observaciones: t.observaciones || "",
    });
  };

  const persistirPendientes = async (nuevosDocs, responsable, titulo) => {
    setDocsPendientes(nuevosDocs);
    const doc = nuevosDocs.find((d) => d.responsable === responsable);
    const res = await guardarPendientes(responsable, doc?.tareas || []);
    if (res?.ok) {
      Swal.fire({ position: "center", icon: "success", title: titulo, showConfirmButton: false, timer: 1200, timerProgressBar: true });
    } else {
      Swal.fire({ icon: "error", title: "Error", text: "No se pudieron guardar los cambios" });
    }
    return res;
  };

  // Sincroniza la(s) tarea(s) de Pendientes vinculadas a esta reparación. Empareja
  // por vínculo (pendResp/pendTaskId) o, si no lo tiene, por máquina + nombre.
  const sincronizarPendienteDesdeReparacion = async (fila) => {
    if (!fila) return;
    const nombreMaq = (maquina?.maquina || "").trim().toLowerCase();
    const nombreRep = (fila.problema || "").trim().toLowerCase();
    const afectados = new Set();
    const nuevosDocs = docsPendientes.map((doc) => {
      const tareas = (doc.tareas || []).map((task) => {
        const porVinculo = fila.pendResp && fila.pendTaskId && doc.responsable === fila.pendResp && task.id === fila.pendTaskId;
        const porNombre = (task.maquina || "").trim().toLowerCase() === nombreMaq && (task.tarea || "").trim().toLowerCase() === nombreRep;
        if (porVinculo || porNombre) {
          afectados.add(doc.responsable);
          return {
            ...task,
            fecha: fila.fecha,
            tarea: fila.problema,
            trabajoARealizar: fila.trabajoARealizar || "",
            trabajoRealizado: fila.trabajoRealizado || "",
            parte: fila.parte || "",
            estado: fila.estado,
            observaciones: fila.observaciones,
          };
        }
        return task;
      });
      return { ...doc, tareas };
    });
    if (afectados.size === 0) return;
    setDocsPendientes(nuevosDocs);
    await Promise.all(
      [...afectados].map((resp) => {
        const doc = nuevosDocs.find((d) => d.responsable === resp);
        return guardarPendientes(resp, doc?.tareas || []);
      })
    );
  };

  // Al guardar, la tarea de Pendientes se crea como reparación completa en la
  // máquina y ADEMÁS se mantiene en Pendientes (queda en ambos lados).
  const guardarPendiente = async (t) => {
    if (!(pendEdit.problema || "").trim())
      return Swal.fire({ icon: "warning", title: "Atención", text: "El problema es obligatorio." });
    if (!pendEdit.parte)
      return Swal.fire({ icon: "warning", title: "Atención", text: "La parte es obligatoria." });

    const repId = crypto.randomUUID();
    const nuevaRep = {
      id: repId,
      fecha: pendEdit.fecha,
      problema: pendEdit.problema,
      trabajoARealizar: pendEdit.trabajoARealizar || "",
      trabajoRealizado: pendEdit.trabajoRealizado || "",
      descripcion: "",
      parte: pendEdit.parte || "",
      responsable: t.responsable || RESP_DEFECTO,
      prioridad: "Normal",
      estado: pendEdit.estado,
      maquinaParada: false,
      observaciones: pendEdit.observaciones || "",
      repuestos: [],
      detalleTexto: "",
      pendResp: t.responsable,   // vínculo con la tarea de Pendientes
      pendTaskId: t.taskId,
    };
    const nuevasFilas = [...filas, nuevaRep];

    // Mantener la tarea en Pendientes con sus campos comunes actualizados y vinculada.
    const nuevosDocs = docsPendientes.map((doc) => {
      if (doc.responsable !== t.responsable) return doc;
      const tareas = (doc.tareas || []).map((task) =>
        task.id === t.taskId
          ? {
              ...task,
              fecha: pendEdit.fecha,
              tarea: pendEdit.problema,
              trabajoARealizar: pendEdit.trabajoARealizar || "",
              trabajoRealizado: pendEdit.trabajoRealizado || "",
              parte: pendEdit.parte || "",
              estado: pendEdit.estado,
              observaciones: pendEdit.observaciones,
              reparacionId: repId,
            }
          : task
      );
      return { ...doc, tareas };
    });

    setFilas(nuevasFilas);
    setDocsPendientes(nuevosDocs);
    setEditandoId(null);

    const docPend = nuevosDocs.find((d) => d.responsable === t.responsable);
    const [resRep] = await Promise.all([
      persistir(nuevasFilas),
      guardarPendientes(t.responsable, docPend?.tareas || []),
    ]);
    if (resRep?.ok) {
      Swal.fire({ position: "center", icon: "success", title: "Guardado como reparación", showConfirmButton: false, timer: 1500, timerProgressBar: true });
    }
  };

  const borrarPendiente = async (t) => {
    const { isConfirmed } = await Swal.fire({
      title: "¿Eliminar tarea?",
      icon: "warning",
      showCancelButton: true,
      customClass: { confirmButton: "swal-btn-danger" },
      confirmButtonText: "Sí, borrar",
    });
    if (!isConfirmed) return;
    const nuevosDocs = docsPendientes.map((doc) => {
      if (doc.responsable !== t.responsable) return doc;
      return { ...doc, tareas: (doc.tareas || []).filter((task) => task.id !== t.taskId) };
    });
    setEditandoId((prev) => (prev === t.id ? null : prev));
    await persistirPendientes(nuevosDocs, t.responsable, "Tarea eliminada");
  };

  // Problemas ya cargados (para no duplicar tareas de Pendientes).
  const nombresReparaciones = useMemo(
    () => new Set(filas.map((f) => (f.problema || "").trim().toLowerCase()).filter(Boolean)),
    [filas]
  );

  // Tareas de Pendientes de esta máquina, respetando el filtro de estado.
  // Se ocultan si hay filtro por problema o por parte (no aplican a ellas), y
  // se descartan las que ya existen como reparación (mismo nombre).
  const pendientesFiltradas = useMemo(
    () =>
      filtroParte
        ? []
        : pendientesMaquina.filter(
            (t) =>
              t.id === editandoId ||
              (!nombresReparaciones.has((t.problema || "").trim().toLowerCase()) &&
                normTexto(t.problema).includes(buscaProblema) &&
                (filtroEstado === "" ||
                  (filtroEstado === "activas"
                    ? t.estado === "Pendiente" || t.estado === "En proceso"
                    : t.estado === filtroEstado)))
          ),
    [pendientesMaquina, nombresReparaciones, buscaProblema, filtroParte, filtroEstado, editandoId]
  );

  const exportarExcel = () => {
    const titulo = `Historial de reparaciones - ${maquina?.maquina || ""}`;
    const headers = ["Fecha", "Problema", "Trabajo a realizar", "Trabajo realizado", "Parte", "Responsable", "Estado"];
    const cols = "ABCDEFG";
    const estCentro = { alignment: { horizontal: "center", vertical: "center" } };
    const estIzq = { alignment: { horizontal: "left", vertical: "center" } };
    const estHeader = { font: { bold: true, color: { rgb: "FFFFFF" } }, fill: { fgColor: { rgb: "222222" } }, alignment: { horizontal: "center", vertical: "center" } };
    const estTitulo = { font: { bold: true, sz: 13 }, alignment: { horizontal: "left", vertical: "center" } };

    const wb = XLSXStyle.utils.book_new();
    const ws = {};

    const hoy = new Date();
    const fechaSerial = Math.round((Date.UTC(hoy.getFullYear(), hoy.getMonth(), hoy.getDate()) - Date.UTC(1899, 11, 30)) / 86400000);

    ws["A1"] = { v: titulo, t: "s", s: estTitulo };
    ws["A2"] = { v: fechaSerial, t: "n", s: { ...estTitulo, numFmt: "DD/MM/YYYY" } };
    ws["A3"] = { v: "", t: "s" };
    headers.forEach((h, i) => { ws[`${cols[i]}4`] = { v: h, t: "s", s: estHeader }; });

    filasFiltradas.forEach((r, rowIdx) => {
      const row = rowIdx + 5;
      ws[`A${row}`] = { v: r.fecha ? r.fecha.split("-").reverse().join("/") : "", t: "s", s: estCentro };
      ws[`B${row}`] = { v: r.problema || "", t: "s", s: estIzq };
      ws[`C${row}`] = { v: r.trabajoARealizar || "", t: "s", s: estIzq };
      ws[`D${row}`] = { v: r.trabajoRealizado || "", t: "s", s: estIzq };
      ws[`E${row}`] = { v: r.parte || "", t: "s", s: estCentro };
      ws[`F${row}`] = { v: respDe(r), t: "s", s: estCentro };
      ws[`G${row}`] = { v: r.estado || "", t: "s", s: estCentro };
    });

    const lastRow = filasFiltradas.length + 4;
    ws["!ref"] = `A1:G${Math.max(lastRow, 4)}`;
    ws["!cols"] = [{ wch: 14 }, { wch: 36 }, { wch: 36 }, { wch: 36 }, { wch: 16 }, { wch: 16 }, { wch: 14 }];

    XLSXStyle.utils.book_append_sheet(wb, ws, "Reparaciones");
    XLSXStyle.writeFile(wb, `HistorialReparaciones_${maquina?.maquina || ""}.xlsx`);
  };

  if (repuestosSel) {
    const fila = filas.find((f) => f.id === repuestosSel);
    return (
      <DetalleRepuestos
        maquina={maquina}
        reparacion={fila}
        onVolver={() => setRepuestosSel(null)}
        onGuardar={(reps) => guardarRepuestos(repuestosSel, reps)}
      />
    );
  }

  return (
    <Container className="py-4">
      <div
        style={{ display: "grid", gridTemplateColumns: "1fr auto 1fr", alignItems: "center" }}
        className="mb-3"
      >
        <div></div>
        <h4 className="mb-0 text-center">
          Reparaciones - {maquina?.maquina}
        </h4>
        <div className="d-flex gap-2 justify-content-end">
          <Button variant="outline-light" size="sm" onClick={exportarExcel}>
            Excel
          </Button>
          <Button variant="outline-success" size="sm" onClick={onVolver}>
            Volver
          </Button>
        </div>
      </div>

      <div className="mb-4">
        <Button variant="outline-primary" size="sm" onClick={() => setMostrarNueva(true)}>
          Agregar reparación
        </Button>
      </div>

      {cargando ? (
        <Spinner animation="border" className="d-block mx-auto my-5" />
      ) : (
      <>
      <div className="d-flex gap-2 mb-3 w-75">
        <div className="position-relative" style={{ width: 220, flex: "0 0 220px" }}>
          <Form.Select
            size="sm"
            value={filtroEstado}
            onChange={(e) => setFiltroEstado(e.target.value)}
            style={{ minWidth: 0, ...(filtroEstado !== "" ? { backgroundImage: "none" } : {}) }}
          >
            <option value="activas">Pendientes y en proceso</option>
            <option value="Pendiente">Pendiente</option>
            <option value="En proceso">En proceso</option>
            <option value="Terminado">Terminado</option>
            <option value="">Todos</option>
          </Form.Select>
          {filtroEstado !== "" && (
            <button
              type="button"
              className="btn btn-sm text-warning position-absolute top-50 translate-middle-y end-0 me-1 p-0 border-0 fw-bold"
              aria-label="Limpiar"
              onClick={() => setFiltroEstado("")}
            >
              ✕
            </button>
          )}
        </div>
        <div className="position-relative" style={{ width: 220, flex: "0 0 220px" }}>
          <Form.Control
            size="sm"
            placeholder="Buscar problema..."
            value={filtroProblema}
            onChange={(e) => setFiltroProblema(e.target.value)}
            style={{ minWidth: 0, paddingRight: "1.6rem" }}
          />
          {filtroProblema && (
            <button
              type="button"
              className="btn btn-sm text-warning position-absolute top-50 translate-middle-y end-0 me-1 p-0 border-0 fw-bold"
              aria-label="Limpiar"
              onClick={() => setFiltroProblema("")}
            >
              ✕
            </button>
          )}
        </div>
        <div className="position-relative" style={{ width: 220, flex: "0 0 220px" }}>
          <Form.Select
            size="sm"
            value={filtroParte}
            onChange={(e) => setFiltroParte(e.target.value)}
            style={{ minWidth: 0, ...(filtroParte ? { backgroundImage: "none" } : {}) }}
          >
            <option value="">Parte (todas)</option>
            {partesUnicas.map((p) => (
              <option key={p} value={p}>{p}</option>
            ))}
          </Form.Select>
          {filtroParte && (
            <button
              type="button"
              className="btn btn-sm text-warning position-absolute top-50 translate-middle-y end-0 me-1 p-0 border-0 fw-bold"
              aria-label="Limpiar"
              onClick={() => setFiltroParte("")}
            >
              ✕
            </button>
          )}
        </div>
      </div>
      <div style={{ maxHeight: "65vh", overflowY: "auto" }}>
      <Table striped bordered hover size="sm" className="text-center align-middle mb-0" style={{ tableLayout: "fixed", width: "100%" }}>
        <thead className="table-dark" style={{ position: "sticky", top: 0, zIndex: 1 }}>
          <tr>
            <th style={{ width: "9%" }}>Fecha</th>
            <th style={{ width: "18%" }}>Problema</th>
            <th style={{ width: "17%" }}>Trabajo a realizar</th>
            <th style={{ width: "17%" }}>Trabajo realizado</th>
            <th style={{ width: "10%" }}>Parte</th>
            <th style={{ width: "9%" }}>Responsable</th>
            <th style={{ width: "9%" }}>Estado</th>
            <th style={{ width: "11%" }}>Acciones</th>
          </tr>
        </thead>
        <tbody>
          {filasFiltradas.length === 0 && pendientesFiltradas.length === 0 && (
            <tr>
              <td colSpan={8} className="text-muted py-3">
                Sin reparaciones cargadas
              </td>
            </tr>
          )}
          {pendientesFiltradas.map((t) => {
            const editandoPend = editandoId === t.id;
            const setPend = (campo) => (e) => setPendEdit((p) => ({ ...p, [campo]: e.target.value }));
            return (
            <tr key={t.id} style={{ backgroundColor: "#eef4fb" }}>
              <td>
                {editandoPend ? (
                  <Form.Control type="date" size="sm" value={pendEdit.fecha || ""} onChange={setPend("fecha")} />
                ) : (
                  t.fecha ? t.fecha.split("-").reverse().join("/") : "-"
                )}
              </td>
              <td className="text-start" style={TEXTO_CELDA}>
                {editandoPend ? (
                  <Form.Control as="textarea" rows={2} size="sm" value={pendEdit.problema || ""} onChange={setPend("problema")} />
                ) : (
                  <>
                    <span className="badge bg-info text-dark me-1" title="Tarea cargada en Pendientes">P</span>
                    {t.problema || "-"}
                  </>
                )}
              </td>
              <td className="text-start" style={TEXTO_CELDA}>
                {editandoPend ? (
                  <Form.Control as="textarea" rows={2} size="sm" value={pendEdit.trabajoARealizar || ""} onChange={setPend("trabajoARealizar")} />
                ) : t.trabajoARealizar || "-"}
              </td>
              <td className="text-start" style={TEXTO_CELDA}>
                {editandoPend ? (
                  <Form.Control as="textarea" rows={2} size="sm" value={pendEdit.trabajoRealizado || ""} onChange={setPend("trabajoRealizado")} />
                ) : t.trabajoRealizado || "-"}
              </td>
              <td>
                {editandoPend ? (
                  <Form.Select size="sm" value={pendEdit.parte} onChange={setPend("parte")}>
                    <option value="">—</option>
                    {PARTES.map((p) => (<option key={p} value={p}>{p}</option>))}
                  </Form.Select>
                ) : t.parte || "-"}
              </td>
              <td>{t.responsable || "-"}</td>
              <td>
                {editandoPend ? (
                  <Form.Select size="sm" value={pendEdit.estado} onChange={setPend("estado")}>
                    {ESTADOS.map((s) => (<option key={s} value={s}>{s}</option>))}
                  </Form.Select>
                ) : (
                  <span style={{ color: COLOR_ESTADO[t.estado] || "#dee2e6", fontWeight: 600 }}>{t.estado || "-"}</span>
                )}
              </td>
              <td>
                <div className="d-flex gap-1 justify-content-center align-items-center flex-wrap">
                  {editandoPend ? (
                    <Button size="sm" variant="outline-success" onClick={() => guardarPendiente(t)}>Listo</Button>
                  ) : (
                    <Button size="sm" variant="outline-warning" onClick={() => editarPendiente(t)}>Editar</Button>
                  )}
                  <Button size="sm" variant="outline-danger" onClick={() => borrarPendiente(t)}>Borrar</Button>
                </div>
              </td>
            </tr>
            );
          })}
          {filasFiltradas.map((f) => {
            const editando = editandoId === f.id;
            const textoEditable = (campo) =>
              editando ? (
                <Form.Control
                  as="textarea"
                  rows={2}
                  size="sm"
                  value={f[campo] || ""}
                  onChange={(e) => editar(f.id, campo, e.target.value)}
                />
              ) : (
                f[campo] || "-"
              );
            return (
            <tr key={f.id}>
              <td>
                {editando ? (
                  <Form.Control
                    type="date"
                    size="sm"
                    value={f.fecha}
                    onChange={(e) => editar(f.id, "fecha", e.target.value)}
                  />
                ) : (
                  f.fecha ? f.fecha.split("-").reverse().join("/") : "-"
                )}
              </td>
              <td className="text-start" style={TEXTO_CELDA}>{textoEditable("problema")}</td>
              <td className="text-start" style={TEXTO_CELDA}>{textoEditable("trabajoARealizar")}</td>
              <td className="text-start" style={TEXTO_CELDA}>{textoEditable("trabajoRealizado")}</td>
              <td>
                {editando ? (
                  <Form.Select
                    size="sm"
                    value={f.parte}
                    onChange={(e) => editar(f.id, "parte", e.target.value)}
                  >
                    <option value="">—</option>
                    {PARTES.map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </Form.Select>
                ) : (
                  f.parte || "-"
                )}
              </td>
              <td>
                {editando ? (
                  <Form.Select
                    size="sm"
                    value={respDe(f)}
                    onChange={(e) => editar(f.id, "responsable", e.target.value)}
                  >
                    {!RESPONSABLES.some((r) => r.nombre === respDe(f)) && (
                      <option value={respDe(f)}>{respDe(f)}</option>
                    )}
                    {RESPONSABLES.map((r) => (
                      <option key={r.nombre} value={r.nombre}>
                        {r.nombre}
                      </option>
                    ))}
                  </Form.Select>
                ) : (
                  respDe(f)
                )}
              </td>
              <td>
                {editando ? (
                  <Form.Select
                    size="sm"
                    value={f.estado}
                    onChange={(e) => editar(f.id, "estado", e.target.value)}
                  >
                    {ESTADOS.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </Form.Select>
                ) : (
                  <span style={{ color: COLOR_ESTADO[f.estado] || "#dee2e6", fontWeight: 600 }}>
                    {f.estado || "-"}
                  </span>
                )}
              </td>
              <td>
                <div className="d-flex gap-1 justify-content-center align-items-center flex-wrap">
                  {editando ? (
                    <Button size="sm" variant="outline-success" onClick={finalizarEdicion}>
                      Listo
                    </Button>
                  ) : (
                    <Button size="sm" variant="outline-warning" onClick={() => setEditandoId(f.id)}>
                      Editar
                    </Button>
                  )}
                  <Button size="sm" variant="outline-danger" onClick={() => borrar(f.id)}>
                    Borrar
                  </Button>
                </div>
              </td>
            </tr>
            );
          })}
        </tbody>
      </Table>
      </div>
      </>
      )}

      <NuevaReparacionModal
        show={mostrarNueva}
        onHide={() => setMostrarNueva(false)}
        onGuardar={guardarNueva}
        maquina={maquina?.maquina}
      />
    </Container>
  );
}

export default HistorialReparaciones;
