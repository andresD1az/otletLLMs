"""Convierte el modelo entrenado en `web/modelo.json`, que la página web lee.

    python -m contratos.exportar_web datos/contratacion.zip
"""

import argparse
import json

import numpy as np

from .datos import CATEGORICAS, VARIABLES, leer, limpiar
from .modelo import ModeloPrecio

SERVICIOS = "Prestación de servicios"
MINIMO_CATEGORIA = 20  # contratos necesarios para ofrecer una categoría en la lista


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


def exportar(modelo, d):
    servicios = d[d["tipo_de_contrato"] == SERVICIOS]
    entidades = servicios["nombre_entidad"].value_counts()
    categorias = servicios["codigo_de_categoria_principal"].value_counts()
    return {
        "variables": VARIABLES,
        "categoricas": CATEGORICAS,
        "niveles": modelo.niveles,
        "margen": modelo.margen,
        "fichas": modelo.fichas,
        "entidades": entidades.to_dict(),
        "categorias": categorias[categorias >= MINIMO_CATEGORIA].to_dict(),
        "modelos": {
            n: [aplanar(t["tree_structure"]) for t in m.dump_model()["tree_info"]]
            for n, m in modelo.modelos.items()
        },
    }


def main():
    p = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    p.add_argument("datos", help="contratacion.zip o secop_ii_contratos.csv")
    p.add_argument("--modelo", default="modelos/precio_contratos")
    p.add_argument("--salida", default="web/modelo.json")
    a = p.parse_args()
    contenido = exportar(ModeloPrecio.cargar(a.modelo), limpiar(leer(a.datos)))
    with open(a.salida, "w", encoding="utf-8") as f:
        json.dump(contenido, f, ensure_ascii=False, separators=(",", ":"),
                  default=lambda x: x.item() if isinstance(x, np.generic) else str(x))
    print(f"Modelo exportado a {a.salida}")


if __name__ == "__main__":
    main()
