import { useState, useEffect, useMemo } from "react";
import { Button, Table, Form, Spinner, Modal } from "react-bootstrap";
import XLSXStyle from "xlsx-js-style";
import { useNavigate } from "react-router-dom";
import { obtenerCuentaCorrienteProveedor } from "../../../../../helpers/queriesCuentaCorrienteProveedor";
import { mismoTexto, unicosTexto } from "../../../../../helpers/normTexto.js";

const formatoMoneda = (valor) => {
  if (valor === undefined || valor === null) return "-";
  return Number(valor).toLocaleString("es-AR", { style: "currency", currency: "ARS" });
};

const formatearFecha = (fecha) => {
  if (!fecha) return "-";
  const p = fecha.substring(0, 10).split("-");
  return p.length === 3 ? `${p[2]}-${p[1]}-${p[0]}` : fecha;
};

const estiloX = {
  position: "absolute", right: "10px", top: "50%",
  transform: "translateY(-50%)", cursor: "pointer",
  color: "#fff", fontSize: "14px", fontWeight: "900",
  zIndex: 5, userSelect: "none",
};

const CuentaCorrienteProveedor = () => {
  const navigate = useNavigate();
  const [todos, setTodos] = useState([]);
  const [loading, setLoading] = useState(true);
  const [todosProveedor, setTodosProveedor] = useState([]);
  const [loadingProveedor, setLoadingProveedor] = useState(false);
  const [filtroProveedor, setFiltroProveedor] = useState("");
  const [busqueda, setBusqueda] = useState("");
  const [filtroFactura, setFiltroFactura] = useState("");
  const [soloConDeuda, setSoloConDeuda] = useState(true);
  const [chequeSel, setChequeSel] = useState(null); // cheque/e-cheq cuyo detalle se muestra
  const [pagoSel, setPagoSel] = useState(null); // pago cuyo detalle (origen, facturas, medios) se muestra

  useEffect(() => {
    const cargar = async () => {
      try {
        const data = await obtenerCuentaCorrienteProveedor();
        setTodos(Array.isArray(data) ? data : []);
      } catch (error) {
        console.error(error);
      } finally {
        setLoading(false);
      }
    };
    cargar();
  }, []);

  useEffect(() => {
    const cargarDetalle = async () => {
      if (!filtroProveedor) {
        setTodosProveedor([]);
        return;
      }
      setLoadingProveedor(true);
      try {
        const data = await obtenerCuentaCorrienteProveedor(filtroProveedor);
        setTodosProveedor(Array.isArray(data) ? data : []);
      } catch (error) {
        console.error("Error al cargar cuenta corriente de proveedor:", error);
        setTodosProveedor([]);
      } finally {
        setLoadingProveedor(false);
      }
    };
    cargarDetalle();
  }, [filtroProveedor]);

  const proveedores = useMemo(() => {
    return unicosTexto(todos.map((m) => m.proveedor)).sort();
  }, [todos]);

  const resumenPorProveedor = useMemo(() => {
    return proveedores.map((prov) => {
      const movs = todos.filter((m) => mismoTexto(m.proveedor, prov));
      const debito = movs.reduce((s, m) => s + (m.debito || 0), 0);
      const credito = movs.reduce((s, m) => s + (m.credito || 0), 0);
      return { proveedor: prov, debito, credito, saldo: debito - credito };
    });
  }, [todos, proveedores]);

  const cambiarBusqueda = (valor) => {
    setBusqueda(valor);
    setFiltroFactura("");
    const exacto = proveedores.find((p) => p.toLowerCase() === valor.trim().toLowerCase());
    setFiltroProveedor(exacto || "");
  };

  const resumenFiltrado = useMemo(() => {
    const texto = busqueda.trim().toLowerCase();
    let lista = resumenPorProveedor;
    if (texto) lista = lista.filter((r) => r.proveedor.toLowerCase().includes(texto));
    if (soloConDeuda) lista = lista.filter((r) => r.saldo > 0.01 || r.saldo < -0.01);
    return lista;
  }, [resumenPorProveedor, soloConDeuda, busqueda]);

  const movFiltrados = useMemo(() => {
    return todosProveedor;
  }, [todosProveedor]);

  const movConSaldo = useMemo(() => {
    let saldoAcum = 0;
    const cronologico = movFiltrados.map((m) => {
      saldoAcum += (m.debito || 0) - (m.credito || 0);
      return { ...m, saldo: saldoAcum };
    });
    return [...cronologico].reverse();
  }, [movFiltrados]);

  // Se filtra después de calcular el saldo, así cada fila conserva su saldo real.
  // Los pagos traen los números de las facturas que cancelan, por eso también aparecen.
  const movVisibles = useMemo(() => {
    const texto = filtroFactura.trim().toLowerCase();
    if (!texto) return movConSaldo;
    return movConSaldo.filter((m) =>
      String(m.numeroFactura || "").split("N° ").pop().toLowerCase().includes(texto)
    );
  }, [movConSaldo, filtroFactura]);

  // Con filtro de factura, de cada pago cuenta solo lo imputado a las facturas buscadas:
  // un mismo pago puede cancelar varias.
  const textoFactura = filtroFactura.trim().toLowerCase();
  const creditoDe = (m) =>
    textoFactura && m.tipo === "Pago"
      ? (m.imputaciones || [])
          .filter((i) => String(i.numeroFactura || "").toLowerCase().includes(textoFactura))
          .reduce((s, i) => s + (i.montoPagado || 0), 0)
      : m.credito || 0;
  const totalDebitos = movVisibles.reduce((s, m) => s + (m.debito || 0), 0);
  const totalCreditos = movVisibles.reduce((s, m) => s + creditoDe(m), 0);
  // Pagos de más anotados contra las facturas buscadas. Informativo: no entra en el saldo.
  const pagadoDeMas = textoFactura
    ? movVisibles.flatMap((m) => m.asignaciones || []).reduce((s, a) => s + (a.monto || 0), 0)
    : 0;

  const exportarExcel = () => {
    const centerAlign = { horizontal: "center", vertical: "center" };
    const leftAlign = { horizontal: "left", vertical: "center" };
    const currencyFmt = '"$"#,##0.00';
    const libro = XLSXStyle.utils.book_new();

    if (!filtroProveedor) {
      const ws = {};
      ws["A1"] = { v: `CUENTA CORRIENTE — ${soloConDeuda ? "Proveedores con deuda" : "Todos los proveedores"}`, t: "s", s: { font: { bold: true, sz: 14 }, alignment: leftAlign } };
      ws["A2"] = { v: new Date().toLocaleDateString("es-AR"), t: "s", s: { alignment: leftAlign } };
      ["Proveedor", "A pagar", "Pagado", "Saldo"].forEach((h, i) => {
        ws[`${["A","B","C","D"][i]}3`] = { v: h, t: "s", s: { font: { bold: true }, alignment: centerAlign } };
      });
      resumenFiltrado.forEach((r, ri) => {
        const fila = [r.proveedor, r.debito, r.credito, r.saldo];
        fila.forEach((val, ci) => {
          const isCurrency = ci > 0;
          ws[`${["A","B","C","D"][ci]}${ri + 4}`] = {
            v: val ?? "-", t: isCurrency ? "n" : "s",
            s: { alignment: centerAlign, ...(isCurrency ? { numFmt: currencyFmt } : {}) },
            ...(isCurrency ? { z: currencyFmt } : {}),
          };
        });
      });
      ws["!ref"] = `A1:D${resumenFiltrado.length + 3}`;
      ws["!cols"] = [{ wch: 30 }, { wch: 18 }, { wch: 18 }, { wch: 18 }];
      XLSXStyle.utils.book_append_sheet(libro, ws, "Resumen");
      XLSXStyle.writeFile(libro, `CuentaCorriente_Proveedores_${soloConDeuda ? "ConDeuda" : "Todos"}.xlsx`);
      return;
    }

    const cols = ["A", "B", "C", "D", "E", "F"];
    const titulo = `CUENTA CORRIENTE — ${filtroProveedor}`;
    const headers = ["Fecha", "N° Factura", "Descripción", "Obra", "A pagar", "Pagado", "Saldo"];
    const numCols = new Set([4, 5, 6]);
    const ws = {};
    ws["A1"] = { v: titulo, t: "s", s: { font: { bold: true, sz: 14 }, alignment: leftAlign } };
    ws["A2"] = { v: new Date().toLocaleDateString("es-AR"), t: "s", s: { alignment: leftAlign } };
    [...cols, "G"].forEach((col, i) => {
      ws[`${col}3`] = { v: headers[i], t: "s", s: { font: { bold: true }, alignment: centerAlign } };
    });
    movVisibles.forEach((m, ri) => {
      const fila = [
        formatearFecha(m.fecha), m.numeroFactura, m.descripcion,
        m.obra || "-",
        m.debito || 0, m.credito || 0, m.saldo ?? 0,
      ];
      fila.forEach((val, ci) => {
        const isCurrency = numCols.has(ci);
        ws[`${[...cols, "G"][ci]}${ri + 4}`] = {
          v: val ?? "-", t: isCurrency ? "n" : "s",
          s: { alignment: centerAlign, ...(isCurrency ? { numFmt: currencyFmt } : {}) },
          ...(isCurrency ? { z: currencyFmt } : {}),
        };
      });
    });
    ws["!ref"] = `A1:G${movVisibles.length + 3}`;
    ws["!cols"] = [{ wch: 12 }, { wch: 10 }, { wch: 32 }, { wch: 20 }, { wch: 16 }, { wch: 16 }, { wch: 16 }];
    XLSXStyle.utils.book_append_sheet(libro, ws, "Cuenta Corriente");
    XLSXStyle.writeFile(libro, `CuentaCorriente_${filtroProveedor}.xlsx`);
  };

  return (
    <div className="w-75 mx-auto my-2">
      <h6 className="text-center mb-1">Cuenta Corriente Proveedores <small className="text-muted">(iva incluido)</small></h6>
      <div className="d-flex justify-content-end align-items-center mb-1">
        <div className="d-flex gap-2">
          {(filtroProveedor ? movVisibles.length : resumenFiltrado.length) > 0 && (
            <Button size="sm" variant="outline-light" onClick={exportarExcel}>Excel</Button>
          )}
          <Button size="sm" variant="outline-success" onClick={() => navigate(-1)}>Volver</Button>
        </div>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "1fr auto 1fr", alignItems: "center", marginBottom: "0.5rem", gap: "0.5rem" }}>
        {/* Filtros — izquierda */}
        <div className="d-flex align-items-center gap-2">
          <Form.Label className="mb-0 text-nowrap" style={{ width: "75px" }}>Proveedor</Form.Label>
          <div style={{ position: "relative", width: "280px" }}>
            <Form.Control
              type="text"
              list="lista-proveedores-cc"
              placeholder="Buscar proveedor..."
              value={busqueda}
              onChange={(e) => cambiarBusqueda(e.target.value)}
              style={{ height: "34px", paddingRight: "28px" }}
            />
            <datalist id="lista-proveedores-cc">
              {proveedores.map((p) => (
                <option key={p} value={p} />
              ))}
            </datalist>
            {busqueda && (
              <span onClick={() => cambiarBusqueda("")} style={estiloX}>✕</span>
            )}
          </div>
          {!filtroProveedor && (
            <div className="d-flex align-items-center gap-2 ms-2">
              <span style={{ fontSize: "0.85rem", userSelect: "none" }} className={soloConDeuda ? "fw-semibold" : "text-muted"}>Con deuda</span>
              <Form.Check
                type="switch"
                id="switch-deuda-prov"
                className="mb-0"
                checked={!soloConDeuda}
                onChange={(e) => setSoloConDeuda(!e.target.checked)}
              />
              <span style={{ fontSize: "0.85rem", userSelect: "none" }} className={!soloConDeuda ? "fw-semibold" : "text-muted"}>Todos</span>
            </div>
          )}
        </div>

        {/* Totales — centro */}
        {!loading && (filtroProveedor ? movVisibles.length : resumenFiltrado.length) > 0 ? (() => {
          const totPagar = filtroProveedor
            ? totalDebitos
            : resumenFiltrado.reduce((s, r) => s + r.debito, 0);
          const totPagado = filtroProveedor
            ? totalCreditos
            : resumenFiltrado.reduce((s, r) => s + r.credito, 0);
          const totSaldo = totPagar - totPagado;
          return (
            <div>
            <div className="d-flex gap-3">
              <div className="border rounded px-3 py-1 text-center" style={{ minWidth: "150px" }}>
                <div className="text-muted" style={{ fontSize: "0.75rem" }}>A pagar</div>
                <div className="fw-bold" style={{ fontSize: "0.95rem" }}>{formatoMoneda(totPagar)}</div>
              </div>
              <div className="border rounded px-3 py-1 text-center" style={{ minWidth: "150px" }}>
                <div className="text-muted" style={{ fontSize: "0.75rem" }}>Pagado</div>
                <div className="fw-bold" style={{ fontSize: "0.95rem" }}>{formatoMoneda(totPagado)}</div>
              </div>
              <div className="border border-warning rounded px-3 py-1 text-center" style={{ minWidth: "150px" }}>
                <div className="text-muted" style={{ fontSize: "0.75rem" }}>Saldo</div>
                <div className={`fw-bold ${totSaldo > 0 ? "text-primary" : totSaldo < 0 ? "text-success" : ""}`} style={{ fontSize: "0.95rem" }}>
                  {formatoMoneda(totSaldo)}
                </div>
              </div>
            </div>
            {filtroProveedor && pagadoDeMas > 0 && (
              <div className="border border-success rounded px-3 py-1 mt-2 text-center">
                <span className="text-muted me-2" style={{ fontSize: "0.75rem" }}>Pagado de más</span>
                <span className="text-success" style={{ fontSize: "0.95rem" }}>{formatoMoneda(pagadoDeMas)}</span>
              </div>
            )}
            </div>
          );
        })() : <div />}

        {/* Filtro por factura — derecha */}
        <div className="d-flex justify-content-end">
          {filtroProveedor && (
            <Form.Control
              type="search"
              placeholder="N° de factura..."
              aria-label="Filtrar por número de factura"
              value={filtroFactura}
              onChange={(e) => setFiltroFactura(e.target.value)}
              style={{ height: "34px", maxWidth: "200px" }}
            />
          )}
        </div>
      </div>

      {loading ? (
        <div className="text-center py-5">
          <Spinner animation="border" />
        </div>
      ) : !filtroProveedor ? (
        resumenFiltrado.length === 0 ? (
          <p className="text-muted">Sin movimientos.</p>
        ) : (
          <div style={{ maxHeight: "calc(100vh - 260px)", overflowY: "auto" }}>
            <Table striped bordered hover className="text-center align-middle">
              <thead className="table-dark sticky-top">
                <tr>
                  <th>Proveedor</th>
                  <th>A pagar</th>
                  <th>Pagado</th>
                  <th>Saldo</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {resumenFiltrado.map((r) => (
                  <tr key={r.proveedor}>
                    <td className="text-start fw-semibold">{r.proveedor}</td>
                    <td>{formatoMoneda(r.debito)}</td>
                    <td>{formatoMoneda(r.credito)}</td>
                    <td className={r.saldo < 0 ? "text-success fw-semibold" : r.saldo > 0 ? "text-primary fw-semibold" : ""}>
                      {formatoMoneda(r.saldo)}
                    </td>
                    <td>
                      <Button size="sm" variant="outline-success" onClick={() => cambiarBusqueda(r.proveedor)}>Ver</Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </div>
        )
      ) : loadingProveedor ? (
        <div className="text-center py-5">
          <Spinner animation="border" />
        </div>
      ) : (
        movConSaldo.length === 0 ? (
          <p className="text-muted">Sin movimientos para este proveedor.</p>
        ) : movVisibles.length === 0 ? (
          <p className="text-muted">Sin movimientos con ese número de factura.</p>
        ) : (
          <div style={{ maxHeight: "calc(100vh - 260px)", overflowY: "auto" }}>
          <Table striped bordered hover className="text-center align-middle">
            <thead className="table-dark sticky-top">
              <tr>
                <th>Fecha</th>
                <th>N° Factura</th>
                <th>Descripción</th>
                <th>Obra</th>
                <th>A pagar</th>
                <th>Pagado</th>
                <th>Saldo</th>
              </tr>
            </thead>
            <tbody>
              {movVisibles.map((m) => (
                <tr key={`${m._id}-${m.tipo}`}>
                  <td>{formatearFecha(m.fecha)}</td>
                  <td>{m.tipo === "Pago" ? <LinkPago onClick={() => setPagoSel(m)}>{m.numeroFactura}</LinkPago> : m.numeroFactura}</td>
                  <td>
                    {m.mediosDetalle?.some((d) => d.esCheque)
                      ? m.mediosDetalle.map((d, i) => (
                          <span key={i}>
                            {i > 0 && ", "}
                            {d.esCheque ? (
                              <span
                                role="button"
                                tabIndex={0}
                                title="Ver detalle"
                                style={{ textDecoration: "underline", textDecorationThickness: "1px", textUnderlineOffset: "4px", cursor: "pointer" }}
                                onClick={() => setChequeSel(d)}
                                onKeyDown={(e) => { if (e.key === "Enter") setChequeSel(d); }}
                              >
                                {d.medioPago}
                              </span>
                            ) : (
                              d.medioPago
                            )}
                          </span>
                        ))
                      : m.descripcion}
                  </td>
                  <td className="text-muted">{m.obra || "-"}</td>
                  <td>{m.debito ? formatoMoneda(m.debito) : "-"}</td>
                  <td>{m.credito ? (m.tipo === "Pago" ? <LinkPago onClick={() => setPagoSel(m)}>{formatoMoneda(m.credito)}</LinkPago> : <span style={{ textDecoration: "underline", textDecorationThickness: "1px", textUnderlineOffset: "4px" }}>{formatoMoneda(m.credito)}</span>) : "-"}</td>
                  <td className={m.saldo < 0 ? "text-success fw-semibold" : m.saldo > 0 ? "text-primary fw-semibold" : ""}>
                    {formatoMoneda(m.saldo)}
                  </td>
                </tr>
              ))}
            </tbody>
          </Table>
          </div>
        )
      )}

      <Modal show={!!pagoSel} onHide={() => setPagoSel(null)} centered size="lg">
        <Modal.Header closeButton>
          <Modal.Title>Pago del {formatearFecha(pagoSel?.fecha)}</Modal.Title>
        </Modal.Header>
        <Modal.Body>
          {pagoSel && (
            <>
              <Table bordered size="sm" className="mb-3 align-middle">
                <tbody>
                  <FilaDetalle label="Origen" valor={pagoSel.origen || "-"} />
                  <FilaDetalle label="Proveedor" valor={pagoSel.proveedor} />
                  <FilaDetalle label="Total pagado" valor={formatoMoneda(pagoSel.credito)} />
                  {pagoSel.observaciones && <FilaDetalle label="Observaciones" valor={pagoSel.observaciones} />}
                </tbody>
              </Table>

              <div className="text-muted mb-1" style={{ fontSize: "0.85rem" }}>Facturas que cancela</div>
              {pagoSel.imputaciones?.length ? (
                <Table striped bordered hover size="sm" className="text-center align-middle mb-3">
                  <thead className="table-dark">
                    <tr>
                      <th>Fecha</th>
                      <th>Factura</th>
                      <th>Concepto</th>
                      <th>Obra</th>
                      <th>Monto imputado</th>
                    </tr>
                  </thead>
                  <tbody>
                    {pagoSel.imputaciones.map((i, idx) => (
                      <tr key={idx}>
                        <td>{formatearFecha(i.fecha)}</td>
                        <td>{i.numeroFactura ? `${i.tipoFactura} - N° ${i.numeroFactura}` : "(factura borrada)"}</td>
                        <td>{i.concepto || "-"}</td>
                        <td className="text-muted">{i.obra || "-"}</td>
                        <td>{formatoMoneda(i.montoPagado)}</td>
                      </tr>
                    ))}
                  </tbody>
                </Table>
              ) : (
                <p className="text-muted mb-3">Pago a cuenta, sin facturas imputadas.</p>
              )}
              {pagoSel.imputaciones?.length > 0 && aCuenta(pagoSel) > 1 && (
                <p className="mb-3">A cuenta corriente: {formatoMoneda(aCuenta(pagoSel))}</p>
              )}

              <div className="text-muted mb-1" style={{ fontSize: "0.85rem" }}>Medios de pago</div>
              <Table striped bordered hover size="sm" className="text-center align-middle mb-0">
                <thead className="table-dark">
                  <tr>
                    <th>Medio</th>
                    <th>N° cheque</th>
                    <th>Fecha de cobro</th>
                    <th>Monto</th>
                  </tr>
                </thead>
                <tbody>
                  {(pagoSel.mediosDetalle || []).map((d, idx) => (
                    <tr key={idx}>
                      <td>
                        {d.esCheque ? (
                          <LinkPago onClick={() => setChequeSel(d)}>{d.medioPago}</LinkPago>
                        ) : (
                          d.medioPago
                        )}
                      </td>
                      <td>{d.numeroCheque || "-"}</td>
                      <td>{d.fechaCobro ? formatearFecha(d.fechaCobro) : "-"}</td>
                      <td>{formatoMoneda(d.monto)}</td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            </>
          )}
        </Modal.Body>
        <Modal.Footer>
          <Button variant="outline-secondary" onClick={() => setPagoSel(null)}>
            Cerrar
          </Button>
        </Modal.Footer>
      </Modal>

      <Modal show={!!chequeSel} onHide={() => setChequeSel(null)} centered>
        <Modal.Header closeButton>
          <Modal.Title>
            {chequeSel?.medioPago} N° {chequeSel?.numeroCheque}
          </Modal.Title>
        </Modal.Header>
        <Modal.Body>
          {chequeSel && (
            <Table bordered size="sm" className="mb-0 align-middle">
              <tbody>
                <FilaDetalle label="Monto" valor={formatoMoneda(chequeSel.monto)} />
                <FilaDetalle label="Fecha de cobro" valor={formatearFecha(chequeSel.fechaCobro)} />
                <FilaDetalle label="Estado" valor={chequeSel.estado || "-"} />
                {chequeSel.medioPago.endsWith("tercero") && (
                  <>
                    <FilaDetalle label="Recibido de" valor={chequeSel.recibidoDe || "-"} />
                    <FilaDetalle label="Fecha de recepción" valor={formatearFecha(chequeSel.fechaRecepcion)} />
                    {chequeSel.observaciones && (
                      <FilaDetalle label="Observaciones" valor={chequeSel.observaciones} />
                    )}
                  </>
                )}
              </tbody>
            </Table>
          )}
        </Modal.Body>
        <Modal.Footer>
          <Button variant="outline-secondary" onClick={() => setChequeSel(null)}>
            Cerrar
          </Button>
        </Modal.Footer>
      </Modal>
    </div>
  );
};

// Parte del pago que no se imputó a ninguna factura.
const aCuenta = (pago) =>
  (pago.credito || 0) - (pago.imputaciones || []).reduce((s, i) => s + (i.montoPagado || 0), 0);

const LinkPago = ({ onClick, children }) => (
  <span
    role="button"
    tabIndex={0}
    title="Ver detalle"
    style={{ textDecoration: "underline", textDecorationThickness: "1px", textUnderlineOffset: "4px", cursor: "pointer" }}
    onClick={onClick}
    onKeyDown={(e) => { if (e.key === "Enter") onClick(); }}
  >
    {children}
  </span>
);

const FilaDetalle = ({ label, valor }) => (
  <tr>
    <td className="text-muted" style={{ width: "45%" }}>{label}</td>
    <td>{valor}</td>
  </tr>
);

export default CuentaCorrienteProveedor;
