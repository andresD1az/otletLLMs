// Vista del simulador: mapa animado, eventos editables y preguntas "¿qué pasa si…?".
{
const $ = i => document.getElementById(i), U = Quindio, HASTA = 2035;
const crear = (t, clase, texto) => { const n = document.createElement(t); if (clase) n.className = clase; if (texto != null) n.textContent = texto; return n; };
const PUEBLOS = { Armenia: [4.534, -75.681], Buenavista: [4.36, -75.739], "Calarcá": [4.529, -75.634], Circasia: [4.618, -75.636], "Córdoba": [4.392, -75.688], Filandia: [4.674, -75.658], "Génova": [4.206, -75.79], "La Tebaida": [4.453, -75.789], Montenegro: [4.566, -75.751], Pijao: [4.334, -75.703], Quimbaya: [4.623, -75.763], Salento: [4.637, -75.571] };
const EDEN = [4.4528, -75.766];
const UNIDAD = { Pasajeros: "pasajeros en El Edén", Conexiones: "conexiones de internet", "Café": "toneladas de café", "Plátano": "toneladas de plátano", Aguacate: "toneladas de aguacate", Dengue: "casos de dengue" };
const NOMBRE = { Pasajeros: "Pasajeros", Conexiones: "Internet", "Café": "Café, t", "Plátano": "Plátano, t", Aguacate: "Aguacate, t", Dengue: "Dengue, casos" };
// nombre, evento inicial, campo que se edita y su unidad
const OPCIONES = [
  ["Cerrar el aeropuerto", { tipo: "cerrar_aeropuerto", ano: 2028, meses: 3 }, "meses", "meses"],
  ["Abrir una ruta aérea", { tipo: "ruta_nueva", ano: 2027, pasajeros: 35000 }, "pasajeros", "pasajeros al año"],
  ["Perder una ruta aérea", { tipo: "perder_ruta", ano: 2027, pasajeros: 35000 }, "pasajeros", "pasajeros al año"],
  ["Cambiar café por aguacate", { tipo: "sembrar", ano: 2028, cultivo: "Aguacate", hectareas: 2000, reemplaza: "Café" }, "hectareas", "hectáreas"],
  ["Sembrar más café", { tipo: "sembrar", ano: 2028, cultivo: "Café", hectareas: 2000 }, "hectareas", "hectáreas"],
  ["Mala cosecha", { tipo: "mala_cosecha", ano: 2029 }],
  ["Conectar más hogares", { tipo: "conectar", ano: 2027, conexiones: 10000 }, "conexiones", "conexiones"],
  ["Brote de dengue", { tipo: "brote_dengue", ano: 2027, menos_contagio_pct: 0, semana: 1 }, "menos_contagio_pct", "% menos contagio"],
];
const CAMPO = Object.fromEntries(OPCIONES.map(o => [o[1].tipo, o]));
function nombreDe(e) {
  if (e.tipo === "sembrar") return e.reemplaza ? `Cambiar ${e.reemplaza.toLowerCase()} por ${e.cultivo.toLowerCase()}` : `Sembrar más ${e.cultivo.toLowerCase()}`;
  if (e.tipo === "arrancar") return `Arrancar ${e.cultivo.toLowerCase()}`;
  if (e.tipo === "mala_cosecha") return e.cultivo ? `Mala cosecha de ${e.cultivo.toLowerCase()}` : "Mala cosecha de todo";
  if (e.tipo === "conectar" && e.municipio) return `Conectar hogares en ${e.municipio}`;
  if (e.tipo === "brote_dengue") return `Brote de dengue como el de 2024${e.semana > 1 ? `, con control desde la semana ${e.semana}` : ""}`;
  return CAMPO[e.tipo][0];
}

let p, base, sim, eventos = [], ano = HASTA, cual = "Pasajeros", futuro = null, reloj = null, control = null, puntos, claude = null;
const quieto = matchMedia("(prefers-reduced-motion: reduce)");
const corto = v => { const e = 10 ** Math.max(0, Math.floor(Math.log10(Math.abs(v) || 1)) - 2); return U.num(Math.round(v / e) * e); };
const indice = () => ano - p.base;
const valor = (k, s = sim) => futuro == null ? corte(s, k, indice()).medio : (s.valores[k] ?? s.area[k])[futuro][indice()];

function calcular() {
  sim = eventos.length ? simular(p, { eventos, hasta: HASTA }) : base;
  $("s-borrar").hidden = !eventos.length;
  mostrar();
}

// ---------- Cifras ----------
// La diferencia compara cada futuro con el mismo futuro sin eventos.
const efecto = (k, i) => cuantil(sim.valores[k].map((f, n) => f[i] - base.valores[k][n][i]), .5);
function mostrar() {
  const i = indice();
  $("s-ano").value = ano; $("s-anio").textContent = ano;
  $("s-lema").textContent = futuro != null ? `Un futuro posible del Quindío en ${ano}` : eventos.length ? `El Quindío en ${ano}, con tus cambios` : `El Quindío en ${ano}, si todo sigue como va`;
  $("s-cifras").replaceChildren(...INDICADORES.map(k => {
    const b = crear("button", "indicador"), c = corte(sim, k, i), d = futuro == null ? efecto(k, i) : sim.valores[k][futuro][i] - base.valores[k][futuro][i];
    b.type = "button"; b.dataset.k = k; b.setAttribute("aria-pressed", k === cual);
    const cambio = Math.abs(d) < 1 ? "" : `${d > 0 ? "+" : "−"}${corto(Math.abs(d))} por los cambios. `;
    b.append(crear("span", "", NOMBRE[k]), crear("b", "", corto(valor(k))), crear("span", "", i ? `${cambio}Entre ${corto(c.bajo)} y ${corto(c.alto)}` : "Punto de partida"));
    b.onclick = () => { cual = k; $("s-meta").value = ""; mostrar(); $("s-cifras").querySelector(`[data-k="${k}"]`).focus(); };
    return b;
  }));
  nube(); probable(); if (quieto.matches || !vivo) pintarMapa(0);
}
function probable() {
  const k = cual, i = indice(), escrito = Number($("s-meta").value.replace(/\D/g, "")), meta = escrito || Number(corto(corte(base, k, 0).medio).replace(/\D/g, ""));
  if (!escrito) $("s-meta").value = U.num(meta);
  const menos = $("s-lado").value === "menos", q = probabilidad(sim, k, ano, meta, menos);
  $("s-prob").textContent = q > 0 && q < 1 ? "Menos de 1 %" : `${U.num(q)} %`;
  $("s-prob-t").textContent = i ? `de los futuros simulados llega a ${ano} con ${menos ? "como mucho" : "al menos"} ${U.num(meta)} ${UNIDAD[k]}.` : "2026 es el punto de partida. Mueve el año para ver el futuro.";
}

// ---------- Nube de futuros ----------
function lienzo(c) {
  const r = devicePixelRatio || 1, w = c.clientWidth, h = c.clientHeight;
  if (!w) return null;
  if (c.width !== Math.round(w * r)) { c.width = Math.round(w * r); c.height = Math.round(h * r); }
  const x = c.getContext("2d"); x.setTransform(r, 0, 0, r, 0, 0); x.clearRect(0, 0, w, h);
  const cs = getComputedStyle(c), luz = document.createElement("i"); c.after(luz);
  const color = n => { luz.style.color = `var(--${n})`; return getComputedStyle(luz).color; };
  const colores = Object.fromEntries(["ink", "soft", "reja", "bg", "sun", "gris", "cafe", "platano", "aguacate", "dengue"].map(n => [n, color(n)]));
  luz.remove(); x.font = `13px ${cs.fontFamily}`;
  return { x, w, h, c: colores };
}
function nube() {
  const L = lienzo($("s-nube")); if (!L) return;
  const { x, w, h, c } = L, f = sim.valores[cual], tope = cuantil(f.flat(), .985) * 1.05, izq = 66, n = sim.anos.length - 1, hastaI = Math.max(indice(), 1);
  const X = i => izq + (w - izq - 12) * i / n, Y = v => h - 26 - (h - 38) * Math.min(v, tope) / tope;
  x.fillStyle = c.soft; x.strokeStyle = c.reja; x.lineWidth = 1; x.textAlign = "right";
  for (const v of pasosBonitos(0, tope, 4)) { x.beginPath(); x.moveTo(izq, Y(v)); x.lineTo(w - 12, Y(v)); x.stroke(); x.fillText(v >= 1e6 ? U.num(v / 1e6, 1) + " M" : U.num(v), izq - 8, Y(v) + 4); }
  x.textAlign = "center"; for (let i = 0; i <= n; i += w < 420 ? 3 : 1) x.fillText(sim.anos[i], Math.min(X(i), w - 18), h - 6);
  const linea = (y, color, ancho, hasta = hastaI) => { x.strokeStyle = color; x.lineWidth = ancho; x.beginPath(); for (let i = 0; i <= hasta; i++) x[i ? "lineTo" : "moveTo"](X(i), Y(y(i))); x.stroke(); };
  x.globalAlpha = .16; for (let j = 0; j < 160; j++) linea(i => f[j][i], c.ink, 1); x.globalAlpha = 1;
  if (eventos.length) { x.setLineDash([5, 5]); linea(i => corte(base, cual, i).medio, c.ink, 2); x.setLineDash([]); }
  const elegida = futuro == null ? i => corte(sim, cual, i).medio : i => f[futuro][i];
  linea(elegida, c.ink, 7); linea(elegida, c.sun, 4);
  $("s-nube-t").textContent = `400 futuros: ${UNIDAD[cual]}`;
  $("s-nube-n").textContent = `Cada línea gris es un futuro. En amarillo, ${futuro == null ? "el del medio" : "el que estás viendo"}.${eventos.length ? " La línea cortada es sin tus cambios." : ""}`;
}

// ---------- Mapa ----------
let vivo = 0;
function sembrarPuntos() {
  puntos = {};
  for (const k of CULTIVOS) for (const [m, parte] of Object.entries(p.d.reparto[k])) {
    const r = azar("punto", k, m);
    puntos[k + m] = Array.from({ length: 400 }, () => { const a = r() * 6.283, d = .012 + .05 * Math.sqrt(r()); return [Math.sin(a) * d, Math.cos(a) * d]; });
  }
}
function pintarMapa(t) {
  const L = lienzo($("s-mapa")); if (!L) return;
  const { x, w, h, c } = L, i = indice(), esc = Math.min((h - 60) / .56, (w - 20) / .33);
  const P = ([la, lo]) => [w / 2 + (lo + 75.686) * esc, h / 2 - (la - 4.44) * esc];
  const color = { "Café": c.cafe, "Plátano": c.platano, Aguacate: c.aguacate };
  for (const k of CULTIVOS) {
    const ha = futuro == null ? cuantil(sim.area[k].map(f => f[i]), .5) : sim.area[k][futuro][i];
    x.fillStyle = color[k];
    for (const [m, parte] of Object.entries(p.d.reparto[k])) {
      const n = Math.min(400, Math.round(ha * parte / 100)), [la, lo] = PUEBLOS[m];
      for (let j = 0; j < n; j++) { const q = puntos[k + m][j], [a, b] = P([la + q[0], lo + q[1]]); x.beginPath(); x.arc(a, b, 3, 0, 7); x.fill(); }
    }
  }
  const casos = valor("Dengue"), grave = casos > 1500, red = p.d.internet.municipios, suma = Object.values(red).reduce((s, v) => s + v.at(-1), 0);
  const extra = {}; for (const e of eventos) if (e.tipo === "conectar" && e.municipio && ano >= e.ano) extra[e.municipio] = (extra[e.municipio] ?? 0) + e.conexiones;
  const sueltas = Object.values(extra).reduce((s, v) => s + v, 0), todas = valor("Conexiones") - sueltas;
  x.textAlign = "center"; x.font = x.font.replace("13px", "600 14px");
  for (const [m, q] of Object.entries(PUEBLOS)) {
    const [a, b] = P(q), n = todas * red[m].at(-1) / suma + (extra[m] ?? 0), r = 4 + Math.sqrt(n) / 13;
    if (grave) { const onda = quieto.matches ? .5 : (t / 1400 + a / 90) % 1; x.strokeStyle = c.dengue; x.globalAlpha = 1 - onda; x.lineWidth = 3; x.beginPath(); x.arc(a, b, r + 6 + onda * 26, 0, 7); x.stroke(); x.globalAlpha = 1; }
    x.fillStyle = c.bg; x.strokeStyle = c.ink; x.lineWidth = 2; x.beginPath(); x.arc(a, b, r, 0, 7); x.fill(); x.stroke();
    x.lineWidth = 4; x.strokeStyle = c.bg; x.strokeText(m, a, b + r + 15); x.fillStyle = c.ink; x.fillText(m, a, b + r + 15);
  }
  // Aviones: salen de El Edén en abanico.
  const [ex, ey] = P(EDEN), cierre = eventos.find(e => e.tipo === "cerrar_aeropuerto" && e.ano === ano), n = Math.round(valor("Pasajeros") / 1e5);
  for (let j = 0; j < n; j++) {
    const ang = -2.5 + j * 2.399 % 2.1, fase = quieto.matches ? (j + 1) / (n + 1) : (t / 9000 + j / n) % 1, d = fase * h * .5, a = ex + Math.cos(ang) * d, b = ey + Math.sin(ang) * d;
    x.save(); x.globalAlpha = Math.min(1, 4 * (1 - fase)); x.translate(a, b); x.rotate(ang + Math.PI / 2); x.fillStyle = c.sun; x.strokeStyle = c.ink; x.lineWidth = 1.5;
    x.beginPath(); for (const [u, v] of [[0, -11], [2.5, -4], [11, 2], [11, 5], [2.5, 2], [2, 8], [5, 11], [-5, 11], [-2, 8], [-2.5, 2], [-11, 5], [-11, 2], [-2.5, -4]]) x.lineTo(u, v); x.closePath(); x.fill(); x.stroke(); x.restore();
  }
  x.textAlign = "right"; x.lineWidth = 4; x.strokeStyle = c.bg; const ed = cierre ? `El Edén, cerrado ${cierre.meses} ${cierre.meses === 1 ? "mes" : "meses"}` : "";
  if (ed) { x.textAlign = "left"; x.strokeText(ed, 8, 18); x.fillStyle = c.dengue; x.fillText(ed, 8, 18); }
  if (grave) { x.textAlign = "left"; x.strokeText(`Dengue: ${corto(casos)} casos`, 8, 38); x.fillStyle = c.dengue; x.fillText(`Dengue: ${corto(casos)} casos`, 8, 38); }
}
let ultimo = 0;
function animar(t) {
  if (quieto.matches || $("v-simulador").hidden || document.hidden) { vivo = 0; return; }
  if (t - ultimo > 40) { ultimo = t; pintarMapa(t); }
  vivo = requestAnimationFrame(animar);
}
const despertar = () => { if (!vivo && p && !quieto.matches) vivo = requestAnimationFrame(animar); };
document.addEventListener("visibilitychange", despertar);

function correr(hasta = HASTA) {
  clearInterval(reloj); reloj = null;
  $("s-play").textContent = "Pausa"; ano = p.base; mostrar();
  reloj = setInterval(() => { ano++; mostrar(); if (ano >= hasta) parar(); }, 900);
}
const parar = () => { clearInterval(reloj); reloj = null; $("s-play").textContent = "Simular"; };

// ---------- Eventos ----------
function listar() {
  $("s-eventos").replaceChildren(...eventos.map((e, n) => {
    const f = crear("div", "evento"), l = crear("label", "", nombreDe(e)), a = crear("select"), [, , campo, unidad] = CAMPO[e.tipo === "arrancar" ? "sembrar" : e.tipo], q = crear("button", "suave", "Quitar"), v = crear("div");
    a.id = `s-e${n}`; l.htmlFor = a.id; q.type = "button"; q.setAttribute("aria-label", "Quitar: " + nombreDe(e));
    a.append(...Array.from({ length: HASTA - p.base }, (_, i) => new Option(p.base + 1 + i))); a.value = e.ano;
    a.onchange = () => { e.ano = Number(a.value); calcular(); };
    if (campo) {
      const i = crear("input"); i.inputMode = "numeric"; i.value = U.num(e[campo]); i.setAttribute("aria-label", `${nombreDe(e)}: ${unidad}`);
      i.onchange = () => { e[campo] = Number(i.value.replace(/\D/g, "")); eventos = revisarEventos(p, eventos, HASTA); listar(); calcular(); };
      v.append(i, crear("span", "unidad", unidad));
    }
    q.onclick = () => { eventos.splice(n, 1); listar(); calcular(); };
    f.append(l, a, v, q);
    return f;
  }));
}
function poner(nuevos, indicador) {
  eventos = revisarEventos(p, nuevos, HASTA); futuro = null; $("s-medio").hidden = true;
  if (indicador) { cual = indicador; $("s-meta").value = ""; }
  listar(); calcular();
}
const TOCA = { cerrar_aeropuerto: "Pasajeros", ruta_nueva: "Pasajeros", perder_ruta: "Pasajeros", conectar: "Conexiones", brote_dengue: "Dengue" };
// Año en que ya se nota el evento: lo sembrado tarda en cosecharse.
const llega = e => Math.min(HASTA, e.ano + (e.tipo === "sembrar" ? ESPERA[e.cultivo] : 0));
const queToca = e => TOCA[e.tipo] ?? e.cultivo ?? "Café";

// ---------- Preguntas ----------
const herramienta = {
  name: "simular_futuro",
  description: "Corre 400 futuros del Quindío de 2026 a 2035 con los eventos dados y los muestra en el simulador. Devuelve por indicador el valor del medio, el rango de 8 de cada 10 futuros y el efecto de los eventos. Con meta, devuelve la probabilidad de lograrla. Llámala con todos los eventos juntos.",
  inputSchema: {
    type: "object", required: ["eventos"],
    properties: {
      eventos: { type: "array", description: "Vacío para ver el futuro sin cambios", items: { type: "object", required: ["tipo", "ano"], properties: {
        tipo: { type: "string", enum: ["cerrar_aeropuerto", "ruta_nueva", "perder_ruta", "sembrar", "arrancar", "mala_cosecha", "conectar", "brote_dengue"] }, ano: { type: "integer", description: "2027 a 2035" },
        meses: { type: "integer", description: "cerrar_aeropuerto" }, pasajeros: { type: "integer", description: "al año, para rutas" }, cultivo: { type: "string", enum: ["Café", "Plátano", "Aguacate"] }, hectareas: { type: "integer" },
        reemplaza: { type: "string", enum: ["Café", "Plátano", "Aguacate"], description: "sembrar en lugar de este cultivo" }, conexiones: { type: "integer" }, municipio: { type: "string" },
        menos_contagio_pct: { type: "integer", description: "brote_dengue: cuánto baja el contagio el control, 0 a 90" }, semana: { type: "integer", description: "brote_dengue: semana en que empieza el control" } } } },
      anos: { type: "array", items: { type: "integer" }, description: "otros años que quieres ver; los de los eventos y 2035 ya vienen" },
      meta: { type: "object", properties: { indicador: { type: "string", enum: INDICADORES }, ano: { type: "integer" }, valor: { type: "number" }, como_mucho: { type: "boolean" } } },
    },
  },
  async execute(e) {
    await cargarTodo();
    poner(e.eventos ?? [], e.meta?.indicador ?? (e.eventos?.[0] ? queToca(e.eventos[0]) : cual));
    const pedidos = [...new Set([...eventos.flatMap(x => [x.ano, llega(x)]), ...(e.anos ?? []), ...(e.meta ? [e.meta.ano] : []), HASTA].map(Number))].filter(a => a > p.base && a <= HASTA).slice(0, 6).sort();
    const r = { partida_2026: Object.fromEntries(INDICADORES.map(k => [k, Math.round(corte(base, k, 0).medio)])), anos: {} };
    for (const a of pedidos) {
      const i = a - p.base;
      r.anos[a] = Object.fromEntries(INDICADORES.map(k => { const c = corte(sim, k, i); return [k, { medio: Math.round(c.medio), bajo: Math.round(c.bajo), alto: Math.round(c.alto), efecto_de_los_eventos: Math.round(efecto(k, i)) }]; }));
    }
    if (e.meta && INDICADORES.includes(e.meta.indicador) && sim.anos.includes(Number(e.meta.ano))) r.probabilidad_de_la_meta_pct = Math.round(probabilidad(sim, e.meta.indicador, Number(e.meta.ano), Number(e.meta.valor), !!e.meta.como_mucho));
    r.unidades = UNIDAD;
    return r;
  },
};
function reglas() {
  const rutas = Object.entries(p.d.rutas.ciudades).map(([c, v]) => `${c} ${v.at(-1)}`).join(", ");
  return `Eres la voz del simulador del futuro del Quindío, Colombia. Los datos llegan a 2026 y se simula hasta 2035. Convierte la pregunta en eventos y llama simular_futuro. Luego explica en español claro qué pasaría.
- Máximo 90 palabras. Primero la respuesta, con el efecto de los eventos y el rango. Redondea las cifras.
- Toda cifra sale de la herramienta. No inventes efectos que no calcula: precios, empleo, turismo en hoteles, clima, delitos. Si preguntan por eso, dilo y simula lo más cercano que sí se puede.
- Si falta un dato, supón uno razonable y di cuál. Los temas se simulan por separado: un evento de uno no cambia los otros.
- Di que es un escenario, no una certeza. Si el rango es muy ancho, dilo. Lo recién sembrado se cosecha a los 2 años (plátano, 1).
- Si buscan cómo llegar a una meta, prueba hasta 3 veces con distintos eventos.
Tamaños útiles, pasajeros en 2025 por ruta: ${rutas}. Hectáreas sembradas en 2025: ${CULTIVOS.map(c => `${c} ${Math.round(p.cultivos[c].sembrada.at(-1))}`).join(", ")}. El brote de dengue de 2024 tuvo ${p.d.dengue.anual[2024]} casos; un año normal, unos 450.`;
}
async function preguntar(texto) {
  if (control) return control.abort();
  const r = $("s-respuesta"), b = $("s-preguntar");
  r.hidden = false; r.replaceChildren(crear("p", "estado", "Pensando…"));
  control = new AbortController(); b.textContent = "Parar";
  const t = crear("div", "texto");
  try {
    claude = await U.claude;
    if (!claude) throw { code: "sin_claude" };
    let listo = false;
    const { text } = await claude([{ role: "user", content: reglas() }, { role: "user", content: (eventos.length ? `[Eventos ya puestos: ${JSON.stringify(eventos)}]\n` : "") + texto }], {
      cache: false, signal: control.signal,
      tools: [{ ...herramienta, execute: async e => { r.replaceChildren(crear("p", "estado", "Simulando 400 futuros…")); const s = await herramienta.execute(e); const fin = eventos.length ? Math.max(...eventos.map(llega)) : HASTA; quieto.matches ? (ano = fin, mostrar()) : correr(fin); return s; } }],
      onText: ({ text }) => { if (!listo) { listo = true; } U.escribir(t, text); if (!t.isConnected) r.replaceChildren(t); },
    });
    U.escribir(t, text); r.replaceChildren(t);
  } catch (e) {
    console.error(e);
    if (e.code === "cancelled") r.hidden = !t.isConnected;
    else r.replaceChildren(crear("p", "falla", e.code === "sin_claude" ? "Para responder preguntas, abre esta página desde claude.ai con tu cuenta. Los botones de abajo sí funcionan aquí." : (U.ERRORES[e.code] ?? "Algo falló. Intenta otra vez.").replaceAll("de la tabla", "de abajo")));
  }
  control = null; b.textContent = "Preguntar";
}

// ---------- Conectar ----------
let carga;
const cargarTodo = () => carga ??= (async () => {
  p = preparar(await U.cargar("historia")); base = sim = simular(p, { hasta: HASTA }); sembrarPuntos();
  const b = probarPasado(p.d);
  $("s-prueba").textContent = `Me paré en ${U.num(b.casos)} momentos del pasado y simulé hasta cinco años adelante solo con lo que se sabía, en cultivos e internet. El rango acertó el ${U.num(b.dentro)} % de las veces; lo ideal es 80 %. A cinco años falló en promedio ${U.num(b.por_plazo[4].error)} %, contra ${U.num(b.por_plazo[4].regla)} % si uno supone que nada cambia. A uno y dos años no le gana a esa regla. Más allá de cinco años no se pudo comprobar.`;
})().catch(e => { carga = null; throw e; });

$("s-opciones").append(...OPCIONES.map(([n, e]) => { const b = crear("button", "suave", n); b.type = "button"; b.onclick = () => { if (!p) return; const libre = eventos.length < 8; if (libre) { poner([...eventos, { ...e }], queToca(e)); parar(); ano = llega(e); mostrar(); } }; return b; }));
$("s-play").onclick = () => p && (reloj ? parar() : correr());
$("s-ano").addEventListener("input", e => { if (!p) return; parar(); ano = Number(e.target.value); mostrar(); });
$("s-otro").onclick = () => { if (!p) return; futuro = Math.floor(Math.random() * 400); $("s-medio").hidden = false; quieto.matches ? mostrar() : correr(); };
$("s-medio").onclick = () => { futuro = null; $("s-medio").hidden = true; mostrar(); };
$("s-borrar").onclick = () => { poner([]); };
$("s-meta").addEventListener("input", e => { const v = Number(e.target.value.replace(/\D/g, "")); e.target.value = v ? U.num(v) : ""; if (v && p) probable(); });
$("s-lado").addEventListener("change", () => p && probable());
$("s-forma").addEventListener("submit", e => { e.preventDefault(); const t = $("s-pregunta").value.trim(); if (control || (t && p)) preguntar(t); else $("s-pregunta").focus(); });
U.redibujar.simulador = () => p && mostrar();

U.simulador = {
  herramienta,
  async ver() { await cargarTodo(); if (pendiente) { const d = pendiente; pendiente = null; try { ano = d.ano ?? HASTA; poner(d.eventos ?? [], d.cual); } catch (e) { console.error(e); } } else { listar(); mostrar(); } despertar(); },
  foto: () => ({ eventos, ano, cual, pregunta: $("s-pregunta").value }),
  volver: d => { if (d) { pendiente = d; $("s-pregunta").value = d.pregunta ?? ""; } },
};
let pendiente = null;
}
