import authFetch from "./authFetch";
import { API } from "./api";

const variablesBackend = API.variables;

export const listarVariables = async () => {
  return authFetch(variablesBackend);
};

export const crearVariable = async (variable) => {
  try {
    return await authFetch(variablesBackend, {
      method: "POST",
      body: JSON.stringify(variable),
    });
  } catch (error) {
    console.error("Error al crear variable:", error);
    return null;
  }
};

export const editarVariable = async (id, variable) => {
  try {
    return await authFetch(`${variablesBackend}/${id}`, {
      method: "PUT",
      body: JSON.stringify(variable),
    });
  } catch (error) {
    console.error("Error al editar variable:", error);
    return null;
  }
};

export const borrarVariable = async (id) => {
  try {
    return await authFetch(`${variablesBackend}/${id}`, { method: "DELETE" });
  } catch (error) {
    console.error("Error al borrar variable:", error);
    return null;
  }
};

// El historial se modifica de a un valor (el backend hace $push / $pull): así
// Variables y la página Gasoil no se pisan si las dos están abiertas.
// `valores` puede ser un objeto { valor, fecha, observaciones } o un array.
export const agregarValorVariable = async (id, valores) => {
  try {
    const body = Array.isArray(valores) ? { items: valores } : valores;
    return await authFetch(`${variablesBackend}/${id}/historial`, {
      method: "POST",
      body: JSON.stringify(body),
    });
  } catch (error) {
    console.error("Error al agregar valor a la variable:", error);
    return null;
  }
};

export const borrarValorVariable = async (id, itemId) => {
  try {
    return await authFetch(`${variablesBackend}/${id}/historial/${itemId}`, { method: "DELETE" });
  } catch (error) {
    console.error("Error al borrar valor de la variable:", error);
    return null;
  }
};
