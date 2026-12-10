import { useEffect } from "react";
import { Modal, Button, Form, Row, Col } from "react-bootstrap";
import { useForm } from "react-hook-form";
import AsyncButton from "../../../../shared/AsyncButton";
import { PARTES, ESTADOS, RESPONSABLES } from "../../PENDIENTES/pendientesUtils";

const valoresIniciales = () => ({
  fecha: new Date().toLocaleDateString("en-CA"),
  problema: "",
  trabajoARealizar: "",
  trabajoRealizado: "",
  parte: "",
  responsable: "Zamorano",
  estado: "Pendiente",
});

// Alta de una reparación de la máquina. `onGuardar(datos)` persiste y devuelve
// la respuesta del fetch; si sale bien, el modal se cierra.
function NuevaReparacionModal({ show, onHide, onGuardar, maquina }) {
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm({ defaultValues: valoresIniciales() });

  // Cada vez que se abre, arranca limpio y con la fecha de hoy.
  useEffect(() => {
    if (show) reset(valoresIniciales());
  }, [show, reset]);

  const onSubmit = async (datos) => {
    const res = await onGuardar({
      ...datos,
      problema: datos.problema.trim(),
      trabajoARealizar: datos.trabajoARealizar.trim(),
      trabajoRealizado: datos.trabajoRealizado.trim(),
    });
    if (res?.ok) onHide();
  };

  return (
    <Modal show={show} onHide={onHide} centered size="lg">
      <Modal.Header closeButton>
        <Modal.Title>Nueva reparación{maquina ? ` - ${maquina}` : ""}</Modal.Title>
      </Modal.Header>
      <Form onSubmit={handleSubmit(onSubmit)}>
        <Modal.Body>
          <Row>
            <Col md={3}>
              <Form.Group className="mb-3">
                <Form.Label className="d-block text-center">Fecha*</Form.Label>
                <Form.Control
                  type="date"
                  className="text-center"
                  {...register("fecha", { required: "La fecha es obligatoria" })}
                />
                <Form.Text className="text-danger d-block text-center">{errors.fecha?.message}</Form.Text>
              </Form.Group>
            </Col>
            <Col md={3}>
              <Form.Group className="mb-3">
                <Form.Label className="d-block text-center">Parte*</Form.Label>
                <Form.Select
                  className="text-center"
                  {...register("parte", { required: "La parte es obligatoria" })}
                >
                  <option value="">Seleccionar...</option>
                  {PARTES.map((p) => (
                    <option key={p} value={p}>{p}</option>
                  ))}
                </Form.Select>
                <Form.Text className="text-danger d-block text-center">{errors.parte?.message}</Form.Text>
              </Form.Group>
            </Col>
            <Col md={3}>
              <Form.Group className="mb-3">
                <Form.Label className="d-block text-center">Responsable</Form.Label>
                <Form.Select className="text-center" {...register("responsable")}>
                  {RESPONSABLES.map((r) => (
                    <option key={r.nombre} value={r.nombre}>{r.nombre}</option>
                  ))}
                </Form.Select>
              </Form.Group>
            </Col>
            <Col md={3}>
              <Form.Group className="mb-3">
                <Form.Label className="d-block text-center">Estado</Form.Label>
                <Form.Select className="text-center" {...register("estado")}>
                  {ESTADOS.map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </Form.Select>
              </Form.Group>
            </Col>

            <Col md={12}>
              <Form.Group className="mb-3">
                <Form.Label className="d-block text-center">Problema*</Form.Label>
                <Form.Control
                  as="textarea"
                  rows={2}
                  autoFocus
                  {...register("problema", {
                    validate: (v) => !!v.trim() || "El problema es obligatorio",
                  })}
                />
                <Form.Text className="text-danger d-block text-center">{errors.problema?.message}</Form.Text>
              </Form.Group>
            </Col>
            <Col md={12}>
              <Form.Group className="mb-3">
                <Form.Label className="d-block text-center">Trabajo a realizar</Form.Label>
                <Form.Control as="textarea" rows={2} {...register("trabajoARealizar")} />
              </Form.Group>
            </Col>
            <Col md={12}>
              <Form.Group className="mb-1">
                <Form.Label className="d-block text-center">Trabajo realizado</Form.Label>
                <Form.Control as="textarea" rows={2} {...register("trabajoRealizado")} />
              </Form.Group>
            </Col>
          </Row>
        </Modal.Body>
        <Modal.Footer className="justify-content-center">
          <Button variant="outline-secondary" onClick={onHide}>
            Cancelar
          </Button>
          <AsyncButton variant="outline-success" type="submit" loading={isSubmitting}>
            Guardar
          </AsyncButton>
        </Modal.Footer>
      </Form>
    </Modal>
  );
}

export default NuevaReparacionModal;
