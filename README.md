# Comparador de cartas y tablas AIP

En la página el título es **COMPARADOR** (la variante interna `eana.html` dice **COMPARADOR EANA**).

Compara cartas aeronáuticas y tablas de codificación de la AIP Argentina, tal como salen en PDF (exportadas de MicroStation):

| Modo | Qué controla |
|---|---|
| **Todo** | Todo lo de abajo de una vez, entre un archivo A (referencia) y un archivo B (a controlar) |
| Tabla vs tabla | Fila por fila: fijo, coordenadas, path terminator, fly-over, distancia, cursos, viraje, altitud, velocidad, especificación de navegación y RNP |
| Carta vs carta | Rótulos cambiados, faltantes o desplazados, símbolos de puntos significativos (GEN 2.3) que faltan o cambian de tipo, más una superposición gráfica (magenta = solo en A, azul = solo en B, verde = relleno o color distinto) |
| Márgenes | Encabezado, pie y textos de borde, campo por campo: publicación, página AIP, edición, fecha de vigencia, fecha de diseño, notas de cambio (es/en), criterio y área de diseño. Entre archivos (cartas y tablas) y dentro de cada archivo |
| Consistencia interna | Distancia y curso verdadero recalculados desde las coordenadas (Vincenty, WGS-84), fijos distintos con la misma coordenada (tramos de longitud cero) y separador decimal con coma ("30,6": se lee como 30.6 y se informa como formato a revisar). Cada transición se controla por separado: empieza con un IF o cuando la secuencia vuelve a empezar (las SID arrancan con un CF) |
| Fijos entre tablas | Un mismo fijo debe tener las mismas coordenadas en todas las tablas de A y de B |
| **Reporte - carta - tabla** | Lo que se cargue de un procedimiento: el reporte de diseño (*Instrument Procedure Report* de SID, STAR o aproximación), la carta (con su hoja de texto) y la tabla ARINC 424. Con dos cualesquiera se comparan esos dos; con los tres, las tres comparaciones en un solo resultado. Ver abajo |
| Reporte vs reporte | Dos versiones del reporte de diseño, sección por sección |

La herramienta **señala** diferencias, pero **no aprueba** datos: cada hallazgo lo revisa y decide quien firma.

## Uso

```bash
npm install
```

Para comparar dos PDF y generar `reporte/reporte.html` y `reporte/resultado.json`:

```bash
npm run compare -- AIP.pdf SUP.pdf --out reporte
```

Varios PDF de un mismo lado se juntan con `+` (por ejemplo, la carta, su página de texto y su tabla contra el reporte de diseño):

```bash
npm run compare -- reporte.pdf carta.pdf+texto.pdf+tabla.pdf --out reporte
```

**Cada archivo va solo a su casillero.** La página mira qué tiene cada PDF (reporte, carta, carta con su tabla, tabla ARINC 424 u hoja de texto) y lo ubica según el modo:

| Modo | A | B | B · hoja de texto | C · tabla ARINC 424 |
|---|---|---|---|---|
| Reporte - carta - tabla | reporte | carta | hoja de texto | tabla |
| Todo, Tabla vs tabla, Carta vs carta, Reporte vs reporte | lo que se soltó en A (referencia) | lo que se soltó en B (a controlar) | — | — |

Al abrir la página el tipo es **STAR** (orden: STAR · IAC · SID · WAC) y el modo **Reporte - carta - tabla**, el primero de la lista.

**Reporte - carta - tabla compara lo que esté cargado**, sin pedir los tres:

| Cargado | Se compara |
|---|---|
| reporte + carta | reporte vs carta (y la hoja de texto, si está) |
| reporte + tabla | reporte vs tabla ARINC 424 (ver «Reporte de diseño vs tabla ARINC 424») |
| carta + tabla | carta vs tabla |
| reporte + carta + tabla | las tres comparaciones en un solo resultado (ver «Carta, reporte y tabla juntos») |
| carta con comentarios del revisor | lista de lo que pidió corregir; con la versión siguiente, qué se corrigió (ver «Comentarios del revisor») |

El emparejamiento lo dice en cada par: «Reporte + carta», «Reporte + tabla», «Carta + tabla» o «Reporte + carta + tabla». Este modo reemplaza a los viejos «Reporte vs tabla» y «Carta vs tabla».

- Se pueden soltar todos los PDF juntos, en cualquier casillero: cada uno va solo al suyo y se avisa. Si se suelta la carta en el casillero del reporte, se mueve al que corresponde.
- Al cambiar de modo no hay que volver a cargar nada. Lo que el modo no usa queda guardado y se avisa debajo de los casilleros; al volver a un modo que lo usa, vuelve solo a su casillero.
- En los modos de dos versiones el contenido no dice cuál es la referencia, así que manda el casillero donde se soltó.
- Cambiar de modo borra los resultados si cambió lo que hay en algún casillero.

En la página web, cada casillero acepta varios PDF a la vez. Debajo de cada casillero cargado aparece el botón rojo **Eliminar** (con un cesto): vacía ese casillero para cargar otro archivo. Si ya había resultados, se borran, porque dependen de ese archivo. Cargar un PDF encima de otro también lo reemplaza.

**Tema claro u oscuro.** En la banda azul de arriba, «Tema» tiene tres opciones:
- **Auto** (de fábrica) sigue la configuración del sistema operativo o del navegador.
- **Claro** y **Oscuro** la fijan.

La elección se guarda en ese navegador (`localStorage`, clave `cmp.theme`) y se aplica antes de dibujar la página, sin parpadeo. Las cartas anotadas y los PDF y Word descargados quedan siempre sobre fondo blanco, como se publican.

**Ampliar una imagen.** En los resultados, tocá la carta, la tabla o la hoja de texto (o el botón **Ampliar** que aparece arriba a la derecha) y se abre un visor a pantalla completa:
- La imagen se vuelve a dibujar a 2600 px de ancho, no es la miniatura estirada. Abre acercada en el punto que tocaste.
- **+**, **−** y la rueda del mouse acercan y alejan (hasta 8× el tamaño ajustado). **Ajustar** vuelve a ver la imagen entera. Doble clic alterna entre las dos cosas.
- Se mueve arrastrando; en el celular, pellizco para acercar.
- **‹ ›** (o las flechas del teclado) pasan a la carta, la tabla o la hoja siguiente. **Esc** o **✕** cierran y devuelven el foco a donde estaba.
- Si tocaste un círculo numerado, ese hallazgo queda elegido en la lista y resaltado en la imagen ampliada.
- En **Carta vs carta** la superposición se amplía tal como se calculó (no se vuelve a dibujar), así que acercar mucho la pixela. Para ver nítidas las dos cartas en un punto, usá el detalle del hallazgo.

**Detalle de un hallazgo.** Tocá una fila de la lista y arriba de la vista aparece el detalle: un recorte ampliado de cada archivo en el lugar del dato, con su número.
- **Reporte**: el renglón del reporte de diseño que tiene el valor de referencia (ver «El reporte en la vista» abajo).
- **Carta** (o la hoja de texto): la zona del círculo.
- **Tabla**: la celda.
- En **Carta vs carta**, un recorte de la carta A y otro de la carta B, en el mismo lugar.
- Debajo de cada recorte va el valor que tiene ese archivo (esperado o encontrado).

Los recortes se dibujan directo del PDF a 4 px por punto, así que el texto se lee nítido. Tocar un recorte abre el visor en esa hoja completa, en ese punto; ahí **‹ ›** pasan solo entre los recortes del hallazgo. **✕** o volver a tocar la fila cierra el detalle. Si al hallazgo le falta un lugar (por ejemplo, el dato no aparece en el reporte), el detalle lo dice.

