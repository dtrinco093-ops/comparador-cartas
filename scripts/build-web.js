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
let html = s.slice(0, a) + '/*@@ENGINE_START@@*/\n' + eng + '\n' + s.slice(b);
// reglas de cambios esperados del repositorio (config/esperados.json)
const rules = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'config', 'esperados.json'), 'utf8')).reglas;
const ra = html.indexOf('/*@@RULES_START@@*/'), rb = html.indexOf('/*@@RULES_END@@*/');
if (ra < 0 || rb < 0) throw new Error('Faltan los marcadores de reglas en web/index.html');
html = html.slice(0, ra) + '/*@@RULES_START@@*/\nconst RULES_BASE = ' + JSON.stringify(rules, null, 1) + ';\n' + html.slice(rb);
// plantillas de checklist (Word): plantillas/BXX… = STAR, CXX… = IAC, DXX… = SID
// <L>XX_LRC_… = revisión cartográfica (tal cual); <L>XX_LV… = verificación independiente (modelo en blanco)
const PL = { star: 'B', iac: 'C', sid: 'D' }, plDir = path.join(__dirname, '..', 'plantillas'), tpls = {};
const plFiles = fs.existsSync(plDir) ? fs.readdirSync(plDir).filter(n => n.endsWith('.docx')) : [];
for (const [k, L] of Object.entries(PL)) for (const [key, pre] of [[k, L + 'XX_LRC'], ['vi_' + k, L + 'XX_LV']]) {
  const f = plFiles.find(n => n.startsWith(pre));
  if (f) tpls[key] = fs.readFileSync(path.join(plDir, f)).toString('base64');
}
const CHK_RE = /const CHK_EMBED = [^;]*; \/\*@@CHK_EMBED@@\*\//;
if (!CHK_RE.test(html)) throw new Error('Falta el marcador CHK_EMBED en web/index.html');
html = html.replace(CHK_RE, () => `const CHK_EMBED = ${JSON.stringify(tpls)}; /*@@CHK_EMBED@@*/`);
fs.writeFileSync(p, html);
console.log('web/index.html actualizado con src/engine.js · checklists: ' + (Object.keys(tpls).join(', ') || 'ninguna'));

/* Variante con la línea visual de EANA (uso interno, no se versiona ni se publica como artefacto).
   El logo NO viene en el repositorio: copiá el archivo oficial a web/assets/logo-eana.svg (o .png)
   y volvé a correr el build; se embebe en la página para que siga siendo un único archivo. */
const web = path.join(__dirname, '..', 'web');
const tema = fs.readFileSync(path.join(web, 'tema-eana.css'), 'utf8');
const logoFile = ['logo-eana.svg', 'logo-eana.png'].map(f => path.join(web, 'assets', f)).find(f => fs.existsSync(f));
const logo = logoFile
  ? `<img src="data:${logoFile.endsWith('.svg') ? 'image/svg+xml' : 'image/png'};base64,${fs.readFileSync(logoFile).toString('base64')}"${logoFile.endsWith('.png') ? ' class="raster"' : ''} alt="EANA · Navegación Aérea Argentina">`
  : '<span class="pill">Logo pendiente: web/assets/logo-eana.svg</span>';
const FONTS = 'https://fonts.googleapis.com/css2?family=Encode+Sans:wght@500;600;700&family=Roboto:wght@400;500;700&family=Roboto+Mono:wght@400;500&display=swap';
const swap = (h, a, b) => { if (!h.includes(a)) throw new Error('build eana: no encuentro ' + a.slice(0, 40)); return h.replace(a, b); };
let eana = html;
eana = eana.replace(/<link href="https:\/\/fonts\.googleapis\.com\/css2[^"]*"/, `<link href="${FONTS}"`);
eana = swap(eana, '<title>COMPARADOR</title>', '<title>COMPARADOR EANA</title>');
eana = swap(eana, '<h1>COMPARADOR</h1>', '<h1>COMPARADOR EANA</h1>');
eana = swap(eana, '</style>', tema + '\n</style>');
eana = swap(eana, '<header class="band top">', `<div class="inst"><div class="wrap">${logo}<div class="area">Información aeronáutica<small>Herramienta interna de control · no aprueba datos</small></div></div></div>\n<header class="band top">`);
// las plantillas de checklist ya vienen en html (index.html)
fs.writeFileSync(path.join(web, 'eana.html'), eana);
console.log('web/eana.html generado' + (logoFile ? ' con ' + path.basename(logoFile) : ' (sin logo: falta web/assets/logo-eana.svg)') + ' · checklists: ' + (Object.keys(tpls).join(', ') || 'ninguna'));
