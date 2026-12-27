const Quindio = {}; // lo que comparte con asistente.js
{
const $ = i => document.getElementById(i);
const num = (v, d = 0) => v.toLocaleString("es-CO", { maximumFractionDigits: d });
const pesos = v => "$" + num(Math.round(v));
const redondo = v => { const e = 10 ** Math.max(0, Math.floor(Math.log10(v)) - 2); return Math.round(v / e) * e; };
const corto = v => v >= 1e6 ? "$" + num(v / 1e6, 1) + " M" : pesos(v);
const limpio = s => s.replace(/[\u0080-\u009f]/g, "–").replace(/\s+/g, " ").replace(/-+$/, "").trim();
const dia = f => { const [a, m, d] = f.split("-").map(Number); return new Date(a, m - 1, d); };
const mes = f => dia(f).toLocaleDateString("es-CO", { month: "long", year: "numeric" });
const semana = f => dia(f).toLocaleDateString("es-CO", { day: "numeric", month: "long", year: "numeric" });
const trimestre = f => `el trimestre ${dia(f).getMonth() / 3 + 1} de ${dia(f).getFullYear()}`;

const TEMAS = [
  ["simulador", "Simulador"], ["asistente", "Asistente"], ["contratos", "Contratos"], ["negocios", "Negocios"], ["internet", "Internet"],
  ["vuelos", "Vuelos"], ["temperatura", "Temperatura"], ["dengue", "Dengue"], ["hurtos", "Hurtos"],
  ["siniestros", "Siniestros"], ["cosechas", "Cosechas"], ["colegios", "Colegios"], ["inicio", "Qué tan bien aciertan"],
];

const SERIES = {
  internet: {
    archivos: { "": "internet" }, etiqueta: "Municipio", unidad: "conexiones", cuando: trimestre,
    titulo: "Conexiones de internet fijo", intro: "Cuántos accesos fijos a internet habrá en cada municipio el próximo año.",
    capas: "La fibra reemplazó al cable y al cobre", fuente: "MinTIC, accesos fijos a internet, 2017 a 2026.",
  },
  vuelos: {
    archivos: { "": "vuelos" }, unidad: "pasajeros", cuando: mes,
    titulo: "Pasajeros del aeropuerto El Edén", intro: "Suma quienes llegan y quienes salen. Los meses de pandemia se ven, pero el modelo no aprende de ellos.",
    barras: "Con qué ciudades se mueven, último año", fuente: "Aerocivil, tráfico origen-destino, hasta septiembre de 2026.",
  },
  temperatura: {
    archivos: { "Máxima, ": "maxima", "Mínima, ": "minima" }, etiqueta: "Temperatura y estación", unidad: "°C", cuando: semana, dec: 1,
    titulo: "Temperatura de los próximos días", intro: "Máxima y mínima diarias en cinco estaciones del IDEAM, a tres días.",
    fuente: "IDEAM, estaciones automáticas. Se quitaron ceros, lecturas imposibles y días incompletos.",
  },
  dengue: {
    archivos: { "": "dengue" }, unidad: "casos", cuando: f => "semana del " + semana(f), historico: true,
    titulo: "Casos de dengue por semana", intro: "Los datos terminan en 2024 y falta 2020, así que aquí se ve cómo habría funcionado, no un pronóstico de hoy.",
    barras: "Casos por año", fuente: "Instituto Nacional de Salud, SIVIGILA. Casos agregados. No sirve para diagnóstico.",
  },
  hurtos: {
    archivos: { "": "hurtos" }, etiqueta: "Zona", unidad: "denuncias", cuando: mes,
    titulo: "Denuncias de hurto a personas", intro: "Las denuncias cayeron mucho desde 2024 y volvieron a subir a finales de 2026. Ningún método anticipó esos cambios.",
    barras: "Denuncias por año (2026 hasta noviembre)", fuente: "MinDefensa. Son denuncias, no todos los hurtos que ocurren. No usar para señalar zonas o personas.",
  },
  siniestros: {
    archivos: { "": "siniestros" }, etiqueta: "Zona", unidad: "vehículos", cuando: mes,
    titulo: "Vehículos en siniestros viales", intro: "Vehículos involucrados cada mes en siniestros con heridos o muertos.",
    barras: "Tipo de vehículo, 2022 a 2026", fuente: "MinTransporte, Ley 2251. Cuenta vehículos, no siniestros. Se quitó agosto de 2026 por incompleto.",
  },
  cosechas: {
    archivos: { "": "cosechas" }, etiqueta: "Cultivo", unidad: "toneladas", cuando: f => String(dia(f).getFullYear()),
    titulo: "Toneladas cosechadas por año", intro: "Producción de los cinco cultivos que se pueden comparar entre 2007 y 2025.",
    fuente: "Evaluaciones Agropecuarias Municipales, UPRA y MinAgricultura. La metodología cambió en 2019.",
  },
};

const guardados = {};
const cargar = n => guardados[n] ??= fetch(`datos/${n}.json`).then(r => { if (!r.ok) throw new Error(n); return r.json(); });
const redibujar = {};
// Claude y las descargas; quedan en null fuera de claude.ai.
const pedir = n => window.claude?.use ? window.claude.use(n).catch(() => null) : Promise.resolve(null);
Object.assign(Quindio, { redibujar, claude: pedir("sample"), descargas: pedir("downloads"), cargar, num, limpio, hoy: () => hoy() });
let actual = "simulador", previo = {};

function llenar(sel, opciones, valor) {
  sel.replaceChildren(...opciones.map(([v, t]) => new Option(t, v)));
  if (opciones.some(o => o[0] === valor)) sel.value = valor;
}

// ---------- Resultados ----------
const MODELOS = [
  ["negocios", "Clasificar negocios", "negocios"], ["precio", "Precio de contratos", "contratos"], ["internet", "Internet", "internet"],
  ["maxima", "Temperatura máxima", "temperatura"], ["minima", "Temperatura mínima", "temperatura"], ["colegios", "Saber 11", "colegios"],
  ["vuelos", "Pasajeros El Edén", "vuelos"], ["siniestros", "Siniestros viales", "siniestros"], ["hurtos", "Hurtos", "hurtos"],
  ["cosechas", "Cosechas", "cosechas"], ["dengue", "Dengue", "dengue"],
];
async function verInicio() {
  const r = await cargar("resumen");
  const filas = MODELOS.map(([k, n, v]) => ({ n, v, m: 100 * (1 - r[k][1] / r[k][0]) })).sort((a, b) => b.m - a.m);
  const ganan = filas.filter(f => f.m > 0).length;
  $("i-titulo").textContent = `La IA le gana a la regla simple en ${ganan} de ${filas.length} modelos`;
  $("i-barras").replaceChildren(...filas.map(f => {
    const a = document.createElement("a"), n = document.createElement("span"), e = document.createElement("span"), i = document.createElement("i"), b = document.createElement("b");
    a.className = "mejora"; a.href = "#" + f.v; n.textContent = f.n; e.className = "eje";
    const w = Math.abs(f.m) * .33;
    if (f.m > 0) { i.className = "gana"; i.style.left = "30%"; b.style.left = `calc(${30 + w}% + 8px)`; }
    else { i.style.right = "70%"; b.style.left = "calc(30% + 10px)"; }
    i.style.width = w + "%";
    b.textContent = `${num(Math.abs(f.m))} % ${f.m > 0 ? "menos" : "más"}${innerWidth > 680 ? " error" : ""}`;
    e.append(i, b); a.append(n, e);
    return a;
  }));
}

// ---------- Contratos ----------
const CAMPOS = ["entidad", "categoria", "dias", "fecha", "modalidad", "valor"];
const NOMBRES = {
  "V1.80111500": "Desarrollo de recursos humanos", "V1.80111600": "Servicios de personal temporal",
  "V1.80111601": "Asistencia administrativa temporal", "V1.80111607": "Personal jurídico temporal",
  "V1.80111614": "Personal de ingeniería temporal", "V1.80111700": "Reclutamiento de personal",
  "V1.80111701": "Contratación de personal", "V1.80161500": "Apoyo gerencial", "V1.84111502": "Contabilidad financiera",
  "V1.84111600": "Auditoría", "V1.85101600": "Personal de apoyo en salud", "V1.85101601": "Enfermería",
  "V1.76111500": "Limpieza general de edificios",
};
const hoy = () => { const d = new Date(), p = n => String(n).padStart(2, "0"); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; };
const leerValor = () => Number($("valor").value.replace(/\D/g, ""));
const estado = () => Object.fromEntries([...CAMPOS, "texto"].map(c => [c, $(c).value]));
let precio;
Quindio.NOMBRES = NOMBRES;

function modalidades() {
  const m = precio.modalidades[$("entidad").value];
  llenar($("modalidad"), Object.keys(m).map(k => [k, k]), $("modalidad").value);
}

async function verContratos() {
  if (!precio) {
    precio = await cargar("precio");
    const g = { fecha: hoy(), ...previo };
    llenar($("entidad"), Object.keys(precio.entidades).map(e => [e, limpio(e)]), g.entidad);
    llenar($("categoria"), Object.keys(precio.categorias).filter(c => c.startsWith("V1.")).map(c =>
      [c, c.slice(3) + (NOMBRES[c] ? " · " + NOMBRES[c] : "")]), g.categoria ?? "V1.80111600");
    modalidades();
    for (const c of ["dias", "fecha", "valor"]) if (g[c]) $(c).value = g[c];
    if ([...$("modalidad").options].some(o => o.value === g.modalidad)) $("modalidad").value = g.modalidad;
    const [r, i] = precio.medidas;
    $("p-prueba").textContent = `En ${num(i.n)} contratos de 2026 que no vio al entrenar, la mitad de las estimaciones quedó a menos del ${num(i["error mediano %"], 1)} % del valor real; con la regla de tarifa diaria por días fue ${num(r["error mediano %"], 1)} %. El rango contuvo el valor real el ${num(i["real dentro del rango (%)"])} % de las veces. Aprendió de ${num(precio.total)} contratos de servicios de SECOP II.`;
  }
  calcular();
}

function avisar(titulo, texto) {
  $("centro").textContent = titulo; $("p-rango").textContent = texto; $("p-juicio").textContent = "";
  $("p-cortos").hidden = true; $("p-mas").hidden = true;
}

function calcular() {
  const e = estado(), dias = Number(e.dias), n = precio.entidades[e.entidad], [min, max] = precio.dias;
  $("n-entidad").textContent = n < 100 ? `Solo hay ${n} ${n === 1 ? "contrato" : "contratos"} de esta entidad: toma la estimación con cautela.`
    : `Aprendió de ${num(n)} contratos de esta entidad.`;
  if (!/^\d{4}-\d\d-\d\d$/.test(e.fecha)) return avisar("—", "Elige la fecha de firma.");
  if (!(dias >= 1)) return avisar("—", "Escribe la duración en días.");
  if (dias > max) return avisar("Sin estimación", `El modelo cubre hasta ${max} días. Hay muy pocos contratos de servicios más largos.`);
  if (dias < min) {
    avisar("Sin estimación", `Con menos de ${min} días el precio no depende del tiempo: suelen ser eventos o trabajos completos. Esto es lo que se pagó de verdad en el Quindío; la barra es el valor del medio.`);
    const c = precio.cortos;
    graficaBarras($("p-cortos"), c.map((g, i) => [`${g.grupo} (${num(g.n)})`, g.medio, i === (dias <= 2 ? 0 : dias <= 5 ? 1 : 2)]), corto);
    const g = c[dias <= 2 ? 0 : dias <= 5 ? 1 : 2];
    $("p-juicio").textContent = `De ${g.grupo}, 8 de cada 10 costaron entre ${pesos(redondo(g.bajo))} y ${pesos(redondo(g.alto))}.`;
    $("p-cortos").hidden = false;
    return;
  }
  $("p-cortos").hidden = true; $("p-mas").hidden = false;
  const para = (k, ent = e.entidad) => predecir(precio, filaDe(precio, { ...e, entidad: ent, dias: k }));
  const r = para(dias), v = leerValor();
  $("centro").textContent = pesos(redondo(r.centro));
  $("p-rango").textContent = `Rango probable: de ${pesos(redondo(r.bajo))} a ${pesos(redondo(r.alto))}. Equivale a ${pesos(redondo(r.centro / dias * 30))} por cada 30 días.`;
  const dif = num(100 * Math.abs(v / r.centro - 1));
  $("p-juicio").textContent = !v ? "" : v > r.alto ? `${pesos(v)} supera el rango: está ${dif} % por encima de lo estimado. Conviene revisar qué lo explica.`
    : v < r.bajo ? `${pesos(v)} queda por debajo del rango: está ${dif} % por debajo de lo estimado.`
    : `${pesos(v)} está dentro del rango, a ${dif} % de lo estimado.`;

  const x = [...new Set([15, 30, 45, 60, 75, 90, 105, 120, 150, 180, 210, 240, 270, 300, 330, 365, dias])].sort((a, b) => a - b), p = x.map(k => k === dias ? r : para(k));
  graficaLineas($("g-dias"), $("l-dias"), {
    x, banda: { y0: p.map(q => q.bajo), y1: p.map(q => q.alto) }, desdeCero: true,
    lineas: [{ y: p.map(q => q.centro), clase: "real" }, { y: x.map((k, i) => k === dias ? p[i].centro : null), clase: "real", puntos: true }],
    marcaY: corto, marcaX: k => k + " días", marcasX: () => [60, 120, 180, 240, 300],
    titulo: i => `${x[i]} días: ${corto(p[i].centro)}, entre ${corto(p[i].bajo)} y ${corto(p[i].alto)}`,
    reposo: `El punto es tu contrato de ${dias} días. En amarillo, el rango probable.`,
  });
  const otras = Object.keys(precio.entidades).filter(k => precio.modalidades[k][e.modalidad] >= 20 && k !== e.entidad).slice(0, 7);
  graficaBarras($("b-entidades"), [e.entidad, ...otras].map(k => [limpio(k), k === e.entidad ? r.centro : para(dias, k).centro, k === e.entidad])
    .sort((a, b) => b[1] - a[1]), v => corto(redondo(v)));
}

// ---------- Negocios ----------
let red;
async function verNegocios() {
  if (!red) {
    red = prepararNegocios(await cargar("negocios"));
    if (previo.texto) $("texto").value = previo.texto;
    const m = red.medidas;
    $("n-prueba").textContent = `En ${num(m.n_prueba)} descripciones nuevas, el primer código fue el correcto el ${num(m.primero)} % de las veces y estuvo entre los tres primeros el ${num(m.tres)} %. Buscar las palabras en los nombres oficiales acierta el ${num(m.regla_primero)} % y el ${num(m.regla_tres)} %. Conoce ${m.codigos} códigos, los que tienen 25 ejemplos o más. Aprendió de registros de la Cámara de Comercio de Armenia hasta 2020: confirma el código antes de usarlo.`;
    graficaBarras($("n-comunes"), red.barras.map(([n, v]) => [n.length > 90 ? n.slice(0, 90) + "…" : n, v]), v => num(v));
    $("ejemplos").append(...["peluquería y uñas", "finca turística", "arreglo de motos", "venta de ropa usada"].map(t => {
      const b = document.createElement("button");
      b.type = "button"; b.textContent = t;
      b.onclick = () => { $("texto").value = t; leerNegocio(); recordar(); };
      return b;
    }));
  }
  leerNegocio();
}
function leerNegocio() {
  const r = clasificar(red, $("texto").value).slice(0, 5);
  $("n-titulo").textContent = r.length ? (r[0].p < .35 ? "No está seguro, pero puede ser " : "Parece ser ") + r[0].codigo : "Escribe qué vende o qué hace el negocio";
  $("n-nombre").textContent = r.length ? r[0].nombre : "";
  graficaBarras($("n-barras"), r.map((k, i) => [`${k.codigo} ${k.nombre.slice(0, 60)}${k.nombre.length > 60 ? "…" : ""}`, 100 * k.p, !i]), v => num(v) + " %");
}

// ---------- Series ----------
const elegidas = {};
async function verSerie(tema) {
  const T = SERIES[tema], partes = await Promise.all(Object.entries(T.archivos).map(async ([pre, a]) => [pre, await cargar(a)]));
  if (actual !== tema) return;
  const mapa = new Map(partes.flatMap(([pre, d]) => Object.keys(d.series).map(s => [pre + s, [d, d.series[s]]])));
  $("s-titulo").textContent = T.titulo; $("s-intro").textContent = T.intro; $("s-fuente").textContent = "Fuente: " + T.fuente;
  $("s-control").hidden = mapa.size < 2; $("s-etiqueta").textContent = T.etiqueta ?? "";
  llenar($("s-cual"), [...mapa.keys()].map(k => [k, k]), elegidas[tema]);
  const pintar = () => {
    elegidas[tema] = $("s-cual").value;
    const [d, s] = mapa.get($("s-cual").value), f = v => num(v, T.dec ?? 0) + (T.unidad === "°C" ? " °C" : "");
    const u = T.unidad === "°C" ? "" : " " + T.unidad, nR = d.fechas.length, h = T.historico ? 0 : d.futuras.length;
    const fechas = [...d.fechas, ...d.futuras.slice(0, h)], vacio = Array(nR).fill(null), pega = a => [...vacio.slice(0, -1), s.real.at(-1), ...a.slice(0, h)];
    const real = [...s.real, ...Array(h).fill(null)], prueba = [...Array(nR - s.prueba.length).fill(null), ...s.prueba, ...Array(h).fill(null)];
    const futuro = pega(s.futuro), y0 = pega(s.bajo), y1 = pega(s.alto);
    $("s-cf").hidden = !h;
    if (h) {
      $("s-cifra").textContent = f(s.futuro[0]) + u;
      $("s-frase").textContent = `es lo que se espera para ${T.cuando(d.futuras[0])}, con un rango de ${f(s.bajo[0])} a ${f(s.alto[0])}. El último dato (${T.cuando(d.fechas.at(-1))}) fue ${f(s.real.at(-1))}.`;
    } else {
      const m = Math.max(...s.real), i = s.real.indexOf(m);
      $("s-cifra").textContent = f(m) + u;
      $("s-frase").textContent = `fue el pico, en la ${T.cuando(d.fechas[i])}.`;
    }
    const anos = (dia(fechas.at(-1)) - dia(fechas[0])) / 3.156e10;
    const dibujar = () => graficaLineas($("g-serie"), $("l-serie"), {
      x: fechas.map(k => +dia(k)), banda: h ? { y0, y1 } : null, desdeCero: T.unidad !== "°C",
      lineas: [{ y: real, clase: "real" }, { y: prueba, clase: "prueba" }, ...(h ? [{ y: futuro, clase: "futuro" }] : [])],
      marcaY: v => num(v, 1), marcaX: v => new Date(v).toLocaleDateString("es-CO", anos > 2 ? { year: "numeric" } : { month: "short", year: "2-digit" }),
      marcasX: n => {
        const a = dia(fechas[0]), b = dia(fechas.at(-1)), r = [];
        for (let k = anos > 2 ? new Date(a.getFullYear(), 0, 1) : new Date(a.getFullYear(), a.getMonth(), 1); k <= b;
          k = anos > 2 ? new Date(k.getFullYear() + 1, 0, 1) : new Date(k.getFullYear(), k.getMonth() + 1, 1)) if (k >= a) r.push(+k);
        const paso = Math.ceil(r.length / n);
        return r.filter((_, i) => i % paso === 0);
      },
      titulo: i => {
        const t = T.cuando(fechas[i]), p = [];
        if (real[i] != null) p.push(`real ${f(real[i])}`);
        if (prueba[i] != null) p.push(`habría dicho ${f(prueba[i])}`);
        if (i >= nR) p.push(`pronóstico ${f(futuro[i])}, entre ${f(y0[i])} y ${f(y1[i])}`);
        return `${t[0].toUpperCase() + t.slice(1)}: ${p.join("; ") || "sin dato"}${u}`;
      },
      reposo: "Pasa el cursor o toca la gráfica para ver cada valor.",
    });
    dibujar(); redibujar[tema] = () => { dibujar(); extra?.(); };
    graficaBarras($("s-error"), [["Regla simple: " + d.regla, d.error_regla, d.elegido === d.regla], ["IA: " + d.modelo, d.error_modelo, d.elegido === d.modelo]], v => num(v, 1) + " %");
    const e = d.error_elegido, confia = e < 10 ? "El error es bajo." : e < 25 ? "Tómalo como orientación." : "No es confiable: úsalo solo para ver la historia.";
    const motivo = d.elegido === d.regla && d.error_modelo < d.error_regla ? "La IA ganó por poco en la prueba, pero en todo el historial la regla falló menos." : d.elegido === d.regla ? "Aquí la regla simple falla menos." : "Aquí la IA falla menos.";
    $("s-veredicto").textContent = `En amarillo, el método que se usa. ${motivo} ${confia} El rango acertó el ${num(d.cobertura)} % de las veces en la prueba; lo ideal es 80 %.${d.cobertura < 70 ? " Se queda corto: la realidad puede salirse más de lo que muestra." : ""}`;
  };
  let extra;
  const D = partes[0][1];
  $("s-extra").hidden = !(T.capas || T.barras);
  $("s-extra-t").textContent = T.capas ?? T.barras ?? "";
  $("g-extra").style.display = T.capas ? "" : "none"; $("l-extra").hidden = !T.capas; $("s-extra-c").hidden = !T.capas; $("s-extra-b").hidden = !T.barras;
  if (T.barras) graficaBarras($("s-extra-b"), D.barras, v => num(v));
  if (T.capas) {
    const c = Object.entries(D.capas).sort((a, b) => b[1].at(-1) - a[1].at(-1));
    $("s-extra-c").replaceChildren(...c.map(([n], i) => {
      const s = document.createElement("span"), g = nodo("svg", {}); g.append(nodo("path", { d: "M0 6H28", class: "c" + i })); s.append(g, n); return s;
    }));
    extra = () => graficaLineas($("g-extra"), $("l-extra"), {
      x: D.fechas.map(k => +dia(k)), desdeCero: true, lineas: c.map(([, y], i) => ({ y, clase: "c" + i })), marcaY: v => num(v), marcaX: v => String(new Date(v).getFullYear()),
      marcasX: () => [2018, 2020, 2022, 2024, 2026].map(a => +new Date(a, 0, 1)),
      titulo: i => `${T.cuando(D.fechas[i])}: ${c.map(([n, y]) => `${n} ${num(y[i])}`).join("; ")}`, reposo: "Conexiones en todo el departamento.",
    });
    extra();
  }
  $("s-cual").onchange = pintar;
  pintar();
}

// ---------- Colegios ----------
const NOM = { OFICIAL: "Oficial", "NO OFICIAL": "Privado", COMPLETA: "jornada completa", "MAÑANA": "mañana", TARDE: "tarde", NOCHE: "noche", SABATINA: "sabatina", UNICA: "jornada única", URBANO: "urbano", RURAL: "rural" };
async function verColegios() {
  const d = await cargar("colegios"), grupos = d.grupos;
  if (!$("c-mun").options.length) llenar($("c-mun"), [...new Set(grupos.map(g => g.municipio))].sort((a, b) => a.localeCompare(b, "es")).map(m => [m, m]), "Armenia");
  const pintar = () => {
    const g = grupos[$("c-grupo").value];
    $("c-cifra").textContent = num(g.esperado) + " de 500";
    graficaBarras($("c-barras"), [["Lo que espera la IA", g.esperado, true], ["Promedio real, 2022", g.puntaje]], v => num(v));
    const k = g.puntaje - g.esperado;
    $("c-juicio").textContent = Math.abs(k) < 5 ? `Este grupo (${num(g.n)} estudiantes) sacó lo esperado.` : `Este grupo (${num(g.n)} estudiantes) quedó ${num(Math.abs(k))} puntos ${k > 0 ? "por encima" : "por debajo"} de lo esperado para colegios parecidos.`;
  };
  const cambiar = () => {
    llenar($("c-grupo"), grupos.map((g, i) => [i, g]).filter(([, g]) => g.municipio === $("c-mun").value).sort((a, b) => b[1].n - a[1].n)
      .map(([i, g]) => [i, `${NOM[g.naturaleza]}, ${NOM[g.jornada]}, ${NOM[g.zona]}`]));
    pintar();
  };
  $("c-mun").onchange = cambiar; $("c-grupo").onchange = pintar;
  if (!$("c-grupo").options.length) cambiar(); else pintar();
  graficaBarras($("c-municipios"), d.barras, v => num(v));
  $("c-prueba").textContent = `Prueba: entrenado con 2014 a 2019 y medido en ${d.medidas.grupos} grupos de 2022, falló en promedio ${num(d.medidas.error_modelo, 1)} puntos; repetir el último puntaje del grupo falló ${num(d.medidas.error_regla, 1)}. El valor de arriba ya incluye 2022. Fuente: ICFES, calendario A.`;
  redibujar.colegios = () => graficaLineas($("g-colegios"), $("l-colegios"), {
    x: d.anos, lineas: [{ y: d.privado, clase: "c0", puntos: true }, { y: d.oficial, clase: "c1", puntos: true }], marcaY: v => num(v), marcaX: String, marcasX: () => d.anos,
    titulo: i => `${d.anos[i]}: privados ${d.privado[i]}, oficiales ${d.oficial[i]}, diferencia ${d.privado[i] - d.oficial[i]}`, reposo: "Faltan 2018, 2020 y 2021 en los datos.",
  });
  redibujar.colegios();
}

// ---------- Navegación ----------
const VER = { simulador: () => Quindio.simulador.ver(), asistente: () => {}, inicio: verInicio, contratos: verContratos, negocios: verNegocios, colegios: verColegios };
redibujar.contratos = () => precio && calcular();
async function ir() {
  const h = location.hash.slice(1);
  actual = TEMAS.some(t => t[0] === h) ? h : "simulador";
  for (const a of $("temas").children) a.toggleAttribute("aria-current", a.hash === "#" + actual);
  for (const v of ["simulador", "asistente", "inicio", "contratos", "negocios", "serie", "colegios"]) $("v-" + v).hidden = v !== (SERIES[actual] ? "serie" : actual);
  try { await (SERIES[actual] ? verSerie(actual) : VER[actual]()); }
  catch (e) {
    console.error(e);
    const t = { simulador: "s-lema", inicio: "i-titulo", contratos: "centro", negocios: "n-titulo", colegios: "c-cifra" }[actual] ?? "s-titulo";
    $(t).textContent = "No se pudo cargar. Recarga la página.";
  }
}
$("temas").append(...TEMAS.map(([k, n]) => { const a = document.createElement("a"); a.href = "#" + k; a.textContent = n; return a; }));

const recordar = () => { try { localStorage.setItem("modelos-quindio", JSON.stringify(foto())); } catch {} };
const foto = () => ({ ...previo, ...(precio ? estado() : {}), texto: $("texto").value });
for (const f of ["datos", "f-negocio", "f-colegio"]) $(f).addEventListener("submit", e => e.preventDefault());
$("datos").addEventListener("input", e => {
  if (!precio) return;
  if (e.target.id === "entidad") modalidades();
  if (e.target.id === "valor") { const v = leerValor(); e.target.value = v ? num(v) : ""; }
  calcular(); recordar();
});
$("texto").addEventListener("input", () => { if (red) leerNegocio(); recordar(); });
addEventListener("hashchange", () => { ir(); scrollTo(0, 0); });
let ancho = innerWidth;
addEventListener("resize", () => { if (innerWidth !== ancho) { ancho = innerWidth; redibujar[actual]?.(); } });

const iniciar = d => {
  try { previo = JSON.parse(localStorage.getItem("modelos-quindio")) ?? {}; } catch {}
  delete previo.fecha;
  const { asistente, simulador, ...campos } = d ?? {};
  previo = { ...previo, ...campos };
  Quindio.asistente?.volver(asistente);
  Quindio.simulador?.volver(simulador);
  ir();
};
const hot = window.claude?.hot;
hot?.snapshot?.(() => ({ ...foto(), asistente: Quindio.asistente?.foto(), simulador: Quindio.simulador?.foto() }));
addEventListener("DOMContentLoaded", () => hot?.ready ? hot.ready(iniciar) : iniciar(hot?.data));
}