**El reporte en la vista.** Cuando hay reporte de diseño (Reporte - carta - tabla), la vista muestra, después de la carta y la tabla, cada página del reporte que tiene datos de hallazgos, con el dato encerrado y el mismo número. Esas páginas también están en la barra «Ir a» y en el PDF del registro, a continuación de la carta y la tabla de cada capa. El motor (`locateInReport`) ubica el dato así:
- Busca en la sección del reporte que corresponde al hallazgo, la misma que usa la checklist: fijos, umbrales, MSA, obstáculos, esperas, textos…
- Dentro de la sección, elige el renglón con el fijo y el valor. Los decimales del reporte valen para el entero redondeado (369,72 ft → 370'). En un tramo «A → B» se prefiere el renglón que nombra A y B en ese orden.
- Los cursos y distancias calculados desde coordenadas marcan el renglón de cada fijo. Las esperas se marcan en la sección Holding.
- Si el valor no aparece (por ejemplo, el bloque de comunicaciones pegado como imagen), marca el título de la sección.
- Los controles propios de la carta (escala, grilla, DEC MAG, unidades) no tienen dato en el reporte. Los de carta vs tabla se ubican solo si el renglón es inequívoco.

La página web (`web/index.html`) hace lo mismo en el navegador, sin enviar los archivos a ningún servidor. Después de tocar `src/engine.js`, copiá el motor dentro de la página:

```bash
npm run build
```

## Pruebas

Los PDF de prueba van en `samples/` como `aip.pdf`, `aip-star.pdf` (STAR SASA), `sup.pdf` las de SANC (`sanc-sup.pdf`, SUP A130/2026, y `sanc-amdt.pdf`, AMDT AIRAC 1/2027) y las muestras SADF del reporte de diseño (`sadf-*.pdf`; el reporte trae nombres y correos del personal, por eso tampoco se versiona). No se versionan; ver "Pendiente".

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
- `npm run test:web`: abre la página en Chromium, carga los dos PDF, corre el modo "Todo" y verifica que no haya errores. Si están las muestras SADF (`sadf-reporte.pdf`, `sadf-carta.pdf`, `sadf-texto.pdf`, `sadf-tabla.pdf`), también corre "Reporte vs carta" con la carta en B, la hoja de texto en su casillero y la ARINC 424 en C, y verifica que ninguno pise la carta.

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

**Coincidencias:** por defecto, el PDF, el CSV y el registro copiado traen solo diferencias, no encontrados, ítems para revisar y esperados. Para el registro completo hay que tildar «Incluir los ítems que coinciden» en Opciones (en la línea de comandos, `--con-coincidencias`). El total de coincidencias se sigue mostrando como número en el resumen.

**Hojas suspendidas:** una hoja con el sello «SUSPENDIDA» (la palabra sola, en letra de 12 pt o más) no se compara: queda fuera de cartas, tablas, márgenes y reportes. Se informa en el casillero del archivo («3 hojas SUSPENDIDAS (no se comparan)»), en la primera hoja del PDF y en la línea de comandos. Una nota de texto como «procedimiento suspendido» no la activa.

En las dos imágenes el fondo es la carta A atenuada. En cada zona marcada aparece la superposición real, pero solo la capa del hallazgo: magenta y azul para texto y trazo, verde para relleno o color. Así un cambio para revisar no ensucia la imagen de diferencias. Los números son los de la columna N° de la tabla. Los hallazgos sin posición en la carta (márgenes, resúmenes) se listan debajo de la imagen.

### Tablas marcadas con círculos (PDF de la web)

Al leer una tabla de codificación se guarda la caja de cada celda, el área de la tabla y dónde está escrito cada campo del margen (fecha de diseño, edición, fecha de vigencia, página AIP). Con eso, el PDF y la vista en pantalla muestran la tabla real con un **círculo numerado** en la celda de cada hallazgo. El número es el de la columna N°.

Las hojas con tablas van **apaisadas** (A4 horizontal); la portada y las comparaciones de cartas siguen en vertical.

- **Tabla vs tabla**: en la misma hoja, la tabla A a la izquierda y la tabla B a la derecha, a la misma altura y recortadas al área de la tabla. La misma celda queda marcada en las dos. Si la tabla ocupa varias hojas, se emparejan por orden (hoja 1 de A con hoja 1 de B) y solo salen las hojas que tienen marcas. Los textos del margen con diferencias se agregan como franjas aparte, separadas por una línea punteada. Después va la tabla de hallazgos: en la misma hoja si entra y, si no, en la siguiente.
- **Carta vs tabla**: la carta a la izquierda y la hoja de la tabla a la derecha, en la misma hoja del PDF. Si la altura común deja una de las dos con menos del 35 % del ancho (por ejemplo, una hoja de tabla de una sola fila), cada una se ajusta a su propia columna. Si hay marcas en varias hojas de la tabla, sale una hoja del PDF por cada una, con la carta mostrando solo los hallazgos de esa hoja.
- También se marcan las celdas de los hallazgos de consistencia (por ejemplo, las dos coordenadas iguales de un tramo de longitud cero).

Los hallazgos sin celda (por ejemplo, un fijo que aparece en la carta y no en la tabla) se listan debajo de la imagen.

## Checklist de revisión cartográfica (SID, STAR, IAC)

**En todos los modos.** La checklist cartográfica (LRC) y la verificación independiente (VI) se pueden generar desde cualquier comparación de una SID, STAR o IAC: Todo, Tabla vs tabla, Carta vs carta, Carta vs tabla, Reporte vs carta, Reporte vs tabla y Reporte vs reporte. Lo único que no tiene checklist es el resultado «Registro de fijos, márgenes y tablas sin pareja», que no es un procedimiento.

- Sin reporte de diseño, el encabezado (OACI, aeródromo y procedimiento) sale del título de la carta o de la tabla, por ejemplo «SAN FERNANDO (SADF)». Diseñador y verificador quedan para completar.
- Cada hallazgo va al ítem que corresponde. La observación nombra los dos lados según la comparación: «tabla «054º», carta «055º»», «tabla A … tabla B …», «publicado … calculado …».
- **Sin S automática** cuando no hay reporte o se comparan dos versiones (A vs B): que coincidan no prueba que el dato esté bien. En esos casos la herramienta marca solo N/U donde hay diferencias y el resto queda para el revisor.
- El nombre del archivo sale de la carta o la tabla que se controla: la B en las comparaciones A vs B y la ARINC cuando se comparan reporte y tabla sin carta.


Al comparar **Reporte vs carta** de una SID, STAR o IAC, la checklist de revisión (LRC) se completa sola con la plantilla del **procedimiento elegido** arriba (STAR = plantilla B, IAC = C, SID = D). Se descarga en Word con el botón «Descargar checklist … (Word)», al lado de «Descargar reporte PDF», y debajo de los resultados queda el panel para revisarla y modificarla antes de bajarla. Si el código del archivo de la carta (B20, C00, D20…) o el reporte son de otro procedimiento que el elegido, el panel lo avisa.



- Cada hallazgo va al ítem que le corresponde. El ítem se reconoce por su texto ("Elevación del AD.", "HLDG", "Cursos y distancias"…), así que no depende de la numeración del reporte, que cambia entre ILS, VOR y RNP. Los textos del reporte (texto de la STAR/SID, notas, frustrada) se ubican por el número de sección, que es el que figura en la columna "Reporte" de la plantilla.
- **N** cuando el ítem tiene una diferencia o algo no encontrado. En Observaciones va el N° del hallazgo (el mismo del registro de diferencias en PDF), lo que dice el reporte y lo que dice la carta o la tabla.
- **S** solo en los ítems que la herramienta controla completos (identificación OACI, elevación del AD, frecuencias, ubicación y valor de cotas, escala, unidades de medida) y cuando todo coincide.
- Los demás quedan **sin marca** para el control a ojo. Si hubo controles automáticos sin diferencias, la observación lo dice ("Sin diferencias en 27 controles automáticos; el resto del ítem se controla a ojo").
- En pantalla se puede cambiar cualquier marca u observación antes de descargar. Tocar un N° lleva al hallazgo en la lista y en la carta.
- **Ítems no satisfactorios y Otras consideraciones los arma el usuario.** Debajo de los ítems, el panel muestra una fila por cada ítem marcado N/U, con su caja de "corrección requerida", y al final la caja de "Otras consideraciones / comentarios". Las dos arrancan **vacías**. Arriba de cada caja aparecen sugerencias: para un ítem, lo que hay que corregir y sus observaciones; para Otras consideraciones, de qué archivos salió la checklist, la referencia a los N° del registro y las diferencias que no tienen ítem. Tocar una sugerencia la agrega al texto, y tocarla de nuevo la quita. También se puede escribir a mano. Al Word y al PDF va solo lo que quedó escrito. Si un ítem N queda sin corrección, su fila sale con la celda vacía, aunque la plantilla pide informarla. Lo mismo vale para la verificación independiente.
- Se descarga en **Word** (la plantilla original completada: casillas de Word marcadas, encabezado, cuadro de aprobación con fecha, draft y estado) y en **PDF** (el mismo contenido, con el logo y el pie de la plantilla).
- Nombre del archivo: `<código de la carta>_LRC_Draft_<letra>_Cartografía`, con el código tomado del nombre del PDF de la carta (`B20_DF05__2600_CARTA_v10_PA.pdf` → `B20_LRC_Draft_A_Cartografía.docx`). La letra del draft y el nombre se pueden cambiar.

Las plantillas de la LRC están en `plantillas/`, tal cual se recibieron: `BXX_LRC_…docx` (STAR), `CXX_LRC_…docx` (IAC) y `DXX_LRC_…docx` (SID). `npm run build` las incluye en `web/index.html` (y en `eana.html`), así que la página pública, GitHub Pages y el link del artefacto las traen sin cargar nada. La página no muestra ningún logo: el de EANA, el de la Secretaría de Transporte y el de IDS están solo dentro de los Word de la checklist. Para cambiar una plantilla se reemplaza el archivo en `plantillas/` (con el mismo comienzo de nombre: `BXX_LRC`, `BXX_LV`…) y se vuelve a correr el build.

El PDF de la checklist es una reproducción de la plantilla (tabla, logo y pie), no una conversión de Word: el documento "tal cual" es el Word.

## Verificación independiente del diseño (SID, STAR, IAC)

En el mismo panel, la pestaña **Verificación independiente (diseño)** completa la lista de verificación independiente del diseñador / verificador (modelo PRO/233/M21: `BXX_LVL` = STAR, `CXX_LVA` = IAC, `DXX_LVS` = SID). Se baja en Word con «Descargar verificación independiente … (Word)», también en la barra del resultado, o en PDF desde el panel.

- **La página solo marca el apartado 2 «Reporte y ARINC 424».** Los apartados 1 (General) y 3 (Archivo de diseño) quedan sin marca para el verificador: en pantalla dicen «Lo completa el verificador».
- El ítem 2.n sigue la sección n del reporte de diseño (2.12 IAC = 12. Communications Block, 2.15 SID = 15. Departure Climb Rate Table…). Los hallazgos se ubican primero por el texto del ítem («Sigla OACI», «Coordenadas de puntos», «Controlar Tabla ARINC 424»…) y, si no, por esa sección.
- **U** cuando hay una diferencia o algo no encontrado entre el reporte y la carta o la ARINC 424 (casillero C). **N/A** en los renglones «N/A» de la plantilla. **Nunca S sola**: que la carta coincida con el reporte no verifica el dato contra su fuente (AIP, MADHEL, archivo de obstáculos, archivo de control de coordenadas). La observación dice «Coincide con la carta en N controles; falta verificar el dato en su fuente», y el botón **Marcar S lo que coincide** pone S, a pedido del verificador, en los ítems del apartado 2 sin marca cuyos controles coinciden todos.
- Los hallazgos de cartografía pura (escala, grilla, DEC MAG, unidades, círculo de 10 NM) no van a la verificación: son de la LRC.
- Encabezado: OACI, aeródromo e identificación del IFP salen del reporte; **diseñador y verificador** salen del bloque «Coordination» del reporte (los «de actualización» si los hay, si no los «originales»). Archivo AIXM, draft y nombres se pueden editar. Cuadro de aprobación: draft, fecha, archivo AIXM, verificador y «Requiere revisión» si hay algún U.
- Nombre del archivo como el de los modelos: `<diseño>_LV<L|A|S>_Draft_<letra>`, con el diseño tomado del PDF de la carta (`B20_DF05__2600_CARTA_v10_PA.pdf` → `B20_DF05__2600_LVL_Draft_A.docx`).

Las plantillas de verificación son los modelos recibidos **en blanco**: `plantillas/BXX_LVL_Draft_X.docx`, `CXX_LVA_Draft_X.docx` y `DXX_LVS_Draft_X.docx`, sin nombres, marcas, observaciones ni autor del archivo. Se mantienen su formato, numeración y textos (incluido el título «LISTA DE VERIFICACIÓN (STAR)», sin «INDEPENDIENTE», y la numeración repetida 2.24/2.25 de la SID). Esas dos filas repetidas de la SID son «N/A» sin contenido: la app las saca de la pantalla y del Word que genera (una fila «N/A» con un número que ya apareció). El archivo de la plantilla no se toca; conviene corregirlo en el modelo oficial.

- **Draft:** es uno solo por carta. Lo que se escribe en la LRC vale para la VI y al revés, también si se vuelve a comparar la misma carta. Se puede escribir «b» o «Draft B», y queda «B».
- **PDF de la VI:** los números 1.1 a 1.7 son una lista automática de Word (la celda no tiene texto); el PDF los escribe igual que en pantalla. El número de página es el del PDF, no el guardado en el pie de la plantilla.
- **Estado** (cuadro «Aprobación para seguir adelante»): lo elige o escribe el usuario, con sugerencias (Aprobado, Aprobado con observaciones, Requiere revisión, Nuevo draft). Si no lo toca, va la sugerencia automática: con ítems U/N, «Requiere revisión» (VI) o «Nuevo draft» (LRC); sin ítems U/N, vacío.

## Reporte de diseño vs carta

Sigue las guías "Del reporte a la carta" (SID, STAR, ILS y VOR/RNP). El reporte tiene más datos que la carta; lo que va a la carta está en **azul o celeste**. El color se lee del PDF (el operador de relleno de cada texto), no de una imagen, así que es exacto. Las secciones se reconocen por el **título**, no por el número, porque la numeración cambia entre el reporte de SID, STAR y aproximación.

**Carta vertical u horizontal, y hoja de texto.** Al leer cada página se mira hacia dónde está escrita la mayor parte del texto (pesado por cantidad de letras, sin contar los rótulos inclinados sobre las rutas). Si la página está «acostada» (una carta horizontal guardada en una hoja vertical, como se imprime en la AIP, o una carta girada 180°), se endereza antes de leerla y se dibuja con el mismo giro, así el encabezado, el título y los círculos quedan donde corresponden. El casillero lo informa («1 horizontal · 1 girada para leer»). Probado girando 90°, 180° y 270° la STAR de SADF y la IAC de BE13: dan los mismos hallazgos que la original; ninguna de las 220 páginas derechas de las muestras se gira.

La hoja de texto de la carta (descripción, falla de comunicaciones) tiene el rótulo del procedimiento, pero no es la carta: casi todo son renglones largos (en las muestras, 8 % de rótulos de 1-2 palabras, contra 78 % o más en las cartas). Se reconoce sola y nunca se compara como carta: no busca ahí encabezado, TA, AD ELEV ni variación. Sirve para encontrar los textos del reporte, cargada en su casillero o en el mismo PDF que la carta. Los textos hallados en la hoja de texto (iguales, con diferencias o para revisar) se marcan **sobre esa hoja**, con círculo y número: en la página, debajo de la carta, y en el registro PDF, en una hoja «Diferencias · hoja de texto» o «Para revisar · hoja de texto» después de la carta.

| Del reporte | En la carta | Cómo se compara |
|---|---|---|
| Procedure Identification + designadores, AD Name, ICAO | Título | Igual, sin importar espacios (sirve para títulos girados 90°) |
| AD Elevation (valor en ft entre paréntesis) | AD ELEV | El valor alineado con el rótulo, en el sentido del texto |
| Variation (valor y año), TA | Recuadro de MSA, TRANS ALT / TA | Igual |
| Minimum Sector Altitude | Círculo MSA | Radio, referencia (ARP o ident.) y altitud de cada sector |
| NAVAID, Fix and Waypoint | Rótulos de fijos | Que esté el fijo. La altitud mínima: si está **en azul** tiene que estar debajo del fijo; si no está en azul solo se compara cuando la carta muestra una. Coordenadas y frecuencia cuando la carta las tiene (redondeo: 5 o más hacia arriba) |
| Holding | Espera | MHA, velocidad máxima, alejamiento (NM o MIN), WD y los dos rumbos |
| Controlling Obstacles | Cotas | Cada obstáculo que no es DTM tiene que tener su cota en la carta, en su posición. Redondeo: 0,5 o más hacia arriba (93,50 → 94', como en la SID RNP RWY 31). El obstáculo más alto de la carta (Highest Point / Chart Highest Obst.) va siempre hacia arriba (802,17 → 803') |
| Controlling Obstacles (altitud mínima) | **Altitud del tramo** | Para cada tramo, la mayor "Minimum Altitude" de sus obstáculos. Los tramos salen de "Controlling Obstacles (Cont.)" (p.ej. `LANDA - TF #2 (LANDA - DF423)`). Si la cantidad de filas coincide con la de tramos se asignan en orden; si no, por cercanía respetando el orden. En los tramos HM se controla contra la MHA de la espera |
| Remarks (Highest Point, cambios, fecha de diseño) | Cota máxima, margen | Igual |
| Textos (STAR/SID text, notas, frustrada) | Notas de la carta y página de texto | Se cubre el texto sin espacios ni signos con los textos de la carta: no importa dónde corta la línea. Una diferencia se muestra palabra por palabra (p.ej. «CURSE» en vez de «COURSE») |
| Segments (IAC: curso magnético y distancia de cada tramo) | Rótulos sobre el tramo | Igual: curso al grado, distancia a 0,1 NM |
| Coordenadas de los fijos + DEC MAG (SID/STAR, sin tabla de tramos) | Rótulos sobre el tramo | Distancia geodésica (WGS-84) a 0,1 NM ± 0,1; curso magnético ± 2º (la declinación real en cada fijo no es la redondeada de la carta). Un curso a más de 5º es Diferencia. **Con la ARINC cargada el curso no se controla con el reporte:** lo manda la tabla |
| Variation | Flecha del norte magnético | Valor del rótulo inclinado («10ºW»); la orientación se mira a ojo |
| — | Nota de unidades | «ALT, ELEV & HGT: FT», «DIST: NM», «BRG: MAG» |
| — (IAC) | Círculo de 10 NM | Rótulo «10 NM» + ARP o identificación de la radioayuda |
| (tabla cargada con la carta) | Tabla de codificación | Coordenadas de cada fijo contra el reporte |

**ARINC 424 cargada junto con la carta.** Los reportes no traen la codificación ("See Report ARINC 424"), y es la codificación la que define qué fijos llevan altitud o velocidad en la carta. En «Reporte vs carta» hay dos casilleros más: **B · Hoja de texto (opcional)**, para la segunda hoja de la carta cuando viene en otro PDF, y **C · ARINC 424 (opcional)**, para la tabla. Cada uno se carga aparte y no pisa la carta. El casillero B sigue aceptando carta + hoja de texto juntas si vienen en un solo PDF o se eligen a la vez. En los otros modos esos dos casilleros no aparecen. Si se carga la ARINC 424 del procedimiento:

- Fijo con restricción en la ARINC (`+4000`, `FL200`…): tiene que estar junto al fijo con ese valor (OK, Diferencia o No encontrado). La simbología "a / a o por encima / a o por debajo" se mira a ojo.
- Fijo con `N/A`: no se controla altitud. Si la carta muestra una igual, sale Revisar ("la ARINC no restringe este fijo"); también si el reporte la marca en azul y la ARINC no la codifica.
- La restricción codificada no puede quedar por debajo de la altitud mínima del reporte (salvo "a o por debajo"): si pasa, es Diferencia entre la tabla y el diseño.
- Velocidades (`-250`): «MAX 250KT» junto al fijo o en una nota que lo nombre (o que nombre su función: IAF, IF…).
- Altitud por tramo (de los obstáculos): deja de avisar cuando el tramo no muestra altitud; solo da Diferencia si la carta muestra una por debajo de la mínima.

Sin la ARINC, se controlan las altitudes marcadas en azul en el reporte, y los fijos con una altitud no marcada que la carta muestra distinta van juntos en un solo Revisar ("Altitud del fijo sin decidir"). La ARINC es la autoridad: si le falta una restricción, la herramienta no lo detecta (solo detecta una restricción por debajo de la mínima).

**Georreferencia.** Para ubicar cotas y tramos se usa la grilla rotulada de la carta (meridianos y paralelos, con grados y minutos en el mismo texto o en textos separados: «58º» «30'» o «34º» sobre «20'»); los fijos del reporte confirman el ajuste, y eso mismo es el control del ítem **Grilla LAT/LONG**. Si no hay grilla, se ajusta con los rótulos de los fijos descartando los recuadros "fuera de escala". Con la grilla también se controla la **escala gráfica**.

Otros criterios, ajustados con las cartas BE13 (SABE) reales:

- Una coordenada impresa es del rótulo más cercano: la de la radioayuda («AE 109.5») no se atribuye al FAP del perfil que está al lado.
- Una radioayuda rotulada con su frecuencia en el mismo texto («AE 109.5») cuenta como rótulo del fijo.
- Un párrafo del reporte sigue en el renglón siguiente si el anterior termina en coma o en un conector («…virar a la izquierda hasta» / «BE815 alcanzando…»). Si una frase se repite en el párrafo, cada aparición se busca por separado.
- Las indicaciones para el cartógrafo («En planta», «En perfil») no son texto de la carta.
- Si la carta remite a otra página («Ver página siguiente») y esa página no se cargó, los párrafos que faltan salen en un único Revisar.
- La altitud debajo del nombre de un fijo (NEBOX / FL200) no se toma como altitud del tramo.
- Una cota cercana con un valor muy distinto (803' junto a la posición de 278') es otra cota: sale Revisar, no Diferencia. Si la cota cercana es de otro obstáculo del reporte, se ignora.
- En las SID no se controla la altitud máxima por tramo (los obstáculos de salida no dan una altitud a publicar en el tramo).

Criterios agregados con la STAR RNP RWY 23 de SADF (carta horizontal con el encabezado girado a la derecha):

- **Rótulos del encabezado:** se buscan de más preciso a menos preciso («TRANS ALT» antes que «TA») y solo entre textos derechos o girados 90º. Un «TA» inclinado sobre una ruta ya no se toma como el rótulo de la altitud de transición. El valor se acepta como `10000'` o `10000 FT`.
- **Numeración de los textos («1)», «a)»):** se compara aparte del cuerpo del texto. Si el número es otro, o si en la carta está separado del texto por más de un espacio (tabulación de la hoja de texto), sale **Revisar** y no Diferencia, con el círculo sobre el número.
- **Renglón cortado en otro lugar:** si el reporte corta un párrafo en otro punto que la carta («… join ILRAR IAF» / «HLDG until being cleared by ATC.»), se prueba unido al renglón de al lado de la misma sección. Si así está entero, es **Coincide**, con una nota.

