import React, { useState, useEffect } from "react";
import { Table, Button, Form, Spinner } from "react-bootstrap";
import { useNavigate, useSearchParams } from "react-router-dom";
import Swal from "sweetalert2";
import { listarAceites, editarCompraAPI, borrarCompraAPI } from "../../../../../helpers/queriesAceites";
import AceiteCompraModal from "./AceiteCompraModal";

const AceiteTablaCompra = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [aceites, setAceites] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busqueda, setBusqueda] = useState(searchParams.get("tipo") || "");

  const [showEditModal, setShowEditModal] = useState(false);
  const [compraAEditar, setCompraAEditar] = useState(null);

  useEffect(() => {
    cargarDatos();
  }, []);

  const cargarDatos = async () => {
    try {
      setLoading(true);
      const resp = await listarAceites();
      if (resp?.ok) setAceites(await resp.json());
    } catch (error) {
      console.error("Error cargando datos:", error);
    } finally {
      setLoading(false);
    }
  };

  // Aplanar solo los movimientos de INGRESO (compras)
  const compras = [];
  aceites.forEach((aceite) => {
    (aceite.movimientos || []).forEach((mov) => {
      if (mov.tipoMov === "INGRESO") {
        compras.push({ ...mov, tipoAceite: aceite.tipo, aceiteId: aceite._id });
      }
    });
  });

  // Ordenar por fecha más reciente primero
  compras.sort((a, b) => new Date(b.fecha) - new Date(a.fecha));

  // Filtro de búsqueda
  const busq = busqueda.toLowerCase().trim();
  const filtradas = compras.filter((c) =>
    (c.tipoAceite || "").toLowerCase().includes(busq) ||
    (c.proveedor || "").toLowerCase().includes(busq)
  );

  const mostrarFechaDMY = (fecha) => {
    if (!fecha) return "-";
    const cleanFecha = fecha.includes("T") ? fecha.split("T")[0] : fecha;
    const parts = cleanFecha.split("-");
    if (parts.length !== 3) return "-";
    const [y, m, d] = parts;
    return `${d}-${m}-${y}`;
  };

  const formatoMiles = (valor) => {
    if (valor === undefined || valor === null) return "-";
    return new Intl.NumberFormat("es-AR").format(valor);
  };

  // --- EDITAR ---
  const abrirEditar = (compra) => {
    setCompraAEditar(compra);
    setShowEditModal(true);
  };

  const handleEditar = async (datos) => {
    try {
      const resp = await editarCompraAPI(compraAEditar.aceiteId, compraAEditar._id, datos);
      if (resp?.ok) {
        Swal.fire({ icon: "success", title: "Compra actualizada", timer: 2000, showConfirmButton: false });
        setShowEditModal(false);
        setCompraAEditar(null);
        cargarDatos();
      } else {
        const err = await resp?.json().catch(() => null);
        Swal.fire("Error", err?.msg || "No se pudo actualizar", "error");
      }
    } catch (error) {
      Swal.fire("Error", "Error de conexión", "error");
    }
  };

  // --- BORRAR ---
  const handleBorrar = async (compra) => {
    const result = await Swal.fire({
      title: "¿Borrar esta compra?",
      icon: "warning",
      showCancelButton: true,
      customClass: { confirmButton: 'swal-btn-danger' },
      confirmButtonText: "Sí, borrar",
      cancelButtonText: "Cancelar",
    });
    if (result.isConfirmed) {
      const resp = await borrarCompraAPI(compra.aceiteId, compra._id);
      if (resp?.ok) {
        Swal.fire({ icon: "success", title: "Compra eliminada", timer: 2000, showConfirmButton: false });
        cargarDatos();
      } else {
        Swal.fire("Error", "No se pudo eliminar", "error");
      }
    }
  };

  if (loading) return <Spinner animation="border" className="d-block mx-auto my-5" />;

  return (
    <>
    <div className="w-50 mx-auto my-2">
      <h6 className="text-center mb-3">Compras de Aceite</h6>
      <div className="d-flex justify-content-between align-items-center mb-3">
        <Form.Control
          size="sm"
          type="search"
          placeholder="Buscar por tipo de aceite o proveedor..."
          value={busqueda}
          onChange={(e) => setBusqueda(e.target.value)}
          style={{ width: "280px" }}
        />
        <div className="d-flex gap-2">
          {busqueda && <Button size="sm" variant="outline-warning" onClick={() => setBusqueda("")}>Ver todos</Button>}
          <Button size="sm" variant="outline-success" onClick={() => navigate(-1)}>Volver</Button>
        </div>
      </div>

      <div>
            <Table striped bordered hover className="text-center align-middle mb-0" size="sm">
              <thead className="table-dark">
                <tr>
                  <th>Fecha</th>
                  <th>Proveedor</th>
                  <th>Tipo de Aceite</th>
                  <th>Marca</th>
                  <th>Cantidad (Lts)</th>
                  <th>Precio ($)</th>
                  <th>$/Lts</th>
                  <th>Observaciones</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {filtradas.length === 0 ? (
                  <tr><td colSpan="9" className="py-3">No hay compras registradas</td></tr>
                ) : (
                  filtradas.map((c, i) => (
                    <tr key={c._id || i}>
                      <td>{mostrarFechaDMY(c.fecha)}</td>
                      <td>{c.proveedor || "-"}</td>
                      <td>{c.tipoAceite}</td>
                      <td>{c.marca || "-"}</td>
                      <td>{c.litros}</td>
                      <td>${formatoMiles(c.precio)}</td>
                      <td>{c.precio && c.litros ? `$${formatoMiles(Math.round(c.precio / c.litros))}` : "-"}</td>
                      <td>{c.observaciones || "-"}</td>
                      <td>
                        <div className="d-flex gap-1 justify-content-center">
                          <Button size="sm" variant="outline-warning" onClick={() => abrirEditar(c)}>Editar</Button>
                          <Button size="sm" variant="outline-danger" onClick={() => handleBorrar(c)}>Borrar</Button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </Table>
      </div>
    </div>

      <AceiteCompraModal
        show={showEditModal}
        onHide={() => { setShowEditModal(false); setCompraAEditar(null); }}
        onSubmit={handleEditar}
        editando={true}
        compra={compraAEditar}
      />
    </>
  );
};

export default AceiteTablaCompra;
