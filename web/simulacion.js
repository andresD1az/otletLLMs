/* Simula cientos de futuros del Quindío, año por año.
   Cada futuro sigue la tendencia reciente, que se va apagando, más sobresaltos
   sacados al azar de los cambios que ya ocurrieron. Los eventos se suman encima. */
const FRENO = 0.8;          // la tendencia pierde 20 % de fuerza cada año
const VENTANA = 8;          // cambios anuales recientes que usa
const SERIE_DENGUE = [0, .3, .4, .3]; // de un caso al siguiente pasan 2 a 4 semanas
const PANDEMIA = [2020, 2021];
const INDICADORES = ["Pasajeros", "Conexiones", "Café", "Plátano", "Aguacate", "Dengue"];
// Años que tarda en cosecharse lo recién sembrado. En los datos, el salto de aguacate
// de 2020 llegó completo a la cosecha en 2022.
const ESPERA = { "Café": 2, "Plátano": 1, "Aguacate": 2 };
const CULTIVOS = ["Café", "Plátano", "Aguacate"];

// Azar repetible: el mismo futuro trae la misma suerte con y sin eventos.
function azar(...claves) {
  let a = 1779033703;
  for (const c of claves.join("|")) a = Math.imul(a ^ c.charCodeAt(0), 3432918353), a = a << 13 | a >>> 19;
  return () => {
    a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
const normal = r => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());
const media = a => a.reduce((s, v) => s + v, 0) / a.length;
const desvio = a => { const m = media(a); return Math.sqrt(a.reduce((s, v) => s + (v - m) ** 2, 0) / Math.max(1, a.length - 1)); };
const uno = (a, r) => a[Math.floor(r() * a.length)];
function cuantil(a, q) {
  const o = Float64Array.from(a).sort(), p = (o.length - 1) * q, i = Math.floor(p);
  return o[i] + (o[Math.min(i + 1, o.length - 1)] - o[i]) * (p - i);
}

// Cambios anuales en logaritmo; salta los años vacíos.
const cambios = y => y.slice(1).map((v, i) => Math.log(v / y[i])).filter(Number.isFinite);

function caminos(cambio, n, r) {
  const c = cambio.slice(-VENTANA), m = media(c), s = desvio(c), ajuste = Math.sqrt(c.length / Math.max(1, c.length - 1));
  const tendencia = media(c.slice(-5)) + normal(r) * s / Math.sqrt(c.length);
  let total = 0;
  return Array.from({ length: n }, (_, h) => Math.exp(total += tendencia * FRENO ** (h + 1) + (uno(c, r) - m) * ajuste));
}

// Años entre sembrar y cosechar: el desfase que mejor explica lo cosechado.
function desfase(c) {
  let mejor = [Infinity, 0];
  for (let k = 0; k <= 4; k++) {
    const r = c.cosechada.map((v, i) => i - k >= 5 ? v / c.sembrada[i - k] : null).filter(v => v).slice(-10);
    mejor = [desvio(r) / media(r), k] < mejor || desvio(r) / media(r) < mejor[0] ? [desvio(r) / media(r), k] : mejor;
  }
  return mejor[1];
}

function preparar(d) {
  const anos = Object.keys(d.pasajeros).map(Number).sort((a, b) => a - b), pas = anos.map(a => PANDEMIA.includes(a) ? null : d.pasajeros[a]);
  const cambioPas = [];
  for (let i = 1; i < pas.length; i++) if (pas[i] && pas[i - 1]) cambioPas.push(Math.log(pas[i] / pas[i - 1]));
  const antes = d.pasajeros[2019];
  // Cuánto queda en el año siguiente a un cierre, y cómo crece una ruta que empieza.
  const regreso = antes ? Math.min(1, d.pasajeros[2021] / antes) : .7;
  const nuevas = ["Santa Marta", "San José de Cúcuta"].map(c => d.rutas?.ciudades[c]).filter(Boolean).map(v => v.slice(0, 3).map(x => x / Math.max(...v.slice(0, 3))));
  const rampa = nuevas.length ? [0, 1, 2].map(i => media(nuevas.map(v => v[i]))) : [.2, .5, 1];

  const cultivos = Object.fromEntries(Object.entries(d.cultivos).map(([n, c]) => {
    const k = desfase(c), i0 = Math.max(k, 5), razon = c.cosechada.map((v, i) => i >= i0 ? v / c.sembrada[i - k] : null).filter(v => v).slice(-5);
    const rinde = c.toneladas.map((t, i) => t / c.cosechada[i]).slice(-5);
    const cae = Math.min(...c.toneladas.slice(1).map((t, i) => t / c.toneladas[i]));
    // Desde 2012: el registro de siembra cambió antes y da un salto que no ocurrió.
    return [n, { k, razon, rinde, peor: cae, cambio: cambios(c.sembrada.slice(Math.max(0, 2012 - c.ano))), sembrada: c.sembrada, ultimo: c.ano + c.sembrada.length - 1, toneladas: c.toneladas }];
  }));

  const red = Object.values(d.internet.municipios), total = red[0].map((_, i) => red.reduce((s, m) => s + m[i], 0));
  const inc = d.dengue.semanas, liso = inc.map((_, i) => media(inc.slice(Math.max(0, i - 2), i + 3)));
  // Contagio de cada semana de 2024: casos nuevos por cada caso reciente.
  const desde = inc.length - 52, R = liso.slice(desde).map((v, i) => v / SERIE_DENGUE.reduce((s, w, j) => s + w * liso[desde + i - j - 1], 0));
  const anual = Object.values(d.dengue.anual), corte = 5 * cuantil(anual, .5);
  return {
    d, base: Math.max(...anos), pasajeros: { ultimo: pas.at(-1), cambio: cambioPas, regreso, rampa },
    cultivos, internet: { ultimo: total.at(-1), cambio: cambios(total), ano: d.internet.ano + total.length - 1 },
    dengue: { R, inicio: liso.slice(desde - 6, desde), normales: anual.filter(v => v < corte), brotes: anual.filter(v => v >= corte).length, anos: anual.length },
  };
}

// Un año de dengue como 2024, con menos contagio desde cierta semana.
function brote(p, r, control) {
  const y = [...p.dengue.inicio], nivel = Math.exp(normal(r) * .04);
  let total = 0;
  p.dengue.R.forEach((R, i) => {
    const freno = control && i + 1 >= control.semana ? 1 - control.menos_contagio_pct / 100 : 1;
    const espera = R * nivel * freno * SERIE_DENGUE.reduce((s, w, j) => s + w * y[y.length - j - 1], 0);
    const v = Math.max(0, espera + normal(r) * Math.sqrt(espera * 2));
    y.push(v); total += v;
  });
  return total;
}

const acotar = (v, a, b) => Math.min(b, Math.max(a, Number(v) || 0));
// Revisa los eventos que llegan de la página o del asistente.
function revisarEventos(p, eventos, hasta) {
  return (eventos ?? []).map(e => {
    const ano = Math.round(Number(e.ano));
    if (!(ano > p.base && ano <= hasta)) throw new Error(`El año de cada evento va de ${p.base + 1} a ${hasta}.`);
    const cultivo = CULTIVOS.find(c => c === e.cultivo), otro = CULTIVOS.find(c => c === e.reemplaza && c !== e.cultivo);
    if (e.tipo === "cerrar_aeropuerto") return { tipo: e.tipo, ano, meses: Math.round(acotar(e.meses ?? 3, 1, 12)) };
    if (e.tipo === "ruta_nueva") return { tipo: e.tipo, ano, pasajeros: Math.round(acotar(e.pasajeros ?? 35000, 1000, 400000)) };
    if (e.tipo === "perder_ruta") return { tipo: e.tipo, ano, pasajeros: Math.round(acotar(e.pasajeros ?? 35000, 1000, 400000)) };
    if (e.tipo === "sembrar" && cultivo) return { tipo: e.tipo, ano, cultivo, hectareas: Math.round(acotar(e.hectareas ?? 1000, 10, 20000)), ...(otro ? { reemplaza: otro } : {}) };
    if (e.tipo === "arrancar" && cultivo) return { tipo: e.tipo, ano, cultivo, hectareas: Math.round(acotar(e.hectareas ?? 1000, 10, 20000)) };
    if (e.tipo === "mala_cosecha") return { tipo: e.tipo, ano, ...(cultivo ? { cultivo } : {}) };
    if (e.tipo === "conectar") return { tipo: e.tipo, ano, conexiones: Math.round(acotar(e.conexiones ?? 5000, 100, 100000)), ...(p.d.internet.municipios[e.municipio] ? { municipio: e.municipio } : {}) };
    if (e.tipo === "brote_dengue") return { tipo: e.tipo, ano, menos_contagio_pct: Math.round(acotar(e.menos_contagio_pct, 0, 90)), semana: Math.round(acotar(e.semana ?? 1, 1, 52)) };
    throw new Error(`Evento desconocido o incompleto: ${JSON.stringify(e)}`);
  });
}

function simular(p, { eventos = [], hasta = 2035, futuros = 400 } = {}) {
  eventos = revisarEventos(p, eventos, hasta);
  const anos = Array.from({ length: hasta - p.base + 1 }, (_, i) => p.base + i), n = anos.length - 1;
  const de = t => eventos.filter(e => e.tipo === t), v = Object.fromEntries(INDICADORES.map(k => [k, []])), area = Object.fromEntries(CULTIVOS.map(k => [k, []]));
  for (let f = 0; f < futuros; f++) {
    // Pasajeros
    let r = azar("pasajeros", f);
    const mult = [1, ...caminos(p.pasajeros.cambio, n, r)];
    v.Pasajeros.push(anos.map((a, i) => {
      let x = p.pasajeros.ultimo * mult[i];
      for (const e of de("ruta_nueva")) if (a >= e.ano) x += e.pasajeros * p.pasajeros.rampa[Math.min(a - e.ano, 2)] * mult[i] / mult[e.ano - p.base];
      for (const e of de("perder_ruta")) if (a >= e.ano) x -= e.pasajeros * mult[i] / mult[e.ano - p.base];
      x = Math.max(0, x);
      for (const e of de("cerrar_aeropuerto")) {
        if (a === e.ano) x *= 1 - e.meses / 12;
        if (a === e.ano + 1) x *= 1 - (1 - p.pasajeros.regreso) * Math.min(1, e.meses / 6);
      }
      return x;
    }));
    // Internet
    r = azar("internet", f);
    const red = [1, ...caminos(p.internet.cambio, n, r)];
    v.Conexiones.push(anos.map((a, i) => p.internet.ultimo * red[i] + de("conectar").reduce((s, e) => s + (a >= e.ano ? e.conexiones : 0), 0)));
    // Cultivos
    for (const c of CULTIVOS) {
      const q = p.cultivos[c], salto = p.base - q.ultimo;
      r = azar("cultivo", c, f);
      const pasos = caminos(q.cambio, n + salto, r), rinde = Array.from({ length: n + salto }, () => uno(q.rinde, r)), razon = Array.from({ length: n + salto }, () => uno(q.razon, r));
      const s = a => { const i = a - q.ultimo; return i > 0 ? q.sembrada.at(-1) * pasos[i - 1] : q.sembrada.at(i - 1); };
      const mas = a => de("sembrar").reduce((t, e) => t + (e.cultivo === c && a >= e.ano ? e.hectareas : 0), 0);
      const menos = a => Math.min(s(a) * .95, de("sembrar").reduce((t, e) => t + (e.reemplaza === c && a >= e.ano ? e.hectareas : 0), 0) + de("arrancar").reduce((t, e) => t + (e.cultivo === c && a >= e.ano ? e.hectareas : 0), 0));
      area[c].push(anos.map(a => s(a) + mas(a) - menos(a)));
      v[c].push(anos.map(a => {
        const i = a - q.ultimo - 1, malo = de("mala_cosecha").some(e => e.ano === a && (!e.cultivo || e.cultivo === c)) ? q.peor : 1;
        const total = s(a - q.k) + mas(a - ESPERA[c]) - Math.min(menos(a), s(a - q.k) * .95);
        return Math.min(total * razon[i], s(a) + mas(a) - menos(a)) * rinde[i] * malo;
      }));
    }
    // Dengue
    v.Dengue.push(anos.map(a => {
      const g = azar("dengue", f, a), suerte = g(), quieto = uno(p.dengue.normales, g), e = de("brote_dengue").find(x => x.ano === a);
      if (e) return brote(p, g, e);
      return a > p.base && suerte < (p.dengue.brotes + .5) / (p.dengue.anos + 1) ? brote(p, g) : quieto;
    }));
  }
  return { anos, eventos, valores: v, area };
}

// Valor del medio y rango donde caen 8 de cada 10 futuros.
const corte = (s, k, i) => { const x = (s.valores[k] ?? s.area[k]).map(f => f[i]); return { medio: cuantil(x, .5), bajo: cuantil(x, .1), alto: cuantil(x, .9) }; };
const probabilidad = (s, k, ano, valor, menos) => { const i = s.anos.indexOf(ano); return 100 * media(s.valores[k].map(f => menos ? f[i] <= valor : f[i] >= valor)); };

/* Se para en cada año pasado, simula solo con lo que se sabía y compara con lo que pasó. */
function probarPasado(d, plazo = 5) {
  const casos = [], series = CULTIVOS.map(c => { const q = d.cultivos[c], i = 2012 - q.ano; return [c, q.sembrada.slice(i)]; });
  for (const [m, y] of Object.entries(d.internet.municipios)) if (media(y) > 1000) series.push([m, y]);
  for (const [nombre, y] of series) for (let o = 5; o < y.length - 1; o++) {
    const pasos = Array.from({ length: 300 }, (_, f) => caminos(cambios(y.slice(0, o + 1)), plazo, azar("prueba", nombre, o, f)));
    for (let h = 1; h <= plazo && o + h < y.length; h++) {
      const x = pasos.map(q => y[o] * q[h - 1]), real = y[o + h];
      casos.push({ h, dentro: real >= cuantil(x, .1) && real <= cuantil(x, .9), ia: Math.abs(cuantil(x, .5) / real - 1), regla: Math.abs(y[o] / real - 1) });
    }
  }
  const pct = (a, k) => 100 * media(a.map(c => +c[k]));
  return { casos: casos.length, dentro: pct(casos, "dentro"), error: pct(casos, "ia"), regla: pct(casos, "regla"), por_plazo: [1, 2, 3, 4, 5].map(h => { const a = casos.filter(c => c.h === h); return { h, n: a.length, dentro: pct(a, "dentro"), error: pct(a, "ia"), regla: pct(a, "regla") }; }) };
}

if (typeof module !== "undefined") module.exports = { preparar, simular, corte, probabilidad, probarPasado, revisarEventos, INDICADORES, desfase };
