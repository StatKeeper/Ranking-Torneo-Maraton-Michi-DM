const NOMBRES_MES = {
  "01": "Enero", "02": "Febrero", "03": "Marzo", "04": "Abril",
  "05": "Mayo", "06": "Junio", "07": "Julio", "08": "Agosto",
  "09": "Septiembre", "10": "Octubre", "11": "Noviembre", "12": "Diciembre"
};

const PUNTOS_GP_TABLA = {
  1: 100, 2: 85, 3: 75, 4: 65, 5: 55,
  6: 45,  7: 40, 8: 35, 9: 30, 10: 25
};

function esPartidaPuntuableLiga(partida) {
  if (!partida) return false;
  if (partida.puntuaLiga === false || partida.soloHistorial === true) return false;
  return true;
}

async function cargarDatos() {
  const CLAVE_RESPALDO = "michi_dm_respaldo_datos_v1";
  const vacio = {
    equivalencias: [],
    civEquivalencias: [],
    partidas: [],
    jugadoresInfo: [],
    jornadasImagenes: [],
    cuadroHonor: [],
    ajustesManualesTiers: {}
  };

  try {
    const resp = await fetch(`data/data.json?t=${Date.now()}`, { cache: "no-store" });
    if (!resp.ok) throw new Error(`Error al cargar data.json (HTTP ${resp.status})`);
    const data = await resp.json();

    if (data && (Array.isArray(data.partidas) || Array.isArray(data.cuadroHonor))) {
      try {
        localStorage.setItem(CLAVE_RESPALDO, JSON.stringify(data));
      } catch (_) {}
      return {
        ...vacio,
        ...data,
        ajustesManualesTiers: data.ajustesManualesTiers || {}
      };
    }
    throw new Error("Estructura de data.json incompleta");
  } catch (e) {
    console.warn("Fallo al cargar data.json, intentando respaldo local:", e);
    try {
      const respaldo = localStorage.getItem(CLAVE_RESPALDO);
      if (respaldo) {
        const parsed = JSON.parse(respaldo);
        return {
          ...vacio,
          ...parsed,
          ajustesManualesTiers: parsed.ajustesManualesTiers || {}
        };
      }
    } catch (_) {}
    return vacio;
  }
}

function resolverNombreOficial(nombre, equivalencias = []) {
  if (!nombre) return "";
  const match = equivalencias.find(e => e.antiguo.toLowerCase() === nombre.trim().toLowerCase());
  return match ? match.oficial : nombre.trim();
}

function resolverCivOficial(civ, civEquivalencias = []) {
  if (!civ) return "";
  const civTrim = civ.trim();

  // Función auxiliar para normalizar texto (remueve tildes y pasa a minúsculas para comparar con seguridad)
  const normalizar = (str) => str.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

  // 1. Buscar si existe un mapeo manual en la administración (ej: "indostaníes" -> "Indostanos", o correcciones de tipeo)
  const match = civEquivalencias.find(e => normalizar(e.antiguo) === normalizar(civTrim));
  if (match) return match.oficial;

  // 2. Si no está en el panel de administración, aplicar formato estándar automático:
  return civTrim.charAt(0).toUpperCase() + civTrim.slice(1);
}

function numeroDeJornada(str) {
  if (!str) return 0;
  const m = str.match(/\d+/);
  return m ? parseInt(m[0], 10) : 0;
}

function claveOrden(p) {
  const anio = parseInt(p.anio, 10) || 0;
  const mes = parseInt(p.mes, 10) || 0;
  const jor = numeroDeJornada(p.jornada);
  const part = parseInt(p.numeroPartida, 10) || 0;
  return anio * 1000000 + mes * 10000 + jor * 100 + part;
}

function etiquetaPartida(p) {
  return `${p.jornada} · Partida ${p.numeroPartida}`;
}

function formatearDuracion(seg) {
  if (!seg) return "00:00:00";
  const h = Math.floor(seg / 3600);
  const m = Math.floor((seg % 3600) / 60);
  const s = seg % 60;
  return [h, m, s].map(v => String(v).padStart(2, "0")).join(":");
}

function claveJornada(anio, mes, jornada) {
  return `${anio}-${String(mes).padStart(2, "0")}-${(jornada || "").replace(/\s+/g, "").toLowerCase()}`;
}

function sugerirNombresImagenes(anio, mes, jornada) {
  const numJor = numeroDeJornada(jornada);
  const jorFormatted = numJor > 0 ? `fecha${String(numJor).padStart(2, "0")}` : (jornada || "").replace(/\s+/g, "").toLowerCase();
  const mesFormatted = String(mes).padStart(2, "0");
  return {
    evaluacion: `imagenes/candidatos_${anio}-${mesFormatted}_${jorFormatted}.png`,
    galardon: `imagenes/galardon_${anio}-${mesFormatted}_${jorFormatted}.png`
  };
}

function listaDeNombresOficiales(partidas, equivalencias) {
  const nombres = new Set();
  partidas.forEach(p => {
    (p.jugadores || []).forEach(j => {
      nombres.add(resolverNombreOficial(j.nombre, equivalencias));
    });
  });
  return [...nombres].sort();
}

