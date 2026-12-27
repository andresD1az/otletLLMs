import json
import shutil
import subprocess
from pathlib import Path

import numpy as np
import pandas as pd
import pytest

from contratos.datos import VARIABLES, duracion_en_dias, limpiar
from contratos.evaluar import separar
from contratos.exportar_web import exportar
from contratos.modelo import ModeloPrecio, Referencia


def crudo(n=1200):
    """Contratos inventados: el valor es una tarifa por categoría por los días."""
    azar = np.random.default_rng(0)
    dias = azar.integers(30, 300, n)
    cat = azar.choice(["V1.80111600", "V1.81101500"], n)
    tarifa = np.where(cat == "V1.80111600", 100_000, 300_000)
    fechas = pd.date_range("2024-01-01", "2026-06-30", periods=n)
    return pd.DataFrame({
        "nombre_entidad": azar.choice(["A", "B"], n), "ciudad": "Armenia",
        "orden": "Territorial", "sector": "x", "rama": "x",
        "codigo_de_categoria_principal": cat,
        "tipo_de_contrato": "Prestación de servicios",
        "modalidad_de_contratacion": "Contratación directa",
        "origen_de_los_recursos": "x", "destino_gasto": "x",
        "estado_contrato": "Cerrado", "dias_adicionados": "0",
        "fecha_de_firma": fechas.astype(str),
        "duraci_n_del_contrato": [f"{d} Dia(s)" for d in dias],
        "valor_del_contrato": (tarifa * dias * azar.uniform(0.9, 1.1, n)).round().astype(int).astype(str),
    })


def test_duracion():
    texto = pd.Series(["4 Mes(es)", "90 Dia(s)", "1 Año(s)", "2 Semana(s)", "No definido", "Dia(s)", "0 Dia(s)"])
    dias = duracion_en_dias(texto)
    assert dias[:4].tolist() == [120, 90, 365, 14]
    assert dias[4:].isna().all()


def test_limpiar_quita_borradores_y_valores_imposibles():
    d = crudo(10)
    d.loc[0, "estado_contrato"] = "Borrador"
    d.loc[1, "valor_del_contrato"] = "0"
    d.loc[2, "fecha_de_firma"] = None
    assert len(limpiar(d)) == 7


def test_la_prueba_es_posterior_al_entrenamiento():
    entrena, valida, prueba = separar(limpiar(crudo()))
    assert entrena["fecha"].max() < valida["fecha"].min()
    assert valida["fecha"].max() < prueba["fecha"].min()


def test_modelo_aprende_guarda_y_carga(tmp_path):
    entrena, valida, prueba = separar(limpiar(crudo()))
    modelo = ModeloPrecio().ajustar(entrena, valida)
    pred = modelo.predecir(prueba)
    assert (np.abs(pred["centro"] / prueba["valor"] - 1)).median() < 0.15
    assert (pred["bajo"] <= pred["centro"]).all() and (pred["centro"] <= pred["alto"]).all()
    modelo.guardar(tmp_path / "año")
    otra = ModeloPrecio.cargar(tmp_path / "año").predecir(prueba)
    pd.testing.assert_frame_equal(pred, otra)


def test_categorias_nuevas_y_duracion_vacia_no_fallan():
    entrena, valida, prueba = separar(limpiar(crudo()))
    nuevo = prueba.head(1).assign(nombre_entidad="NUEVA", dias=np.nan)
    assert np.isfinite(ModeloPrecio().ajustar(entrena, valida).predecir(nuevo)).all().all()
    assert np.isfinite(Referencia().ajustar(entrena).predecir(nuevo)).all()


@pytest.mark.skipif(not shutil.which("node"), reason="necesita Node")
def test_la_pagina_web_calcula_igual_que_python(tmp_path):
    d = limpiar(crudo())
    entrena, valida, prueba = separar(d)
    modelo = ModeloPrecio().ajustar(entrena, valida)
    prueba = prueba.copy()
    prueba.iloc[0, prueba.columns.get_loc("dias")] = np.nan
    prueba.iloc[1, prueba.columns.get_loc("nombre_entidad")] = "NUEVA"
    (tmp_path / "m.json").write_text(json.dumps(exportar(modelo, d)), "utf-8")
    prueba[VARIABLES].to_json(tmp_path / "f.json", orient="records")
    js = Path(__file__).parents[1] / "web" / "modelo.js"
    codigo = """
        const [, js, m, f] = process.argv, fs = require("fs");
        const leer = r => JSON.parse(fs.readFileSync(r));
        const modelo = leer(m);
        console.log(JSON.stringify(leer(f).map(x => require(js).predecir(modelo, x))));
    """
    salida = subprocess.check_output(
        ["node", "-e", codigo, str(js), str(tmp_path / "m.json"), str(tmp_path / "f.json")])
    web = pd.DataFrame(json.loads(salida))[["bajo", "centro", "alto"]]
    np.testing.assert_allclose(web, modelo.predecir(prueba), rtol=1e-5)
