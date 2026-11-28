import { useState, useEffect, useMemo } from "react";
import XLSXStyle from "xlsx-js-style";
import {
  listarGastosPorObra,
  borrarGastoAPI,
} from "../../../../../helpers/queriesGastos.js";
import { listarRemitosPorObra } from "../../../../../helpers/queriesRemitos.js";
import { listarPersonal } from "../../../../../helpers/queriesPersonal.js";
import { valorHoraVigente, valorJornalVigente } from "../../../../../helpers/semanalUtils.js";
import { Table, Button, Modal, Spinner, Form, Dropdown } from "react-bootstrap";
import { useLocation, useNavigate } from "react-router-dom";
import Swal from "sweetalert2";

import GastoModal from "./GastoModal";
import { listarPagosProveedoresPorObra } from "../../../../../helpers/queriesPagosProveedores";
import { listarCargasGasoil } from "../../../../../helpers/queriesCargaGasoil.js";
import {
  obtenerHistorialGasoil,
  cargasDeObraValorizadas,
} from "../../../../../helpers/precioGasoil.js";
import { mismoTexto, unicosTexto } from "../../../../../helpers/normTexto.js";

const buscarPrecioVigente = (precios, clasificacion, trabajo, fechaRef) => {
  const candidatos = precios.filter(
    (p) => p.clasificacion === clasificacion && (!trabajo || p.trabajo === trabajo)
  );
  if (candidatos.length === 0) return null;
  if (candidatos.length === 1) return candidatos[0];

  const fechaReferencia = new Date(fechaRef);
  const vigentes = candidatos
    .filter((p) => p.fecha && new Date(p.fecha) <= fechaReferencia)
    .sort((a, b) => new Date(b.fecha) - new Date(a.fecha));

  return vigentes.length > 0 ? vigentes[0] : candidatos[0];
};

// Los gastos cargados antes de que existiera el campo `fecha` no lo tienen:
// para esos se usa la fecha de carga.
const fechaGasto = (gasto) =>
  gasto?.fecha || (gasto?.createdAt ? gasto.createdAt.toString().slice(0, 10) : "");

const itemPago = (p) => `Pago a ${p.proveedor}`;

// Claves de cada fila para marcarla con el punto rojo de suma.
const keyMaquinista = (m) => `maq-${m.nombre}-${m.tipo}`;
const keyPago = (p) => `pago-${p._id}`;
const keyGasto = (g) => `gasto-${g._id}`;
const totalGastoManual = (g) => (Number(g.cantidad) || 0) * (Number(g.costoUnitario) || 0);

// El mismo punto de la primera columna, para que se lea que el número sale de
// las filas marcadas (igual que en Gastos Semanales).
const PuntoSuma = () => (
  <span style={{ color: "#dc3545", fontSize: 14, lineHeight: 1 }}>●</span>
);

const cajaSuma = { minWidth: 130, padding: "4px 12px", border: "1px solid #495057", borderRadius: 4, background: "#2b3035", color: "#ffc107", textAlign: "center", fontSize: "0.95rem" };

const formatoFecha = (fecha) =>
  fecha ? fecha.toString().slice(0, 10).split("-").reverse().join("-") : "-";

