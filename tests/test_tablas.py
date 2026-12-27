import json
import shutil
import subprocess
from pathlib import Path

import pytest

pytestmark = pytest.mark.skipif(not shutil.which("node"), reason="necesita Node")
JS = Path(__file__).parents[1] / "web" / "tablas.js"


def correr(codigo):
    codigo = f"const t = require({json.dumps(str(JS))}); (async () => {{ {codigo} }})().then(r => console.log(JSON.stringify(r)))"
    return json.loads(subprocess.check_output(["node", "-e", codigo]))


def test_lee_csv_con_comillas_y_tablas_de_excel():
    assert correr(r'''return t.leerTexto('\ufeffa;b;b\r\n"x;1";"di ""hola""\ny";3\r\n')''') == {
        "columnas": ["a", "b", "b (2)"], "filas": [["x;1", 'di "hola"\ny', "3"]]}
    assert correr(r'return t.leerTexto("a\tb\n1,5\t2").filas') == [["1,5", "2"]]


def test_numeros_y_duraciones():
    assert correr('return ["$15.000.000", "15,000,000.50", "15.000.000,50", "1500000.0", 7].map(t.numero)') == [
        15000000, 15000000.5, 15000000.5, 1500000, 7]
    assert correr('return ["4 Mes(es)", "90 días", 120, "1,5 meses", "1 Año(s)"].map(t.duracion)') == [120, 90, 120, 45, 365]


def test_fechas_decide_el_orden_por_columna():
    assert correr('return ["03/02/2026", "15/01/2026"].map(t.lectorDeFechas(["03/02/2026", "15/01/2026"]))') == ["2026-02-03", "2026-01-15"]
    assert correr('return ["03/02/2026", "01/15/2026"].map(t.lectorDeFechas(["03/02/2026", "01/15/2026"]))') == ["2026-03-02", "2026-01-15"]


def test_no_adivina_entidades_dudosas():
    lista = '["ALCALDIA MUNICIPIO DE CALARCA", "PERSONERIA DE CALARCA", "MUNICIPIO DE ARMENIA QUINDIO", "E.S.E HOSPITAL NORTE", "E.S.E HOSPITAL SUR"]'
    assert correr(f'return ["Alcaldía de Calarcá", "Calarcá", "Armenia", "Hospital", "Quindío"].map(n => t.buscar(n, {lista}))') == [
        "ALCALDIA MUNICIPIO DE CALARCA", "ALCALDIA MUNICIPIO DE CALARCA",
        "MUNICIPIO DE ARMENIA QUINDIO", None, None]


def test_csv_no_deja_formulas():
    assert correr('return t.comoCSV({columnas: ["a", "b"], filas: [["=1+1", "-5"], ["x;y", -3]]})') == (
        "\ufeffa;b\r\n'=1+1;-5\r\n\"x;y\";-3")


def test_revisa_y_explica_lo_que_no_puede():
    r = correr('''
        const m = { entidades: { A: 9 }, modalidades: { A: { "Contratación directa": 9 } }, categorias: {}, dias: [15, 365] };
        const tabla = t.leerTexto("Entidad;Categoría;Días;Valor\\nA;80111600;30;100\\nA;80111600;30;300\\nB;80111600;30;100\\nA;80111600;2;100\\nA;x;30;100");
        const f = () => ({ centro: 100, bajo: 80, alto: 150 });
        const r = await t.revisarPrecios(m, f, tabla, t.adivinarColumnas(tabla.columnas), {}, {}, "2026-01-01");
        return [r.map(x => x.resultado + ":" + x.motivo), t.tablaRevisada(tabla, r).filas[1]];
    ''')
    assert [x.split(":")[0] for x in r[0]] == ["Dentro del rango", "Por encima"] + ["No se pudo revisar"] * 3
    assert [x.split(":")[1] for x in r[0][2:]] == ["entidad no reconocida", "duración fuera de 15 a 365 días", "sin código de categoría"]
    assert r[1][4:9] == [100, 80, 150, 200, "Por encima"]
