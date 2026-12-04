import { useState, useEffect, useRef } from "react";
import { Modal, Button, Form } from "react-bootstrap";
import AsyncButton from "../../../../shared/AsyncButton";
import {
  crearGastoAPI,
  editarGastoAPI,
} from "../../../../../helpers/queriesGastos";
import Swal from "sweetalert2";
import { precioGasoilVigente } from "../../../../../helpers/precioGasoil.js";

const hoy = () => new Date().toLocaleDateString("en-CA");

// El monto se muestra siempre con formato de moneda, también mientras se
// escribe. En el estado se guarda el número pelado ("1500.5") y acá se arma el
// texto que se ve ("$ 1.500,5").
const formatoMonedaInput = (valor) => {
  if (valor === undefined || valor === null || valor === "") return "";
  const [entera, decimal] = String(valor).split(".");
  const digitos = entera.replace(/\D/g, "");
  const enteraFmt = digitos
    ? new Intl.NumberFormat("es-AR").format(Number(digitos))
    : "";
  return `$ ${enteraFmt}${decimal !== undefined ? `,${decimal}` : ""}`;
};

// Vuelve del texto que se ve al número pelado. El punto es el separador de miles
// que agrega el propio formato, así que se descarta; los centavos se escriben
// con coma, como en es-AR.
const limpiarMonto = (texto) => {
  const crudo = String(texto).replace(/[^\d,]/g, "");
  const [entera, ...resto] = crudo.split(",");
  return resto.length ? `${entera}.${resto.join("").slice(0, 2)}` : entera;
};