Criterios agregados con la NDB RWY 31 de SABE:

- **Esperas:** el óvalo se ubica por el par de rumbos de la espera (los dos rótulos a menos de 75 pt, el par más cercano al fijo). La MHA, la velocidad y el tiempo se buscan dentro del óvalo, no junto al nombre del fijo, que puede estar lejos (UVLIN tiene su espera debajo del bloque de nombre y coordenadas).
- **Fijos sin nombre en la carta** (BE001, BE004…): se aceptan rotulados por su distancia DME («D16.2 FDO»). La distancia sale del tipo del fijo en el reporte («NDB N304.0209º DME FDO 11.0485NM») o se calcula con las coordenadas del fijo y de la radioayuda DME. Coincide redondeada a 0,1 NM: OK. Si difiere en 0,1, como BE001 (11,0485 NM y la carta dice D11.1), el resultado es Revisar. La altitud del FAF y la MDA del MAPt se buscan también en el perfil. Esos rótulos DME sirven además para la georreferencia.
- **Radioayuda de una letra** (NDB «N»): se lee del reporte y se controlan su posición, sus coordenadas, su frecuencia en kHz («N 375») y el rótulo «10 NM N» del círculo.
- **Texto con números de otro renglón:** «Elev 131 ft, a 251 m» en el reporte y «Elev 133 ft, a 251 m» en la carta sale Diferencia aunque «131 ft» exista en otro renglón de la carta.
- **28. Segments contra las coordenadas del propio reporte:** si el curso publicado de un tramo recto difiere en más de 1º del rumbo entre las coordenadas de sus fijos, sale Revisar; si difiere en más de 5º, sale Diferencia. Es un control interno del reporte. El ruido normal en las muestras es de 0,3º como máximo. Si la carta coincide con el rumbo calculado y no con el publicado, el curso del tramo sale como Revisar con esa aclaración.
- **Rótulos inclinados de un tramo:** tienen que estar paralelos a ese tramo, con 20º de tolerancia. Así el «314º» de BE006 → BE056 no se toma como curso de UVLIN → BE006, que pasa cerca.
- **Obstáculos repetidos:** un obstáculo que figura en dos segmentos (164, Final y Missed Approach) se controla una sola vez.
- **Grilla:** un fijo cuyo rótulo está hasta 65 pt encima del símbolo, con el bloque de coordenadas en el medio, cuenta como ubicado.

