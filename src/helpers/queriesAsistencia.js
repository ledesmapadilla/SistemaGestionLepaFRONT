import authFetch from "./authFetch";
import { API } from "./api";

const URL = API.asistencia;

export const listarAsistencia = async (anio, mes) => {
  try {
    const params = anio !== undefined && mes !== undefined ? `?anio=${anio}&mes=${mes}` : "";
    return await authFetch(`${URL}${params}`);
  } catch (error) {
    console.error("Error al listar asistencia:", error);
    return null;
  }
};

// Solo las lecturas de horómetro de toda la historia (fecha + máquina +
// horómetro), con la misma forma que listarAsistencia pero mucho más liviano.
export const listarHorometrosAsistencia = async () => {
  try {
    return await authFetch(`${URL}?soloHorometros=true`);
  } catch (error) {
    console.error("Error al listar horómetros de asistencia:", error);
    return null;
  }
};

// Solo los registros con "Compensar" activado, de toda la historia (fecha +
// personal + entra/sale + observaciones). Alimenta "Horas compensadas".
export const listarCompensadasAsistencia = async () => {
  try {
    return await authFetch(`${URL}?soloCompensar=true`);
  } catch (error) {
    console.error("Error al listar horas compensadas:", error);
    return null;
  }
};

// Días con obra "Vacaciones" hasta el fin de `anio`, años anteriores incluidos:
// [{ fecha, personal, observaciones }]. Alimenta los días tomados y lo
// pendiente que arrastra la página de Vacaciones.
export const listarVacacionesAsistencia = async (anio) => {
  try {
    return await authFetch(`${URL}?soloVacaciones=true&anio=${anio}`);
  } catch (error) {
    console.error("Error al listar vacaciones de asistencia:", error);
    return null;
  }
};

// Todo lo que necesita la pantalla de Asistencia (personal, máquinas, obras,
// services y el mes) en un solo pedido, para no pagar varios arranques en frío.
export const listarDatosAsistencia = async (anio, mes) => {
  try {
    const params = anio !== undefined && mes !== undefined ? `?anio=${anio}&mes=${mes}` : "";
    return await authFetch(`${URL}/pantalla${params}`);
  } catch (error) {
    console.error("Error al listar los datos de asistencia:", error);
    return null;
  }
};

export const obtenerAsistenciaPorFecha = async (fecha) => {
  try {
    return await authFetch(`${URL}?fecha=${fecha}`);
  } catch (error) {
    console.error("Error al obtener asistencia:", error);
    return null;
  }
};

// Trae todas las asistencias entre dos fechas (inclusive) en un solo pedido.
export const listarAsistenciaRango = async (desde, hasta) => {
  try {
    return await authFetch(`${URL}?desde=${desde}&hasta=${hasta}`);
  } catch (error) {
    console.error("Error al listar asistencia por rango:", error);
    return null;
  }
};

export const guardarAsistencia = async (fecha, registros) => {
  try {
    return await authFetch(URL, {
      method: "POST",
      body: JSON.stringify({ fecha, registros }),
    });
  } catch (error) {
    console.error("Error al guardar asistencia:", error);
    return null;
  }
};

export const eliminarAsistenciaPorFecha = async (fecha) => {
  try {
    return await authFetch(`${URL}/fecha/${fecha}`, { method: "DELETE" });
  } catch (error) {
    console.error("Error al eliminar asistencia por fecha:", error);
    return null;
  }
};

export const eliminarPersonalDeAsistencias = async (nombre, desde) => {
  try {
    const params = new URLSearchParams({ nombre });
    if (desde) params.append("desde", desde);
    return await authFetch(`${URL}/personal?${params}`, { method: "DELETE" });
  } catch (error) {
    console.error("Error al eliminar personal de asistencias:", error);
    return null;
  }
};
