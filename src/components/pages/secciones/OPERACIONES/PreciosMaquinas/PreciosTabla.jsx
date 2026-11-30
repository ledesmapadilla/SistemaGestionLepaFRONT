import React, { useMemo, useState } from "react";
import { Table, Button } from "react-bootstrap";
import { useNavigate } from "react-router-dom";
import HistorialPreciosModal from "./HistorialPreciosModal.jsx";
import XLSXStyle from "xlsx-js-style";

const ORDEN_MAQUINAS = [
  "PC200", "Retropala", "Pala cargadora", "Motoniveladora",
  "Camión batea", "Carretón grande", "Carretón chico", "Viaje batea",
];

const formatARS = (n) =>
  Number(n).toLocaleString("es-AR", { style: "currency", currency: "ARS" });

// Número clickeable: abre el detalle de cómo se llega al precio
const Monto = ({ valor, onClick }) =>
  valor ? (
    <span
      role="button"
      title="Ver cálculo"
      onClick={onClick}
      style={{ cursor: "pointer", textDecoration: "underline dotted", textUnderlineOffset: "3px" }}
    >
      {formatARS(valor)}
    </span>
  ) : (
    "-"
  );

const PreciosTabla = ({
  precios,
  borrarPrecio,
  onCrearLista,
  onVerDetalle,
  onAbrirConsumos,
  completoPC200,
  sinGasoilPC200,
  completoRetropala,
  sinGasoilRetropala,
  completoPala,
  sinGasoilPala,
  completoMotoniveladora,
  sinGasoilMotoniveladora,
  completoCamionBatea,
  completoCarretonChico,
  completoCarretonGrande,
  completoViajeBatea,
  onCotizarCarreton,
  onCotizarBatea,
  onBorrarLista,
}) => {
  const navigate = useNavigate();
  const [showHistorial, setShowHistorial] = useState(false);

  const listasGuardadas = useMemo(() => {
    const grupos = {};
    precios.forEach((p) => {
      const key = p.nombre || p.fecha;
      if (!grupos[key]) grupos[key] = { nombre: p.nombre, fecha: p.fecha, items: [] };
      grupos[key].items.push(p);
    });
    return Object.values(grupos)
      .sort((a, b) => new Date(b.fecha) - new Date(a.fecha))
      .map((g) => ({
        ...g,
        items: [...g.items].sort(
          (a, b) => ORDEN_MAQUINAS.indexOf(a.maquina) - ORDEN_MAQUINAS.indexOf(b.maquina)
        ),
      }));
  }, [precios]);

  const nombrePrincipal = listasGuardadas.length > 0
    ? listasGuardadas[0].nombre
    : new Date()
        .toLocaleDateString("es-AR", { month: "long", year: "numeric" })
        .replace(" de ", "-");

  const fechaPrincipal = listasGuardadas.length > 0
    ? new Date(listasGuardadas[0].fecha).toLocaleDateString("es-AR")
    : null;

  const listasHistoricas = listasGuardadas.slice(1);

  const exportarExcel = () => {
    const headers = ["% Teórico", "Máquina", "Completo", "Sin Gasoil", "% Real"];
    const colLetters = ["A", "B", "C", "D", "E"];

    const filas = [
      ["100%", "PC200", completoPC200 || null, sinGasoilPC200 || null, completoPC200 ? "100%" : "-"],
      ["45%", "Retropala", completoRetropala || null, sinGasoilRetropala || null, completoPC200 && completoRetropala ? `${((completoRetropala / completoPC200) * 100).toFixed(0)}%` : "-"],
      ["70%", "Pala cargadora", completoPala || null, sinGasoilPala || null, completoPC200 && completoPala ? `${((completoPala / completoPC200) * 100).toFixed(0)}%` : "-"],
      ["75%", "Motoniveladora", completoMotoniveladora || null, sinGasoilMotoniveladora || null, completoPC200 && completoMotoniveladora ? `${((completoMotoniveladora / completoPC200) * 100).toFixed(0)}%` : "-"],
      ["60%", "Camión batea (hora)", completoCamionBatea || null, null, completoPC200 && completoCamionBatea ? `${((completoCamionBatea / completoPC200) * 100).toFixed(0)}%` : "-"],
      ["385%", "Carretón grande (hasta 50 km)", completoCarretonGrande || null, null, completoPC200 && completoCarretonGrande ? `${((completoCarretonGrande / completoPC200) * 100).toFixed(0)}%` : "-"],
      ["300%", "Carretón chico - mínimo (hasta 50 km)", completoCarretonChico || null, null, completoPC200 && completoCarretonChico ? `${((completoCarretonChico / completoPC200) * 100).toFixed(0)}%` : "-"],
      ["5%", "Viaje batea x Km (mínimo 50km)", completoViajeBatea || null, null, completoPC200 && completoViajeBatea ? `${((completoViajeBatea / completoPC200) * 100).toFixed(0)}%` : "-"],
    ];

    const ws = {};

    const centerAlign = { horizontal: "center", vertical: "center" };
    const leftAlign = { horizontal: "left", vertical: "center" };
    const titulo = `Precios - ${nombrePrincipal}${fechaPrincipal ? ` (${fechaPrincipal})` : ""}`;

    // Fila 1: título
    ws["A1"] = {
      v: titulo,
      t: "s",
      s: { font: { bold: true, sz: 14 }, alignment: leftAlign },
    };
    // Fila 2: fecha de emisión
    ws["A2"] = { v: `Fecha: ${new Date().toLocaleDateString("es-AR")}`, t: "s", s: { alignment: leftAlign } };

    // Fila 3: headers con negrita y centrado
    headers.forEach((h, i) => {
      const cell = `${colLetters[i]}3`;
      ws[cell] = { v: h, t: "s", s: { font: { bold: true }, alignment: centerAlign } };
    });

    // Filas desde la 4: formato moneda en columnas C y D, todas centradas
    const currencyFmt = '"$"#,##0.00';
    filas.forEach((fila, rowIdx) => {
      fila.forEach((val, colIdx) => {
        const cell = `${colLetters[colIdx]}${rowIdx + 4}`;
        const isCurrency = (colIdx === 2 || colIdx === 3) && val !== null;
        ws[cell] = {
          v: val ?? "-",
          t: isCurrency ? "n" : "s",
          s: { alignment: centerAlign, ...(isCurrency ? { numFmt: currencyFmt } : {}) },
          ...(isCurrency ? { z: currencyFmt } : {}),
        };
      });
    });

    ws["!ref"] = `A1:E${filas.length + 3}`;
    ws["!cols"] = [{ wch: 10 }, { wch: 38 }, { wch: 16 }, { wch: 16 }, { wch: 10 }];

    const libro = XLSXStyle.utils.book_new();
    XLSXStyle.utils.book_append_sheet(libro, ws, "Precios");
    XLSXStyle.writeFile(libro, `Precios_${nombrePrincipal}.xlsx`);
  };

  const porcReal = (completo) =>
    completoPC200 && completo ? `${((completo / completoPC200) * 100).toFixed(0)}%` : "-";

  const filasTabla = [
    { teorico: "100%", maquina: "PC200", label: "PC200", completo: completoPC200, sinGasoil: sinGasoilPC200, tieneSinGasoil: true },
    { teorico: "45%", maquina: "Retropala", label: "Retropala", completo: completoRetropala, sinGasoil: sinGasoilRetropala, tieneSinGasoil: true },
    { teorico: "70%", maquina: "Pala cargadora", label: "Pala cargadora", completo: completoPala, sinGasoil: sinGasoilPala, tieneSinGasoil: true },
    { teorico: "75%", maquina: "Motoniveladora", label: "Motoniveladora", completo: completoMotoniveladora, sinGasoil: sinGasoilMotoniveladora, tieneSinGasoil: true },
    { teorico: "60%", maquina: "Camión batea", label: "Camión batea (hora)", completo: completoCamionBatea },
    { teorico: "385%", maquina: "Carretón grande", label: "Carretón grande (hasta 50 km)", completo: completoCarretonGrande },
    { teorico: "300%", maquina: "Carretón chico", label: "Carretón chico - mínimo (hasta 50 km)", completo: completoCarretonChico, onCotizar: onCotizarCarreton },
    { teorico: "5%", maquina: "Viaje batea", label: "Viaje batea x Km (mínimo 50km)", completo: completoViajeBatea, onCotizar: onCotizarBatea },
  ];

  return (
    <>
      <div className="w-75 mx-auto my-2">
      <div className="position-relative d-flex align-items-center mb-3">
        <h6 className="mb-0 w-100 text-center">
          Precios - {nombrePrincipal}{fechaPrincipal ? <span className="fw-normal"> ({fechaPrincipal})</span> : ""}
        </h6>
        <div className="position-absolute end-0 d-flex gap-2">
          <Button size="sm" variant="outline-primary" onClick={onCrearLista}>
            Crear lista precios
          </Button>
          <Button size="sm" variant="outline-secondary" onClick={() => setShowHistorial(true)}>
            Historial
          </Button>
        </div>
      </div>

      <div className="d-flex justify-content-end gap-2 mb-4">
        <Button size="sm" variant="outline-warning" onClick={onAbrirConsumos}>
          Consumos gasoil
        </Button>
        <Button size="sm" variant="outline-light" onClick={exportarExcel}>
          Excel
        </Button>
        <Button size="sm" variant="outline-success" onClick={() => navigate(-1)}>
          Volver
        </Button>
      </div>

      <div>
        <Table striped bordered hover className="text-center align-middle">
          <thead className="table-dark">
            <tr>
              <th>% Teórico</th>
              <th>Máquina</th>
              <th>Completo</th>
              <th>Sin Gasoil</th>
              <th>% Real</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {filasTabla.map((f) => (
              <tr key={f.maquina}>
                <td>{f.teorico}</td>
                <td>{f.label}</td>
                <td>
                  <Monto valor={f.completo} onClick={() => onVerDetalle(f.maquina, "completo")} />
                </td>
                <td>
                  {f.tieneSinGasoil ? (
                    <Monto valor={f.sinGasoil} onClick={() => onVerDetalle(f.maquina, "sinGasoil")} />
                  ) : (
                    "-"
                  )}
                </td>
                <td>{porcReal(f.completo)}</td>
                <td>
                  <div className="d-flex gap-1 justify-content-center">
                    <Button size="sm" variant="outline-success" onClick={() => onVerDetalle(f.maquina)}>
                      Ver
                    </Button>
                    {f.onCotizar && (
                      <Button size="sm" variant="outline-primary" onClick={f.onCotizar}>
                        Cotizar
                      </Button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </Table>
      </div>
      </div>

      <HistorialPreciosModal
        show={showHistorial}
        onHide={() => setShowHistorial(false)}
        listas={listasHistoricas}
        onBorrarLista={onBorrarLista}
      />
    </>
  );
};

export default PreciosTabla;