const GastoModal = ({
  show,
  handleClose,
  obra,
  actualizarTabla,
  gastoEditar,
  preciosObra,
  historialGasoil = [],
}) => {
  const initialState = {
    fecha: hoy(),
    item: "",
    cantidad: "",
    unidad: "",
    costoUnitario: "",
    observaciones: "",
  };

  const [formData, setFormData] = useState(initialState);
  const [errors, setErrors] = useState({});

  // Las obras viejas pueden tener una fila "Gasoil" en su lista de precios: se
  // ignora, el precio del gasoil sale siempre de la página Gasoil.
  const listaPreciosObra = (preciosObra || []).filter((p) => p.clasificacion !== "Gasoil");


  useEffect(() => {
    if (show) {
      if (gastoEditar) {
        setFormData({
          // Gastos viejos sin fecha propia: se toma la de carga.
          fecha:
            gastoEditar.fecha ||
            (gastoEditar.createdAt
              ? gastoEditar.createdAt.toString().slice(0, 10)
              : hoy()),
          item: gastoEditar.item || "",
          cantidad: gastoEditar.cantidad || "",
          unidad: gastoEditar.unidad || "",
          costoUnitario: gastoEditar.costoUnitario || "",
          observaciones: gastoEditar.observaciones || "",
        });
      } else {
        setFormData(initialState);
      }
      setErrors({});
    }
  }, [show, gastoEditar]);

  // --- LÓGICA MODIFICADA PARA INPUT LIBRE + AUTOCOMPLETADO ---
  const handleChange = (e) => {
    const { name, value } = e.target;

    setFormData((prev) => {
      let nuevosDatos = { ...prev, [name]: value };

      // Gasoil: precio de la página Gasoil vigente a la fecha del gasto. Se
      // recalcula también si cambia la fecha con el ítem ya elegido.
      const esGasoil = (name === "item" ? value : prev.item).trim().toLowerCase() === "gasoil";
      if (esGasoil && (name === "item" || name === "fecha")) {
        const precio = precioGasoilVigente(historialGasoil, nuevosDatos.fecha);
        if (precio > 0) nuevosDatos.costoUnitario = String(precio);
        nuevosDatos.unidad = "lts";
        return nuevosDatos;
      }

      // Si el usuario está escribiendo en el campo "item"
      if (name === "item") {
        // Buscamos si lo que escribió coincide EXACTAMENTE con algo de la lista
        const precioEncontrado = listaPreciosObra.find(
          (p) => p.clasificacion === value || p.trabajo === value
        );

        if (precioEncontrado) {
          nuevosDatos.costoUnitario = precioEncontrado.precio;
          nuevosDatos.unidad = precioEncontrado.unidad;
        }
      }

      return nuevosDatos;
    });
  };

  const validarFormulario = () => {
    const nuevosErrores = {};
    if (!formData.fecha) nuevosErrores.fecha = "Requerido";
    if (!formData.item.trim()) nuevosErrores.item = "Requerido";
    if (!formData.cantidad || Number(formData.cantidad) <= 0)
      nuevosErrores.cantidad = "> 0";
    if (!formData.unidad.trim()) nuevosErrores.unidad = "Requerido";
    if (!formData.costoUnitario || Number(formData.costoUnitario) <= 0)
      nuevosErrores.costoUnitario = "> 0";

    setErrors(nuevosErrores);
    return Object.keys(nuevosErrores).length === 0;
  };

  const [submitting, setSubmitting] = useState(false);
  const enviandoRef = useRef(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!validarFormulario()) return;
    if (enviandoRef.current) return;
    enviandoRef.current = true;
    setSubmitting(true);

    const datosGasto = {
      fecha: formData.fecha,
      item: formData.item,
      cantidad: Number(formData.cantidad),
      unidad: formData.unidad,
      costoUnitario: Number(formData.costoUnitario),
      observaciones: formData.observaciones || "-",
      obra: obra._id || obra,
    };

    try {
      let respuesta;
      if (gastoEditar) {
        respuesta = await editarGastoAPI(gastoEditar._id, datosGasto);
      } else {
        respuesta = await crearGastoAPI(datosGasto);
      }

      if (respuesta.status === 201 || respuesta.status === 200) {
        Swal.fire({
          icon: "success",
          title: gastoEditar ? "Editado" : "Guardado",
          showConfirmButton: false,
          timer: 1500,
        });
        actualizarTabla();
        handleClose();
      } else {
        Swal.fire("Error", "No se pudo procesar la solicitud", "error");
      }
    } catch (error) {
      console.error(error);
      Swal.fire("Error", "Ocurrió un error en el servidor", "error");
    } finally {
      enviandoRef.current = false;
      setSubmitting(false);
    }
  };

  return (
    <Modal show={show} onHide={handleClose} centered>
      <Modal.Header closeButton>
        <Modal.Title>
          {gastoEditar ? "Editar Gasto" : "Nuevo Gasto"}
        </Modal.Title>
      </Modal.Header>
      <Form onSubmit={handleSubmit}>
        <Modal.Body>
          <Form.Group className="mb-3">
            <Form.Label>Fecha *</Form.Label>
            <Form.Control
              type="date"
              name="fecha"
              value={formData.fecha}
              onChange={handleChange}
              isInvalid={!!errors.fecha}
            />
            <Form.Control.Feedback type="invalid">
              {errors.fecha}
            </Form.Control.Feedback>
          </Form.Group>

          <Form.Group className="mb-3">
            <Form.Label>Item *</Form.Label>

            {/*  INPUT DE TEXTO NORMAL CON EL ATRIBUTO LIST */}
            <Form.Control
              type="text"
              name="item"
              value={formData.item}
              onChange={handleChange}
              list="opciones-precios" // ESTO LO VINCULA CON EL DATALIST DE ABAJO
              placeholder="Escriba o seleccione..."
              autoComplete="off" // Recomendado para que no se mezcle con el historial del navegador
              isInvalid={!!errors.item}
            />

            {/*  LISTA INVISIBLE DE SUGERENCIAS */}
            <datalist id="opciones-precios">
              {/* Gasoil siempre: el precio sale de la página Gasoil */}
              <option value="Gasoil" />

              {/* El resto de opciones */}
              {listaPreciosObra
                .map((p, index) => (
                  <option
                    key={index}
                    value={
                      p.clasificacion === "Alquiler"
                        ? p.trabajo
                        : p.clasificacion
                    }
                  />
                ))}
            </datalist>

            <Form.Control.Feedback type="invalid">
              {errors.item}
            </Form.Control.Feedback>
          </Form.Group>

          <div className="row">
            <div className="col-6">
              <Form.Group className="mb-3">
                <Form.Label>Cantidad *</Form.Label>
                <Form.Control
                  type="number"
                  name="cantidad"
                  value={formData.cantidad}
                  onChange={handleChange}
                  isInvalid={!!errors.cantidad}
                />
              </Form.Group>
            </div>
            <div className="col-6">
              <Form.Group className="mb-3">
                <Form.Label>Unidad *</Form.Label>
                <Form.Control
                  name="unidad"
                  value={formData.unidad}
                  onChange={handleChange}
                  isInvalid={!!errors.unidad}
                />
              </Form.Group>
            </div>
          </div>

          <Form.Group className="mb-3">
            <Form.Label>Costo Unitario *</Form.Label>
            <Form.Control
              type="text"
              inputMode="decimal"
              name="costoUnitario"
              placeholder="$ 0"
              value={formatoMonedaInput(formData.costoUnitario)}
              onFocus={(e) => {
                const el = e.target;
                setTimeout(() => el.select(), 0);
              }}
              onChange={(e) =>
                setFormData((prev) => ({
                  ...prev,
                  costoUnitario: limpiarMonto(e.target.value),
                }))
              }
              isInvalid={!!errors.costoUnitario}
            />
          </Form.Group>

          <Form.Group className="mb-3">
            <Form.Label>Observaciones</Form.Label>
            <Form.Control
              as="textarea"
              name="observaciones"
              value={formData.observaciones}
              onChange={handleChange}
            />
          </Form.Group>
        </Modal.Body>
        <Modal.Footer>
          <Button variant="outline-secondary" onClick={handleClose}>
            Cancelar
          </Button>
          <AsyncButton variant="outline-success" type="submit" loading={submitting}>
            {gastoEditar ? "Editar" : "Guardar"}
          </AsyncButton>
        </Modal.Footer>
      </Form>
    </Modal>
  );
};

export default GastoModal;