function calcularEstadisticasJugadores(partidas, equivalencias) {
  const stats = {};
  const conteoPorJornada = {};
  const puntuables = partidas.filter(esPartidaPuntuableLiga);
  const ordenadas = [...puntuables].sort((a, b) => claveOrden(a) - claveOrden(b));

  ordenadas.forEach(p => {
    const claveJor = claveJornada(p.anio, p.mes, p.jornada);
    if (!conteoPorJornada[claveJor]) conteoPorJornada[claveJor] = {};

    (p.jugadores || []).forEach(j => {
      const nombre = resolverNombreOficial(j.nombre, equivalencias);
      if (!stats[nombre]) {
        stats[nombre] = {
          nombre, puntos: 0, partidas: 0, victorias: 0, derrotas: 0,
          segundosTotales: 0, unidadesAsesinadas: 0, edificiosArrasados: 0, civs: {}
        };
      }

      conteoPorJornada[claveJor][nombre] = (conteoPorJornada[claveJor][nombre] || 0) + 1;
      if (conteoPorJornada[claveJor][nombre] > 3) return;

      const st = stats[nombre];
      st.partidas++;
      let ptsPartida = 0;

      if (j.resultado === "victoria") {
        st.victorias++;
        ptsPartida += 3;
      } else {
        st.derrotas++;
      }

      (j.bonos || []).forEach(() => { ptsPartida += 1; });
      st.puntos += ptsPartida;
      st.segundosTotales += p.duracionSeg || 0;
      st.unidadesAsesinadas += j.unidadesAsesinadas || 0;
      st.edificiosArrasados += j.edificiosArrasados || 0;

      if (j.civ) {
        if (!st.civs[j.civ]) st.civs[j.civ] = { jugadas: 0, victorias: 0 };
        st.civs[j.civ].jugadas++;
        if (j.resultado === "victoria") st.civs[j.civ].victorias++;
      }
    });
  });

  return stats;
}

function calcularVarPorPartida(partidas, equivalencias) {
  const varsPorPartida = {};
  const mapJugadores = {};
  const ultimasVictorias = {};
  const conteoPorJornada = {};
  let mesActualId = null;

  const ordenadas = [...partidas].sort((a, b) => claveOrden(a) - claveOrden(b));

  ordenadas.forEach((p, idxPartidaGlobal) => {
    const claveMes = `${p.anio}-${String(p.mes).padStart(2, "0")}`;
    if (claveMes !== mesActualId) {
      mesActualId = claveMes;
      Object.keys(mapJugadores).forEach(k => delete mapJugadores[k]);
      Object.keys(ultimasVictorias).forEach(k => delete ultimasVictorias[k]);
    }

    const claveJor = claveJornada(p.anio, p.mes, p.jornada);
    if (!conteoPorJornada[claveJor]) conteoPorJornada[claveJor] = {};
    const numJor = numeroDeJornada(p.jornada);

    const listaPrevia = Object.values(mapJugadores).sort((a, b) => b.puntos - a.puntos || b.victorias - a.victorias);
    const posPreviaMap = {};
    listaPrevia.forEach((item, index) => {
      posPreviaMap[item.nombre] = index + 1;
    });

    varsPorPartida[p.id] = {};
    const jugadoresEnPartida = (p.jugadores || []).map(j => {
      const nombre = resolverNombreOficial(j.nombre, equivalencias);
      conteoPorJornada[claveJor][nombre] = (conteoPorJornada[claveJor][nombre] || 0) + 1;
      return { j, nombre, numPartidaEnJornada: conteoPorJornada[claveJor][nombre] };
    });

    const esPrimeraPartidaMes = idxPartidaGlobal === 0 || !ordenadas.slice(0, idxPartidaGlobal).some(prev => `${prev.anio}-${String(prev.mes).padStart(2, "0")}` === claveMes);
    const sumaEnLiga = esPartidaPuntuableLiga(p);

    let totalJugadoresPrevios = Object.keys(mapJugadores).length;

    jugadoresEnPartida.forEach(({ j, nombre, numPartidaEnJornada }) => {
      const esNuevoEnMes = !mapJugadores[nombre];
      if (esNuevoEnMes) {
        totalJugadoresPrevios++;
        mapJugadores[nombre] = {
          nombre,
          puntos: 0,
          partidas: 0,
          victorias: 0,
          posicionReferenciaAnterior: totalJugadoresPrevios
        };
      }
      const f = mapJugadores[nombre];

      let posPrevia;
      if (esNuevoEnMes) {
        posPrevia = f.posicionReferenciaAnterior;
      } else {
        posPrevia = posPreviaMap[nombre] || 1;
      }

      if (sumaEnLiga && numPartidaEnJornada <= 3) {
        f.partidas++;
        let gano = j.resultado === "victoria";
        let pts = gano ? 3 : 0;
        (j.bonos || []).forEach(() => pts += 1);
        if (gano && ultimasVictorias[nombre]) pts += 1;
        if (gano && numJor >= 6 && posPrevia >= 6) pts += 1;
        if (gano && p.duracionSeg && p.duracionSeg < 3600) pts += 1;
        f.puntos += pts;
        if (gano) { f.victorias++; ultimasVictorias[nombre] = true; }
        else { ultimasVictorias[nombre] = false; }
      }

      const listaActual = Object.values(mapJugadores).sort((a, b) => b.puntos - a.puntos || b.victorias - a.victorias);
      const posActual = listaActual.findIndex(item => item.nombre === nombre) + 1;

      const varCalculada = esPrimeraPartidaMes ? 0 : (posPrevia - posActual);

      varsPorPartida[p.id][nombre] = varCalculada;
    });
  });

  return varsPorPartida;
}

