# Comparador de cartas y tablas AIP

Compara cartas aeronáuticas y tablas de codificación de la AIP Argentina, tal como salen en PDF (exportadas de MicroStation):

| Modo | Qué controla |
|---|---|
| **Todo** | Todo lo de abajo de una vez, entre un archivo A (referencia) y un archivo B (a controlar) |
| Tabla vs tabla | Fila por fila: fijo, coordenadas, path terminator, fly-over, distancia, cursos, viraje, altitud, velocidad, especificación de navegación y RNP |
| Carta vs carta | Rótulos cambiados, faltantes o desplazados, más una superposición gráfica (magenta = solo en A, azul = solo en B, verde = relleno o color distinto) |
| Márgenes | Encabezado, pie y textos de borde, campo por campo: publicación, página AIP, edición, fecha de vigencia, fecha de diseño, notas de cambio (es/en), criterio y área de diseño. Entre archivos (cartas y tablas) y dentro de cada archivo |
| Carta vs tabla | Fijos, cursos, distancias, altitudes, velocidades y texto de frustrada de la carta contra su tabla |
| Consistencia interna | Distancia y curso verdadero recalculados desde las coordenadas (Vincenty, WGS-84) y variación magnética del procedimiento |
| Fijos entre tablas | Un mismo fijo debe tener las mismas coordenadas en todas las tablas de A y de B |

La herramienta **señala** diferencias, pero **no aprueba** datos: cada hallazgo lo revisa y decide quien firma.

## Uso

```bash
npm install
```

Para comparar dos PDF y generar `reporte/reporte.html` y `reporte/resultado.json`:

```bash
npm run compare -- AIP.pdf SUP.pdf --out reporte
```

La página web (`web/index.html`) hace lo mismo en el navegador, sin enviar los archivos a ningún servidor. Después de tocar `src/engine.js`, copiá el motor dentro de la página:

```bash
npm run build
```

## Pruebas

Los PDF de prueba van en `samples/` como `aip.pdf`, `aip-star.pdf` (STAR SASA) y `sup.pdf`. No se versionan; ver "Pendiente".

```bash
npm test
```

```bash
npm run test:mutation
```

```bash
npm run test:web
```

- `npm test`: regresión. Fija cómo se clasifica cada página, cuántas filas tiene cada tabla y qué hallazgos reales tienen que aparecer.
- `npm run test:mutation`: **inyección de errores**. Altera un dato por vez (fijo, distancia, curso, coordenada, altitud, FL, velocidad, path terminator o frecuencia), vuelve a correr la comparación y mide qué porcentaje detecta. Falla si la detección total baja del 95 %.
- `npm run test:web`: abre la página en Chromium, carga los dos PDF, corre el modo "Todo" y verifica que no haya errores.

### Detección medida (AIP AMDT 1/2027 + SUP A107/2025, SASA; 1409 errores inyectados)

| Modo | Detección |
|---|---|
| Tabla vs tabla (todos los campos) | 100 % |
| Carta vs carta (altitud, FL, curso, distancia, fijo, frecuencia, incluidos encabezado y pie) | 100 % |
| Carta vs tabla (altitud, FL, curso, distancia, fijo) | 100 % |
| Consistencia interna: distancia ±1 NM y curso verdadero ±1° | 100 % |
| Consistencia interna: distancia ±0,1 NM | 91 % (límite de la tolerancia de 0,06 NM) |
| Consistencia interna: coordenada ±0,01" | 25 % (≈0,3 m: está por debajo de la resolución de distancias y cursos publicados) |

**Límite de la medición:** la inyección altera el texto ya extraído del PDF. Prueba todo el análisis posterior, pero no la extracción de pdf.js en sí.

## Reportes

El reporte HTML (`npm run compare`) y el PDF de la web muestran **dos imágenes por carta**:

- **Diferencias**: los hallazgos en Diferencia y No encontrado.
- **Para revisar**: los hallazgos en Revisar.

