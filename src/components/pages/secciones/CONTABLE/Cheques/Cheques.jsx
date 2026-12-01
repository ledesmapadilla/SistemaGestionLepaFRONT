import React, { useState, useEffect } from "react";
import { listarCobros, actualizarEstadoCheque, editarCheque, borrarCheque } from "../../../../../helpers/queriesCobros.js";
import { listarProveedores } from "../../../../../helpers/queriesProveedores.js";
import { Spinner, Modal, Button, Form, InputGroup } from "react-bootstrap";
import ChequesTabla from "./ChequesTabla.jsx";
import Swal from "sweetalert2";

const avisoDestino = (destino) =>
  Swal.fire({
    icon: "success",
    title: "Destino asignado",
    text: `El cheque quedó en "${destino}".`,
    timer: 1500,
    showConfirmButton: false,
  });

const avisoError = () =>
  Swal.fire("Error", "No se pudo asignar el destino del cheque.", "error");

const Cheques = () => {
  const [loading, setLoading] = useState(true);
  const [cheques, setCheques] = useState([]);
  const [proveedores, setProveedores] = useState([]);

  const [modalPago, setModalPago] = useState(null);
  const [proveedor, setProveedor] = useState("");
  const [observaciones, setObservaciones] = useState("");

  const [modalCambio, setModalCambio] = useState(null);
  const [tasaInteres, setTasaInteres] = useState("");
  const [gastos, setGastos] = useState("");
  const [montoDescontado, setMontoDescontado] = useState("");
  const [fechaCambio, setFechaCambio] = useState("");
  const [diasClearing, setDiasClearing] = useState("3");
  const [empresaCambio, setEmpresaCambio] = useState("");
  const [obsCambio, setObsCambio] = useState("");

  const [modalVer, setModalVer] = useState(null);
  const [obsVer, setObsVer] = useState("");

  const [modalEditar, setModalEditar] = useState(null);
  const [editTipo, setEditTipo] = useState("Cheque");
  const [editNumero, setEditNumero] = useState("");
  const [editFecha, setEditFecha] = useState("");
  const [editMonto, setEditMonto] = useState("");

  useEffect(() => {
    const cargar = async () => {
      try {
        const [cobros, resProveedores] = await Promise.all([listarCobros("?incluirProveedores=true"), listarProveedores()]);
        const listaProveedores = await resProveedores.json();
        setProveedores(listaProveedores.map((p) => p.razonsocial).sort());
        const filas = [];
        cobros.forEach((cobro) => {
          const medios = Array.isArray(cobro.mediosPago) ? cobro.mediosPago : [];
          medios.forEach((m, medioIndex) => {
            if (m.medioPago === "Cheque" || m.medioPago === "E-Cheq") {
              filas.push({
                _id: `${cobro._id}-${medioIndex}`,
                cobroId: cobro._id,
                medioIndex,
                cliente: cobro.origen === "proveedor" ? `${cobro.cliente} (proveedor)` : cobro.cliente,
                numeroCheque: m.numeroCheque || "-",
                valor: m.monto,
                fechaVencimiento: m.fechaCobro || "",
                tipo: m.medioPago,
                estado: m.estado || "En cartera",
                proveedor: m.proveedor || "",
                tasaInteres: m.tasaInteres ?? null,
                gastosPorc: m.gastosPorc ?? null,
                montoDescontado: m.montoDescontado ?? null,
                fechaCambio: m.fechaCambio || "",
                observaciones: m.observaciones || "",
              });
            }
          });
        });
        filas.sort((a, b) => (a.fechaVencimiento || "").localeCompare(b.fechaVencimiento || ""));
        setCheques(filas);
      } catch (error) {
        console.error("Error al cargar cheques:", error);
      } finally {
        setLoading(false);
      }
    };
    cargar();
  }, []);

  useEffect(() => {
    if (!modalCambio) return;
    const dias = calcularDiasInteres(fechaCambio, modalCambio.fechaVencimiento, diasClearing);
    const tasa = parsearNumero(tasaInteres);
    const intereses = tasa != null && dias ? (modalCambio.valor || 0) * (tasa / 100 / 30) * dias : 0;
    const gast = parsearNumero(gastos);
    const gastosImp = gast != null ? (modalCambio.valor || 0) * (gast / 100) : 0;
    const total = intereses + gastosImp;
    setMontoDescontado(total > 0 ? total.toLocaleString("es-AR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : "");
  }, [tasaInteres, gastos, fechaCambio, diasClearing, modalCambio]);

  const abrirEditar = (fila) => {
    setModalEditar(fila);
    setEditTipo(fila.tipo);
    setEditNumero(fila.numeroCheque === "-" ? "" : fila.numeroCheque);
    setEditFecha(fila.fechaVencimiento || "");
    setEditMonto(Number(fila.valor || 0).toLocaleString("es-AR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
  };

  const confirmarEditar = async () => {
    const monto = parsearNumero(editMonto);
    if (!(monto > 0)) return Swal.fire("Atención", "El monto debe ser mayor a 0.", "warning");
    const datos = { medioPago: editTipo, numeroCheque: editNumero.trim(), fechaCobro: editFecha, monto };
    const resp = await editarCheque(modalEditar.cobroId, modalEditar.medioIndex, datos);
    if (!resp?.ok) {
      const data = await resp?.json().catch(() => null);
      return Swal.fire("Error", data?.msg || "No se pudo editar el cheque.", "error");
    }
    setCheques((prev) =>
      prev
        .map((c) =>
          c._id === modalEditar._id
            ? { ...c, tipo: editTipo, numeroCheque: datos.numeroCheque || "-", fechaVencimiento: editFecha, valor: monto }
            : c
        )
        .sort((a, b) => (a.fechaVencimiento || "").localeCompare(b.fechaVencimiento || ""))
    );
    setModalEditar(null);
    Swal.fire({ icon: "success", title: "Cheque actualizado", timer: 1500, showConfirmButton: false });
  };

  const confirmarBorrar = async (fila) => {
    const numero = fila.tipo === "E-Cheq" ? `E-Cheq ${fila.numeroCheque}` : fila.numeroCheque;
    const { isConfirmed } = await Swal.fire({
      title: "¿Borrar el cheque?",
      text: `N° ${numero} de ${fila.cliente} por ${formatoMoneda(fila.valor)}. Se saca del cobro.`,
      icon: "warning",
      showCancelButton: true,
      confirmButtonText: "Sí, borrar",
      cancelButtonText: "Cancelar",
    });
    if (!isConfirmed) return;
    const resp = await borrarCheque(fila.cobroId, fila.medioIndex);
    if (!resp?.ok) {
      const data = await resp?.json().catch(() => null);
      return Swal.fire("Error", data?.msg || "No se pudo borrar el cheque.", "error");
    }
    // Los medios de pago que venían después en el mismo cobro corren un lugar
    setCheques((prev) =>
      prev
        .filter((c) => c._id !== fila._id)
        .map((c) => {
          if (c.cobroId !== fila.cobroId || c.medioIndex < fila.medioIndex) return c;
          const medioIndex = c.medioIndex - 1;
          return { ...c, medioIndex, _id: `${c.cobroId}-${medioIndex}` };
        })
    );
    Swal.fire({ icon: "success", title: "Cheque borrado", timer: 1500, showConfirmButton: false });
  };

  const confirmarRetiro = async (fila) => {
    const { value: quien } = await Swal.fire({
      title: "¿Retiro por quién?",
      input: "radio",
      inputOptions: { "Agustín": "Agustín", "Nacho": "Nacho" },
      inputValidator: (v) => (!v ? "Elegí quién retira." : undefined),
      showCancelButton: true,
      confirmButtonText: "Confirmar",
      cancelButtonText: "Cancelar",
    });
    if (!quien) return;
    const resp = await actualizarEstadoCheque(fila.cobroId, fila.medioIndex, "Retiro", fila.observaciones || "", quien, {
      tasaInteres: null, gastosPorc: null, montoDescontado: null, fechaCambio: "",
    });
    if (!resp?.ok) return avisoError();
    setCheques((prev) =>
      prev.map((c) =>
        c._id === fila._id
          ? { ...c, estado: "Retiro", proveedor: quien, tasaInteres: null, gastosPorc: null, montoDescontado: null, fechaCambio: "" }
          : c
      )
    );
    avisoDestino(`Retiro — ${quien}`);
  };

  const handleUtilizar = async (fila, uso) => {
    if (uso === "Editar") return abrirEditar(fila);
    if (uso === "Borrar") return confirmarBorrar(fila);
    if (uso === "Retiro") return confirmarRetiro(fila);
    if (uso === "Pago proveedores") {
      setModalPago(fila);
      setProveedor("");
      setObservaciones("");
      return;
    }
    if (uso === "Cambio") {
      setModalCambio(fila);
      setTasaInteres("");
      setGastos("");
      setMontoDescontado("");
      setFechaCambio(new Date().toLocaleDateString("en-CA"));
      setDiasClearing("3");
      setEmpresaCambio("");
      setObsCambio("");
      return;
    }
    const resp = await actualizarEstadoCheque(fila.cobroId, fila.medioIndex, uso, "", "", { tasaInteres: null, gastosPorc: null, montoDescontado: null, fechaCambio: "" });
    if (!resp?.ok) return avisoError();
    setCheques((prev) =>
      prev.map((c) =>
        c._id === fila._id ? { ...c, estado: uso, proveedor: "", tasaInteres: null, gastosPorc: null, montoDescontado: null, fechaCambio: "", observaciones: "" } : c
      )
    );
    avisoDestino(uso);
  };

  const confirmarPagoProveedor = async () => {
    if (!proveedor.trim()) return Swal.fire("Atención", "El proveedor es obligatorio.", "warning");
    const resp = await actualizarEstadoCheque(
      modalPago.cobroId, modalPago.medioIndex,
      "Pago proveedores", observaciones.trim(), proveedor.trim(),
      { tasaInteres: null, gastosPorc: null, montoDescontado: null }
    );
    if (!resp?.ok) return avisoError();
    setCheques((prev) =>
      prev.map((c) =>
        c._id === modalPago._id
          ? { ...c, estado: "Pago proveedores", proveedor: proveedor.trim(), tasaInteres: null, gastosPorc: null, montoDescontado: null, observaciones: observaciones.trim() }
          : c
      )
    );
    setModalPago(null);
    avisoDestino("Pago proveedores");
  };

  const parsearNumero = (val) => {
    if (val === "" || val == null) return null;
    const s = String(val).trim();
    let limpio;
    if (s.includes(",") && s.includes(".")) {
      // "1.234,56" → dot=miles, comma=decimal
      limpio = s.replace(/\./g, "").replace(",", ".");
    } else if (s.includes(",")) {
      // "2,5" → comma=decimal
      limpio = s.replace(",", ".");
    } else {
      // "2.5" → dot=decimal
      limpio = s;
    }
    const n = parseFloat(limpio);
    return isNaN(n) ? null : n;
  };

  const formatearPorcentaje = (val, setter) => {
    const n = parsearNumero(val);
    if (n != null) setter(n.toLocaleString("es-AR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
  };

  const calcularDiasInteres = (desde, hasta, clearing = 0) => {
    if (!desde || !hasta) return null;
    const d1 = new Date(desde);
    const d2 = new Date(hasta);
    const diff = Math.round((d2 - d1) / (1000 * 60 * 60 * 24)) + (parseInt(clearing) || 0);
    return diff > 0 ? diff : null;
  };

  const confirmarCambio = async () => {
    const extras = {
      tasaInteres: parsearNumero(tasaInteres),
      gastosPorc: parsearNumero(gastos),
      montoDescontado: parsearNumero(montoDescontado),
      fechaCambio: fechaCambio.trim(),
    };
    const resp = await actualizarEstadoCheque(
      modalCambio.cobroId, modalCambio.medioIndex,
      "Cambio", obsCambio.trim(), empresaCambio.trim(), extras
    );
    if (!resp?.ok) return avisoError();
    setCheques((prev) =>
      prev.map((c) =>
        c._id === modalCambio._id
          ? { ...c, estado: "Cambio", proveedor: empresaCambio.trim(), ...extras, observaciones: obsCambio.trim() }
          : c
      )
    );
    setModalCambio(null);
    avisoDestino("Cambio");
  };

  const formatoMoneda = (valor) =>
    Number(valor).toLocaleString("es-AR", { style: "currency", currency: "ARS" });

  const formatearFecha = (fecha) => {
    if (!fecha) return "-";
    const p = fecha.split("-");
    return p.length === 3 ? `${p[2]}-${p[1]}-${p[0]}` : fecha;
  };

  const datosFijosCheque = (fila) => (
    <>
      <p className="mb-1"><strong>N° Cheque:</strong> {fila?.tipo === "E-Cheq" ? `E-Cheq ${fila?.numeroCheque}` : fila?.numeroCheque}</p>
      <p className="mb-1"><strong>Fecha de cobro:</strong> {formatearFecha(fila?.fechaVencimiento)}</p>
      <p className="mb-1"><strong>Razón social cheque:</strong> {fila?.cliente}</p>
      <p className="mb-3"><strong>Monto:</strong> {fila ? formatoMoneda(fila.valor) : ""}</p>
    </>
  );

  const diasInteresActual = calcularDiasInteres(fechaCambio, modalCambio?.fechaVencimiento, diasClearing);
  const tasaInteresNum = parsearNumero(tasaInteres);
  const interesesNum =
    tasaInteresNum != null && diasInteresActual
      ? (modalCambio?.valor || 0) * (tasaInteresNum / 100 / 30) * diasInteresActual
      : null;
  const interesesCalculados = interesesNum != null ? formatoMoneda(interesesNum) : "";
  const gastosNum = parsearNumero(gastos);
  const gastosImporte = gastosNum != null ? (modalCambio?.valor || 0) * (gastosNum / 100) : null;
  const gastosCalculados = gastosImporte != null ? formatoMoneda(gastosImporte) : "";
  const montoDescontadoCalc = (interesesNum ?? 0) + (gastosImporte ?? 0);

  if (loading) return <Spinner animation="border" className="d-block mx-auto my-5" />;

  return (
    <>
      <ChequesTabla
        cheques={cheques}
        onUtilizar={handleUtilizar}
        onVer={(c) => { setModalVer(c); setObsVer(c.observaciones || ""); }}
      />

      {/* Modal Ver */}
      <Modal show={!!modalVer} onHide={() => setModalVer(null)} centered>
        <Modal.Header closeButton>
          <Modal.Title>Detalle del cheque</Modal.Title>
        </Modal.Header>
        <Modal.Body>
          <p className="mb-1">Cliente: <span className="text-secondary">{modalVer?.cliente}</span></p>
          <p className="mb-1">N° Cheque: <span className="text-secondary">{modalVer?.tipo === "E-Cheq" ? `E-Cheq ${modalVer?.numeroCheque}` : modalVer?.numeroCheque}</span></p>
          <p className="mb-1">Tipo: <span className="text-secondary">{modalVer?.tipo}</span></p>
          <p className="mb-1">Fecha de cobro: <span className="text-secondary">{formatearFecha(modalVer?.fechaVencimiento)}</span></p>
          <p className="mb-1">Monto: <span className="text-secondary">{modalVer ? formatoMoneda(modalVer.valor) : ""}</span></p>
          <p className="mb-1">Estado: <span className="text-secondary">{modalVer?.estado}</span></p>
          {modalVer?.proveedor && (
            <p className="mb-1">
              {modalVer.estado === "Cambio" ? "Empresa:" : modalVer.estado === "Retiro" ? "Retiró:" : "Proveedor:"} <span className="text-secondary">{modalVer.proveedor}</span>
            </p>
          )}
          {modalVer?.estado === "Cambio" && (
            <>
              {modalVer.fechaCambio && <p className="mb-1">Fecha: <span className="text-secondary">{formatearFecha(modalVer.fechaCambio)}</span></p>}
              {modalVer.fechaCambio && modalVer.fechaVencimiento && (() => {
                const dias = calcularDiasInteres(modalVer.fechaCambio, modalVer.fechaVencimiento);
                return dias != null ? <p className="mb-1">Días intereses: <span className="text-secondary">{dias}</span></p> : null;
              })()}
              {modalVer.tasaInteres != null && <p className="mb-1">Tasa interés: <span className="text-secondary">{Number(modalVer.tasaInteres).toLocaleString("es-AR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%</span></p>}
              {modalVer.gastosPorc != null && <p className="mb-1">Gastos: <span className="text-secondary">{Number(modalVer.gastosPorc).toLocaleString("es-AR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%</span></p>}
              {modalVer.montoDescontado != null && <p className="mb-1">Monto descontado: <span className="text-secondary">{formatoMoneda(modalVer.montoDescontado)}</span></p>}
            </>
          )}
          <Form.Group className="mt-2">
            <Form.Label className="fw-normal">Observaciones</Form.Label>
            <Form.Control
              as="textarea"
              rows={2}
              value={obsVer}
              onChange={(e) => setObsVer(e.target.value)}
            />
          </Form.Group>
        </Modal.Body>
        <Modal.Footer className="justify-content-center">
          <Button variant="outline-secondary" onClick={() => setModalVer(null)}>Cerrar</Button>
          <Button
            variant="outline-success"
            onClick={async () => {
              await actualizarEstadoCheque(modalVer.cobroId, modalVer.medioIndex, modalVer.estado, obsVer.trim(), modalVer.proveedor || "", {
                tasaInteres: modalVer.tasaInteres ?? null,
                gastosPorc: modalVer.gastosPorc ?? null,
                montoDescontado: modalVer.montoDescontado ?? null,
                fechaCambio: modalVer.fechaCambio ?? "",
              });
              setCheques((prev) =>
                prev.map((c) => c._id === modalVer._id ? { ...c, observaciones: obsVer.trim() } : c)
              );
              setModalVer(null);
            }}
          >
            Guardar
          </Button>
        </Modal.Footer>
      </Modal>

      {/* Modal Editar */}
      <Modal show={!!modalEditar} onHide={() => setModalEditar(null)} centered>
        <Modal.Header closeButton>
          <Modal.Title>Editar cheque</Modal.Title>
        </Modal.Header>
        <Modal.Body>
          <p className="mb-3">Cliente: <span className="text-secondary">{modalEditar?.cliente}</span></p>
          <Form.Group className="mb-2">
            <Form.Label className="mb-1 fw-normal">Tipo</Form.Label>
            <Form.Select value={editTipo} onChange={(e) => setEditTipo(e.target.value)}>
              <option value="Cheque">Cheque</option>
              <option value="E-Cheq">E-Cheq</option>
            </Form.Select>
          </Form.Group>
          <Form.Group className="mb-2">
            <Form.Label className="mb-1 fw-normal">N° Cheque</Form.Label>
            <Form.Control value={editNumero} onChange={(e) => setEditNumero(e.target.value)} />
          </Form.Group>
          <Form.Group className="mb-2">
            <Form.Label className="mb-1 fw-normal">Fecha de cobro</Form.Label>
            <Form.Control type="date" value={editFecha} onChange={(e) => setEditFecha(e.target.value)} />
          </Form.Group>
          <Form.Group>
            <Form.Label className="mb-1 fw-normal">Monto</Form.Label>
            <Form.Control
              type="text"
              value={editMonto}
              onChange={(e) => setEditMonto(e.target.value)}
              onFocus={(e) => e.target.select()}
              onBlur={() => {
                const n = parsearNumero(editMonto);
                if (n != null) setEditMonto(n.toLocaleString("es-AR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
              }}
              placeholder="0,00"
            />
          </Form.Group>
        </Modal.Body>
        <Modal.Footer className="justify-content-center">
          <Button variant="outline-secondary" onClick={() => setModalEditar(null)}>Cancelar</Button>
          <Button variant="outline-success" onClick={confirmarEditar}>Guardar</Button>
        </Modal.Footer>
      </Modal>

      {/* Modal Pago proveedor */}
      <Modal show={!!modalPago} onHide={() => setModalPago(null)} centered>
        <Modal.Header closeButton>
          <Modal.Title>Pago a proveedor</Modal.Title>
        </Modal.Header>
        <Modal.Body>
          {datosFijosCheque(modalPago)}
          <Form.Group className="mb-3">
            <Form.Label>Proveedor <span style={{ color: "#fff" }}>*</span></Form.Label>
            <Form.Select value={proveedor} onChange={(e) => setProveedor(e.target.value)}>
              <option value="">Seleccionar proveedor...</option>
              {proveedores.map((p) => (
                <option key={p} value={p}>{p}</option>
              ))}
              <option value="Retiro socios">Retiro socios</option>
              <option value="Otros">Otros</option>
            </Form.Select>
          </Form.Group>
          <Form.Group>
            <Form.Label>Observaciones</Form.Label>
            <Form.Control
              as="textarea"
              rows={2}
              value={observaciones}
              onChange={(e) => setObservaciones(e.target.value)}
            />
          </Form.Group>
        </Modal.Body>
        <Modal.Footer className="justify-content-center">
          <Button variant="outline-secondary" onClick={() => setModalPago(null)}>Cancelar</Button>
          <Button variant="outline-success" onClick={confirmarPagoProveedor} disabled={!proveedor.trim()}>
            Confirmar
          </Button>
        </Modal.Footer>
      </Modal>

      {/* Modal Cambio */}
      <Modal show={!!modalCambio} onHide={() => setModalCambio(null)} centered scrollable>
        <Modal.Header closeButton>
          <Modal.Title>Cambio de cheque</Modal.Title>
        </Modal.Header>
        <Modal.Body className="py-2">
          <p className="mb-0">N° Cheque: <span className="text-secondary">{modalCambio?.tipo === "E-Cheq" ? `E-Cheq ${modalCambio?.numeroCheque}` : modalCambio?.numeroCheque}</span></p>
          <p className="mb-0">Fecha de cobro: <span className="text-secondary">{formatearFecha(modalCambio?.fechaVencimiento)}</span></p>
          <p className="mb-0">Razón social cheque: <span className="text-secondary">{modalCambio?.cliente}</span></p>
          <p className="mb-2">Monto: <span className="text-secondary">{modalCambio ? formatoMoneda(modalCambio.valor) : ""}</span></p>

          <div className="d-flex gap-3 justify-content-center mb-2">
            <Form.Group>
              <Form.Label className="mb-1 fw-normal">Fecha</Form.Label>
              <Form.Control size="sm" type="date" value={fechaCambio} onChange={(e) => setFechaCambio(e.target.value)} />
            </Form.Group>
            <Form.Group style={{ width: "110px" }}>
              <Form.Label className="mb-1 fw-normal">Días clearing</Form.Label>
              <Form.Control size="sm" type="number" min="0" value={diasClearing} onChange={(e) => setDiasClearing(e.target.value)} />
            </Form.Group>
          </div>

          {diasInteresActual != null && (
            <p className="text-center mb-2" style={{ fontSize: "0.9rem" }}>
              Días intereses: <strong style={{ color: "var(--lepa-orange)" }}>{diasInteresActual}</strong>
            </p>
          )}

          <div className="d-flex gap-3 justify-content-center align-items-end mb-2">
            <Form.Group>
              <Form.Label className="mb-1 fw-normal">Tasa interés</Form.Label>
              <InputGroup style={{ width: "130px" }}>
                <Form.Control size="sm" type="text" value={tasaInteres} onChange={(e) => setTasaInteres(e.target.value)} onBlur={() => formatearPorcentaje(tasaInteres, setTasaInteres)} placeholder="0,00" />
                <InputGroup.Text>%</InputGroup.Text>
              </InputGroup>
            </Form.Group>
            <Form.Group>
              <Form.Label className="mb-1 fw-normal">Intereses $</Form.Label>
              <InputGroup style={{ width: "140px" }}>
                <Form.Control size="sm" readOnly value={interesesCalculados} onChange={() => {}} />
              </InputGroup>
            </Form.Group>
          </div>

          <div className="d-flex gap-3 justify-content-center align-items-end mb-2">
            <Form.Group>
              <Form.Label className="mb-1 fw-normal">Gastos</Form.Label>
              <InputGroup style={{ width: "130px" }}>
                <Form.Control size="sm" type="text" value={gastos} onChange={(e) => setGastos(e.target.value)} onBlur={() => formatearPorcentaje(gastos, setGastos)} placeholder="0,00" />
                <InputGroup.Text>%</InputGroup.Text>
              </InputGroup>
            </Form.Group>
            <Form.Group>
              <Form.Label className="mb-1 fw-normal">Gastos $</Form.Label>
              <InputGroup style={{ width: "140px" }}>
                <Form.Control size="sm" readOnly value={gastosCalculados} onChange={() => {}} />
              </InputGroup>
            </Form.Group>
          </div>

          <Form.Group className="mb-2">
            <Form.Label className="mb-1 fw-normal">Monto descontado</Form.Label>
            <InputGroup className="w-50 mx-auto">
              <Form.Control
                size="sm"
                type="text"
                value={montoDescontado}
                onChange={(e) => setMontoDescontado(e.target.value)}
                onBlur={() => {
                  const n = parsearNumero(montoDescontado);
                  if (n != null) setMontoDescontado(n.toLocaleString("es-AR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
                }}
                placeholder="0,00"
              />
            </InputGroup>
          </Form.Group>

          <Form.Group className="mb-2">
            <Form.Label className="mb-1 fw-normal">Proveedor</Form.Label>
            <Form.Select
              size="sm"
              className="w-50 mx-auto"
              value={empresaCambio}
              onChange={(e) => setEmpresaCambio(e.target.value)}
            >
              <option value="">Seleccionar proveedor...</option>
              {proveedores.map((p) => (
                <option key={p} value={p}>{p}</option>
              ))}
              <option value="Otros">Otros</option>
            </Form.Select>
          </Form.Group>

          <Form.Group>
            <Form.Label className="mb-1 fw-normal">Observaciones</Form.Label>
            <Form.Control
              size="sm"
              as="textarea"
              rows={1}
              value={obsCambio}
              onChange={(e) => setObsCambio(e.target.value)}
            />
          </Form.Group>
        </Modal.Body>
        <Modal.Footer className="justify-content-center py-2">
          <Button variant="outline-secondary" onClick={() => setModalCambio(null)}>Cancelar</Button>
          <Button variant="outline-success" onClick={confirmarCambio}>
            Confirmar
          </Button>
        </Modal.Footer>
      </Modal>
    </>
  );
};

export default Cheques;
