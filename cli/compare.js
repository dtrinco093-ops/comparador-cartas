#!/usr/bin/env node
/* Compara dos PDFs de la AIP (p.ej. AIP vigente vs SUP) de una sola vez:
   - tabla vs tabla para cada procedimiento que está en los dos archivos
   - carta vs carta (texto + superposición gráfica) para cada carta que está en los dos
   - consistencia interna de cada tabla y coordenadas de fijos entre todas las tablas
   Uso: node cli/compare.js A.pdf B.pdf [--out carpeta] [--tol-dist 0.1] [--tol-course 0.5] */
'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');
const { execFileSync } = require('child_process');
const { PNG } = require('pngjs');
const pdfjs = require('pdfjs-dist/legacy/build/pdf.js');
const E = require('../src/engine.js');

function args(argv) {
  const o = { files: [], out: 'reporte', tolDist: E.DEFAULTS.tolDist, tolCourse: E.DEFAULTS.tolCourse, visual: true, esperados: path.join(__dirname, '..', 'config', 'esperados.json') };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--out') o.out = argv[++i];
    else if (a === '--tol-dist') o.tolDist = +argv[++i];
    else if (a === '--tol-course') o.tolCourse = +argv[++i];
    else if (a === '--no-visual') o.visual = false;
    else if (a === '--esperados') o.esperados = argv[++i];
    else if (a === '--sin-esperados') o.esperados = null;
    else o.files.push(a);
  }
  if (o.files.length !== 2) { console.error('Uso: node cli/compare.js A.pdf B.pdf [--out carpeta]'); process.exit(2); }
  return o;
}

async function load(file) {
  const pdf = await pdfjs.getDocument({ data: new Uint8Array(fs.readFileSync(file)), isEvalSupported: false, verbosity: 0 }).promise;
  const data = await E.readDocument(pdf, 'auto');
  return { file, name: path.basename(file), pdf, data };
}

// Rasteriza una página con poppler (respeta /Rotate) al ancho pedido.
function raster(file, num, width, tmp) {
  const base = path.join(tmp, `p${num}-${path.basename(file).replace(/\W/g, '')}`);
  execFileSync('pdftoppm', ['-f', String(num), '-l', String(num), '-singlefile', '-png', '-scale-to-x', String(width), '-scale-to-y', '-1', file, base]);
  const png = PNG.sync.read(fs.readFileSync(base + '.png'));
  return { data: png.data, w: png.width, h: png.height };
}

const ORDER = { DIFERENCIA: 0, 'NO ENCONTRADO': 1, REVISAR: 2, ESPERADO: 3, OK: 4 };
// estado primero; dentro de cada estado, los cambios menores (p.ej. rótulos desplazados) al final
const sortF = fs => fs.map(f => ({ status: 'OK', ...f })).sort((a, b) => ORDER[a.status] - ORDER[b.status] || (a.minor ? 1 : 0) - (b.minor ? 1 : 0));