const GastoTabla = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const state = location.state || {};

  const obraId = state.obraId || state._id;
  const obraNombre = state.obraNombre || state.nombreobra || "Obra";
  const razonsocial = state.razonsocial || state.cliente || "-";

  const [loading, setLoading] = useState(true);
  const [gastos, setGastos] = useState([]);
  // Items elegidos en el filtro; vacío = todos.
  const [itemsFiltro, setItemsFiltro] = useState([]);
  // Filas marcadas con el punto rojo para sumar (solo en pantalla, no se guarda).
  const [seleccion, setSeleccion] = useState(() => new Set());
  const toggleSeleccion = (key) =>
    setSeleccion((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  const [showModal, setShowModal] = useState(false);
  const [gastoEditar, setGastoEditar] = useState(null);

  const preciosObra = state.precios || [];

  const [infoGasoil, setInfoGasoil] = useState({
    cantidad: 0,
    precio: 0,
    total: 0,
  });

  const [cargasGasoil, setCargasGasoil] = useState([]);
  const [listaMaquinistas, setListaMaquinistas] = useState([]);

  const [showVerGasoil, setShowVerGasoil] = useState(false);
  const [showVerMaquinista, setShowVerMaquinista] = useState(false);
  const [maquinistaVer, setMaquinistaVer] = useState(null);
  const [showVerGasto, setShowVerGasto] = useState(false);
  const [gastoVer, setGastoVer] = useState(null);
  const [pagosProveedoresObra, setPagosProveedoresObra] = useState([]);
  const [pagoProvVer, setPagoProvVer] = useState(null);

  useEffect(() => {
    cargarDatos();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [obraId]);

  const cargarDatos = async () => {
    if (!obraId) {
      Swal.fire("Error", "No se detectó la obra", "error").then(() =>
        navigate(-1)
      );
      return;
    }

    setLoading(true);
    try {
      const [
        remitos,
        respuestaPersonal,
        respuestaGastos,
        todosPagos,
        respuestaCargasGasoil,
        historialGasoil,
      ] = await Promise.all([
        listarRemitosPorObra(obraId),
        listarPersonal(),
        listarGastosPorObra(obraId),
        listarPagosProveedoresPorObra(obraNombre).catch(() => []),
        listarCargasGasoil({ obra: obraNombre }),
        obtenerHistorialGasoil(),
      ]);

      let personalDB = [];
      if (respuestaPersonal.ok) {
        personalDB = await respuestaPersonal.json();
      }

      if (respuestaGastos.ok) {
        const datosGastos = await respuestaGastos.json();
        setGastos(datosGastos);
      }

      const pagosObra = (todosPagos || []).flatMap((pago) => {
        const itemsObra = (pago.pagos || []).filter((item) => mismoTexto(item.factura?.obra, obraNombre));
        return itemsObra.map((item) => ({
          _id: `${pago._id}-${item.factura?._id ?? item.factura}`,
          fecha: pago.fecha,
          proveedor: pago.proveedor,
          factura: item.factura,
          montoPagado: item.montoPagado,
        }));
      });
      setPagosProveedoresObra(pagosObra);

      // --- CÁLCULO GASOIL POR FECHA ---
      // Dos orígenes: los remitos viejos, que traían los litros en el ítem, y el
      // módulo Gasoil, que es por donde se carga hoy. Los remitos nuevos ya no
      // llevan gasoil, así que sumar los dos no duplica nada.
      const detalleCargasGasoil = [];

      remitos.forEach((remito) => {
        (remito.items || []).forEach((item) => {
          const litros = Number(item.gasoil || 0);
          if (litros <= 0) return;
          const precioObj = buscarPrecioVigente(preciosObra, "Gasoil", null, item.fecha);
          const precioGasoilItem = precioObj ? parseFloat(precioObj.precio) : 0;

          detalleCargasGasoil.push({
            fecha: item.fecha,
            litros: litros,
            precio: precioGasoilItem,
            total: litros * precioGasoilItem,
            maquina: item.maquina || "-",
            origen: "Remito",
          });
        });
      });

      let cargasModulo = [];
      if (respuestaCargasGasoil?.ok) {
        const cargasObra = await respuestaCargasGasoil.json();
        cargasModulo = cargasDeObraValorizadas(
          cargasObra,
          historialGasoil,
          obraNombre,
          razonsocial
        ).map((c) => ({ ...c, origen: "Carga" }));
      }

      const detalleGasoil = [...detalleCargasGasoil, ...cargasModulo].sort((a, b) =>
        (a.fecha || "").localeCompare(b.fecha || "")
      );

      const cantidadGasoil = detalleGasoil.reduce((acc, c) => acc + c.litros, 0);
      const totalGasoil = detalleGasoil.reduce((acc, c) => acc + c.total, 0);

      setCargasGasoil(detalleGasoil);

      setInfoGasoil({
        cantidad: cantidadGasoil,
        precio: cantidadGasoil > 0 ? totalGasoil / cantidadGasoil : 0,
        total: totalGasoil,
      });

      // --- LÓGICA DE AGRUPACIÓN POR MAQUINISTA Y TIPO ---
      const agrupado = {};

      remitos.forEach((remito) => {
        remito.items.forEach((item) => {
          if (item.personal) {
            const esServicio = item.servicio && item.servicio !== "";
            const tipo = esServicio ? "servicio" : "maquina";

            const key = `${item.personal}-${tipo}`;

            if (!agrupado[key]) {
              agrupado[key] = {
                nombre: item.personal,
                tipo: tipo,
                cantidad: 0,
                totalCalculado: 0,
                costosHora: [],
                fallbackTotal: 0,
              };
            }

            const costoHora = Number(item.costoHoraPersonal || 0);
            if (costoHora > 0) {
              agrupado[key].costosHora.push(costoHora);
            } else {
              // Remito viejo sin costoHoraPersonal: fallback con el semanal vigente
              // a la fecha del ítem (no el último), para no alterar gastos pasados.
              const emp = personalDB.find(
                (p) => p.nombre.trim().toLowerCase() === item.personal.trim().toLowerCase()
              );
              const fechaRef = item.fecha || remito.fecha;
              // Servicio = un jornal (un día); máquina = por hora.
              const valorUnitario = esServicio
                ? valorJornalVigente(emp?.semanal, fechaRef)
                : valorHoraVigente(emp?.semanal, fechaRef);
              agrupado[key].fallbackTotal += (esServicio ? 1 : Number(item.cantidad || 0)) * valorUnitario;
            }

            if (esServicio) {
              agrupado[key].cantidad += 1;
              agrupado[key].totalCalculado += costoHora > 0 ? costoHora * 8 : 0;
            } else {
              const horas = Number(item.cantidad || 0);
              agrupado[key].cantidad += horas;
              agrupado[key].totalCalculado += horas * costoHora;
            }
          }
        });
      });

      // Mapeamos el objeto agrupado a un array
      const arrayMaquinistas = Object.values(agrupado).map((dato) => {
        const costosUnicos = [...new Set(dato.costosHora)];

        let precio;
        let precioVarios = false;

        if (costosUnicos.length === 0) {
          // Sin costoHoraPersonal (remitos anteriores al campo) → fallback ya
          // acumulado por ítem con el semanal vigente a su fecha.
          dato.totalCalculado = dato.fallbackTotal;
          precio = dato.cantidad > 0 ? dato.fallbackTotal / dato.cantidad : 0;
        } else if (costosUnicos.length === 1) {
          // Todos los items tienen el mismo costoHoraPersonal
          precio = dato.tipo === 'servicio' ? costosUnicos[0] * 8 : costosUnicos[0];
        } else {
          // Distintos valores → "Varios"
          precioVarios = true;
          precio = 0;
        }

        return {
          nombre: dato.nombre,
          tipo: dato.tipo,
          cantidad: dato.cantidad,
          precio: precio,
          precioVarios: precioVarios,
          total: dato.totalCalculado,
        };
      });

      setListaMaquinistas(arrayMaquinistas);

    } catch (error) {
      console.error("Error cargando datos:", error);
    } finally {
      setLoading(false);
    }
  };

  // --- FILTRO POR ITEM ---
  // El item de cada fila es lo que se ve en la columna "Item": Gasoil, el nombre
  // del maquinista, "Pago a <proveedor>" o el item del gasto manual.
  const opcionesItem = useMemo(
    () =>
      unicosTexto([
        ...(infoGasoil.cantidad > 0 || infoGasoil.total > 0 ? ["Gasoil"] : []),
        ...listaMaquinistas.map((m) => m.nombre),
        ...pagosProveedoresObra.map(itemPago),
        ...gastos.map((g) => g.item),
      ]).sort((a, b) => a.localeCompare(b, "es")),
    [infoGasoil, listaMaquinistas, pagosProveedoresObra, gastos]
  );

  const coincideItem = (item) =>
    itemsFiltro.length === 0 || itemsFiltro.some((f) => mismoTexto(item, f));

  const toggleItemFiltro = (item) =>
    setItemsFiltro((prev) =>
      prev.includes(item) ? prev.filter((i) => i !== item) : [...prev, item]
    );

  const textoFiltro =
    itemsFiltro.length === 0
      ? "Todos los items"
      : itemsFiltro.length <= 2
        ? itemsFiltro.join(", ")
        : `${itemsFiltro.length} items`;

  const mostrarGasoil = coincideItem("Gasoil");
  const maquinistasFiltrados = listaMaquinistas.filter((m) => coincideItem(m.nombre));
  const pagosFiltrados = pagosProveedoresObra.filter((p) => coincideItem(itemPago(p)));
  const gastosFiltrados = gastos
    .filter((g) => coincideItem(g.item))
    .sort((a, b) => fechaGasto(b).localeCompare(fechaGasto(a)));

  const eliminarGasto = async (id) => {
    Swal.fire({
      title: "¿Seguro querés borrar el gasto?",
      icon: "warning",
      showCancelButton: true,
      customClass: { confirmButton: 'swal-btn-danger' },
      confirmButtonText: "Sí, borrar",
    }).then(async (result) => {
      if (result.isConfirmed) {
        const respuesta = await borrarGastoAPI(id);
        if (respuesta.ok) {
          cargarDatos();
          Swal.fire({
            title: "Borrado!",
            text: "El gasto ha sido borrado.",
            icon: "success",
            timer: 1500,
            showConfirmButton: false,
          });
        }
      }
    });
  };

  const handleNuevoGasto = () => {
    setGastoEditar(null);
    setShowModal(true);
  };

  const handleEditarGasto = (gasto) => {
    setGastoEditar(gasto);
    setShowModal(true);
  };

  const handleVerGasoil = () => {
    setShowVerGasoil(true);
  };

  const handleVerMaquinista = (maq) => {
    setMaquinistaVer(maq);
    setShowVerMaquinista(true);
  };

  const handleVerGasto = (gasto) => {
    setGastoVer(gasto);
    setShowVerGasto(true);
  };

  const exportarExcel = () => {
    const headers = ["Fecha", "Item", "Cantidad", "Unidad", "$ Unitario", "$ Total", "Observaciones"];
    const cols = ["A", "B", "C", "D", "E", "F", "G"];
    const currencyFmt = '"$"#,##0.00';
    const centerAlign = { horizontal: "center", vertical: "center" };
    const leftAlign = { horizontal: "left", vertical: "center" };

    const filas = [
      // Gasoil automático
      ...(!mostrarGasoil ? [] : [["Varias", "Gasoil", infoGasoil.cantidad, "lts", infoGasoil.precio, infoGasoil.total, "Cargas de gasoil y remitos (precio prom.)"]]),
      // Maquinistas
      ...maquinistasFiltrados.map((maq) => [
        "Varias",
        maq.nombre,
        maq.cantidad,
        maq.tipo === "servicio" ? "Día" : "Hs",
        maq.precioVarios ? "-" : maq.precio,
        maq.total,
        maq.tipo === "servicio" ? "Servicios acumulados" : "Horas acumuladas",
      ]),
      // Pagos a proveedores
      ...pagosFiltrados.map((p) => [
        formatoFecha(p.fecha),
        `Pago a ${p.proveedor}`,
        1,
        "pago",
        p.montoPagado,
        p.montoPagado,
        `Fact. ${p.factura?.tipoFactura} N°${p.factura?.numeroFactura}${p.factura?.concepto ? ` — ${p.factura.concepto}` : ""}`,
      ]),
      // Gastos manuales
      ...gastosFiltrados.map((g) => [
          formatoFecha(fechaGasto(g)),
          g.item,
          Number(g.cantidad) || 0,
          g.unidad,
          Number(g.costoUnitario) || 0,
          (Number(g.cantidad) || 0) * (Number(g.costoUnitario) || 0),
          g.observaciones || "-",
        ]),
    ];

    const ws = {};

    ws["A1"] = { v: "LISTADO DE GASTOS", t: "s", s: { font: { bold: true, sz: 14 }, alignment: leftAlign } };
    ws["A2"] = { v: `Fecha: ${new Date().toLocaleDateString("es-AR")}`, t: "s", s: { alignment: leftAlign } };
    ws["A3"] = { v: `Razón Social: ${razonsocial}`, t: "s", s: { font: { bold: true }, alignment: leftAlign } };
    ws["A4"] = { v: `Obra: ${obraNombre}${itemsFiltro.length ? ` — Items: ${itemsFiltro.join(", ")}` : ""}`, t: "s", s: { font: { bold: true }, alignment: leftAlign } };

    headers.forEach((h, i) => {
      ws[`${cols[i]}6`] = { v: h, t: "s", s: { font: { bold: true }, alignment: centerAlign } };
    });

    const currencyCols = new Set([4, 5]); // $ Unitario y $ Total
    filas.forEach((fila, rowIdx) => {
      fila.forEach((val, colIdx) => {
        const isCurrency = currencyCols.has(colIdx) && typeof val === "number";
        ws[`${cols[colIdx]}${rowIdx + 7}`] = {
          v: val ?? "-",
          t: isCurrency ? "n" : typeof val === "number" ? "n" : "s",
          s: { alignment: centerAlign, ...(isCurrency ? { numFmt: currencyFmt } : {}) },
          ...(isCurrency ? { z: currencyFmt } : {}),
        };
      });
    });

    ws["!ref"] = `A1:G${filas.length + 6}`;
    ws["!cols"] = [{ wch: 12 }, { wch: 22 }, { wch: 10 }, { wch: 10 }, { wch: 16 }, { wch: 16 }, { wch: 30 }];

    const libro = XLSXStyle.utils.book_new();
    XLSXStyle.utils.book_append_sheet(libro, ws, "Gastos");
    XLSXStyle.writeFile(libro, `Gastos_${obraNombre}${itemsFiltro.length === 1 ? `_${itemsFiltro[0]}` : itemsFiltro.length > 1 ? "_filtrado" : ""}.xlsx`);
  };

  const calcularTotal = () => {
    const totalGastosManuales = gastosFiltrados.reduce((sum, gasto) => {
      const cantidad = Number(gasto.cantidad) || 0;
      const precio = Number(gasto.costoUnitario) || 0;
      return sum + cantidad * precio;
    }, 0);

    const totalMaquinistas = maquinistasFiltrados.reduce(
      (acc, maq) => acc + maq.total,
      0
    );

    const totalPagosProveedores = pagosFiltrados.reduce(
      (sum, p) => sum + (p.montoPagado || 0),
      0
    );

    return totalGastosManuales + (mostrarGasoil ? infoGasoil.total : 0) + totalMaquinistas + totalPagosProveedores;
  };

  // Suma de las filas visibles marcadas con el punto rojo.
  const sumaSeleccion =
    (mostrarGasoil && seleccion.has("gasoil") ? infoGasoil.total : 0) +
    maquinistasFiltrados.filter((m) => seleccion.has(keyMaquinista(m))).reduce((acc, m) => acc + m.total, 0) +
    pagosFiltrados.filter((p) => seleccion.has(keyPago(p))).reduce((acc, p) => acc + (p.montoPagado || 0), 0) +
    gastosFiltrados.filter((g) => seleccion.has(keyGasto(g))).reduce((acc, g) => acc + totalGastoManual(g), 0);

  const punto = (k) => (
    <span
      onClick={() => toggleSeleccion(k)}
      title="Marcar para sumar"
      style={{ cursor: "pointer", fontSize: 18, color: seleccion.has(k) ? "#dc3545" : "#495057", userSelect: "none", lineHeight: 1 }}
    >●</span>
  );

  const formatoMiles = (valor) => {
    const numero = Number(valor) || 0;
    const numeroFormateado = new Intl.NumberFormat("es-AR", {
      style: "decimal",
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(numero);
    return `$ ${numeroFormateado}`;
  };

  if (loading) return <Spinner animation="border" className="d-block mx-auto my-5" />;

  return (
    <>
    <div className="w-75 mx-auto my-2">
      <h6 className="text-center mb-2">Gastos</h6>
      <div className="row align-items-center mb-2">
        <div className="col-4">
          <h6 className="mb-1">Razón social: <span className="nombreTitulos">{razonsocial}</span></h6>
          <h6 className="mb-0">Obra: <span className="nombreTitulos">{obraNombre}</span></h6>
        </div>

        <div className="col-4 text-center">
          <h6 className="mb-0">{itemsFiltro.length === 0 ? "Total gastos" : itemsFiltro.length === 1 ? `Total ${itemsFiltro[0]}` : "Total filtrado"}: <span className="text-gray">{formatoMiles(calcularTotal())} + iva</span></h6>
        </div>

        <div className="col-4 d-flex flex-column gap-2 align-items-end">
          <div className="d-flex gap-2">
            <Button size="sm" variant="outline-light" onClick={exportarExcel}>Excel</Button>
            <Button size="sm" variant="outline-success" onClick={() => navigate(-1)}>Volver</Button>
            <Button size="sm" variant="outline-primary" onClick={handleNuevoGasto}>Cargar gasto</Button>
          </div>
        </div>
      </div>

      {/* FILTRO POR ITEM (selección múltiple) a la izquierda; a la derecha,
          las cajas que dependen de las filas marcadas con el punto rojo. */}
      <div className="d-flex align-items-end justify-content-between gap-3 mb-2">
      <div className="d-flex align-items-center gap-2">
        <Dropdown autoClose="outside">
          <Dropdown.Toggle size="sm" variant="outline-light" title="Filtrar por item">
            Item: {textoFiltro}
          </Dropdown.Toggle>
          <Dropdown.Menu style={{ maxHeight: 320, overflowY: "auto", minWidth: 260 }}>
            {opcionesItem.length === 0 ? (
              <Dropdown.ItemText className="text-muted">Sin items</Dropdown.ItemText>
            ) : (
              opcionesItem.map((it) => (
                <div key={it} className="px-3 py-1">
                  <Form.Check
                    type="checkbox"
                    id={`filtro-item-${it}`}
                    label={it}
                    checked={itemsFiltro.includes(it)}
                    onChange={() => toggleItemFiltro(it)}
                  />
                </div>
              ))
            )}
          </Dropdown.Menu>
        </Dropdown>
        {itemsFiltro.length > 0 && (
          <Button size="sm" variant="outline-secondary" onClick={() => setItemsFiltro([])}>
            Limpiar
          </Button>
        )}
      </div>

        <div
          style={{
            borderLeft: "1px solid #495057",
            paddingLeft: "1rem",
            display: "grid",
            gridTemplateColumns: "auto auto auto auto",
            columnGap: 8,
            alignItems: "center",
          }}
        >
          <span className="text-muted" style={{ fontSize: "0.85rem", justifySelf: "end" }}>Suma (<PuntoSuma />):</span>
          <div style={cajaSuma}>{formatoMiles(sumaSeleccion)}</div>
          <span className="text-muted ms-2" style={{ fontSize: "0.85rem", justifySelf: "end" }}>Total − (<PuntoSuma />):</span>
          <div style={cajaSuma}>{formatoMiles(calcularTotal() - sumaSeleccion)}</div>
        </div>
      </div>

      <div>
        <Table striped bordered hover className="text-center align-middle">
          <thead className="table-dark">
            <tr>
              <th style={{ width: 32 }}></th>
              <th>Fecha</th>
              <th>Item</th>
              <th>Cant.</th>
              <th>Unidad</th>
              <th>$ Unit.</th>
              <th>$ Total</th>
              <th>Observaciones</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {/* 1. FILA AUTOMÁTICA DE GASOIL */}
            {mostrarGasoil && (
            <tr>
              <td>{punto("gasoil")}</td>
              <td className="text-muted">Varias</td>
              <td className="text-primary">Gasoil</td>
              <td>{infoGasoil.cantidad}</td>
              <td>lts</td>
              <td className="text-nowrap">{formatoMiles(infoGasoil.precio)}</td>
              <td className="text-nowrap">{formatoMiles(infoGasoil.total)}</td>
              <td>Cargas de gasoil y remitos (precio prom.)</td>
              <td>
                <Button
                  size="sm"
                  variant="outline-success"
                  onClick={handleVerGasoil}
                  title="Ver Gasoil"
                >
                  Ver
                </Button>
              </td>
            </tr>
            )}

            {/* 2. MAQUINISTAS DESGLOSADOS */}
            {maquinistasFiltrados.map((maq, index) => (
              <tr key={`maq-${index}`}>
                <td>{punto(keyMaquinista(maq))}</td>
                <td className="text-muted">Varias</td>
                <td className="text-success">{maq.nombre}</td>
                
                <td>{maq.cantidad}</td>
                
                <td>
                    {maq.tipo === 'servicio' ? 'Día' : 'Hs'}
                </td>
                
                <td className="text-nowrap">{maq.precioVarios ? "Varios" : formatoMiles(maq.precio)}</td>
                <td className="text-nowrap">{formatoMiles(maq.total)}</td>
                
                <td>{maq.tipo === 'servicio' ? 'Servicios acumulados' : 'Horas acumuladas'}</td>
                <td>
                  <Button
                    size="sm"
                    variant="outline-success"
                    onClick={() => handleVerMaquinista(maq)}
                    title="Ver Personal"
                  >
                    Ver
                  </Button>
                </td>
              </tr>
            ))}

            {/* 3. PAGOS A PROVEEDORES */}
            {pagosFiltrados.map((p) => (
              <tr key={p._id}>
                <td>{punto(keyPago(p))}</td>
                <td>{formatoFecha(p.fecha)}</td>
                <td style={{ color: "#f0a500" }}>Pago a {p.proveedor}</td>
                <td>1</td>
                <td>pago</td>
                <td className="text-nowrap">{formatoMiles(p.montoPagado)}</td>
                <td className="text-nowrap">{formatoMiles(p.montoPagado)}</td>
                <td className="text-muted">
                  Fact. {p.factura?.tipoFactura} N°{p.factura?.numeroFactura}
                  {p.factura?.concepto ? ` — ${p.factura.concepto}` : ""}
                </td>
                <td>
                  <Button size="sm" variant="outline-success" onClick={() => setPagoProvVer(p)}>Ver</Button>
                </td>
              </tr>
            ))}

            {/* 4. GASTOS MANUALES */}
            {gastosFiltrados.length === 0 ? (
              itemsFiltro.length > 0 ? null : (
              <tr>
                <td colSpan={9} className="py-4">
                  No hay gastos manuales registrados.
                </td>
              </tr>
              )
            ) : (
              gastosFiltrados.map((g, i) => {
                const cantidad = Number(g.cantidad) || 0;
                const precio = Number(g.costoUnitario) || 0;
                const totalFila = cantidad * precio;

                return (
                  <tr key={g._id || i}>
                    <td>{punto(keyGasto(g))}</td>
                    <td className="text-nowrap">{formatoFecha(fechaGasto(g))}</td>
                    <td>{g.item}</td>
                    <td>{cantidad}</td>
                    <td>{g.unidad}</td>
                    <td className="text-nowrap">{formatoMiles(precio)}</td>
                    <td className=" text-nowrap">{formatoMiles(totalFila)}</td>
                    <td>{g.observaciones}</td>
                    <td className="d-flex gap-1 justify-content-center">
                      <Button
                        size="sm"
                        variant="outline-success"
                        onClick={() => handleVerGasto(g)}
                        title="Ver Gasto"
                      >
                        Ver
                      </Button>

                      <Button
                        size="sm"
                        variant="outline-danger"
                        onClick={() => eliminarGasto(g._id)}
                        title="Borrar Gasto"
                      >
                        Borrar
                      </Button>

                      <Button
                        size="sm"
                        variant="outline-warning"
                        onClick={() => handleEditarGasto(g)}
                        title="Editar Gasto"
                      >
                        Editar
                      </Button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </Table>
      </div>
    </div>

      <GastoModal
        show={showModal}
        handleClose={() => {
          setShowModal(false);
          setGastoEditar(null);
        }}
        obra={obraId}
        preciosObra={preciosObra}
        actualizarTabla={cargarDatos}
        gastoEditar={gastoEditar}
      />

      {/* MODAL VER GASOIL */}
      <Modal show={showVerGasoil} onHide={() => setShowVerGasoil(false)} centered size="lg">
        <Modal.Header closeButton>
          <Modal.Title>Detalle de cargas de Gasoil</Modal.Title>
        </Modal.Header>
        <Modal.Body>
          <div className="table-responsive" style={{ maxHeight: "400px" }}>
            <Table striped bordered hover size="sm" className="text-center align-middle">
              <thead className="table-dark">
                <tr>
                  <th>Fecha</th>
                  <th>Máquina</th>
                  <th>Litros</th>
                  <th>$ Unit.</th>
                  <th>$ Total</th>
                  <th>Origen</th>
                </tr>
              </thead>
              <tbody>
                {cargasGasoil.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-3 text-muted">
                      No hay cargas de gasoil para esta obra.
                    </td>
                  </tr>
                ) : (
                  cargasGasoil.map((c, i) => (
                    <tr key={i}>
                      <td>{c.fecha ? c.fecha.toString().slice(0, 10).split("-").reverse().join("-") : "-"}</td>
                      <td>{c.maquina}</td>
                      <td>{c.litros}</td>
                      <td className="text-nowrap">{formatoMiles(c.precio)}</td>
                      <td className="text-nowrap">{formatoMiles(c.total)}</td>
                      <td className="text-muted">{c.origen}</td>
                    </tr>
                  ))
                )}
              </tbody>
              <tfoot className="table-dark">
                <tr>
                  <td colSpan={2}>TOTAL</td>
                  <td>{infoGasoil.cantidad}</td>
                  <td></td>
                  <td className="text-nowrap">{formatoMiles(infoGasoil.total)}</td>
                  <td></td>
                </tr>
              </tfoot>
            </Table>
          </div>
        </Modal.Body>
        <Modal.Footer>
          <Button variant="outline-secondary" onClick={() => setShowVerGasoil(false)}>
            Cerrar
          </Button>
        </Modal.Footer>
      </Modal>

      {/* MODAL VER MAQUINISTA */}
      <Modal show={showVerMaquinista} onHide={() => setShowVerMaquinista(false)} centered>
        <Modal.Header closeButton>
          <Modal.Title>{maquinistaVer?.nombre}</Modal.Title>
        </Modal.Header>
        <Modal.Body>
          <Table bordered size="sm" className="align-middle mb-0">
            <tbody>
              <tr>
                <td>Tipo</td>
                <td>{maquinistaVer?.tipo === "servicio" ? "Servicio" : "Máquina"}</td>
              </tr>
              <tr>
                <td>Cantidad</td>
                <td>{maquinistaVer?.cantidad} {maquinistaVer?.tipo === "servicio" ? "días" : "hs"}</td>
              </tr>
              <tr>
                <td>Precio unitario</td>
                <td>{maquinistaVer?.precioVarios ? "Varios" : formatoMiles(maquinistaVer?.precio || 0)}</td>
              </tr>
              <tr>
                <td>Total</td>
                <td>{formatoMiles(maquinistaVer?.total || 0)}</td>
              </tr>
              <tr>
                <td>Origen</td>
                <td>{maquinistaVer?.tipo === "servicio" ? "Servicios acumulados" : "Horas acumuladas"}</td>
              </tr>
            </tbody>
          </Table>
        </Modal.Body>
        <Modal.Footer>
          <Button variant="outline-secondary" onClick={() => setShowVerMaquinista(false)}>
            Cerrar
          </Button>
        </Modal.Footer>
      </Modal>

      {/* MODAL VER GASTO MANUAL */}
      <Modal show={showVerGasto} onHide={() => setShowVerGasto(false)} centered>
        <Modal.Header closeButton>
          <Modal.Title>{gastoVer?.item}</Modal.Title>
        </Modal.Header>
        <Modal.Body>
          <Table bordered size="sm" className="align-middle mb-0">
            <tbody>
              <tr>
                <td>Fecha</td>
                <td>{formatoFecha(fechaGasto(gastoVer))}</td>
              </tr>
              <tr>
                <td>Remito</td>
                <td>{gastoVer?.remito || "-"}</td>
              </tr>
              <tr>
                <td>Cantidad</td>
                <td>{Number(gastoVer?.cantidad) || 0}</td>
              </tr>
              <tr>
                <td>Unidad</td>
                <td>{gastoVer?.unidad || "-"}</td>
              </tr>
              <tr>
                <td>Costo Unitario</td>
                <td>{formatoMiles(Number(gastoVer?.costoUnitario) || 0)}</td>
              </tr>
              <tr>
                <td>Costo Total</td>
                <td>{formatoMiles((Number(gastoVer?.cantidad) || 0) * (Number(gastoVer?.costoUnitario) || 0))}</td>
              </tr>
              <tr>
                <td>Observaciones</td>
                <td>{gastoVer?.observaciones || "-"}</td>
              </tr>
              <tr>
                <td>Fecha de carga</td>
                <td>{formatoFecha(gastoVer?.createdAt)}</td>
              </tr>
            </tbody>
          </Table>
        </Modal.Body>
        <Modal.Footer>
          <Button variant="outline-secondary" onClick={() => setShowVerGasto(false)}>
            Cerrar
          </Button>
        </Modal.Footer>
      </Modal>

      {/* MODAL VER PAGO PROVEEDOR */}
      <Modal show={!!pagoProvVer} onHide={() => setPagoProvVer(null)} centered>
        <Modal.Header closeButton>
          <Modal.Title>Pago a {pagoProvVer?.proveedor}</Modal.Title>
        </Modal.Header>
        <Modal.Body>
          <Table bordered size="sm" className="align-middle mb-0">
            <tbody>
              <tr>
                <td>Fecha de pago</td>
                <td>{pagoProvVer?.fecha ? pagoProvVer.fecha.substring(0, 10).split("-").reverse().join("-") : "-"}</td>
              </tr>
              <tr>
                <td>Tipo de factura</td>
                <td>{pagoProvVer?.factura?.tipoFactura || "-"}</td>
              </tr>
              <tr>
                <td>N° Factura</td>
                <td>{pagoProvVer?.factura?.numeroFactura || "-"}</td>
              </tr>
              <tr>
                <td>Concepto</td>
                <td>{pagoProvVer?.factura?.concepto || "-"}</td>
              </tr>
              <tr>
                <td>Monto pagado</td>
                <td>{formatoMiles(pagoProvVer?.montoPagado || 0)}</td>
              </tr>
            </tbody>
          </Table>
        </Modal.Body>
        <Modal.Footer>
          <Button variant="outline-secondary" onClick={() => setPagoProvVer(null)}>Cerrar</Button>
        </Modal.Footer>
      </Modal>
    </>
  );
};

export default GastoTabla;