Resultado con la NDB RWY 31: 78 controles. Las diferencias reales son 4:

- La tabla Holding del reporte da MHA 5000 ft para EVLES. La carta, el mínimo del fijo y el texto de la frustrada dicen 3000.
- 28. Segments da para UVLIN → BE006 el mismo curso que para POTNI → BE006 (315,18º). Las coordenadas dan unos 221º, y en la carta ese tramo es un arco DME 35.5.
- La cota del obstáculo 164 (802,17 ft) figura en la carta como 803'. En este reporte el más alto es el 4641 (872,80 ft → 873'), así que el 164 lleva el redondeo común: 802'. En las otras cartas de SABE el 164 sí es el más alto, y ahí 803' es correcto.
- En el texto de la frustrada, la carta dice «CON» donde el reporte dice «EN».

Resultado con las BE13 (SID D20, STAR B20, IAC ILS Z RWY 13 CAT II C00): ninguna diferencia. Quedan para revisar a ojo el bloque de comunicaciones (imagen en el reporte), las cotas 715' (SID), 278' (IAC), 171' y 172' (STAR), que no están en la carta, y el procedimiento de falla de comunicaciones de la STAR, que va en la página siguiente.

Resultado con el ejemplo SADF (STAR RNP RWY 05, reporte + carta + página de texto + tabla): 99 coincidencias y estos hallazgos, todos verificados a mano:

- Cota `369'`: el obstáculo es 369,72 ft, redondeado da `370'`.
- Nota en inglés: «On **curse** 272º» en la carta, «On **course**» en el reporte.
- El reporte numera «1)» el segundo caso del procedimiento de falla en inglés; la página de texto dice «2)».
- Tabla: LANDA y DF423 tienen la coordenada de DF422 (tramos de 24,7 y 14,5 NM con longitud cero).
- Escala gráfica: 10 NM ≈ 52 pt; según la grilla 10 NM ≈ 82 pt (Revisar).
- Revisar: el bloque de comunicaciones del reporte es una imagen; la cota de 223 ft (LANDA → DF423) no aparece; los tramos TF no muestran altitud en la carta (ver Pendiente).

## Carta, reporte y tabla juntos

Con reporte y carta en **Reporte - carta - tabla**, si además hay una tabla, sea la ARINC 424 del casillero C o la tabla en el mismo PDF que la carta, el resultado junta las **tres comparaciones de a pares** en una sola lista, numerada de corrido:

- **reporte vs carta**: lo de siempre. La ARINC sigue decidiendo qué altitudes y velocidades van en la carta.
- **reporte vs tabla**: el control completo de la sección siguiente (tramos, esperas, altitudes), con la celda de la tabla marcada. «ARINC vs altitud mínima» no se repite, porque ya sale en reporte vs carta.
- **carta vs tabla**: fijos, cursos, distancias y altitudes de la carta contra la tabla, igual que cuando se cargan solo carta y tabla.
- Con «Consistencia interna» marcada, también la de la tabla.

**El reporte desempata.** Cuando carta y tabla no coinciden en una distancia, se mira la distancia entre las coordenadas del reporte:
- Si coincide con la tabla, la nota dice «corregir la carta».
- Si no coincide, la nota dice «revisar la tabla».

Donde el reporte ya controló la distancia de una celda, la consistencia interna de esa misma celda no se repite. Ejemplo de SADF: LANDA y DF423 tienen la coordenada de DF422 copiada. La distancia publicada está bien y el error está en las coordenadas, que ya salen marcadas, así que los dos avisos de «longitud cero» desaparecen.

Cada fila de la lista dice de qué comparación viene, y el registro en PDF también.

**Vista:**
- La carta va arriba, la tabla con un círculo en cada celda con hallazgo justo debajo, y al final la hoja de texto.
- Arriba de la vista, una barra lleva a cada imagen y dice cuántas marcas tiene.
- Tocar una fila de la lista lleva a la imagen donde está su círculo y lo resalta, sea en la carta, la tabla o la hoja de texto.

**PDF:** la carta y la tabla van lado a lado, cada una con sus círculos, y la hoja de texto marcada en la página siguiente. Antes, con tabla cargada, la hoja de texto faltaba en el PDF.

La checklist y la verificación independiente se arman con los hallazgos de las tres comparaciones, así que una sola corrida alcanza para la checklist del procedimiento completo.

**Qué hay que corregir en: Todo · Carta · Tabla.** Arriba de la lista, para repartir las correcciones entre cartografía y quien hace la ARINC:
- **Carta**: lo de reporte vs carta (incluida la hoja de texto) y las diferencias carta–tabla donde el reporte da la razón a la tabla.
- **Tabla**: lo de reporte vs tabla, la consistencia interna y las diferencias carta–tabla donde el reporte da la razón a la carta (o a ninguna).
- Las diferencias carta–tabla que el reporte no puede desempatar (fijos, cursos magnéticos, altitudes) aparecen en los dos. Cada fila dice «corrige: carta», «corrige: tabla» o «corrige: carta o tabla».
- La lista, los círculos, los contadores, el PDF y el CSV siguen el filtro; el PDF y el CSV llevan «-carta» o «-tabla» en el nombre. La checklist y la verificación independiente usan siempre todo.

## Reporte de diseño vs tabla ARINC 424

En **Reporte - carta - tabla** con reporte y tabla y sin carta: A = reporte de diseño, C = tabla ARINC 424. Se controla:

- **Fijos y coordenadas**: cada fijo de la tabla en el reporte y al revés (salvo radioayudas), y sus coordenadas al 0,01".
- **Transiciones y tramos**:
  - A cada transición del reporte le corresponde la de la tabla que empieza (STAR) o termina (SID) en el fijo que le da nombre. Si ninguna, la que más fijos comparte.
  - Cada tramo del reporte tiene que estar en esa transición, llegando al mismo fijo y con el mismo *path terminator*. Los tramos sin fijo de llegada (CA hasta una altitud, con «N/A» en Fix Ident) se buscan por tipo; «N/A» no cuenta como fijo.
  - Los tramos de la tabla que el reporte no tiene salen **Revisar**. La primera fila (IF) no cuenta como tramo.
  - Una transición de la tabla que no está en el reporte sale **Revisar**.