function calcularTablaClasificacion(partidas, equivalencias, anio, mes, hastaJornada = null, hastaPartida = null) {
  const filtradas = partidas.filter(p => p.anio == anio && String(p.mes).padStart(2, "0") === mes);
  if (filtradas.length === 0) return { filas: [], jornadaMostrada: "", ultimaPartida: null };

  const ordenadas = [...filtradas].sort((a, b) => claveOrden(a) - claveOrden(b));

  let limiteIdx = ordenadas.length;
  if (hastaJornada) {
    const numHastaJor = numeroDeJornada(hastaJornada);
    const numHastaPart = hastaPartida ? parseInt(hastaPartida, 10) : null;

    limiteIdx = ordenadas.findIndex(p => {
      const jorActual = numeroDeJornada(p.jornada);
      const partActual = parseInt(p.numeroPartida, 10) || 0;

      if (jorActual > numHastaJor) return true;
      if (jorActual === numHastaJor && numHastaPart !== null && partActual > numHastaPart) return true;
      return false;
    });

    if (limiteIdx === -1) limiteIdx = ordenadas.length;
  }

  const acumuladas = ordenadas.slice(0, limiteIdx);
  if (acumuladas.length === 0) return { filas: [], jornadaMostrada: "", ultimaPartida: null };

  const mapJugadores = {};
  const ultimasVictorias = {};
  const conteoPorJornada = {};

  acumuladas.forEach((p, idxAcumulada) => {
    const claveJor = claveJornada(p.anio, p.mes, p.jornada);
    if (!conteoPorJornada[claveJor]) conteoPorJornada[claveJor] = {};
    const numJor = numeroDeJornada(p.jornada);
    const sumaEnLiga = esPartidaPuntuableLiga(p);

    const listaPrevia = Object.values(mapJugadores).sort((a, b) => b.puntos - a.puntos || b.victorias - a.victorias);
    const posPreviaMap = {};
    listaPrevia.forEach((item, index) => { posPreviaMap[item.nombre] = index + 1; });

    if (sumaEnLiga) {
      Object.keys(mapJugadores).forEach(nombre => {
        const f = mapJugadores[nombre];
        if (f.conteoRacha && f.conteoRacha > 0) {
          f.ultimoSuceso = `Sin participación (Rch <span style="color:#2563eb; font-weight:700;">x${f.conteoRacha}</span>)`;
        } else {
          f.ultimoSuceso = "Sin participación";
        }
      });
    }

    const jugadoresEnPartida = (p.jugadores || []).map(j => {
      const nombre = resolverNombreOficial(j.nombre, equivalencias);
      conteoPorJornada[claveJor][nombre] = (conteoPorJornada[claveJor][nombre] || 0) + 1;
      return { j, nombre, numPartidaEnJornada: conteoPorJornada[claveJor][nombre] };
    });

    let totalJugadoresPrevios = Object.keys(mapJugadores).length;

    jugadoresEnPartida.forEach(({ j, nombre, numPartidaEnJornada }) => {
      const esNuevoEnMes = !mapJugadores[nombre];
      if (esNuevoEnMes) {
        totalJugadoresPrevios++;
        mapJugadores[nombre] = {
          nombre, puntos: 0, partidas: 0, victorias: 0,
          ultimoSuceso: "Sin participación", vd: "0",
          bonos: { E: 0, R: 0, M: 0, O: 0, S: 0, Rch: 0, MG: 0, RLP: 0 },
          tb: 0, variacion: 0,
          conteoRacha: 0,
          posicionReferenciaAnterior: totalJugadoresPrevios
        };
      }

      if (!sumaEnLiga) return;

      const f = mapJugadores[nombre];
      let posPrevia;
      if (esNuevoEnMes) {
        posPrevia = f.posicionReferenciaAnterior;
      } else {
        posPrevia = posPreviaMap[nombre] || 1;
      }

      if (numPartidaEnJornada > 3) {
        f.ultimoSuceso = "Partida inválida (+3 en la jornada)";
        return;
      }

      f.partidas++;
      let gano = j.resultado === "victoria";
      let puntosEstaPartida = 0;
      const listaSucesos = [gano ? "Victoria" : "Derrota"];

      if (gano) { f.victorias++; f.vd = "1"; puntosEstaPartida += 3; }
      else {
        f.vd = "0";
        f.conteoRacha = 0;
      }

      (j.bonos || []).forEach(b => {
        if (f.bonos[b] !== undefined) {
          f.bonos[b]++; f.tb++; puntosEstaPartida += 1; listaSucesos.push(b);
        }
      });

      if (gano && ultimasVictorias[nombre]) {
        f.bonos.Rch++;
        f.tb++;
        puntosEstaPartida += 1;
        f.conteoRacha = (f.conteoRacha || 1) + 1;

        listaSucesos.push(`Rch <span style="color:#2563eb; font-weight:700;">x${f.conteoRacha}</span>`);
      } else if (gano) {
        f.conteoRacha = 1;
      }

      if (gano && numJor >= 6 && posPrevia >= 6) {
        let rivalesEnTop5 = jugadoresEnPartida.filter(o =>
          o.nombre !== nombre && o.j.equipo !== j.equipo && (posPreviaMap[o.nombre] || 11) <= 5
        );
        if (rivalesEnTop5.length > 0) {
          let etiquetaMg = posPrevia <= 10 ? "MG1" : posPrevia <= 15 ? "MG2" : "MG3";
          let ptsMg = posPrevia <= 10 ? 1 : posPrevia <= 15 ? 2 : 3;
          f.bonos.MG++; f.tb++; puntosEstaPartida += ptsMg; listaSucesos.push(etiquetaMg);
        }
      }

      if (gano && p.duracionSeg && p.duracionSeg < 3600) {
        let etiquetaRlp = posPrevia <= 10 ? "RLP1" : posPrevia <= 15 ? "RLP2" : "RLP3";
        let ptsRlp = posPrevia <= 10 ? 1 : posPrevia <= 15 ? 2 : 3;
        f.bonos.RLP++; f.tb++; puntosEstaPartida += ptsRlp; listaSucesos.push(etiquetaRlp);
      }

      f.puntos += puntosEstaPartida;
      ultimasVictorias[nombre] = gano;
      f.ultimoSuceso = `${listaSucesos.join(" + ")} (+${puntosEstaPartida} pts)`;
    });

    const listaActual = Object.values(mapJugadores).sort((a, b) => b.puntos - a.puntos || b.victorias - a.victorias);
    const esPrimeraPartidaMes = idxAcumulada === 0;

    listaActual.forEach((item, index) => {
      const posActual = index + 1;
      const posAnt = posPreviaMap[item.nombre] || item.posicionReferenciaAnterior || posActual;
      item.variacion = esPrimeraPartidaMes ? 0 : (posAnt - posActual);
    });
  });

  const filas = Object.values(mapJugadores).sort((a, b) => b.puntos - a.puntos || b.victorias - a.victorias);
  const ultimaPartida = acumuladas[acumuladas.length - 1];

  return { filas, jornadaMostrada: ultimaPartida ? ultimaPartida.jornada : "", ultimaPartida };
}

