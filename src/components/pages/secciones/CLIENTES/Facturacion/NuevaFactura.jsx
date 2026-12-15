import { useState, useEffect, forwardRef } from "react";
import { useForm } from "react-hook-form";
import { Button, Table, Container, Form, Row, Col, Spinner, Dropdown } from "react-bootstrap";
import { useNavigate } from "react-router-dom";
import Swal from "sweetalert2";
import AsyncButton from "../../../../shared/AsyncButton";
import { crearFactura, listarFacturas } from "../../../../../helpers/queriesFacturas";
import { listarRemitosConFacturado, listarRemitosDisponibles } from "../../../../../helpers/queriesRemitos";
import { mismoTexto } from "../../../../../helpers/normTexto.js";
import "../../../../../styles/nuevaFactura.css";

const hoy = new Date().toLocaleDateString("en-CA");

const formatearFecha = (fecha) => {
  if (!fecha) return "-";
  const p = fecha.split("-");
  return p.length === 3 ? `${p[2]}-${p[1]}-${p[0]}` : fecha;
};

const calcularTotalRemito = (items = []) =>
  items.reduce((sum, item) => sum + Number(item.cantidad) * Number(item.precioUnitario), 0);

const formatoMoneda = (valor) =>
  Number(valor).toLocaleString("es-AR", { style: "currency", currency: "ARS" });

// Toggle del desplegable de remitos con el aspecto de un select común (sin la
// clase dropdown-toggle, que le sumaría una segunda flecha).
const ToggleSelect = forwardRef(({ children, onClick, disabled }, ref) => (
  <button
    ref={ref}
    type="button"
    className="form-select text-start"
    disabled={disabled}
    onClick={(e) => {
      e.preventDefault();
      onClick(e);
    }}
  >
    {children}
  </button>
));
ToggleSelect.displayName = "ToggleSelect";

