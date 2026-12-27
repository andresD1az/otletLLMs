"""Convierte cada paquete de datos en una tabla: periodos en filas, series en columnas."""

import unicodedata
import zipfile
from pathlib import Path

import numpy as np
import pandas as pd


def leer(carpeta, paquete, archivo, **opciones):
    with zipfile.ZipFile(Path(carpeta) / f"{paquete}.zip") as z:
        with z.open(f"datos/{archivo}.csv") as f:
            return pd.read_csv(f, **opciones)


def sin_tildes(s):
    s = unicodedata.normalize("NFD", str(s))
    return "".join(c for c in s if unicodedata.category(c) != "Mn").upper().strip()


NOMBRES = {sin_tildes(n): n for n in [
    "Armenia", "Buenavista", "Calarcá", "Circasia", "Córdoba", "Filandia", "Génova",
    "La Tebaida", "Montenegro", "Pijao", "Quimbaya", "Salento"]}


def municipio(serie):
    return serie.map(lambda s: NOMBRES.get(sin_tildes(s).split(" - ")[0]))


def _agrupar_pequenos(tabla, grandes):
    t = tabla[grandes].copy()
    t["Otros municipios"] = tabla.drop(columns=grandes).sum(axis=1)
    return t


def _numero_es(s):
    return pd.to_numeric(s.str.replace(".", "").str.replace(",", "."))


def _tecnologia(s):
    s = sin_tildes(s)
    if "FIBER TO" in s or "FIBRA" in s:
        return "Fibra"
    if "HFC" in s or s == "CABLE":
        return "Cable"
    if s == "XDSL":
        return "Cobre (xDSL)"
    return "Inalámbrico y satélite"


def _internet(carpeta):
    a = leer(carpeta, "conectividad", "internet_historico_tecnologia", dtype=str)
    b = leer(carpeta, "conectividad", "internet_proveedor_tecnologia", dtype=str)
    a = a.assign(v=_numero_es(a["no_de_accesos"]))
    b = b.assign(v=pd.to_numeric(b["accesos_fijos_internet"]))
    d = pd.concat([a, b], ignore_index=True)
    d["fecha"] = pd.PeriodIndex(d["anno"] + "Q" + d["trimestre"], freq="Q").to_timestamp()
    d = d[d["fecha"] >= "2017-04-01"]  # el primer trimestre de 2017 está incompleto
    d["municipio"] = municipio(d["municipio"])
    d["tecnologia"] = d["tecnologia"].map(_tecnologia)
    return d


def internet(carpeta):
    return _internet(carpeta).pivot_table(
        index="fecha", columns="municipio", values="v", aggfunc="sum")


def internet_tecnologia(carpeta):
    return _internet(carpeta).pivot_table(
        index="fecha", columns="tecnologia", values="v", aggfunc="sum").fillna(0)


def pasajeros(carpeta):
    """Pasajeros que salen o llegan por El Edén cada mes."""
    a = leer(carpeta, "turismo", "aerocivil_eldeden_pasajeros")
    a["fecha"] = pd.to_datetime(dict(year=a["a_o"], month=a["n_mero_de_mes"], day=1))
    b = leer(carpeta, "turismo", "matecana_eldeden_operaciones")
    b["fecha"] = pd.to_datetime(b["fecha"])
    # Son la misma información; la segunda solo completa 2017 a 2019.
    s = a.groupby("fecha")["pasajeros"].sum().combine_first(
        b.groupby("fecha")["pasajeros"].sum())
    return s.asfreq("MS").to_frame("El Edén")


def pasajeros_sin_pandemia(carpeta):
    """Quita los meses de cierre y recuperación, que no se parecen a ningún otro."""
    t = pasajeros(carpeta).astype(float)
    t.loc["2020-03-01":"2021-06-01"] = np.nan
    return t


def pasajeros_rutas(carpeta, n=8):
    """Pasajeros por ciudad en los últimos 12 meses con datos."""
    a = leer(carpeta, "turismo", "aerocivil_eldeden_pasajeros")
    a["fecha"] = pd.to_datetime(dict(year=a["a_o"], month=a["n_mero_de_mes"], day=1))
    a = a[a["fecha"] > a["fecha"].max() - pd.DateOffset(months=12)]
    ciudad = a["ciudad_destino"].where(a["origen"] == "AXM", a["ciudad_origen"])
    ciudad = ciudad.str.split(r" - |,", regex=True).str[0].str.title().str.replace(" De ", " de ")
    return a.groupby(ciudad)["pasajeros"].sum().nlargest(n)


