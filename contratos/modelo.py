"""Referencia simple y modelo de precio con rango."""

import json
from pathlib import Path

import lightgbm as lgb
import numpy as np
import pandas as pd

from .datos import VARIABLES, fichas_de, matriz, niveles_de

COBERTURA = 0.8
PARAMETROS = dict(
    learning_rate=0.05, num_leaves=127, min_data_in_leaf=20,
    cat_smooth=20, seed=1, deterministic=True, force_row_wise=True, verbose=-1,
)
# Huber resiste los valores extremos y, a diferencia de L1, permite exigir que un
# contrato más largo nunca valga menos que uno igual y más corto.
CENTRO = PARAMETROS | dict(
    objective="huber", alpha=0.3,
    monotone_constraints=[int(v == "dias") for v in VARIABLES],
    monotone_constraints_method="advanced",
)
DUDA = PARAMETROS | dict(objective="regression", num_leaves=31, min_data_in_leaf=100)
DUDA_MINIMA = 0.02


class Referencia:
    """Tarifa diaria mediana por entidad y categoría, multiplicada por los días."""

    GRUPOS = [
        ["nombre_entidad", "codigo_de_categoria_principal", "tipo_de_contrato"],
        ["codigo_de_categoria_principal", "tipo_de_contrato"],
        ["tipo_de_contrato"],
    ]

    def ajustar(self, d):
        d = d.assign(tarifa=d["valor"] / d["dias"].clip(lower=1))
        self.tablas = [d.groupby(g)["tarifa"].median().rename("m") for g in self.GRUPOS]
        self.tarifa = d["tarifa"].median()
        self.valor = d["valor"].median()
        return self

    def predecir(self, d):
        tarifa = pd.Series(np.nan, index=d.index)
        for grupo, tabla in zip(self.GRUPOS, self.tablas):
            tarifa = tarifa.fillna(d[grupo].join(tabla, on=grupo)["m"])
        estimado = tarifa.fillna(self.tarifa) * d["dias"].clip(lower=1)
        return estimado.fillna(self.valor).to_numpy()


class ModeloPrecio:
    """LightGBM sobre el logaritmo del valor, y otro que aprende cuánto suele fallar."""

    def ajustar(self, entrena, valida):
        """`valida`, posterior a `entrena`, fija el número de árboles y calibra el
        rango. Luego se reentrena con todo."""
        niveles = niveles_de(entrena)
        xe, ye = matriz(entrena, niveles), np.log(entrena["valor"].to_numpy())
        xv, yv = matriz(valida, niveles), np.log(valida["valor"].to_numpy())
        a = lgb.Dataset(xe, ye)
        m = lgb.train(CENTRO, a, 1500, [lgb.Dataset(xv, yv, reference=a)],
                      callbacks=[lgb.early_stopping(50, verbose=False)])
        resto = yv - m.predict(xv)

        # La duda se aprende en media validación y el rango se calibra en la otra.
        mitad = np.random.default_rng(1).random(len(xv)) < 0.5
        g = lgb.train(DUDA, lgb.Dataset(xv[mitad], np.abs(resto[mitad])), 60)
        r = resto[~mitad] / np.maximum(g.predict(xv[~mitad]), DUDA_MINIMA)
        cola = (1 - COBERTURA) / 2
        self.factores = [float(q) for q in np.quantile(r, [cola, 1 - cola])]

        todo = pd.concat([entrena, valida], ignore_index=True)
        self.niveles = niveles_de(todo)
        self.fichas = fichas_de(todo)
        x, y = matriz(todo, self.niveles), np.log(todo["valor"])
        gv = lgb.Dataset(matriz(valida, self.niveles), np.abs(resto))
        self.modelos = {
            "centro": lgb.train(CENTRO, lgb.Dataset(x, y), m.best_iteration),
            "duda": lgb.train(DUDA, gv, 60),
        }
        return self

    def predecir(self, d):
        x = matriz(d, self.niveles)
        centro = self.modelos["centro"].predict(x)
        duda = np.maximum(self.modelos["duda"].predict(x), DUDA_MINIMA)
        bajo, alto = self.factores
        return pd.DataFrame({
            "bajo": np.exp(centro + min(bajo, 0) * duda),
            "centro": np.exp(centro),
            "alto": np.exp(centro + max(alto, 0) * duda),
        }, index=d.index)

    def guardar(self, carpeta):
        carpeta = Path(carpeta)
        carpeta.mkdir(parents=True, exist_ok=True)
        for n, m in self.modelos.items():
            (carpeta / f"{n}.txt").write_text(m.model_to_string(), "utf-8")
        meta = {"niveles": self.niveles, "factores": self.factores, "fichas": self.fichas}
        (carpeta / "meta.json").write_text(json.dumps(meta, ensure_ascii=False), "utf-8")

    @classmethod
    def cargar(cls, carpeta):
        carpeta = Path(carpeta)
        yo = cls()
        meta = json.loads((carpeta / "meta.json").read_text("utf-8"))
        yo.niveles, yo.factores, yo.fichas = meta["niveles"], meta["factores"], meta["fichas"]
        # model_str evita fallos de LightGBM con tildes en rutas de Windows.
        yo.modelos = {
            n: lgb.Booster(model_str=(carpeta / f"{n}.txt").read_text("utf-8"))
            for n in ("centro", "duda")
        }
        return yo
