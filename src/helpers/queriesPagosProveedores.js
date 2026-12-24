import authFetch from "./authFetch";
import { API } from "./api";

const base = API.pagosProveedores;

export const listarPagosProveedores = async (proveedor) => {
  let queryUrl = base;
  if (proveedor) {
    queryUrl += `?proveedor=${encodeURIComponent(proveedor)}`;
  }
  const res = await authFetch(queryUrl);
  if (!res?.ok) throw new Error("Error al listar pagos de proveedores");
  return res.json();
};

export const listarPagosProveedoresPorObra = async (obraNombre) => {
  const res = await authFetch(`${base}?obra=${encodeURIComponent(obraNombre)}`);
  if (!res?.ok) return [];
  return res.json();
};

export const crearPagoProveedor = async (pago) => {
  try {
    return await authFetch(base, { method: "POST", body: JSON.stringify(pago) });
  } catch (error) {
    console.error("Error al crear pago de proveedor:", error);
    return null;
  }
};

export const crearPagoEfectivoProveedor = async ({ proveedor, monto, fecha }) => {
  try {
    return await authFetch(`${base}/efectivo`, {
      method: "POST",
      body: JSON.stringify({ proveedor, monto, fecha }),
    });
  } catch (error) {
    console.error("Error al registrar pago en efectivo:", error);
    return null;
  }
};

export const editarPagoProveedor = async (id, pago) => {
  try {
    return await authFetch(`${base}/${id}`, { method: "PUT", body: JSON.stringify(pago) });
  } catch (error) {
    console.error("Error al editar pago de proveedor:", error);
    return null;
  }
};

export const borrarPagoProveedor = async (id) => {
  try {
    return await authFetch(`${base}/${id}`, { method: "DELETE" });
  } catch (error) {
    console.error("Error al borrar pago de proveedor:", error);
    return null;
  }
};

// Paga una factura pendiente con lo que un pago dejó a cuenta corriente.
export const imputarPagoProveedor = async (id, imputacion) => {
  try {
    return await authFetch(`${base}/${id}/imputar`, { method: "POST", body: JSON.stringify(imputacion) });
  } catch (error) {
    console.error("Error al asignar factura al pago:", error);
    return null;
  }
};

// Asigna plata pagada de más (saldo negativo) a una factura ya pagada.
export const crearAsignacionSaldo = async (asignacion) => {
  try {
    return await authFetch(`${base}/asignaciones`, { method: "POST", body: JSON.stringify(asignacion) });
  } catch (error) {
    console.error("Error al asignar saldo:", error);
    return null;
  }
};

export const borrarAsignacionSaldo = async (id) => {
  try {
    return await authFetch(`${base}/asignaciones/${id}`, { method: "DELETE" });
  } catch (error) {
    console.error("Error al borrar asignación:", error);
    return null;
  }
};

// Devoluciones: un proveedor al que se le pagó de más nos devuelve la plata.
export const listarDevolucionesProveedores = async () => {
  const res = await authFetch(`${base}/devoluciones`);
  if (!res?.ok) throw new Error("Error al listar devoluciones de proveedores");
  return res.json();
};

export const crearDevolucionProveedor = async (devolucion) => {
  try {
    return await authFetch(`${base}/devoluciones`, { method: "POST", body: JSON.stringify(devolucion) });
  } catch (error) {
    console.error("Error al registrar devolución:", error);
    return null;
  }
};

export const borrarDevolucionProveedor = async (id) => {
  try {
    return await authFetch(`${base}/devoluciones/${id}`, { method: "DELETE" });
  } catch (error) {
    console.error("Error al borrar devolución:", error);
    return null;
  }
};
