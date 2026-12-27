"""Lee la descripción de un negocio y sugiere su código de actividad CIIU.

    python -m negocios.modelo datos/economia_local.zip
"""

import argparse
import re
import unicodedata
import zipfile

import numpy as np
import pandas as pd
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.model_selection import GroupShuffleSplit

MINIMO_EJEMPLOS = 25  # un código con menos ejemplos no se puede aprender bien


def normalizar(texto):
    t = unicodedata.normalize("NFD", str(texto).lower())
    t = "".join(c for c in t if unicodedata.category(c) != "Mn")
    return re.sub(r"[^a-z0-9]+", " ", t).strip()


def trozos(texto):
    """Palabras y pedazos de 4 letras, para tolerar errores de escritura.

    `web/negocios.js` hace lo mismo en el navegador."""
    salida = []
    for p in normalizar(texto).split():
        salida.append(p)
        q = f"<{p}>"
        salida += ["#" + q[i:i + 4] for i in range(len(q) - 3)]
    return salida


def leer(ruta):
    with zipfile.ZipFile(ruta) as z, z.open("datos/comercio_empresas.csv") as f:
        d = pd.read_csv(f, dtype=str)
    d = d.dropna(subset=["actividad", "ciiu_1"])
    partes = d["ciiu_1"].str.split(r" \*\* ", n=1, expand=True, regex=True)
    d = pd.DataFrame({"texto": d["actividad"].map(normalizar), "codigo": partes[0],
                      "nombre": partes[1].str.replace(r"\s+", " ", regex=True).str.strip()})
    return d[d["texto"].str.len() >= 3].reset_index(drop=True)


class Clasificador:
    def ajustar(self, d):
        n = d["codigo"].value_counts()
        d = d[d["codigo"].isin(n.index[n >= MINIMO_EJEMPLOS])]
        self.nombres = d.groupby("codigo")["nombre"].first().to_dict()
        self.vector = TfidfVectorizer(analyzer=trozos, binary=True, min_df=5, max_features=6000)
        x = self.vector.fit_transform(d["texto"])
        self.red = LogisticRegression(C=10, max_iter=400).fit(x, d["codigo"])
        return self

    @property
    def codigos(self):
        return self.red.classes_

    def predecir(self, textos):
        return self.red.predict_proba(self.vector.transform(textos))


def _aciertos(puntajes, codigos, real):
    orden = np.asarray(codigos)[np.argsort(-puntajes, axis=1)[:, :3]]
    real = np.asarray(real)[:, None]
    return 100 * (orden[:, :1] == real).mean(), 100 * (orden == real).any(axis=1).mean()


def evaluar(d):
    """Prueba con descripciones que no aparecen, ni repetidas, al entrenar."""
    a, b = next(GroupShuffleSplit(1, test_size=0.2, random_state=1).split(d, groups=d["texto"]))
    entrena, prueba = d.iloc[a], d.iloc[b].drop_duplicates(["texto", "codigo"])
    m = Clasificador().ajustar(entrena)
    uno, tres = _aciertos(m.predecir(prueba["texto"]), m.codigos, prueba["codigo"])
    # Referencia: buscar las palabras en los nombres oficiales de los códigos.
    oficial = entrena.groupby("codigo")["nombre"].first()
    v = TfidfVectorizer(analyzer=lambda t: normalizar(t).split())
    base = v.fit_transform(oficial)
    r1, r3 = _aciertos((v.transform(prueba["texto"]) @ base.T).toarray(), oficial.index, prueba["codigo"])
    return {"n_entrena": len(entrena), "n_prueba": len(prueba), "codigos": len(m.codigos),
            "primero": uno, "tres": tres, "regla_primero": r1, "regla_tres": r3}


def main():
    p = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    p.add_argument("datos")
    d = leer(p.parse_args().datos)
    for k, v in evaluar(d).items():
        print(f"{k}: {v:,.1f}")


if __name__ == "__main__":
    main()
