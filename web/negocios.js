// Clasificador de texto: repite en el navegador lo que hace negocios/modelo.py.
function trozos(texto) {
  const t = texto.toLowerCase().normalize("NFD").replace(/\p{Mn}/gu, "").replace(/[^a-z0-9]+/g, " ").trim();
  const salida = [];
  for (const p of t ? t.split(" ") : []) {
    salida.push(p);
    const q = `<${p}>`;
    for (let i = 0; i + 4 <= q.length; i++) salida.push("#" + q.slice(i, i + 4));
  }
  return salida;
}

function prepararNegocios(m) {
  m.indice = new Map(m.palabras.map((p, i) => [p, i]));
  m.pesos = Int8Array.from(atob(m.pesos), c => c.charCodeAt(0));
  return m;
}

// Devuelve los códigos ordenados por probabilidad, o [] si no reconoce ninguna palabra.
function clasificar(m, texto) {
  const vistos = [...new Set(trozos(texto))].map(t => m.indice.get(t)).filter(i => i != null);
  if (!vistos.length) return [];
  const norma = Math.hypot(...vistos.map(i => m.idf[i])), n = m.palabras.length;
  const z = m.codigos.map((_, c) =>
    m.base[c] + m.escala[c] * vistos.reduce((s, i) => s + m.pesos[c * n + i] * m.idf[i] / norma, 0));
  const tope = Math.max(...z), e = z.map(v => Math.exp(v - tope)), total = e.reduce((a, b) => a + b);
  return m.codigos.map(([codigo, nombre], c) => ({ codigo, nombre, p: e[c] / total })).sort((a, b) => b.p - a.p);
}

if (typeof module !== "undefined") module.exports = { trozos, prepararNegocios, clasificar };