const CIERRES_MENSUALES_GP = {
  2026: {
    "01": [
      { nombre: "KFICHO", puntosGP: 100 },
      { nombre: "Bio Tine", puntosGP: 85 },
      { nombre: "Juliano", puntosGP: 75 },
      { nombre: "Euphory", puntosGP: 65 },
      { nombre: "Blitzkrieg Romm", puntosGP: 55 },
      { nombre: "Gerard", puntosGP: 45 },
      { nombre: "Ggindu", puntosGP: 40 },
      { nombre: "RedMESC", puntosGP: 35 },
      { nombre: "WaG", puntosGP: 30 },
      { nombre: "Renjifo", puntosGP: 25 },
      { nombre: "Elraf", puntosGP: 10 },
      { nombre: "Ustukhuddus", puntosGP: 10 },
      { nombre: "Ecbert", puntosGP: 10 },
      { nombre: "Persie", puntosGP: 10 },
      { nombre: "Diego leal", puntosGP: 10 },
      { nombre: "ErikThaBarbaro", puntosGP: 10 }
    ],
    "02": [
      { nombre: "Bio Tine", puntosGP: 100 },
      { nombre: "Kficho", puntosGP: 85 },
      { nombre: "Elraf", puntosGP: 75 },
      { nombre: "Gerard", puntosGP: 65 },
      { nombre: "Renjifo", puntosGP: 55 },
      { nombre: "Diego Leal", puntosGP: 45 },
      { nombre: "Persie", puntosGP: 40 },
      { nombre: "Euphory", puntosGP: 35 },
      { nombre: "Juliano", puntosGP: 30 },
      { nombre: "Ggindu", puntosGP: 25 },
      { nombre: "B. Rommel", puntosGP: 10 },
      { nombre: "RedMESC", puntosGP: 10 },
      { nombre: "Saul Goodman", puntosGP: 10 },
      { nombre: "JB", puntosGP: 10 },
      { nombre: "Levi", puntosGP: 10 },
      { nombre: "Falco Lombardi", puntosGP: 10 },
      { nombre: "Erik Bárbaro", puntosGP: 10 },
      { nombre: "Hipoflash", puntosGP: 10 },
      { nombre: "Wag", puntosGP: 10 },
      { nombre: "Mald. Futre", puntosGP: 10 },
      { nombre: "Ecbert", puntosGP: 10 }
    ]
  }
};

