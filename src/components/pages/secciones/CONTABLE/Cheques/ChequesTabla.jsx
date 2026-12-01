import React, { useState, useMemo } from "react";
import { createPortal } from "react-dom";
import { Table, Dropdown, Button, Form } from "react-bootstrap";
import { useNavigate } from "react-router-dom";
import XLSXStyle from "xlsx-js-style";
import { useAuth } from "../../../../../context/AuthContext";

const hoy = new Date().toLocaleDateString("en-CA");

const USOS = ["En cartera", "Pago proveedores", "Depósito en banco", "Cambio", "Ahorro", "Retiro", "Otros"];

// Borrar cheques es solo para Nacho (se reconoce por el nombre de usuario)
const esNacho = (usuario) =>
  String(usuario?.usuario || "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .includes("nacho");

const textoEstado = (c) =>
  (c.estado === "Pago proveedores" || c.estado === "Retiro") && c.proveedor
    ? `${c.estado} — ${c.proveedor}`
    : c.estado;

const selectActivo = { backgroundImage: "none" };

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

const formatoMoneda = (valor) =>
  Number(valor).toLocaleString("es-AR", { style: "currency", currency: "ARS" });

const formatearFecha = (fecha) => {
  if (!fecha) return "-";
  const p = fecha.split("-");
  return p.length === 3 ? `${p[2]}-${p[1]}-${p[0]}` : fecha;
};

const esVencido = (fecha, estado) => !!fecha && fecha <= hoy && estado === "En cartera";

const ChequesTabla = ({ cheques, onUtilizar, onVer }) => {
  const navigate = useNavigate();
  const { usuario } = useAuth();
  // El superadministrador puede reasignar el uso de un cheque en cualquier
  // estado, no solo cuando esta "En cartera"
  const puedeUtilizarSiempre = usuario?.rol === "superadministrador";
  const puedeBorrar = esNacho(usuario);
  const [filtroCliente, setFiltroCliente] = useState("");
  const [filtroNumero, setFiltroNumero] = useState("");
  const [filtroValor, setFiltroValor] = useState("");
  const [filtroFecha, setFiltroFecha] = useState("");
  const [filtroEstado, setFiltroEstado] = useState("En cartera");

  const unicos = (campo) => [...new Set(cheques.map((c) => c[campo]).filter(Boolean))].sort();

  const filasFiltradas = useMemo(() => {
    return cheques.filter((c) => {
      if (filtroCliente && !c.cliente?.toLowerCase().includes(filtroCliente.toLowerCase())) return false;
      if (filtroNumero) {
        const numMostrar = c.tipo === "E-Cheq" ? `E-Cheq ${c.numeroCheque}` : String(c.numeroCheque);
        if (!numMostrar.toLowerCase().includes(filtroNumero.toLowerCase())) return false;
      }
      if (filtroValor && !String(c.valor).includes(filtroValor)) return false;
      if (filtroFecha && !(c.fechaVencimiento || "").includes(filtroFecha)) return false;
      if (filtroEstado && c.estado !== filtroEstado) return false;
      return true;
    });
  }, [cheques, filtroCliente, filtroNumero, filtroValor, filtroFecha, filtroEstado]);

  const exportarExcel = () => {
    const headers = ["Cliente", "N° de Cheque", "Valor", "Fecha Vencimiento", "Estado", "Observaciones"];
    const cols = ["A", "B", "C", "D", "E", "F"];
    const currencyFmt = '"$"#,##0.00';
    const centerAlign = { horizontal: "center", vertical: "center" };
    const leftAlign = { horizontal: "left", vertical: "center" };

    const ws = {};
    ws["A1"] = { v: "CHEQUES DE TERCEROS", t: "s", s: { font: { bold: true, sz: 14 }, alignment: leftAlign } };
    ws["A2"] = { v: `Fecha: ${new Date().toLocaleDateString("es-AR")}`, t: "s", s: { font: { italic: true, sz: 10 }, alignment: leftAlign } };

    headers.forEach((h, i) => {
      ws[`${cols[i]}3`] = { v: h, t: "s", s: { font: { bold: true }, alignment: centerAlign } };
    });

    filasFiltradas.forEach((c, rowIdx) => {
      const estado = textoEstado(c);
      const numMostrar = c.tipo === "E-Cheq" ? `E-Cheq ${c.numeroCheque}` : c.numeroCheque;
      const fila = [c.cliente, numMostrar, c.valor, formatearFecha(c.fechaVencimiento), estado, c.observaciones || "-"];
      fila.forEach((val, colIdx) => {
        const esCurrency = colIdx === 2;
        ws[`${cols[colIdx]}${rowIdx + 4}`] = {
          v: val ?? "-",
          t: esCurrency ? "n" : "s",
          ...(esCurrency ? { z: currencyFmt } : {}),
          s: { alignment: centerAlign, ...(esCurrency ? { numFmt: currencyFmt } : {}) },
        };
      });
    });

    ws["!ref"] = `A1:F${filasFiltradas.length + 3}`;
    ws["!cols"] = [{ wch: 28 }, { wch: 16 }, { wch: 18 }, { wch: 18 }, { wch: 30 }, { wch: 30 }];

    const libro = XLSXStyle.utils.book_new();
    XLSXStyle.utils.book_append_sheet(libro, ws, "Cheques");
    XLSXStyle.writeFile(libro, "Cheques_Terceros.xlsx");
  };

  const FiltroSelect = ({ value, onChange, placeholder, opciones, width = "180px" }) => (
    <div style={{ position: "relative", width }}>
      <Form.Select
        size="sm"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        style={value ? selectActivo : {}}
      >
        <option value="">{placeholder}</option>
        {opciones.map((op) => {
          const val = typeof op === "object" ? op.value : op;
          const label = typeof op === "object" ? op.label : op;
          return <option key={val} value={val}>{label}</option>;
        })}
      </Form.Select>
      {value && <span onClick={() => onChange("")} style={estiloX}>✕</span>}
    </div>
  );

  return (
    <div className="w-75 mx-auto my-2">
      <h6 className="text-center mb-2">Cheques de Terceros</h6>
      {(() => {
        const enCartera = cheques.filter((c) => c.estado === "En cartera");
        const montoTotal = enCartera.reduce((sum, c) => sum + (c.valor || 0), 0);
        return (
          <div className="d-flex justify-content-between align-items-start mb-3">
            <div style={{ fontSize: "0.9rem" }}>
              <div>Cantidad de cheques en cartera: <strong style={{ color: "var(--lepa-orange)", fontSize: "1.1rem" }}>{enCartera.length}</strong></div>
              <div>Monto cheques en cartera: <strong style={{ color: "var(--lepa-orange)" }}>{formatoMoneda(montoTotal)}</strong></div>
            </div>
            <div className="d-flex gap-2">
              <Button size="sm" variant="outline-light" onClick={exportarExcel}>Excel</Button>
              <Button size="sm" variant="outline-success" onClick={() => navigate(-1)}>Volver</Button>
            </div>
          </div>
        );
      })()}

      <div className="d-flex flex-wrap gap-3 mb-3 align-items-center">
        <Form.Control
          size="sm"
          type="search"
          placeholder="Cliente..."
          value={filtroCliente}
          onChange={(e) => setFiltroCliente(e.target.value)}
          style={{ width: "200px" }}
        />
        <Form.Control
          size="sm"
          type="search"
          placeholder="N° Cheque"
          value={filtroNumero}
          onChange={(e) => setFiltroNumero(e.target.value)}
          style={{ width: "160px" }}
        />
        <Form.Control
          size="sm"
          type="search"
          placeholder="Valor..."
          value={filtroValor}
          onChange={(e) => setFiltroValor(e.target.value)}
          style={{ width: "180px" }}
        />
        <Form.Control
          size="sm"
          type="search"
          placeholder="Fecha vencimiento..."
          value={filtroFecha}
          onChange={(e) => setFiltroFecha(e.target.value)}
          style={{ width: "190px" }}
        />
        <FiltroSelect
          value={filtroEstado}
          onChange={setFiltroEstado}
          placeholder="Estado"
          opciones={unicos("estado")}
          width="160px"
        />
      </div>

      <div style={{ maxHeight: "calc(100vh - 280px)", overflowY: "auto" }}>
      <Table striped bordered hover className="text-center align-middle">
        <thead className="table-dark sticky-top">
          <tr>
            <th>Cliente</th>
            <th>N° de Cheque</th>
            <th>Valor</th>
            <th>Fecha Vencimiento</th>
            <th>Estado</th>
            <th>Observaciones</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {filasFiltradas.length === 0 ? (
            <tr>
              <td colSpan="7">No hay cheques registrados</td>
            </tr>
          ) : (
            filasFiltradas.map((c) => (
              <tr key={c._id}>
                <td>{c.cliente}</td>
                <td>{c.tipo === "E-Cheq" ? `E-Cheq ${c.numeroCheque}` : c.numeroCheque}</td>
                <td className={esVencido(c.fechaVencimiento, c.estado) ? "text-danger fw-bold" : ""}>
                  {formatoMoneda(c.valor)}
                </td>
                <td>{formatearFecha(c.fechaVencimiento)}</td>
                <td>{textoEstado(c)}</td>
                <td>{c.observaciones || "-"}</td>
                <td className="d-flex gap-1 justify-content-center">
                  <Button size="sm" variant="outline-success" onClick={() => onVer(c)}>
                    Ver
                  </Button>
                  <Dropdown onSelect={(uso) => onUtilizar(c, uso)}>
                    <Dropdown.Toggle
                      size="sm"
                      variant="outline-primary"
                      disabled={!puedeUtilizarSiempre && c.estado !== "En cartera"}
                    >
                      Utilizar
                    </Dropdown.Toggle>
                    {/* El menu va por portal al body: dentro de la tabla queda
                        atrapado en el div con overflow, que lo recorta y le
                        agrega scroll. El contexto de Dropdown viaja igual por
                        el arbol de React, asi que onSelect sigue funcionando. */}
                    {createPortal(
                      <Dropdown.Menu align="end" popperConfig={{ strategy: "fixed" }}>
                        {USOS.map((uso) => (
                          <Dropdown.Item key={uso} eventKey={uso}>
                            {uso}
                          </Dropdown.Item>
                        ))}
                        {puedeBorrar && (
                          <>
                            <Dropdown.Divider />
                            {/* Un cheque ya utilizado no se puede borrar */}
                            <Dropdown.Item eventKey="Borrar" disabled={c.estado !== "En cartera"}>
                              Borrar
                            </Dropdown.Item>
                          </>
                        )}
                      </Dropdown.Menu>,
                      document.body
                    )}
                  </Dropdown>
                </td>
              </tr>
            ))
          )}
        </tbody>
      </Table>
      </div>
    </div>
  );
};

export default ChequesTabla;
