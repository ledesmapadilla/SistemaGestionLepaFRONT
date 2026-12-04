import authFetch from "./authFetch";
import { API } from "./api";

const preciosBackend = API.precios;

export const listarPrecios = async () => {
  return authFetch(preciosBackend);
};

// Solo la lista vigente (la más reciente), sin el historial.
export const listarPreciosVigentes = async () => {
  return authFetch(`${preciosBackend}?vigente=1`);
};

export const crearPrecio = async (precio) => {
  try {
    return await authFetch(preciosBackend, {
      method: "POST",
      body: JSON.stringify(precio),
    });
  } catch (error) {
    console.error("Error al crear precio:", error);
    return null;
  }
};

export const editarPrecio = async (id, precio) => {
  try {
    return await authFetch(`${preciosBackend}/${id}`, {
      method: "PUT",
      body: JSON.stringify(precio),
    });
  } catch (error) {
    console.error("Error al editar precio:", error);
    return null;
  }
};

export const borrarPrecio = async (id) => {
  try {
    return await authFetch(`${preciosBackend}/${id}`, { method: "DELETE" });
  } catch (error) {
    console.error("Error al borrar precio:", error);
    return null;
  }
};