function calcularGrandPrixAnual(partidas, equivalencias, anio) {
  const partidasPuntuables = partidas.filter(esPartidaPuntuableLiga);
  const mesesDePartidas = partidasPuntuables
    .filter(p => p.anio == anio)
    .map(p => String(p.mes).padStart(2, "0"));

  const cierresAnio = CIERRES_MENSUALES_GP[anio] || CIERRES_MENSUALES_GP[String(anio)] || {};
  const mesesDeCierre = Object.keys(cierresAnio).map(m => String(m).padStart(2, "0"));

  const mesesDelAnio = [...new Set([...mesesDePartidas, ...mesesDeCierre])].sort();

  if (mesesDelAnio.length === 0) return { meses: [], rankingGP: [] };

  const datosJugadores = {};
  let rankingMesAnteriorMap = {};

  mesesDelAnio.forEach((m) => {
    const rankingMesActualMap = {};
    const cierreMes = cierresAnio[m] || cierresAnio[String(Number(m))];

    if (Array.isArray(cierreMes) && cierreMes.length > 0) {
      cierreMes.forEach((entrada, index) => {
        const nombre = resolverNombreOficial(entrada.nombre, equivalencias);
        const ptsGP = Number(entrada.puntosGP) || 0;
        rankingMesActualMap[nombre] = index + 1;

        if (!datosJugadores[nombre]) {
          datosJugadores[nombre] = {
            nombre,
            puntosPorMes: {},
            total: 0,
            posPrev: null,
            posAct: null,
            variacion: 0
          };
        }

        datosJugadores[nombre].puntosPorMes[m] = (datosJugadores[nombre].puntosPorMes[m] || 0) + ptsGP;
        datosJugadores[nombre].total += ptsGP;
      });
    } else {
      const { filas } = calcularTablaClasificacion(partidasPuntuables, equivalencias, anio, m, null, null);

      filas.forEach((f, index) => {
        const posFinal = index + 1;
        const nombre = f.nombre;
        rankingMesActualMap[nombre] = posFinal;

        let ptsGP = 0;
        if (f.partidas >= 1) {
          ptsGP = PUNTOS_GP_TABLA[posFinal] || 10;
        }

        if (!datosJugadores[nombre]) {
          datosJugadores[nombre] = {
            nombre,
            puntosPorMes: {},
            total: 0,
            posPrev: null,
            posAct: null,
            variacion: 0
          };
        }

        datosJugadores[nombre].puntosPorMes[m] = ptsGP;
        datosJugadores[nombre].total += ptsGP;
      });
    }

    rankingMesAnteriorMap = rankingMesActualMap;
  });

  const rankingGP = Object.values(datosJugadores).sort((a, b) => b.total - a.total);

  rankingGP.forEach((item, index) => {
    const posActual = index + 1;
    item.posAct = posActual;

    const posAnt = rankingMesAnteriorMap[item.nombre] || posActual;
    item.variacion = posAnt - posActual;
  });

  return { meses: mesesDelAnio, rankingGP };
}

function obtenerClaseCeldaGrandPrix(puntosMes) {
  const pts = Number(puntosMes) || 0;
  if (pts === 100) return "gp-celda gp-pts-100";
  if (pts === 85)  return "gp-celda gp-pts-85";
  if (pts === 75)  return "gp-celda gp-pts-75";
  if (pts === 65 || pts === 55) return "gp-celda gp-pts-65";
  if (pts >= 25 && pts <= 45) return "gp-celda gp-pts-45";
  return "";
}

function compararJugadores(nombres, partidas, equivalencias) {
  const statsG = calcularEstadisticasJugadores(partidas, equivalencias);
  return nombres.map(n => statsG[n] || {
    nombre: n, puntos: 0, partidas: 0, victorias: 0, derrotas: 0,
    segundosTotales: 0, unidadesAsesinadas: 0, edificiosArrasados: 0, civs: {}
  });
}

function calcularSinergia(nombres, partidas, equivalencias) {
  let partidasJuntos = 0, victorias = 0, derrotas = 0;
  const partidasPuntuables = partidas.filter(esPartidaPuntuableLiga);

  partidasPuntuables.forEach(p => {
    const jugMap = {};
    (p.jugadores || []).forEach(j => {
      const nombreOf = resolverNombreOficial(j.nombre, equivalencias);
      if (nombres.includes(nombreOf)) {
        jugMap[nombreOf] = j;
      }
    });

    if (Object.keys(jugMap).length === nombres.length) {
      const primerEquipo = jugMap[nombres[0]].equipo;
      const todosMismoEquipo = nombres.every(n => jugMap[n].equipo === primerEquipo);

      if (todosMismoEquipo) {
        partidasJuntos++;
        if (jugMap[nombres[0]].resultado === "victoria") victorias++;
        else derrotas++;
      }
    }
  });

  const efectividad = partidasJuntos > 0 ? Math.round((victorias / partidasJuntos) * 100) : 0;
  return { partidasJuntos, victorias, derrotas, efectividad };
}

