# Control de obstáculos con XML y KMZ de FPDAM

**Para qué:** confirmar que la posición y la elevación de los obstáculos del reporte y las cotas de la carta salen de la base del proyecto.

**Entradas** (casillero opcional «Obstáculos de FPDAM», modo Reporte - carta - tabla):
- XML AIXM 5.1 exportado por FPDAM: base completa con elevación y precisión vertical de cada obstáculo. Se lee por partes en el navegador; no se sube ni se guarda.
- KMZ o KML «Flight Inspection File»: obstáculo determinante de cada tramo y la base, sin la precisión.

**Reglas**
- El reporte publica elevación + precisión vertical. Con el XML se compara exacto (0,1 ft; 3 m). Solo con KMZ se acepta la elevación sola, + 0,5 m o + 1 m, y se aclara.
- Se busca por número y, si no aparece cerca, por posición. Los puntos de terreno (DTM) no están en la base: se comparan con el KMZ.
- Determinantes: los del KMZ de cada fase tienen que estar en la tabla del reporte (LNAV y Baro VNAV por separado) y al revés.
- El determinante del KMZ tiene que estar dentro del área de protección que el mismo KMZ dibuja para el tramo (margen de 500 m). Si no, el error es del KMZ, no del reporte.
- Fijos fuera de escala: si el lugar del obstáculo queda tapado por un recuadro «FUERA DE ESCALA» o fuera del marco, la carta no lo puede mostrar y no se reclama. Una cota dibujada adentro de un recuadro se compara por valor, no por posición.
- Carta: cada cota tiene que ser un obstáculo de la base ubicado a 14 pt o menos del rótulo (35 pt la cota máxima, que lleva flecha). Medido en 8 cartas: 4 a 13 pt, y 27 pt como mucho la máxima. Si el valor no corresponde a ninguno queda en «Revisar», porque puede ser terreno; si difiere 1 o 2 pies, «Diferencia».

**Alternativas descartadas:** solo reporte (sale del mismo FPDAM, coincide casi siempre) y buscar obstáculos más altos dentro de las áreas de protección (falsos avisos en áreas secundarias y tramos con pendiente; queda para otra etapa).

**Límite:** no detecta un obstáculo mal cargado en FPDAM, porque el error está en todos los archivos.
