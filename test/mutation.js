/* Inyección de errores: mide qué porcentaje de errores plantados detecta el motor.
   - Tablas: se altera el texto de UNA celda del PDF ya extraído (antes de armar filas),
     se vuelve a parsear la tabla y se compara contra la original (tabla vs tabla)
     y contra sí misma (consistencia interna).
   - Cartas: se altera UN rótulo de la carta y se compara contra la original (carta vs carta)
     y contra su tabla (carta vs tabla).
   Límite: no prueba la extracción de pdf.js en sí, prueba todo lo que viene después.
   Uso: node test/mutation.js [pdf ...]   (sin argumentos usa samples/*.pdf) */
'use strict';
const fs = require('fs');
const path = require('path');
const pdfjs = require('pdfjs-dist/legacy/build/pdf.js');
const E = require('../src/engine.js');

const clone = o => JSON.parse(JSON.stringify(o));
const bump = (s, re, fn) => { const m = s.match(re); return m ? s.replace(re, fn(m)) : null; };

// Cada mutación: cómo encontrar la celda de una fila y cómo alterarla.
const TABLE_MUT = [
  { field: 'Identificador de fijo', key: 'fix', mut: s => s.slice(0, -1) + (s.slice(-1) === 'X' ? 'Y' : 'X') },
  { field: 'Distancia (NM)', key: 'dist', mut: s => bump(s, /^(\d+)\.(\d)$/, m => (+m[1] + 1) + '.' + m[2]) },
  { field: 'Distancia (NM) +0.1', key: 'dist', mut: s => bump(s, /^(\d+\.\d)$/, m => (+m[1] + 0.1).toFixed(1)) },
  { field: 'Curso magnético', key: 'crsM', mut: s => bump(s, /^(\d{3})$/, m => String((+m[1] + 1) % 360).padStart(3, '0')) },
  { field: 'Curso verdadero', key: 'crsT', mut: s => bump(s, /^\((\d{3})\.(\d)\)$/, m => `(${String((+m[1] + 1) % 360).padStart(3, '0')}.${m[2]})`) },
  { field: 'Coordenadas (0.01")', key: 'lat', mut: s => bump(s, /(\d)"$/, m => ((+m[1] + 1) % 10) + '"') },
  { field: 'Altitud', key: 'alt', mut: s => bump(s, /^([+@-]?)(\d{4,5})$/, m => m[1] + (+m[2] + 100)) },
  { field: 'Altitud FL', key: 'alt', mut: s => bump(s, /^([+@-]?)FL(\d{3})$/, m => m[1] + 'FL' + (+m[2] + 10)) },
  { field: 'Velocidad', key: 'speed', mut: s => bump(s, /^-(\d{3})$/, m => '-' + (+m[1] + 10)) },
  { field: 'Path terminator', key: 'pt', mut: s => ({ TF: 'CF', CF: 'TF', IF: 'TF', DF: 'TF', HM: 'HF' }[s] || null) },
];
// Valor de la fila que tiene que coincidir con el texto de la celda
const cellText = (row, key) => ({ fix: row.fix, dist: row.dist, crsM: row.crsM, crsT: row.crsT ? `(${row.crsT})` : '', alt: row.alt, speed: row.speed, pt: row.pt }[key]);
const FIELD_OF = { fix: ['Identificador de fijo', 'Fila'], dist: ['Distancia (NM)'], crsM: ['Curso magnético'], crsT: ['Curso verdadero'], lat: ['Coordenadas'], alt: ['Altitud'], speed: ['Velocidad'], pt: ['Path terminator'] };

async function load(file) {
  const pdf = await pdfjs.getDocument({ data: new Uint8Array(fs.readFileSync(file)), isEvalSupported: false, verbosity: 0 }).promise;
  return E.readDocument(pdf, 'auto');
}

function reparse(pages) { for (const p of pages) p.runs = E.buildRuns(p.items); return E.collectTables(pages); }

const stat = {};
const rec = (mode, field, hit, info) => {
  const k = mode + ' · ' + field; stat[k] = stat[k] || { n: 0, hit: 0, miss: [] };
  stat[k].n++; if (hit) stat[k].hit++; else stat[k].miss.push(info);
};

function tableMutations(doc, name, opt) {
  const tPages = doc.pages.filter(p => p.kind === 'table');
  for (const t of doc.tables.values()) {
    for (const row of t.rows) {
      for (const M of TABLE_MUT) {
        const pg = tPages.find(p => p.num === row.page);
        const want = M.key === 'lat' ? null : cellText(row, M.key);
        // celda: item de la página cuya cadena coincide con el valor, en la banda vertical de la fila
        const cand = pg.items.map((it, i) => ({ it, i })).filter(({ it }) => Math.abs(it.y - row.y) < 16 && Math.abs(it.ang) < 3 &&
          (M.key === 'lat' ? /^[NS]\s*\d/.test(it.s) && it.s.replace(/º/g, '°').includes(row.coordTxt.slice(2, 8).replace(/^0/, '')) :
            want && it.s.replace(/\s+/g, '').toUpperCase() === String(want).replace(/\s+/g, '').toUpperCase()));
        if (!cand.length) continue;
        const { i } = cand.sort((a, b) => Math.abs(a.it.y - row.y) - Math.abs(b.it.y - row.y))[0];
        const orig = pg.items[i].s, bad = M.mut(orig.trim());
        if (!bad || bad === orig.trim()) continue;
        const pages = clone(doc.pages);
        const mp = pages.find(p => p.num === row.page);
        mp.items[i].s = bad;
        const tables = reparse(pages);
        const tb = tables.get(t.proc);
        const info = `${name} ${t.proc} seq ${row.seq} ${row.fix}: "${orig}" → "${bad}"`;
        // tabla vs tabla
        const ff = tb ? E.compareTables(t, tb, opt) : [];
        const hit = !tb || ff.some(f => f.status !== 'OK' && (f.seq === row.seq || f.ref.includes(row.fix)) && FIELD_OF[M.key].some(x => f.field.startsWith(x)));
        rec('Tabla vs tabla', M.field, hit, info);
        // consistencia interna (solo aplica a lo que se puede recalcular)
        const seg = t.rows.slice(0, t.rows.indexOf(row) + 1); const prev = seg[seg.length - 2];
        const computable = row.pt !== 'IF' && !/^H[MAF]$/.test(row.pt) && prev && prev.lat != null && prev.pt !== undefined && !(row.pt === 'IF');
        if (['dist', 'crsT', 'lat'].includes(M.key) && tb && !computable && M.key !== 'lat') rec('Consistencia interna (no aplicable: sin fijo previo o espera)', M.field, true, info);
        else if (['dist', 'crsT', 'lat'].includes(M.key) && tb) {
          const cf = E.checkTable(tb, opt).filter(f => f.status !== 'OK');
          rec('Consistencia interna', M.field, cf.length > 0, info);
        }
      }
    }
  }
}

const CHART_MUT = [
  { field: 'Altitud', re: /^(\d{4,5})'$/, mut: m => (+m[1] + 100) + "'" },
  { field: 'Nivel de vuelo', re: /^FL(\d{3})$/, mut: m => 'FL' + (+m[1] + 10) },
  { field: 'Curso', re: /^(\d{3})º$/, mut: m => String((+m[1] + 1) % 360).padStart(3, '0') + 'º' },
  { field: 'Distancia', re: /^(\d{1,3})\.(\d)$/, mut: m => (+m[1] + 1) + '.' + m[2] },
  { field: 'Fijo', re: /^(?!FL\d)([A-Z]{5}|[A-Z]{2}\d{3})$/, mut: m => { const l = m[1].slice(-1); return m[1].slice(0, -1) + (/\d/.test(l) ? (+l + 1) % 10 : (l === 'X' ? 'Y' : 'X')); } },
  { field: 'Frecuencia', re: /^(1[1-3]\d)\.(\d{2})$/, mut: m => m[1] + '.' + String((+m[2] + 10) % 100).padStart(2, '0') },
];

function chartMutations(doc, name, opt) {
  for (const pg of doc.pages.filter(p => p.kind === 'chart')) {
    const table = doc.tables.get(pg.proc);
    pg.runs.forEach((r, i) => {
      for (const M of CHART_MUT) {
        const m = r.t.match(M.re); if (!m) continue;
        const bad = M.mut(m); const mp = clone(pg);
        mp.runs[i].s = bad; mp.runs[i].t = bad.replace(/\s+/g, '').toUpperCase();
        const info = `${name} pág. ${pg.num} ${pg.proc}: "${r.s}" → "${bad}"`;
        const cc = E.compareChartsText(pg, mp, opt);
        const inFrame = r.y / pg.H < 0.045 || r.y / pg.H > 0.955;
        rec('Carta vs carta', M.field, cc.some(f => (f.status === 'DIFERENCIA' && (f.expected === r.s || f.found === bad)) || (inFrame && f.field === 'Datos de edición' && f.status !== 'OK')), info);
        if (table && ['Altitud', 'Nivel de vuelo', 'Curso', 'Distancia', 'Fijo'].includes(M.field)) {
          // ¿el valor original está ligado a la tabla? si no, la mutación no es medible en carta vs tabla
          const base = E.compareChartTable(pg, table, opt).filter(f => f.status === 'OK' && f.pos && Math.hypot(f.pos.x - r.x, f.pos.y - r.y) < 0.5);
          if (!base.length) continue;
          const ct = E.compareChartTable(mp, table, opt);
          const hit = base.every(b => ct.some(f => f.ref === b.ref && f.field.startsWith(b.field) && f.status !== 'OK' && (f.status === 'DIFERENCIA' || f.found.includes(bad) || f.found.includes(bad.replace(/º$/, '')))));
          rec('Carta vs tabla', M.field, hit, info);
        }
      }
    });
  }
}

async function main() {
  const files = process.argv.slice(2).length ? process.argv.slice(2) : fs.readdirSync(path.join(__dirname, '../samples')).filter(f => f.endsWith('.pdf')).map(f => path.join(__dirname, '../samples', f));
  if (!files.length) { console.log('No hay PDFs en samples/: no se puede medir.'); return; }
  const opt = { ...E.DEFAULTS };
  for (const f of files) { const d = await load(f); const n = path.basename(f); tableMutations(d, n, opt); chartMutations(d, n, opt); }
  const rows = Object.entries(stat).sort();
  let N = 0, H = 0;
  console.log('Modo · campo'.padEnd(46) + 'detectados');
  for (const [k, v] of rows) { N += v.n; H += v.hit; console.log(k.padEnd(46) + `${v.hit}/${v.n}  ${(100 * v.hit / v.n).toFixed(0)} %`); }
  console.log('TOTAL'.padEnd(46) + `${H}/${N}  ${(100 * H / N).toFixed(1)} %`);
  const out = { when: new Date().toISOString(), files: files.map(f => path.basename(f)), stat };
  fs.mkdirSync(path.join(__dirname, 'out'), { recursive: true });
  fs.writeFileSync(path.join(__dirname, 'out', 'mutation.json'), JSON.stringify(out, null, 1));
  if (process.env.MIN_RECALL && H / N < +process.env.MIN_RECALL) { console.error(`Detección ${(H / N).toFixed(3)} < ${process.env.MIN_RECALL}`); process.exit(1); }
}
main().catch(e => { console.error(e); process.exit(1); });
