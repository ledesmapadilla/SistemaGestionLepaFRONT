import React, { useEffect, useState } from "react";
import { Modal, Button, Form, Row, Col, InputGroup } from "react-bootstrap";
import { useForm } from "react-hook-form";
import { listarAceites } from "../../../../../helpers/queriesAceites";
import { listarMaquinas } from "../../../../../helpers/queriesMaquinas";
import AsyncButton from "../../../../shared/AsyncButton";

// "AAAA-MM-DD" de hoy: no se cargan fechas futuras.
const hoyLocal = () => new Date().toLocaleDateString("en-CA");

const AceiteConsumoModal = ({ show, onHide, onSubmit, editando = false, consumo = null }) => {
  const { register, handleSubmit, reset, watch, formState: { errors, isSubmitting } } = useForm();
  const [aceites, setAceites] = useState([]);
  const [maquinas, setMaquinas] = useState([]);

  const cargarDatos = async () => {
    try {
      const [respAceites, respMaquinas] = await Promise.all([
        listarAceites(),
        listarMaquinas()
      ]);
      if (respAceites?.ok) setAceites(await respAceites.json());
      if (respMaquinas?.ok) setMaquinas(await respMaquinas.json());
    } catch (error) {
      console.error("Error cargando datos:", error);
    }
  };

  useEffect(() => {
    if (show) {
      cargarDatos();
      if (editando && consumo) {
        reset({
          fecha: consumo.fecha ? consumo.fecha.split("T")[0] : "",
          tipoAceite: consumo.tipoAceite || "",
          litros: consumo.litros || "",
          maquina: consumo.maquina || "",
          observaciones: consumo.observaciones || ""
        });
      } else {
        const today = new Date();
        const hoy = today.getFullYear() + '-' + String(today.getMonth() + 1).padStart(2, '0') + '-' + String(today.getDate()).padStart(2, '0');
        reset({
          fecha: hoy,
          tipoAceite: "",
          litros: "",
          maquina: "",
          observaciones: ""
        });
      }
    }
  }, [show]);

  // Al editar, el tipo y la máquina actuales van siempre como opción: el form se
  // completa antes de que lleguen las listas y, sin la opción, el select queda vacío.
  const tipoActual = editando ? consumo?.tipoAceite : "";
  const maquinaActual = editando && consumo?.maquina !== "Ajuste" ? consumo?.maquina : "";
  const patenteActual = maquinas.find((m) => m.maquina === maquinaActual)?.patente;

  const tiposUnicos = [...new Set([tipoActual, ...aceites.map((a) => a.tipo)].filter(Boolean))];

  const esAjuste = watch("maquina") === "Ajuste";

  const sinScroll = (e) => e.target.blur();

  return (
    <Modal show={show} onHide={onHide} centered size="lg">
      <Modal.Header closeButton>
        <Modal.Title className="w-100 text-center fw-normal">{editando ? "Editar Consumo" : "Consumo de Aceite"}</Modal.Title>
      </Modal.Header>

      <Form onSubmit={handleSubmit(onSubmit)}>
        <Modal.Body>
          <Row>
            <Col md={6}>
              <Form.Group className="mb-2">
                <Form.Label>Fecha *</Form.Label>
                <Form.Control
                  type="date"
                  max={hoyLocal()}
                  {...register("fecha", {
                    required: "La fecha es obligatoria",
                    validate: (v) => v <= hoyLocal() || "La fecha no puede ser futura",
                  })}
                />
                <Form.Text className="text-danger">{errors.fecha?.message}</Form.Text>
              </Form.Group>
            </Col>
            <Col md={6}>
              <Form.Group className="mb-2">
                <Form.Label>Tipo de Aceite *</Form.Label>
                <Form.Select {...register("tipoAceite", { required: "Seleccione el tipo" })}>
                  <option value="">-- Seleccionar --</option>
                  {tiposUnicos.map((tipo) => (
                    <option key={tipo} value={tipo}>{tipo}</option>
                  ))}
                </Form.Select>
                <Form.Text className="text-danger">{errors.tipoAceite?.message}</Form.Text>
              </Form.Group>
            </Col>
          </Row>
          <Row>
            <Col md={6}>
              <Form.Group className="mb-2">
                <Form.Label>Litros *</Form.Label>
                <InputGroup>
                  <Form.Control
                    type="number"
                    step="0.1"
                    placeholder="Ej: 10"
                    onWheel={sinScroll}
                    {...register("litros", {
                      required: "Ingrese los litros",
                      // Solo un ajuste puede ser negativo (devuelve litros al stock)
                      validate: (v, datos) =>
                        datos.maquina === "Ajuste"
                          ? Number(v) !== 0 || "El ajuste no puede ser 0"
                          : Number(v) >= 0.1 || "Mínimo 0.1",
                    })}
                  />
                  <InputGroup.Text>Lts</InputGroup.Text>
                </InputGroup>
                {esAjuste && (
                  <Form.Text className="text-muted d-block">Positivo resta del stock, negativo suma al stock</Form.Text>
                )}
                <Form.Text className="text-danger">{errors.litros?.message}</Form.Text>
              </Form.Group>
            </Col>
            <Col md={6}>
              <Form.Group className="mb-2">
                <Form.Label>Máquina *</Form.Label>
                <Form.Select {...register("maquina", { required: "Seleccione una máquina", deps: ["observaciones", "litros"] })}>
                  <option value="">-- Seleccionar --</option>
                  {maquinaActual && (
                    <option value={maquinaActual}>
                      {maquinaActual} {patenteActual ? `(${patenteActual})` : ""}
                    </option>
                  )}
                  {maquinas
                    .filter((m) => {
                      if (m.maquina === maquinaActual) return false;
                      const nombre = m.maquina.toLowerCase().trim();
                      return !["batea 1", "batea 2", "carreton grande", "carretón grande", "carreton chico", "carretón chico"].includes(nombre);
                    })
                    .map((m) => (
                      <option key={m._id} value={m.maquina}>
                        {m.maquina} {m.patente ? `(${m.patente})` : ""}
                      </option>
                    ))}
                  <option value="Ajuste">Ajuste</option>
                </Form.Select>
                <Form.Text className="text-danger">{errors.maquina?.message}</Form.Text>
              </Form.Group>
            </Col>
          </Row>
          <Row>
            <Col md={6}>
              <Form.Group className="mb-2">
                <Form.Label>Observaciones{esAjuste ? " *" : ""}</Form.Label>
                <Form.Control
                  as="textarea"
                  rows={2}
                  placeholder="Notas adicionales..."
                  {...register("observaciones", {
                    validate: (v, datos) =>
                      datos.maquina !== "Ajuste" || !!v?.trim() || "En un ajuste las observaciones son obligatorias",
                  })}
                />
                <Form.Text className="text-danger">{errors.observaciones?.message}</Form.Text>
              </Form.Group>
            </Col>
          </Row>
        </Modal.Body>

        <Modal.Footer>
          <Button variant="outline-secondary" onClick={onHide}>Cancelar</Button>
          <AsyncButton variant="outline-success" type="submit" loading={isSubmitting}>{editando ? "Guardar Cambios" : "Registrar Consumo"}</AsyncButton>
        </Modal.Footer>
      </Form>
    </Modal>
  );
};

export default AceiteConsumoModal;
