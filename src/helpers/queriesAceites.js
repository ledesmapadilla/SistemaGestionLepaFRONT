import authFetch from "./authFetch";
import { API } from "./api";

const URL_ACEITES = API.aceites;

// Se dispara cuando cambia algún aceite, para refrescar el aviso de stock bajo.
export const EVENTO_ACEITES = "aceites-actualizados";

const mutar = async (url, opciones) => {
  const resp = await authFetch(url, opciones);
  if (resp?.ok) window.dispatchEvent(new Event(EVENTO_ACEITES));
  return resp;
};

export const listarStockBajo = async () => {
  try {
    return await authFetch(`${URL_ACEITES}/stock-bajo`);
  } catch { return null; }
};

export const listarAceites = async () => {
  try {
    return await authFetch(URL_ACEITES);
  } catch (error) { return null; }
};

export const crearAceite = async (datos) => {
  try {
    return await mutar(URL_ACEITES, {
      method: "POST",
      body: JSON.stringify(datos),
    });
  } catch (error) { return null; }
};

export const recargarStockAPI = async (id, datos) => {
  try {
    return await mutar(`${URL_ACEITES}/recarga/${id}`, {
      method: "POST",
      body: JSON.stringify(datos),
    });
  } catch (error) { return null; }
};

export const registrarConsumoAPI = async (id, datos) => {
  try {
    return await mutar(`${URL_ACEITES}/consumo/${id}`, {
      method: "POST",
      body: JSON.stringify(datos),
    });
  } catch (error) { return null; }
};

export const registrarCompraAPI = async (id, datos) => {
  try {
    return await mutar(`${URL_ACEITES}/compra/${id}`, {
      method: "POST",
      body: JSON.stringify(datos),
    });
  } catch (error) { return null; }
};

export const editarAceite = async (id, datos) => {
  try {
    return await mutar(`${URL_ACEITES}/${id}`, {
      method: "PUT",
      body: JSON.stringify(datos),
    });
  } catch (error) { return null; }
};

export const borrarAceite = async (id) => {
  try {
    return await mutar(`${URL_ACEITES}/${id}`, { method: "DELETE" });
  } catch (error) { return null; }
};

export const editarCompraAPI = async (aceiteId, movId, datos) => {
  try {
    return await mutar(`${URL_ACEITES}/${aceiteId}/movimiento/${movId}`, {
      method: "PUT",
      body: JSON.stringify(datos),
    });
  } catch (error) { return null; }
};

export const borrarCompraAPI = async (aceiteId, movId) => {
  try {
    return await mutar(`${URL_ACEITES}/${aceiteId}/movimiento/${movId}`, { method: "DELETE" });
  } catch (error) { return null; }
};
