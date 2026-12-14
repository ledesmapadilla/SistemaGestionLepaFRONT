import authFetch from "./authFetch";
import { API } from "./api";

// Uso de Vercel (30 días) y tamaño de las bases. Solo Nacho.
export const obtenerUsoVercel = async () => {
  try {
    return await authFetch(API.usoVercel);
  } catch (error) {
    console.error("Error al obtener el uso de Vercel:", error);
    return null;
  }
};
