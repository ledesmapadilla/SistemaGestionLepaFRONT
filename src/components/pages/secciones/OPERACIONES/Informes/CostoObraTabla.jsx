import { useState } from "react";
import { Table, Button, Form, Modal } from "react-bootstrap";
import XLSXStyle from "xlsx-js-style";
import "../../../../../styles/verRemitos.css";

const CostoObraTabla = ({ obra, costos, onVolver, onVerGastos, onAnalizada, onSinInformacion }) => {
  const [comentario, setComentario] = useState(obra?.comentariosAnalisis || "");
  const [detalleSel, setDetalleSel] = useState(null); // clave del número cuyo detalle se muestra
  const formatoMiles = (valor) => {
    if (valor === undefined || valor === null || isNaN(valor)) return "-";
    return new Intl.NumberFormat("es-AR").format(valor);
  };

  const totalCostos =
    (costos?.gasoil || 0) + (costos?.manoObra || 0) + (costos?.otros || 0);
  const saldoFinal = (costos?.facturacion || 0) - totalCostos;

  const TITULOS = {
    gasoil: "Gasoil",
    manoObra: "Mano de obra",
    otros: "Otros costos",
    facturacion: "Facturación",
  };

  // Líneas del modal, ordenadas por fecha. "Total costos" muestra el desglose de los tres.
  const lineasDetalle = (() => {
    if (!detalleSel) return [];
    if (detalleSel === "total") {
      return ["gasoil", "manoObra", "otros"].map((k) => ({
        origen: TITULOS[k],
        descripcion: `${costos?.detalle?.[k]?.length || 0} movimientos`,
        monto: costos?.[k] || 0,
      }));
    }
    return [...(costos?.detalle?.[detalleSel] || [])].sort((a, b) =>
      (a.fecha || "").localeCompare(b.fecha || "")
    );
  })();
  const totalDetalle = detalleSel === "total" ? totalCostos : costos?.[detalleSel] || 0;

  const formatearFecha = (f) => {
    if (!f) return "-";
    const p = String(f).substring(0, 10).split("-");
    return p.length === 3 ? `${p[2]}-${p[1]}-${p[0]}` : f;
  };

  const numeroLink = (clave, valor) => (
    <span
      role="button"
      tabIndex={0}
      title="Ver detalle"
      style={{ textDecoration: "underline", textDecorationThickness: "1px", textUnderlineOffset: "4px", cursor: "pointer" }}
      onClick={() => setDetalleSel(clave)}
      onKeyDown={(e) => { if (e.key === "Enter") setDetalleSel(clave); }}
    >
      ${formatoMiles(valor)}
    </span>
  );

  const exportarExcel = () => {
    const headers = ["Gasoil", "Mano de Obra", "Otros Costos", "Total Costos", "Facturación", "Saldo"];
    const cols = ["A", "B", "C", "D", "E", "F"];
    const currencyFmt = '"$"#,##0.00';
    const centerAlign = { horizontal: "center", vertical: "center" };
    const leftAlign = { horizontal: "left", vertical: "center" };

    const ws = {};
    ws["A1"] = { v: "ANÁLISIS DE COSTOS", t: "s", s: { font: { bold: true, sz: 14 }, alignment: leftAlign } };
    ws["A2"] = { v: `Fecha: ${new Date().toLocaleDateString("es-AR")}`, t: "s", s: { alignment: leftAlign } };
    ws["A3"] = { v: `Razón Social: ${obra?.razonsocial || "-"}`, t: "s", s: { font: { bold: true }, alignment: leftAlign } };
    ws["A4"] = { v: `Obra: ${obra?.nombreobra || "-"}`, t: "s", s: { font: { bold: true }, alignment: leftAlign } };

    headers.forEach((h, i) => {
      ws[`${cols[i]}6`] = { v: h, t: "s", s: { font: { bold: true }, alignment: centerAlign } };
    });

    const valores = [
      costos?.gasoil || 0,
      costos?.manoObra || 0,
      costos?.otros || 0,
      totalCostos,
      costos?.facturacion || 0,
      saldoFinal,
    ];
    valores.forEach((val, colIdx) => {
      ws[`${cols[colIdx]}7`] = {
        v: val,
        t: "n",
        z: currencyFmt,
        s: { alignment: centerAlign, numFmt: currencyFmt },
      };
    });

    ws["!ref"] = "A1:F7";
    ws["!cols"] = [{ wch: 16 }, { wch: 16 }, { wch: 16 }, { wch: 16 }, { wch: 16 }, { wch: 16 }];

    const libro = XLSXStyle.utils.book_new();
    XLSXStyle.utils.book_append_sheet(libro, ws, "Análisis");
    XLSXStyle.writeFile(libro, `Analisis_${obra?.nombreobra || "obra"}.xlsx`);
  };

  return (
    <div className="w-50 mx-auto my-2">
      {/* CABECERA */}
      <h6 className="text-center my-2">Análisis de la obra</h6>
      <div className="d-flex justify-content-between align-items-center mb-2">
        <div>
          <h6 className="mb-1">Razón social: <span className="nombreTitulos">{obra?.razonsocial || "-"}</span></h6>
          <h6 className="mb-0">Obra: <span className="nombreTitulos">{obra?.nombreobra || "-"}</span></h6>
        </div>

        <div className="d-flex gap-2">
          <Button size="sm" variant="outline-light" onClick={exportarExcel}>Excel</Button>
          <Button size="sm" variant="outline-success" onClick={onVolver}>Volver</Button>
        </div>
      </div>

      {/* TABLA */}
      <div className="mb-4">
        <Table striped bordered hover className="align-middle text-center">
          <thead className="table-dark">
            <tr>
              <th>Gasoil</th>
              <th>Mano de Obra</th>
              <th>Otros Costos</th>
              <th>Total Costos</th>
              <th>Facturación</th>
              <th>Saldo</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>{numeroLink("gasoil", costos?.gasoil)}</td>
              <td>{numeroLink("manoObra", costos?.manoObra)}</td>
              <td>{numeroLink("otros", costos?.otros)}</td>
              <td className="text-primary">{numeroLink("total", totalCostos)}</td>
              <td className="text-primary">
                {numeroLink("facturacion", costos?.facturacion)}
              </td>
              <td
                className={
                  saldoFinal >= 0
                    ? "text-success fw-bold"
                    : "text-danger fw-bold"
                }
              >
                ${formatoMiles(saldoFinal)}
              </td>
              <td>
                <Button variant="outline-success" onClick={onVerGastos}>
                  Ver
                </Button>
              </td>
            </tr>
          </tbody>
        </Table>
      </div>

      
      

      <Modal show={!!detalleSel} onHide={() => setDetalleSel(null)} centered size="xl" scrollable>
        <Modal.Header closeButton>
          <Modal.Title>
            {detalleSel === "total" ? "Total costos" : TITULOS[detalleSel]} — ${formatoMiles(totalDetalle)}
          </Modal.Title>
        </Modal.Header>
        <Modal.Body>
          {lineasDetalle.length === 0 ? (
            <p className="text-muted mb-0">Sin movimientos para esta obra.</p>
          ) : detalleSel === "total" ? (
            <Table striped bordered hover size="sm" className="text-center align-middle mb-0">
              <thead className="table-dark">
                <tr>
                  <th>Concepto</th>
                  <th>Movimientos</th>
                  <th>Monto</th>
                </tr>
              </thead>
              <tbody>
                {lineasDetalle.map((l) => (
                  <tr key={l.origen}>
                    <td>{l.origen}</td>
                    <td>{l.descripcion}</td>
                    <td>${formatoMiles(l.monto)}</td>
                  </tr>
                ))}
              </tbody>
            </Table>
          ) : (
            <Table striped bordered hover size="sm" className="text-center align-middle mb-0">
              <thead className="table-dark">
                <tr>
                  <th>Fecha</th>
                  <th>Origen</th>
                  <th>Detalle</th>
                  <th>Cálculo</th>
                  <th>Monto</th>
                </tr>
              </thead>
              <tbody>
                {lineasDetalle.map((l, i) => (
                  <tr key={i}>
                    <td className="text-nowrap">{formatearFecha(l.fecha)}</td>
                    <td className="text-nowrap">{l.origen}</td>
                    <td>{l.descripcion || "-"}</td>
                    <td className="text-muted text-nowrap">{l.calculo || "-"}</td>
                    <td className="text-nowrap">${formatoMiles(Math.round(l.monto * 100) / 100)}</td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
        </Modal.Body>
        <Modal.Footer>
          <Button variant="outline-secondary" onClick={() => setDetalleSel(null)}>
            Cerrar
          </Button>
        </Modal.Footer>
      </Modal>

      <div className="d-flex justify-content-center border-top mt-5">
        <h4 className="mt-4 border border-3 rounded p-4 shadow-sm">
          Saldo Final:{" "}
          <span
            className={
              saldoFinal >= 0 ? "text-success fs-2" : "text-danger fs-2 "
            }
          >
            ${formatoMiles(saldoFinal)}
          </span>
        </h4>
      </div>

      <div className="mt-4">
        <Form.Label className="fw-semibold">Comentarios</Form.Label>
        <Form.Control
          as="textarea"
          rows={3}
          value={comentario}
          onChange={(e) => setComentario(e.target.value)}
          placeholder="Escribí un comentario sobre el análisis..."
        />
        <div className="d-flex justify-content-end gap-2 mt-2">
          <Button variant="outline-success" onClick={() => onAnalizada?.(comentario, saldoFinal)}>
            Analizada
          </Button>
          <Button variant="outline-secondary" onClick={() => onSinInformacion?.(comentario)}>
            Sin información
          </Button>
        </div>
      </div>
    </div>
  );
};

export default CostoObraTabla;
