import { useState, useEffect, useMemo } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import { Button, Form, Table } from "react-bootstrap";
import Swal from "sweetalert2";
import XLSXStyle from "xlsx-js-style";
import { guardarAsistencia as guardarAsistenciaAPI } from "../../../../../helpers/queriesAsistencia.js";
import { difMinDia, minAusenteCompensado, minsAHHMM, colorDif, trabajaCincoDias, DIA_LIBRE_PAGO_DESDE } from "../../../../../helpers/jornadaUtils.js";
import { semanalVigente } from "../../../../../helpers/semanalUtils.js";
import { confirmarSaltoHorometro, saltoDe } from "../../../../../helpers/horometroAvisos.js";
import { ordenarPersonal } from "../../../../../helpers/ordenPersonal.js";
import AsyncButton from "../../../../shared/AsyncButton.jsx";

const MESES = [
  "Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio",
  "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre",
];

const diaKey = (anio, mes, dia) =>
  `${anio}-${String(mes + 1).padStart(2, "0")}-${String(dia).padStart(2, "0")}`;

const DiaAsistencia = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const st = location.state;
  const hoy = new Date();

  // Si no hay state (acceso directo a la URL), volver a la grilla
  useEffect(() => {
    if (!st) navigate("/personal/asistencia", { replace: true });
  }, [st, navigate]);

  const anio = st?.anio ?? hoy.getFullYear();
  const mes = st?.mes ?? hoy.getMonth();
  const dia = st?.dia ?? hoy.getDate();

  // Datos recibidos ya cargados desde la grilla — la página no hace ninguna
  // petición al abrir el día (antes refetcheaba todo y por eso demoraba).
  const listaPersonal = useMemo(() => st?.personal ?? [], [st]);
  const listaMaquinas = useMemo(() => st?.maquinas ?? [], [st]);
  const listaObras = useMemo(() => st?.obras ?? [], [st]);
  const listaServices = useMemo(() => st?.services ?? [], [st]);
  const registros = useMemo(() => st?.registros ?? {}, [st]);

  const [edits, setEdits] = useState(null);
  const [busquedaPersona, setBusquedaPersona] = useState("");

  const keyDia = diaKey(anio, mes, dia);
  const esSabado = new Date(anio, mes, dia).getDay() === 6;
  const esFinde = esSabado || new Date(anio, mes, dia).getDay() === 0;

  const filtrarPersonalParaDia = (key, lista) =>
    lista.filter((p) => {
      if (p.fechaAlta && p.fechaAlta > key) return false;
      if (p.activo === false) {
        if (!p.fechaDesactivado || p.fechaDesactivado <= key) return false;
      }
      return true;
    });

  const personalDelDia = useMemo(
    () => ordenarPersonal(filtrarPersonalParaDia(keyDia, listaPersonal), (p) => p?.nombre),
    [keyDia, listaPersonal]
  );

  // Días semanales de cada persona (último valor de semanal.cantJornales).
  // Los que trabajan 5 días tienen libres sábado y domingo.
  const cantJornalesPorNombre = useMemo(() => {
    const m = {};
    listaPersonal.forEach((p) => {
      // Vigente al día que se está viendo, no el último cargado.
      const vig = semanalVigente(p.semanal, keyDia);
      m[(p.nombre || "").trim().toLowerCase()] = vig ? Number(vig.cantJornales || 0) : 0;
    });
    return m;
  }, [listaPersonal, keyDia]);

  // Sábado y domingo son el día libre de quien trabaja 5 días: la fila está
  // habilitada y todo lo que trabaje se paga como extra (o va a compensar).
  const diaLibre = (nombre) =>
    esFinde && trabajaCincoDias(cantJornalesPorNombre[(nombre || "").trim().toLowerCase()]);
  // Días libres anteriores a DIA_LIBRE_PAGO_DESDE: quedan bloqueados como antes.
  const libreHabilitado = keyDia >= DIA_LIBRE_PAGO_DESDE;

  // Borrador inicial derivado de los datos cargados (sin efectos). Las ediciones
  // del usuario se guardan en `edits`; mientras no edite, se ve el inicial.
  const borradorInicial = useMemo(() => {
    // En su día libre la fila arranca sin horario: solo se paga si se carga.
    const libreDe = (p) =>
      esFinde && trabajaCincoDias(cantJornalesPorNombre[(p.nombre || "").trim().toLowerCase()]);
    const filaDePersonal = (p) => ({
      id: p._id, personal: p.nombre, maquina: "", obra: "", mediaFalta: false,
      ausente: false, remito: true, compensar: false, horometro: "",
      entra: libreDe(p) ? "" : p.nombre?.toLowerCase().includes("zamorano") ? "8:30" : "8:00",
      sale: libreDe(p) ? "" : esSabado ? "12:00" : "17:00", observaciones: "",
    });

    const cachedRows = registros[keyDia];
    let filas = cachedRows?.length
      ? cachedRows
      : personalDelDia.map(filaDePersonal);

    const nombresPermitidos = new Set(listaPersonal.map((p) => p.nombre.trim().toLowerCase()));
    filas = filas.filter((f) => !f.personal || f.personalLibre || nombresPermitidos.has(f.personal.trim().toLowerCase()));

    const vistos = new Set();
    const filasDedup = filas.filter((f) => {
      const nombre = f.personal?.trim().toLowerCase();
      if (!nombre || vistos.has(nombre)) return false;
      vistos.add(nombre);
      return true;
    });

    const faltantes = personalDelDia
      .filter((p) => !vistos.has(p.nombre.trim().toLowerCase()))
      .map(filaDePersonal);

    // Mismo orden que Gastos Semanales: Zamorano primero, alfabético, y Nacho y
    // Agustín al final. Se ordena acá y no al guardar, así las filas quedan
    // igual aunque el día se haya cargado en otro orden.
    return ordenarPersonal([...filasDedup, ...faltantes]).map((f) => ({ ...f }));
  }, [registros, personalDelDia, listaPersonal, keyDia, esSabado, esFinde, cantJornalesPorNombre]);

  const borrador = edits ?? borradorInicial;

  // Aplica una actualización funcional al borrador, partiendo del inicial si el
  // usuario aún no editó nada.
  const setBorrador = (updater) =>
    setEdits((prev) =>
      typeof updater === "function" ? updater(prev ?? borradorInicial) : updater
    );

  // Horómetro ya registrado por máquina hasta el día que se está cargando:
  // `max` valida que el valor no retroceda y `ultimo` (la lectura más reciente,
  // con su fecha) mide el salto. Hacen falta los dos: la asistencia que hay en
  // pantalla es solo la del mes, así que la última lectura puede venir de un
  // service viejo y el salto tiene que medirse contra su fecha real, no contra
  // el día anterior. Solo se miran fechas anteriores, para poder completar un
  // día viejo sin que lo bloquee un valor posterior más alto (mismo criterio
  // que el backend).
  const horometroPrevio = useMemo(() => {
    const mapa = {};
    const acumular = (nombre, valor, fecha) => {
      const val = Number(valor);
      if (!nombre || valor === "" || valor == null || isNaN(val) || val <= 0) return;
      const k = nombre.toLowerCase().trim();
      const previo = mapa[k] || { max: null, ultimo: null };
      if (previo.max == null || val > previo.max) previo.max = val;
      const masReciente =
        fecha &&
        (!previo.ultimo ||
          fecha > previo.ultimo.fecha ||
          (fecha === previo.ultimo.fecha && val > previo.ultimo.valor));
      if (masReciente) previo.ultimo = { valor: val, fecha };
      mapa[k] = previo;
    };
    Object.entries(registros).forEach(([fecha, filas]) => {
      if (fecha >= keyDia) return;
      filas.forEach((fila) => acumular(fila.maquina, fila.horometro, fecha));
    });
    listaServices.forEach((s) => {
      const fecha = s.fecha ? String(s.fecha).slice(0, 10) : null;
      if (fecha && fecha > keyDia) return;
      acumular(s.maquina?.maquina, s.horometro, fecha);
    });
    return mapa;
  }, [registros, listaServices, keyDia]);

  const previoDe = (maquina) => horometroPrevio[maquina.toLowerCase().trim()] || null;

  const volver = () => navigate("/personal/asistencia", { state: { anio, mes } });

  const guardar = async () => {
    // El horómetro no puede retroceder: vale para cualquier día, no solo para hoy.
    const invalidos = borrador.filter((fila) => {
      if (!fila.maquina || fila.horometro === "" || fila.horometro == null) return false;
      const max = previoDe(fila.maquina)?.max;
      return max != null && Number(fila.horometro) < max;
    });

    if (invalidos.length > 0) {
      const detalle = invalidos
        .map((f) => `${f.maquina}: mín ${Number(previoDe(f.maquina).max).toLocaleString("es-AR")} hs`)
        .join("\n");
      Swal.fire({
        icon: "warning",
        title: "Horómetro inválido",
        text: `El valor ingresado es menor al registrado:\n${detalle}`,
      });
      return;
    }

    // Más de 24 hs por día desde la última lectura: se avisa y se pide confirmar.
    const saltos = borrador
      .map((fila) =>
        fila.maquina
          ? saltoDe(fila.maquina, previoDe(fila.maquina)?.ultimo, fila.horometro, keyDia)
          : null
      )
      .filter(Boolean);
    if (!(await confirmarSaltoHorometro(saltos))) return;

    const vistosGuardar = new Set();
    const borradorDedup = borrador.filter((f) => {
      const nombre = f.personal?.trim().toLowerCase();
      if (!nombre || vistosGuardar.has(nombre)) return false;
      vistosGuardar.add(nombre);
      return true;
    });
    const respuesta = await guardarAsistenciaAPI(keyDia, borradorDedup);
    if (!respuesta?.ok) {
      // El backend revalida el horómetro contra todo el histórico (no solo los
      // días cargados en pantalla), así que su mensaje es el que hay que mostrar.
      const err = await respuesta?.json().catch(() => null);
      Swal.fire({
        icon: respuesta?.status === 400 ? "warning" : "error",
        title: respuesta?.status === 400 ? "Horómetro inválido" : "Error",
        text: err?.msg || "No se pudo guardar la asistencia",
      });
      return;
    }
    await Swal.fire({ icon: "success", title: "Guardado", text: "Asistencia guardada correctamente", timer: 1500, showConfirmButton: false });
    volver();
  };

  const actualizarCelda = (id, campo, valor) => {
    setBorrador((prev) => prev.map((r) => (r.id === id ? { ...r, [campo]: valor } : r)));
  };

  const exportarExcel = () => {
    const titulo = `Asistencia - ${dia} de ${MESES[mes]} ${anio}`;
    const fecha = `Fecha: ${new Date().toLocaleDateString("es-AR")}`;
    const headers = ["Personal", "Ausente", "Remito", "Entra", "Sale", "Compensar", "Máquina", "Horómetro", "Obra", "Observaciones"];
    const estCentro = { alignment: { horizontal: "center", vertical: "center" } };
    const estHeader = { font: { bold: true }, alignment: { horizontal: "center", vertical: "center" } };
    const estTitulo = { font: { bold: true, sz: 14 }, alignment: { horizontal: "left", vertical: "center" } };
    const estFecha = { alignment: { horizontal: "left", vertical: "center" } };

    const wb = XLSXStyle.utils.book_new();
    const ws = {};

    ws["A1"] = { v: titulo, t: "s", s: estTitulo };
    ws["A2"] = { v: fecha, t: "s", s: estFecha };

    const cols = "ABCDEFGHIJ";
    headers.forEach((h, i) => {
      ws[`${cols[i]}3`] = { v: h, t: "s", s: estHeader };
    });

    borrador.forEach((fila, rowIdx) => {
      const row = rowIdx + 4;
      const vals = [
        fila.personal,
        fila.ausente ? "Ausente" : "Presente",
        fila.remito ? "Sí" : "No",
        fila.entra,
        fila.sale,
        fila.compensar ? "Sí" : "No",
        fila.maquina,
        fila.horometro,
        fila.obra,
        fila.observaciones,
      ];
      vals.forEach((v, i) => {
        ws[`${cols[i]}${row}`] = { v: v ?? "", t: "s", s: estCentro };
      });
    });

    const lastRow = borrador.length + 3;
    ws["!ref"] = `A1:J${lastRow}`;
    ws["!cols"] = [{ wch: 22 }, { wch: 10 }, { wch: 8 }, { wch: 8 }, { wch: 8 }, { wch: 11 }, { wch: 18 }, { wch: 12 }, { wch: 22 }, { wch: 24 }];

    XLSXStyle.utils.book_append_sheet(wb, ws, "Asistencia");
    XLSXStyle.writeFile(wb, `Asistencia_${dia}_${MESES[mes]}_${anio}.xlsx`);
  };

  if (!st) return null;

  return (
    <div className="container mt-4">
      <div className="d-flex align-items-center justify-content-between mb-4">
        <h2 className="mb-0">{dia} de {MESES[mes]} {anio}</h2>
        <div className="d-flex align-items-center gap-2">
          <div style={{ position: "relative", width: 220 }}>
          <Form.Select
            size="sm"
            value={busquedaPersona}
            onChange={(e) => setBusquedaPersona(e.target.value)}
            style={busquedaPersona ? { backgroundImage: "none" } : {}}
          >
            <option value="">Todos</option>
            {personalDelDia.map((p) => (
              <option key={p._id} value={p.nombre}>{p.nombre}</option>
            ))}
          </Form.Select>
          {busquedaPersona && (
            <span onClick={() => setBusquedaPersona("")} style={{ position: "absolute", right: "10px", top: "50%", transform: "translateY(-50%)", cursor: "pointer", color: "#fff", fontSize: "14px", fontWeight: "900", zIndex: 5, userSelect: "none" }}>✕</span>
          )}
          </div>
          <AsyncButton variant="outline-success" onClick={guardar}>Guardar</AsyncButton>
          <Button variant="outline-light" onClick={exportarExcel}>Excel</Button>
          <Button variant="outline-success" onClick={volver}>Volver</Button>
        </div>
      </div>

      <div className="mb-2" style={{ fontSize: "0.82rem", marginLeft: 560 }}>
        <span style={{ color: "#dc3545", fontWeight: 600 }}>Dif. (+)</span>: resta hs
        {"  ·  "}
        <span style={{ color: "#198754", fontWeight: 600 }}>Dif. (−)</span>: suma hs
      </div>

      <div style={{ overflowX: "auto", overflowY: "auto", maxHeight: "65vh" }}>
        <Table striped bordered hover className="text-center align-middle mb-3">
          <thead className="table-dark" style={{ position: "sticky", top: 0, zIndex: 1 }}>
            <tr>
              <th style={{ width: 200 }}>Personal</th>
              <th style={{ width: 60 }}>Ausente</th>
              <th style={{ width: 60 }}>Remito</th>
              <th style={{ width: 100 }}>Entra</th>
              <th style={{ width: 100 }}>Sale</th>
              <th style={{ width: 80 }}>Dif.</th>
              <th style={{ width: 80 }}>Compensar</th>
              <th>Máquina</th>
              <th style={{ width: 120 }}>Horómetro</th>
              <th>Obra</th>
              <th style={{ width: 140 }}>Observaciones</th>
            </tr>
          </thead>
          <tbody>
            {borrador.filter((fila) =>
              !busquedaPersona || (fila.personal || "").toLowerCase().includes(busquedaPersona.toLowerCase())
            ).map((fila) => {
              const libre = diaLibre(fila.personal);
              const bloqueada = libre && !libreHabilitado;
              return (
              <tr
                key={fila.id}
                title={bloqueada ? "No trabaja sábados ni domingos" : libre ? "Día libre: las horas trabajadas son extra" : undefined}
                style={bloqueada ? { opacity: 0.5, filter: "grayscale(1)", pointerEvents: "none" } : undefined}
              >
                <td>
                  {fila.personalLibre ? (
                    <Form.Control
                      size="sm"
                      type="text"
                      value={fila.personal}
                      onChange={(e) => actualizarCelda(fila.id, "personal", e.target.value)}
                      placeholder="Nombre..."
                      autoFocus
                    />
                  ) : (
                    <Form.Select
                      size="sm"
                      value={fila.personal}
                      onChange={(e) => {
                        const val = e.target.value;
                        setBorrador((prev) => prev.map((r) =>
                          r.id === fila.id
                            ? { ...r, personal: val, remito: val.toLowerCase().includes("zamorano") ? true : r.remito }
                            : r
                        ));
                      }}
                    >
                      {fila.personal && !personalDelDia.some((p) => p.nombre === fila.personal) && (
                        <option value={fila.personal}>{fila.personal}</option>
                      )}
                      {personalDelDia.map((p) => (
                        <option key={p._id} value={p.nombre}>{p.nombre}</option>
                      ))}
                    </Form.Select>
                  )}
                </td>
                <td>
                  <div className="d-flex justify-content-center">
                    <input
                      type="radio"
                      checked={fila.ausente}
                      onChange={() => {}}
                      onClick={() => {
                        const nuevoValor = !fila.ausente;
                        setBorrador((prev) => prev.map((r) =>
                          r.id === fila.id
                            ? { ...r, ausente: nuevoValor, mediaFalta: nuevoValor ? false : r.mediaFalta }
                            : r
                        ));
                      }}
                      style={{ cursor: "pointer", accentColor: "#ff0000", width: 20, height: 20 }}
                    />
                  </div>
                </td>
                <td>
                  <div className="d-flex justify-content-center">
                    <input
                      type="radio"
                      checked={fila.remito}
                      onChange={() => {}}
                      onClick={() => actualizarCelda(fila.id, "remito", !fila.remito)}
                      style={{ cursor: "pointer", accentColor: "#198754", width: 16, height: 16 }}
                    />
                  </div>
                </td>
                <td>
                  <div className="d-flex align-items-center gap-1">
                    <Form.Control
                      size="sm"
                      type="text"
                      placeholder="hh:mm"
                      value={fila.entra}
                      onChange={(e) => actualizarCelda(fila.id, "entra", e.target.value)}
                      onKeyDown={(e) => { if (e.key === "Enter") e.target.blur(); }}
                      style={{ width: 80 }}
                    />
                    {fila.entra && (
                      <span
                        onClick={() => actualizarCelda(fila.id, "entra", "")}
                        style={{ cursor: "pointer", color: "#fff", fontSize: 14, fontWeight: 900, userSelect: "none" }}
                      >✕</span>
                    )}
                  </div>
                </td>
                <td>
                  <div className="d-flex align-items-center gap-1">
                    <Form.Control
                      size="sm"
                      type="text"
                      placeholder="hh:mm"
                      value={fila.sale}
                      onChange={(e) => actualizarCelda(fila.id, "sale", e.target.value)}
                      onKeyDown={(e) => { if (e.key === "Enter") e.target.blur(); }}
                      style={{ width: 80 }}
                    />
                    {fila.sale && (
                      <span
                        onClick={() => actualizarCelda(fila.id, "sale", "")}
                        style={{ cursor: "pointer", color: "#fff", fontSize: 14, fontWeight: 900, userSelect: "none" }}
                      >✕</span>
                    )}
                  </div>
                </td>
                <td>
                  {(() => {
                    // Ausente que compensa: va al banco la jornada completa.
                    const dif = fila.ausente && fila.compensar
                      ? minAusenteCompensado(
                          fila.personal,
                          new Date(anio, mes, dia),
                          cantJornalesPorNombre[(fila.personal || "").trim().toLowerCase()]
                        )
                      : difMinDia(fila.entra, fila.sale, esSabado, fila.personal, libre);
                    if (dif == null) return "-";
                    return (
                      <span style={{ fontWeight: 600, color: colorDif(dif) }}>
                        {minsAHHMM(dif)}
                      </span>
                    );
                  })()}
                </td>
                <td>
                  <div className="d-flex justify-content-center">
                    <input
                      type="radio"
                      checked={!!fila.compensar}
                      onChange={() => {}}
                      onClick={() => actualizarCelda(fila.id, "compensar", !fila.compensar)}
                      style={{ cursor: "pointer", accentColor: "#0d6efd", width: 16, height: 16 }}
                    />
                  </div>
                </td>
                <td>
                  <Form.Select
                    size="sm"
                    value={fila.maquina}
                    onChange={(e) => actualizarCelda(fila.id, "maquina", e.target.value)}
                  >
                    <option value="">-</option>
                    {listaMaquinas.map((m) => (
                      <option key={m._id} value={m.maquina}>{m.maquina}</option>
                    ))}
                  </Form.Select>
                </td>
                <td>
                  <Form.Control
                    size="sm"
                    type="number"
                    value={fila.horometro}
                    onChange={(e) => actualizarCelda(fila.id, "horometro", e.target.value)}
                  />
                </td>
                <td>
                  <Form.Select
                    size="sm"
                    value={fila.obra}
                    onChange={(e) => {
                      const val = e.target.value;
                      setBorrador((prev) => prev.map((r) =>
                        r.id === fila.id
                          ? { ...r, obra: val, remito: val === "Taller" || val === "Vacaciones" || val === "" }
                          : r
                      ));
                    }}
                  >
                    <option value="">-</option>
                    <option value="Otras">Otras</option>
                    <option value="Taller">Taller</option>
                    <option value="Vacaciones">Vacaciones</option>
                    {listaObras.filter((o) => o.estado === "En curso").map((o) => (
                      <option key={o._id} value={o.nombreobra}>{o.nombreobra}</option>
                    ))}
                  </Form.Select>
                </td>
                <td>
                  <Form.Control
                    size="sm"
                    type="text"
                    value={fila.observaciones}
                    onChange={(e) => actualizarCelda(fila.id, "observaciones", e.target.value)}
                  />
                </td>
              </tr>
              );
            })}
          </tbody>
        </Table>

        <div className="d-flex justify-content-end gap-2 mb-2">
          <Button variant="outline-secondary" onClick={volver}>Cerrar</Button>
        </div>
      </div>
    </div>
  );
};

export default DiaAsistencia;