function calcularCompanerosYRivales(nombreJugador, partidas, equivalencias) {
  const aliados = {};
  const adversarios = {};
  const conteoPorJornada = {};
  const partidasPuntuables = partidas.filter(esPartidaPuntuableLiga);
  const ordenadas = [...partidasPuntuables].sort((a, b) => claveOrden(a) - claveOrden(b));

  ordenadas.forEach(p => {
    const claveJor = claveJornada(p.anio, p.mes, p.jornada);
    if (!conteoPorJornada[claveJor]) conteoPorJornada[claveJor] = {};

    const jugadoresValidos = [];
    (p.jugadores || []).forEach(j => {
      const nombreOf = resolverNombreOficial(j.nombre, equivalencias);
      conteoPorJornada[claveJor][nombreOf] = (conteoPorJornada[claveJor][nombreOf] || 0) + 1;
      if (conteoPorJornada[claveJor][nombreOf] <= 3) {
        jugadoresValidos.push({ ...j, nombreOf });
      }
    });

    const objetivo = jugadoresValidos.find(j => j.nombreOf === nombreJugador);
    if (!objetivo) return;

    const ganoElObjetivo = objetivo.resultado === "victoria";

    jugadoresValidos.forEach(j => {
      if (j.nombreOf === nombreJugador) return;
      const esAliado = j.equipo && objetivo.equipo && j.equipo === objetivo.equipo;

      if (esAliado) {
        if (!aliados[j.nombreOf]) aliados[j.nombreOf] = { partidas: 0, victorias: 0 };
        aliados[j.nombreOf].partidas++;
        if (ganoElObjetivo) aliados[j.nombreOf].victorias++;
      } else {
        if (!adversarios[j.nombreOf]) adversarios[j.nombreOf] = { partidas: 0, victorias: 0 };
        adversarios[j.nombreOf].partidas++;
        if (ganoElObjetivo) adversarios[j.nombreOf].victorias++;
      }
    });
  });

  const listaAliados = Object.entries(aliados).map(([nombre, st]) => ({
    nombre,
    partidas: st.partidas,
    wr: st.partidas > 0 ? Math.round((st.victorias / st.partidas) * 100) : 0
  })).sort((a, b) => b.partidas - a.partidas || b.wr - a.wr);

  const listaAdversarios = Object.entries(adversarios).map(([nombre, st]) => ({
    nombre,
    partidas: st.partidas,
    wr: st.partidas > 0 ? Math.round((st.victorias / st.partidas) * 100) : 0
  })).sort((a, b) => b.partidas - a.partidas || b.wr - a.wr);

  return { aliados: listaAliados, adversarios: listaAdversarios };
}

function descargarElementoComoImagen(elemento, nombreArchivo = "captura.png", colorFondo = "#f8f6f0") {
  if (typeof html2canvas === "undefined") {
    alert("La librería de descarga de imagen no se pudo cargar.");
    return Promise.reject("html2canvas no disponible");
  }
  return html2canvas(elemento, {
    backgroundColor: colorFondo,
    scale: 2,
    useCORS: true,
    windowWidth: elemento.scrollWidth + 100,
    scrollX: 0,
    scrollY: 0
  }).then(canvas => {
    const enlace = document.createElement("a");
    enlace.download = nombreArchivo;
    enlace.href = canvas.toDataURL("image/png");
    enlace.click();
  });
}

function claveHonor(anio, mes, jornada) {
  return `${anio}-${String(mes).padStart(2, "0")}-${(jornada || "").replace(/\s+/g, "").toLowerCase()}`;
}

/* ---------- Opción 3: ELO por equipos + 1v1 en Tiers, Overrides y Cara a Cara ---------- */

const CONFIG_TIERS_ELO = {
  eloInicial: 1200,
  kFactor: 24,      // Peso para partidas de equipos (Liga, 2v2, 3v3, 4v4)
  kFactor1v1: 32,   // Peso mayor para duelos directos 1v1 (solo Tiers y H2H)
  umbrales: [
    { tier: "S+ Leitis",   minElo: 1600, minPartidas: 10 },
    { tier: "S Boyardo",   minElo: 1480, minPartidas: 6 },
    { tier: "A+ Paladín",  minElo: 1360, minPartidas: 4 },
    { tier: "A Centurión", minElo: 1250, minPartidas: 1 }
  ],
  tierBase: "B+ Campeón"
};

function esPartida1v1(partida) {
  if (!partida) return false;
  const formato = String(
    partida.formato || partida.modalidad || partida.tipo || partida.categoria || ""
  ).toLowerCase().trim();
  return formato === "1v1" || formato === "uno vs uno" || formato.includes("1v1");
}

function esPartidaValidaParaTiers(partida) {
  return Boolean(partida && Array.isArray(partida.jugadores) && partida.jugadores.length >= 2);
}

function obtenerTierPorElo(elo, partidasJugadas = 0) {
  for (const regla of CONFIG_TIERS_ELO.umbrales) {
    if (elo >= regla.minElo && partidasJugadas >= regla.minPartidas) {
      return regla.tier;
    }
  }
  return CONFIG_TIERS_ELO.tierBase;
}

const CONFIG_TIERS_IMC = {
  baseImc: 1000,
  tierBase: "B+ Campeón",
  priorSuavizado: 0.5,
  pesoPrior: 3,
  pesoVolumen: 120,
  factorVolumen: 6,
  pesoDiversidad: 25,
  topeDiversidad: 8,
  pesoInactividad: 0.35,
  topeInactividad: 60,
  umbralSPlusPartidas: 10,
  umbralSPlusRivales: 5,
  umbralesTier: [
    { tier: "S+ Leitis", minImc: 1210, minPartidas: 10, minRivales: 5 },
    { tier: "S Boyardo", minImc: 1185, minPartidas: 6, minRivales: 3 },
    { tier: "A+ Paladín", minImc: 1155, minPartidas: 4, minRivales: 2 },
    { tier: "A Centurión", minImc: 1110, minPartidas: 2, minRivales: 1 },
    { tier: "B+ Campeón", minImc: -Infinity, minPartidas: 0, minRivales: 0 }
  ]
};

