"""Referencia simple y modelo de precio con rango."""

import json
from pathlib import Path

import lightgbm as lgb
import numpy as np
import pandas as pd

from .datos import fichas_de, matriz, niveles_de

PARAMETROS = dict(
    learning_rate=0.05, num_leaves=127, min_data_in_leaf=20,
    cat_smooth=20, seed=1, deterministic=True, force_row_wise=True, verbose=-1,
)
OBJETIVOS = {
    "centro": dict(objective="l1"),
    "bajo": dict(objective="quantile", alpha=0.1),
    "alto": dict(objective="quantile", alpha=0.9),
}
COBERTURA = 0.8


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
    """Tres LightGBM sobre el logaritmo del valor: centro, límite bajo y límite alto."""

    def ajustar(self, entrena, valida):
        """Usa `valida` para fijar el número de árboles y calibrar el rango; luego
        reentrena con todo. `valida` debe ser posterior a `entrena`."""
        niveles = niveles_de(entrena)
        dv = matriz(valida, niveles)
        yv = np.log(valida["valor"].to_numpy())
        rondas, pv = {}, {}
        for nombre, objetivo in OBJETIVOS.items():
            a = lgb.Dataset(matriz(entrena, niveles), np.log(entrena["valor"]))
            b = lgb.Dataset(dv, yv, reference=a)
            m = lgb.train(PARAMETROS | objetivo, a, 1500, [b],
                          callbacks=[lgb.early_stopping(50, verbose=False)])
            rondas[nombre], pv[nombre] = m.best_iteration, m.predict(dv)

        # Cuánto hay que ensanchar el rango para cubrir el 80 % de la validación.
        falta = np.maximum(pv["bajo"] - yv, yv - pv["alto"])
        self.margen = float(np.quantile(falta, COBERTURA))

        todo = pd.concat([entrena, valida], ignore_index=True)
        self.niveles = niveles_de(todo)
        self.fichas = fichas_de(todo)
        x, y = matriz(todo, self.niveles), np.log(todo["valor"])
        self.modelos = {
            n: lgb.train(PARAMETROS | o, lgb.Dataset(x, y), rondas[n])
            for n, o in OBJETIVOS.items()
        }
        return self

    def predecir(self, d):
        x = matriz(d, self.niveles)
        p = {n: m.predict(x) for n, m in self.modelos.items()}
        r = pd.DataFrame({
            "bajo": np.exp(p["bajo"] - self.margen),
            "centro": np.exp(p["centro"]),
            "alto": np.exp(p["alto"] + self.margen),
        }, index=d.index)
        r["bajo"] = r[["bajo", "centro"]].min(axis=1)
        r["alto"] = r[["alto", "centro"]].max(axis=1)
        return r

    def guardar(self, carpeta):
        carpeta = Path(carpeta)
        carpeta.mkdir(parents=True, exist_ok=True)
        for n, m in self.modelos.items():
            (carpeta / f"{n}.txt").write_text(m.model_to_string(), "utf-8")
        meta = {"niveles": self.niveles, "margen": self.margen, "fichas": self.fichas}
        (carpeta / "meta.json").write_text(json.dumps(meta, ensure_ascii=False), "utf-8")

    @classmethod
    def cargar(cls, carpeta):
        carpeta = Path(carpeta)
        yo = cls()
        meta = json.loads((carpeta / "meta.json").read_text("utf-8"))
        yo.niveles, yo.margen, yo.fichas = meta["niveles"], meta["margen"], meta["fichas"]
        # model_str evita fallos de LightGBM con tildes en rutas de Windows.
        yo.modelos = {
            n: lgb.Booster(model_str=(carpeta / f"{n}.txt").read_text("utf-8"))
            for n in OBJETIVOS
        }
        return yo
