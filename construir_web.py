"""Entrena todos los modelos y deja en `web/datos/` lo que lee la página.

    python construir_web.py            # los paquetes .zip deben estar en datos/
"""

import argparse
import base64
import json
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np
import pandas as pd

from contratos import datos as cd
from contratos.evaluar import evaluar as evaluar_precio
from contratos.modelo import DUDA_MINIMA, ModeloPrecio
from negocios import modelo as neg
from pronosticos import colegios, fuentes
from pronosticos.motor import evaluar
from simulador import historia


def redondo(a, n=1):
    """Listas para JSON; lo vacío queda como null."""
    a = np.round(np.asarray(a, dtype=float), n)
    return [None if not np.isfinite(v) else (int(v) if v == int(v) else float(v)) for v in a]


# --- Series ---------------------------------------------------------------

# nombre: (fuente, horizonte, periodos por ciclo, validación, prueba, frecuencia)
SERIES = {
    "internet": (fuentes.internet, 4, 4, 8, 8, "QS"),
    "vuelos": (fuentes.pasajeros_sin_pandemia, 6, 12, 18, 18, "MS"),
    "maxima": (lambda c: fuentes.temperatura(c, "maxima"), 3, 1, 90, 120, "D"),
    "minima": (lambda c: fuentes.temperatura(c, "minima"), 3, 1, 90, 120, "D"),
    "dengue": (fuentes.dengue, 4, 52, 52, 52, "7D"),
    "hurtos": (fuentes.hurtos, 3, 12, 24, 18, "MS"),
    "siniestros": (fuentes.siniestros, 3, 12, 10, 12, "MS"),
    "cosechas": (fuentes.cosechas, 1, 1, 4, 4, "YS"),
}


def barras(serie):
    return [[str(k), float(v)] for k, v in serie.items()]


def extra(nombre, carpeta):
    if nombre == "internet":
        t = fuentes.internet_tecnologia(carpeta)
        return {"fechas": [f"{f:%Y-%m-%d}" for f in t.index],
                "capas": {c: redondo(t[c], 0) for c in t}}
    if nombre == "vuelos":
        return {"barras": barras(fuentes.pasajeros_rutas(carpeta))}
    if nombre == "siniestros":
        return {"barras": barras(fuentes.siniestros_vehiculo(carpeta))}
    if nombre == "hurtos":
        t = fuentes.hurtos(carpeta).sum(axis=1)
        return {"barras": barras(t.groupby(t.index.year).sum())}
    if nombre == "dengue":
        t = fuentes.dengue(carpeta)["Quindío"].dropna()
        return {"barras": barras(t.groupby(t.index.year).sum())}
    return {}


def una_serie(nombre, carpeta):
    fuente, h, m, v, p, paso = SERIES[nombre]
    tabla = fuente(carpeta)
    r = evaluar(tabla, h, m, v, p)
    visible = fuentes.pasajeros(carpeta) if nombre == "vuelos" else tabla
    decimales = 1 if nombre in ("maxima", "minima") else 0
    corte = -240 if paso == "D" else None
    futuras = pd.date_range(tabla.index[-1], periods=h + 1, freq=paso)[1:]
    return {
        "fechas": [f"{f:%Y-%m-%d}" for f in tabla.index[corte:]],
        "futuras": [f"{f:%Y-%m-%d}" for f in futuras],
        "series": {
            c: {"real": redondo(visible[c].iloc[corte:], decimales),
                "prueba": redondo(r["prueba_un_paso"][:, j], decimales),
                "futuro": redondo(r["futuro"][:, j], decimales),
                "bajo": redondo(r["bajo"][:, j], decimales),
                "alto": redondo(r["alto"][:, j], decimales)}
            for j, c in enumerate(tabla)
        },
        **{k: r[k] for k in ("regla", "modelo", "elegido")},
        **{k: round(float(r[k]), 1) for k in
           ("error_regla", "error_modelo", "error_elegido", "cobertura")},
        **extra(nombre, carpeta),
    }


