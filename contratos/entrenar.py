"""Entrena el modelo final con todos los contratos y lo guarda.

    python -m contratos.entrenar datos/contratacion.zip
"""

import argparse

import pandas as pd

from .datos import leer, limpiar, para_modelo
from .modelo import ModeloPrecio


def main():
    p = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    p.add_argument("datos", help="contratacion.zip o secop_ii_contratos.csv")
    p.add_argument("--salida", default="modelos/precio_contratos")
    a = p.parse_args()
    d = para_modelo(limpiar(leer(a.datos)))
    corte = d["fecha"].max() - pd.DateOffset(months=6)  # los últimos 6 meses validan
    modelo = ModeloPrecio().ajustar(d[d["fecha"] < corte], d[d["fecha"] >= corte])
    modelo.guardar(a.salida)
    print(f"Modelo entrenado con {len(d):,} contratos y guardado en {a.salida}")


if __name__ == "__main__":
    main()
