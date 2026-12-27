// Lee tablas pegadas o adjuntas y corre los modelos sobre cada fila.
const sinTildes = s => String(s ?? "").normalize("NFD").replace(/\p{Mn}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

// CSV o texto copiado de Excel. Respeta comillas y descubre el separador.
function leerTexto(texto) {
  texto = texto.replace(/^\ufeff/, "");
  const cabeza = texto.split(/\r?\n/, 1)[0];
  const sep = ["\t", ";", ",", "|"].map(c => [cabeza.split(c).length, c]).sort((a, b) => b[0] - a[0])[0][1];
  const filas = [];
  let fila = [], campo = "", dentro = false;
  for (let i = 0; i < texto.length; i++) {
    const c = texto[i];
    if (dentro) {
      if (c !== '"') campo += c;
      else if (texto[i + 1] === '"') { campo += '"'; i++; }
      else dentro = false;
    } else if (c === '"' && !campo) dentro = true;
    else if (c === sep) { fila.push(campo); campo = ""; }
    else if (c === "\n") { fila.push(campo); filas.push(fila); fila = []; campo = ""; }
    else if (c !== "\r") campo += c;
  }
  if (campo || fila.length) { fila.push(campo); filas.push(fila); }
  return comoTabla(filas);
}

function comoTabla(filas) {
  filas = filas.filter(f => f.some(v => String(v ?? "").trim() !== ""));
  if (filas.length < 2) throw new Error("La tabla necesita una fila de títulos y al menos una fila de datos.");
  const vistos = new Map();
  const columnas = filas[0].map((c, i) => {
    const n = String(c ?? "").trim() || `Columna ${i + 1}`, k = vistos.get(n) ?? 0;
    vistos.set(n, k + 1);
    return k ? `${n} (${k + 1})` : n;
  });
  return { columnas, filas: filas.slice(1).map(f => columnas.map((_, i) => f[i] ?? "")) };
}

// "$15.000.000", "15,000,000.50" o 15000000.
function numero(v) {
  if (typeof v === "number") return v;
  let t = String(v ?? "").replace(/[^\d.,-]/g, "");
  const p = t.lastIndexOf("."), c = t.lastIndexOf(",");
  if (p >= 0 && c >= 0) t = p > c ? t.replace(/,/g, "") : t.replace(/\./g, "").replace(",", ".");
  else if (p >= 0 || c >= 0) {
    const s = p >= 0 ? "." : ",", partes = t.split(s);
    t = partes.length > 2 || partes[1].length === 3 ? partes.join("") : partes.join(".");
  }
  return t && t !== "-" ? Number(t) : NaN;
}

// "4 Mes(es)", "90 días" o 90.
function duracion(v) {
  const n = typeof v === "number" ? v : Number(/\d+(?:[.,]\d+)?/.exec(v ?? "")?.[0].replace(",", "."));
  const u = /hor|dia|sem|mes|ano/.exec(sinTildes(v))?.[0] ?? "dia";
  return Math.round(n * { hor: 1 / 24, dia: 1, sem: 7, mes: 30, ano: 365 }[u]);
}

const dosCifras = n => String(n).padStart(2, "0");
// Decide por columna si las fechas vienen día/mes o mes/día.
function lectorDeFechas(valores) {
  const mesPrimero = valores.some(v => Number(/^\s*\d{1,2}[/-](\d{1,2})[/-]\d{4}/.exec(v)?.[1]) > 12);
  return v => {
    if (v instanceof Date) return isNaN(v) ? null : `${v.getFullYear()}-${dosCifras(v.getMonth() + 1)}-${dosCifras(v.getDate())}`;
    const t = String(v ?? "");
    let a, m, d, r = /(\d{4})-(\d{1,2})-(\d{1,2})/.exec(t);
    if (r) [, a, m, d] = r;
    else if ((r = /^\s*(\d{1,2})[/-](\d{1,2})[/-](\d{4})/.exec(t))) [, d, m, a] = r, mesPrimero && ([d, m] = [m, d]);
    else return null;
    return m >= 1 && m <= 12 && d >= 1 && d <= 31 ? `${a}-${dosCifras(m)}-${dosCifras(d)}` : null;
  };
}

const VACIAS = new Set("de del la el los las y e s a municipio municipal alcaldia quindio departamento".split(" "));
// Busca un nombre en la lista oficial. Solo responde cuando hay un único candidato claro.
function buscar(nombre, lista) {
  const t = sinTildes(nombre);
  if (!t) return null;
  const exacto = lista.find(e => sinTildes(e) === t);
  if (exacto) return exacto;
  const clave = s => sinTildes(s).split(" ").filter(p => !VACIAS.has(p));
  const pide = clave(nombre);
  if (!pide.length) return null;
  const alcaldia = /alcaldia|municipio/.test(t);
  const hay = lista.filter(e => { const c = clave(e); return pide.every(p => c.includes(p)) && (!alcaldia || /alcaldia|municipio/.test(sinTildes(e))); });
  if (hay.length === 1) return hay[0];
  const justos = hay.filter(e => clave(e).length === pide.length);
  return justos.length === 1 ? justos[0] : null;
}

function codigoCategoria(v) {
  const c = /\d{8}/.exec(String(v ?? ""))?.[0];
  return c ? "V1." + c : null;
}

const PISTAS = {
  entidad: /entidad/, categoria: /categoria|unspsc/, dias: /dura|dias|plazo/, valor: /valor|precio|monto/,
  fecha: /fecha.*firma|firma|fecha/, modalidad: /modalidad/, tipo: /tipo.*contrato/, descripcion: /descripcion|actividad|objeto|negocio/,
};
function adivinarColumnas(columnas) {
  const r = {};
  for (const [k, re] of Object.entries(PISTAS)) {
    const c = columnas.filter(n => re.test(sinTildes(n)) && !(k === "entidad" && /nit|codigo/.test(sinTildes(n))) && !(k === "dias" && /adicion/.test(sinTildes(n))));
    if (c.length) r[k] = c.find(n => k !== "valor" || /contrato/.test(sinTildes(n))) ?? c[0];
  }
  return r;
}

/* Revisa cada contrato contra el modelo de precio.
   usa: { entidad, categoria, dias, valor, fecha, modalidad, tipo } nombres de columna;
   fijos: los mismos campos con un valor para todas las filas;
   iguales: { "nombre en la tabla": "nombre o código oficial" }. */
async function revisarPrecios(m, predecirFila, tabla, usa, fijos = {}, iguales = {}, hoy, avance = () => {}) {
  const pos = {};
  for (const [k, n] of Object.entries(usa)) {
    if (!n) continue;
    pos[k] = tabla.columnas.findIndex(c => sinTildes(c) === sinTildes(n));
    if (pos[k] < 0) throw new Error(`No hay una columna "${n}". Las columnas son: ${tabla.columnas.join(", ")}.`);
  }
  for (const k of ["entidad", "categoria", "dias"]) if (pos[k] == null && !fijos[k]) throw new Error(`Falta saber la columna o el valor de: ${k}.`);
  if (pos.valor == null) throw new Error("Falta la columna con el valor de cada contrato.");
  const dato = (f, k) => pos[k] == null ? fijos[k] : f[pos[k]];
  const mapa = new Map(Object.entries(iguales).map(([a, b]) => [sinTildes(a), b]));
  const oficial = v => mapa.get(sinTildes(v)) ?? v;
  const entidades = Object.keys(m.entidades), memoria = new Map();
  const entidadDe = v => { const k = String(v ?? ""); if (!memoria.has(k)) memoria.set(k, buscar(oficial(k), entidades)); return memoria.get(k); };
  const fechaDe = lectorDeFechas(pos.fecha == null ? [] : tabla.filas.map(f => f[pos.fecha]));
  const modos = Object.keys(Object.assign({}, ...Object.values(m.modalidades)));
  const salida = [];
  for (let i = 0; i < tabla.filas.length; i++) {
    if (i % 250 === 0) { avance(i); await new Promise(r => setTimeout(r)); }
    const f = tabla.filas[i], entidad = entidadDe(dato(f, "entidad")), categoria = codigoCategoria(oficial(dato(f, "categoria")));
    const dias = duracion(dato(f, "dias")), valor = numero(dato(f, "valor"));
    const pedida = dato(f, "modalidad"), modalidad = pedida ? buscar(pedida, modos) : "Contratación directa";
    const tipo = dato(f, "tipo"), fecha = pos.fecha == null ? fijos.fecha ?? hoy : fechaDe(f[pos.fecha]);
    const motivo = tipo && !/servicio/.test(sinTildes(tipo)) ? "no es de servicios"
      : !entidad ? "entidad no reconocida" : !categoria ? "sin código de categoría"
      : !(dias > 0) ? "sin duración" : dias < m.dias[0] || dias > m.dias[1] ? `duración fuera de ${m.dias.join(" a ")} días`
      : !(valor > 0) ? "sin valor" : !fecha ? "fecha no reconocida"
      : !modalidad || !m.modalidades[entidad][modalidad] ? "modalidad sin ejemplos en esa entidad" : null;
    if (motivo) { salida.push({ i, resultado: "No se pudo revisar", motivo, entidad: dato(f, "entidad"), valor }); continue; }
    const r = predecirFila({ entidad, categoria, dias, fecha, modalidad });
    salida.push({
      i, entidad, categoria, dias, valor, estimado: r.centro, bajo: r.bajo, alto: r.alto, dif: 100 * (valor / r.centro - 1),
      resultado: valor > r.alto ? "Por encima" : valor < r.bajo ? "Por debajo" : "Dentro del rango",
      motivo: m.categorias[categoria] ? "" : "categoría con pocos ejemplos: menos confiable",
    });
  }
  return salida;
}

const contar = a => Object.fromEntries([...a.reduce((s, v) => s.set(v, (s.get(v) ?? 0) + 1), new Map())].sort((x, y) => y[1] - x[1]));

// La tabla original con las columnas del modelo al final, lista para Excel o Power BI.
function tablaRevisada(tabla, r) {
  const n = v => v == null || !isFinite(v) ? "" : Math.round(v);
  return {
    columnas: [...tabla.columnas, "Valor estimado", "Rango bajo", "Rango alto", "Diferencia %", "Resultado", "Nota"],
    filas: r.map(x => [...tabla.filas[x.i], n(x.estimado), n(x.bajo), n(x.alto), n(x.dif), x.resultado, x.motivo]),
  };
}

// Un texto que empieza por = + - @ se ejecutaría como fórmula al abrirlo en Excel.
const celda = v => {
  if (v instanceof Date) v = lectorDeFechas([])(v) ?? "";
  if (typeof v === "string" && /^[=+@\t]|^-(?![\d.,]+$)/.test(v)) v = "'" + v;
  return v ?? "";
};
function comoCSV({ columnas, filas }) {
  const c = v => { const t = String(celda(v)); return /[";\n\r]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; };
  return "\ufeff" + [columnas, ...filas].map(f => f.map(c).join(";")).join("\r\n");
}

if (typeof module !== "undefined") module.exports = {
  leerTexto, comoTabla, numero, duracion, lectorDeFechas, buscar, codigoCategoria, adivinarColumnas, revisarPrecios, tablaRevisada, comoCSV, celda, contar,
};
