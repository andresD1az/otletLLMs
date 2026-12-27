"""Historia anual que usa el simulador del futuro (`web/simulacion.js`)."""

import json
from pathlib import Path

import pandas as pd

from pronosticos import fuentes

CULTIVOS = {"CAFE": "Café", "PLATANO": "Plátano", "AGUACATE": "Aguacate"}


def cultivos(carpeta):
    """Hectáreas sembradas y cosechadas y toneladas, por año, cultivo y municipio."""
    a = fuentes.leer(carpeta, "agricultura", "eva_agricola_2007_2018").rename(columns={
        "rea_sembrada_ha": "sembrada", "rea_cosechada_ha": "cosechada", "producci_n_t": "toneladas"})
    b = fuentes.leer(carpeta, "agricultura", "eva_agricola_2019_2025").rename(columns={
        "rea_sembrada": "sembrada", "rea_cosechada": "cosechada", "producci_n": "toneladas"})
    d = pd.concat([a, b], ignore_index=True)
    d["cultivo"] = d["cultivo"].map(fuentes.sin_tildes).map(CULTIVOS)
    d["municipio"] = fuentes.municipio(d["municipio"])
    return d.dropna(subset=["cultivo"])[
        ["a_o", "cultivo", "municipio", "sembrada", "cosechada", "toneladas"]]


def pasajeros(carpeta, pronostico):
    """Total por año. Si faltan meses usa el promedio de los que hay; el año en curso
    se completa con el pronóstico mensual."""
    s = fuentes.pasajeros(carpeta)["El Edén"]
    ultimo = s.last_valid_index().year
    r = {}
    for ano, g in s.groupby(s.index.year):
        r[ano] = g.mean() * 12
    faltan = [v for f, v in zip(pronostico["futuras"], pronostico["series"]["El Edén"]["futuro"])
              if f.startswith(str(ultimo))]
    r[ultimo] = s[str(ultimo)].sum() + sum(faltan)
    return r


def rutas(carpeta):
    """Pasajeros por ciudad y año completo, sin Bogotá."""
    a = fuentes.leer(carpeta, "turismo", "aerocivil_eldeden_pasajeros")
    ciudad = a["ciudad_destino"].where(a["origen"] == "AXM", a["ciudad_origen"])
    a["ciudad"] = ciudad.str.split(r" - |,", regex=True).str[0].str.title().str.replace(" De ", " de ")
    completos = a.groupby("a_o")["n_mero_de_mes"].nunique()
    a = a[a["a_o"].isin(completos.index[completos == 12]) & (a["a_o"] >= 2022)]
    t = a.pivot_table(index="a_o", columns="ciudad", values="pasajeros", aggfunc="sum").fillna(0)
    t = t.drop(columns=["Bogotá", "Bogota"], errors="ignore")
    grandes = t.iloc[-1].nlargest(10).index
    return {"anos": t.index.tolist(), "ciudades": {c: t[c].round().tolist() for c in grandes}}


def exportar(carpeta, salida):
    d = cultivos(carpeta)
    anual = d.groupby(["cultivo", "a_o"])[["sembrada", "cosechada", "toneladas"]].sum().round(1)
    ultimo = d[d["a_o"] == d["a_o"].max()]
    reparto = ultimo.groupby(["cultivo", "municipio"])["sembrada"].sum()
    red = fuentes.internet(carpeta)
    red = red[red.index.month == red.index[-1].month]
    dengue = fuentes.dengue(carpeta)["Quindío"]
    por_ano = dengue.dropna().groupby(dengue.dropna().index.year).sum()
    vuelos = json.loads((Path(salida) / "vuelos.json").read_text("utf-8"))
    return {
        "cultivos": {c: {"ano": int(g.index.get_level_values(1)[0]),
                         **{k: g[k].tolist() for k in g}}
                     for c, g in anual.groupby(level=0)},
        "reparto": {c: (g.droplevel(0) / g.sum()).round(4).to_dict()
                    for c, g in reparto.groupby(level=0)},
        "pasajeros": {int(a): round(v) for a, v in pasajeros(carpeta, vuelos).items()},
        "rutas": rutas(carpeta),
        "internet": {"ano": int(red.index[0].year),
                     "municipios": {m: red[m].round().tolist() for m in red}},
        "dengue": {"anual": {int(a): int(v) for a, v in por_ano.items()},
                   "semanas": dengue["2023-07-01":].astype(int).tolist()},
    }