const NuevaFactura = () => {
  const navigate = useNavigate();
  const {
    register,
    handleSubmit,
    watch,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm();

  const [todosRemitos, setTodosRemitos] = useState([]);
  const [remitosDisponibles, setRemitosDisponibles] = useState([]);
  const [remitosSeleccionados, setRemitosSeleccionados] = useState([]);
  const [montosAFacturar, setMontosAFacturar] = useState({});
  const [inputFocusadoId, setInputFocusadoId] = useState(null);
  const [remitosTildados, setRemitosTildados] = useState([]);
  const [descuentoMonto, setDescuentoMonto] = useState("");
  const [descuentoObs, setDescuentoObs] = useState("");
  const [descuentoFocusado, setDescuentoFocusado] = useState(false);
  const [menuRemitosAbierto, setMenuRemitosAbierto] = useState(false);
  const [obraSeleccionada, setObraSeleccionada] = useState("");
  const [loadingDatos, setLoadingDatos] = useState(true);
  const [numerosExistentes, setNumerosExistentes] = useState([]);
  const [todasFacturas, setTodasFacturas] = useState([]);
  const [totalEditado, setTotalEditado] = useState(null);
  const [totalFocusado, setTotalFocusado] = useState(false);
  const [totalInputStr, setTotalInputStr] = useState("0");

  const clienteSeleccionado = watch("cliente");
  const tipoFactura = watch("tipoFactura");
  const ivaRate = tipoFactura === "Factura X" ? 0 : 0.21;
  const esNotaCredito = tipoFactura === "Nota de Crédito";
  const signo = esNotaCredito ? -1 : 1;

  const totalBase =
    Object.values(montosAFacturar).reduce((sum, m) => sum + (Number(m) || 0), 0) * signo;

  // Subtotal de los remitos (sin IVA), editable a mano en el pie de la tabla.
  const subtotalRemitos = totalEditado !== null ? totalEditado * signo : totalBase;
  // Descuento/bonificación sin IVA: se resta del subtotal antes del IVA. No
  // toca lo facturado de cada remito (montosPorRemito), solo el total.
  const descuento = esNotaCredito ? 0 : Math.max(Number(descuentoMonto) || 0, 0);
  const totalEfectivo = subtotalRemitos - descuento;

  useEffect(() => {
    const cargar = async () => {
      setLoadingDatos(true);
      try {
        const [remitosRaw, facturas] = await Promise.all([
          esNotaCredito ? listarRemitosConFacturado() : listarRemitosDisponibles(),
          listarFacturas(),
        ]);
        setTodosRemitos(remitosRaw);
        setRemitosSeleccionados([]);
        setMontosAFacturar({});
        setNumerosExistentes(facturas.map((f) => f.numeroFactura?.toString().trim()));
        setTodasFacturas(facturas);
      } catch (error) {
        console.error(error);
      } finally {
        setLoadingDatos(false);
      }
    };
    cargar();
  }, [esNotaCredito]);

  useEffect(() => {
    if (tipoFactura === "Factura X") {
      const numerosX = todasFacturas
        .filter((f) => f.tipoFactura === "Factura X")
        .map((f) => Number(f.numeroFactura))
        .filter((n) => !isNaN(n));
      const siguiente = numerosX.length > 0 ? Math.max(...numerosX) + 1 : 1;
      setValue("numeroFactura", siguiente, { shouldValidate: true });
    } else {
      setValue("numeroFactura", "", { shouldValidate: false });
    }
  }, [tipoFactura, todasFacturas]);

  const clientesConRemitos = [
    ...new Set(todosRemitos.map((r) => r.obra?.razonsocial).filter(Boolean)),
  ].sort();

  const obrasConRemitos = clienteSeleccionado
    ? [...new Set(
        todosRemitos
          .filter((r) => mismoTexto(r.obra?.razonsocial, clienteSeleccionado))
          .map((r) => r.obra?.nombreobra)
          .filter(Boolean)
      )].sort()
    : [];

  useEffect(() => {
    setObraSeleccionada("");
  }, [clienteSeleccionado]);

  useEffect(() => {
    if (!clienteSeleccionado) {
      setRemitosDisponibles([]);
      setRemitosTildados([]);
      return;
    }
    const idsSeleccionados = remitosSeleccionados.map((r) => r._id);
    const filtrados = todosRemitos.filter(
      (r) =>
        mismoTexto(r.obra?.razonsocial, clienteSeleccionado) &&
        (!obraSeleccionada || mismoTexto(r.obra?.nombreobra, obraSeleccionada)) &&
        !idsSeleccionados.includes(r._id)
    );
    setRemitosDisponibles(filtrados);
    setRemitosTildados([]);
  }, [clienteSeleccionado, obraSeleccionada, todosRemitos, remitosSeleccionados]);

  // Remito sin precio cargado: si se factura queda sellado en $0 y ya no toma
  // el precio de la obra. No se puede tildar hasta definir el precio.
  const sinPrecio = (r) => !esNotaCredito && calcularTotalRemito(r.items) <= 0;
  const tildables = remitosDisponibles.filter((r) => !sinPrecio(r));
  const todosTildados = tildables.length > 0 && tildables.every((r) => remitosTildados.includes(r._id));

  const alternarTilde = (id) =>
    setRemitosTildados((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));

  const alternarTodos = () =>
    setRemitosTildados(todosTildados ? [] : tildables.map((r) => r._id));

  const agregarRemitos = () => {
    const aAgregar = remitosDisponibles.filter((r) => remitosTildados.includes(r._id) && !sinPrecio(r));
    if (aAgregar.length === 0) return;
    const montos = {};
    aAgregar.forEach((remito) => {
      const totalRem = calcularTotalRemito(remito.items);
      // En la NC se propone lo facturado del remito (puede ser una parte del total).
      montos[remito._id] = esNotaCredito
        ? remito.montoFacturado || totalRem
        : totalRem - (remito.montoFacturado || 0);
    });
    setRemitosSeleccionados((prev) => [...prev, ...aAgregar]);
    setMontosAFacturar((prev) => ({ ...prev, ...montos }));
    setTotalEditado(null);
    setRemitosTildados([]);
  };

  const quitarRemito = (id) => {
    setRemitosSeleccionados(remitosSeleccionados.filter((r) => r._id !== id));
    setMontosAFacturar((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
    setTotalEditado(null);
  };

  const onSubmit = async (data) => {
    if (remitosSeleccionados.length === 0) {
      Swal.fire({ icon: "warning", title: "Sin remitos", text: "Agregá al menos un remito a la factura" });
      return;
    }
    if (descuento > 0 && descuento > subtotalRemitos) {
      Swal.fire({
        icon: "warning",
        title: "Descuento mayor al subtotal",
        text: `El descuento/bonificación (${formatoMoneda(descuento)}) no puede superar el subtotal de los remitos (${formatoMoneda(subtotalRemitos)}).`,
      });
      return;
    }

    const payload = {
      fecha: data.fecha,
      tipoFactura: data.tipoFactura,
      numeroFactura: data.numeroFactura,
      cliente: data.cliente,
      remitos: remitosSeleccionados.map((r) => r._id),
      total: totalEfectivo,
      montosPorRemito: remitosSeleccionados.map((r) => ({
        remitoId: r._id,
        monto: Number(montosAFacturar[r._id]) || 0,
      })),
      ...(esNotaCredito && { estadoPago: "Pagada", facturaAsociada: data.facturaAsociada || "" }),
      observaciones: data.observaciones || "",
      ...(descuento > 0 && { descuento: { monto: descuento, observacion: descuentoObs.trim() } }),
    };

    try {
      const respuesta = await crearFactura(payload);
      if (respuesta?.ok) {
        const { imputacion } = await respuesta.json().catch(() => ({}));
        if (imputacion) {
          // El cliente tenía saldo a favor: el backend lo imputó a las impagas más viejas.
          await Swal.fire({
            icon: "success",
            title: "Factura creada",
            html: `El cliente tenía saldo a favor: se imputaron <b>${formatoMoneda(imputacion.monto)}</b> a la(s) factura(s) N° ${imputacion.facturas.join(", ")}.<br/><small>Quedó registrado en Cobros como forma de pago "Saldo a favor".</small>`,
          });
        } else {
          Swal.fire({ icon: "success", title: "Factura creada", timer: 2000, showConfirmButton: false });
        }
        navigate("/facturacion");
      } else {
        const err = await respuesta.json();
        Swal.fire({ icon: "error", title: "Error", text: err.msg || "No se pudo crear la factura" });
      }
    } catch (error) {
      Swal.fire({ icon: "error", title: "Error inesperado", text: "No se pudo procesar la solicitud" });
    }
  };

  if (loadingDatos) {
    return (
      <Container className="py-5 text-center">
        <Spinner animation="border" />
      </Container>
    );
  }

  return (
    <Container className="py-3 w-75 nueva-factura">
      <div className="d-flex justify-content-between align-items-center mb-3">
        <h6 className="mb-0">Nueva Factura</h6>
        <Button variant="outline-success" onClick={() => navigate("/facturacion")}>Volver</Button>
      </div>

      <Form onSubmit={handleSubmit(onSubmit)}>
        <Row className="mb-2">
          <Col md={2}>
            <Form.Group>
              <Form.Label>Fecha</Form.Label>
              <Form.Control
                type="date"
                max={hoy}
                {...register("fecha", { required: "La fecha es obligatoria" })}
                isInvalid={!!errors.fecha}
              />
              <Form.Text className="text-danger">{errors.fecha?.message}</Form.Text>
            </Form.Group>
          </Col>
          <Col md={3}>
            <Form.Group>
              <Form.Label>Cliente</Form.Label>
              <Form.Select
                {...register("cliente", { required: "El cliente es obligatorio" })}
                isInvalid={!!errors.cliente}
              >
                <option value="">Seleccionar...</option>
                {clientesConRemitos.map((nombre) => (
                  <option key={nombre} value={nombre}>{nombre}</option>
                ))}
              </Form.Select>
              <Form.Text className="text-danger">{errors.cliente?.message}</Form.Text>
            </Form.Group>
          </Col>
          <Col md={2}>
            <Form.Group>
              <Form.Label>Obra</Form.Label>
              <Form.Select
                value={obraSeleccionada}
                onChange={(e) => setObraSeleccionada(e.target.value)}
                disabled={!clienteSeleccionado}
              >
                <option value="">
                  {clienteSeleccionado ? "Todas las obras" : "Primero elegí un cliente"}
                </option>
                {obrasConRemitos.map((nombre) => (
                  <option key={nombre} value={nombre}>{nombre}</option>
                ))}
              </Form.Select>
            </Form.Group>
          </Col>
          <Col md={3}>
            <Form.Group>
              <Form.Label>Tipo de Factura</Form.Label>
              <Form.Select
                {...register("tipoFactura", { required: "El tipo es obligatorio" })}
                isInvalid={!!errors.tipoFactura}
              >
                <option value="">Seleccionar...</option>
                <option>Factura A</option>
                <option>Factura X</option>
                <option>Nota de Crédito</option>
                <option>Nota de Débito</option>
              </Form.Select>
              <Form.Text className="text-danger">{errors.tipoFactura?.message}</Form.Text>
            </Form.Group>
          </Col>
          <Col md={2}>
            <Form.Group>
              <Form.Label>Número de Factura</Form.Label>
              <Form.Control
                type="text"
                readOnly={tipoFactura === "Factura X"}
                className={tipoFactura === "Factura X" ? "text-muted" : ""}
                {...register("numeroFactura", {
                  required: "El número es obligatorio",
                  validate: (v) =>
                    !numerosExistentes.includes(v?.toString().trim()) ||
                    "Este número de factura ya existe",
                })}
                isInvalid={!!errors.numeroFactura}
              />
              <Form.Text className="text-danger">{errors.numeroFactura?.message}</Form.Text>
            </Form.Group>
          </Col>
        </Row>

        {esNotaCredito && (
          <Row className="mb-2">
            <Col md={4}>
              <Form.Group>
                <Form.Label>Factura Asociada</Form.Label>
                <Form.Select
                  {...register("facturaAsociada", { required: "Seleccioná la factura asociada" })}
                  isInvalid={!!errors.facturaAsociada}
                  disabled={!clienteSeleccionado}
                >
                  <option value="">
                    {clienteSeleccionado ? "Seleccionar factura impaga..." : "Primero elegí un cliente"}
                  </option>
                  {todasFacturas
                    .filter(
                      (f) =>
                        mismoTexto(f.cliente, clienteSeleccionado) &&
                        f.estadoPago === "Pendiente" &&
                        f.tipoFactura !== "Nota de Crédito"
                    )
                    .map((f) => (
                      <option key={f._id} value={f.numeroFactura}>
                        {f.tipoFactura} N° {f.numeroFactura} — {formatearFecha(f.fecha)} — {formatoMoneda(f.tipoFactura === "Factura X" ? f.total : f.total * 1.21)}
                      </option>
                    ))}
                </Form.Select>
                <Form.Text className="text-danger">{errors.facturaAsociada?.message}</Form.Text>
              </Form.Group>
            </Col>
          </Row>
        )}

        <Row className="mb-2">
          <Col md={6}>
            <Form.Group>
              <Form.Label>Remitos</Form.Label>
              <Dropdown
                autoClose="outside"
                show={menuRemitosAbierto}
                onToggle={(abierto) => setMenuRemitosAbierto(abierto)}
              >
                <Dropdown.Toggle
                  as={ToggleSelect}
                  disabled={!clienteSeleccionado || remitosDisponibles.length === 0}
                >
                  {!clienteSeleccionado
                    ? "Primero elegí un cliente"
                    : remitosDisponibles.length === 0
                      ? obraSeleccionada
                        ? "Sin remitos con saldo para esta obra"
                        : "Sin remitos con saldo para este cliente"
                      : remitosTildados.length > 0
                        ? `${remitosTildados.length} remito(s) tildado(s)`
                        : "Seleccionar remitos..."}
                </Dropdown.Toggle>
                <Dropdown.Menu className="w-100 py-1" style={{ maxHeight: "320px", overflowY: "auto" }}>
                  <div className="px-3 py-1 border-bottom mb-1">
                    <Form.Check
                      type="checkbox"
                      id="remito-todos"
                      label="Seleccionar todos"
                      checked={todosTildados}
                      disabled={tildables.length === 0}
                      onChange={alternarTodos}
                    />
                  </div>
                  {remitosDisponibles.map((r) => {
                    const totalRem = calcularTotalRemito(r.items);
                    const saldo = totalRem - (r.montoFacturado || 0);
                    return (
                      <div key={r._id} className="px-3 py-1">
                        <Form.Check
                          type="checkbox"
                          id={`remito-${r._id}`}
                          checked={remitosTildados.includes(r._id)}
                          disabled={sinPrecio(r)}
                          onChange={() => alternarTilde(r._id)}
                          label={
                            <>
                              Remito #{r.remito} — {r.obra?.nombreobra} ({formatearFecha(r.fecha)})
                              {r.montoFacturado > 0 ? ` · Saldo: ${formatoMoneda(saldo)}` : ""}
                              {totalRem <= 0 ? " · ⚠ sin precio cargado" : ""}
                            </>
                          }
                        />
                      </div>
                    );
                  })}
                  <div
                    className="px-3 pt-2 pb-1 border-top mt-1 d-flex justify-content-end"
                    style={{ position: "sticky", bottom: 0, background: "var(--bs-dropdown-bg)" }}
                  >
                    <Button
                      variant="outline-success"
                      size="sm"
                      onClick={() => {
                        agregarRemitos();
                        setMenuRemitosAbierto(false);
                      }}
                    >
                      ✓ OK{remitosTildados.length > 0 ? ` (${remitosTildados.length})` : ""}
                    </Button>
                  </div>
                </Dropdown.Menu>
              </Dropdown>
            </Form.Group>
          </Col>
          <Col md={6}>
            <Form.Group>
              <Form.Label>Observaciones</Form.Label>
              <Form.Control
                as="textarea"
                rows={2}
                placeholder="Observaciones adicionales (opcional)"
                {...register("observaciones")}
              />
            </Form.Group>
          </Col>
        </Row>

        {!esNotaCredito && (
          <Row className="mb-2">
            <Col md={3}>
              <Form.Group>
                <Form.Label>Descuento / bonificación (sin IVA)</Form.Label>
                <Form.Control
                  type="text"
                  inputMode="decimal"
                  placeholder={formatoMoneda(0)}
                  // Con foco se edita el número pelado; al salir se muestra como moneda.
                  value={
                    descuentoFocusado
                      ? descuentoMonto
                      : descuentoMonto === ""
                        ? ""
                        : formatoMoneda(Number(descuentoMonto) || 0)
                  }
                  onFocus={(e) => {
                    setDescuentoFocusado(true);
                    const el = e.target;
                    setTimeout(() => el.select(), 0);
                  }}
                  onBlur={() => {
                    setDescuentoFocusado(false);
                    const val = parseFloat(String(descuentoMonto).replace(",", "."));
                    setDescuentoMonto(isNaN(val) || val <= 0 ? "" : String(val));
                  }}
                  onChange={(e) => setDescuentoMonto(e.target.value.replace(/[^\d.,]/g, ""))}
                  style={{ textAlign: "right" }}
                />
              </Form.Group>
            </Col>
            <Col md={9}>
              <Form.Group>
                <Form.Label>Observación del descuento</Form.Label>
                <Form.Control
                  type="text"
                  placeholder="Motivo del descuento / bonificación (opcional)"
                  value={descuentoObs}
                  onChange={(e) => setDescuentoObs(e.target.value)}
                />
              </Form.Group>
            </Col>
          </Row>
        )}

        <Row className="mb-2">
          <Col md={12} className="d-flex justify-content-end gap-2">
            <Button variant="outline-secondary" onClick={() => navigate("/facturacion")}>Cancelar</Button>
            <Button variant="outline-primary" onClick={agregarRemitos} disabled={remitosTildados.length === 0}>
              + Agregar {remitosTildados.length > 1 ? `${remitosTildados.length} remitos` : "Remito"}
            </Button>
            <AsyncButton type="submit" variant="outline-success" loading={isSubmitting}>Guardar Factura</AsyncButton>
          </Col>
        </Row>

        {remitosSeleccionados.length > 0 && (
          <Table striped bordered hover className="text-center align-middle mb-2">
            <thead className="table-dark">
              <tr>
                <th>N° Remito</th>
                <th>Fecha</th>
                <th>Obra</th>
                <th>Saldo disponible</th>
                <th>A facturar</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {remitosSeleccionados.map((r) => {
                const totalRem = calcularTotalRemito(r.items);
                const saldo = esNotaCredito ? totalRem : totalRem - (r.montoFacturado || 0);
                return (
                  <tr key={r._id}>
                    <td>{r.remito}</td>
                    <td>{formatearFecha(r.fecha)}</td>
                    <td className="text-muted" title={r.obra?.nombreobra}>{r.obra?.nombreobra}</td>
                    <td>{formatoMoneda(saldo * signo)}</td>
                    <td>
                      <Form.Control
                        type="text"
                        size="sm"
                        disabled={esNotaCredito}
                        value={
                          inputFocusadoId === r._id
                            ? (montosAFacturar[r._id] ?? "")
                            : formatoMoneda(montosAFacturar[r._id] ?? saldo)
                        }
                        onFocus={(e) => {
                          setInputFocusadoId(r._id);
                          const el = e.target;
                          setTimeout(() => el.select(), 0);
                        }}
                        onBlur={() => {
                          setInputFocusadoId(null);
                          setMontosAFacturar((prev) => {
                            const v = prev[r._id];
                            return v === "" || v == null
                              ? { ...prev, [r._id]: 0 }
                              : prev;
                          });
                        }}
                        onChange={(e) => {
                          const raw = e.target.value;
                          if (raw === "") {
                            setMontosAFacturar((prev) => ({ ...prev, [r._id]: "" }));
                            return;
                          }
                          const val = parseFloat(raw) || 0;
                          setMontosAFacturar((prev) => ({
                            ...prev,
                            [r._id]: Math.min(val, saldo),
                          }));
                        }}
                        style={{ width: "140px", textAlign: "right" }}
                      />
                    </td>
                    <td>
                      <Button variant="outline-danger" size="sm" onClick={() => quitarRemito(r._id)}>Quitar</Button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot style={{ borderTop: "2px solid #ffc107" }}>
              <tr>
                <td colSpan={4} className="text-end">
                  Subtotal (sin IVA):
                  {totalEditado !== null && (
                    <span
                      className="ms-2 text-warning"
                      style={{ fontSize: "0.75rem", cursor: "pointer" }}
                      title="Volver al calculado"
                      onClick={() => setTotalEditado(null)}
                    >
                      ↺ calculado: {formatoMoneda(Math.abs(totalBase))}
                    </span>
                  )}
                </td>
                <td>
                  <Form.Control
                    type="text"
                    size="sm"
                    value={totalFocusado ? totalInputStr : formatoMoneda(Math.abs(subtotalRemitos))}
                    onFocus={(e) => {
                      setTotalFocusado(true);
                      setTotalInputStr(String(Math.abs(subtotalRemitos)));
                      const el = e.target;
                      setTimeout(() => el.select(), 0);
                    }}
                    onBlur={() => {
                      setTotalFocusado(false);
                      const val = parseFloat(totalInputStr);
                      setTotalEditado(isNaN(val) ? 0 : val);
                    }}
                    onChange={(e) => setTotalInputStr(e.target.value)}
                    style={{ width: "140px", textAlign: "right" }}
                  />
                </td>
                <td></td>
              </tr>
              {descuento > 0 && (
                <>
                  <tr>
                    <td colSpan={4} className="text-end">
                      Descuento / bonificación (sin IVA):
                      {descuentoObs.trim() && (
                        <span className="ms-2 text-muted" style={{ fontSize: "0.8rem" }}>{descuentoObs.trim()}</span>
                      )}
                    </td>
                    <td className="text-warning">− {formatoMoneda(descuento)}</td>
                    <td></td>
                  </tr>
                  <tr>
                    <td colSpan={4} className="text-end">Neto (sin IVA):</td>
                    <td>{formatoMoneda(totalEfectivo)}</td>
                    <td></td>
                  </tr>
                </>
              )}
              <tr>
                <td colSpan={4} className="text-end">IVA {ivaRate === 0 ? "0%" : "21%"}:</td>
                <td>{formatoMoneda(Math.abs(totalEfectivo) * ivaRate)}</td>
                <td></td>
              </tr>
              <tr>
                <td colSpan={4} className="text-end fw-bold">Total + IVA:</td>
                <td className="fw-bold">{formatoMoneda(Math.abs(totalEfectivo) * (1 + ivaRate))}</td>
                <td></td>
              </tr>
            </tfoot>
          </Table>
        )}
      </Form>
    </Container>
  );
};

export default NuevaFactura;
