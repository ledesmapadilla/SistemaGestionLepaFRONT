import { lazy, Suspense, Component } from "react";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import { Spinner } from "react-bootstrap";

class ChunkErrorBoundary extends Component {
  componentDidCatch(error) {
    if (
      error?.message?.includes("Failed to fetch dynamically imported module") ||
      error?.message?.includes("Importing a module script failed") ||
      error?.name === "ChunkLoadError"
    ) {
      window.location.reload();
    }
  }
  render() { return this.props.children; }
}

import { AuthProvider } from "./context/AuthContext";
import RutaProtegida from "./components/shared/RutaProtegida";
import Login from "./components/pages/Login";
import Footer from "./components/shared/Footer";
import Menu from "./components/shared/Menu";
import BotonFoco from "./components/shared/BotonFoco";
import BotonReunion from "./components/shared/BotonReunion";
import AvisoAceite from "./components/shared/AvisoAceite";
import PendientesModalHost from "./components/shared/PendientesModalHost";
import ResumenModal from "./components/shared/ResumenModal";
import { PendientesModalProvider } from "./context/PendientesModalContext";

const Inicio = lazy(() => import("./components/pages/Inicio"));
const Pendientes = lazy(() => import("./components/pages/secciones/PENDIENTES/Pendientes.jsx"));
const TareasSemana = lazy(() => import("./components/pages/secciones/PENDIENTES/TareasSemana.jsx"));
const PendientesReunion = lazy(() => import("./components/pages/secciones/REUNION/PendientesReunion.jsx"));
const Error404 = lazy(() => import("./components/pages/Error404"));
const Clientes = lazy(() => import("./components/pages/secciones/ALTAS/Clientes/Clientes.jsx"));
const Proveedores = lazy(() => import("./components/pages/secciones/ALTAS/Proveedores/Proveedores.jsx"));
const Obras = lazy(() => import("./components/pages/secciones/OPERACIONES/Obras/Obras.jsx"));
const VerRemitos = lazy(() => import("./components/pages/secciones/OPERACIONES/Remitos/VerRemitos.jsx"));
const PersonalCrud = lazy(() => import("./components/pages/secciones/ALTAS/Personal/PersonalCrud.jsx"));
const RemitosXClientes = lazy(() => import("./components/pages/secciones/OPERACIONES/Remitos/RemitosXClientes.jsx"));
const RemitosSinFacturarInforme = lazy(() => import("./components/pages/secciones/OPERACIONES/Remitos/RemitosSinFacturarInforme.jsx"));
const RemitosXClientesObras = lazy(() => import("./components/pages/secciones/OPERACIONES/Remitos/RemitoXClientesObras.jsx"));
const RemitosXClientesFinal = lazy(() => import("./components/pages/secciones/OPERACIONES/Remitos/RemitosXClientesFinal"));
const MaquinaTabla = lazy(() => import("./components/pages/secciones/ALTAS/Maquinas/MaquinaTabla.jsx"));
const GastoTabla = lazy(() => import("./components/pages/secciones/OPERACIONES/Gastos/GastoTabla.jsx"));
const TodosLosRemitos = lazy(() => import("./components/pages/secciones/OPERACIONES/Remitos/TodosLosRemitos.jsx"));
const RemitosFacturados = lazy(() => import("./components/pages/secciones/OPERACIONES/Remitos/RemitosFacturados.jsx"));
const CostosObra = lazy(() => import("./components/pages/secciones/OPERACIONES/Informes/CostosObra.jsx"));
const Gasoil = lazy(() => import("./components/pages/secciones/OPERACIONES/Gasoil/Gasoil.jsx"));
const CargaGasoil = lazy(() => import("./components/pages/secciones/OPERACIONES/Gasoil/CargaGasoil.jsx"));
const NuevaCargaGasoil = lazy(() => import("./components/pages/secciones/OPERACIONES/Gasoil/NuevaCargaGasoil.jsx"));
const CargasDelMes = lazy(() => import("./components/pages/secciones/OPERACIONES/Gasoil/CargasDelMes.jsx"));
const AceiteTabla = lazy(() => import("./components/pages/secciones/MANTENIMIENTO/aceites/AceiteTabla.jsx"));
const AceiteTablaCompra = lazy(() => import("./components/pages/secciones/MANTENIMIENTO/aceites/AceiteTablaCompra.jsx"));
const AceiteCrud = lazy(() => import("./components/pages/secciones/ALTAS/Aceites/AceiteCrud.jsx"));
const UsuariosCrud = lazy(() => import("./components/pages/secciones/ALTAS/Usuarios/UsuariosCrud.jsx"));
const Variables = lazy(() => import("./components/pages/secciones/OPERACIONES/Variables/Variables.jsx"));
const Precios = lazy(() => import("./components/pages/secciones/OPERACIONES/PreciosMaquinas/Precios.jsx"));
const FacturacionCliente = lazy(() => import("./components/pages/secciones/CLIENTES/Facturacion/FacturacionCliente.jsx"));
const NuevaFactura = lazy(() => import("./components/pages/secciones/CLIENTES/Facturacion/NuevaFactura.jsx"));
const CobrosTabla = lazy(() => import("./components/pages/secciones/CLIENTES/Cobros/CobrosTabla.jsx"));
const NuevoCobro = lazy(() => import("./components/pages/secciones/CLIENTES/Cobros/NuevoCobro.jsx"));
const EditarCobro = lazy(() => import("./components/pages/secciones/CLIENTES/Cobros/EditarCobro.jsx"));
const CuentaCorriente = lazy(() => import("./components/pages/secciones/CLIENTES/CuentaCorriente/CuentaCorriente.jsx"));
const Cheques = lazy(() => import("./components/pages/secciones/CONTABLE/Cheques/Cheques.jsx"));
const ChequesPropio = lazy(() => import("./components/pages/secciones/CONTABLE/ChequesPropio/ChequesPropio.jsx"));
const Impuestos = lazy(() => import("./components/pages/secciones/CONTABLE/Impuestos/Impuestos.jsx"));
const ImpuestosMes = lazy(() => import("./components/pages/secciones/CONTABLE/Impuestos/ImpuestosMes.jsx"));
const Impuesto931Cargar = lazy(() => import("./components/pages/secciones/CONTABLE/Impuestos/Impuesto931Cargar.jsx"));
const ImpuestoIVACargar = lazy(() => import("./components/pages/secciones/CONTABLE/Impuestos/ImpuestoIVACargar.jsx"));
const ImpuestoAutonomosCargar = lazy(() => import("./components/pages/secciones/CONTABLE/Impuestos/ImpuestoAutonomosCargar.jsx"));
const ImpuestoSaludPublicaCargar = lazy(() => import("./components/pages/secciones/CONTABLE/Impuestos/ImpuestoSaludPublicaCargar.jsx"));
const ImpuestosResumen = lazy(() => import("./components/pages/secciones/CONTABLE/Impuestos/ImpuestosResumen.jsx"));
const ImpuestosResumenAnual = lazy(() => import("./components/pages/secciones/CONTABLE/Impuestos/ImpuestosResumenAnual.jsx"));
const Asistencia = lazy(() => import("./components/pages/secciones/PERSONAL/Asistencia/Asistencia.jsx"));
const DiaAsistencia = lazy(() => import("./components/pages/secciones/PERSONAL/Asistencia/DiaAsistencia.jsx"));
const Vacaciones = lazy(() => import("./components/pages/secciones/PERSONAL/Vacaciones/Vacaciones.jsx"));
const CuentasPersonal = lazy(() => import("./components/pages/secciones/PERSONAL/CuentasPersonal/CuentasPersonal.jsx"));
const GastosSemanales = lazy(() => import("./components/pages/secciones/PERSONAL/GastosSemanales/GastosSemanales.jsx"));
const EntregaEPP = lazy(() => import("./components/pages/secciones/PERSONAL/EntregaEPP/EntregaEPP.jsx"));
const ResumenEPP = lazy(() => import("./components/pages/secciones/PERSONAL/EntregaEPP/ResumenEPP.jsx"));
const ServiceMaquinas = lazy(() => import("./components/pages/secciones/MANTENIMIENTO/ServiceMaquinas/ServiceMaquinas.jsx"));
const TableroControl = lazy(() => import("./components/pages/secciones/MANTENIMIENTO/TableroControl/TableroControl.jsx"));
const MantenimientoDashboard = lazy(() => import("./components/pages/secciones/MANTENIMIENTO/MantenimientoDashboard.jsx"));
const Baterias = lazy(() => import("./components/pages/secciones/MANTENIMIENTO/Baterias/Baterias.jsx"));
const CubiertasDashboard = lazy(() => import("./components/pages/secciones/MANTENIMIENTO/Cubiertas/CubiertasDashboard.jsx"));
const Cubiertas = lazy(() => import("./components/pages/secciones/MANTENIMIENTO/Cubiertas/Cubiertas.jsx"));
const MantenimientoPreventivo = lazy(() => import("./components/pages/secciones/MANTENIMIENTO/Preventivo/MantenimientoPreventivo.jsx"));
const Reparaciones = lazy(() => import("./components/pages/secciones/MANTENIMIENTO/Reparaciones/Reparaciones.jsx"));
const RepuestosDashboard = lazy(() => import("./components/pages/secciones/MANTENIMIENTO/Repuestos/RepuestosDashboard.jsx"));
const FiltrosRepuestos = lazy(() => import("./components/pages/secciones/MANTENIMIENTO/Repuestos/Filtros.jsx"));
const FacturacionProveedor = lazy(() => import("./components/pages/secciones/PROVEEDORES/Facturacion/FacturacionProveedor.jsx"));
const NuevaFacturaProveedor = lazy(() => import("./components/pages/secciones/PROVEEDORES/Facturacion/NuevaFacturaProveedor.jsx"));
const PagosProveedoresTabla = lazy(() => import("./components/pages/secciones/PROVEEDORES/Pagos/PagosProveedoresTabla.jsx"));
const NuevoPagoProveedor = lazy(() => import("./components/pages/secciones/PROVEEDORES/Pagos/NuevoPagoProveedor.jsx"));
const CuentaCorrienteProveedor = lazy(() => import("./components/pages/secciones/PROVEEDORES/CuentaCorriente/CuentaCorrienteProveedor.jsx"));