- **Esperas**: si la tabla tiene la fila HM/HA/HF del fijo, se comparan viraje, altitud, velocidad, distancia de alejamiento y rumbo. El rumbo se da por bueno si coincide con cualquiera de los dos del reporte. Si la tabla no codifica la espera, sale un aviso **Revisar** por fijo («Espera LANDA», etc.), porque puede estar en otra tabla de esperas; el aviso marca en la tabla la fila del fijo, que es donde tendría que seguir la fila de la espera.
- **Tramo que empieza con un viraje** (CF después de sobrevolar un fijo): la carta rotula solo la recta que llega al fijo siguiente, así que curso y distancia se buscan ahí. Si el rótulo tiene otro valor se muestra cuál es. Un rótulo con el valor de la tabla pegado al otro ya asociado (39.1 junto a 002º) es del mismo tramo, aunque la recta se aparte de la línea entre los dos fijos.
- **Espera con dos velocidades en el reporte** (columna Max IAS y notas): se avisa la contradicción, y carta y ARINC se comparan con la de las notas.
- **Mapa girado**: si el norte de la carta no va justo hacia arriba, el giro se mide con los rótulos de la grilla repetidos en los bordes antes de ubicar fijos, cotas y escala.
- **Tabla repartida en varias hojas**: si la ARINC se carga en un PDF por hoja, o si una hoja de continuación no trae el nombre completo del procedimiento, las partes se unen y se comparan como una sola tabla. Antes cada parte se comparaba con todo el reporte y salían como faltantes los fijos de la otra. Dos copias o versiones de la misma tabla no se unen. Un fijo se avisa como faltante solo si no está en ninguna de las tablas cargadas del procedimiento.
- **Celda de la ARINC en cada aviso**: todo hallazgo en que interviene la ARINC 424 (altitud o velocidad decididas por la ARINC, ARINC vs altitud mínima, esperas, tramos que no están en la transición) marca su celda en la tabla, y el detalle la muestra junto al recorte del reporte. Si el dato no figura en la tabla, el detalle muestra la tabla sin círculo («no figura en la tabla») para ver qué tiene.
- **Controles por par**: arriba de la lista, una línea dice cuántos controles hubo entre cada par de documentos (reporte vs carta, reporte vs tabla (ARINC), carta vs tabla (ARINC)…) y si todo coincide. Así se ve que la ARINC se comparó aunque no tenga ningún aviso.
- **Altitudes**:
  - Ninguna restricción de la tabla puede quedar por debajo de la altitud mínima del reporte («−» no cuenta como piso).
  - La altitud que el reporte manda a la carta (azul) tiene que estar codificada en la tabla. Si no lo está, o tiene otro valor, sale **Revisar**.
- **Distancia de cada tramo**, calculada con las coordenadas **del reporte** (geodésica WGS-84), contra la de la tabla. Esto marca la celda aunque la tabla sea coherente consigo misma, por ejemplo si coordenada y distancia se copiaron mal juntas.
- **Los cursos los manda la ARINC.** Ni el curso de la tabla ni el de la carta se comparan con las coordenadas del reporte: el de la carta se compara con la tabla, y el de la tabla se controla con sus propias coordenadas. En un tramo CF que sale de un fijo que se sobrevuela, el curso no es el rumbo entre los dos fijos (ASDAR → ATOVO en SADP: 334,1° contra 330,0°); ahí solo se avisa si la recta del curso pasa a más de 6 NM del fijo de salida, que ningún viraje explica, o si magnético menos verdadero se aparta más de 1° del resto de la tabla (número mal copiado). Los 6 NM y el 1° son criterios de la herramienta, no de una norma.
- Con «Consistencia interna» marcada, también la consistencia de la tabla: distancias y cursos verdaderos recalculados desde las coordenadas de la tabla, y coordenadas repetidas. No se repite en las celdas que ya controló el reporte.

La vista y el PDF muestran la tabla con un círculo numerado en cada celda con hallazgo, una hoja por página. La **verificación independiente** se completa igual que con la carta. La checklist cartográfica también se ofrece, pero sin carta los ítems de cartografía quedan para el revisor.

Lo que el reporte no trae no se controla contra él: cursos (los manda la ARINC), velocidades fuera de las esperas, fly-over, RNP y especificación de navegación. Probado con la STAR SADF, la SID RNP RWY 31 de SABE (4 transiciones con tramo CA inicial), el ILS Z RWY 13 CAT II y el ILS X RWY 13 de SABE (frustrada y espera).

## Obstáculos: XML y KMZ de FPDAM

En **Reporte - carta - tabla** hay un casillero opcional para los obstáculos del diseño. Acepta el **XML** (AIXM 5.1) y los **KMZ/KML** («Flight Inspection File», uno por variante: LNAV y Baro VNAV), juntos o por separado. Se leen en el navegador: no se suben ni se guardan. El XML pasa los 100 MB y se procesa de a 4 MB.

| Control | Contra qué | Tolerancia |
|---|---|---|
| Posición de cada obstáculo del reporte | base del XML (o del KMZ) | 3 m |
| Elevación de cada obstáculo del reporte | elevación **+ precisión vertical** de la base | 0,1 ft |
| Obstáculo determinante de cada tramo | carpetas «Controlling obstacle» del KMZ, por fase y variante | mismo punto y elevación, dentro del área del tramo |
| Cada cota de la planta de la carta | obstáculo de ese valor junto al rótulo (o punto de terreno del reporte) | 14 pt; 35 pt la cota máxima, que lleva flecha |

- **Pico, punto o nada:** el obstáculo lleva un pico «^» al lado de la cota, el punto de terreno (DTM) un punto, y la altitud de vuelo ninguno de los dos. La herramienta lee los picos del dibujo del PDF y asigna cada uno a una sola cota, así que una altitud (4000') no se confunde más con un obstáculo. También recupera la cota que el PDF entrega pegada a otro rótulo («463'SAR 01»). Si en el lugar del obstáculo hay un pico y no se pudo leer el número, el aviso lo dice.
- **Rótulo sobre su punto:** con la grilla se sabe dónde va cada fijo del reporte. Si su nombre está escrito a más de 60 pt de ahí, o junto al punto de otro fijo que no tiene el suyo, sale una diferencia que dice qué nombre lleva cada punto. Los fijos de los recuadros fuera de escala no cuentan.
- **Bloques de la carta:** el título (procedimiento y designadores) no se usa como texto del procedimiento. Cada párrafo del reporte se compara con el renglón más parecido del bloque de texto, y se dice qué palabra cambia, falta o sobra.
- **Cotas de más:** una cota dibujada en el mapa que no es de ningún obstáculo ni punto de terreno del reporte sale en *Revisar*, para borrarla. Si con el KMZ cargado resulta ser el determinante de un tramo, el aviso dice que no hay que borrarla: es el reporte el que está incompleto.
- **Fijos fuera de escala:** los recuadros «FUERA DE ESCALA» tapan el mapa y lo que muestran no está en su posición. La herramienta saca su rectángulo exacto del dibujo del PDF (39 recuadros en 13 cartas de prueba). Un determinante cuyo lugar queda tapado, o fuera del marco, no se reclama en la carta: sale en una fila OK con el motivo («Obstáculos bajo un recuadro», «Obstáculos fuera del mapa» y, con KMZ, «Determinantes que la carta no muestra»). Igual se controla contra el reporte y la base. Si la carta dibuja una cota adentro de un recuadro, se compara el valor con los determinantes de los tramos de esos fijos, no el lugar. La escala de la carta no influye en el control «determinante fuera del área», que usa solo coordenadas del KMZ.
- **Determinante fuera del área del tramo:** el KMZ dibuja el área de protección de cada tramo. Si su propio determinante cae a más de 500 m de esa área, sale *Diferencia* con «corrige: KMZ», la distancia y el obstáculo que da el reporte para ese tramo. En la SID RNP RWY 17 de SADP pasa en 7 tramos, a entre 20 y 31 km; en los otros cuatro KMZ probados, en ninguno. Los 500 m son un criterio de la herramienta.
- **Solo con KMZ** la elevación es menos exacta: el KMZ no trae la precisión vertical, así que se acepta la elevación sola, + 0,5 m o + 1 m.
- Los puntos de **terreno (DTM)** no están en la base: no se marcan como error. Una cota que no es de ningún obstáculo queda en *Revisar*, porque puede ser terreno.
- Una cota a 1 o 2 pies del valor de la base es *Diferencia*; el redondeo es el de siempre (la más alta, hacia arriba).
- Si la grilla de la carta no se puede leer, la posición es aproximada y las cotas dudosas quedan en *Revisar*.
- La tabla «Controlling Obstacles (Cont.)» del reporte también se lee. **Llevan cota en la carta** todos los determinantes de LNAV y, de Baro VNAV, solo los de la final y el primer tramo de la frustrada. Los de la superficie VSS no llevan. Los que no llevan no se reclaman; si su cota está, se controla igual.
- **No detecta** un obstáculo mal cargado en FPDAM (el error está en el XML, el KMZ y el reporte a la vez) ni busca obstáculos más altos dentro de las áreas de protección. Tampoco lee los obstáculos cargados como polígono: avisa cuántos son.
- Probado con archivos reales de una aproximación (RNP RWY 35 de SADP), una SID (RNP RWY 35 de SAEZ) y una STAR (RNP RWY 17 de SAEZ).

