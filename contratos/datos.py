"""Lectura y limpieza de los contratos de SECOP II del Quindío."""

import zipfile

import numpy as np
import pandas as pd

ARCHIVO = "secop_ii_contratos.csv"

# Contratos que todavía no son un acuerdo firmado y vigente.
ESTADOS_EXCLUIDOS = ["Borrador", "Cancelado", "En aprobación", "enviado Proveedor"]
# Fuera de este rango (pesos) casi todo son ceros y errores de digitación.
VALOR_MINIMO, VALOR_MAXIMO = 1e5, 1e11
DIAS_MAXIMOS = 365 * 20

# El modelo solo cubre servicios que se pagan por tiempo. Por debajo de 15 días el
# contrato suele ser un evento o un trabajo completo, y el precio no depende de los días.
TIPO = "Prestación de servicios"
DIAS_MODELO = (15, 365)
MINIMO_MODALIDAD = 20

DIAS_POR_UNIDAD = {"hor": 1 / 24, "dia": 1, "sem": 7, "mes": 30, "año": 365}

CATEGORICAS = [
    "nombre_entidad", "ciudad", "orden", "sector", "rama",
    "codigo_de_categoria_principal", "familia", "tipo_de_contrato",
    "modalidad_de_contratacion", "origen_de_los_recursos", "destino_gasto",
]
NUMERICAS = ["dias", "mes", "tiempo"]
VARIABLES = CATEGORICAS + NUMERICAS


def leer(ruta):
    """Lee el CSV, suelto o dentro de `contratacion.zip`."""
    ruta = str(ruta)
    if not ruta.endswith(".zip"):
        return pd.read_csv(ruta, dtype=str)
    with zipfile.ZipFile(ruta) as z:
        nombre = next(n for n in z.namelist() if n.endswith(ARCHIVO))
        with z.open(nombre) as f:
            return pd.read_csv(f, dtype=str)


def duracion_en_dias(texto):
    """Convierte '4 Mes(es)' o '90 Dia(s)' en días; lo no definido queda vacío."""
    partes = texto.str.extract(r"([\d.,]+)\s*(\w{3})")
    cantidad = pd.to_numeric(partes[0].str.replace(",", ""), errors="coerce")
    unidad = partes[1].str.lower().str.replace("í", "i").map(DIAS_POR_UNIDAD)
    dias = cantidad * unidad
    return dias.where((dias > 0) & (dias <= DIAS_MAXIMOS))


def corregir_duracion(d):
    """Usa las fechas de inicio y fin si dan más del triple de lo declarado.

    Hay contratos de cuatro meses registrados como '4 Dia(s)'."""
    inicio = pd.to_datetime(d["fecha_de_inicio_del_contrato"], errors="coerce")
    fin = pd.to_datetime(d["fecha_de_fin_del_contrato"], errors="coerce")
    calendario = (fin.dt.normalize() - inicio.dt.normalize()).dt.days + 1
    declarado = duracion_en_dias(d["duraci_n_del_contrato"])
    razon = calendario / declarado
    creible = calendario.between(1, DIAS_MAXIMOS)
    usar = creible & (declarado.isna() | (razon > 3))
    return declarado.mask(usar, calendario)


def para_modelo(d):
    """Contratos de servicios de 15 a 365 días, en modalidades con ejemplos."""
    d = d[(d["tipo_de_contrato"] == TIPO) & d["dias"].between(*DIAS_MODELO)]
    n = d["modalidad_de_contratacion"].value_counts()
    return d[d["modalidad_de_contratacion"].isin(n.index[n >= MINIMO_MODALIDAD])]


def agregar_variables(d):
    """Variables que se conocen antes de firmar. No usa pagos ni facturación."""
    d = d.copy()
    fecha = d["fecha"]
    d["mes"] = fecha.dt.month
    d["tiempo"] = fecha.dt.year + fecha.dt.dayofyear / 366
    d["familia"] = d["codigo_de_categoria_principal"].str[:7]
    return d


def limpiar(crudo):
    d = crudo.copy()
    d["valor"] = pd.to_numeric(d["valor_del_contrato"], errors="coerce")
    d["fecha"] = pd.to_datetime(d["fecha_de_firma"], errors="coerce")
    d["dias"] = corregir_duracion(d)
    adicion = pd.to_numeric(d["dias_adicionados"], errors="coerce").fillna(0)
    d["modificado"] = d["estado_contrato"].isin(["Modificado", "cedido"]) | (adicion != 0)
    valido = (
        d["valor"].between(VALOR_MINIMO, VALOR_MAXIMO)
        & d["fecha"].notna()
        & ~d["estado_contrato"].isin(ESTADOS_EXCLUIDOS)
    )
    d = agregar_variables(d[valido])
    columnas = VARIABLES + ["valor", "fecha", "modificado"]
    return d[columnas].sort_values("fecha", kind="stable").reset_index(drop=True)


def matriz(d, niveles):
    """Tabla para LightGBM. Una categoría que no se vio al entrenar queda vacía."""
    x = d[VARIABLES].copy()
    for c in CATEGORICAS:
        x[c] = pd.Categorical(x[c].where(x[c].isin(niveles[c])), categories=niveles[c])
    return x.astype({c: np.float64 for c in NUMERICAS})


def niveles_de(d):
    return {c: sorted(d[c].dropna().unique()) for c in CATEGORICAS}


def fichas_de(d):
    """Datos habituales de cada entidad, para no pedirlos al estimar."""
    campos = ["ciudad", "orden", "sector", "rama", "origen_de_los_recursos", "destino_gasto"]
    habituales = d.groupby("nombre_entidad")[campos].agg(lambda s: s.mode().iat[0] if s.notna().any() else None)
    return habituales.to_dict("index")
