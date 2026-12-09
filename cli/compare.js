#!/usr/bin/env node
/* Compara dos PDFs de la AIP (p.ej. AIP vigente vs SUP) de una sola vez:
   - tabla vs tabla para cada procedimiento que está en los dos archivos
   - carta vs carta (texto + superposición gráfica) para cada carta que está en los dos
   - consistencia interna de cada tabla y coordenadas de fijos entre todas las tablas
   - reporte de diseño vs carta (y su texto y tabla) y reporte vs reporte
   Varios PDF de un mismo lado se unen con "+": node cli/compare.js reporte.pdf carta.pdf+texto.pdf+tabla.pdf
   Uso: node cli/compare.js A.pdf B.pdf [--out carpeta] [--tol-dist 0.1] [--tol-course 0.5] [--con-coincidencias] */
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
    else if (a === '--con-coincidencias') o.showOk = true;
    else o.files.push(a);
  }
  if (o.files.length !== 2) { console.error('Uso: node cli/compare.js A.pdf B.pdf [--out carpeta]'); process.exit(2); }
  return o;
}

async function load1(file) {
  const pdf = await pdfjs.getDocument({ data: new Uint8Array(fs.readFileSync(file)), isEvalSupported: false, verbosity: 0 }).promise;
  const data = await E.readDocument(pdf, 'auto');
  for (const p of data.pages) p.file = file;
  return { file, name: path.basename(file), pdf, data };
}
// Un lado puede ser varios PDF ("carta.pdf+texto.pdf+tabla.pdf"): se juntan páginas, tablas y reportes.
async function load(spec) {
  const files = spec.split('+').filter(Boolean);
  const docs = [];
  for (const f of files) docs.push(await load1(f));
  if (docs.length === 1) return docs[0];
  const merge = k => { const m = new Map(); for (const d of docs) for (const [key, v] of d.data[k]) { let q = key, n = 2; while (m.has(q)) q = key + ' (' + n++ + ')'; m.set(q, v); } return m; };
  return { file: files[0], name: docs.map(d => d.name).join(' + '), data: { pages: docs.flatMap(d => d.data.pages), tables: merge('tables'), reports: merge('reports') } };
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
  const only = [];
  const res = { generated: new Date().toISOString(), A: A.name, B: B.name, rules: rules.map(r => ({ id: r.id, desc: r.desc, desde: r.desde })), inventory: {}, sections: [] };

  const charts = d => d.data.pages.filter(p => p.kind === 'chart');
  const inv = (d) => ({
    pages: d.data.pages.map(p => ({ num: p.num, file: path.basename(p.file || d.file), kind: p.kind, proc: p.proc })),
    reports: [...d.data.reports.values()].map(r => ({ proc: r.proc, kind: r.kind, pages: r.pages })),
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
    let vis = null;
    if (o.visual) {
      const WD = 1000, rA = raster(pa.file || A.file, pa.num, WD, tmp), rB = raster(pb.file || B.file, pb.num, WD, tmp);
      const v = E.pixelDiff(rA, rB, WD / pa.W);
      if (v.warn) f.unshift({ kind: 'Carta vs carta', ref: 'Gráfico', field: 'Superposición', expected: '—', found: v.warn, status: 'REVISAR', note: 'Comprobá que se esté comparando la misma carta' });
      f.push(...E.drawingFindings(v.boxes, v.symbols, { runsA: pa.runs, runsB: pb.runs }));
      sec.ratio = v.ratio;
      vis = { rA, v };
    }
    sec.findings = sortF(E.applyExpected(f, rules, { proc: pa.proc, runsA: pa.runs }));
    sec.findings.forEach((x, k) => { x.n = k + 1; });
    // dos imágenes: diferencias y para revisar (cada una con sus zonas y sus números)
    if (vis) sec.layers = E.statusLayers(vis.rA, { pixels: vis.v.pixels, w: vis.v.w, h: vis.v.h }, vis.v.sc, sec.findings).map(L => {
      const png = new PNG({ width: L.w, height: L.h }); png.data = Buffer.from(L.pixels.buffer);
      const { pixels, ...rest } = L; return { ...rest, img: 'data:image/png;base64,' + PNG.sync.write(png).toString('base64') };
    });
    res.sections.push(sec);
  }

  // ---- reportes de diseño ----
  const same = (a, b) => a && b && a.replace(/\s+/g, '').toUpperCase() === b.replace(/\s+/g, '').toUpperCase();
  const base = p => (p || '').split(' · ')[0];
  for (const [rs, os, sr, so] of [[A, B, 'A', 'B'], [B, A, 'B', 'A']]) {
    for (const R of rs.data.reports.values()) {
      // reporte vs reporte (una sola vez, de A hacia B)
      const twin = [...os.data.reports.values()].find(x => same(x.proc, R.proc)) || (os.data.reports.size === 1 && rs.data.reports.size === 1 ? [...os.data.reports.values()][0] : null);
      if (twin) { if (sr === 'A') res.sections.push({ mode: 'rr', proc: R.proc, title: `${R.proc} — reporte A vs reporte B`, findings: sortF(E.compareReports(R, twin)) }); continue; }
      // reporte vs carta: las cartas, textos y tablas del otro lado con el mismo procedimiento (o todo, si hay una sola carta)
      const chartsO = os.data.pages.filter(p => p.kind === 'chart');
      const mine = chartsO.filter(p => same(p.proc, R.proc));
      const pick = mine.length ? mine : chartsO.filter(p => same(base(p.proc), R.procBase));
      const pages = (pick.length ? pick : chartsO.length === 1 ? chartsO : []).concat(os.data.pages.filter(p => p.kind === 'other' || (p.kind === 'chart' && !p.proc)));
      // páginas de texto del mismo procedimiento (p.ej. la de falla de comunicaciones) también cuentan como "carta"
      for (const p of chartsO) if (!pages.includes(p) && same(base(p.proc), R.procBase)) pages.push(p);
      const tables = [...os.data.tables.values()].filter(t => same(t.proc, R.proc) || same(base(t.proc), R.procBase));
      if (!pages.some(p => p.kind === 'chart')) { only.push({ what: 'Reporte', proc: R.proc, side: sr }); continue; }
      const f = E.compareReportChart(R, { pages, tables }, opt);
      const main = pages.find(p => p.num === (f[0] && f[0].page)) || pages[0];
      res.sections.push({ mode: 'rc', proc: R.proc, title: `${R.proc} — reporte ${sr} vs carta ${so} (${path.basename(main.file || os.file)} pág. ${main.num}${tables.length ? ' + tabla' : ''})`, findings: sortF(f) });
    }
  }

  // ---- inventario sin pareja ----
  for (const [p] of tA) if (!tB.has(p)) only.push({ what: 'Tabla', proc: p, side: 'A' });
  for (const [p] of tB) if (!tA.has(p)) only.push({ what: 'Tabla', proc: p, side: 'B' });
  const pc = new Set(cB.map(p => p.proc)), pcA = new Set(charts(A).map(p => p.proc));
  for (const p of charts(A)) if (!pc.has(p.proc)) only.push({ what: 'Carta', proc: p.proc, side: 'A', page: p.num });
  for (const p of cB) if (!pcA.has(p.proc)) only.push({ what: 'Carta', proc: p.proc, side: 'B', page: p.num });
  res.unpaired = only;
  // hojas con el sello SUSPENDIDA: no se comparan, solo se listan
  res.suspended = [['A', A], ['B', B]].flatMap(([side, D]) => D.data.pages.filter(p => p.kind === 'suspended').map(p => ({ side, page: p.num, proc: p.proc || '', file: path.basename(p.file || D.file) })));

  fs.rmSync(tmp, { recursive: true, force: true });
  return res;
}

function counts(fs) { const c = { DIFERENCIA: 0, 'NO ENCONTRADO': 0, REVISAR: 0, ESPERADO: 0, OK: 0 }; for (const f of fs) c[f.status]++; return c; }

if (require.main === module) {
  const o = args(process.argv.slice(2));
  run(o).then(res => {
    fs.mkdirSync(o.out, { recursive: true });
    fs.writeFileSync(path.join(o.out, 'resultado.json'), JSON.stringify(res, (k, v) => (k === 'overlay' || k === 'img' ? undefined : v), 1));
    fs.writeFileSync(path.join(o.out, 'reporte.html'), require('./report.js').html(res, { showOk: o.showOk }));
    for (const s of res.sections) {
      const c = counts(s.findings);
      console.log(`${s.mode.padEnd(4)} ${String(c.DIFERENCIA).padStart(3)} dif ${String(c['NO ENCONTRADO']).padStart(3)} n/e ${String(c.REVISAR).padStart(3)} rev ${String(c.ESPERADO).padStart(3)} esp ${String(c.OK).padStart(3)} ok  ${s.title}`);
    }
    for (const u of res.suspended) console.log(`suspendida (no se compara): ${u.side} ${u.file} pág. ${u.page}${u.proc ? ' · ' + u.proc : ''}`);
    for (const u of res.unpaired) console.log(`sin pareja: ${u.what} ${u.proc} (solo en ${u.side}${u.page ? ' pág. ' + u.page : ''})`);
    console.log('Reporte: ' + path.join(o.out, 'reporte.html'));
  }).catch(e => { console.error(e); process.exit(1); });
}

module.exports = { run, load };
