// Calcula con los árboles de LightGBM exportados por construir_web.py.
const NIVELES = new WeakMap();

function codigos(m) {
  if (!NIVELES.has(m)) {
    NIVELES.set(m, Object.fromEntries(m.categoricas.map(c =>
      [c, new Map(m.niveles[c].map((v, i) => [v, i]))])));
  }
  return NIVELES.get(m);
}

function valorDeArbol(a, x) {
  let n = a.f.length ? 0 : -1;
  while (n >= 0) {
    const v = x[a.f[n]], u = a.u[n];
    let izquierda;
    if (Array.isArray(u)) izquierda = u.includes(v);
    else if (Number.isNaN(v)) izquierda = a.v[n] === 2 ? 0 <= u : a.v[n] === 1;
    else izquierda = v <= u;
    n = izquierda ? a.i[n] : a.d[n];
  }
  return a.h[-n - 1];
}

// `fila` trae las variables de contratos/datos.py; lo que falte queda vacío.
function predecir(m, fila) {
  const cod = codigos(m);
  const x = m.variables.map(c => {
    const v = cod[c] ? cod[c].get(fila[c]) : fila[c];
    return v == null ? NaN : v;
  });
  const suma = n => m.modelos[n].reduce((s, a) => s + valorDeArbol(a, x), 0);
  const centro = suma("centro"), duda = Math.max(suma("duda"), m.duda_minima);
  return {
    centro: Math.exp(centro),
    bajo: Math.exp(centro + Math.min(m.factores[0], 0) * duda),
    alto: Math.exp(centro + Math.max(m.factores[1], 0) * duda),
  };
}

// Arma la fila de un contrato de servicios, igual que contratos/estimar.py.
function filaDe(m, { entidad, categoria, modalidad, dias, fecha }) {
  const [a, mes, d] = fecha.split("-").map(Number);
  const diaDelAno = (Date.UTC(a, mes - 1, d) - Date.UTC(a, 0, 1)) / 864e5 + 1;
  return {
    ...m.fichas[entidad],
    nombre_entidad: entidad,
    codigo_de_categoria_principal: categoria,
    familia: categoria.slice(0, 7),
    tipo_de_contrato: "Prestación de servicios",
    modalidad_de_contratacion: modalidad,
    dias, mes, tiempo: a + diaDelAno / 366,
  };
}

if (typeof module !== "undefined") module.exports = { predecir, filaDe };
