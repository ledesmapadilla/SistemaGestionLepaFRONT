import { useEffect, useState } from "react";
import { Table, Spinner, Button, Modal } from "react-bootstrap";
import { useLocation, useNavigate } from "react-router-dom";
import { listarRemitosSinFacturar } from "../../../../../helpers/queriesRemitos";
import { obtenerObra } from "../../../../../helpers/queriesObras";
import { mismoTexto } from "../../../../../helpers/normTexto.js";

const fechaLocal = (f) => (f ? new Date(f).toLocaleDateString("es-AR", { timeZone: "UTC" }) : "-");

const RemitosXClientesObras = () => {
  const [datosAgrupados, setDatosAgrupados] = useState([]);
  const [loading, setLoading] = useState(true);
  // Modal con los datos de la obra al tocar su nombre
  const [obraModal, setObraModal] = useState(null); // { nombre, data, cargando }

  const verObra = async (item) => {
    const id = item.obraData?._id;
    setObraModal({ nombre: item.nombreObra, data: null, cargando: !!id });
    if (!id) return;
    const data = await obtenerObra(id);
    setObraModal((prev) => (prev && prev.nombre === item.nombreObra ? { ...prev, data, cargando: false } : prev));
  };

  const navigate = useNavigate();
  const location = useLocation();

  const { razonSocial } = location.state || {};

  const cargarDatos = async () => {
    if (!razonSocial) return;

    try {
      const remitos = await listarRemitosSinFacturar();

      const agrupado = remitos.reduce((acc, remito) => {
        // 1. Verificamos coincidencia de cliente
        if (mismoTexto(remito.obra?.razonsocial, razonSocial)) {
          
          // 2. NORMALIZACIÓN DEL ESTADO
          const estado = remito.estado
            ? remito.estado.toString().toLowerCase().trim()
            : "";

          // 3. COMPARAMOS
          if (estado === "sin facturar") {
            const totalRemito =
              remito.items?.reduce((sum, item) => {
                const cant = Number(item.cantidad) || 0;
                const precio = Number(item.precioUnitario) || 0;
                return sum + cant * precio;
              }, 0) || 0;

            const saldoRemito = totalRemito - (remito.montoFacturado || 0);

            // Remito automático de precio cerrado/global sin precio definido
            // (total 0): se muestra igual hasta que se facture.
            const esGlobalSinPrecio =
              totalRemito < 1 &&
              (remito.montoFacturado || 0) < 1 &&
              (remito.items || []).some((i) => i.servicio === "Precio de la obra");

            if (saldoRemito < 1 && !esGlobalSinPrecio) return acc;

            const nombreObra = remito.obra?.nombreobra || "Obra sin nombre";

            if (!acc[nombreObra]) {
              acc[nombreObra] = {
                nombreObra,
                monto: 0,
                cantidadRemitos: 0,
                obraData: remito.obra,
                ultimaFecha: "",
              };
            }

            acc[nombreObra].monto += saldoRemito;
            acc[nombreObra].cantidadRemitos += 1;
            // Guardamos la fecha de remito más reciente de la obra.
            // La fecha real vive en los items (remito.fecha es opcional).
            const fechaRemito = (remito.items || [])
              .map((i) => (i.fecha || "").toString().slice(0, 10))
              .filter(Boolean)
              .sort()
              .at(-1) || (remito.fecha || "").toString().slice(0, 10);
            if (fechaRemito > acc[nombreObra].ultimaFecha) {
              acc[nombreObra].ultimaFecha = fechaRemito;
            }
          }
        }
        return acc;
      }, {});

      // Ordenadas por fecha de remito más reciente, del más nuevo al más antiguo
      const resultado = Object.values(agrupado)
        .sort((a, b) => (b.ultimaFecha || "").localeCompare(a.ultimaFecha || ""));
      setDatosAgrupados(resultado);
    } catch (error) {
      console.error("Error al agrupar por obras:", error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    cargarDatos();
  }, [razonSocial]);

  const formatoMiles = (n) => new Intl.NumberFormat("es-AR").format(n);

  if (!razonSocial)
    return <div className="mt-5">No se seleccionó un cliente.</div>;
  if (loading)
    return <Spinner animation="border" className="d-block mx-auto my-5" />;

  return (
    <div className="w-75 mx-auto my-2">
      <h6 className="text-center mb-1">Obras con remitos sin facturar <small className="text-muted">(sin iva)</small></h6>
      <h6 className="text-center mb-1">Razón social: <span className="titulosLetras">{razonSocial}</span></h6>
      <div className="d-flex justify-content-end mb-3">
        <Button size="sm" variant="outline-success" onClick={() => navigate(-1)}>Volver</Button>
      </div>

      <div className="table-responsive shadow-sm">
        <Table striped bordered hover className="text-center align-middle">
          <thead className="table-dark">
            <tr>
              <th>Nombre de la Obra</th>
              <th>Monto No facturado</th>
              <th>Cant. remitos</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {datosAgrupados.length > 0 ? (
              datosAgrupados.map((item, index) => (
                <tr key={index}>
                  <td
                    className="text-start ps-4"
                    style={{ cursor: "pointer" }}
                    title="Ver datos de la obra"
                    onClick={() => verObra(item)}
                  >
                    <span style={{ color: "#ffffff" }}>{item.nombreObra}</span>
                    {item.obraData?.descripcion?.trim() && (
                      <span className="ms-2" style={{ fontSize: "0.8em", color: "#adb5bd" }}>{item.obraData.descripcion}</span>
                    )}
                  </td>
                  <td className="">${formatoMiles(item.monto)}</td>
                  <td>{item.cantidadRemitos}</td>
                  <td>
                    <Button
                      variant="outline-primary"
                      size="sm"
                      onClick={() =>
                        navigate("/remito-cliente-final", {
                          state: {
                            obraId: item.obraData._id,
                            obraNombre: item.nombreObra,
                            razonsocial: razonSocial,
                          },
                        })
                      }
                    >
                      Ver Detalle
                    </Button>
                  </td>
                </tr>
              ))
            ) : (
              <tr>
                <td colSpan="4" className="py-4 text-muted">
                  No se encontraron obras con deuda para este cliente.
                </td>
              </tr>
            )}
          </tbody>
        </Table>
      </div>

      <Modal show={!!obraModal} onHide={() => setObraModal(null)} centered>
        <Modal.Header closeButton>
          <Modal.Title className="fs-5">{obraModal?.nombre}</Modal.Title>
        </Modal.Header>
        <Modal.Body>
          {obraModal?.cargando ? (
            <Spinner animation="border" className="d-block mx-auto my-3" />
          ) : !obraModal?.data ? (
            <p className="text-muted mb-0">No se pudieron cargar los datos de la obra.</p>
          ) : (
            <>
              <Table bordered size="sm" className="align-middle mb-3">
                <tbody>
                  <tr><td className="text-muted">Cliente</td><td>{obraModal.data.razonsocial || "-"}</td></tr>
                  <tr><td className="text-muted">Contacto</td><td>{obraModal.data.contacto || "-"}</td></tr>
                  <tr><td className="text-muted">Teléfono</td><td>{obraModal.data.telefono || "-"}</td></tr>
                  <tr><td className="text-muted">Estado</td><td>{obraModal.data.estado || "-"}</td></tr>
                  <tr><td className="text-muted">Modalidad</td><td>{obraModal.data.modalidad || "-"}</td></tr>
                  <tr><td className="text-muted">Fecha de inicio</td><td>{fechaLocal(obraModal.data.fecha)}</td></tr>
                </tbody>
              </Table>
              <div className="text-muted small mb-1">Descripción</div>
              <div className="p-2 rounded bg-body-tertiary" style={{ whiteSpace: "pre-wrap" }}>
                {obraModal.data.descripcion || "Sin descripción"}
              </div>
            </>
          )}
        </Modal.Body>
        <Modal.Footer>
          <Button size="sm" variant="secondary" onClick={() => setObraModal(null)}>Cerrar</Button>
        </Modal.Footer>
      </Modal>
    </div>
  );
};

export default RemitosXClientesObras;