def dengue(carpeta):
    """Casos por semana. No hay datos de 2020: queda vacío. Termina en 2024."""
    partes = []
    for archivo in ["sivigila", "sivigila_2017", "sivigila_2018", "sivigila_2019", "sivigila_2021"]:
        d = leer(carpeta, "salud_publica", archivo)
        evento = "nombre" if "nombre" in d else "nombre_evento"
        casos = "conteo" if "conteo" in d else "conteo_casos"
        d = d[d[evento].isin(["DENGUE", "DENGUE GRAVE"])]
        partes.append(d.rename(columns={casos: "casos"})[["ano", "semana", "casos"]])
    s = pd.concat(partes).query("semana <= 52").groupby(["ano", "semana"])["casos"].sum()
    indice = pd.MultiIndex.from_product([range(2017, 2025), range(1, 53)])
    s = s.reindex(indice, fill_value=0).astype(float)
    s.loc[2020] = np.nan
    s.index = [pd.Timestamp(a, 1, 1) + pd.Timedelta(days=7 * (w - 1)) for a, w in s.index]
    return s.to_frame("Quindío")


def hurtos(carpeta):
    """Denuncias de hurto a personas por mes. Antes de 2012 el registro es parcial."""
    d = leer(carpeta, "seguridad_ciudadana", "hurto_personas")
    d["fecha"] = pd.to_datetime(d["fecha_hecho"]).dt.to_period("M").dt.to_timestamp()
    d = d[d["fecha"] >= "2012-01-01"]
    t = d.pivot_table(index="fecha", columns=municipio(d["municipio"]),
                      values="cantidad", aggfunc="sum").asfreq("MS").fillna(0)
    return _agrupar_pequenos(t, ["Armenia", "Calarcá"])


def _siniestros(carpeta):
    d = leer(carpeta, "movilidad", "vehiculos_siniestros")
    d["fecha"] = pd.to_datetime(d["fecha_accidente"], format="%m/%Y")
    # El último mes llega incompleto a la fuente.
    return d[d["fecha"] < d["fecha"].max()]


def siniestros(carpeta):
    """Vehículos en siniestros con heridos o muertos, por mes."""
    d = _siniestros(carpeta)
    t = d.groupby(["fecha", municipio(d["municipio_accidente"])]).size().unstack(fill_value=0)
    return _agrupar_pequenos(t.asfreq("MS").fillna(0), ["Armenia", "Calarcá"])


def siniestros_vehiculo(carpeta):
    return _siniestros(carpeta)["tipo_vehiculo"].str.capitalize().value_counts().head(6)


CULTIVOS = ["Plátano", "Café", "Aguacate", "Banano", "Piña"]


def cosechas(carpeta):
    """Toneladas por año. Solo cultivos comparables entre las dos fuentes."""
    a = leer(carpeta, "agricultura", "eva_agricola_2007_2018")
    b = leer(carpeta, "agricultura", "eva_agricola_2019_2025")
    a = a.rename(columns={"producci_n_t": "t"})
    b = b.rename(columns={"producci_n": "t"})
    d = pd.concat([a, b])[["a_o", "cultivo", "t"]]
    nombres = {sin_tildes(c): c for c in CULTIVOS}
    d["cultivo"] = d["cultivo"].map(lambda c: nombres.get(sin_tildes(c)))
    d = d[(d["a_o"] >= 2007)]
    t = d.pivot_table(index="a_o", columns="cultivo", values="t", aggfunc="sum")[CULTIVOS]
    t.index = pd.to_datetime(t.index.astype(str))
    return t


def temperatura(carpeta, cual):
    """Extremo diario ('maxima' o 'minima') por estación con datos vigentes."""
    d = leer(carpeta, "clima", f"ideam_temperatura_{cual}",
             usecols=["fechaobservacion", "valorobservado", "municipio"]).drop_duplicates()
    d = d[d["valorobservado"].between(8, 40)]  # hay ceros y lecturas imposibles
    d["hora"] = pd.to_datetime(d["fechaobservacion"])
    d["fecha"] = d["hora"].dt.normalize()
    d["municipio"] = municipio(d["municipio"])
    g = d.groupby(["fecha", "municipio"])
    dia = g["valorobservado"].agg("max" if cual == "maxima" else "min")
    horas = g["hora"].agg(lambda h: h.dt.hour.nunique())
    t = dia[horas >= 18].unstack().asfreq("D")
    vigentes = t.columns[t.iloc[-30:].notna().sum() >= 15]
    return t[vigentes].interpolate(limit=2, limit_area="inside")
