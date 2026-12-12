import authFetch from "./authFetch";
import { API } from "./api";

const URL = API.escalaVacaciones;

// [{ anio, dias: [hasta 5, 5 a 10, 10 a 20, más de 20] }], ordenadas por año.
export const listarEscalasVacaciones = async () => {
  try {
    return await authFetch(URL);
  } catch (error) {
    console.error("Error al listar la escala de vacaciones:", error);
    return null;
  }
};

// Guarda la escala que rige desde `anio` en adelante.
export const guardarEscalaVacaciones = async (anio, dias) => {
  try {
    return await authFetch(`${URL}/${anio}`, {
      method: "PUT",
      body: JSON.stringify({ dias }),
    });
  } catch (error) {
    console.error("Error al guardar la escala de vacaciones:", error);
    return null;
  }
};
