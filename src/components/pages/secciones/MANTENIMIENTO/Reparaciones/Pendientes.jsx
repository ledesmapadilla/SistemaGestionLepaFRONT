import { useState, useEffect, useMemo } from "react";
import { Container, Button, Table, Form, Spinner } from "react-bootstrap";
import XLSXStyle from "xlsx-js-style";
import { obtenerTodasReparaciones } from "../../../../../helpers/queriesReparaciones";
import { obtenerTodosPendientes } from "../../../../../helpers/queriesPendientes";
import { normTexto } from "../../../../../helpers/normTexto";

// Celdas de texto largo: respetan los saltos de línea y cortan palabras largas.
const TEXTO_CELDA = { wordBreak: "break-word", whiteSpace: "pre-wrap" };

const COLOR_ESTADO = {
  Pendiente: "#6c757d",
  "En proceso": "#ffc107",
};

// Estilo estándar del proyecto para el ✕ que limpia un select de filtro.
const estiloX = {
  position: "absolute",
  right: "10px",
  top: "50%",
  transform: "translateY(-50%)",
  cursor: "pointer",
  color: "#fff",
  fontSize: "14px",
  fontWeight: "900",
  zIndex: 5,
  userSelect: "none",
};
const selectActivo = { backgroundImage: "none" };

// Valores únicos de un campo, ordenados, para poblar un select de filtro.
const opcionesDe = (filas, campo) =>
  [...new Set(filas.map((f) => f[campo]).filter(Boolean))].sort((a, b) =>
    a.localeCompare(b, "es", { numeric: true })
  );

