"""Puntaje global promedio de Saber 11 por grupo de colegios (nunca por estudiante)."""

import numpy as np
import pandas as pd
from sklearn.compose import make_column_transformer
from sklearn.linear_model import RidgeCV
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import OneHotEncoder

from .fuentes import leer, municipio

GRUPO = ["municipio", "naturaleza", "jornada", "zona"]
MINIMO = 10  # estudiantes por grupo, para no describir a pocas personas


def tabla(carpeta):
    d = leer(carpeta, "educacion", "icfes_saber11")
    d = d[d["punt_global"].notna() & (d["cole_calendario"] == "A")
          & (d["periodo"] % 10).isin([2, 4])]  # la aplicación principal del calendario A
    d = d.rename(columns={"cole_naturaleza": "naturaleza", "cole_jornada": "jornada",
                          "cole_area_ubicacion": "zona"})
    d["municipio"] = municipio(d["cole_mcpio_ubicacion"])
    d["ano"] = d["periodo"] // 10
    g = d.groupby(["ano", *GRUPO])["punt_global"].agg(["mean", "size"]).reset_index()
    return g[g["size"] >= MINIMO].rename(columns={"mean": "puntaje", "size": "n"})


def modelo(g):
    m = make_pipeline(
        make_column_transformer((OneHotEncoder(handle_unknown="ignore"), GRUPO)),
        RidgeCV(np.logspace(-2, 3, 12)))
    m.fit(g[GRUPO], g["puntaje"], ridgecv__sample_weight=g["n"])
    return m


def evaluar(g):
    """Entrena con los años anteriores y mide con el último."""
    fin = g["ano"].max()
    antes, prueba = g[g["ano"] < fin], g[g["ano"] == fin]
    error = lambda p: np.average(np.abs(np.asarray(p) - prueba["puntaje"]), weights=prueba["n"])
    general = np.average(antes["puntaje"], weights=antes["n"])
    ultimo = antes.sort_values("ano").groupby(GRUPO)["puntaje"].last()
    previo = prueba.join(ultimo.rename("previo"), on=GRUPO)["previo"].fillna(general)
    return {"ano": int(fin), "grupos": len(prueba), "error_general": error(np.full(len(prueba), general)),
            "error_regla": error(previo), "error_modelo": error(modelo(antes).predict(prueba[GRUPO]))}