**Ubicación en el mapa.** La carta se ubica con todos los rótulos de la grilla a la vez (escala, giro y traslación por mínimos cuadrados). En las 11 cartas de prueba el peor residuo es de 1 pt. Los obstáculos del reporte que caen fuera del marco del mapa se juntan en un solo renglón que no pide corrección; los que quedan debajo de un recuadro «fuera de escala» también (ver «Fijos fuera de escala»).

El diseño y las alternativas están en [docs/obstaculos-xml-kmz.md](docs/obstaculos-xml-kmz.md).

## Comentarios del revisor

El revisor marca la carta en el lector de PDF (resaltado, tachado, recuadro o nota) y escribe qué corregir. La herramienta lee esas marcas; el nombre de quien comenta no se guarda.

- **Carta comentada sola en B:** lista los pedidos.
- **Con la versión corregida:** al cargarla en B, la comentada pasa sola al casillero «Carta con comentarios del revisor» (mismo procedimiento), o se carga ahí a mano. Cada pedido sale corregido, sin corregir o para mirar a ojo, con los dos recortes en el detalle. En **Carta vs carta** los comentarios de A se controlan en B.

| Comentario | Se da por corregido si |
|---|---|
| «borrar», «eliminar», «no va», o tachado sin texto | lo marcado ya no está en ese lugar, ni como texto ni dibujado |
| «va 431'», «debe decir…», «cambiar… por…», o un número solo sobre otro | en ese lugar aparece el dato nuevo y no el anterior |
| «falta…», «agregar…» y el dato | aparece a menos de 60 pt de la marca y antes no estaba |
| cualquier otro texto, una marca con respuestas o una nota sin texto marcado | nunca: queda en *Revisar*, y dice si lo marcado cambió |

- **Cota borrada a medias:** avisa si se borró la cota y quedó el pico. También si desapareció el texto pero se sigue viendo: en las cartas exportadas de MicroStation el texto del PDF es una capa invisible y lo que se ve son trazos aparte, así que se compara además el dibujo (sigue si queda el 85 % de los trazos o más; medido: 100 % en una cota sin borrar, 33 % como mucho en las borradas).
- **Sin repetir:** si el comentario es sobre una cota que la comparación con el reporte ya marcó, va en esa misma fila.
- **Hoja corrida:** la posición se pasa de una versión a la otra con los rótulos vecinos. Si la hoja no se parece a la comentada, no se da nada por corregido.
- **No lee** comentarios escritos a mano sobre una impresión escaneada, ni los que se «aplanaron» al imprimir a PDF. No se probó con una versión corregida real, solo con copias modificadas de la SID RNP RWY 35 de SADP.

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

## Simbología de puntos significativos (GEN 2.3)

El motor reconoce los símbolos de la tabla "Funcionalidad de puntos significativos" de la AIP GEN 2.3 y avisa cuando un punto tiene símbolo en un archivo y no en el otro, o cuando cambia de tipo (abierto ↔ lleno = facultativo ↔ obligatorio; con o sin círculo = de paso ↔ de sobrevuelo).

**Por qué hacía falta:** la capa de trazo tolera 2 px de corrimiento. Si en B el rayado de la senda de planeo pasa por donde estaba el FAF, esa tinta "tapa" el símbolo faltante y no se marcaba nada.

**Cómo funciona:**

1. Se suaviza la tinta de A y de B (con el mismo alineamiento por tramos de la superposición) y se buscan las celdas donde difieren. También el centroide de esa diferencia, que cae en el centro del símbolo aunque el centro esté vacío (como en la estrella abierta).
2. En cada candidato se busca el mejor símbolo del catálogo por correlación normalizada: 17 plantillas, a 3 escalas, con un margen de papel alrededor para distinguir "con círculo" de "sin círculo".
3. Se pregunta al otro archivo si tiene ese mismo símbolo en el mismo lugar. Si no lo tiene, sale como "falta" o "cambia a…".
4. El nombre del punto es el fijo más cercano (a menos de 26 pt) y el rol si lo hay: `SA512`, `(FAP)`.
5. En la imagen de diferencias, el símbolo se pinta en magenta (solo en A) o en azul (solo en B).

| Símbolo | Plantilla | Estado si falta o cambia |
|---|---|---|
| WPT de paso facultativo / obligatorio (estrella abierta / llena) | medida en la STAR y en la SUP | Diferencia |
| Triángulo lleno (notificación obligatoria / INT) | medida en la STAR (ILPAR) | Diferencia |
| VOR/DME obligatorio (hexágono lleno en rectángulo) | medida en la STAR (JUJ) | Diferencia |
| FAF / FAP | medido en la ILS Z RWY 02 de la SUP | Diferencia |
| WPT de sobrevuelo, triángulo abierto y en círculo, VOR, VOR/DME facultativo, DME, NDB, ATS/MET | dibujada desde la notación de GEN 2.3, sin muestra real | Revisar |

**Medido:**

- FAF quitado del PDF real de la ILS Z RWY 02: se detecta en la CLI y en la web.
- FAF borrado con el rayado de la senda siguiendo por encima, como en el caso reportado: se detecta.
- Estrella abierta reemplazada por estrella llena: se detecta como cambio de tipo.
- Estrella borrada: se detecta.
- En los pares reales AIP vs SUP (4 SID y la STAR), y en 9 cartas comparadas contra sí mismas: ningún símbolo falso.
- Costo: unos 2 a 3 s más por carta.

**Límites:**

- TACAN, VORTAC y COP no están en el catálogo. Si cambian, los ve solo la capa de trazo, como "Dibujo".
- Las plantillas sin muestra real pueden no reconocer el símbolo si en las cartas está dibujado con otras proporciones. Para calibrarlas hace falta una carta que tenga ese símbolo.
- Un símbolo que cambia de tamaño más de ±14 % o que está rotado no se reconoce.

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

## Carta vs tabla: cómo se reconocen los fijos

- **Por posición, no por parecido.** Con las coordenadas de la tabla y la grilla de la carta se sabe dónde va cada fijo. Un rótulo que no está en la tabla solo se toma por un nombre mal escrito si está en el punto de un fijo que no tiene el suyo. Los puntos numerados (VC002, VC003, VC004…) difieren en un dígito y son todos distintos: nunca se confunden entre sí por el nombre.
- **Nombres cruzados o repetidos.** Avisa si dos nombres están cambiados de lugar, o si en un punto se repitió el rótulo de otro.
- **Un error, un aviso.** Si falta el rótulo o está mal escrito, los cursos, distancias y altitudes de ese punto se controlan igual, en su posición.
- **Coordenadas de fiar.** Solo cuentan las que cierran con las distancias de la misma tabla y no están repetidas en otro fijo: una coordenada mal copiada en la tabla no hace pasar por equivocado un rótulo bien puesto.
- **Hojas de la tabla.** El encabezado se busca en toda la hoja (en una continuación con pocas filas la tabla queda más abajo). Si el título dice «1/2» y falta una hoja, o de una no se leyó ninguna fila, sale en *Revisar*.

## Títulos de SID y STAR

En el título cada punto lleva su número y su letra: «LUTSO 2U - ESMOS 2U - OPKAN 2U - KILIP 2U». Se controla en la carta y en **cada hoja** de la tabla:

