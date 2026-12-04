// Fecha y hora en que se guardó una lista de precios. Las listas se guardan
// solas cada vez que cambia un dato del cálculo, así que la hora importa.
export const fechaHoraLista = (fecha) =>
  new Date(fecha).toLocaleString("es-AR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
