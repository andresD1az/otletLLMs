"""Estima el valor de un contrato de servicios nuevo.

    python -m contratos.estimar --entidad "MUNICIPIO DE ARMENIA QUINDIO" \\
        --categoria V1.80111600 --dias 120
"""

import argparse

import pandas as pd

from .datos import CATEGORICAS, DIAS_MODELO, TIPO, agregar_variables
from .modelo import ModeloPrecio


def main():
    p = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    p.add_argument("--entidad", required=True, help="nombre exacto en SECOP II")
    p.add_argument("--categoria", required=True, help="código UNSPSC, p. ej. V1.80111600")
    p.add_argument("--dias", required=True, type=float, help="duración prevista")
    p.add_argument("--modalidad", default="Contratación directa")
    p.add_argument("--fecha", default=None, help="AAAA-MM-DD; por defecto, hoy")
    p.add_argument("--modelo", default="modelos/precio_contratos")
    a = p.parse_args()
    if not DIAS_MODELO[0] <= a.dias <= DIAS_MODELO[1]:
        p.error("--dias debe estar entre {} y {}: con menos, el precio no depende "
                "del tiempo; con más, hay muy pocos ejemplos".format(*DIAS_MODELO))

    modelo = ModeloPrecio.cargar(a.modelo)
    fila = {c: None for c in CATEGORICAS} | modelo.fichas.get(a.entidad, {}) | {
        "nombre_entidad": a.entidad,
        "codigo_de_categoria_principal": a.categoria,
        "tipo_de_contrato": TIPO,
        "modalidad_de_contratacion": a.modalidad,
        "dias": a.dias,
        "fecha": pd.Timestamp(a.fecha) if a.fecha else pd.Timestamp.now(),
    }
    d = agregar_variables(pd.DataFrame([fila]))
    for c in ["nombre_entidad", "codigo_de_categoria_principal",
              "modalidad_de_contratacion"]:
        if d[c].iloc[0] not in modelo.niveles[c]:
            print(f"Aviso: el modelo no conoce {c} = {d[c].iloc[0]!r}; estimará con menos información.")
    r = modelo.predecir(d).iloc[0]
    print(f"Valor estimado: ${r.centro:,.0f} COP")
    print(f"Rango probable: ${r.bajo:,.0f} a ${r.alto:,.0f} COP")


if __name__ == "__main__":
    main()