function parsearFechaPartidaMs(partida) {
  if (!partida) return 0;
  const raw = partida.fecha || partida.fechaHora || partida.timestamp || "";
  const parsed = Date.parse(raw);
  if (!Number.isNaN(parsed)) return parsed;
  const anio = Number(partida.anio) || 0;
  const mes = Math.max(0, (Number(partida.mes) || 1) - 1);
  const dia = Number(partida.dia) || 1;
  return Date.UTC(anio, mes, dia);
}

function obtenerTierPorImc(imc, partidas = 0, rivalesUnicos = 0) {
  const valor = Number(imc) || 0;
  const totalPartidas = Number(partidas) || 0;
  const totalRivales = Number(rivalesUnicos) || 0;

  for (const regla of CONFIG_TIERS_IMC.umbralesTier) {
    if (
      valor >= regla.minImc &&
      totalPartidas >= regla.minPartidas &&
      totalRivales >= regla.minRivales
    ) {
      return regla.tier;
    }
  }
  return CONFIG_TIERS_IMC.tierBase;
}

function obtenerTierPorElo(valor, partidas = 0, rivalesUnicos = 0) {
  return obtenerTierPorImc(valor, partidas, rivalesUnicos);
}

function calcularEloYTiers(partidas, equivalencias = [], ajustesManuales = {}, config = CONFIG_TIERS_IMC) {
  const cfg = { ...CONFIG_TIERS_IMC, ...(config || {}) };
  const statsMap = {};
  const ultimaFechaGlobalMs = (partidas || []).reduce((maxMs, p) => {
    const ms = parsearFechaPartidaMs(p);
    return ms > maxMs ? ms : maxMs;
  }, 0);

  const partidasValidas = (partidas || [])
    .filter(esPartidaValidaParaTiers)
    .sort((a, b) => claveOrden(a) - claveOrden(b));

  const asegurarJugador = (nombre) => {
    if (!statsMap[nombre]) {
      const ajusteBase = Number(ajustesManuales?.[nombre]?.ajusteElo) || 0;
      const baseInicial = cfg.baseImc + ajusteBase;
      statsMap[nombre] = {
        nombre,
        imc: baseInicial,
        elo: baseInicial,
        eloPico: baseInicial,
        partidas: 0,
        partidas1v1: 0,
        victorias: 0,
        derrotas: 0,
        rivalesSet: new Set(),
        rivalesUnicos: 0,
        ultimaPartidaMs: 0,
        tier: cfg.tierBase
      };
    }
    return statsMap[nombre];
  };

  partidasValidas.forEach((p) => {
    const esDuelo1v1 = esPartida1v1(p);
    const jugadores = (p.jugadores || [])
      .map((j) => ({
        nombre: resolverNombreOficial(j.nombre, equivalencias),
        equipo: String(j.equipo ?? "sin_equipo"),
        gano: j.resultado === "victoria"
      }))
      .filter((j) => j.nombre);

    if (jugadores.length < 2) return;

    const fechaMs = parsearFechaPartidaMs(p);

    jugadores.forEach((j) => {
      const st = asegurarJugador(j.nombre);
      st.partidas += 1;
      if (esDuelo1v1) st.partidas1v1 += 1;
      if (j.gano) st.victorias += 1;
      else st.derrotas += 1;
      if (fechaMs > st.ultimaPartidaMs) st.ultimaPartidaMs = fechaMs;

      jugadores.forEach((otro) => {
        if (otro.nombre !== j.nombre && otro.equipo !== j.equipo) {
          st.rivalesSet.add(otro.nombre);
        }
      });
    });
  });

  const rankingBase = Object.values(statsMap).map((st) => {
    const rivalesUnicos = st.rivalesSet.size;
    const winrate = st.partidas > 0 ? Math.round((st.victorias / st.partidas) * 100) : 0;

    // Winrate suavizado bayesiano (minimiza inflación con pocas partidas)
    const winrateBayes =
      (st.victorias + cfg.priorSuavizado * cfg.pesoPrior) /
      (st.partidas + cfg.pesoPrior);

    // Volumen con rendimiento decreciente
    const bonoVolumen =
      cfg.pesoVolumen * (1 - Math.exp(-st.partidas / cfg.factorVolumen));

    // Diversidad de rivales únicos
    const ratioDiversidad = Math.min(1, rivalesUnicos / cfg.topeDiversidad);
    const bonoDiversidad = cfg.pesoDiversidad * ratioDiversidad;

    // Penalización suave por inactividad respecto a la última fecha registrada
    let penalizacionInactividad = 0;
    if (ultimaFechaGlobalMs > 0 && st.ultimaPartidaMs > 0) {
      const diasInactivo = Math.max(
        0,
        (ultimaFechaGlobalMs - st.ultimaPartidaMs) / (1000 * 60 * 60 * 24)
      );
      penalizacionInactividad = Math.min(
        cfg.topeInactividad,
        diasInactivo * cfg.pesoInactividad
      );
    }

    const ajusteManual = Number(ajustesManuales?.[st.nombre]?.ajusteElo) || 0;
    const imcCalculado = Math.round(
      (cfg.baseImc +
        ajusteManual +
        (winrateBayes - 0.5) * 400 +
        bonoVolumen +
        bonoDiversidad -
        penalizacionInactividad) *
        10
    ) / 10;

    st.imc = imcCalculado;
    st.elo = imcCalculado;
    st.eloPico = Math.max(st.eloPico, imcCalculado);
    st.rivalesUnicos = rivalesUnicos;

    const { rivalesSet, ...limpio } = st;
    return {
      ...limpio,
      winrate,
      tier: obtenerTierPorImc(imcCalculado, st.partidas, rivalesUnicos)
    };
  });

  const mapaElo = {};
  rankingBase.forEach((jug) => {
    mapaElo[jug.nombre] = jug;
  });

  return aplicarAjustesManualesTiers(
    { ranking: rankingBase, porTier: {}, mapaElo },
    ajustesManuales
  );
}
function aplicarAjustesManualesTiers(resultadoElo, ajustesManuales = {}) {
  const rankingAjustado = (resultadoElo.ranking || []).map(jug => {
    const cfg = ajustesManuales?.[jug.nombre] || {};
    const eloFinal = jug.elo;
    const tierAuto = jug.tier;
    const tierFinal = cfg.tierForzado || obtenerTierPorElo(eloFinal, jug.partidas);

    return {
      ...jug,
      eloAuto: jug.elo,
      elo: eloFinal,
      tierAuto,
      tier: tierFinal,
      esManual: Boolean(cfg.tierForzado || Number(cfg.ajusteElo) !== 0),
      notaManual: cfg.nota || ""
    };
  }).sort((a, b) => b.elo - a.elo || b.victorias - a.victorias);

  const porTier = {
    "S+ Leitis": [],
    "S Boyardo": [],
    "A+ Paladín": [],
    "A Centurión": [],
    "B+ Campeón": []
  };

  rankingAjustado.forEach(jug => {
    if (!porTier[jug.tier]) porTier[jug.tier] = [];
    porTier[jug.tier].push(jug);
  });

  return { ...resultadoElo, ranking: rankingAjustado, porTier };
}