# --- Precio de contratos ----------------------------------------------------


def aplanar(raiz):
    """Un árbol como listas. Un hijo negativo, -k-1, apunta a la hoja k."""
    a = {"f": [], "u": [], "v": [], "i": [], "d": [], "h": []}

    def bajar(n):
        if "leaf_value" in n:
            a["h"].append(round(n["leaf_value"], 7))
            return -len(a["h"])
        k = len(a["f"])
        categorico = n["decision_type"] == "=="
        umbral = n["threshold"]
        a["f"].append(n["split_feature"])
        a["u"].append([int(c) for c in umbral.split("||")] if categorico else umbral)
        # Hacia dónde va un dato vacío: 1 izquierda, 0 derecha, 2 se trata como cero.
        vacio = 0 if categorico else (int(n["default_left"]) if n["missing_type"] == "NaN" else 2)
        a["v"].append(vacio)
        a["i"].append(None)
        a["d"].append(None)
        a["i"][k] = bajar(n["left_child"])
        a["d"][k] = bajar(n["right_child"])
        return k

    bajar(raiz)
    return a


def exportar_precio(modelo, d):
    combinaciones = d.groupby("nombre_entidad")["modalidad_de_contratacion"].value_counts()
    categorias = d["codigo_de_categoria_principal"].value_counts()
    return {
        "variables": cd.VARIABLES, "categoricas": cd.CATEGORICAS,
        "niveles": modelo.niveles, "fichas": modelo.fichas,
        "factores": modelo.factores, "duda_minima": DUDA_MINIMA,
        "dias": list(cd.DIAS_MODELO),
        "entidades": d["nombre_entidad"].value_counts().to_dict(),
        "modalidades": {e: g.droplevel(0).to_dict()
                        for e, g in combinaciones.groupby(level=0)},
        "categorias": categorias[categorias >= 20].to_dict(),
        "modelos": {
            n: [aplanar(t["tree_structure"]) for t in m.dump_model()["tree_info"]]
            for n, m in modelo.modelos.items()
        },
    }


def contratos_cortos(d):
    """Lo que de verdad se pagó en contratos de servicios de menos de 15 días."""
    d = d[(d["tipo_de_contrato"] == cd.TIPO) & (d["dias"] < cd.DIAS_MODELO[0])]
    grupo = pd.cut(d["dias"], [0, 2, 5, 14.99], labels=["1 a 2 días", "3 a 5 días", "6 a 14 días"])
    return [{"grupo": str(g), "n": len(v), "bajo": v.quantile(.1), "medio": v.median(),
             "alto": v.quantile(.9)} for g, v in d.groupby(grupo, observed=True)["valor"]]


def precio(carpeta):
    todo = cd.limpiar(cd.leer(Path(carpeta) / "contratacion.zip"))
    d = cd.para_modelo(todo)
    medidas = evaluar_precio(d)
    corte = d["fecha"].max() - pd.DateOffset(months=6)
    modelo = ModeloPrecio().ajustar(d[d["fecha"] < corte], d[d["fecha"] >= corte])
    return exportar_precio(modelo, d) | {
        "total": len(d), "cortos": contratos_cortos(todo),
        "medidas": json.loads(medidas.to_json(orient="records")),
    }


# --- Clasificador de negocios ------------------------------------------------


def exportar_negocios(m):
    """Pesos en enteros de 8 bits: cada código guarda su propia escala."""
    pesos = m.red.coef_
    escala = np.abs(pesos).max(axis=1) / 127
    enteros = np.round(pesos / escala[:, None]).astype(np.int8)
    palabras = m.vector.vocabulary_
    return {
        "codigos": [[c, m.nombres[c]] for c in m.codigos],
        "palabras": sorted(palabras, key=palabras.get),
        "idf": [round(float(v), 4) for v in m.vector.idf_],
        "base": [round(float(v), 5) for v in m.red.intercept_],
        "escala": [float(f"{v:.6g}") for v in escala],
        "pesos": base64.b64encode(enteros.tobytes()).decode(),
    }


