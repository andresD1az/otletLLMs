import json
import shutil
import subprocess
from pathlib import Path

import pytest

pytestmark = pytest.mark.skipif(not shutil.which("node"), reason="necesita Node")
JS = Path(__file__).parents[1] / "web" / "simulacion.js"

HISTORIA = {
    "pasajeros": {str(a): v for a, v in zip(range(2017, 2027), [400, 420, 410, 100, 300, 450, 480, 470, 500, 510])},
    "rutas": {"ciudades": {}},
    "cultivos": {c: {"ano": 2007, "sembrada": [1000 + 10 * i for i in range(19)],
                     "cosechada": [900 + 9 * i for i in range(19)],
                     "toneladas": [(900 + 9 * i) * (2 + i % 2 / 10) for i in range(19)]}
                 for c in ["Café", "Plátano", "Aguacate"]},
    "internet": {"ano": 2017, "municipios": {"Armenia": [5000 + 200 * i + 30 * (i % 3) for i in range(10)]}},
    "dengue": {"anual": {"2017": 100, "2018": 90, "2019": 120, "2024": 3000},
               "semanas": [10] * 26 + [int(10 * 1.2 ** min(i, 52 - i, 20)) for i in range(52)]},
}


def correr(codigo):
    codigo = f"const s = require({json.dumps(str(JS))}), d = {json.dumps(HISTORIA)}, p = s.preparar(d); {codigo}"
    return json.loads(subprocess.check_output(["node", "-e", codigo]))


def ver(eventos, indicador, ano):
    return correr(f"""
        const b = s.simular(p), e = s.simular(p, {{ eventos: {json.dumps(eventos)} }}), i = {ano} - 2026;
        console.log(JSON.stringify([b, e].map(x => x.valores[{json.dumps(indicador)}].map(f => f[i]))));
    """)


def test_mismos_datos_mismo_futuro():
    assert correr("console.log(JSON.stringify([s.simular(p), s.simular(p)]))")[0] == correr(
        "console.log(JSON.stringify(s.simular(p)))")


def test_un_evento_solo_cambia_su_tema_y_desde_su_ano():
    cierre = [{"tipo": "cerrar_aeropuerto", "ano": 2030, "meses": 6}]
    antes, con = ver(cierre, "Pasajeros", 2029)
    assert antes == con
    antes, con = ver(cierre, "Pasajeros", 2030)
    assert con == pytest.approx([v / 2 for v in antes])
    antes, con = ver(cierre, "Café", 2030)
    assert antes == con


def test_sembrar_tarda_en_cosecharse_y_reemplazar_quita():
    siembra = [{"tipo": "sembrar", "ano": 2028, "cultivo": "Aguacate", "hectareas": 200, "reemplaza": "Café"}]
    antes, con = ver(siembra, "Aguacate", 2029)
    assert con == pytest.approx(antes)
    antes, con = ver(siembra, "Aguacate", 2030)
    assert all(b > a for a, b in zip(antes, con))
    antes, con = ver(siembra, "Café", 2028)
    assert all(b < a for a, b in zip(antes, con))


def test_controlar_el_dengue_antes_evita_mas_casos():
    def casos(**control):
        x = sorted(ver([{"tipo": "brote_dengue", "ano": 2027, **control}], "Dengue", 2027)[1])
        return x[len(x) // 2]
    libre, tarde, pronto = casos(), casos(menos_contagio_pct=20, semana=20), casos(menos_contagio_pct=20, semana=5)
    assert pronto < tarde < libre
    assert libre == pytest.approx(sum(HISTORIA["dengue"]["semanas"][26:]), rel=0.25)


def test_rechaza_eventos_imposibles():
    r = correr("""console.log(JSON.stringify([{tipo:"ruta_nueva",ano:2020},{tipo:"terremoto",ano:2030},{tipo:"sembrar",ano:2030}].map(e => {
        try { s.simular(p, { eventos: [e] }); return "pasó"; } catch (x) { return "error"; } })))""")
    assert r == ["error"] * 3
