// Gráficas en SVG. Los textos entran con textContent, nunca como HTML.
const SVG = "http://www.w3.org/2000/svg";
function nodo(tipo, atributos, texto) {
  const n = document.createElementNS(SVG, tipo);
  for (const [k, v] of Object.entries(atributos)) n.setAttribute(k, v);
  if (texto != null) n.textContent = texto;
  return n;
}

function pasosBonitos(min, max, n) {
  const bruto = (max - min || 1) / n, e = 10 ** Math.floor(Math.log10(bruto));
  const paso = [1, 2, 5, 10].map(k => k * e).find(k => k >= bruto);
  const r = [];
  for (let v = Math.ceil(min / paso) * paso; v <= max + paso * 1e-6; v += paso) r.push(v);
  return r;
}

/* g = { x: [números], lineas: [{ y, clase, nombre }], banda: { y0, y1 }, puntos,
         desdeCero, marcaX: v => texto, marcaY: v => texto, titulo: i => texto, marcasX } */
function graficaLineas(svg, lectura, g) {
  const W = svg.clientWidth, H = svg.clientHeight;
  if (!W) return;
  svg.replaceChildren();
  const todos = [...g.lineas.flatMap(l => l.y), ...(g.banda ? [...g.banda.y0, ...g.banda.y1] : [])].filter(v => v != null);
  let lo = g.desdeCero ? 0 : Math.min(...todos), hi = Math.max(...todos);
  const aire = (hi - lo) * .06; hi += aire; if (!g.desdeCero) lo -= aire;
  const marcas = pasosBonitos(lo, hi, 4), izq = 12 + 8 * Math.max(...marcas.map(v => g.marcaY(v).length));
  const x0 = g.x[0], x1 = g.x.at(-1), X = v => izq + (W - izq - 14) * (v - x0) / (x1 - x0 || 1);
  const Y = v => 10 + (H - 42) * (1 - (v - lo) / (hi - lo));
  for (const v of marcas) {
    svg.append(nodo("line", { x1: izq, x2: W - 14, y1: Y(v), y2: Y(v), class: "reja" }),
      nodo("text", { x: izq - 8, y: Y(v) + 5, "text-anchor": "end" }, g.marcaY(v)));
  }
  let ultimoX = -99;
  for (const v of g.marcasX(Math.max(2, Math.floor(W / 95)))) {
    if (X(v) - ultimoX < 62 || X(v) > W - 24) continue;
    ultimoX = X(v);
    svg.append(nodo("text", { x: Math.max(X(v), izq + 14), y: H - 8, "text-anchor": "middle" }, g.marcaX(v)));
  }
  const camino = y => {
    let d = "", pluma = "M";
    y.forEach((v, i) => { if (v == null) pluma = "M"; else { d += `${pluma}${X(g.x[i]).toFixed(1)} ${Y(v).toFixed(1)}`; pluma = "L"; } });
    return d;
  };
  if (g.banda) {
    const k = g.x.map((_, i) => i).filter(i => g.banda.y0[i] != null);
    const p = [...k.map(i => [X(g.x[i]), Y(g.banda.y1[i])]), ...k.reverse().map(i => [X(g.x[i]), Y(g.banda.y0[i])])];
    svg.append(nodo("polygon", { points: p.map(q => q.map(v => v.toFixed(1)).join(",")).join(" "), class: "banda" }));
  }
  for (const l of g.lineas) {
    svg.append(nodo("path", { d: camino(l.y), class: l.clase }));
    if (l.puntos) l.y.forEach((v, i) => v != null && svg.append(nodo("circle", { cx: X(g.x[i]), cy: Y(v), r: 4, class: "punto" })));
  }
  const guia = nodo("line", { y1: 8, y2: H - 30, class: "guia", visibility: "hidden" });
  svg.append(guia);
  const leer = e => {
    const px = e.clientX - svg.getBoundingClientRect().left;
    let i = 0;
    g.x.forEach((v, k) => { if (Math.abs(X(v) - px) < Math.abs(X(g.x[i]) - px)) i = k; });
    guia.setAttribute("x1", X(g.x[i])); guia.setAttribute("x2", X(g.x[i])); guia.setAttribute("visibility", "visible");
    lectura.textContent = g.titulo(i);
  };
  svg.onpointermove = svg.onpointerdown = leer;
  svg.onpointerleave = () => { guia.setAttribute("visibility", "hidden"); lectura.textContent = g.reposo; };
  lectura.textContent = g.reposo;
}

// filas = [[nombre, valor, destacada]]
function graficaBarras(caja, filas, formato) {
  const tope = Math.max(...filas.map(f => f[1]));
  caja.replaceChildren(...filas.map(([nombre, valor, destacada]) => {
    const f = document.createElement("div"), n = document.createElement("span"), r = document.createElement("i"), v = document.createElement("b");
    f.className = "fila" + (destacada ? " si" : "");
    n.textContent = nombre; v.textContent = formato(valor);
    r.style.setProperty("--w", Math.max(.5, 100 * valor / tope) + "%");
    f.append(n, r, v);
    return f;
  }));
}