def negocios(carpeta):
    d = neg.leer(Path(carpeta) / "economia_local.zip")
    top = d["nombre"].value_counts().head(8)
    return exportar_negocios(neg.Clasificador().ajustar(d)) | {
        "medidas": {k: round(float(v), 1) for k, v in neg.evaluar(d).items()},
        "barras": barras(top), "total": len(d),
    }


# --- Colegios ----------------------------------------------------------------


def saber(carpeta):
    g = colegios.tabla(carpeta)
    m = colegios.modelo(g)
    ultimo = g[g["ano"] == g["ano"].max()].copy()
    ultimo["esperado"] = m.predict(ultimo[colegios.GRUPO]).round(0)
    ultimo["puntaje"] = ultimo["puntaje"].round(0)
    prom = g.groupby(["ano", "naturaleza"])[["puntaje", "n"]].apply(
        lambda x: np.average(x["puntaje"], weights=x["n"])).unstack()
    por = g[g["ano"] == g["ano"].max()].groupby("municipio")[["puntaje", "n"]].apply(
        lambda x: np.average(x["puntaje"], weights=x["n"])).sort_values(ascending=False)
    return {"grupos": json.loads(ultimo.to_json(orient="records")),
            "medidas": {k: round(float(v), 1) for k, v in colegios.evaluar(g).items()},
            "anos": [int(a) for a in prom.index],
            "oficial": redondo(prom["OFICIAL"], 0), "privado": redondo(prom["NO OFICIAL"], 0),
            "barras": barras(por.round(0))}


TAREAS = {"precio": precio, "negocios": negocios, "colegios": saber}


def hacer(nombre, carpeta, salida):
    r = una_serie(nombre, carpeta) if nombre in SERIES else TAREAS[nombre](carpeta)
    ruta = Path(salida) / f"{nombre}.json"
    ruta.write_text(json.dumps(r, ensure_ascii=False, separators=(",", ":"),
                               default=lambda v: v.item()), "utf-8")
    return nombre, ruta.stat().st_size


def resumen(salida):
    """Error de la regla simple y de la IA en la prueba de cada modelo."""
    lee = lambda n: json.loads((Path(salida) / f"{n}.json").read_text("utf-8"))
    r = {n: [lee(n)["error_regla"], lee(n)["error_modelo"]] for n in SERIES}
    regla, ia = lee("precio")["medidas"][:2]
    r["precio"] = [regla["error mediano (COP)"], ia["error mediano (COP)"]]
    m = lee("negocios")["medidas"]
    r["negocios"] = [100 - m["regla_primero"], 100 - m["primero"]]
    m = lee("colegios")["medidas"]
    r["colegios"] = [m["error_regla"], m["error_modelo"]]
    (Path(salida) / "resumen.json").write_text(json.dumps(r), "utf-8")


def main():
    p = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    p.add_argument("--datos", default="datos")
    p.add_argument("--salida", default="web/datos")
    p.add_argument("--solo", nargs="*", help="nombres de los modelos que quieres rehacer")
    a = p.parse_args()
    Path(a.salida).mkdir(parents=True, exist_ok=True)
    nombres = a.solo or [*TAREAS, *SERIES]
    with ProcessPoolExecutor() as grupo:
        for nombre, peso in grupo.map(hacer, nombres, [a.datos] * len(nombres),
                                      [a.salida] * len(nombres)):
            print(f"{nombre}: {peso / 1000:,.0f} KB", flush=True)
    resumen(a.salida)
    futuro = historia.exportar(a.datos, a.salida)
    (Path(a.salida) / "historia.json").write_text(
        json.dumps(futuro, ensure_ascii=False, default=lambda v: v.item()), "utf-8")


if __name__ == "__main__":
    main()
