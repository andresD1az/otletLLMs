import json
import shutil
import subprocess
from pathlib import Path

import numpy as np
import pandas as pd
import pytest

from construir_web import exportar_negocios
from negocios.modelo import Clasificador, trozos

EJEMPLOS = {
    "I5611": ("Restaurantes", ["restaurante", "venta de almuerzos", "comidas preparadas"]),
    "S9602": ("Peluquerías", ["peluquería", "salón de belleza y uñas", "barbería"]),
    "G4771": ("Ropa", ["venta de ropa", "almacén de prendas de vestir", "ropa usada"]),
}
PRUEBAS = ["Almuerzos y COMIDAS", "peluqeria", "Ropa, ropa y más ropa", "ñandú", "uñas!"]


def entrenar():
    filas = [(t, c, n) for c, (n, textos) in EJEMPLOS.items() for t in textos * 10]
    return Clasificador().ajustar(pd.DataFrame(filas, columns=["texto", "codigo", "nombre"]))


def test_trozos():
    assert trozos("Café") == ["cafe", "#<caf", "#cafe", "#afe>"]


def test_acierta_con_errores_de_escritura():
    m = entrenar()
    assert m.codigos[m.predecir(["peluqeria"])[0].argmax()] == "S9602"


@pytest.mark.skipif(not shutil.which("node"), reason="necesita Node")
def test_la_pagina_web_clasifica_igual_que_python(tmp_path):
    m = entrenar()
    (tmp_path / "m.json").write_text(json.dumps(exportar_negocios(m)), "utf-8")
    js = Path(__file__).parents[1] / "web" / "negocios.js"
    codigo = """
        const [, js, m, t] = process.argv, n = require(js);
        const modelo = n.prepararNegocios(JSON.parse(require("fs").readFileSync(m)));
        console.log(JSON.stringify(JSON.parse(t).map(x => n.clasificar(modelo, x))));
    """
    salida = json.loads(subprocess.check_output(
        ["node", "-e", codigo, str(js), str(tmp_path / "m.json"), json.dumps(PRUEBAS)]))
    for texto, web in zip(PRUEBAS, salida):
        if not web:  # la página no adivina cuando no reconoce nada
            assert not m.vector.transform([texto]).nnz
            continue
        web = {r["codigo"]: r["p"] for r in web}
        np.testing.assert_allclose([web[c] for c in m.codigos], m.predecir([texto])[0], atol=0.02)