- **Identificador incompleto**: falta el número, la letra o los dos. Se avisa aunque no haya otro título contra el que comparar.
- **Título distinto**: otro número o letra, un punto de más, de menos, repetido o mal escrito, contra el reporte, contra la carta o entre las hojas de la tabla.
- **Punto que no está en la tabla**: un nombre del título que no aparece en ninguna fila queda en *Revisar*.
- **Rótulos de la carta**: «LUTSO 2U» en un recuadro o sobre la ruta tiene que decir lo mismo que el título.

El orden de los puntos no se controla. El mismo error en varias hojas, o visto en varias comparaciones, sale una sola vez.

## Carta vs tabla: cómo se leen los tramos

- La fila con Seq N (10, 20, 30…) tiene el curso y la distancia del tramo **que llega** a su fijo desde el de la fila anterior. Por ejemplo, la fila 30 VUPOL tiene el tramo MUGUL → VUPOL. Cada vez que vuelve a empezar la numeración (o aparece un IF) empieza otra transición.
- Cada rótulo de la carta justifica **un solo** tramo: los pares tramo–rótulo se asignan de a uno, del más cercano al más lejano.
- **Tramo común a varias transiciones.** En una STAR con varias transiciones que terminan en el mismo tramo (MUGUL → VUPOL en las 6 de la B22), ese tramo está dibujado y rotulado una sola vez. Por eso se controla una sola vez: el hallazgo dice en qué transiciones (Seq) se repite. Antes, la 2.ª copia en adelante tomaba como "error" el rótulo de otro tramo (101º / 107.4 de NIN → MUGUL).
- **Radioayudas de inicio.** Las radioayudas de 3 letras de la tabla (SNT, NIN, DIL) se aceptan como rótulo de fijo solo si figuran en la tabla y están solas, así que GND, APP y TWR no cuentan. Como suelen estar en un recuadro "fuera de escala", al costado de la línea, el tramo que llega a ellas se busca con un corredor 1,5 veces más ancho.
- **Rótulos reservados.** Si un tramo sale de un fijo que no está rotulado, su rótulo queda reservado y no se usa como "valor equivocado" de otro tramo.
- **Rótulo compartido.** Si el rótulo con el valor correcto está más cerca del tramo que uno con otro valor, sale **Revisar (rótulo compartido)** y no Diferencia.
- **Tramo sin fijo (CA).** La fila con «N/A» en Fix Ident no es un fijo: su altitud se da por buena si figura en la carta (no hay rótulo de fijo al que arrimarse).
- **Par curso/distancia corrido.** Si el rótulo del tramo quedó más lejos que el corredor (tramo corto o rótulo desplazado, como 044º / 5.0 de BE813 → BE814 en el ILS Z RWY 13), se acepta el par de rótulos con los dos valores de la tabla, mismo giro y uno junto al otro, hasta el doble del corredor.
- **Nombres de países en curva.** «REPÚBLICA ARGENTINA» o «REP. ORIENTAL DEL URUGUAY» escritos sobre el límite salen letra por letra con otro ángulo; un pedazo de 5 letras («BLICA», «NTINA») no se toma como fijo. Tampoco «AIRES» (de BUENOS AIRES), ni «FAP» y «MAPT», que son la función del punto y no un identificador.
- **Rótulos girados.** Un rótulo inclinado cuenta para un tramo solo si va paralelo a él (20º de tolerancia). La dirección se toma de los rótulos de los fijos o, con coordenadas en la tabla, del rumbo verdadero. Así el «5.0» girado de BE813 → BE814 no se toma para RW13 → BE813, que pasa al lado.
- **Umbral sin rótulo (RW13 en las ILS).** El umbral no se rotula como fijo. Se ubica con la georreferencia de la carta (grilla o fijos rotulados) y las coordenadas de la tabla. Así los tramos PAKEG → RW13 y RW13 → BE813 toman sus rótulos de la planta. Antes salían «sin vincular».
- **Perfil de la IAC.**
  - Debajo de cada fijo del perfil, la fila «TO THR 13 (NM)» se compara con la distancia por la trayectoria hasta el umbral: la suma de los tramos de la tabla (LOLOD: 4.1 + 5.1 = 9.2) o, si no coincide, la suma geodésica con las coordenadas. Los valores sin fijo encima (ACL, DA) no se controlan.
  - Cada rótulo de curso dibujado en el perfil se compara con el curso del tramo en el que cae, entre los fijos del perfil.
- **Variación M−T.** No se controla que la diferencia entre el curso magnético y el verdadero sea la misma en todos los tramos: la variación depende del fijo y de la fecha de cálculo, y puede cambiar entre tramos sin que sea un error.

## Tolerancias por defecto

- Distancia: **0,06 NM**.
- Curso verdadero: **0,2°**.

Salen de los datos reales: en las 34 tramos recalculables de los dos PDF, la diferencia máxima entre lo publicado y lo calculado fue 0,050 NM y 0,1°. Ese valor coincide con el redondeo a 0,1 de lo publicado. La muestra es chica, así que hay que revisar las tolerancias cuando se sumen más procedimientos.

## Limitaciones conocidas

- No lee cartas escaneadas: el PDF tiene que tener texto.
- Algunos rótulos (cursos y marcas de latitud y longitud en el SUP) usan fuentes sin mapeo de caracteres y salen ilegibles como texto. Se marcan como "Revisar" y solo se controlan en la superposición gráfica.
- No verifica la simbología de altitudes (subrayado y sobrerrayado: "a", "a o por encima", "a o por debajo"). Hay que hacerlo a ojo.
- La simbología de puntos significativos tiene los límites detallados arriba (TACAN, VORTAC y COP fuera del catálogo; plantillas sin muestra real en Revisar).
- La superposición gráfica corrige desplazamientos, pero no cambios de escala ni rotaciones.
- En el SUP los textos verticales del margen se extraen sin espacios ("DISEÑOEANA-NAVEGACIÓN…"). Se comparan sin espacios, así que no da falsas diferencias, pero se muestran así.
- Reporte de diseño: probado con la STAR SADF, las BE13 de SABE (SID, STAR, ILS Z CAT II, este último también con su ARINC) y la SID RNP RWY 31 de SABE con carta y ARINC. VOR y RNP de aproximación siguen sin un ejemplo real. Los mínimos, la DA/DH, el perfil y la pendiente de ascenso todavía no se comparan.
- No se controla la orientación de la pista ni el dibujo del círculo de 10 NM y de la flecha DEC MAG (solo sus rótulos): son dibujo vectorial.
- Si el bloque de comunicaciones del reporte es una imagen, no se compara (no hay OCR).
- La capa de color no detecta cambios de tono menores a 8/255 ni rasgos de menos de ~12 píxeles por celda de 20×20 a la escala de comparación (1000 px de ancho).

## Estructura

```
src/engine.js         motor (navegador y Node)
web/index.html        página publicable (motor copiado entre marcadores)
web/tema-eana.css     estilos de la variante EANA (genera web/eana.html, no versionado)
plantillas/           plantillas Word: checklist LRC y verificación independiente LV (B = STAR, C = IAC, D = SID)
cli/compare.js        comparación A vs B por línea de comandos
cli/report.js         reporte HTML
test/                 regresión, inyección de errores y prueba web
scripts/build-web.js  copia el motor dentro de la página
```

## Pendiente

- Subir a GitHub y correr las pruebas en CI. Para eso hay que decidir si los PDF de prueba se versionan.
- Ampliar el corpus: IAC de otros aeródromos, más STAR y WAC.
- Detectar subrayado y sobrerrayado de altitudes a partir del dibujo vectorial.
- Reporte de diseño: en la STAR de SADF solo SEMDI muestra altitud; los tramos TF no tienen rótulo de altitud y salen como "Revisar". Confirmar si en ese tipo de carta va la altitud de cada tramo o si solo se controla donde la carta la publica.
- Reporte de diseño: sumar mínimos, DA/DH, OCA, perfil, RDH y pendiente de ascenso con un reporte de aproximación y uno de SID reales.
- Calibrar las plantillas de símbolos sin muestra real (VOR, NDB, DME, sobrevuelo) con cartas que los tengan, y sumar TACAN, VORTAC y COP.