Cada imagen va seguida de su tabla: imagen de diferencias → tabla de diferencias → imagen para revisar → tabla para revisar. En el PDF, la tabla va en la misma hoja que su imagen si entra entera; para hacerle lugar, la imagen puede achicarse hasta el 70 %. Si no entra, la tabla empieza en la hoja siguiente. Al final van los cambios esperados (y los que coinciden, si se piden).

En las dos imágenes el fondo es la carta A atenuada. En cada zona marcada aparece la superposición real, pero solo la capa del hallazgo: magenta y azul para texto y trazo, verde para relleno o color. Así un cambio para revisar no ensucia la imagen de diferencias. Los números son los de la columna N° de la tabla. Los hallazgos sin posición en la carta (márgenes, resúmenes) se listan debajo de la imagen.

## Márgenes

Los textos de margen se leen como **campos con nombre**, no como rótulos sueltos:

| Campo | Entre A y B | Dentro de cada archivo |
|---|---|---|
| Fecha de diseño | Diferencia si falta en uno o no tiene fecha; Revisar si es distinta (válido solo si hubo rediseño) | Revisar si una carta no la tiene |
| Notas de cambio (es / en) | Revisar: se reescriben en cada edición | Revisar si está en un solo idioma; tipeos con mayúsculas mezcladas ("ACtualización") |
| Edición y fecha de vigencia | Revisar (esperable entre AMDT y SUP) | Diferencia si una hoja tiene otra edición que el resto |
| Página AIP, publicación, responsable, criterio y área de diseño | Diferencia si cambian; Revisar si están en uno solo | Diferencia si dos hojas tienen la misma página AIP |

Si cambia otro texto del encabezado o del pie que ningún campo explica, sale igual como "Encabezado / pie".

## Capa de color (rellenos y tonos claros)

La superposición de trazo solo mira tinta oscura (gris < 140). Los rellenos de pista, la hidrografía, la grilla urbana y el relieve son más claros y no los veía. La capa de color compara RGB con el mismo alineamiento:

- Marca un pixel si no tiene un vecino 3×3 de color parecido en el otro archivo (umbral 48), o si la diferencia, aunque sea sutil (≥ 8), ocupa todo el vecindario. Esto último detecta un relleno blanco opaco contra uno transparente sobre gris 244.
- Descarta el borde de 1 px de la tinta negra (antialiasing de textos y trazos), que ya cubren el texto y la capa de trazo.
- Agrupa las zonas por par de colores. Por ejemplo, toda la hidrografía quitada sale en una fila con la cantidad de zonas.
- Hidrografía en un solo archivo (celeste de un lado y no del otro) sale como **Diferencia**: es contenido de la carta que se perdió o se agregó. El resto de los cambios de color sale como **Revisar**.

Medido en SASA (AIP vs SUP A107/2025): pista opaca vs transparente en la STAR y en las 4 SID, hidrografía quitada en la STAR (35 zonas), y grilla urbana y curva de nivel distintas. Revisé a ojo cada zona y ninguna fue falso positivo. **Límite:** el nombre del color es aproximado y la causa ("posible hidrografía", "posible relleno de pista") es una pista, no una certeza.

## Variante con la línea visual de EANA (uso interno)

