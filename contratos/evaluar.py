"""Prueba honesta: entrena con el pasado y mide con contratos posteriores.

    python -m contratos.evaluar datos/contratacion.zip
"""

import argparse

import numpy as np
import pandas as pd

from .datos import leer, limpiar, para_modelo
from .modelo import ModeloPrecio, Referencia

INICIO_PRUEBA = "2026-01-01"
INICIO_VALIDACION = "2025-07-01"


def medidas(real, estimado):
    error = np.abs(np.asarray(estimado) - np.asarray(real))
    relativo = error / np.asarray(real)
    return {
        "error mediano (COP)": np.median(error),
        "error medio (COP)": error.mean(),
        "error mediano %": 100 * np.median(relativo),
        "a menos de 20 % (%)": 100 * (relativo <= 0.2).mean(),
    }


def separar(d):
    prueba = d["fecha"] >= INICIO_PRUEBA
    valida = (d["fecha"] >= INICIO_VALIDACION) & ~prueba
    return d[~prueba & ~valida], d[valida], d[prueba]


def evaluar(d):
    entrena, valida, prueba = separar(d)
    referencia = Referencia().ajustar(pd.concat([entrena, valida]))
    modelo = ModeloPrecio().ajustar(entrena, valida)
    base = pd.Series(referencia.predecir(prueba), prueba.index)
    pred = modelo.predecir(prueba)

    dias = prueba["dias"]
    grupos = {
        "Todos": dias > 0,
        "Sin modificar": ~prueba["modificado"],
        "15 a 60 días": dias <= 60,
        "61 a 180 días": dias.between(61, 180),
        "181 a 365 días": dias > 180,
    }
    filas = []
    for grupo, g in grupos.items():
        real = prueba["valor"][g]
        dentro = real.between(pred["bajo"][g], pred["alto"][g])
        filas.append({"grupo": grupo, "n": g.sum(), "método": "referencia",
                      **medidas(real, base[g])})
        filas.append({"grupo": grupo, "n": g.sum(), "método": "modelo",
                      **medidas(real, pred["centro"][g]),
                      "real dentro del rango (%)": 100 * dentro.mean()})
    return pd.DataFrame(filas)


def main():
    p = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    p.add_argument("datos", help="contratacion.zip o secop_ii_contratos.csv")
    a = p.parse_args()
    d = para_modelo(limpiar(leer(a.datos)))
    print(f"{len(d):,} contratos útiles")
    print(evaluar(d).round(1).to_string(index=False, float_format="{:,.1f}".format))


if __name__ == "__main__":
    main()
