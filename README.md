# otletLLMs

Modelos entrenados con datos públicos del Quindío.

Los datos y los modelos entrenados no se suben a este repositorio.

## Uso

Descarga los ZIP de la carpeta de Drive y ponlos en `datos/`. Corre en CPU, en cerca de un minuto.

```
pip install -r requirements.txt
python construir_web.py                        # entrena, mide y exporta todos los modelos
python -m http.server --directory web          # abre http://localhost:8000
python -m pytest                               # pruebas del código
```

`python construir_web.py --solo vuelos` rehace uno solo. `web/datos/` se genera y no se sube.

## Simulador del futuro

La página abre con un simulador que corre 400 futuros del Quindío hasta 2035: pasajeros de El Edén, internet, café, plátano, aguacate y dengue. Se le pregunta "¿qué pasa si…?" o se agregan cambios a mano, y calcula qué tan probable es una meta.

- Cada futuro sigue la tendencia reciente, que pierde 20 % de fuerza al año, más sobresaltos sacados de los cambios que ya ocurrieron. Está en `web/simulacion.js`.
- El dengue se simula por semana con el contagio estimado de 2024. Supone 2 a 4 semanas entre un caso y el siguiente, según [Siraj y otros, 2017](https://pmc.ncbi.nlm.nih.gov/articles/PMC5536440), y no descuenta a quienes ya se enfermaron.
- Prueba con el pasado: en 160 simulaciones de cultivos e internet, hechas solo con lo que se sabía en cada momento, el rango del 80 % acertó el 72 % de las veces. A cinco años el error fue 16 %, contra 21 % si nada cambia. A uno y dos años no le gana a esa regla. Pasajeros y dengue tienen muy poca historia para probarlos así.
- Son escenarios. No incluye precios, empleo ni clima, y cada tema se simula por separado.

## Asistente

La vista Asistente hace tareas: revisa listas de contratos en Excel o CSV, busca códigos CIIU, consulta pronósticos y escribe documentos en Word. Claude entiende el pedido y redacta; los números salen de los modelos de este repositorio, que corren en el navegador.

- El asistente necesita que la página se abra como artefacto en claude.ai. En `localhost` solo funcionan los botones de la tabla y las demás vistas.
- Al escribirle, Claude recibe los títulos, las tres primeras filas de la tabla y el resumen del resultado. Los botones "Revisar precios" y "Buscar códigos CIIU" no envían nada.
- Leer Excel y crear Word usa SheetJS y docx, cargados de internet.

## Resultados

Cada modelo se compara con una regla simple en datos que no vio al entrenar.

| Modelo | Medida | Regla simple | IA | ¿Gana la IA? |
|---|---|---:|---:|---|
| Precio de contratos | error mediano | $2.233.000 | $1.803.000 | sí |
| Clasificador de negocios | acierta el código a la primera | 19,8 % | 47,1 % | sí |
| Conexiones de internet | error | 4,9 % | 2,6 % | sí |
| Temperatura máxima, 3 días | error | 7,2 % | 6,3 % | sí |
| Temperatura mínima, 3 días | error | 5,1 % | 4,8 % | sí |
| Saber 11 por grupo | error en puntos | 15,6 | 14,5 | por poco |
| Pasajeros de El Edén | error | 12,6 % | 12,0 % | por poco |
| Siniestros viales | error | 22,7 % | 21,5 % | por poco; se usa la regla |
| Hurtos a personas | error | 59,4 % | 65,9 % | no; ninguno es confiable |
| Dengue | error | 20,3 % | 32,0 % | no |
| Cosechas | error | 5,4 % | 8,4 % | no |

En las series, el error es la suma de los errores absolutos dividida por el total real. La página usa para cada serie el método que menos falló en validación y prueba juntas.

## Precio de contratos

LightGBM con los contratos de prestación de servicios de 15 a 365 días de SECOP II.

```
python -m contratos.evaluar datos/contratacion.zip
python -m contratos.entrenar datos/contratacion.zip
python -m contratos.estimar --entidad "MUNICIPIO DE ARMENIA QUINDIO" --categoria V1.80111600 --dias 120
```

| Contratos de 2026 | Cantidad | Regla | Modelo | Real dentro del rango |
|---|---:|---:|---:|---:|
| Todos | 19.345 | $2.233.000 (16,7 %) | $1.803.000 (14,8 %) | 77,3 % |
| Sin modificaciones | 7.792 | $1.500.000 (16,7 %) | $1.344.000 (14,9 %) | 79,3 % |
| 15 a 60 días | 2.637 | $1.000.000 (20,0 %) | $799.000 (16,8 %) | 74,4 % |
| 61 a 180 días | 14.907 | $2.300.000 (15,4 %) | $1.787.000 (13,7 %) | 77,9 % |
| 181 a 365 días | 1.801 | $7.565.000 (17,2 %) | $8.181.000 (19,2 %) | 76,5 % |

- Con menos de 15 días no estima: son eventos o trabajos completos, y el precio no depende del tiempo. La página muestra lo que se pagó de verdad.
- El modelo está obligado a que un contrato más largo nunca valga menos que uno igual y más corto.
- Si las fechas de inicio y fin dan más del triple de la duración escrita, se usan las fechas.
- No conoce el objeto del contrato ni el perfil exigido. Un valor fuera del rango es motivo para revisar, no prueba de irregularidad.

## Otros límites

- Hurtos son denuncias, y su registro cambió mucho desde 2024. No sirve para señalar zonas ni personas.
- Dengue termina en 2024 y le falta 2020. No sirve para diagnóstico.
- El clasificador conoce 81 códigos CIIU y aprendió de registros hasta 2020.
- Saber 11 trabaja con promedios de grupos, no con estudiantes ni colegios.
- Sin modelo, por falta de datos útiles: agua, aire, biodiversidad, lluvia, matrícula universitaria y turismo.

## Fuentes

Datos abiertos de SECOP II (CC BY-SA 4.0), MinTIC, Aerocivil, IDEAM, SIVIGILA, MinDefensa, MinTransporte, UPRA, ICFES y Cámara de Comercio de Armenia. Extracción de diciembre de 2026.