`npm run build` también genera `web/eana.html`: la misma página con la paleta (#0072BB / #36BBED) y las tipografías (Encode Sans, Roboto) del sitio público de EANA. Los estilos están en `web/tema-eana.css`. La lógica es la misma, así que la prueba web se puede correr contra esta versión:

```bash
PAGE=eana.html npm run test:web
```

- **El logo no está en el repositorio.** Copiá el archivo oficial (pedido a Comunicación, idealmente en SVG) a `web/assets/logo-eana.svg` o `.png` y volvé a correr `npm run build`. Queda embebido en `eana.html`, así que la página sigue siendo un único archivo.
- `web/eana.html` y `web/assets/` no se versionan. Si el repositorio es público, no queda publicada una página con la marca de la empresa.
- Usar la marca hace que la herramienta parezca oficial. Antes de difundirla hace falta la aprobación del área que corresponda, y el aviso "no aprueba datos" tiene que seguir visible.

## Cambios esperados

`config/esperados.json` lista los cambios que vienen de reglas de diseño nuevas. Por ejemplo, la leyenda de unidades bilingüe (regla `leyenda-bilingue`). Un hallazgo que coincide con una regla pasa a estado **Esperado**: no cuenta como diferencia, pero sigue apareciendo en el reporte con el nombre de la regla que lo cubrió.

Medidas para que una regla no tape un error real:

- Solo se aplican a **cartas** (carta vs carta). Nunca se aplican a datos de tablas, a la consistencia interna ni a las coordenadas de fijos.
- Cada regla pide el texto de A y/o de B como expresión regular de al menos 6 caracteres que no acepte texto vacío. Si es un texto exacto (`^…$`), alcanza con 3.
- Si una regla coincide con más hallazgos que su `max` en una misma carta, **no se aplica** y aparece un aviso "regla demasiado amplia".
- Las pruebas verifican que una leyenda bilingüe con un error (por ejemplo "VERDADERAS" en lugar de "MAGNÉTICAS") siga saliendo como diferencia.

En la web, cada hallazgo de carta vs carta tiene un botón **Marcar como esperado**. Crea una regla exacta, limitada a ese procedimiento y guardada en ese navegador. Desde *Opciones › Cambios esperados* se pueden quitar, exportar como JSON e importar. Para que una regla sirva para todos, hay que agregarla a `config/esperados.json` y correr `npm run build`.

Para comparar sin aplicar las reglas:

```bash
npm run compare -- A.pdf B.pdf --sin-esperados
```

## Tolerancias por defecto

- Distancia: **0,06 NM**.
- Curso verdadero: **0,2°**.

Salen de los datos reales: en las 34 tramos recalculables de los dos PDF, la diferencia máxima entre lo publicado y lo calculado fue 0,050 NM y 0,1°. Ese valor coincide con el redondeo a 0,1 de lo publicado. La muestra es chica, así que hay que revisar las tolerancias cuando se sumen más procedimientos.

## Limitaciones conocidas

- No lee cartas escaneadas: el PDF tiene que tener texto.
- Algunos rótulos (cursos y marcas de latitud y longitud en el SUP) usan fuentes sin mapeo de caracteres y salen ilegibles como texto. Se marcan como "Revisar" y solo se controlan en la superposición gráfica.
- No verifica la simbología de altitudes (subrayado y sobrerrayado: "a", "a o por encima", "a o por debajo"). Hay que hacerlo a ojo.
- La superposición gráfica corrige desplazamientos, pero no cambios de escala ni rotaciones.
- En el SUP los textos verticales del margen se extraen sin espacios ("DISEÑOEANA-NAVEGACIÓN…"). Se comparan sin espacios, así que no da falsas diferencias, pero se muestran así.
- La capa de color no detecta cambios de tono menores a 8/255 ni rasgos de menos de ~12 píxeles por celda de 20×20 a la escala de comparación (1000 px de ancho).

## Estructura

```
src/engine.js         motor (navegador y Node)
web/index.html        página publicable (motor copiado entre marcadores)
web/tema-eana.css     estilos de la variante EANA (genera web/eana.html, no versionado)
cli/compare.js        comparación A vs B por línea de comandos
cli/report.js         reporte HTML
test/                 regresión, inyección de errores y prueba web
scripts/build-web.js  copia el motor dentro de la página
```

## Pendiente

- Subir a GitHub y correr las pruebas en CI. Para eso hay que decidir si los PDF de prueba se versionan.
- Ampliar el corpus: IAC de otros aeródromos, más STAR y WAC.
- Detectar subrayado y sobrerrayado de altitudes a partir del dibujo vectorial.
