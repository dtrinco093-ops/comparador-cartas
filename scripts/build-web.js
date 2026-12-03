/* Copia src/engine.js dentro de web/index.html (entre los marcadores) para que la página
   siga siendo un único archivo publicable. Correr después de tocar el motor: npm run build */
'use strict';
const fs = require('fs');
const path = require('path');
const p = path.join(__dirname, '..', 'web', 'index.html');
const s = fs.readFileSync(p, 'utf8');
const eng = fs.readFileSync(path.join(__dirname, '..', 'src', 'engine.js'), 'utf8');
const a = s.indexOf('/*@@ENGINE_START@@*/');
const b = s.indexOf('/*@@ENGINE_END@@*/');
if (a < 0 || b < 0) throw new Error('Faltan los marcadores del motor en web/index.html');
fs.writeFileSync(p, s.slice(0, a) + '/*@@ENGINE_START@@*/\n' + eng + '\n' + s.slice(b));
console.log('web/index.html actualizado con src/engine.js');
