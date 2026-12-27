"""Pronóstico de series con una prueba honesta.

Cada método predice los próximos H periodos usando solo lo que ya había pasado.
Se compara contra reglas simples: se elige con los periodos de validación y se
informa el error en periodos de prueba posteriores.
"""

import warnings

import numpy as np
import pandas as pd
from sklearn.linear_model import RidgeCV
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler
from statsmodels.tsa.holtwinters import ExponentialSmoothing

def _media(a):
    """Media por columna sin los vacíos; vacía si no hay ningún dato."""
    n = np.isfinite(a).sum(axis=0)
    return np.where(n > 0, np.nansum(a, axis=0) / np.maximum(n, 1), np.nan)


# --- Reglas simples -------------------------------------------------------


def ultimo(y, h, m):
    return np.repeat(pd.DataFrame(y).ffill().to_numpy()[-1:], h, axis=0)


def media_reciente(y, h, m):
    return np.repeat(_media(y[-max(3, min(m, 7)):])[None], h, axis=0)


def mismo_periodo(y, h, m):
    return np.stack([y[len(y) - m + (k % m)] for k in range(h)])


# --- Modelos ---------------------------------------------------------------


def suavizado(y, h, m):
    """Suavizado exponencial con tendencia amortiguada y, si alcanza, estación."""
    salida = []
    for s in np.log1p(y[-400:]).T:
        s = pd.Series(s).ffill().bfill().to_numpy()
        estacion = "add" if 1 < m <= 12 and len(s) >= 3 * m else None
        with warnings.catch_warnings():
            warnings.simplefilter("ignore")
            f = ExponentialSmoothing(
                s, trend="add", damped_trend=True, seasonal=estacion,
                seasonal_periods=m if estacion else None,
            ).fit()
        salida.append(np.expm1(f.forecast(h)))
    return np.column_stack(salida).clip(0)


def _rasgos(z, t, h, m, rezagos):
    """Rasgos del origen t (último dato visto) para predecir t+h, en cada serie."""
    nivel = _media(z[max(0, t - 2):t + 1])
    x = [z[t - k] - nivel for k in range(rezagos)]
    x.append(_media(z[max(0, t - max(m, 6) + 1):t + 1]) - nivel)
    if m > 1 and t + h - m >= 0:
        x.append(z[t + h - m] - nivel)
        angulo = 2 * np.pi * ((t + h) % m) / m
        x += [np.full(z.shape[1], np.sin(angulo)), np.full(z.shape[1], np.cos(angulo))]
    return np.column_stack(x), nivel


def regresion(y, h, m):
    """Regresión ridge común a todas las series: aprende cómo se corrige el nivel."""
    z = np.log1p(y)
    rezagos = 4 if len(y) > 30 else 2
    inicio = max(rezagos, m if m > 1 else 0)
    salida = []
    for k in range(1, h + 1):
        xs, ys = [], []
        for t in range(inicio, len(z) - k):
            x, nivel = _rasgos(z, t, k, m, rezagos)
            xs.append(x)
            ys.append(z[t + k] - nivel)
        x, obj = np.vstack(xs), np.concatenate(ys)
        bien = np.isfinite(x).all(axis=1) & np.isfinite(obj)
        modelo = make_pipeline(StandardScaler(), RidgeCV(np.logspace(-1, 4, 16)))
        modelo.fit(x[bien], obj[bien])
        x, nivel = _rasgos(z, len(z) - 1, k, m, rezagos)
        p = np.nan_to_num(nivel).copy()
        ok = np.isfinite(x).all(axis=1)
        if ok.any():
            p[ok] = nivel[ok] + modelo.predict(x[ok])
        salida.append(np.expm1(p))
    return np.stack(salida).clip(0)


def mezcla(y, h, m):
    return (suavizado(y, h, m) + regresion(y, h, m)) / 2


REGLAS = {"último dato": ultimo, "promedio reciente": media_reciente,
          "mismo periodo anterior": mismo_periodo}
MODELOS = {"suavizado exponencial": suavizado, "regresión con rezagos": regresion,
           "mezcla de modelos": mezcla}


def wape(real, pred):
    bien = np.isfinite(real) & np.isfinite(pred)
    return 100 * np.abs(pred - real)[bien].sum() / real[bien].sum()


def recorrer(y, metodo, h, m, origenes):
    """Pronósticos desde cada origen: arreglo [origen, horizonte, serie]."""
    return np.stack([metodo(y[:o], h, m) for o in origenes])


def reales(y, h, origenes):
    lleno = np.vstack([y, np.full((h, y.shape[1]), np.nan)])
    return np.stack([lleno[o:o + h] for o in origenes])


def evaluar(tabla, h, m, n_validacion, n_prueba):
    """`tabla`: fechas en filas, series en columnas. Devuelve medidas y pronóstico."""
    y = tabla.to_numpy(float)
    n = len(y)
    prueba = range(n - n_prueba, n)
    # La validación termina antes de que empiece la prueba, incluidos sus horizontes.
    validacion = range(n - n_prueba - n_validacion - h + 1, n - n_prueba - h + 1)
    reglas = {k: f for k, f in REGLAS.items() if m > 1 or k != "mismo periodo anterior"}
    metodos = reglas | MODELOS
    rv = reales(y, h, validacion)
    pv = {k: recorrer(y, f, h, m, validacion) for k, f in metodos.items()}
    ev = {k: wape(rv, p) for k, p in pv.items()}
    regla = min(reglas, key=ev.get)
    modelo = min(MODELOS, key=ev.get)

    rp = reales(y, h, prueba)
    pp = {k: recorrer(y, metodos[k], h, m, prueba) for k in {regla, modelo}}
    # Para pronosticar hoy se usa el que menos falló en todo lo evaluado. Los errores
    # que se informan son los de la prueba, con regla y modelo escogidos antes de verla.
    rt = np.concatenate([rv, rp])
    pt = {k: np.concatenate([pv[k], pp[k]]) for k in pp}
    elegido = min(pt, key=lambda k: wape(rt, pt[k]))

    def margen(real, pred):
        # Error típico en proporción, por horizonte y serie.
        r = np.log1p(real) - np.log1p(pred)
        return np.nanquantile(r, 0.1, axis=0), np.nanquantile(r, 0.9, axis=0)

    lo, hi = margen(rv, pv[elegido])
    z = np.log1p(pp[elegido])
    bien = np.isfinite(rp)
    dentro = (np.log1p(rp) >= z + lo - 1e-9) & (np.log1p(rp) <= z + hi + 1e-9)

    futuro = metodos[elegido](y, h, m)
    lo, hi = margen(rt, pt[elegido])
    lo, hi = np.minimum(lo, 0), np.maximum(hi, 0)
    return {
        "regla": regla, "modelo": modelo, "elegido": elegido,
        "error_regla": wape(rp, pp[regla]), "error_modelo": wape(rp, pp[modelo]),
        "error_elegido": wape(rp, pp[elegido]),
        "validacion": ev, "cobertura": 100 * dentro[bien].mean(),
        "origenes": n_prueba,
        "futuro": futuro,
        "bajo": np.expm1(np.log1p(futuro) + lo).clip(0),
        "alto": np.expm1(np.log1p(futuro) + hi),
        "prueba_un_paso": pp[elegido][:, 0, :],
    }
