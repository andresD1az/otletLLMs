import numpy as np
import pandas as pd
import pytest

from pronosticos import motor


def serie(n=72):
    t = np.arange(n)
    azar = np.random.default_rng(0)
    y = 200 + 2 * t + 40 * np.sin(2 * np.pi * t / 12) + azar.normal(0, 2, n)
    return pd.DataFrame({"a": y, "b": 2 * y}, index=pd.date_range("2020-01-01", periods=n, freq="MS"))


@pytest.mark.parametrize("nombre", [*motor.REGLAS, *motor.MODELOS])
def test_ningun_metodo_ve_el_futuro(nombre):
    metodo = (motor.REGLAS | motor.MODELOS)[nombre]
    y = serie().to_numpy()
    cambiado = y.copy()
    cambiado[60:] = 1e6
    antes = motor.recorrer(y, metodo, 3, 12, [60])
    np.testing.assert_allclose(antes, motor.recorrer(cambiado, metodo, 3, 12, [60]))
    assert antes.shape == (1, 3, 2) and np.isfinite(antes).all()


def test_los_modelos_aprenden_tendencia_y_estacion():
    y = serie().to_numpy()
    origenes = range(60, 69)
    real = motor.reales(y, 3, origenes)
    regla = motor.wape(real, motor.recorrer(y, motor.ultimo, 3, 12, origenes))
    for metodo in motor.MODELOS.values():
        assert motor.wape(real, motor.recorrer(y, metodo, 3, 12, origenes)) < regla / 2