function Pendientes({ onVolver }) {
  const [filas, setFilas] = useState([]);
  const [cargando, setCargando] = useState(true);
  const [filtroProblema, setFiltroProblema] = useState("");
  const [filtroMaquina, setFiltroMaquina] = useState("");
  const [filtroResponsable, setFiltroResponsable] = useState("");
  const [filtroEstado, setFiltroEstado] = useState("");

  useEffect(() => {
    const cargar = async () => {
      setCargando(true);
      try {
        const [res, resPend] = await Promise.all([
          obtenerTodasReparaciones(),
          obtenerTodosPendientes(),
        ]);
        const rows = [];
        // Clave máquina + nombre de cada reparación ya cargada, para no repetir
        // las tareas de Pendientes que ya existen como reparación.
        const yaEsReparacion = new Set();
        if (res?.ok) {
          const data = await res.json();
          (Array.isArray(data) ? data : []).forEach((doc) => {
            const maquina = doc.maquina?.maquina || "-";
            (doc.reparaciones || []).forEach((r) => {
              yaEsReparacion.add(
                `${maquina.trim().toLowerCase()}|${(r.problema || "").trim().toLowerCase()}`
              );
              if ((r.estado || "") !== "Terminado") {
                rows.push({
                  fecha: r.fecha || "",
                  problema: r.problema || "",
                  trabajoARealizar: r.trabajoARealizar || "",
                  trabajoRealizado: r.trabajoRealizado || "",
                  parte: r.parte || "",
                  maquina,
                  // Responsable de la reparación; las viejas sin dato quedan con
                  // Zamorano (misma regla que las tarjetas de Pendientes).
                  responsable: r.responsable || r.pendResp || "Zamorano",
                  estado: r.estado || "",
                });
              }
            });
          });
        }
        // Tareas cargadas desde Pendientes (colección por responsable): se listan
        // acá también, salvo las que ya figuran como reparación de esa máquina.
        if (resPend?.ok) {
          const docsPend = await resPend.json();
          (Array.isArray(docsPend) ? docsPend : []).forEach((doc) => {
            (doc.tareas || []).forEach((t) => {
              if ((t.estado || "") === "Terminado") return;
              // "Otra" no es una máquina del taller: esas tareas no van al listado.
              if ((t.maquina || "").trim().toLowerCase() === "otra") return;
              const clave = `${(t.maquina || "").trim().toLowerCase()}|${(t.tarea || "").trim().toLowerCase()}`;
              if (yaEsReparacion.has(clave)) return;
              rows.push({
                fecha: t.fecha || "",
                problema: t.tarea || "",
                trabajoARealizar: t.trabajoARealizar || "",
                trabajoRealizado: t.trabajoRealizado || "",
                parte: t.parte || "",
                maquina: t.maquina || "-",
                estado: t.estado || "",
                dePendientes: true,
                responsable: doc.responsable || "",
              });
            });
          });
        }
        rows.sort((a, b) => (a.fecha < b.fecha ? 1 : a.fecha > b.fecha ? -1 : 0));
        setFilas(rows);
      } catch (error) {
        console.error("Error al cargar pendientes:", error);
      } finally {
        setCargando(false);
      }
    };
    cargar();
  }, []);

  // Opciones de cada filtro, a partir de las filas cargadas.
  const maquinasUnicas = useMemo(() => opcionesDe(filas, "maquina"), [filas]);
  const responsablesUnicos = useMemo(() => opcionesDe(filas, "responsable"), [filas]);
  const estadosUnicos = useMemo(() => opcionesDe(filas, "estado"), [filas]);

  const filasFiltradas = useMemo(
    () =>
      filas.filter(
        (f) =>
          // Buscador de problema: coincidencia parcial, sin mayúsculas, acentos ni espacios de más.
          normTexto(f.problema).includes(normTexto(filtroProblema)) &&
          (!filtroMaquina || f.maquina === filtroMaquina) &&
          (!filtroResponsable || f.responsable === filtroResponsable) &&
          (!filtroEstado || f.estado === filtroEstado)
      ),
    [filas, filtroProblema, filtroMaquina, filtroResponsable, filtroEstado]
  );

  const exportarExcel = () => {
    const estCentro = { alignment: { horizontal: "center", vertical: "center" } };
    const estIzq = { alignment: { horizontal: "left", vertical: "center" } };
    const estHeader = { font: { bold: true, color: { rgb: "FFFFFF" } }, fill: { fgColor: { rgb: "222222" } }, alignment: { horizontal: "center", vertical: "center" } };
    const estTitulo = { font: { bold: true, sz: 13 }, alignment: { horizontal: "left", vertical: "center" } };

    const hoy = new Date();
    const fechaSerial = Math.round((Date.UTC(hoy.getFullYear(), hoy.getMonth(), hoy.getDate()) - Date.UTC(1899, 11, 30)) / 86400000);

    const crearHoja = (titulo, headers, datos, anchos) => {
      const ws = {};
      const cols = "ABCDEFGHIJ";
      ws["A1"] = { v: titulo, t: "s", s: estTitulo };
      ws["A2"] = { v: fechaSerial, t: "n", s: { ...estTitulo, numFmt: "DD/MM/YYYY" } };
      ws["A3"] = { v: "", t: "s" };
      headers.forEach((h, i) => { ws[`${cols[i]}4`] = { v: h, t: "s", s: estHeader }; });
      datos.forEach((fila, rowIdx) => {
        const row = rowIdx + 5;
        fila.forEach((celda, i) => { ws[`${cols[i]}${row}`] = celda; });
      });
      const lastRow = datos.length + 4;
      ws["!ref"] = `A1:${cols[headers.length - 1]}${Math.max(lastRow, 4)}`;
      ws["!cols"] = anchos;
      return ws;
    };

    const fmtFecha = (f) => (f ? f.split("-").reverse().join("/") : "");

    const hojaReparaciones = crearHoja(
      "Reparaciones pendientes",
      ["Fecha", "Máquina", "Problema", "Trabajo a realizar", "Trabajo realizado", "Parte", "Responsable", "Estado"],
      filasFiltradas.map((f) => [
        { v: fmtFecha(f.fecha), t: "s", s: estCentro },
        { v: f.maquina || "", t: "s", s: estCentro },
        { v: f.problema || "", t: "s", s: estIzq },
        { v: f.trabajoARealizar || "", t: "s", s: estIzq },
        { v: f.trabajoRealizado || "", t: "s", s: estIzq },
        { v: f.parte || "", t: "s", s: estCentro },
        { v: f.responsable || "", t: "s", s: estCentro },
        { v: f.estado || "", t: "s", s: estCentro },
      ]),
      [{ wch: 14 }, { wch: 18 }, { wch: 36 }, { wch: 36 }, { wch: 36 }, { wch: 16 }, { wch: 20 }, { wch: 14 }]
    );

    const wb = XLSXStyle.utils.book_new();
    XLSXStyle.utils.book_append_sheet(wb, hojaReparaciones, "Reparaciones");
    XLSXStyle.writeFile(wb, "Pendientes.xlsx");
  };

  return (
    <Container className="py-4">
      <div
        style={{ display: "grid", gridTemplateColumns: "1fr auto 1fr", alignItems: "center" }}
        className="mb-5"
      >
        <span />
        <h4 className="mb-0 text-center">Reparaciones pendientes</h4>
        <div className="d-flex gap-2 justify-content-end">
          <Button variant="outline-light" size="sm" onClick={exportarExcel}>
            Excel
          </Button>
          <Button variant="outline-success" size="sm" onClick={onVolver}>
            Volver
          </Button>
        </div>
      </div>

      {cargando ? (
        <Spinner animation="border" className="d-block mx-auto my-5" />
      ) : (
        <>
          <div className="d-flex gap-2 mb-3 flex-wrap">
            <div style={{ position: "relative", width: "280px" }}>
              <Form.Control
                size="sm"
                placeholder="Buscar problema..."
                value={filtroProblema}
                onChange={(e) => setFiltroProblema(e.target.value)}
                style={{ paddingRight: "1.8rem" }}
              />
              {filtroProblema && (
                <span onClick={() => setFiltroProblema("")} style={estiloX}>✕</span>
              )}
            </div>
            <div style={{ position: "relative", width: "220px" }}>
              <Form.Select
                size="sm"
                value={filtroMaquina}
                onChange={(e) => setFiltroMaquina(e.target.value)}
                style={filtroMaquina ? selectActivo : {}}
              >
                <option value="">Máquina (todas)</option>
                {maquinasUnicas.map((o) => (
                  <option key={o} value={o}>{o}</option>
                ))}
              </Form.Select>
              {filtroMaquina && (
                <span onClick={() => setFiltroMaquina("")} style={estiloX}>✕</span>
              )}
            </div>
            <div style={{ position: "relative", width: "220px" }}>
              <Form.Select
                size="sm"
                value={filtroResponsable}
                onChange={(e) => setFiltroResponsable(e.target.value)}
                style={filtroResponsable ? selectActivo : {}}
              >
                <option value="">Responsable (todos)</option>
                {responsablesUnicos.map((o) => (
                  <option key={o} value={o}>{o}</option>
                ))}
              </Form.Select>
              {filtroResponsable && (
                <span onClick={() => setFiltroResponsable("")} style={estiloX}>✕</span>
              )}
            </div>
            <div style={{ position: "relative", width: "220px" }}>
              <Form.Select
                size="sm"
                value={filtroEstado}
                onChange={(e) => setFiltroEstado(e.target.value)}
                style={filtroEstado ? selectActivo : {}}
              >
                <option value="">Estado (todos)</option>
                {estadosUnicos.map((o) => (
                  <option key={o} value={o}>{o}</option>
                ))}
              </Form.Select>
              {filtroEstado && (
                <span onClick={() => setFiltroEstado("")} style={estiloX}>✕</span>
              )}
            </div>
          </div>

          <div className="mx-auto" style={{ maxHeight: "65vh", overflowY: "auto" }}>
            <Table striped bordered hover size="sm" className="text-center align-middle mb-0" style={{ tableLayout: "fixed", width: "100%", fontSize: "0.85rem" }}>
              <thead className="table-dark" style={{ position: "sticky", top: 0, zIndex: 1 }}>
                <tr>
                  <th style={{ width: 90 }}>Fecha</th>
                  <th style={{ width: 120 }}>Máquina</th>
                  <th>Problema</th>
                  <th>Trabajo a realizar</th>
                  <th>Trabajo realizado</th>
                  <th style={{ width: 110 }}>Parte</th>
                  <th style={{ width: 115 }}>Responsable</th>
                  <th style={{ width: 100 }}>Estado</th>
                </tr>
              </thead>
              <tbody>
                {filasFiltradas.length === 0 && (
                  <tr>
                    <td colSpan={8} className="text-muted py-3">
                      No hay reparaciones pendientes
                    </td>
                  </tr>
                )}
                {filasFiltradas.map((f, idx) => (
                  <tr key={idx}>
                    <td>{f.fecha ? f.fecha.split("-").reverse().join("/") : "-"}</td>
                    <td>{f.maquina}</td>
                    <td className="text-start" style={TEXTO_CELDA}>
                      {f.dePendientes && (
                        <span
                          className="badge bg-info text-dark me-1"
                          title={`Tarea cargada en Pendientes${f.responsable ? ` (${f.responsable})` : ""}`}
                        >
                          P
                        </span>
                      )}
                      {f.problema || "-"}
                    </td>
                    <td className="text-start" style={TEXTO_CELDA}>{f.trabajoARealizar || "-"}</td>
                    <td className="text-start" style={TEXTO_CELDA}>{f.trabajoRealizado || "-"}</td>
                    <td>{f.parte || "-"}</td>
                    <td>{f.responsable || "-"}</td>
                    <td style={{ color: COLOR_ESTADO[f.estado] || "#dee2e6", fontWeight: 600 }}>
                      {f.estado || "-"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </div>
        </>
      )}
    </Container>
  );
}

export default Pendientes;