function compararCaraACaraDirecto(jugadorA, jugadorB, partidas, equivalencias = []) {
  const nombreA = resolverNombreOficial(jugadorA, equivalencias);
  const nombreB = resolverNombreOficial(jugadorB, equivalencias);

  const resumen = {
    jugadorA: nombreA,
    jugadorB: nombreB,
    enfrentamientos: 0,
    victoriasA: 0,
    victoriasB: 0,
    empates: 0,
    winrateA: 0,
    mismoEquipo: 0,
    victoriasMismoEquipo: 0,
    duelos1v1: { total: 0, victoriasA: 0, victoriasB: 0 },
    historial: []
  };

  const partidasValidas = (partidas || [])
    .filter(esPartidaValidaParaTiers)
    .sort((a, b) => claveOrden(a) - claveOrden(b));

  partidasValidas.forEach(p => {
    const esDuelo1v1 = esPartida1v1(p);
    const jugadores = (p.jugadores || []).map(j => ({
      nombre: resolverNombreOficial(j.nombre, equivalencias),
      equipo: String(j.equipo ?? ""),
      gano: j.resultado === "victoria",
      civ: j.civ || ""
    }));

    const regA = jugadores.find(j => j.nombre === nombreA);
    const regB = jugadores.find(j => j.nombre === nombreB);
    if (!regA || !regB) return;

    if (!esDuelo1v1 && regA.equipo && regB.equipo && regA.equipo === regB.equipo) {
      resumen.mismoEquipo += 1;
      if (regA.gano) resumen.victoriasMismoEquipo += 1;
      return;
    }

    resumen.enfrentamientos += 1;
    let ganador = "empate";
    if (regA.gano && !regB.gano) {
      resumen.victoriasA += 1;
      ganador = nombreA;
      if (esDuelo1v1) resumen.duelos1v1.victoriasA += 1;
    } else if (regB.gano && !regA.gano) {
      resumen.victoriasB += 1;
      ganador = nombreB;
      if (esDuelo1v1) resumen.duelos1v1.victoriasB += 1;
    } else {
      resumen.empates += 1;
    }
    if (esDuelo1v1) resumen.duelos1v1.total += 1;

    resumen.historial.push({
      id: p.id,
      etiqueta: etiquetaPartida(p),
      fecha: `${p.anio}-${String(p.mes).padStart(2, "0")}`,
      es1v1: esDuelo1v1,
      civA: regA.civ,
      civB: regB.civ,
      ganador
    });
  });

  resumen.winrateA = resumen.enfrentamientos > 0
    ? Math.round((resumen.victoriasA / resumen.enfrentamientos) * 100)
    : 0;

  return resumen;
}
