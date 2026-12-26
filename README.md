# otletLLMs

Modelos entrenados con datos públicos del Quindío.

Los datos y los modelos entrenados no se suben a este repositorio.

## Precio de contratos públicos

Estima el valor de un contrato de una entidad del Quindío y un rango probable, a partir de la entidad, la categoría, el tipo, la modalidad, la duración y la fecha.

### Uso

Descarga `contratacion.zip` de la carpeta de Drive y ponlo en `datos/`. Corre en CPU.

```
pip install -r requirements.txt
python -m contratos.evaluar datos/contratacion.zip     # mide el modelo
python -m contratos.entrenar datos/contratacion.zip    # entrena y guarda el modelo
python -m contratos.estimar --entidad "MUNICIPIO DE ARMENIA QUINDIO" --categoria V1.80111600 --dias 120
python -m pytest                                       # pruebas del código
```

### Página web

La carpeta `web/` tiene una calculadora que corre el mismo modelo en el navegador, solo para prestación de servicios. Después de entrenar:

```
python -m contratos.exportar_web datos/contratacion.zip
python -m http.server --directory web
```

Luego abre http://localhost:8000.

### Resultados

Se entrenó con contratos firmados hasta 2025 y se midió con los de 2026 (hasta el 24 de diciembre). La referencia es la tarifa diaria mediana de la entidad y la categoría, multiplicada por la duración.

| Contratos de 2026 | Cantidad | Error mediano, referencia | Error mediano, modelo | Real dentro del rango |
|---|---:|---:|---:|---:|
| Todos | 20.600 | $2.400.000 (18,2 %) | $1.849.000 (15,8 %) | 79,4 % |
| Sin modificaciones | 8.636 | $1.600.000 (18,5 %) | $1.405.000 (15,7 %) | 79,4 % |
| Prestación de servicios | 19.462 | $2.233.000 (16,7 %) | $1.746.000 (15,1 %) | 80,0 % |
| Otros tipos | 1.138 | $32.632.000 (62,3 %) | $22.346.000 (50,7 %) | 69,6 % |

El rango busca contener el valor real en el 80 % de los casos.

### Límites

- Sirve para prestación de servicios. En obras, compras y arriendos el error es demasiado alto para usarlo.
- Un valor fuera del rango es un motivo para revisar, no una prueba de irregularidad.
- La duración y el valor de los contratos modificados pueden incluir prórrogas posteriores a la firma. Por eso se muestran aparte los contratos sin modificaciones.
- No conoce el objeto del contrato ni el perfil exigido, porque la extracción no trae esos textos.
- La fuente es un recorte: los 100.000 contratos más recientes de 112.734.

### Fuente

[SECOP II - Contratos Electrónicos](https://www.datos.gov.co/d/jbjy-vk9h), Colombia Compra Eficiente, licencia CC BY-SA 4.0. Extracción del 26 de diciembre de 2026.