const PageSpinner = () => (
  <div className="d-flex justify-content-center mt-5">
    <Spinner animation="border" />
  </div>
);

function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          {/* Login sin Menu ni Footer */}
          <Route path="/login" element={<Login />} />

          {/* Carga de gasoil: se usa desde el celular como acceso directo, por
              eso va sin login y sin Menu ni Footer. Solo puede dar de alta una
              carga y ver qué máquinas se cargaron cada día; el listado completo y la
              edición siguen protegidos en /gasoil. */}
          <Route
            path="/gasoil/carga"
            element={
              <ChunkErrorBoundary>
                <Suspense fallback={<PageSpinner />}>
                  <CargaGasoil />
                </Suspense>
              </ChunkErrorBoundary>
            }
          />
          <Route
            path="/gasoil/carga/nueva"
            element={
              <ChunkErrorBoundary>
                <Suspense fallback={<PageSpinner />}>
                  <NuevaCargaGasoil />
                </Suspense>
              </ChunkErrorBoundary>
            }
          />
          <Route
            path="/gasoil/carga/mes"
            element={
              <ChunkErrorBoundary>
                <Suspense fallback={<PageSpinner />}>
                  <CargasDelMes />
                </Suspense>
              </ChunkErrorBoundary>
            }
          />

          {/* Inicio sin Menu, con Footer */}
          <Route element={<RutaProtegida />}>
            <Route path="/" element={
              <ChunkErrorBoundary>
                <Suspense fallback={<PageSpinner />}>
                  <div style={{ minHeight: "100vh", display: "flex", flexDirection: "column" }}>
                    <Inicio />
                    <AvisoAceite />
                    <Footer style={{ backgroundColor: "#000", marginTop: 0 }} />
                  </div>
                </Suspense>
              </ChunkErrorBoundary>
            } />
          </Route>

          {/* Rutas protegidas con Menu y Footer */}
          <Route element={<RutaProtegida />}>
            <Route
              path="*"
              element={
                <PendientesModalProvider>
                  <Menu />
                  <main className="container-fluid px-0 pt-5 mt-5">
                    <ChunkErrorBoundary>
                    <Suspense fallback={<PageSpinner />}>
                    <Routes>
                      <Route path="/pendientes" element={<Pendientes />} />
                      <Route path="/pendientes/semana" element={<TareasSemana />} />
                      <Route path="/reunion/pendientes" element={<PendientesReunion />} />
                      <Route path="/clientes" element={<Clientes />} />
                      <Route path="/proveedores" element={<Proveedores />} />
                      <Route path="/obras" element={<Obras />} />
                      <Route path="/remitos" element={<VerRemitos />} />
                      <Route path="/remitos-sinfacturar" element={<RemitosXClientes />} />
                      <Route path="/remitos-sinfacturar-informe" element={<RemitosSinFacturarInforme />} />
                      <Route path="/remitos-todos" element={<TodosLosRemitos />} />
                      <Route path="/remitos-facturados" element={<RemitosFacturados />} />
                      <Route
                        path="/remitos-cliente-obras"
                        element={<RemitosXClientesObras />}
                      />
                      <Route
                        path="/remito-cliente-final"
                        element={<RemitosXClientesFinal />}
                      />
                      <Route path="/personal" element={<PersonalCrud />} />
                      <Route path="/maquina" element={<MaquinaTabla />} />
                      <Route path="/gastos" element={<GastoTabla />} />
                      <Route path="/costos-obra" element={<CostosObra />} />
                      <Route path="/gasoil" element={<Gasoil />} />
                      <Route path="/aceites" element={<AceiteCrud />} />
                      <Route path="/consumo-aceites" element={<AceiteTabla />} />
                      <Route path="/compras-aceites" element={<AceiteTablaCompra />} />
                      <Route path="/service-maquinas" element={<ServiceMaquinas />} />
                      <Route path="/tablero-control" element={<TableroControl />} />
                      <Route path="/departamento-mantenimiento" element={<MantenimientoDashboard />} />
                      <Route path="/mantenimiento/baterias" element={<Baterias />} />
                      <Route path="/mantenimiento/cubiertas" element={<CubiertasDashboard />} />
                      <Route path="/mantenimiento/cubiertas/camiones" element={<Cubiertas categoria="camiones" titulo="Cubiertas camiones y carretones - 295 x 22.5" />} />
                      <Route path="/mantenimiento/cubiertas/palas" element={<Cubiertas categoria="palas" titulo="Cubiertas palas cargadoras - 17.5 x 25" />} />
                      <Route path="/mantenimiento/cubiertas/retropalas" element={<Cubiertas categoria="retropalas" titulo="Cubiertas retropalas - 19.5 x 24 (trasera) - 1100 x 16 (delantera)" />} />
                      <Route path="/mantenimiento/cubiertas/motoniveladora" element={<Cubiertas categoria="motoniveladora" titulo="Cubiertas motoniveladora - 14.00 x 24" />} />
                      <Route path="/mantenimiento/preventivo" element={<MantenimientoPreventivo />} />
                      <Route path="/mantenimiento/reparaciones" element={<Reparaciones />} />
                      <Route path="/mantenimiento/repuestos" element={<RepuestosDashboard />} />
                      <Route path="/mantenimiento/repuestos/filtros" element={<FiltrosRepuestos />} />
                      <Route path="/usuarios" element={<UsuariosCrud />} />
                      <Route path="/variables" element={<Variables />} />
                      <Route path="/precios" element={<Precios />} />
                      <Route path="/facturacion" element={<FacturacionCliente />} />
                      <Route path="/facturacion/nueva" element={<NuevaFactura />} />
                      <Route path="/cobro-factura" element={<CobrosTabla />} />
                      <Route path="/cobro-factura/nuevo" element={<NuevoCobro />} />
                      <Route path="/cobro-factura/editar/:id" element={<EditarCobro />} />
                      <Route path="/cuenta-corriente" element={<CuentaCorriente />} />
                      <Route path="/cheques" element={<Cheques />} />
                      <Route path="/cheques-propios" element={<ChequesPropio />} />
                      <Route path="/impuestos" element={<Impuestos />} />
                      <Route path="/impuestos/:anio/:mes" element={<ImpuestosMes />} />
                      <Route path="/impuestos/:anio/:mes/931/cargar" element={<Impuesto931Cargar />} />
                      <Route path="/impuestos/:anio/:mes/iva/cargar" element={<ImpuestoIVACargar />} />
                      <Route path="/impuestos/:anio/:mes/autonomos/cargar" element={<ImpuestoAutonomosCargar />} />
                      <Route path="/impuestos/:anio/:mes/salud-publica/cargar" element={<ImpuestoSaludPublicaCargar />} />
                      <Route path="/impuestos/:anio/:mes/resumen" element={<ImpuestosResumen />} />
                      <Route path="/impuestos/:anio/resumen-anual" element={<ImpuestosResumenAnual />} />
                      <Route path="/personal/asistencia" element={<Asistencia />} />
                      <Route path="/personal/asistencia-dia" element={<DiaAsistencia />} />
                      <Route path="/personal/vacaciones" element={<Vacaciones />} />
                      <Route path="/personal/cuentas" element={<CuentasPersonal />} />
                      <Route path="/personal/gastos-semanales" element={<GastosSemanales />} />
                      <Route path="/personal/entrega-epp" element={<EntregaEPP />} />
                      <Route path="/personal/entrega-epp/entregados" element={<ResumenEPP />} />
                      <Route path="/facturacion-proveedores" element={<FacturacionProveedor />} />
                      <Route path="/facturacion-proveedores/nueva" element={<NuevaFacturaProveedor />} />
                      <Route path="/pago-proveedores" element={<PagosProveedoresTabla />} />
                      <Route path="/pago-proveedores/nuevo" element={<NuevoPagoProveedor />} />
                      <Route path="/cuenta-corriente-proveedores" element={<CuentaCorrienteProveedor />} />
                      <Route path="*" element={<Error404 />} />
                    </Routes>
                    </Suspense>
                    </ChunkErrorBoundary>
                  </main>
                  <Footer />
                  <BotonFoco />
                  <BotonReunion />
                  <AvisoAceite />
                  <PendientesModalHost />
                  <ResumenModal />
                </PendientesModalProvider>
              }
            />
          </Route>
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  );
}

export default App;
