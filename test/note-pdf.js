/* PDF mínimo de una carta con comentarios del revisor, para las pruebas (las cartas reales no se versionan).
   texts: [texto, x, y, tamaño?]; notes: { type, rect: [x0, y0, x1, y1], text, irt? (n.º de comentario al que responde) }. Coordenadas en pt desde abajo. */
'use strict';
const esc = s => s.replace(/[\\()]/g, '\\$&');
function notePdf(texts, notes = []) {
  const body = texts.map(([s, x, y, h]) => `BT /F1 ${h || 6} Tf 1 0 0 1 ${x} ${y} Tm (${esc(s)}) Tj ET`).join('\n'), N0 = 6;
  const an = notes.map((n, i) => { const [a, b, c, d] = n.rect, q = ['Highlight', 'StrikeOut', 'Underline', 'Squiggly'].includes(n.type) ? `/QuadPoints[${a} ${d} ${c} ${d} ${a} ${b} ${c} ${b}]` : '';
    return `<</Type/Annot/Subtype/${n.type}/Rect[${n.rect.join(' ')}]${q}/C[1 0 0]/F 4/T(Persona Revisora)/Contents(${esc(n.text || '')})${n.irt != null ? `/IRT ${N0 + n.irt} 0 R` : ''}>>`; });
  const O = ['<</Type/Catalog/Pages 2 0 R>>', '<</Type/Pages/Kids[3 0 R]/Count 1>>',
    `<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>/Annots[${an.map((_, i) => `${N0 + i} 0 R`).join(' ')}]>>`,
    `<</Length ${body.length}>>\nstream\n${body}\nendstream`, '<</Type/Font/Subtype/Type1/BaseFont/Helvetica/Encoding/WinAnsiEncoding>>', ...an];
  let s = '%PDF-1.5\n'; const at = O.map((o, i) => { const p = s.length; s += `${i + 1} 0 obj\n${o}\nendobj\n`; return p; }), x = s.length;
  s += `xref\n0 ${O.length + 1}\n0000000000 65535 f \n${at.map(p => String(p).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<</Size ${O.length + 1}/Root 1 0 R>>\nstartxref\n${x}\n%%EOF`;
  return Buffer.from(s, 'latin1');
}
// Carta de ejemplo: v1 con comentarios y v2 corregida a medias y corrida 9 × 6 pt
const BASE = [['SID RNP RWY 35', 420, 800, 10], ['CIUDAD EVITA', 40, 800, 9], ['Requiere Certificacion', 60, 780], ['ALFAS', 120, 600, 8], ['BRAVO', 320, 640, 8], ['CHARL', 220, 420, 8], ['DELTA', 420, 380, 8], ['ECHOS', 150, 250, 8],
  ['MAX 185KT', 420, 366], ['MAX 250KT', 120, 588], ['3000', 324, 650, 8], ['NOTA: NIL', 60, 740], ['TRANS ALT', 380, 770], ['SAR 01', 470, 520], ['SAP 24', 90, 520], ['EL TALAR', 300, 300], ['MORAL', 200, 180]];
const V1 = notePdf([...BASE, ["433'", 200, 500], ["299'", 260, 540], ["413'", 340, 500], ["571'", 400, 450], ["322'", 180, 350]], [
  { type: 'Highlight', rect: [199, 499, 214, 506], text: 'borrar' }, { type: 'Highlight', rect: [259, 539, 274, 546], text: 'Borrar cota' }, { type: 'Highlight', rect: [339, 499, 354, 506], text: "va 431'" },
  { type: 'StrikeOut', rect: [399, 449, 414, 456], text: '' }, { type: 'Square', rect: [176, 346, 196, 360], text: 'ver con la torre' }, { type: 'Text', rect: [300, 420, 318, 438], text: "falta 387'" }, { type: 'Highlight', rect: [119, 598, 146, 608], text: 'borrar' }, { type: 'Text', rect: [119, 598, 137, 616], text: 'no, dejarlo', irt: 6 }]);
const mv = t => t.map(([s, x, y, h]) => [s, x + 9, y - 6, h]);
const V2 = notePdf(mv([...BASE, ["299'", 260, 540], ["431'", 340, 500], ["322'", 180, 350]]));
module.exports = { notePdf, V1, V2, BASE, mv };
if (require.main === module) { const fs = require('fs'), d = process.argv[2] || '.'; fs.writeFileSync(d + '/v1.pdf', V1); fs.writeFileSync(d + '/v2.pdf', V2); }