async function run(o) {
  const A = await load(o.files[0]), B = await load(o.files[1]);
  const opt = { ...E.DEFAULTS, tolDist: o.tolDist, tolCourse: o.tolCourse };
  const rules = o.esperados && fs.existsSync(o.esperados) ? JSON.parse(fs.readFileSync(o.esperados, 'utf8')).reglas || [] : [];
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cmp-'));
  const res = { generated: new Date().toISOString(), A: A.name, B: B.name, rules: rules.map(r => ({ id: r.id, desc: r.desc, desde: r.desde })), inventory: {}, sections: [] };

  const charts = d => d.data.pages.filter(p => p.kind === 'chart');
  const inv = (d) => ({
    pages: d.data.pages.map(p => ({ num: p.num, kind: p.kind, proc: p.proc })),
    tables: [...d.data.tables.values()].map(t => ({ proc: t.proc, pages: t.pages, rows: t.rows.length })),
  });
  res.inventory = { A: inv(A), B: inv(B) };

  // ---- tabla vs tabla ----
  const tA = A.data.tables, tB = B.data.tables;
  for (const [proc, a] of tA) {
    const b = tB.get(proc);
    if (!b) continue;
    const f = E.compareTables(a, b, opt);
    res.sections.push({ mode: 'tt', proc, title: `${proc} — tabla A (pág. ${a.pages.join(', ')}) vs tabla B (pág. ${b.pages.join(', ')})`, findings: sortF(f) });
  }
  // ---- consistencia interna de todas las tablas de cada archivo ----
  for (const [side, d] of [['A', A], ['B', B]]) for (const t of d.data.tables.values()) {
    const f = E.checkTable(t, { ...opt, side });
    res.sections.push({ mode: 'cons', proc: t.proc, title: `${t.proc} — consistencia interna (${side} pág. ${t.pages.join(', ')})`, findings: sortF(f) });
  }
  // ---- márgenes: coherencia dentro de cada archivo ----
  for (const [side, d] of [['A', A], ['B', B]]) res.sections.push({ mode: 'marg', proc: 'Márgenes ' + side, title: `Márgenes de ${side}: edición, fecha, fecha de diseño, notas de cambio y página AIP`, findings: sortF(E.checkMarginsFile(d.data.pages, side)) });
  // ---- fijos entre todas las tablas (A y B) ----
  const all = [...[...tA.values()].map(t => ({ side: 'A', t })), ...[...tB.values()].map(t => ({ side: 'B', t }))];
  res.sections.push({ mode: 'fix', proc: 'Registro de fijos', title: 'Coordenadas de un mismo fijo en todas las tablas (A y B)', findings: sortF(E.checkFixRegistry(all)) });

  // ---- carta vs carta ----
  const cB = charts(B);
  for (const pa of charts(A)) {
    const pb = cB.find(p => p.proc && p.proc === pa.proc);
    if (!pb) continue;
    const f = E.compareChartsText(pa, pb, opt);
    const sec = { mode: 'cc', proc: pa.proc, title: `${pa.proc} — carta A pág. ${pa.num} vs carta B pág. ${pb.num}`, pageA: pa.num, pageB: pb.num };
    if (o.visual) {
      const WD = 1000, rA = raster(A.file, pa.num, WD, tmp), rB = raster(B.file, pb.num, WD, tmp);
      const v = E.pixelDiff(rA, rB, WD / pa.W);
      if (v.warn) f.unshift({ kind: 'Carta vs carta', ref: 'Gráfico', field: 'Superposición', expected: '—', found: v.warn, status: 'REVISAR', note: 'Comprobá que se esté comparando la misma carta' });
      f.push(...E.drawingFindings(v.boxes));
      const png = new PNG({ width: v.w, height: v.h }); png.data = Buffer.from(v.pixels.buffer);
      // cajas de zonas con diferencias
      for (const bx of v.boxes) box(png, bx, v.sc);
      sec.overlay = 'data:image/png;base64,' + PNG.sync.write(png).toString('base64');
      sec.ratio = v.ratio;
    }
    sec.findings = sortF(E.applyExpected(f, rules, { proc: pa.proc, runsA: pa.runs }));
    res.sections.push(sec);
  }

  // ---- inventario sin pareja ----
  const only = [];
  for (const [p] of tA) if (!tB.has(p)) only.push({ what: 'Tabla', proc: p, side: 'A' });
  for (const [p] of tB) if (!tA.has(p)) only.push({ what: 'Tabla', proc: p, side: 'B' });
  const pc = new Set(cB.map(p => p.proc)), pcA = new Set(charts(A).map(p => p.proc));
  for (const p of charts(A)) if (!pc.has(p.proc)) only.push({ what: 'Carta', proc: p.proc, side: 'A', page: p.num });
  for (const p of cB) if (!pcA.has(p.proc)) only.push({ what: 'Carta', proc: p.proc, side: 'B', page: p.num });
  res.unpaired = only;

  fs.rmSync(tmp, { recursive: true, force: true });
  return res;
}

function box(png, b, sc) {
  const x0 = Math.round(b.x * sc), y0 = Math.round(b.y * sc), x1 = Math.round((b.x + b.w) * sc), y1 = Math.round((b.y + b.h) * sc);
  const set = (x, y) => { if (x < 0 || y < 0 || x >= png.width || y >= png.height) return; const k = (y * png.width + x) * 4; png.data[k] = 242; png.data[k + 1] = 190; png.data[k + 2] = 0; png.data[k + 3] = 255; };
  for (let t = 0; t < 2; t++) { for (let x = x0; x <= x1; x++) { set(x, y0 - t); set(x, y1 + t); } for (let y = y0; y <= y1; y++) { set(x0 - t, y); set(x1 + t, y); } }
}

function counts(fs) { const c = { DIFERENCIA: 0, 'NO ENCONTRADO': 0, REVISAR: 0, ESPERADO: 0, OK: 0 }; for (const f of fs) c[f.status]++; return c; }

if (require.main === module) {
  const o = args(process.argv.slice(2));
  run(o).then(res => {
    fs.mkdirSync(o.out, { recursive: true });
    fs.writeFileSync(path.join(o.out, 'resultado.json'), JSON.stringify(res, (k, v) => (k === 'overlay' ? undefined : v), 1));
    fs.writeFileSync(path.join(o.out, 'reporte.html'), require('./report.js').html(res));
    for (const s of res.sections) {
      const c = counts(s.findings);
      console.log(`${s.mode.padEnd(4)} ${String(c.DIFERENCIA).padStart(3)} dif ${String(c['NO ENCONTRADO']).padStart(3)} n/e ${String(c.REVISAR).padStart(3)} rev ${String(c.ESPERADO).padStart(3)} esp ${String(c.OK).padStart(3)} ok  ${s.title}`);
    }
    for (const u of res.unpaired) console.log(`sin pareja: ${u.what} ${u.proc} (solo en ${u.side}${u.page ? ' pág. ' + u.page : ''})`);
    console.log('Reporte: ' + path.join(o.out, 'reporte.html'));
  }).catch(e => { console.error(e); process.exit(1); });
}

module.exports = { run, load };
