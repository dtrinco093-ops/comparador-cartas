/* Pruebas de regresión con los PDFs reales de samples/ (AIP AMDT 1/2027 y SUP A107/2025, SASA).
   Si los PDFs no están (no se versionan), las pruebas se saltean.
   Correr: npm test */
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const E = require('../src/engine.js');
const { run } = require('../cli/compare.js');

const S = f => path.join(__dirname, '..', 'samples', f);
const have = fs.existsSync(S('aip.pdf')) && fs.existsSync(S('sup.pdf'));
let res;
const get = async () => (res = res || await run({ files: [S('aip.pdf'), S('sup.pdf')], tolDist: E.DEFAULTS.tolDist, tolCourse: E.DEFAULTS.tolCourse, visual: false, esperados: path.join(__dirname, '..', 'config', 'esperados.json') }));

test('geodesia: Vincenty WGS-84 (tramo LIVUL → SA825 publicado 16.0 NM / 179.7°)', () => {
  const g = E.inverse(-(24 + 46 / 60 + 29.67 / 3600), -(65 + 19 / 60 + 18.17 / 3600), -(25 + 2 / 60 + 32.67 / 3600), -(65 + 19 / 60 + 11.89 / 3600));
  assert.ok(Math.abs(g.nm - 16.0) <= 0.05, g.nm);
  assert.ok(Math.abs(g.az1 - 179.7) <= 0.1, g.az1);
});

test('coordenadas: parseo con º, ° y segundos con decimales', () => {
  const c = E.parseCoord('S 24º44\'52.44" W 065°27\'45.42"');
  assert.ok(c && c.lat < 0 && c.lon < 0);
  assert.strictEqual(c.txt, 'S 24°44\'52.44" W 065°27\'45.42"');
});

test('clasificación de páginas: AIP', { skip: !have }, async () => {
  const r = await get();
  const k = r.inventory.A.pages.map(p => `${p.num}:${p.kind}:${p.proc}`);
  assert.deepStrictEqual(k, [
    '1:chart:SID RNP RWY 02 · LIVUL 2C', '2:table:SID RNP RWY 02 · LIVUL 2C', '3:chart:SID RWY 02 · PONPI 4A',
    '4:chart:SID RNP RWY 02 · USIXU 2C', '5:table:SID RNP RWY 02 · USIXU 2C', '6:chart:SID RWY 06 · PONPI 4J',
    '7:chart:SID RNP RWY 20 · ANKAB 2G', '8:table:SID RNP RWY 20 · ANKAB 2G', '9:chart:SID RNP RWY 20 · MUBOK 2G',
    '10:table:SID RNP RWY 20 · MUBOK 2G', '11:chart:SID RWY 20 · PONPI 4E', '12:chart:SID RNP RWY 24 · PONPI 2M',
    '13:table:SID RNP RWY 24 · PONPI 2M']);
});

test('clasificación de páginas: SUP (incluye tabla apaisada con /Rotate 90)', { skip: !have }, async () => {
  const r = await get();
  const k = r.inventory.B.pages.map(p => `${p.num}:${p.kind}:${p.proc}`);
  assert.deepStrictEqual(k, [
    '1:other:', '2:other:', '3:chart:SID RWY 02 · PONPI 4A', '4:chart:SID RWY 06 · PONPI 4J',
    '5:chart:SID RNP RWY 20 · MUBOK 2G', '6:table:SID RNP RWY 20 · MUBOK 2G', '7:chart:SID RWY 20 · PONPI 4E',
    '8:chart:STAR RNP RWY 02 · JUJ 2A - ILPAR 2M/2N', '9:table:STAR RNP RWY 02 · JUJ 2A - ILPAR 2M/2N',
    '10:table:STAR RNP RWY 02 · JUJ 2A - ILPAR 2M/2N', '11:chart:ILS Z RWY 02', '12:table:ILS Z RWY 02',
    '13:chart:ILS Y RWY 02', '14:chart:VOR RWY 02', '15:chart:RNP RWY 02', '16:table:RNP RWY 02', '17:table:RNP RWY 02']);
});

test('filas por tabla', { skip: !have }, async () => {
  const r = await get();
  const n = o => Object.fromEntries(o.tables.map(t => [t.proc, t.rows]));
  assert.deepStrictEqual(n(r.inventory.A), { 'SID RNP RWY 02 · LIVUL 2C': 4, 'SID RNP RWY 02 · USIXU 2C': 3, 'SID RNP RWY 20 · ANKAB 2G': 5, 'SID RNP RWY 20 · MUBOK 2G': 3, 'SID RNP RWY 24 · PONPI 2M': 4 });
  assert.deepStrictEqual(n(r.inventory.B), { 'SID RNP RWY 20 · MUBOK 2G': 3, 'STAR RNP RWY 02 · JUJ 2A - ILPAR 2M/2N': 11, 'ILS Z RWY 02': 8, 'RNP RWY 02': 10 });
});

test('hallazgos conocidos (reales) en AIP vs SUP', { skip: !have }, async () => {
  const r = await get();
  const all = r.sections.flatMap(s => s.findings.map(f => ({ ...f, sec: s.title })));
  const has = (pred, msg) => assert.ok(all.some(pred), msg);
  has(f => f.field === 'Especificación de navegación' && f.expected === 'RNAV 1 OR RNP 1' && f.found === 'RNAV 1 O RNP 1', 'MUBOK 2G: "or" vs "o"');
  has(f => f.ref === 'JUJ' && f.field === 'Coordenadas' && f.status === 'DIFERENCIA', 'JUJ con coordenadas distintas entre SID (AIP) y STAR (SUP)');
  has(f => f.expected === '127.75' && f.found === '127.65', 'ATIS 127.75 (AIP) vs 127.65 (SUP)');
  // la leyenda (abreviada en A, bilingüe en B) tiene que aparecer como UN bloque en las 4 cartas comparadas
  // (antes salía partida en renglones mal emparejados y en MUBOK 2G no se reconocía)
  for (const s of r.sections.filter(s => s.mode === 'cc')) {
    assert.ok(s.findings.some(f => f.field === 'Bloque' && ['DIFERENCIA', 'ESPERADO'].includes(f.status) && f.expected.includes('BRG: MAG.') && f.found.includes('MARCACIONES: MAGNÉTICAS') && f.found.includes('AND HEIGHTS: FEET')), 'leyenda en bloque: ' + s.title);
    assert.ok(!s.findings.some(f => f.field === 'Texto' && /BRG: MAG|MARCACIONES|BEARINGS/.test(f.expected + f.found)), 'renglones sueltos de la leyenda: ' + s.title);
  }
  // mismo valor con distinta resolución: Revisar, no Diferencia
  has(f => f.field === 'Resolución' && f.expected === '245108.2S 0652902.1W' && f.found === '245108.16S 0652902.14W' && f.status === 'REVISAR', 'VOR SAL con distinta resolución');
  has(f => f.field === 'Resolución' && f.expected === '254522.0S' && f.found === '254522.00S', 'PONPI con distinta resolución');
  // la consistencia interna de todas las tablas reales debe dar limpia con las tolerancias por defecto
  const cons = r.sections.filter(s => s.mode === 'cons').flatMap(s => s.findings).filter(f => f.status !== 'OK');
  assert.deepStrictEqual(cons, [], 'falsos positivos de consistencia');
  // los rótulos ilegibles del SUP no deben aparecer como DIFERENCIA
  assert.ok(!all.some(f => f.status === 'DIFERENCIA' && /ï»¿|»¿|€/.test(f.found + f.expected)), 'basura de fuente reportada como diferencia');
});

/* ---- Cambios esperados: que bajen lo esperado y NUNCA tapen un error ---- */
const RULES = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'config', 'esperados.json'), 'utf8')).reglas;
const legend = (b) => ({ kind: 'Carta vs carta', field: 'Bloque', status: 'DIFERENCIA', expected: 'ALT, ELEV & HGT: FT. / DIST: NM. / BRG: MAG.', found: b });
const OKB = 'MARCACIONES: MAGNÉTICAS / DISTANCIAS: MILLAS NÁUTICAS / ALTITUDES, ELEVACIONES / Y ALTURAS: PIES / BEARINGS: MAGNETIC / DISTANCES: NAUTICAL MILES / ALTITUDES, ELEVATIONS / AND HEIGHTS: FEET';

test('reglas del repositorio: todas válidas', () => {
  for (const r of RULES) assert.deepStrictEqual(E.validateRule(r), [], r.id);
});

test('regla leyenda-bilingue: baja la leyenda correcta a ESPERADO', () => {
  const [f] = E.applyExpected([legend(OKB)], RULES);
  assert.strictEqual(f.status, 'ESPERADO');
  assert.strictEqual(f.rule, 'leyenda-bilingue');
});

test('regla leyenda-bilingue: una leyenda bilingüe CON ERROR sigue siendo DIFERENCIA', () => {
  for (const bad of [OKB.replace('MAGNÉTICAS', 'VERDADERAS'), OKB.replace('MILLAS NÁUTICAS', 'KILÓMETROS'), OKB.replace(' / AND HEIGHTS: FEET', '')]) {
    const [f] = E.applyExpected([legend(bad)], RULES);
    assert.strictEqual(f.status, 'DIFERENCIA', bad);
  }
});

test('las reglas no se aplican a datos de tablas ni a otros campos', () => {
  const r = { ...RULES[0] };
  const tt = { kind: 'Tabla vs tabla', field: 'Bloque', status: 'DIFERENCIA', expected: legend(OKB).expected, found: OKB };
  assert.strictEqual(E.applyExpected([tt], [r])[0].status, 'DIFERENCIA');
  assert.ok(E.validateRule({ ...r, tipo: 'Tabla vs tabla' }).length > 0);
  const atis = { kind: 'Carta vs carta', field: 'Texto', status: 'DIFERENCIA', expected: '127.75', found: '127.65' };
  assert.strictEqual(E.applyExpected([atis], RULES)[0].status, 'DIFERENCIA');
});

test('regla demasiado amplia: no se aplica y avisa', () => {
  const broad = { id: 'todo', desc: 'x', tipo: 'Carta vs carta', campo: 'Texto', b: '[0-9.]{3,}', max: 2 };
  const fs3 = ['127.65', '9.0', '13.9'].map(v => ({ kind: 'Carta vs carta', field: 'Texto', status: 'DIFERENCIA', expected: '1', found: v }));
  const out = E.applyExpected(fs3, [broad]);
  assert.ok(out.slice(0, 3).every(f => f.status === 'DIFERENCIA'));
  assert.ok(out.some(f => f.kind === 'Regla' && f.status === 'REVISAR'));
  assert.ok(E.validateRule({ ...broad, b: '.*' }).length > 0, 'regex que acepta vacío');
});

test('AIP vs SUP: la leyenda queda ESPERADA en las 4 cartas y el resto no cambia', { skip: !have }, async () => {
  const r = await get();
  for (const s of r.sections.filter(s => s.mode === 'cc')) {
    assert.ok(s.findings.some(f => f.field === 'Bloque' && f.status === 'ESPERADO' && f.rule === 'leyenda-bilingue'), s.title);
    assert.ok(s.findings.some(f => f.expected === '127.75' && f.status === 'DIFERENCIA'), 'ATIS sigue siendo diferencia: ' + s.title);
  }
});

/* ---- Márgenes y capa de color (AIP STAR SASA AMDT 1/2027 vs SUP A107/2025) ---- */
const haveStar = have && fs.existsSync(S('aip-star.pdf'));
let resStar;
const getStar = async () => (resStar = resStar || await run({ files: [S('aip-star.pdf'), S('sup.pdf')], tolDist: E.DEFAULTS.tolDist, tolCourse: E.DEFAULTS.tolCourse, visual: true, esperados: path.join(__dirname, '..', 'config', 'esperados.json') }));

test('márgenes: fecha de diseño ausente en el SUP (cartas y tablas), por campo y no como texto suelto', { skip: !haveStar }, async () => {
  const r = await getStar();
  const cc = r.sections.find(s => s.mode === 'cc'), tt = r.sections.find(s => s.mode === 'tt');
  assert.ok(cc.findings.some(f => f.field === 'Fecha de diseño' && f.status === 'DIFERENCIA' && /MAY 2025/.test(f.expected) && /Falta la fecha de diseño en B/.test(f.note)));
  assert.strictEqual(tt.findings.filter(f => f.field === 'Fecha de diseño' && f.status === 'DIFERENCIA').length, 2, 'las dos hojas de la tabla');
  assert.ok(cc.findings.some(f => f.field === 'Cambios (es)' && f.found === 'Cambios:MSA.'));
  assert.ok(tt.findings.some(f => f.field === 'Edición' && f.expected === 'AMDT AIRAC 1/2027' && f.found === 'SUP AIRAC A 107/2025'), 'pie de tabla apaisada (93,7 % de la altura)');
  // los textos de margen no deben aparecer como rótulos sueltos mal emparejados
  for (const s of r.sections.filter(s => s.mode === 'cc')) assert.ok(!s.findings.some(f => f.field === 'Texto' && /DISE[ÑN]O|DIRECCI|CAMBIOS|CHANGES|PANS/i.test(f.expected + f.found)), s.title);
});

test('márgenes del archivo: tipeo "ACtualización" en la AIP y cartas del SUP sin fecha de diseño', { skip: !haveStar }, async () => {
  const r = await getStar();
  const mA = r.sections.find(s => s.mode === 'marg' && s.proc === 'Márgenes A'), mB = r.sections.find(s => s.mode === 'marg' && s.proc === 'Márgenes B');
  assert.ok(mA.findings.some(f => f.field === 'Tipeo en margen' && f.found === 'ACtualización'));
  assert.strictEqual(mB.findings.filter(f => f.field === 'Fecha de diseño' && f.status === 'REVISAR').length, 9);
  assert.ok(!mA.findings.some(f => f.status === 'DIFERENCIA'), 'la AIP tiene la misma edición en todas las hojas');
});

test('capa de color: hidrografía quitada y pista opaca vs transparente en la STAR', { skip: !haveStar }, async () => {
  const r = await getStar();
  const cc = r.sections.find(s => s.mode === 'cc');
  const col = cc.findings.filter(f => f.field === 'Relleno o color');
  const hidro = col.filter(f => /celeste/.test(f.expected)).reduce((n, f) => n + f.zones.length, 0);
  assert.ok(hidro >= 20, 'zonas de hidrografía: ' + hidro);
  assert.ok(col.filter(f => /celeste/.test(f.expected) !== /celeste/.test(f.found)).every(f => f.status === 'DIFERENCIA'), 'hidrografía en un solo archivo = DIFERENCIA');
  assert.ok(col.filter(f => !/celeste/.test(f.expected + f.found)).every(f => f.status === 'REVISAR'), 'el resto de los cambios de color sigue en Revisar');
  // pista de SASA (~130, 189 pt): blanca y opaca en A, transparente sobre la grilla urbana en B
  assert.ok(col.some(f => f.expected === 'blanco' && f.found === 'gris muy claro' && f.zones.some(z => Math.abs(z.cx - 130) < 15 && Math.abs(z.cy - 189) < 15)));
});

let resSidVis;
const getSidVis = async () => (resSidVis = resSidVis || await run({ files: [S('aip.pdf'), S('sup.pdf')], tolDist: E.DEFAULTS.tolDist, tolCourse: E.DEFAULTS.tolCourse, visual: true, esperados: path.join(__dirname, '..', 'config', 'esperados.json') }));
test('capa de color: pista opaca vs transparente también en las 4 SID, sin ruido de bordes de texto', { skip: !have }, async () => {
  const r = await getSidVis();
  for (const s of r.sections.filter(s => s.mode === 'cc')) {
    const col = s.findings.filter(f => f.field === 'Relleno o color');
    assert.ok(col.some(f => f.expected === 'blanco' && f.found === 'gris muy claro'), 'pista: ' + s.title);
    assert.ok(col.length <= 4, `demasiadas filas de color (${col.length}) en ${s.title}`);
  }
});

test('reportes: imagen de diferencias e imagen para revisar no se mezclan', () => {
  const w = 100, h = 100, white = () => new Uint8ClampedArray(w * h * 4).fill(255);
  const base = { data: white(), w, h }, vis = { pixels: white(), w, h };
  const paint = (x, y, rgb) => { const k = (y * w + x) * 4; vis.pixels[k] = rgb[0]; vis.pixels[k + 1] = rgb[1]; vis.pixels[k + 2] = rgb[2]; };
  paint(10, 10, [214, 20, 98]); // texto cambiado (DIFERENCIA)
  paint(80, 80, [214, 20, 98]); // trazo (REVISAR)
  paint(12, 12, [0, 166, 110]);  // verde junto al texto, pero de un hallazgo de color REVISAR
  const fs = [
    { n: 1, status: 'DIFERENCIA', field: 'Texto', pos: { x: 10, y: 10 } },
    { n: 2, status: 'REVISAR', field: 'Dibujo', box: { x: 75, y: 75, w: 10, h: 10 }, pos: { x: 80, y: 80 } },
    { n: 3, status: 'REVISAR', field: 'Relleno o color', box: { x: 11, y: 11, w: 3, h: 3 } },
    { n: 4, status: 'DIFERENCIA', field: 'Fecha de diseño' },
  ];
  const [dif, rev] = E.statusLayers(base, vis, 1, fs);
  const at = (L, x, y) => [...L.pixels.slice((y * w + x) * 4, (y * w + x) * 4 + 3)].join(',');
  assert.strictEqual(dif.n, 2); assert.strictEqual(rev.n, 2);
  assert.strictEqual(at(dif, 10, 10), '214,20,98');
  assert.strictEqual(at(dif, 80, 80), '255,255,255', 'el trazo para revisar no aparece en diferencias');
  assert.strictEqual(at(dif, 12, 12), '255,255,255', 'el verde de un hallazgo para revisar no se filtra por la ventana del texto');
  assert.strictEqual(at(rev, 80, 80), '214,20,98');
  assert.strictEqual(at(rev, 12, 12), '0,166,110');
  assert.deepStrictEqual(dif.unplaced, [4]);
  assert.deepStrictEqual(dif.marks.map(m => m.n), [1]);
});

/* ---- Simbología GEN 2.3 (puntos significativos) ----
   Se parte de la carta real rasterizada y se arma la "B" tocando solo el símbolo, como en el caso reportado
   de la ILS Z RWY 02: el FAF desaparece y el rayado de la senda sigue por donde estaba. */
const { PNG } = require('pngjs');
const { execFileSync } = require('child_process');
const os = require('os');
const pdfjs = require('pdfjs-dist/legacy/build/pdf.js');
function rasterPage(file, num) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sym-')), base = path.join(tmp, 'p');
  execFileSync('pdftoppm', ['-f', String(num), '-l', String(num), '-singlefile', '-png', '-scale-to-x', '1000', '-scale-to-y', '-1', file, base]);
  const p = PNG.sync.read(fs.readFileSync(base + '.png')); fs.rmSync(tmp, { recursive: true, force: true });
  return { data: p.data, w: p.width, h: p.height };
}
async function pageOf(file, num) { const d = await pdfjs.getDocument({ data: new Uint8Array(fs.readFileSync(file)), verbosity: 0 }).promise; return (await E.readDocument(d)).pages[num - 1]; }
const copy = r => ({ data: Buffer.from(r.data), w: r.w, h: r.h });
const setPx = (r, x, y, v) => { const k = (y * r.w + x) * 4; r.data[k] = r.data[k + 1] = r.data[k + 2] = v; };
async function symCase(file, num, edit) {
  const pg = await pageOf(file, num), A = rasterPage(file, num), sc = A.w / pg.W, B = copy(A);
  edit(B, sc, A);
  const v = E.pixelDiff(A, B, sc);
  return { v, f: E.drawingFindings(v.boxes, v.symbols, { runsA: pg.runs, runsB: pg.runs }) };
}

test('simbología: FAF que falta en B debajo del rayado de la senda (ILS Z RWY 02)', { skip: !have }, async () => {
  const { v, f } = await symCase(S('sup.pdf'), 11, (B, sc) => {
    const cx = 152.9 * sc, cy = 270.3 * sc;
    for (let y = Math.round(cy - 5 * sc); y <= cy + 5 * sc; y++) for (let x = Math.round(cx - 5 * sc); x <= cx + 5 * sc; x++) setPx(B, x, y, 255);
    for (let t = -6; t <= 6; t += 1.6) for (let u = -1.6; u <= 1.6; u += 0.1) for (let e = 0; e < 2; e++) setPx(B, Math.round(cx + (u + t * 0.35) * sc) + e, Math.round(cy + t * sc), 0);
  });
  const s = f.filter(x => x.field === 'Símbolo');
  assert.strictEqual(s.length, 1, JSON.stringify(s));
  assert.strictEqual(s[0].status, 'DIFERENCIA');
  assert.match(s[0].expected, /^FAF/); assert.strictEqual(s[0].found, 'sin símbolo'); assert.strictEqual(s[0].ref, '(FAP)');
  assert.ok(Math.abs(s[0].pos.x - 152.9) < 1.5 && Math.abs(s[0].pos.y - 270.3) < 1.5);
  // y queda dibujado en magenta en la superposición
  const k = (Math.round(270.3 * v.sc + 6) * v.w + Math.round(152.9 * v.sc + 6)) * 4;
  assert.deepStrictEqual([v.pixels[k], v.pixels[k + 1], v.pixels[k + 2]], [214, 20, 98]);
});

test('simbología: WPT de paso facultativo → obligatorio, y WPT borrado (STAR, SA512)', { skip: !haveStar }, async () => {
  const S8 = rasterPage(S('sup.pdf'), 8);
  const { f } = await symCase(S('aip-star.pdf'), 1, (B, sc) => { // estrella abierta de SA512 reemplazada por la llena de ESAKO
    for (let j = -14; j <= 14; j++) for (let i = -14; i <= 14; i++) { const a = (Math.round(418 * sc + j) * B.w + Math.round(233.1 * sc + i)) * 4, b = (Math.round(317.3 * sc + j) * S8.w + Math.round(170 * sc + i)) * 4; for (let c = 0; c < 4; c++) B.data[a + c] = S8.data[b + c]; }
  });
  const s = f.filter(x => x.field === 'Símbolo');
  assert.strictEqual(s.length, 1, JSON.stringify(s));
  assert.strictEqual(s[0].ref, 'SA512'); assert.strictEqual(s[0].status, 'DIFERENCIA');
  assert.match(s[0].expected, /paso facultativo/); assert.match(s[0].found, /paso obligatorio/);
  const g = await symCase(S('aip-star.pdf'), 1, (B, sc) => { for (let j = -14; j <= 14; j++) for (let i = -14; i <= 14; i++) if (Math.hypot(i, j) / sc < 5.4) setPx(B, Math.round(233.1 * sc + i), Math.round(418 * sc + j), 255); });
  const t = g.f.filter(x => x.field === 'Símbolo');
  assert.strictEqual(t.length, 1); assert.strictEqual(t[0].ref, 'SA512'); assert.strictEqual(t[0].found, 'sin símbolo');
  assert.ok(!g.f.some(x => x.field === 'Dibujo' && x.pos && Math.hypot(x.pos.x - 233, x.pos.y - 418) < 8), 'la zona de trazo del símbolo no se repite');
});

test('simbología: sin símbolos falsos en los pares reales AIP vs SUP (4 SID y la STAR)', { skip: !haveStar }, async () => {
  for (const r of [await getSidVis(), await getStar()]) for (const s of r.sections.filter(s => s.mode === 'cc'))
    assert.deepStrictEqual(s.findings.filter(f => f.field === 'Símbolo').map(f => f.ref + ' ' + f.expected + ' → ' + f.found), [], s.title);
});

test('simbología: catálogo GEN 2.3', () => {
  const ids = E.SYMBOLS.map(s => s.id);
  for (const id of ['WPT_PASO_F', 'WPT_PASO_O', 'WPT_SOBRE_F', 'WPT_SOBRE_O', 'TRI_F', 'TRI_O', 'VOR_F', 'VOR_O', 'VORDME_F', 'VORDME_O', 'NDB_F', 'NDB_O', 'DME', 'FAF', 'ATS_MET']) assert.ok(ids.includes(id), id);
  assert.deepStrictEqual(E.SYMBOLS.filter(s => s.real).map(s => s.id).sort(), ['FAF', 'TRI_O', 'VORDME_O', 'WPT_PASO_F', 'WPT_PASO_O']);
});

/* ---------- Reporte de diseño (STAR RNP RWY 05 SADF): reporte vs carta, texto y tabla ---------- */
const SADF = ['sadf-reporte', 'sadf-carta', 'sadf-texto', 'sadf-tabla'].map(n => S(n + '.pdf'));
const haveSadf = SADF.every(f => fs.existsSync(f));
let sadf;
const readPdf = async f => E.readDocument(await require('pdfjs-dist/legacy/build/pdf.js').getDocument({ data: new Uint8Array(fs.readFileSync(f)), isEvalSupported: false, verbosity: 0 }).promise, 'auto');
const getSadf = async () => {
  if (sadf) return sadf;
  const [rep, carta, texto, tabla] = await Promise.all(SADF.map(readPdf));
  const R = [...rep.reports.values()][0];
  return (sadf = { rep, R, carta, texto, tabla, side: () => ({ pages: [carta.pages[0], texto.pages[0]], tables: [...tabla.tables.values()] }) });
};
const clone = pg => ({ ...pg, runs: pg.runs.map(r => ({ ...r })) });
const setRun = (pg, t, s, nearId) => { const lab = nearId && pg.runs.find(x => x.t === nearId); const r = pg.runs.filter(x => x.t === t).sort((a, b) => lab ? Math.hypot(a.x - lab.x, a.y - lab.y) - Math.hypot(b.x - lab.x, b.y - lab.y) : 0)[0]; assert.ok(r, 'no está el rótulo ' + t); r.s = s; r.t = s.replace(/\s+/g, '').toUpperCase(); delete r.nt; };

test('reporte: clasificación, color azul y secciones (SADF)', { skip: !haveSadf }, async () => {
  const { rep, R, carta } = await getSadf();
  assert.ok(rep.pages.every(p => p.kind === 'report' && p.colors));
  // la carta tiene el título girado 90°: igual se reconoce como carta del procedimiento
  assert.strictEqual(carta.pages[0].kind, 'chart');
  assert.strictEqual(carta.pages[0].proc, 'STAR RNP RWY 05 · SNT 1U - LANDA 1U - TENIL 1U - VURID 1U');
  assert.strictEqual(R.proc, 'STAR RNP RWY 05 · SNT 1U - LANDA 1U - TENIL 1U - VURID 1U');
  assert.deepStrictEqual([R.adName, R.icao, R.adElev.ft, R.ta, R.variation.deg, R.variation.dir, R.variation.year], ['SAN FERNANDO', 'SADF', 11, 10000, 10, 'W', '2026']);
  assert.deepStrictEqual({ ref: R.msa.ref, radius: R.msa.radius, alt: R.msa.sectors[0].alt }, { ref: 'ARP', radius: 25, alt: 3000 });
  assert.strictEqual(R.fixes.length, 14);
  // solo la altitud de SEMDI está en azul (va a la carta)
  assert.deepStrictEqual(R.fixes.filter(f => f.altBlue).map(f => f.ident), ['SEMDI']);
  assert.deepStrictEqual(R.holdings.map(h => [h.ident, h.alt, h.ias, h.courses.join('/'), h.legNM, h.wd]), [['LANDA', 5000, 210, '173/353', 4, 5.2], ['TENIL', 7000, 220, '349/169', 4, 5.6], ['SNT', 5000, 210, '122/302', 4, 5.2]]);
  assert.deepStrictEqual([R.highest.elev, R.highest.label], [802.17, 803]);
});

test('reporte: altitud máxima por tramo (Controlling Obstacles → tramos)', { skip: !haveSadf }, async () => {
  const { R } = await getSadf();
  assert.strictEqual(R.obstacles.length, 28);
  assert.strictEqual(R.legs.length, 30);
  const leg = (t, n) => R.legs.find(l => l.trans === t && l.n === n);
  assert.strictEqual(leg('LANDA', 1).maxAlt.ft, 5000); // HM
  assert.strictEqual(leg('TENIL', 1).maxAlt.ft, 7000);
  assert.strictEqual(leg('LANDA', 2).maxAlt.ft, 4000);
  // SNT tiene 3 filas TF para 5 tramos: se asignan por cercanía respetando el orden
  assert.deepStrictEqual(R.obstacles.filter(o => o.name === 'SNT' && o.leg === 'TF').map(o => o.legRef.from + '-' + o.legRef.to), ['SNT-DF422', 'SNT-DF422', 'DF422-DF410']);
});

test('reporte vs carta + texto + tabla (SADF): hallazgos reales', { skip: !haveSadf }, async () => {
  const { R, side } = await getSadf();
  const fs_ = E.compareReportChart(R, side());
  const bad = fs_.filter(f => f.status === 'DIFERENCIA' || f.status === 'NO ENCONTRADO').map(f => `${f.ref}|${f.field}|${f.found}`);
  assert.deepStrictEqual(bad.sort(), [
    "11. STAR text (If Required)|Texto|«CURSE» en vez de «COURSE»", // "On curse" en la carta
    "DF423|Coordenadas (tabla)|S 34°25'42.97\" W 058°50'03.80\"", // coordenada copiada de DF422 en la tabla
    "LANDA|Coordenadas (tabla)|S 34°25'42.97\" W 058°50'03.80\"",
    "Obstáculo 370'|Cota en la carta|369'", // 369,72 ft se redondea a 370
  ].sort());
  // el reporte numera "1)" el segundo caso en inglés: el texto es igual, cambia la numeración → REVISAR, no DIFERENCIA
  assert.ok(fs_.some(f => f.field === 'Texto' && f.status === 'REVISAR' && /numeración «2\)» en vez de «1\)»/.test(f.found)));
  const ok = (ref, field) => assert.strictEqual((fs_.find(f => f.ref === ref && f.field === field) || {}).status, 'OK', ref + ' ' + field);
  ok('Encabezado', 'AD ELEV'); ok('Encabezado', 'Altitud de transición'); ok('Encabezado', 'Variación magnética (año)');
  ok('MSA', 'Radio y referencia'); ok('MSA', 'Altitud sector 0°–360°'); ok('SEMDI', 'Altitud del fijo (ARINC)'); ok('SEMDI', 'ARINC vs altitud mínima'); // con la tabla cargada decide la ARINC
  ok('Espera LANDA', 'Altitud mínima (MHA)'); ok('Espera TENIL', 'Velocidad máxima'); ok('Espera SNT', 'Rumbo magnético');
  ok('Obstáculo más alto', 'Cota máxima'); ok('Obstáculo 596\'', 'Cota en la carta');
  // la escala gráfica no coincide con la grilla de la carta (10 NM ≈ 52 pt contra ≈ 82 pt)
  assert.strictEqual(fs_.find(f => f.field === 'Escala gráfica vs grilla').status, 'REVISAR');
});

test('reporte vs carta: detecta errores sembrados en la carta', { skip: !haveSadf }, async () => {
  const { R, carta, texto } = await getSadf();
  const cases = [
    ['ADELEV', null, "11'", "12'", 'Encabezado|AD ELEV'],
    [null, null, "10000'", "1000'", 'Encabezado|Altitud de transición'],
    ['LANDA', null, "MHA5000'", "MHA6000'", 'Espera LANDA|Altitud mínima (MHA)'],
    ['TENIL', null, "MAX220KT", "MAX230KT", 'Espera TENIL|Velocidad máxima'],
    ['SEMDI', null, "4000'", "5000'", 'SEMDI|Altitud mínima del fijo'],
    [null, null, "3000'", "3500'", 'MSA|Altitud sector 0°–360°'],
    [null, null, "10ºW(2026)", "10ºW (2025)", 'Encabezado|Variación magnética (año)'],
    [null, null, "312'", "321'", "Obstáculo 312'|Cota en la carta"],
    [null, null, "DF423", "DF432", 'DF423|Fijo en la carta'],
  ];
  for (const [nearId, , from, to, key] of cases) {
    const pg = clone(carta.pages[0]);
    setRun(pg, from, to, nearId);
    const f = E.compareReportChart(R, { pages: [pg, texto.pages[0]], tables: [] }).filter(x => `${x.ref}|${x.field}` === key);
    assert.ok(f.length && f.every(x => x.status !== 'OK'), `${from} → ${to} no se detectó (${key}): ${JSON.stringify(f.map(x => x.status))}`);
  }
  // nota de la carta con una palabra cambiada
  const pg = clone(carta.pages[0]);
  const r = pg.runs.find(x => x.s.startsWith('SNT - LANDA - TENIL - VURID: MAX 250KT')); r.s = 'SNT - LANDA - TENIL - VURID: MAX 230KT'; r.t = r.s.replace(/\s+/g, '').toUpperCase();
  const f = E.compareReportChart(R, { pages: [pg, texto.pages[0]], tables: [] }).find(x => x.expected === 'SNT - LANDA - TENIL - VURID: MAX 250KT');
  assert.strictEqual(f.status, 'DIFERENCIA'); assert.match(f.found, /230KT|230/);
});

test('reporte vs reporte: igual consigo mismo y detecta cambios', { skip: !haveSadf }, async () => {
  const { R } = await getSadf();
  const same = E.compareReports(R, R);
  assert.ok(same.length > 100 && same.every(f => f.status === 'OK'), same.filter(f => f.status !== 'OK').map(f => f.ref + ' ' + f.field).join(', '));
  const B = JSON.parse(JSON.stringify(R, (k, v) => (k === 'legRef' || k === 'rows' ? undefined : v)));
  B.fixes.find(f => f.ident === 'DF423').alt.ft = 4500;
  B.obstacles[3].elev = 361.05;
  B.holdings[1].ias = 230;
  B.texts[2].text = 'SNT - LANDA - TENIL - VURID: MAX 230KT';
  B.ta = 11000;
  const A = JSON.parse(JSON.stringify(R, (k, v) => (k === 'legRef' || k === 'rows' ? undefined : v)));
  const d = E.compareReports(A, B).filter(f => f.status !== 'OK').map(f => `${f.ref}|${f.field}`);
  for (const want of ['Fijo DF423|Altitud mínima', 'Espera TENIL|Velocidad máx.', 'Variación|Altitud de transición', 'Texto|Párrafo']) assert.ok(d.includes(want), want + ' en ' + d.join(', '));
  assert.ok(d.some(x => x.startsWith('Obstáculo LANDA -Arrival - TF') && x.endsWith('Elevación')));
});

test('tabla SADF: tramos de longitud cero y fijos con la misma coordenada', { skip: !haveSadf }, async () => {
  const { tabla } = await getSadf();
  const t = [...tabla.tables.values()][0];
  const f = E.checkTable(t, { ...E.DEFAULTS, side: 'B' });
  assert.ok(f.some(x => x.ref === 'LANDA → DF423' && x.status === 'DIFERENCIA'));
  assert.ok(f.some(x => x.field === 'Coordenadas' && /LANDA/.test(x.ref) && /DF423/.test(x.ref) && /DF422/.test(x.ref)));
});

/* --- Ubicación de celdas para marcar las diferencias con un círculo en el PDF --- */
const inBox = (b, a) => b.x >= a.x - 1 && b.y >= a.y - 1 && b.x + b.w <= a.x + a.w + 1 && b.y + b.h <= a.y + a.h + 1;
test('celdas: tabla vs tabla marca la misma celda en A y en B (MUBOK 2G, especificación de navegación)', { skip: !have }, async () => {
  const [A, B] = await Promise.all([readPdf(S('aip.pdf')), readPdf(S('sup.pdf'))]);
  const k = 'SID RNP RWY 20 · MUBOK 2G', a = A.tables.get(k), b = B.tables.get(k);
  const nav = E.compareTables(a, b, E.DEFAULTS).filter(f => f.status === 'DIFERENCIA' && /navegaci/.test(f.field));
  assert.strictEqual(nav.length, 3);
  for (const f of nav) {
    assert.deepStrictEqual(f.cells.map(c => c.tab), ['A', 'B']);
    const [ca, cb] = f.cells;
    assert.ok(a.pages.includes(ca.page) && b.pages.includes(cb.page), 'cada celda en una hoja de su tabla');
    assert.ok(inBox(ca.box, a.areas[ca.page]) && inBox(cb.box, b.areas[cb.page]), 'la celda cae dentro del área de la tabla');
    assert.ok(ca.box.w > 20 && ca.box.w < 80 && ca.box.h > 5 && ca.box.h < 30, 'tamaño de celda razonable: ' + JSON.stringify(ca.box));
  }
  // las filas van en orden: la celda de la fila 20 está debajo de la de la fila 10
  assert.ok(nav[1].cells[0].box.y > nav[0].cells[0].box.y);
  // la fecha de diseño (margen) queda ubicada en A, que es donde está escrita
  const dis = E.compareTables(a, b, E.DEFAULTS).find(f => f.field === 'Fecha de diseño');
  assert.deepStrictEqual(dis.cells.map(c => c.tab), ['A']);
});
test('celdas: carta vs tabla y consistencia apuntan a la celda de la fila correcta (SADF)', { skip: !haveSadf }, async () => {
  const [carta, tabla] = await Promise.all([readPdf(SADF[1]), readPdf(SADF[3])]);
  const t = [...tabla.tables.values()][0];
  const cons = E.checkTable(t, { ...E.DEFAULTS, side: 'B' }).filter(f => /mismas coordenadas/.test(f.note));
  assert.ok(cons.length >= 2);
  for (const f of cons) { assert.strictEqual(f.cells.length, 2); assert.ok(f.cells.every(c => c.tab === 'B' && t.pages.includes(c.page))); }
  const ct = E.compareChartTable(carta.pages[0], t, E.DEFAULTS);
  const withCells = ct.filter(f => f.cells && f.cells.length);
  assert.ok(withCells.length > ct.length / 2, 'la mayoría de los hallazgos de carta vs tabla tienen celda');
  const semdi = ct.find(f => f.field === 'Altitud' && /SEMDI/.test(f.ref));
  const row = t.rows.find(r => r.fix === 'SEMDI' && /4000/.test(r.alt));
  assert.deepStrictEqual(semdi.cells[0].box, row.cell.alt);
});

/* --- Casos de SANC (SUP A130/2026 vs AMDT AIRAC 1/2027) --- */
// Tramo sintético: fila normalizada con coordenadas y valores
const row = (seq, fix, pt, lat, lon, dist, crsM, crsT) => ({ seq: String(seq), fix, pt, lat, lon, coordTxt: `${lat},${lon}`, dist, crsM, crsT, page: 1 });
test('transiciones de SID: cada una empieza con CF al reiniciarse la secuencia (no se encadenan entre sí)', () => {
  // dos transiciones que arrancan con el mismo CF; si se encadenaran saldría un tramo SORTI → NC025 inexistente
  const t = { proc: 'SID', rows: [
    row(10, 'NC025', 'CF', -28.50, -65.70, '3.5', '019', '012.0'),
    row(20, 'ENVOK', 'TF', -28.19, -65.65, '18.8', '', ''),
    row(30, 'SORTI', 'TF', -27.72, -65.43, '30.6', '', ''),
    row(10, 'NC025', 'CF', -28.50, -65.70, '3.5', '019', '012.0'),
    row(20, 'KOPLO', 'TF', -28.60, -65.80, '6.8', '', ''),
  ] };
  const fs = E.checkTable(t, { ...E.DEFAULTS, side: 'A' });
  assert.ok(!fs.some(f => /SORTI → NC025/.test(f.ref)), 'no debe existir el tramo SORTI → NC025');
  assert.ok(fs.some(f => f.ref === 'NC025 → KOPLO'), 'la segunda transición se controla desde su CF');
});
test('márgenes: el pie se lee renglón por renglón (tabla de descenso pegada al pie) y "Fechad e diseño" con espacios corridos', () => {
  const run = (s, x, y, ang = 0) => ({ s, t: s.replace(/\s+/g, '').toUpperCase(), x, y, x0: x, y0: y, ang, len: s.length * 4, h: 6 });
  const pg = { num: 1, kind: 'chart', W: 420, H: 595, runs: [
    run('DEPARTAMENTO INFORMACIÓN AERONÁUTICA', 100, 574), run('SUP', 218, 574), run('A130/2026', 253, 574), run('6 AGOSTO 2026', 353, 574),
    run('480', 113, 556), run('3:20', 113, 550), run('ALT', 233, 550), run('3160', 282, 550), run('(1652)', 283, 556), run('2070', 357, 550),
    run('Fechad e diseño: MAY 2025 - EANA', 400, 260, 90),
  ] };
  const m = E.marginInfo(pg);
  assert.strictEqual(m.edicion, 'SUP A130/2026');
  assert.strictEqual(m.fecha, '6 AGOSTO 2026');
  assert.strictEqual(m.disenioFecha, 'MAY 2025');
});
const haveSanc = fs.existsSync(S('sanc-sup.pdf')) && fs.existsSync(S('sanc-amdt.pdf'));
test('SANC: "30,6" con coma se lee como 30.6 y sale como formato a revisar, no como diferencia de distancia', { skip: !haveSanc }, async () => {
  for (const f of ['sanc-sup.pdf', 'sanc-amdt.pdf']) {
    const t = (await readPdf(S(f))).tables.get('STAR RNP RWY 02');
    const envok = t.rows.find(r => r.fix === 'ENVOK');
    assert.strictEqual(envok.dist, '30.6');
    const fs2 = E.checkTable(t, { ...E.DEFAULTS, side: 'A' });
    assert.ok(!fs2.some(x => x.status === 'DIFERENCIA'), 'sin diferencias: ' + JSON.stringify(fs2.filter(x => x.status === 'DIFERENCIA').map(x => x.ref + ' ' + x.note)));
    const fmt = fs2.find(x => /formato/.test(x.field));
    assert.ok(fmt && fmt.status === 'REVISAR' && fmt.found === '30,6' && fmt.cells.length === 1);
    // la diferencia M−T no se compara entre tramos (KAKAN → BRANC 084 / 077.9 ya no sale)
    assert.ok(!fs2.some(x => /Variación/.test(x.field)));
  }
});
test('SANC: sin falsos avisos de márgenes; las hojas con sello SUSPENDIDA del AMDT no se comparan', { skip: !haveSanc }, async () => {
  const sup = await readPdf(S('sanc-sup.pdf')), amdt = await readPdf(S('sanc-amdt.pdf'));
  assert.deepStrictEqual(E.checkMarginsFile(sup.pages, 'A').filter(f => f.status !== 'OK').map(f => f.ref + ' ' + f.field), []);
  // hojas 4, 5 y 6 (AMDT AIRAC 2/2023, sello rojo en diagonal): fuera de cartas, tablas y márgenes
  assert.deepStrictEqual(amdt.pages.filter(p => p.kind === 'suspended').map(p => p.num), [4, 5, 6]);
  assert.strictEqual(amdt.pages[4].was, 'chart');
  assert.deepStrictEqual(E.checkMarginsFile(amdt.pages, 'B').filter(f => f.status === 'DIFERENCIA').map(f => f.ref + ' ' + f.field), []);
  // ninguna otra muestra tiene hojas suspendidas ("Cancela / This cancels" del SUP no cuenta)
  assert.deepStrictEqual(sup.pages.filter(p => p.kind === 'suspended').map(p => p.num), []);
  // SID del SUP: sin tramos inventados entre transiciones
  for (const k of ['SID RNP RWY 02', 'SID RNP RWY 20']) assert.deepStrictEqual(E.checkTable(sup.tables.get(k), { ...E.DEFAULTS, side: 'A' }).filter(f => f.status !== 'OK').map(f => f.ref), []);
});

test('checklist: cada hallazgo va a su ítem (por contenido o por número de sección) y solo se marca S lo que se controla completo', () => {
  // ítems como los de la plantilla STAR (texto del ítem y columna "Reporte")
  const items = [
    { num: '1', text: 'ENCABEZADO:\n-Identificación del procedimiento', rep: '5' },
    { num: '3', text: 'ENCABEZADO:\nIdentificación OACI.', rep: '7' },
    { num: '4', text: 'ENCABEZADO:\nElevación del AD.', rep: '9' },
    { num: '6', text: 'ENCABEZADO:\n-Notas del Aeródromo.', rep: '11' },
    { num: '8', text: 'PLANTA:\n-Simbología y Nombre de los fijos o WPT.', rep: '-13\n-Aerochart' },
    { num: '12', text: 'PLANTA:\nHLDG: simbología wpt', rep: '19' },
    { num: '17', text: 'PLANTA:\nEscala.', rep: 'Draft' },
    { num: '19', text: 'PLANTA:\nValor de la curva de nivel.', rep: 'BASE' }
  ];
  const R = { sections: [{ num: '7', title: 'ICAO Identifier' }, { num: '13', title: 'NAVAID, Fix and Waypoint Information' }] };
  let n = 0; const f = o => ({ n: ++n, status: 'OK', kind: 'Reporte vs carta', expected: 'x', found: 'x', ...o });
  const fs_ = [
    f({ ref: 'Título', field: 'Indicador OACI' }),
    f({ ref: 'Encabezado', field: 'AD ELEV', status: 'DIFERENCIA', expected: "10'", found: "12'" }),
    f({ ref: '11. STAR text (If Required)', field: 'Texto' }),
    f({ ref: 'LANDA', field: 'Coordenadas (tabla)', kind: 'Reporte vs tabla', status: 'DIFERENCIA' }),
    f({ ref: 'SNT', field: 'Fijo en la carta' }),
    f({ ref: 'Espera SNT', field: 'Rumbo magnético' }),
    f({ ref: 'Escala', field: 'Escala gráfica vs grilla', status: 'REVISAR' }),
    f({ ref: 'Margen', field: 'Fecha de diseño', status: 'DIFERENCIA' })
  ];
  const C = E.checklistFill(items, fs_, R), st = Object.fromEntries(C.items.map(i => [i.num, i.st]));
  assert.deepStrictEqual(st, { 1: '', 3: 'S', 4: 'N', 6: '', 8: 'N', 12: '', 17: '', 19: '' });
  assert.strictEqual(C.items.find(i => i.num === '6').fs.length, 1, 'el texto de la sección 11 va al ítem con "Reporte 11"');
  assert.match(C.items.find(i => i.num === '8').obs[0], /tabla «/, 'la diferencia de coordenadas se atribuye a la tabla');
  assert.match(C.items.find(i => i.num === '17').obs.join(' '), /Revisar a ojo: N° 7/);
  assert.strictEqual(C.items.find(i => i.num === '19').fs.length, 0, 'lo que la herramienta no ve queda sin hallazgos');
  assert.deepStrictEqual(C.loose.map(x => x.field), ['Fecha de diseño'], 'lo que no tiene ítem queda aparte');
  assert.strictEqual(C.items.find(i => i.num === '4').acts.length, 1);
});

test('verificación independiente: solo marca U (diferencias) y N/A; lo de cartografía queda afuera', () => {
  const items = [
    { num: '2.2', text: 'N/A', rep: '2' },
    { num: '2.7', text: 'Sigla OACI correcta', rep: '7' },
    { num: '2.9', text: 'Elevación AD.', rep: '9' },
    { num: '2.13', text: 'Notas DME/Especificación de navegación/Límites de velocidad.', rep: '13' },
    { num: '2.25', text: 'Coordenadas de puntos y radio-ayudas. Controlar con archivo de control de coordenadas.', rep: '25' },
    { num: '2.29', text: 'Controlar Tabla Arinc424', rep: '29' }
  ];
  const R = { sections: [{ num: '7', title: 'ICAO Identifier' }] };
  let n = 0; const f = o => ({ n: ++n, status: 'OK', kind: 'Reporte vs carta', expected: 'x', found: 'x', ...o });
  const fs_ = [
    f({ ref: 'Título', field: 'Indicador OACI' }),
    f({ ref: 'Encabezado', field: 'AD ELEV', status: 'DIFERENCIA', expected: "10'", found: "12'" }),
    f({ ref: '13. Plan View Operational Notes', field: 'Texto' }),
    f({ ref: 'SNT', field: 'Fijo en la carta' }),
    f({ ref: 'SEMDI', field: 'Altitud del fijo (ARINC)', status: 'DIFERENCIA' }),
    f({ ref: 'Escala', field: 'Escala gráfica vs grilla', status: 'REVISAR' }),
    f({ ref: 'Margen', field: 'Fecha de diseño', status: 'DIFERENCIA' })
  ];
  const C = E.checklistFill(items, fs_, R, { vi: true }), st = Object.fromEntries(C.items.map(i => [i.num, i.st]));
  assert.deepStrictEqual(st, { '2.2': 'NA', '2.7': '', '2.9': 'N', '2.13': '', '2.25': '', '2.29': 'N' }, 'nunca pone S: que la carta coincida no verifica el diseño');
  assert.strictEqual(C.items.find(i => i.num === '2.13').fs.length, 1, 'el texto de la sección 13 va al ítem 2.13');
  assert.strictEqual(C.items.find(i => i.num === '2.25').fs.length, 1, 'los fijos van a «Coordenadas de puntos»');
  assert.match(C.items.find(i => i.num === '2.7').obs.join(' '), /falta verificar el dato en su fuente/);
  assert.deepStrictEqual(C.loose.map(x => x.field), ['Fecha de diseño'], 'la escala es de cartografía: no va a la VI ni a «otras consideraciones»');
  // la misma comparación en la LRC sigue igual: el dato ARINC va a los fijos
  const L = E.checklistFill([{ num: '8', text: 'PLANTA:\n-Simbología y Nombre de los fijos o WPT.', rep: '13' }], [fs_[4]], R);
  assert.strictEqual(L.items[0].st, 'N');
});

/* ---------- BE13 (SABE): SID, STAR e IAC reales, sin errores conocidos ---------- */
const BE13 = ['sid', 'star', 'iac'].flatMap(t => [S(`be13-${t}-reporte.pdf`), S(`be13-${t}-carta.pdf`)]);
const haveBe13 = BE13.every(f => fs.existsSync(f));
const be13 = {};
const getBe13 = async t => be13[t] || (be13[t] = await (async () => {
  const [rep, carta] = await Promise.all([S(`be13-${t}-reporte.pdf`), S(`be13-${t}-carta.pdf`)].map(readPdf));
  return { R: [...rep.reports.values()][0], pg: carta.pages.find(p => p.kind === 'chart') };
})());
const bad = fs_ => fs_.filter(f => f.status === 'DIFERENCIA' || f.status === 'NO ENCONTRADO').map(f => `${f.ref} | ${f.field} | ${f.expected} → ${f.found}`);

test('BE13: diseñador y verificador de la actualización salen de «Coordination»', { skip: !haveBe13 }, async () => {
  for (const t of ['sid', 'star', 'iac']) {
    const { R } = await getBe13(t);
    assert.ok(R.staff.length >= 4, t + ': bloques de coordinación');
    const des = R.staff.find(p => /^Dise[ñn]ador de actualizaci/i.test(p.role)), ver = R.staff.find(p => /^Verificador de actualizaci/i.test(p.role));
    assert.ok(des && ver, t + ': roles de actualización');
    assert.strictEqual(R.designer, des.name, t); assert.strictEqual(R.verifier, ver.name, t);
    assert.notStrictEqual(R.designer, R.verifier, t);
  }
});

test('BE13: la verificación independiente sin errores no marca U', { skip: !haveBe13 || !fs.existsSync(path.join(__dirname, '..', 'plantillas')) }, async () => {
  const JSZip = require('jszip'), dir = path.join(__dirname, '..', 'plantillas');
  const tx = x => (x.match(/<w:t(?:\s[^>]*)?>[^<]*<\/w:t>/g) || []).map(t => t.replace(/<[^>]+>/g, '')).join('').replace(/[​-‍﻿]/g, '').trim();
  for (const [t, L] of [['star', 'B'], ['iac', 'C'], ['sid', 'D']]) {
    const f = fs.readdirSync(dir).find(n => n.startsWith(L + 'XX_LV')); if (!f) continue;
    const x = await (await JSZip.loadAsync(fs.readFileSync(path.join(dir, f)))).file('word/document.xml').async('string');
    const items = x.split(/<w:tr[ >]/).slice(1).map(r => r.split(/<w:tc>|<w:tc /).slice(1).map(tx)).filter(c => c.length === 6 && /^2\.\d+$/.test(c[0])).map(c => ({ num: c[0], text: c[4], rep: c[0].slice(2) }));
    assert.ok(items.length >= 25, t + ': ítems del apartado 2');
    const { R, pg } = await getBe13(t);
    const C = E.checklistFill(items, E.compareReportChart(R, { pages: [pg], tables: [] }), R, { vi: true });
    assert.deepStrictEqual(C.items.filter(i => i.st === 'N').map(i => i.num), [], t);
    assert.ok(C.items.some(i => i.st === 'NA') && !C.items.some(i => i.st === 'S'), t);
    const has = (re, n = 1) => assert.ok(C.items.find(i => re.test(i.text)).fs.length >= n, t + ': ' + re);
    has(/Sigla OACI/); has(/^MSA/); has(/Coordenadas de puntos/, 5); has(/Obst[aá]culos determinantes/); has(/Comentarios adicionales/);
  }
});

test('BE13: las tres cartas coinciden con su reporte (sin falsos positivos)', { skip: !haveBe13 }, async () => {
  for (const t of ['sid', 'star', 'iac']) {
    const { R, pg } = await getBe13(t);
    const f = E.compareReportChart(R, { pages: [pg], tables: [] });
    assert.deepStrictEqual(bad(f), [], t);
    const has = (ref, field) => f.some(x => x.status === 'OK' && (ref instanceof RegExp ? ref.test(x.ref) : x.ref === ref) && x.field === field);
    assert.ok(has('Grilla', 'Grilla LAT/LONG'), t + ': grilla');
    assert.ok(has('DEC MAG', 'Flecha NM (DEC MAG)'), t + ': DEC MAG');
    assert.ok(has('Unidades', 'Unidades de medida'), t + ': unidades');
    assert.ok(f.filter(x => /^Tramo /.test(x.ref) && x.status === 'OK').length >= 8, t + ': cursos y distancias');
  }
});

test('BE13: párrafo de la frustrada en dos renglones y con frase repetida', { skip: !haveBe13 }, async () => {
  const { R, pg } = await getBe13('iac');
  const t = R.texts.find(x => /^15\./.test(x.section) && /^Aproximaci/.test(x.text));
  assert.match(t.text, /BE815 alcanzando MNM 4000 ft.*instrucciones del ATC\.$/);
  const f = E.compareReportChart(R, { pages: [pg], tables: [] }).find(x => x.expected === t.text);
  assert.strictEqual(f.status, 'OK');
});

test('BE13: coordenada de la radioayuda junto al FAP del perfil no se atribuye al FAP', { skip: !haveBe13 }, async () => {
  const { R, pg } = await getBe13('iac');
  const f = E.compareReportChart(R, { pages: [pg], tables: [] });
  assert.ok(!f.some(x => x.ref === 'PAKEG' && x.field === 'Coordenadas en la carta'));
  assert.strictEqual(f.find(x => x.ref === 'AE' && x.field === 'Coordenadas en la carta').status, 'OK');
  assert.strictEqual(E.georef(pg, R.fixes).src, 'grilla', 'grilla con grados y minutos en textos separados («58º» «30\'»)');
});

test('BE13: STAR con procedimiento de falla de comunicaciones en la página siguiente', { skip: !haveBe13 }, async () => {
  const { R, pg } = await getBe13('star');
  const f = E.compareReportChart(R, { pages: [pg], tables: [] });
  const other = f.filter(x => x.field === 'Texto en otra página');
  assert.strictEqual(other.length, 1);
  assert.strictEqual(other[0].status, 'REVISAR');
  assert.ok(!R.texts.some(x => /^En planta$/i.test(x.text)), 'las indicaciones «En planta» no son texto de la carta');
  assert.ok(!f.some(x => /^Tramo /.test(x.ref) && x.field === 'Altitud máxima del tramo'), 'FL200/FL140 bajo el fijo no son altitudes de tramo');
});

test('BE13: detecta errores sembrados en cursos, distancias, DEC MAG y unidades', { skip: !haveBe13 }, async () => {
  const { R, pg: base } = await getBe13('star');
  const cases = [
    ['BE409', '5.2', '5.8', 'Tramo BE409→BE410|Distancia del tramo'],
    ['BE409', '297º', '279º', 'Tramo BE409→BE410|Curso magnético del tramo'],
    [null, '10ºW', '12ºW', 'DEC MAG|Flecha NM (DEC MAG)'],
    [null, 'BRG:MAG.', 'BRG: TRUE.', 'Unidades|Unidades de medida']
  ];
  for (const [nearId, from, to, key] of cases) {
    const pg = clone(base);
    setRun(pg, from, to, nearId);
    const f = E.compareReportChart(R, { pages: [pg], tables: [] }).filter(x => `${x.ref}|${x.field}` === key);
    assert.ok(f.length && f.every(x => x.status === 'DIFERENCIA'), `${from} → ${to} no se detectó (${key}): ${JSON.stringify(f.map(x => x.status))}`);
  }
  const { R: Ri, pg: pi } = await getBe13('iac');
  const pg = clone(pi); setRun(pg, '134º', '144º', 'LOLOD');
  const g = E.compareReportChart(Ri, { pages: [pg], tables: [] }).filter(x => /^Tramo (BE401→LOLOD|LOLOD→PAKEG)$/.test(x.ref) && x.field === 'Curso magnético del tramo');
  assert.ok(g.some(x => x.status === 'DIFERENCIA'), 'curso publicado (28. Segments) cambiado en la carta IAC');
});

/* ---------- ARINC 424 cargada con la carta: decide altitudes y velocidades ---------- */
test('ARINC 424: con la tabla no hay avisos de altitud de tramo y SEMDI se controla contra la codificación', { skip: !haveSadf }, async () => {
  const { R, carta, texto, tabla } = await getSadf();
  const tables = [...tabla.tables.values()];
  const sin = E.compareReportChart(R, { pages: [carta.pages[0], texto.pages[0]], tables: [] });
  const con = E.compareReportChart(R, { pages: [carta.pages[0], texto.pages[0]], tables });
  assert.ok(sin.some(f => f.ref === 'Tramos' && f.status === 'REVISAR'), 'sin ARINC, los tramos sin altitud quedan para revisar');
  assert.match(sin.find(f => f.ref === 'Tramos').note, /ARINC 424/);
  assert.ok(!con.some(f => f.field === 'Altitud máxima por tramo' || f.field === 'Altitud máxima del tramo'), 'con ARINC no hay avisos de altitud por tramo');
  const get = (fs_, ref, field) => fs_.find(f => f.ref === ref && f.field === field);
  assert.strictEqual(get(con, 'SEMDI', 'Altitud del fijo (ARINC)').status, 'OK');
  assert.strictEqual(get(con, 'SEMDI', 'ARINC vs altitud mínima').status, 'OK');
  for (const fx of ['LANDA', 'TENIL', 'VURID', 'SNT', 'DF410']) assert.strictEqual(get(con, fx, 'Velocidad (ARINC)').status, 'OK', fx);
  assert.ok(!con.some(f => /^DF4(23|22|52|53)$/.test(f.ref) && f.field === 'Altitud del fijo (ARINC)'), 'fijos N/A: sin control de altitud');
});

test('ARINC 424: detecta errores sembrados en carta y tabla', { skip: !haveSadf }, async () => {
  const { R, carta, texto, tabla } = await getSadf();
  const T = [...tabla.tables.values()];
  const run = (pg, tables = T) => E.compareReportChart(R, { pages: [pg, texto.pages[0]], tables });
  const st = (fs_, ref, field) => fs_.filter(f => f.ref === ref && f.field === field).map(f => f.status);
  // altitud codificada distinta en la carta
  let pg = clone(carta.pages[0]); setRun(pg, "4000'", "5000'", 'SEMDI');
  assert.deepStrictEqual(st(run(pg), 'SEMDI', 'Altitud del fijo (ARINC)'), ['DIFERENCIA']);
  // velocidad codificada que falta en la carta
  pg = clone(carta.pages[0]); setRun(pg, 'MAX220KT', 'MAX230KT', 'DF410');
  assert.ok(st(run(pg), 'DF410', 'Velocidad (ARINC)').every(s => s !== 'OK'));
  // altitud en un fijo que la ARINC no restringe
  pg = clone(carta.pages[0]); const lab = pg.runs.find(r => r.t === 'DF452'); pg.runs.push({ ...lab, s: "6000'", t: "6000'", y: lab.y + 9 });
  assert.deepStrictEqual(st(run(pg), 'DF452', 'Altitud del fijo (ARINC)'), ['REVISAR']);
  // ARINC por debajo de la altitud mínima del reporte
  const T2 = T.map(t => ({ ...t, rows: t.rows.map(r => r.fix === 'SEMDI' && /4000/.test(r.alt) ? { ...r, alt: '+3500' } : r) }));
  assert.ok(st(run(carta.pages[0], T2), 'SEMDI', 'ARINC vs altitud mínima').includes('DIFERENCIA'));
});

test('sin ARINC: las altitudes no marcadas para la carta van en un solo aviso (BE13 STAR)', { skip: !haveBe13 }, async () => {
  const { R, pg } = await getBe13('star');
  const f = E.compareReportChart(R, { pages: [pg], tables: [] });
  const u = f.filter(x => x.field === 'Altitud del fijo sin decidir');
  assert.strictEqual(u.length, 1); assert.match(u[0].expected, /NEBOX/); assert.match(u[0].expected, /LANDA/);
  assert.ok(!f.some(x => x.field === 'Altitud mínima del fijo' && x.status === 'REVISAR'));
});

/* ---------- Orientación y hoja de texto ---------- */
// PDF con la página girada (/Rotate): la carta queda «acostada», como una carta horizontal impresa en una hoja vertical
const readRotated = async (f, deg) => {
  const doc = await pdfjs.getDocument({ data: new Uint8Array(fs.readFileSync(f)), isEvalSupported: false, verbosity: 0 }).promise;
  const wrap = { numPages: doc.numPages, getPage: async n => { const p = await doc.getPage(n), q = Object.create(p); Object.defineProperty(q, 'rotate', { value: ((p.rotate || 0) + deg) % 360 }); q.getOperatorList = () => p.getOperatorList(); return q; } };
  return E.readDocument(wrap, 'auto');
};
const haveSadfTx = ['sadf-reporte.pdf', 'sadf-carta.pdf', 'sadf-texto.pdf'].every(f => fs.existsSync(S(f)));

test('carta girada 90°, 180° o 270°: se endereza sola y da lo mismo que la original', { skip: !haveSadfTx || !haveBe13 }, async () => {
  for (const [rep, carta, orient] of [['sadf-reporte.pdf', 'sadf-carta.pdf', 'horizontal'], ['be13-iac-reporte.pdf', 'be13-iac-carta.pdf', 'vertical']]) {
    const R = [...(await readPdf(S(rep))).reports.values()][0];
    const sig = pg => E.compareReportChart(R, { pages: [pg], tables: [] }).map(f => `${f.ref}|${f.field}|${f.status}`).sort();
    const orig = (await readPdf(S(carta))).pages[0];
    assert.strictEqual(orig.turn, 0); assert.strictEqual(orig.orient, orient, carta);
    for (const deg of [90, 180, 270]) {
      const pg = (await readRotated(S(carta), deg)).pages[0];
      assert.strictEqual(pg.kind, 'chart', `${carta} girada ${deg}°`);
      assert.strictEqual(pg.turn, (360 - deg) % 360, `${carta} girada ${deg}°: giro para leerla`);
      assert.strictEqual(pg.orient, orient, `${carta} girada ${deg}°`);
      assert.deepStrictEqual(sig(pg), sig(orig), `${carta} girada ${deg}°`);
      const rec = q => q.insets.map(b => [b.x0, b.y0, b.x1, b.y1].map(Math.round).join()).sort(); assert.ok(rec(orig).length); assert.deepStrictEqual(rec(pg), rec(orig), `${carta} girada ${deg}°: recuadros`);
    }
  }
});

test('ninguna página derecha se gira (cartas, tablas apaisadas del SUP, reportes)', { skip: !fs.existsSync(S('sup.pdf')) }, async () => {
  for (const f of ['sup.pdf', 'aip.pdf', 'sanc-sup.pdf', 'sadf-tabla.pdf', 'sadf-reporte.pdf', 'be13-star-carta.pdf', 'be13-sid-carta.pdf'].filter(x => fs.existsSync(S(x)))) {
    const D = await readPdf(S(f));
    assert.deepStrictEqual(D.pages.filter(p => p.turn).map(p => p.num), [], f);
  }
});

test('hoja de texto: no es la carta, y sus diferencias se marcan sobre ella', { skip: !haveSadfTx }, async () => {
  const R = [...(await readPdf(S('sadf-reporte.pdf'))).reports.values()][0];
  const C = (await readPdf(S('sadf-carta.pdf'))).pages[0], T = (await readPdf(S('sadf-texto.pdf'))).pages[0];
  assert.ok(T.textSheet, 'la hoja de texto se reconoce'); assert.ok(!C.textSheet, 'la carta no es hoja de texto');
  for (const f of ['aip.pdf', 'sup.pdf', 'be13-iac-carta.pdf', 'be13-sid-carta.pdf'].filter(x => fs.existsSync(S(x))))
    for (const p of (await readPdf(S(f))).pages.filter(p => p.kind === 'chart')) assert.ok(!p.textSheet, `${f} pág. ${p.num} es carta`);
  // carta y hoja de texto en el mismo casillero, la hoja primero: el encabezado se busca en la carta
  const F = E.compareReportChart(R, { pages: [T, C].map(p => ({ ...p, side: 'B' })), tables: [] });
  for (const k of ['AD ELEV', 'Altitud de transición', 'Variación magnética (año)']) assert.strictEqual(F.find(f => f.field === k).status, 'OK', k);
  // la hoja de texto en su casillero: los textos hallados ahí llevan su posición en esa hoja
  const F2 = E.compareReportChart(R, { pages: [C, { ...T, kind: 'other', side: 'T' }], tables: [] });
  const tx = F2.filter(f => f.field === 'Texto' && f.at);
  assert.ok(tx.length >= 10 && tx.every(f => f.at.side === 'T' && f.at.num === 1 && f.at.x > 0 && f.at.y > 0 && !f.pos));
  assert.ok(tx.some(f => f.status === 'REVISAR' && /numeración/.test(f.found)), 'la numeración distinta del texto de falla de comunicaciones está en la hoja de texto');
  // solo la hoja de texto: falta la carta (no se inventan diferencias del encabezado)
  const F3 = E.compareReportChart(R, { pages: [T], tables: [] });
  assert.strictEqual(F3.length, 1); assert.match(F3[0].note, /Solo está la hoja de texto/);
});

test('STAR B22: el tramo común MUGUL → VUPOL de las 6 transiciones se controla una vez y no da falsas diferencias', { skip: !fs.existsSync(S('b22-star-carta.pdf')) }, async () => {
  const pg = (await readPdf(S('b22-star-carta.pdf'))).pages.find(p => p.kind === 'chart');
  const t = [...(await readPdf(S('b22-star-arinc.pdf'))).tables.values()][0];
  const F = E.compareChartTable(pg, t, E.DEFAULTS);
  assert.deepStrictEqual(F.filter(f => f.status !== 'OK').map(f => `${f.ref} ${f.field}`), []);
  const mv = F.filter(f => f.ref === 'MUGUL → VUPOL');
  assert.deepStrictEqual(mv.map(f => f.field + ' ' + f.found).sort(), ['Curso magnético 054º', 'Distancia (NM) 6.1 NM']);
  assert.match(mv[0].note, /común a 6 transiciones/);
  // las radioayudas de inicio (SNT, NIN, DIL) se reconocen como rótulos y sus tramos se controlan
  for (const fx of ['SNT', 'NIN', 'DIL']) assert.strictEqual(F.filter(f => f.ref === `${fx} → MUGUL` && f.status === 'OK').length, 2, fx);
  // un error real se sigue viendo: 054º → 055º en la carta, y 101º → 110º en el tramo NIN → MUGUL
  const mut = (from, to) => ({ ...pg, runs: pg.runs.map(r => r.t === from ? { ...r, t: to, s: to } : r) });
  const d1 = E.compareChartTable(mut('054º', '055º'), t, E.DEFAULTS).filter(f => f.status !== 'OK');
  assert.ok(d1.some(f => f.ref === 'MUGUL → VUPOL' && f.field === 'Curso magnético' && f.status !== 'OK'), JSON.stringify(d1.map(f => f.ref)));
  const d2 = E.compareChartTable(mut('101º', '110º'), t, E.DEFAULTS).filter(f => f.status !== 'OK');
  assert.ok(d2.some(f => f.ref === 'NIN → MUGUL' && f.status === 'DIFERENCIA' && f.found === '110º'), JSON.stringify(d2.map(f => [f.ref, f.status, f.found])));
  // la diferencia M−T entre tramos no se controla: no tiene por qué ser la misma en todo el procedimiento
  const v = E.checkTable(t, { ...E.DEFAULTS, side: 'B' });
  assert.deepStrictEqual(v.filter(f => /Variación/.test(f.field)).map(f => f.ref), []);
  assert.deepStrictEqual(v.filter(f => f.status !== 'OK').map(f => `${f.ref} ${f.field}`), []);
});

test('Reporte vs tabla (SADF): tramos, esperas y altitudes contra la ARINC 424, con errores inyectados', { skip: !fs.existsSync(S('sadf-reporte.pdf')) || !fs.existsSync(S('sadf-tabla.pdf')) }, async () => {
  const R = [...(await readPdf(S('sadf-reporte.pdf'))).reports.values()][0], t = [...(await readPdf(S('sadf-tabla.pdf'))).tables.values()][0];
  const run = tt => E.compareReportTable(R, tt, { full: true, side: 'B' });
  const bad = F => F.filter(f => f.status !== 'OK').map(f => `${f.status} ${f.ref} ${f.field}`);
  // la ARINC real: solo las dos coordenadas copiadas (LANDA, DF423) y las esperas que la tabla no codifica
  const F = run(t);
  assert.deepStrictEqual(bad(F), ['DIFERENCIA LANDA Coordenadas (tabla)', 'DIFERENCIA DF423 Coordenadas (tabla)', 'REVISAR Espera LANDA Espera en la tabla', 'REVISAR Espera TENIL Espera en la tabla', 'REVISAR Espera SNT Espera en la tabla']);
  // la espera que la tabla no codifica marca la fila del fijo en la tabla (se ve qué tiene en su lugar) y dice qué hay
  for (const h of F.filter(f => f.field === 'Espera en la tabla')) { assert.ok(h.cells && h.cells.length && h.cells.every(c => c.box && c.tab === 'B'), h.ref); assert.match(h.found, /está en la tabla \(IF\) sin fila de espera/); }
  assert.ok(F.filter(f => f.field === 'Path terminator' && f.status === 'OK').length >= 25, 'los tramos del reporte están en la tabla');
  assert.ok(F.some(f => f.ref === 'SEMDI' && f.field === 'Altitud para la carta (azul)' && f.status === 'OK'));
  assert.ok(F.filter(f => f.status !== 'OK' && f.cells).every(f => f.cells.length), 'cada hallazgo con fila lleva su celda para el círculo');
  // sin opt.full (uso dentro de «Reporte vs carta») no cambia nada
  assert.ok(E.compareReportTable(R, t).every(f => ['Fijo', 'Coordenadas (tabla)'].includes(f.field)));
  // errores inyectados
  const mut = fn => { const rows = t.rows.map(r => ({ ...r })); fn(rows); return { ...t, rows }; };
  const at = (rows, seq, fix) => rows.find(r => r.seq === seq && r.fix === fix);
  assert.ok(bad(run(mut(rows => { at(rows, '50', 'DF510').pt = 'DF'; }))).includes('DIFERENCIA TENIL · UGSOR → DF510 Path terminator'));
  assert.ok(bad(run(mut(rows => { rows.splice(rows.indexOf(at(rows, '40', 'UGSOR')), 1); }))).some(x => /^NO ENCONTRADO VURID · VUBUS → UGSOR Tramo$|^NO ENCONTRADO TENIL · VUBUS → UGSOR Tramo$/.test(x)));
  const a1 = bad(run(mut(rows => { for (const r of rows) if (r.fix === 'SEMDI') r.alt = '+3000'; })));
  assert.ok(a1.includes('DIFERENCIA SEMDI ARINC vs altitud mínima') && a1.includes('REVISAR SEMDI Altitud para la carta (azul)'), a1.join(' | '));
  const h = bad(run(mut(rows => { rows.push({ ...at(rows, '10', 'LANDA'), seq: '80', pt: 'HM', turn: 'R', alt: '5000', speed: '-230', dist: '4.0', crsM: '173' }); })));
  assert.ok(h.includes('DIFERENCIA Espera LANDA Viraje') && h.includes('DIFERENCIA Espera LANDA Velocidad de la espera') && !h.some(x => /LANDA (Altitud de la espera|Distancia|Rumbo)/.test(x)), h.join(' | '));
});

test('Reporte vs tabla: distancia de la tabla con las coordenadas del reporte (el curso lo manda la ARINC), y el reporte desempata carta vs tabla', { skip: !fs.existsSync(S('sadf-reporte.pdf')) || !fs.existsSync(S('sadf-tabla.pdf')) }, async () => {
  const R = [...(await readPdf(S('sadf-reporte.pdf'))).reports.values()][0], t = [...(await readPdf(S('sadf-tabla.pdf'))).tables.values()][0];
  const run = tt => E.compareReportTable(R, tt, { full: true, side: 'C' });
  const legs = run(t).filter(f => /^(Distancia \(NM\)|Curso verdadero \(°\))$/.test(f.field));
  // la ARINC real: todas las distancias coinciden con el reporte (aunque LANDA y DF423 tengan la coordenada copiada)
  assert.ok(legs.length >= 12 && legs.every(f => f.status === 'OK' && f.field === 'Distancia (NM)'), legs.filter(f => f.status !== 'OK').map(f => f.ref + ' ' + f.field).join(' | '));
  // distancia cambiada en la tabla: la marca el reporte; curso cambiado en un tramo recto: lo marca la propia tabla
  const rows = t.rows.map(r => ({ ...r })), r = rows.find(x => x.fix === 'ORUPA' && x.dist === '50.7'); r.dist = '51.7'; r.crsT = '356.6';
  const bad = run({ ...t, rows }).filter(f => f.status !== 'OK' && /Distancia|Curso/.test(f.field));
  assert.deepStrictEqual(bad.map(f => `${f.status} ${f.ref} ${f.field}`), ['DIFERENCIA TENIL → ORUPA Distancia (NM)']);
  assert.ok(E.checkTable({ ...t, rows }, { ...E.DEFAULTS, side: 'C' }).some(f => f.ref === 'TENIL → ORUPA' && f.field === 'Curso verdadero (°)' && f.status === 'DIFERENCIA'));
  assert.ok(bad.every(f => f.cells && f.cells.length && f.side === 'C'));
  // desempate: carta vs tabla en distancia → la nota dice cuál corregir; la consistencia de la misma celda se omite
  const fsx = (rtStatus) => [
    { kind: 'Carta vs tabla', ref: 'TENIL → ORUPA', field: 'Distancia (NM)', expected: '50.7 NM', found: '57.0 NM', status: 'DIFERENCIA', note: '' },
    { kind: 'Reporte vs tabla', ref: 'TENIL → ORUPA', field: 'Distancia (NM)', expected: '50.72 (coord. del reporte)', found: '50.7', status: rtStatus },
    { kind: 'Consistencia', ref: 'TENIL → ORUPA', field: 'Distancia (NM)', expected: '50.7', found: '0.00 (calc.)', status: 'DIFERENCIA' },
    { kind: 'Consistencia', ref: 'ORUPA → VUBUS', field: 'Distancia (NM)', expected: '29.6', found: '29.63 (calc.)', status: 'OK' }];
  const okT = E.arbitrate(fsx('OK')), badT = E.arbitrate(fsx('DIFERENCIA'));
  assert.match(okT[0].note, /corregir la carta/); assert.match(badT[0].note, /revisar la tabla/);
  assert.strictEqual(okT.filter(f => f.kind === 'Consistencia').length, 1, 'la consistencia de la celda que ya controló el reporte se omite; las demás quedan');
  // quién corrige cada hallazgo (filtro Carta / Tabla)
  assert.strictEqual(okT[0].who, 'carta'); assert.strictEqual(badT[0].who, 'tabla');
  assert.ok(okT.filter(f => f.kind !== 'Carta vs tabla').every(f => f.who === 'tabla'));
  assert.strictEqual(E.whoOf({ kind: 'Reporte vs carta', field: 'Cota en la carta' }), 'carta');
  assert.strictEqual(E.whoOf({ kind: 'Carta vs tabla', field: 'Fijo' }), 'ambos', 'sin desempate del reporte va a los dos');
  assert.strictEqual(E.whoOf({ kind: 'Reporte vs carta', field: 'Altitud del fijo (ARINC)', note: 'El reporte marca la altitud para la carta y la ARINC 424 no la codifica: definir cuál vale' }), 'ambos');
});

test('checklist sin reporte o entre versiones: sin S automática y observaciones con los nombres de cada lado', () => {
  const items = [{ num: '1', text: 'Identificación OACI.', rep: '' }, { num: '2', text: 'Cursos y distancias.', rep: '' }, { num: '3', text: 'PLANTA: Nombre de los fijos o WPT.', rep: '' }];
  const fs = [
    { n: 1, kind: 'Reporte vs carta', ref: 'Encabezado', field: 'Indicador OACI', expected: 'SADF', found: 'SADF', status: 'OK' },
    { n: 2, kind: 'Carta vs tabla', ref: 'MUGUL → VUPOL', field: 'Curso magnético', expected: '054º', found: '055º', status: 'DIFERENCIA' },
    { n: 3, kind: 'Tabla vs tabla', ref: 'Seq 20 · DF423', field: 'Coordenadas', expected: 'S 1', found: 'S 2', status: 'DIFERENCIA' }];
  const a = E.checklistFill(items, fs, null, {}), b = E.checklistFill(items, fs, null, { noS: true });
  assert.strictEqual(a.items[0].st, 'S'); assert.strictEqual(b.items[0].st, '', 'sin reporte no pone S');
  assert.strictEqual(b.items[1].st, 'N'); assert.match(b.items[1].obs[0], /tabla «054º», carta «055º»/); assert.match(b.items[1].acts[0], /según la tabla/);
  assert.strictEqual(b.items[2].st, 'N'); assert.match(b.items[2].obs[0], /tabla A «S 1», tabla B «S 2»/);
});

// Corre las tres comparaciones como la página en «Reporte - carta - tabla» (sin consistencia interna)
async function trio(rep, carta, tabla) {
  const o = { ...E.DEFAULTS }, R = [...(await readPdf(S(rep))).reports.values()][0];
  const D = carta ? await readPdf(S(carta)) : null, tabs = [...(await readPdf(S(tabla))).tables.values()];
  const chart = D && D.pages.find(p => p.kind === 'chart' && !p.textSheet);
  if (!chart) return tabs.flatMap(t => E.compareReportTable(R, t, { ...o, full: true, side: 'C' }));
  let fs_ = E.compareReportChart(R, { pages: [chart].concat(D.pages.filter(x => x !== chart)), tables: tabs }, o).filter(f => f.kind !== 'Reporte vs tabla');
  for (const t of tabs) fs_.push(...E.compareReportTable(R, t, { ...o, full: true, side: 'C' }).filter(f => f.field !== 'ARINC vs altitud mínima'), ...E.compareChartTable(chart, t, o));
  return E.arbitrate(fs_);
}
const notOk = fs => fs.filter(f => f.status && f.status !== 'OK').map(f => `${f.status} ${f.kind} | ${f.ref} | ${f.field}`);

test('SID RNP RWY 31 (SABE): tramo CA con «N/A», nombres de país en curva y texto al que le falta la altitud', { skip: !['be31-sid-reporte.pdf', 'be31-sid-carta.pdf', 'be31-sid-tabla.pdf'].every(f => fs.existsSync(S(f))) }, async () => {
  const fs_ = await trio('be31-sid-reporte.pdf', 'be31-sid-carta.pdf', 'be31-sid-tabla.pdf');
  // solo lo real: la carta (español) no dice «MNM 2500 ft» después de BE310, el reporte da TF para BE311 → NEPIS y la tabla DF;
  // el bloque de comunicaciones del reporte es una imagen
  assert.deepStrictEqual(notOk(fs_).sort(), [
    'DIFERENCIA Reporte vs carta | 13. Departure Procedure or SID text | Texto',
    'DIFERENCIA Reporte vs tabla | NEPIS · BE311 → NEPIS | Path terminator',
    'REVISAR Reporte vs carta | Comunicaciones | Bloque de comunicaciones'].sort());
  assert.match(fs_.find(f => f.field === 'Texto' && f.status === 'DIFERENCIA').found, /^falta «MNM 2500 FT» después de «HASTA BE ?310»$/);
  // el tramo CA inicial (Fix Ident «N/A») está en las 4 transiciones y su altitud (+700) en la carta
  assert.strictEqual(fs_.filter(f => f.field === 'Path terminator' && f.expected === 'CA' && f.status === 'OK').length, 4);
  assert.ok(!fs_.some(f => f.ref === 'N/A' || /^(BLICA|NTINA|IENTA)$/.test(f.ref)));
  assert.ok(fs_.some(f => f.kind === 'Carta vs tabla' && f.field === 'Altitud' && f.expected === '+700' && f.status === 'OK'));
});

test('ILS Z RWY 13 CAT II (SABE): reporte vs tabla sin diferencias y par curso/distancia corrido de la frustrada', { skip: !['be13-iac-reporte.pdf', 'be13-iac-carta.pdf', 'be13-iac-tabla.pdf'].every(f => fs.existsSync(S(f))) }, async () => {
  assert.deepStrictEqual(notOk(await trio('be13-iac-reporte.pdf', null, 'be13-iac-tabla.pdf')), []);
  const fs_ = await trio('be13-iac-reporte.pdf', 'be13-iac-carta.pdf', 'be13-iac-tabla.pdf');
  // 044º / 5.0 de BE813 → BE814 está unos 30 pt al costado del tramo: se acepta el par con los dos valores
  for (const fld of ['Curso magnético', 'Distancia (NM)']) assert.strictEqual(fs_.find(f => f.kind === 'Carta vs tabla' && f.ref === 'BE813 → BE814' && f.field === fld).status, 'OK', fld);
  assert.ok(!fs_.some(f => /^(AIRES|FAP)$/.test(f.ref)), 'AIRES (de BUENOS AIRES) y FAP no son fijos');
  assert.ok(!fs_.some(f => f.status === 'DIFERENCIA' || f.status === 'NO ENCONTRADO'), notOk(fs_).join(' / '));
});

// dónde está, en el reporte, el dato de referencia de cada hallazgo (para mostrarlo junto a la carta y la tabla)
const repText = (R, b) => R.lines.filter(l => l.page === b.num).flatMap(l => l.items).filter(i => i.y >= b.y && i.y <= b.y + b.h + 2 && i.x >= b.x - 1 && i.x <= b.x + b.w).map(i => i.s.trim()).join(' ');
test('reporte: cada hallazgo se ubica en el renglón del reporte que tiene su dato', { skip: !['be31-sid-reporte.pdf', 'be31-sid-carta.pdf', 'be31-sid-tabla.pdf', 'sadf-reporte.pdf', 'sadf-carta.pdf', 'sadf-tabla.pdf'].every(f => fs.existsSync(S(f))) }, async () => {
  // SID: el TF de BE311 → NEPIS sale de la cabecera del tramo #4 (no de la #3, que también nombra NEPIS y BE311)
  let R = [...(await readPdf(S('be31-sid-reporte.pdf'))).reports.values()][0], F = E.locateInReport(R, await trio('be31-sid-reporte.pdf', 'be31-sid-carta.pdf', 'be31-sid-tabla.pdf'));
  const pt = F.find(f => f.field === 'Path terminator' && f.status === 'DIFERENCIA');
  assert.strictEqual(pt.rep.length, 1); assert.match(repText(R, pt.rep[0]), /NEPIS - TF #4 \(BE311 - NEPIS\)/);
  // el bloque de comunicaciones es una imagen: se marca el título de la sección
  const cm = F.find(f => f.field === 'Bloque de comunicaciones');
  assert.ok(cm.rep[0].sec); assert.match(repText(R, cm.rep[0]), /Communication/);
  // texto al que le falta «MNM 2500 FT»: el renglón del texto del reporte que lo dice
  assert.match(repText(R, F.find(f => f.field === 'Texto' && f.status === 'DIFERENCIA').rep[0]), /HASTA BE ?310 MNM 2500/i);
  // STAR SADF: cota redondeada (369,72 → 370'), coordenadas (el renglón del fijo), espera (un recuadro por fijo, en la sección Holding)
  R = [...(await readPdf(S('sadf-reporte.pdf'))).reports.values()][0]; F = E.locateInReport(R, await trio('sadf-reporte.pdf', 'sadf-carta.pdf', 'sadf-tabla.pdf'));
  assert.match(repText(R, F.find(f => f.ref === "Obstáculo 370'").rep[0]), /^369,72 ft MSL$/);
  const co = F.find(f => f.ref === 'LANDA' && f.field === 'Coordenadas (tabla)');
  assert.match(repText(R, co.rep[0]), /^LANDA .*S 33º54'29,00" W 058º34'31,00"$/);
  const es = F.filter(f => f.field === 'Espera en la tabla');
  assert.deepStrictEqual(es.map(f => repText(R, f.rep[0])), ['LANDA', 'TENIL', 'SNT']);
  assert.ok(es.every(f => f.rep.every(b => b.num === 7)), 'las esperas están en la página 7 (19. Holding), no en la tabla de fijos');
  // tramo calculado desde las coordenadas del reporte: el renglón de cada fijo
  const lg = F.find(f => f.ref === 'VURID → ORUPA' && f.field === 'Distancia (NM)');
  assert.deepStrictEqual(lg.rep.map(b => repText(R, b).split(' ')[0]), ['VURID', 'ORUPA']);
  // controles de cartografía (escala, grilla) no tienen dato en el reporte
  assert.ok(!F.find(f => f.ref === 'Escala').rep);
  // cobertura: todo hallazgo «Reporte vs …» que no es de cartografía queda ubicado
  const sinUbicar = F.filter(f => /^Reporte/.test(f.kind) && !f.rep && f.extra == null && !/^(Escala|Grilla|DEC MAG|Unidades|Círculo 10 NM|Georreferencia)$/.test(f.ref));
  assert.deepStrictEqual(sinUbicar.map(f => `${f.ref} | ${f.field}`), []);
});

test('NDB RWY 31 (SABE): esperas con datos dentro del óvalo, fijos rotulados por DME, NDB de una letra y 28. Segments contra coordenadas', { skip: !['be31-iac-reporte.pdf', 'be31-iac-carta.pdf'].every(f => fs.existsSync(S(f))) }, async () => {
  const R = [...(await readPdf(S('be31-iac-reporte.pdf'))).reports.values()][0], D = await readPdf(S('be31-iac-carta.pdf'));
  const chart = D.pages.find(p => p.kind === 'chart' && !p.textSheet);
  const F = E.compareReportChart(R, { pages: [chart], tables: [] }, { ...E.DEFAULTS });
  const st = (ref, field) => (F.find(f => f.ref === ref && f.field === field) || {}).status;
  // esperas: la MHA, la velocidad, el tiempo y los rumbos están dentro del óvalo, no junto al rótulo del fijo
  for (const h of ['UVLIN', 'POTNI']) for (const fld of F.filter(f => f.ref === 'Espera ' + h).map(f => f.field)) assert.strictEqual(st('Espera ' + h, fld), 'OK', h + ' ' + fld);
  assert.ok(F.filter(f => f.ref === 'Espera UVLIN').length >= 3);
  // la MHA de EVLES en la tabla de esperas del reporte (5000) no es la de la carta (3000): diferencia real del reporte
  assert.strictEqual(st('Espera EVLES', 'Altitud mínima (MHA)'), 'DIFERENCIA');
  // fijos sin nombre en la carta: rotulados «Dxx.x FDO»; la altitud del FAF y la MDA del MAPt en el perfil
  assert.ok(!F.some(f => /^BE0\d\d$/.test(f.ref) && f.status === 'NO ENCONTRADO'));
  for (const id of ['BE004', 'BE005', 'BE006', 'BE056']) assert.strictEqual(st(id, 'Fijo en la carta'), 'OK', id);
  assert.strictEqual(st('BE001', 'Fijo en la carta'), 'REVISAR'); // D11.1 en la carta, 11.0485 NM en el reporte
  // NDB «N»: ident de una letra, coordenadas, frecuencia en kHz y rótulo del círculo de 10 NM
  assert.strictEqual(st('N', 'Coordenadas en la carta'), 'OK');
  assert.strictEqual(F.find(f => f.ref === 'N' && f.field === 'Frecuencia').found, '375 kHz');
  assert.strictEqual(st('Círculo 10 NM', 'Rótulo del círculo de 10 NM'), 'OK');
  assert.strictEqual(st('Grilla', 'Grilla LAT/LONG'), 'OK');
  // 28. Segments: UVLIN → BE006 copia el curso de POTNI (315,18º) y POTNI → BE006 no coincide con sus coordenadas (313,8º, como la carta)
  assert.strictEqual(st('Tramo UVLIN→BE006', 'Curso del tramo (reporte)'), 'DIFERENCIA');
  assert.strictEqual(st('Tramo POTNI→BE006', 'Curso del tramo (reporte)'), 'REVISAR');
  assert.ok(!F.some(f => f.ref === 'Tramo UVLIN→BE006' && f.field === 'Curso magnético del tramo')); // el 314º inclinado es de otro tramo
  assert.match(F.find(f => f.ref === 'Tramo POTNI→BE006' && f.field === 'Curso magnético del tramo').note, /la carta coincide con el rumbo calculado/);
  assert.ok(!F.some(f => f.ref.startsWith('Tramo BE') && f.status !== 'OK'));
  // obstáculo 164 una sola vez (está en dos segmentos) y 802,17 ft → 802' (433,07 → 433' muestra que la carta redondea normal)
  assert.strictEqual(F.filter(f => f.ref === "Obstáculo 802'").length, 1);
  assert.strictEqual(st("Obstáculo 433'", 'Cota en la carta'), 'OK');
  // el más alto de la carta (aquí 4641, 872,80 ft → 873') va siempre hacia arriba; si 164 fuera el más alto, 803' sería correcto
  assert.match(F.find(f => f.ref === "Obstáculo 802'").note, /no es el más alto de la carta, que es 873'/);
  const R2 = { ...R, highest: { ...R.highest, elev: 802.17, label: null } };
  const F2 = E.compareReportChart(R2, { pages: [chart], tables: [] }, { ...E.DEFAULTS });
  const o164 = F2.find(f => f.ref === "Obstáculo 803'");
  assert.strictEqual(o164 && o164.status, 'OK');
  assert.ok(!F2.some(f => f.ref === "Obstáculo 802'"));
  // todo lo que no es OK, cerrado
  assert.deepStrictEqual(notOk(F).sort(), [
    'DIFERENCIA Reporte vs carta | 15. Missed Approach Instruction | Texto',
    "DIFERENCIA Reporte vs carta | Obstáculo 802' | Cota en la carta",
    'DIFERENCIA Reporte vs carta | Espera EVLES | Altitud mínima (MHA)',
    'DIFERENCIA Reporte vs carta | Tramo UVLIN→BE006 | Curso del tramo (reporte)',
    'REVISAR Reporte vs carta | BE001 | Fijo en la carta',
    'REVISAR Reporte vs carta | Comunicaciones | Bloque de comunicaciones',
    'REVISAR Reporte vs carta | EVLES | Altitud mínima del fijo',
    'REVISAR Reporte vs carta | Tramo POTNI→BE006 | Curso del tramo (reporte)',
    'REVISAR Reporte vs carta | Tramo POTNI→BE006 | Curso magnético del tramo'].sort());
  // y cada hallazgo del reporte se ubica en su renglón
  E.locateInReport(R, F);
  const sinUbicar = F.filter(f => !f.rep && !/^(Escala|Grilla|DEC MAG|Unidades|Círculo 10 NM|Georreferencia)$/.test(f.ref));
  assert.deepStrictEqual(sinUbicar.map(f => `${f.ref} | ${f.field}`), []);
});

test('ILS X RWY 13 (SABE): tramos del umbral sin rótulo y perfil (distancia al umbral y curso)', { skip: !['be13x-iac-reporte.pdf', 'be13x-iac-carta.pdf', 'be13x-iac-tabla.pdf'].every(f => fs.existsSync(S(f))) }, async () => {
  const fs_ = await trio('be13x-iac-reporte.pdf', 'be13x-iac-carta.pdf', 'be13x-iac-tabla.pdf');
  // solo quedan el bloque de comunicaciones (imagen) y el obstáculo 410,1 ft, que esta carta no muestra
  assert.deepStrictEqual(notOk(fs_).sort(), [
    "REVISAR Reporte vs carta | Obstáculo 410' | Cota en la carta",
    'REVISAR Reporte vs carta | Comunicaciones | Bloque de comunicaciones'].sort());
  const ok = (ref, field) => assert.strictEqual((fs_.find(f => f.kind === 'Carta vs tabla' && f.ref === ref && f.field === field) || {}).status, 'OK', ref + ' ' + field);
  // RW13 no tiene rótulo: se ubica con la grilla y las coordenadas de la tabla, y sus tramos toman los rótulos de la planta
  for (const ref of ['PAKEG → RW13', 'RW13 → BE813', 'BE813 → BE814']) { ok(ref, 'Curso magnético'); ok(ref, 'Distancia (NM)'); }
  // perfil: fila «TO THR 13 (NM)» y cursos dibujados
  ok('LOLOD → RW13 (perfil)', 'Distancia al umbral (perfil)'); ok('PAKEG → RW13 (perfil)', 'Distancia al umbral (perfil)');
  ok('LOLOD → PAKEG (perfil)', 'Curso en el perfil'); ok('PAKEG → RW13 (perfil)', 'Curso en el perfil');
  // un valor del perfil cambiado se detecta
  const D = await readPdf(S('be13x-iac-carta.pdf')), chart = D.pages.find(p => p.kind === 'chart'), t = [...(await readPdf(S('be13x-iac-tabla.pdf'))).tables.values()][0];
  const row = chart.runs.find(r => /^TOTHR13/.test(r.t)), cell = chart.runs.find(r => r.t === '5.1' && Math.abs(r.y - row.y) < 2.5);
  const crs = chart.runs.filter(r => r.t === '134º' && r.y > 400 && r.y < row.y).sort((a, b) => b.x - a.x)[0];
  const pg2 = { ...chart, runs: chart.runs.map(r => r === cell ? { ...r, s: '5.2', t: '5.2' } : r === crs ? { ...r, s: '135º', t: '135º' } : r) };
  const F2 = E.compareChartTable(pg2, t, E.DEFAULTS);
  assert.strictEqual(F2.find(f => f.ref === 'PAKEG → RW13 (perfil)' && f.field === 'Distancia al umbral (perfil)').status, 'DIFERENCIA');
  assert.strictEqual(F2.find(f => f.ref === 'PAKEG → RW13 (perfil)' && f.field === 'Curso en el perfil').status, 'DIFERENCIA');
});

test('ARINC 424 en el trío: todo aviso de la ARINC marca su celda en la tabla', { skip: !['sadf-reporte.pdf', 'sadf-carta.pdf', 'sadf-tabla.pdf'].every(f => fs.existsSync(S(f))) }, async () => {
  const F = await trio('sadf-reporte.pdf', 'sadf-carta.pdf', 'sadf-tabla.pdf');
  const ar = F.filter(f => /ARINC/.test(f.field) || f.field === 'Espera en la tabla');
  assert.ok(ar.length >= 5, 'hay controles decididos por la ARINC');
  assert.deepStrictEqual(ar.filter(f => !(f.cells || []).some(c => c.box)).map(f => `${f.ref} | ${f.field}`), []);
});

// STAR RNP RWY 23 (SADF, DF23): carta horizontal con el encabezado girado a la derecha y hoja de texto con «1)» tabulado
const DF23 = ['df23-reporte', 'df23-carta', 'df23-texto'].map(n => S(n + '.pdf'));
test('STAR DF23: encabezado girado a la derecha, numeración tabulada y renglón cortado en otro lugar', { skip: !DF23.every(f => fs.existsSync(f)) }, async () => {
  const [rep, carta, texto] = await Promise.all(DF23.map(readPdf));
  const R = [...rep.reports.values()][0], C = carta.pages.find(p => p.kind === 'chart');
  const F = E.compareReportChart(R, { pages: [C, { ...texto.pages[0], kind: 'other', side: 'T' }], tables: [] });
  // «TRANS ALT 10000'» está en el encabezado girado a la derecha; el «TA» inclinado sobre una ruta no es el rótulo
  const ta = F.find(f => f.field === 'Altitud de transición');
  assert.strictEqual(ta.status, 'OK'); assert.ok(ta.pos.x > C.W * 0.8, 'la marca va al encabezado de la derecha');
  // el reporte corta «… join ILRAR IAF» / «HLDG until being cleared by ATC.»; la carta, después de HLDG: es el mismo texto
  const hl = F.find(f => f.field === 'Texto' && /^HLDG until/.test(f.expected));
  assert.strictEqual(hl.status, 'OK'); assert.match(hl.note, /cortado en otro lugar/);
  // en la hoja de texto «1)» va separado por una tabulación: REVISAR (no «falta 1»); y el reporte repite «1)» donde la hoja dice «2)»
  const num = F.filter(f => f.field === 'Texto' && /^\d\)/.test(f.expected));
  assert.strictEqual(num.length, 4);
  assert.ok(num.every(f => f.status === 'REVISAR' && /numeración/.test(f.found)), num.map(f => f.found).join(' | '));
  assert.strictEqual(num.filter(f => /«2\)» en vez de «1\)»/.test(f.found)).length, 1);
  assert.ok(!F.some(f => f.field === 'Texto' && (f.status === 'DIFERENCIA' || f.status === 'NO ENCONTRADO')));
});

test('tabla ARINC repartida (un PDF por hoja u hoja sin nombre): se compara como una sola tabla', { skip: !['be13x-iac-reporte.pdf', 'be13x-iac-tabla.pdf'].every(f => fs.existsSync(S(f))) }, async () => {
  const R = [...(await readPdf(S('be13x-iac-reporte.pdf'))).reports.values()][0], D = await readPdf(S('be13x-iac-tabla.pdf'));
  const whole = [...D.tables.values()][0], cmp = ts => ts.flatMap(t => E.compareReportTable(R, t, { ...E.DEFAULTS, full: true, side: 'C' }));
  const part = (n, extra = {}) => [...E.collectTables([{ ...D.pages[n - 1], ...extra }]).values()][0];
  const same = (ts, msg) => { assert.strictEqual(ts.length, 1, msg); assert.deepStrictEqual(ts[0].rows.map(r => r.seq + r.fix), whole.rows.map(r => r.seq + r.fix), msg); assert.deepStrictEqual(notOk(cmp(ts)), notOk(cmp([whole])), msg); };
  // sin unir, a cada parte le «faltan» los fijos de la otra
  assert.ok(cmp([part(1), part(2)]).filter(f => f.field === 'Fijo' && f.found === '—').length > 5);
  same(E.joinTables([part(1), part(2)]), 'un PDF por hoja');
  same(E.joinTables([part(2), part(1)]), 'cargados al revés');
  same([...E.collectTables([D.pages[0], { ...D.pages[1], proc: '' }]).values()], 'hoja 2 sin nombre');
  // no se tocan las tablas originales, y dos copias de la misma tabla no se suman
  const a = part(1), n = a.rows.length; E.joinTables([a, part(2)]); assert.strictEqual(a.rows.length, n);
  assert.strictEqual(E.joinTables([whole, { ...whole }]).length, 2);
  // un fijo que de verdad falta en todas las hojas se sigue avisando
  const [t] = E.joinTables([part(1), part(2)]), sin = { ...t, rows: t.rows.filter(r => r.fix !== 'PAKEG') };
  assert.ok(cmp([sin]).some(f => f.ref === 'PAKEG' && f.field === 'Fijo' && f.status === 'REVISAR'));
});

test('IAC RNP RWY 35 (SADP): tramo con viraje, espera con el nombre partido, WD en curva y mapa girado', { skip: !['dp35-iac-reporte.pdf', 'dp35-iac-carta.pdf', 'dp35-iac-tabla.pdf'].every(f => fs.existsSync(S(f))) }, async () => {
  const fs_ = await trio('dp35-iac-reporte.pdf', 'dp35-iac-carta.pdf', 'dp35-iac-tabla.pdf');
  const one = (kind, ref, field) => { const r = fs_.filter(f => f.kind === kind && f.ref === ref && f.field === field); assert.strictEqual(r.length, 1, `${kind} | ${ref} | ${field}: ${r.length}`); return r[0]; };
  // DP900 → DP902 empieza con un viraje: los rótulos están en la recta que llega a DP902 (7.6 bien, 175º donde la ARINC da 167º)
  assert.strictEqual(one('Carta vs tabla', 'DP900 → DP902', 'Distancia (NM)').status, 'OK');
  const c = one('Carta vs tabla', 'DP900 → DP902', 'Curso magnético');
  assert.deepStrictEqual([c.status, c.expected, c.found, !!c.pos], ['DIFERENCIA', '167º', '175º', true]);
  assert.strictEqual(one('Carta vs tabla', 'DP902 → GETMO', 'Curso magnético').status, 'OK');
  assert.ok(!fs_.some(f => f.kind !== 'Carta vs tabla' && /DP900/.test(f.ref) && /^Curso/.test(f.field)), 'el curso lo manda la ARINC');
  // «GETM O» en el reporte: la espera se controla (viraje R en el reporte, L en la ARINC; 230 y 210 kt en el mismo reporte)
  const v = one('Reporte vs tabla', 'Espera GETMO', 'Viraje'); assert.deepStrictEqual([v.status, v.expected, v.found, v.whoTxt], ['DIFERENCIA', 'R', 'L', 'reporte o tabla']);
  assert.strictEqual(one('Reporte vs tabla', 'Espera GETMO', 'Velocidad de la espera').status, 'OK');
  const k = one('Reporte vs carta', 'Espera GETMO', 'Consistencia del reporte'); assert.deepStrictEqual([k.status, k.whoTxt], ['REVISAR', 'reporte']);
  for (const h of ['OGRID', 'GETMO']) assert.strictEqual(one('Reporte vs carta', 'Espera ' + h, 'Distancia WD').status, 'OK', h);
  // 5.94 NM con un SDF en el medio (1.6 + 4.4) no es una diferencia; la escala coincide con la grilla girada
  assert.ok(!fs_.some(f => f.ref === 'Tramo TIGSA→RW35' && f.field === 'Distancia del tramo' && f.status !== 'OK'));
  assert.strictEqual(one('Reporte vs carta', 'Escala', 'Escala gráfica vs grilla').status, 'OK');
});

/* Obstáculos: XML AIXM y KMZ de FPDAM. Archivos sintéticos, armados acá: los reales no se versionan (traen el nombre del usuario). */
const OBS = [ // nombre, lat, lon, elevación (m), precisión (m)
  ['T-1', -34.60, -58.60, 100, 1], ['T-2', -34.70, -58.50, 150, 0.5], ['T-2 bis', -34.700009, -58.50, 20, 0.5], ['T-3 ñ', -34.65, -58.40, 60, null]];
const xmlOf = (l, pre = 'aixm:') => `<?xml version="1.0"?><root xmlns:aixm="http://www.aixm.aero/schema/5.1">` + l.map(([n, la, lo, m, a], i) => `<${pre}VerticalStructure gml:id="v${i}"><${pre}timeSlice><${pre}VerticalStructureTimeSlice gml:id="t${i}"><${pre}name>${n.replace('ñ', '&#241;')}</${pre}name><${pre}part><${pre}VerticalStructurePart gml:id="p${i}"><${pre}horizontalProjection_location><${pre}ElevatedPoint srsName="urn:ogc:def:crs:EPSG::4326"><gml:pos>${la} ${lo}</gml:pos><${pre}elevation uom="M">${m}</${pre}elevation>${a == null ? '' : `<${pre}verticalAccuracy uom="M">${a}</${pre}verticalAccuracy>`}</${pre}ElevatedPoint></${pre}horizontalProjection_location></${pre}VerticalStructurePart></${pre}part></${pre}VerticalStructureTimeSlice></${pre}timeSlice></${pre}VerticalStructure>`).join('\n') + '</root>';
const readXml = (t, step = 97) => { const r = E.obstacleXmlReader(); for (let i = 0; i < t.length; i += step) r.push(t.slice(i, i + step)); return r.end(); };
const pmk = (n, la, lo, m, d) => `<Placemark><name>${n}</name><description><![CDATA[${d || 'OTHER 10 ft'}]]></description><Point><altitudeMode>absolute</altitudeMode><coordinates>\n ${lo},${la},${m}\n</coordinates></Point></Placemark>`;
const kmlOf = (l, ctrl, proc = 'RNP RWY 35') => `<kml><Document><name>x</name><Folder><name>${proc}</name>` + ctrl.map(([ph, leg, i, d]) => `<Folder><name>${ph}</name><Folder><name>${leg}</name><Folder><name>Controlling obstacle</name>${pmk('Point', ...l[i].slice(1, 4), d)}<Placemark><name>Area</name><LineString><coordinates>1,2,3</coordinates></LineString></Placemark></Folder></Folder></Folder>`).join('') + `</Folder><Folder><name>Obstacles</name>${l.map(o => `<Folder><name>${o[0]} OTHER</name>${pmk(o[0] + ' OTHER', ...o.slice(1, 4))}</Folder>`).join('')}</Folder></Document></kml>`;
const FTm = 1 / 0.3048;
const repOb = (i, seg, over = {}) => { const [n, lat, lon, m, a] = OBS[i], name = seg.split(' - ')[0].toUpperCase(); return { seg, name, leg: 'TF', obst: n.replace(' ', ''), dtm: false, coord: { lat, lon, txt: 'x' }, elev: Math.round((m + (a || 0)) * FTm * 100) / 100, variant: '', page: 1, ...over }; };
const FIX = [['AAAAA', -34.5, -58.7], ['BBBBB', -34.8, -58.7], ['CCCCC', -34.8, -58.3], ['DDDDD', -34.5, -58.3], ['EEEEE', -34.66, -58.56]].map(([ident, lat, lon]) => ({ ident, coord: { lat, lon } }));
const repOf = obstacles => ({ proc: 'RNP RWY 35', procBase: 'RNP RWY 35', fixes: FIX, obstacles, sections: [] });
const xy = (lat, lon) => ({ x: 210 + (lon + 58.5) * Math.cos(34.65 * Math.PI / 180) * 540, y: 300 - (lat + 34.65) * 540 });
const lab = (s, p, dx = 6, dy = -6, h = 5.1) => ({ s, t: s.replace(/\s+/g, ''), x: p.x + dx, y: p.y + dy, ang: 0, h, len: s.length * 4, x0: p.x + dx - s.length * 2, y0: p.y + dy });
const chartOf = labels => ({ num: 1, W: 420, H: 600, kind: 'chart', runs: FIX.map(f => lab(f.ident, xy(f.coord.lat, f.coord.lon), 0, 0, 7)).concat(labels) });
const obFail = l => l.filter(f => f.status !== 'OK').map(f => [f.status, f.field, f.ref]);

test('obstáculos: el XML se lee por partes (cualquier corte) y el KMZ da la base y los determinantes de cada tramo', () => {
  for (const step of [1, 97, 1e6]) {
    const d = readXml(xmlOf(OBS), step);
    assert.deepStrictEqual([d.db.length, d.total, d.skipped], [4, 4, 0], 'corte ' + step);
    assert.strictEqual(d.db[3].name, 'T-3 ñ');
    assert.ok(Math.abs(d.db[0].ft - 100 * FTm) < 1e-6 && Math.abs(d.db[0].acc - FTm) < 1e-6 && d.db[3].acc === 0);
  }
  assert.strictEqual(readXml(xmlOf(OBS, '')).db.length, 4, 'sin prefijo');
  assert.strictEqual(readXml(xmlOf([OBS[0]]).replace(/<gml:pos>[^<]*<\/gml:pos>/, '')).skipped, 1);
  assert.strictEqual(readXml('<html><body>otra cosa</body></html>').db.length, 0);
  const k = E.parseObstacleKml(kmlOf(OBS, [['Initial', 'AAAAA-BBBBB', 0], ['Missed Approach', 'CCCCC-DDDDD', 1, 'Terrain 12 ft']]));
  assert.strictEqual(k.db.length, 4); assert.strictEqual(k.db[0].name, 'T-1');
  assert.deepStrictEqual(k.ctrl.map(c => [c.proc, c.phase, c.leg, c.terrain]), [['RNP RWY 35', 'INITIAL', 'AAAAA-BBBBB', false], ['RNP RWY 35', 'MISSED APPROACH', 'CCCCC-DDDDD', true]]);
});

test('obstáculos: reporte contra XML y KMZ (posición, elevación con la precisión, determinantes)', () => {
  const xml = readXml(xmlOf(OBS)), kml = E.parseObstacleKml(kmlOf(OBS, [['Initial', 'AAAAA-BBBBB', 0], ['Final', 'BBBBB-CCCCC', 1]]));
  const rows = () => [repOb(0, 'Initial - TF'), repOb(1, 'Final - TF')], cmp = (R, l) => E.compareObstacles(R, null, E.mergeObstacles(l));
  for (const l of [[xml, kml], [xml], [kml]]) { const r = cmp(repOf(rows()), l); assert.deepStrictEqual(obFail(r), []); assert.ok(r.length >= 2); }
  // T-2 bis está a 1 m de T-2: se elige por número y elevación, no por el más cercano
  // elevación cambiada, elevación sin la precisión, posición corrida, obstáculo que no está
  const ch = (over, l = [xml]) => obFail(cmp(repOf([{ ...repOb(0, 'Initial - TF'), ...over }]), l));
  assert.deepStrictEqual(ch({ elev: 341.37 }), [['DIFERENCIA', 'Elevación del obstáculo', 'Obstáculo T-1']]);
  assert.deepStrictEqual(ch({ elev: 328.08 }), [['REVISAR', 'Elevación del obstáculo', 'Obstáculo T-1']]);
  assert.deepStrictEqual(ch({ elev: 341.37 }, [E.parseObstacleKml(kmlOf(OBS, []))]), [['DIFERENCIA', 'Elevación del obstáculo', 'Obstáculo T-1']]);
  assert.deepStrictEqual(ch({ coord: { lat: -34.601, lon: -58.60, txt: 'x' } }), [['DIFERENCIA', 'Posición del obstáculo', 'Obstáculo T-1']]);
  assert.deepStrictEqual(ch({ obst: 'Z-9' }), [['REVISAR', 'Posición del obstáculo', 'Obstáculo Z-9']]);
  assert.deepStrictEqual(ch({ obst: 'Z-9', coord: { lat: -33, lon: -58, txt: 'x' } }), [['NO ENCONTRADO', 'Obstáculo en la base', 'Obstáculo Z-9']]);
  // el terreno (DTM) no está en la base: no es un error
  assert.deepStrictEqual(ch({ obst: 'DTM', dtm: true, coord: { lat: -34.62, lon: -58.6, txt: 'x' } }), []);
  // determinante del KMZ que falta en el reporte, y al revés
  assert.deepStrictEqual(obFail(cmp(repOf([repOb(0, 'Initial - TF')]), [xml, kml])), [['NO ENCONTRADO', 'Obstáculo determinante', 'Determinante BBBBB-CCCCC']]);
  assert.deepStrictEqual(obFail(cmp(repOf(rows().concat(repOb(3, 'Final - TF'))), [xml, kml])), [['REVISAR', 'Obstáculo determinante', 'Obstáculos determinantes']]);
  // KMZ de otra pista: un solo aviso, sin comparar tramos
  const otra = E.parseObstacleKml(kmlOf(OBS, [['Initial', 'AAAAA-BBBBB', 0]], 'RNP RWY 17'));
  assert.deepStrictEqual(obFail(cmp(repOf(rows()), [xml, otra])), [['REVISAR', 'Procedimiento del KMZ', 'Obstáculos determinantes']]);
  // LNAV y Baro VNAV: cada KMZ contra su tabla del reporte
  const baro = E.parseObstacleKml(kmlOf(OBS, [['Final', 'BBBBB-CCCCC', 3]], 'RNP RWY 35_BaroVNAV'));
  const two = [repOb(0, 'Initial - TF', { variant: 'LNAV' }), repOb(1, 'Final - TF', { variant: 'LNAV' }), repOb(3, 'Final - TF', { variant: 'BARO VNAV' })];
  assert.deepStrictEqual(obFail(cmp(repOf(two), [xml, kml, baro])), []);
});

test('obstáculos: cotas de la carta contra la base (valor y lugar)', () => {
  const xml = readXml(xmlOf(OBS)), O = E.mergeObstacles([xml]), at = i => xy(OBS[i][1], OBS[i][2]);
  const cmp = (labels, R = repOf([]), prev) => E.compareObstacles(R, chartOf(labels), O, prev);
  const v = ['331\'', '494\'', null, '197\'']; // elevación + precisión, redondeada
  const good = cmp([lab(v[0], at(0)), lab(v[1], at(1)), lab(v[3] + ' GND', at(3), 14), lab("3000'", at(0), 20, 20), lab("400'", at(1), 60, 60)]);
  assert.deepStrictEqual(good.map(f => [f.status, f.ref]), [['OK', "Obstáculo 331'"], ['OK', "Obstáculo 494'"], ['OK', "Obstáculo 197'"]]);
  assert.ok(good.every(f => f.pos && f.kind === 'Obstáculos vs carta'));
  assert.deepStrictEqual(obFail(cmp([lab("332'", at(0))])), [['DIFERENCIA', 'Cota contra la base', "Obstáculo 332'"]]); // mal redondeada
  assert.deepStrictEqual(obFail(cmp([lab("256'", at(0))])), [['REVISAR', 'Cota contra la base', "Obstáculo 256'"]]);
  assert.match(cmp([lab(v[0], at(0), 22, 10)])[0].note, /NM del rótulo/); // valor bien, lugar corrido
  assert.strictEqual(cmp([lab(v[0], at(0), 22, 10)])[0].status, 'REVISAR');
  // terreno del reporte: vale como referencia aunque no esté en la base
  assert.deepStrictEqual(obFail(cmp([lab("125'", xy(-34.6, -58.4))], repOf([{ ...repOb(0, 'Final - TF'), obst: 'DTM', dtm: true, elev: 124.67, coord: { lat: -34.6, lon: -58.4, txt: 'x' } }]))), []);
  // el más alto redondea siempre hacia arriba y su cota puede estar más lejos (lleva flecha)
  const T = readXml(xmlOf([['T-9', -34.70, -58.50, 243.5, 1]])), R = { ...repOf([]), highest: { elev: 802.17, label: 803 } };
  assert.deepStrictEqual(obFail(E.compareObstacles(R, chartOf([lab("803'", xy(-34.70, -58.50), 18, 12)]), E.mergeObstacles([T]))), []);
  // lo que ya marcó reporte vs carta no se repite: se agrega a su nota
  const l = lab("332'", at(0)), prev = [{ field: 'Cota en la carta', status: 'DIFERENCIA', pos: { x: l.x, y: l.y }, note: 'n' }];
  assert.strictEqual(cmp([l], repOf([]), prev).length, 0); assert.match(prev[0].note, /^n · Base de obstáculos: .*T-1/s);
});

test('obstáculos: el reporte de la RWY 35 trae las tablas LNAV y Baro VNAV, y la cota pegada a otro texto se reconoce', { skip: !fs.existsSync(S('dp35-iac-reporte.pdf')) }, async () => {
  const D = await readPdf(S('dp35-iac-reporte.pdf')), R = [...D.reports.values()][0], n = v => R.obstacles.filter(o => o.variant === v).length;
  assert.deepStrictEqual([n('LNAV'), n('BARO VNAV')], [10, 10]);
  if (!fs.existsSync(S('dp35-iac-carta.pdf'))) return;
  const pg = (await readPdf(S('dp35-iac-carta.pdf'))).pages.find(p => p.kind === 'chart');
  const c = E.compareReportChart(R, { pages: [pg], tables: [] }, E.DEFAULTS).filter(f => f.field === 'Cota en la carta'), st = v => (c.find(f => f.ref === `Obstáculo ${v}'`) || {}).status;
  // de Baro VNAV llevan cota la final y el primer tramo de la frustrada (225', RW35-DP900); el segundo no (253', DP900-DP902). De LNAV, todos (719')
  assert.deepStrictEqual([st(561), st(225), st(253), st(719), st(131)], ['OK', 'REVISAR', undefined, 'REVISAR', undefined]); // 131' es de la VSS: no lleva cota
  assert.deepStrictEqual(R.obstacles.filter(o => o.variant === 'BARO VNAV' && !o.optional).map(o => o.elev), [216.54, 224.74]);
  assert.ok(R.obstacles.every(o => o.variant !== 'LNAV' || !!o.optional === /VSS/.test(o.seg)));
});

test('ubicación por fijos: el mapa no se inclina con la longitud', () => {
  const G = E.georef(chartOf([]), FIX); assert.strictEqual(G.src, 'fijos');
  for (const [la, lo] of [[-34.5, -58.7], [-34.8, -58.3], [-34.55, -58.35]]) { const a = G({ lat: la, lon: lo }), b = xy(la, lo); assert.ok(Math.hypot(a.x - b.x, a.y - b.y) < 0.5, JSON.stringify([a, b])); }
});

/* STAR RWY 17 y SID RWY 35 (SAEZ): primer juego completo con XML y KMZ de los dos tipos */
const grid = (sk, pts) => { // rótulos de una grilla girada: [texto, lat|null, lon|null, x o y conocida]
  const g = 0.045, k = 420, c = Math.cos(34.65 * Math.PI / 180), f = (la, lo) => { const U = k * c * (lo + 58.5) + 220, V = -k * (la + 34.65) + 220; return { x: (U - g * V) / (1 + g * g), y: (V + g * U) / (1 + g * g) }; };
  return { f, runs: pts.map(([t, la, lo]) => lab(t, f(la, lo), 0, 0, 4)).concat(sk ? [sk] : []) };
};
test('ubicación por la grilla girada: sin ningún paralelo ni meridiano repetido en los dos bordes, y con un rótulo mal leído', () => {
  const G4 = [["34º20'", -34.2, -58.8], ["34º40'", -34.3, -58.1]].map(([t], i) => [t, i ? -34 - 40 / 60 : -34 - 20 / 60, i ? -58.05 : -58.95]);
  const pts = G4.concat([["58º50'", -34.2, -58 - 50 / 60], ["58º20'", -35.05, -58 - 20 / 60]]), { f, runs } = grid(null, pts);
  const pg = { num: 1, W: 460, H: 460, kind: 'chart', runs: runs.concat(FIX.map(x => lab(x.ident, f(x.coord.lat, x.coord.lon), 0, 0, 7))) };
  const G = E.georef(pg, FIX); assert.strictEqual(G.src, 'grilla');
  for (const [la, lo] of [[-34.3, -58.9], [-35, -58.1], [-34.65, -58.5]]) { const a = G({ lat: la, lon: lo }), b = f(la, lo); assert.ok(Math.hypot(a.x - b.x, a.y - b.y) < 0.5, JSON.stringify([a, b])); }
  // un rótulo corrido 60 pt: no se ajusta la grilla con él, se usan los fijos
  const bad = { ...pg, runs: pg.runs.concat(lab("34º50'", f(-34 - 50 / 60, -58.95), 0, 60, 4)) };
  assert.notStrictEqual((E.georef(bad, FIX) || {}).src, 'grilla');
});

const EZ = ['ez17-star-reporte.pdf', 'ez17-star-carta.pdf', 'ez17-star-tabla.pdf', 'ez17-star-texto.pdf'].map(S), EZS = ['ez35-sid-reporte.pdf', 'ez35-sid-carta.pdf', 'ez35-sid-tabla.pdf'].map(S);
test('STAR RWY 17 (SAEZ): rótulos encimados, espera con FL, WD en curva, «En carta / En otra hoja» y obstáculos fuera del mapa', { skip: !EZ.every(f => fs.existsSync(f)) }, async () => {
  const [R0, C, T, X] = await Promise.all(EZ.map(f => readPdf(f))), R = [...R0.reports.values()][0];
  const pg = C.pages.find(p => p.kind === 'chart'), rc = E.compareReportChart(R, { pages: C.pages.concat(X.pages.map(p => ({ ...p, textSheet: true }))), tables: [...T.tables.values()] }, E.DEFAULTS);
  const one = (ref, field) => { const r = rc.filter(f => f.ref === ref && f.field === field); assert.strictEqual(r.length, 1, `${ref} | ${field}: ${r.length}`); return r[0]; };
  assert.ok(pg.runs.some(r => r.t === 'GAXAV') && pg.runs.some(r => r.t === 'SAP39'), '«GAXAV» y un «SAP 39» tapado son dos rótulos');
  for (const h of ['ASADA', 'GAXAV', 'KABUN', 'TENIL']) assert.strictEqual(one('Espera ' + h, 'Distancia WD').status, 'OK', h);
  // el reporte se contradice: FL130 en 19. Holding, 7000 ft en 18. Controlling Obstacles y en la carta. Un solo aviso
  const k = one('Espera KABUN', 'Altitud mínima (MHA)'); assert.deepStrictEqual([k.status, k.expected, k.found], ['DIFERENCIA', 'MHA FL130', "MHA7000'"]); assert.match(k.note, /se contradice/);
  assert.strictEqual(E.arbitrate([k])[0].whoTxt, 'reporte', 'el error está en el reporte, no en la carta');
  assert.doesNotMatch(one("Obstáculo 597'", 'Cota en la carta').note, /00'/, 'un rótulo de la grilla no es una cota');
  assert.ok(!rc.some(f => f.ref === 'Espera KABUN' && f.field === 'Consistencia del reporte'));
  const v = one('Espera ASADA', 'Velocidad máxima'); assert.deepStrictEqual([v.status, v.expected], ['DIFERENCIA', 'MAX 220 KT']);
  assert.ok(!rc.some(f => f.field === 'Texto en otra página' || /^EN (CARTA|OTRA HOJA)$/.test(f.expected)));
  assert.ok(rc.filter(f => f.ref === 'Cambios (Remarks)').every(f => f.status === 'OK'), '«Change:» y «Changes:» son el mismo rótulo');
  assert.deepStrictEqual(rc.filter(f => f.field === 'Cota en la carta' && f.status !== 'OK' && f.extra == null).map(f => f.ref), ["Obstáculo 597'"]);
  assert.deepStrictEqual(rc.filter(f => f.extra != null).map(f => f.extra).sort(), [295, 548], 'cotas que no están en el reporte');
  const tap = one('Obstáculos bajo un recuadro', 'Cota en la carta'); assert.deepStrictEqual([tap.status, tap.found], ['OK', "271'"]); assert.match(tap.note, /de GAXAV, MULIL, VURID/);
  assert.strictEqual(one('Obstáculos fuera del mapa', 'Cota en la carta').found, "630', 515', 266'");
  // «-FL 160» del reporte = «-FL160» de la ARINC; con otro signo es una diferencia
  const t = [...T.tables.values()][0], az = tb => E.compareReportTable(R, tb, { ...E.DEFAULTS, full: true, side: 'C' }).filter(f => f.ref === 'ASADA' && f.field === 'Altitud para la carta (azul)').map(f => f.status);
  assert.deepStrictEqual(az(t), ['OK']);
  assert.deepStrictEqual(az({ ...t, rows: t.rows.map(r => r.fix === 'ASADA' ? { ...r, alt: '+FL160' } : r) }), ['DIFERENCIA']);
});

test('SID RWY 35 (SAEZ): todo coincide salvo el bloque de comunicaciones, que en el reporte es una imagen', { skip: !EZS.every(f => fs.existsSync(f)) }, async () => {
  const fs_ = await trio('ez35-sid-reporte.pdf', 'ez35-sid-carta.pdf', 'ez35-sid-tabla.pdf');
  assert.deepStrictEqual(fs_.filter(f => f.status !== 'OK').map(f => f.ref), ['Comunicaciones']);
});

test('obstáculos: KMZ reales de una STAR y una SID, con sus determinantes por tramo y transición', { skip: !['ez17-star', 'ez35-sid'].every(n => ['.kmz', '-reporte.pdf', '-carta.pdf'].every(x => fs.existsSync(S(n + x)))) }, async () => {
  for (const [n, ctrl, bad] of [['ez17-star', 24, [['DIFERENCIA', 'Cota contra la base', "Obstáculo 295'"]]], ['ez35-sid', 16, []]]) {
    const zip = await require('jszip').loadAsync(fs.readFileSync(S(n + '.kmz'))), O = E.parseObstacleKml(await zip.file(/\.kml$/i)[0].async('string'));
    assert.deepStrictEqual([O.db.length, O.ctrl.length], [4865, ctrl], n);
    const R = [...(await readPdf(S(n + '-reporte.pdf'))).reports.values()][0], pg = (await readPdf(S(n + '-carta.pdf'))).pages.find(p => p.kind === 'chart');
    const f = E.locateInReport(R, E.compareObstacles(R, pg, E.mergeObstacles([O]))); assert.deepStrictEqual(obFail(f), bad, n);
    // el 295' no está en el reporte: no se señala el renglón de otro obstáculo con un nombre parecido
    for (const x of f.filter(x => x.kind === 'Obstáculos vs carta')) assert.strictEqual(!!x.rep, R.obstacles.some(o => Math.round(o.elev) === parseInt(x.found, 10)) || (R.highest && R.highest.label === parseInt(x.found, 10)), n + ' ' + x.ref);
  }
});

test('SID RNP RWY 17 (SADP): los cursos los manda la ARINC, no las coordenadas del reporte', { skip: !['dp17-sid-reporte.pdf', 'dp17-sid-carta.pdf', 'dp17-sid-tabla.pdf'].every(f => fs.existsSync(S(f))) }, async () => {
  const fs_ = await trio('dp17-sid-reporte.pdf', 'dp17-sid-carta.pdf', 'dp17-sid-tabla.pdf');
  // tramos CF que salen de ASDAR (se sobrevuela): el curso no es el rumbo entre los dos fijos
  assert.ok(!fs_.some(f => /^Reporte/.test(f.kind) && /^Curso/.test(f.field)), 'ningún curso controlado con el reporte');
  for (const x of ['NEPIS', 'URINO', 'ATOVO', 'BIVAM']) for (const c of ['Curso magnético', 'Distancia (NM)'])
    assert.deepStrictEqual(fs_.filter(f => f.kind === 'Carta vs tabla' && f.ref === 'ASDAR → ' + x && f.field === c).map(f => f.status), ['OK'], x + ' ' + c);
  assert.ok(!fs_.some(f => f.ref === 'JORGE'), '«AEROPARQUE JORGE NEWBERY» no es un fijo');
  // Elev 131 ft en el reporte y 133 ft en la carta: los dos números están en la carta, en renglones distintos
  const t = fs_.find(f => f.field === 'Texto' && /^Árboles, Elev 131 ft, a 251 m/.test(f.expected));
  assert.deepStrictEqual([t.status, t.found], ['DIFERENCIA', '«133» en vez de «131»']);
  assert.strictEqual(fs_.find(f => f.field === 'Texto' && /^Árboles, Elev 131 ft, a 618 m/.test(f.expected)).status, 'OK');
  // el reporte no trae ASDAR → BIVAM en «21. Controlling Obstacles»
  assert.strictEqual(fs_.find(f => f.kind === 'Reporte vs tabla' && f.field === 'Tramo' && /BIVAM/.test(f.ref)).whoTxt, 'reporte o tabla');
  // la consistencia de la ARINC tampoco los marca, salvo un curso que ningún viraje explica; en la carta, un curso cambiado sigue saliendo
  const D = await readPdf(S('dp17-sid-tabla.pdf')), T = [...D.tables.values()][0], o = { ...E.DEFAULTS, side: 'C' };
  const cur = tt => E.checkTable(tt, o).filter(f => /^Curso/.test(f.field) && f.status !== 'OK').map(f => f.ref);
  assert.deepStrictEqual(cur(T), []);
  assert.deepStrictEqual(cur({ ...T, rows: T.rows.map(r => r.fix === 'ATOVO' ? { ...r, crsT: '314.1' } : r) }), ['ASDAR → ATOVO']);
  assert.deepStrictEqual(cur({ ...T, rows: T.rows.map(r => r.fix === 'ATOVO' ? { ...r, crsM: '341' } : r) }), ['ASDAR → ATOVO']); // 344 → 341: no cierra con el verdadero
  assert.deepStrictEqual(cur({ ...T, rows: T.rows.map(r => r.fix === 'DF238' ? { ...r, crsT: '045.3' } : r) }), ['DF237 → DF238']);
  const pg = clone((await readPdf(S('dp17-sid-carta.pdf'))).pages.find(p => p.kind === 'chart' && !p.textSheet)); setRun(pg, '344º', '340º', 'ATOVO');
  assert.strictEqual(E.compareChartTable(pg, T, E.DEFAULTS).find(f => f.ref === 'ASDAR → ATOVO' && f.field === 'Curso magnético').status, 'DIFERENCIA');
});

test('obstáculos: determinante del KMZ fuera del área de protección de su propio tramo', { skip: !['.kmz', '-reporte.pdf', '-carta.pdf'].every(x => fs.existsSync(S('dp17-sid' + x))) }, async () => {
  const zip = await require('jszip').loadAsync(fs.readFileSync(S('dp17-sid.kmz'))), O = E.parseObstacleKml(await zip.file(/\.kml$/i)[0].async('string'));
  assert.ok(O.ctrl.filter(c => !c.msa).every(c => c.area.length === 3));
  const R = [...(await readPdf(S('dp17-sid-reporte.pdf'))).reports.values()][0], pg = (await readPdf(S('dp17-sid-carta.pdf'))).pages.find(p => p.kind === 'chart');
  const f = E.arbitrate(E.locateInReport(R, E.compareObstacles(R, pg, E.mergeObstacles([O])))).filter(x => x.kind === 'Obstáculos vs reporte' && x.status !== 'OK');
  assert.deepStrictEqual(f.map(x => x.ref.replace('Determinante ', '')).sort(), ['ASDAR-ATOVO', 'ASDAR-BIVAM', 'ASDAR-DF237', 'ASDAR-NEPIS', 'ASDAR-URINO', 'DF237-DF238', 'PAL-ASDAR']);
  assert.ok(f.every(x => x.status === 'DIFERENCIA' && x.whoTxt === 'KMZ' && /km del área/.test(x.note)));
  const p = f.find(x => /PAL-ASDAR/.test(x.ref)); assert.ok(/^reporte: 57 · 731,63 ft$/.test(p.found) && /a 20,\d km/.test(p.note) && p.rep, p.found + ' ' + p.note);
  const b = f.find(x => /BIVAM/.test(x.ref)); assert.ok(b.found === '—' && !b.rep && /El reporte no trae el determinante de este tramo/.test(b.note), 'no se señala un renglón cualquiera');
});

test('obstáculos: el área del tramo se lee aunque venga después del determinante, y el borde tiene margen', () => {
  const box = (a, b, c, d) => `<Folder><name>Protection Areas</name><Placemark><name>Primary Area</name><Polygon><outerBoundaryIs><LinearRing><coordinates>${[[a, b], [c, b], [c, d], [a, d], [a, b]].map(p => p.join(',') + ',0').join(' ')}</coordinates></LinearRing></outerBoundaryIs></Polygon></Placemark></Folder>`;
  const [, lat, lon] = OBS[0], R = repOf([repOb(0, 'Initial - TF')]);
  const go = area => { const k = E.parseObstacleKml(kmlOf(OBS, [['Initial', 'AAAAA-BBBBB', 0]]).replace('</Folder></Folder></Folder></Folder><Folder><name>Obstacles', '</Folder>' + area + '</Folder></Folder></Folder><Folder><name>Obstacles')); assert.strictEqual(k.ctrl[0].area.length, 1); return E.compareObstacles(R, chartOf([]), E.mergeObstacles([k])).find(f => /^Determinante/.test(f.ref)).status; };
  assert.strictEqual(go(box(lon - 0.1, lat - 0.1, lon + 0.1, lat + 0.1)), 'OK');
  assert.strictEqual(go(box(lon + 0.003, lat - 0.1, lon + 0.1, lat + 0.1)), 'OK'); // a unos 270 m del borde
  assert.strictEqual(go(box(lon + 0.05, lat - 0.1, lon + 0.1, lat + 0.1)), 'DIFERENCIA');
});

test('recuadros «fuera de escala»: el rectángulo sale del dibujo y los determinantes tapados no se reclaman', { skip: !['dp17-sid-carta.pdf', 'ez17-star-carta.pdf', 'ez17-star-reporte.pdf', 'ez17-star.kmz'].every(f => fs.existsSync(S(f))) }, async () => {
  const box = pg => pg.insets.map(b => [b.x0, b.y0, b.x1, b.y1].map(Math.round).join(',')).sort();
  const ch = async f => (await readPdf(S(f))).pages.find(p => p.kind === 'chart' && !p.textSheet);
  assert.deepStrictEqual(box(await ch('dp17-sid-carta.pdf')), ['211,108,279,150', '334,217,394,275', '53,318,110,394']);
  const pg = await ch('ez17-star-carta.pdf'); assert.deepStrictEqual(box(pg), ['260,291,382,394', '33,177,105,248', '399,154,487,258', '88,327,181,394']);
  const zip = await require('jszip').loadAsync(fs.readFileSync(S('ez17-star.kmz'))), O = E.mergeObstacles([E.parseObstacleKml(await zip.file(/\.kml$/i)[0].async('string'))]);
  const R = [...(await readPdf(S('ez17-star-reporte.pdf'))).reports.values()][0], f = E.compareObstacles(R, pg, O).find(x => x.ref === 'Determinantes que la carta no muestra');
  assert.strictEqual(f.status, 'OK');
  assert.match(f.note, /4674 CArga3 1019 \(MULIL-GAXAV\): bajo el recuadro/); assert.match(f.note, /2469 base 3345 \(TENIL-PANOB\): fuera del marco/);
});

test('recuadros «fuera de escala»: una cota dibujada adentro se compara por valor, no por posición', () => {
  const kml = E.parseObstacleKml(kmlOf(OBS, [['Initial', 'AAAAA-BBBBB', 0]])), xml = readXml(xmlOf(OBS)), a = xy(FIX[0].coord.lat, FIX[0].coord.lon), v = Math.round((OBS[0][3] + (OBS[0][4] || 0)) * FTm);
  const R = repOf([repOb(0, 'Initial - TF', { legRef: { from: 'AAAAA', to: 'BBBBB' } })]);
  const go = (n, insets) => { const pg = chartOf([lab(n + "'", a, 25, 25)]); pg.insets = insets; return E.compareObstacles(R, pg, E.mergeObstacles([xml, kml])).find(f => f.ref === `Obstáculo ${n}'`); };
  const ins = [{ x0: a.x - 60, x1: a.x + 60, y0: a.y - 60, y1: a.y + 60 }];
  const ok = go(v, ins); assert.strictEqual(ok.status, 'OK'); assert.match(ok.note, /se compara el valor, no el lugar/);
  const no = go(v + 40, ins); assert.strictEqual(no.status, 'REVISAR'); assert.match(no.note, /ningún determinante de esos tramos/);
  const sin = go(v, []); assert.ok(!sin || !/recuadro/.test(sin.note));
});

test('cotas: el pico distingue el obstáculo de la altitud y del punto de terreno', { skip: !['dp17-sid-carta.pdf', 'dp17-sid-reporte.pdf', 'df23-carta.pdf', 'b22-star-carta.pdf'].every(f => fs.existsSync(S(f))) }, async () => {
  const ch = async f => (await readPdf(S(f))).pages.find(p => p.kind === 'chart' && !p.textSheet);
  const pk = pg => E.elevMarks(pg).filter(l => l.peak && !l.alt).map(l => l.s).sort();
  assert.deepStrictEqual(pk(await ch('df23-carta.pdf')), ["226'", "236'", "253'", "308'", "716'"], 'las cotas con punto (125, 82, 79…) son de terreno');
  assert.ok(pk(await ch('b22-star-carta.pdf')).includes("353'"), 'cota que el PDF entrega pegada a otro rótulo');
  const pg = await ch('dp17-sid-carta.pdf'), R = [...(await readPdf(S('dp17-sid-reporte.pdf'))).reports.values()][0];
  assert.deepStrictEqual(pk(pg), ["131'", "272'", "358'", "431'", "463'", "596'", "732'", "739'", "751'"]);
  const go = runs => E.compareReportChart(R, { pages: [{ ...pg, runs, items: pg.items.filter(i => i.s !== "463'") }], tables: [] }).find(f => f.ref === "Obstáculo 463'");
  const r = pg.runs.find(x => x.t === "463'"), rest = pg.runs.filter(x => x !== r);
  // «463'SAR 01»: el PDF junta la cota con el rótulo de al lado
  const w = r.len / 5, len = w * 11, ok = go(rest.concat({ ...r, s: "463'SAR 01", t: "463'SAR01", len, x: r.x0 + len / 2 }));
  assert.deepStrictEqual([ok.status, ok.found], ['OK', "463'"]); assert.ok(ok.pos);
  // sin la cota no se ofrece la altitud 4000' en su lugar, y se avisa que el pico está
  const no = go(rest); assert.strictEqual(no.status, 'REVISAR'); assert.doesNotMatch(no.note, /4000/);
});

const have3 = n => ['reporte', 'carta', 'tabla'].every(k => fs.existsSync(S(`${n}-${k}.pdf`)));
const trio3 = async n => {
  const D = {}; for (const k of ['reporte', 'carta', 'tabla']) D[k] = await readPdf(S(`${n}-${k}.pdf`));
  const R = [...D.reporte.reports.values()][0], pg = D.carta.pages.find(p => p.kind === 'chart' && !p.textSheet);
  return { R, pg, F: E.compareReportChart(R, { pages: [pg], tables: [...D.tabla.tables.values()] }) };
};

test('SID RWY 17 SS (SADP): cota pegada a un espacio aéreo, y rótulos de fijo sobre otro punto', { skip: !have3('dp17ss-sid') }, async () => {
  const { pg, F } = await trio3('dp17ss-sid'), one = (r, f) => F.find(x => x.ref === r && x.field === f);
  assert.ok(pg.runs.some(r => r.t === "463'SAR01"), 'el PDF entrega la cota pegada');
  assert.strictEqual(one("Obstáculo 463'", 'Cota en la carta').status, 'OK');
  const o = one("Obstáculo 431'", 'Cota en la carta'); assert.strictEqual(o.status, 'REVISAR'); assert.match(o.note, /no hay cota en esa posición/);
  // «ESLIGDF238» son dos rótulos; DF238 está escrito junto a ESLIG, y en su punto dice DF239
  assert.strictEqual(one('ESLIG', 'Fijo en la carta').status, 'OK');
  const a = one('DF238', 'Rótulo sobre su punto'), b = one('DF239', 'Rótulo sobre su punto');
  assert.deepStrictEqual([a.status, b.status], ['DIFERENCIA', 'DIFERENCIA']);
  assert.match(a.found, /junto a la posición de ESLIG/); assert.match(a.note, /la carta dice «DF239»/); assert.match(b.found, /junto a la posición de DF238/);
  assert.strictEqual(F.filter(x => x.field === 'Rótulo sobre su punto').length, 2);
  // el rótulo mal puesto no arrastra a los tramos
  assert.ok(!F.some(x => /^Tramo /.test(x.ref) && x.status !== 'OK'));
});

test('SID RWY 35 NN (SADP): el título de la carta no es el texto del procedimiento', { skip: !have3('dp35nn-sid') }, async () => {
  const { R, F } = await trio3('dp35nn-sid');
  assert.strictEqual(R.desig, 'URINO 1K - NEPIS 1K - ATOVO 1K - BIVAM 1K - KUKEN 1K', 'el reporte lo parte en dos renglones');
  const d = F.find(f => f.field === 'Designadores'); assert.deepStrictEqual([d.status, d.found], ['OK', 'URINO1K - NEPIS1K - ATOVO1K - BIVAM1K - KUKEN1K']);
  const T = F.filter(f => /^13\./.test(f.ref) && f.status !== 'OK');
  assert.deepStrictEqual(T.map(f => f.found), ['sobra «RNP» después de «SID»', '«GRADIENTE MINIMO» en vez de «PENDIENTE MINIMA»', 'sobra «RNP» después de «SID»']);
  assert.ok(T.every(f => f.status === 'DIFERENCIA' && f.pos && f.pos.y > 400), 'se marcan en el bloque de texto, no en el título');
  assert.ok(T[2].pos.y > T[0].pos.y, 'español e inglés: cada uno con su renglón');
});

test('cotas de más: las que no están en el reporte se avisan (las que el revisor marcó «borrar»)', { skip: !have3('dp35nn-sid') || !fs.existsSync(S('dp35nn-sid.kmz')) }, async () => {
  const { R, pg } = await trio3('dp35nn-sid'), F = E.locateInReport(R, E.arbitrate(E.compareReportChart(R, { pages: [pg], tables: [] }))), X = () => F.filter(f => f.extra != null);
  // 249, 272, 299, 322, 433, 571 y 739 llevan el comentario «borrar» en el PDF
  assert.deepStrictEqual(X().map(f => f.extra).sort((a, b) => a - b), [95, 249, 269, 272, 299, 322, 433, 571, 739]);
  assert.ok(X().every(f => f.status === 'REVISAR' && f.who === 'carta' && f.pos && /borrarla de la carta/.test(f.note) && !f.rep));
  // con el KMZ: 269' es el determinante de ASDAR-NEPIS, que falta en el reporte
  const zip = await require('jszip').loadAsync(fs.readFileSync(S('dp35nn-sid.kmz'))), O = E.mergeObstacles([E.parseObstacleKml(await zip.file(/\.kml$/i)[0].async('string'))]);
  const B = E.compareObstacles(R, pg, O, F), k = X().find(f => f.extra === 269);
  assert.match(k.note, /ASDAR-NEPIS en el KMZ y falta en el reporte: no borrarla/); assert.strictEqual(k.whoTxt, 'reporte');
  assert.strictEqual(X().filter(f => f.whoTxt === 'reporte').length, 1);
  assert.ok(!B.some(f => f.field === 'Cota contra la base' && f.status !== 'OK'), 'la misma cota no se repite en dos filas');
});

test('comentarios del revisor: se leen del PDF y se controla si la versión siguiente los corrigió', async () => {
  const { V1, V2, notePdf, BASE } = require('./note-pdf.js'), rd = async b => (await E.readDocument(await pdfjs.getDocument({ data: new Uint8Array(b), isEvalSupported: false, verbosity: 0 }).promise, 'sid')).pages[0];
  const a = await rd(V1), b = await rd(V2);
  assert.strictEqual(a.notes.length, 7, 'la respuesta no es un comentario aparte'); assert.ok(!/Persona Revisora/.test(JSON.stringify(a.notes)), 'el autor no se guarda');
  const st = L => Object.fromEntries(L.map(f => [f.ref, `${f.status} ${f.found}`]));
  assert.deepStrictEqual(st(E.compareNotes([a], [b])), {
    ALFAS: 'REVISAR lo marcado sigue igual', // «borrar» con una respuesta que dice que no: lo decide una persona
    "299'": "DIFERENCIA sigue: 299'", "433'": 'OK ya no está', "413'": "OK 431'", "571'": 'OK ya no está', 'Marca sin texto debajo': 'DIFERENCIA no aparece', "322'": 'REVISAR lo marcado sigue igual' });
  // la hoja nueva está corrida: el círculo va donde está la cota ahora
  const p = E.compareNotes([a], [b]).find(f => f.ref === "299'").pos, r = b.runs.find(q => q.t === "299'"); assert.ok(Math.hypot(p.x - r.x, p.y - r.y) < 3);
  // la propia carta comentada: lista de lo que hay que corregir
  const own = E.compareNotes([a], [a]); assert.strictEqual(own.filter(f => f.status === 'DIFERENCIA').length, 5); assert.ok(own.every(f => f.status !== 'OK'));
  // otra hoja: no se da nada por corregido
  const z = await rd(notePdf(BASE.map(([s, x, y, h], i) => [s, 595 - x, 60 + (y * 7 + i * 131) % 700, h])));
  assert.ok(E.compareNotes([a], [z]).every(f => f.status === 'REVISAR' && f.found === 'sin controlar'));
});

test('comentarios del revisor: qué se puede controlar solo y qué queda para revisar', () => {
  const ask = (text, o = {}) => { const a = E.readAsk({ type: 'Highlight', under: [{ s: "413'", t: "413'" }], replies: [], text, ...o }); return a.op + (a.v ? ' ' + a.v : ''); };
  for (const t of ['borrar', 'Borrar cota 413', 'ELIMINARLA', 'no va', 'sacar esta cota']) assert.strictEqual(ask(t), 'del', t);
  for (const t of ["va 431'", "431'", "debe decir 431'", "dice 413' debe decir 431'", "cambiar 413' por 431'"]) assert.strictEqual(ask(t), "new 431'", t);
  for (const t of ['No borrar', 'borrar el pico', 'va más arriba', 'mover a la derecha', 'corregir', 'sacar, no está en el reporte', 'es un error', '']) assert.strictEqual(ask(t), 'free', t);
  assert.strictEqual(ask('', { type: 'StrikeOut' }), 'del'); assert.strictEqual(ask("falta 431'", { type: 'Text', under: [] }), "add 431'"); assert.strictEqual(ask('agregar nota', { under: [] }), 'free');
  assert.strictEqual(ask('borrar', { replies: ['no, dejarla'] }), 'free');
});

test('comentarios del revisor: lo borrado como texto que se sigue viendo no está corregido', () => {
  const img = (w, h, on) => { const d = new Uint8ClampedArray(w * h * 4).fill(255); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (on(x, y)) d.set([0, 0, 0, 255], (y * w + x) * 4); return { data: d, w, h }; };
  const g = (x, y) => (x > 4 && x < 9) || (y === 6 && x > 10 && x < 28), a = img(40, 14, g);
  assert.strictEqual(E.inkKept(a, img(56, 30, (x, y) => g(x - 11, y - 6)), 8), 1, 'corrido unos píxeles');
  assert.ok(E.inkKept(a, img(56, 30, (x, y) => y === 14), 8) < 0.5, 'solo queda una línea del fondo');
  assert.strictEqual(E.inkKept(img(40, 14, () => false), img(56, 30, () => false), 8), null);
  assert.strictEqual(E.inkStill({ status: 'OK', found: 'ya no está' }).status, 'DIFERENCIA');
});

test('comentarios del revisor en la SID RWY 35: van en la fila de la cota que sobra, y avisa si quedó el pico', { skip: !have3('dp35nn-sid') }, async () => {
  const { R, pg } = await trio3('dp35nn-sid'), cmp = p => E.arbitrate(E.compareReportChart(R, { pages: [p], tables: [] }));
  assert.deepStrictEqual(pg.notes.map(n => `${n.text} ${n.under.map(u => u.t).join('|')}`).sort(), ["borrar 249'", "borrar 272'", "borrar 299'", "borrar 322'", "borrar 433'", "borrar 571'", "borrar 739'"]);
  const base = cmp(pg), F = E.mergeNotes(base, E.compareNotes([pg], [pg]));
  assert.strictEqual(F.length, base.length, 'sin filas repetidas'); assert.strictEqual(F.filter(f => f.cmt === 'DIFERENCIA' && f.extra && /El revisor pidió «borrar»/.test(f.note)).length, 7);
  assert.strictEqual(F.find(f => f.extra === 269).status, 'REVISAR', 'sin comentario queda como estaba');
  // versión nueva: 433' sin cota ni pico, 739' sin cota pero con el pico, el resto igual
  const M = E.elevMarks(pg), k = M.find(m => m.t === "433'").peak, no = t => !["433'", "739'"].includes(t.trim());
  const nv = { ...pg, notes: [], runs: pg.runs.filter(r => no(r.t)), items: pg.items.filter(i => no(i.s)), peaks: pg.peaks.filter(p => p !== k) }, G = E.mergeNotes(cmp(nv), E.compareNotes([pg], [nv]));
  assert.strictEqual(G.find(f => f.ref === "433'").status, 'OK'); assert.strictEqual(G.find(f => f.ref === "739'").found, 'se borró la cota, quedó el pico');
  assert.strictEqual(G.filter(f => f.cmt === 'DIFERENCIA').length, 6);
});

test('tabla ARINC: la hoja de continuación se lee aunque la tabla esté centrada y el encabezado quede abajo', async () => {
  const { notePdf } = require('./note-pdf.js'), rd = async b => E.readDocument(await pdfjs.getDocument({ data: new Uint8Array(b), isEvalSupported: false, verbosity: 0 }).promise, 'star');
  const X = [45, 80, 130, 215, 255, 290, 335, 370, 405, 450, 500, 560], H = ['Seq', 'Fix', 'Coordinates', 'Path', 'Fly', 'Distance', 'Course', 'Turn', 'Alt / Descr', 'Speed Limit', 'Navigation', 'RNP'];
  const row = (y, seq, fix, pt, dist) => [[seq, X[0], y], [fix, X[1], y], ["S 45 36'03.55\" W 067 28'37.81\"".replace(/ (\d\d)'/g, ' $1\''), X[2] - 10, y, 3], [pt, X[3], y], ['N', X[4], y], [dist, X[5], y], ['235', X[6], y], ['N/A', X[7], y], ['N/A', X[8], y], ['N/A', X[9], y], ['RNAV 1', X[10], y], ['1.0', X[11], y]];
  const sheet = (n, yh, rows) => notePdf([[`${n}/2 CIUDAD EVITA (SAXX) STAR RNP RWY 07`, 200, yh + 26, 8], ['ALFAS 2Q - BRAVO 2Q', 240, yh + 12, 8], ...H.map((h, i) => [h, X[i], yh]), ['Terminator', X[3], yh - 9], ...rows.flatMap((r, i) => row(yh - 26 - i * 22, ...r))]);
  const p1 = await rd(sheet(1, 700, [['10', 'ALFAS', 'IF', 'N/A'], ['20', 'VC002', 'TF', '21.6']])), p2 = await rd(sheet(2, 380, [['30', 'VC003', 'TF', '19.3'], ['40', 'GUXON', 'TF', '14.9']]));
  assert.strictEqual(p2.pages[0].proc, 'STAR RNP RWY 07 · ALFAS 2Q - BRAVO 2Q', 'el nombre también se lee más abajo'); assert.strictEqual(p2.pages[0].part, 2);
  const T = E.joinTables([...p1.tables.values(), ...p2.tables.values()]); assert.strictEqual(T.length, 1); assert.deepStrictEqual(T[0].rows.map(r => r.fix), ['ALFAS', 'VC002', 'VC003', 'GUXON']);
  // con una sola de las dos hojas se avisa, en vez de culpar a la carta
  const chart = { num: 1, W: 595, H: 842, runs: [], items: [] }, f = t => E.compareChartTable(chart, t, E.DEFAULTS).find(x => x.field === 'Hojas de la tabla');
  assert.strictEqual(f(T[0]), undefined); assert.strictEqual(f([...p1.tables.values()][0]).status, 'REVISAR');
  // una hoja con formato de tabla y sin filas no queda como otra tabla
  const B = E.joinTables([...p1.tables.values(), { proc: 'Tabla pág. 2', pages: [2], rows: [], of: 1, part: 1 }]); assert.strictEqual(B.length, 1); assert.match(f(B[0]).found, /1 sin leer/);
});

const VC = ['vc07-star-carta.pdf', 'vc07-star-tabla.pdf'].map(S);
test('STAR RWY 07 (SAVC): los puntos VC002 a VC007 se reconocen por su posición, no por el parecido del nombre', { skip: !VC.every(f => fs.existsSync(f)) }, async () => {
  const [C, T] = await Promise.all(VC.map(readPdf)), pg = C.pages[0], t = [...T.tables.values()][0];
  assert.strictEqual(T.tables.size, 1); assert.strictEqual(t.rows.length, 17);
  const ren = m => ({ ...pg, runs: pg.runs.map(r => m[r.t] ? { ...r, t: m[r.t], s: m[r.t] } : r) }), bad = (p, tb = t) => E.compareChartTable(p, tb, E.DEFAULTS).filter(f => f.status !== 'OK').map(f => `${f.status} ${f.ref} ${f.field}: ${f.found}`);
  assert.deepStrictEqual(bad(pg), [], 'la carta coincide entera con la tabla');
  // un nombre mal escrito es un solo hallazgo, en el fijo que corresponde, sin arrastrar cursos, distancias ni altitudes
  assert.deepStrictEqual(bad(ren({ VC003: 'VC008' })), ['DIFERENCIA VC003 Fijo: VC008']);
  assert.deepStrictEqual(bad(ren({ VC003: 'VC002' })), ['DIFERENCIA VC003 Fijo: VC002']);
  assert.deepStrictEqual(bad(ren({ ROMAX: 'ROMAZ' })), ['DIFERENCIA ROMAX Fijo: ROMAZ']);
  assert.deepStrictEqual(bad({ ...pg, runs: pg.runs.filter(r => r.t !== 'VC005') }), ['NO ENCONTRADO VC005 Fijo: —']);
  assert.deepStrictEqual(bad(ren({ VC004: 'VC005', VC005: 'VC004' })), ['DIFERENCIA VC004 Rótulo sobre su punto: «VC004» escrito junto a la posición de VC005', 'DIFERENCIA VC005 Rótulo sobre su punto: «VC005» escrito junto a la posición de VC004']);
  // con la hoja 2 sin cargar: ningún punto numerado pasa por un VC002 mal escrito
  const one = bad(pg, { ...t, rows: t.rows.filter(r => r.page === 1), pages: [1] }); assert.ok(one.every(x => /^REVISAR/.test(x)) && /^REVISAR Tabla ARINC 424 Hojas de la tabla/.test(one[0]), one.join('\n'));
});

test('STAR SADF: una coordenada mal copiada en la tabla no hace pasar por equivocado el rótulo de la carta', { skip: !have3('sadf') }, async () => {
  const { pg } = await trio3('sadf'), t = [...(await readPdf(S('sadf-tabla.pdf'))).tables.values()][0]; // LANDA, DF423 y DF422 con la misma coordenada
  assert.ok(!E.compareChartTable(pg, t, E.DEFAULTS).some(f => f.field === 'Rótulo sobre su punto' || (f.field === 'Fijo' && f.status !== 'OK')));
});

const RE03 = ['re03-star-carta.pdf', 're03-star-tabla.pdf'].map(S);
test('título de la ARINC: cada punto lleva su número y su letra (STAR RWY 03, falta el de KILIP en la hoja 1)', { skip: !RE03.every(f => fs.existsSync(f)) }, async () => {
  const [C, T] = await Promise.all(RE03.map(readPdf)), pg = C.pages[0], t = [...T.tables.values()][0], G = 'LUTSO 2U - ESMOS 2U - OPKAN 2U - KILIP 2U';
  const show = l => E.onceTitles(l).filter(f => f.status !== 'OK').map(f => `${f.status} ${f.ref}: ${f.expected} / ${f.found} (${E.whoOf(f)})`);
  const real = E.onceTitles([...E.compareChartTable(pg, t, E.DEFAULTS), ...E.checkTable(t, E.DEFAULTS)]), bad = real.filter(f => f.status !== 'OK');
  assert.strictEqual(bad.length, 1, 'un solo aviso en todo el par'); assert.strictEqual(bad[0].field, 'Designador del título'); assert.match(bad[0].note, /Falta el número y la letra.*La carta dice «KILIP 2U»/);
  const b = bad[0].cells[0]; assert.strictEqual(b.page, 1); assert.ok(b.box.x > 380 && b.box.y < 65 && b.box.w < 60, 'marca KILIP en el título, no el renglón entero');
  // en la checklist cada valor va con su documento: lo que está mal es el título de la tabla
  const o = E.checklistFill([{ text: 'ENCABEZADO:\n-Identificación del procedimiento' }], [{ ...bad[0], n: 1 }], null).items[0];
  assert.match(o.obs.join(' '), /carta «KILIP 2U», tabla «KILIP»/); assert.match(o.acts.join(' '), /según la carta: KILIP 2U/);
  // con otros títulos: c (carta; null = sin carta) y las dos hojas de la tabla
  const set = (p, x) => ({ ...p, runs: p.runs.map(r => /^LUTSO2U-/.test(r.t) ? { ...r, s: x, t: x.replace(/\s+/g, '') } : r) });
  const go = (c, h1, h2) => { const tb = { ...t, titles: [E.titleIds(set(T.pages[0], h1)), E.titleIds(set(T.pages[1], h2))] }; return show([...(c ? E.compareChartTable(set(pg, c), tb, E.DEFAULTS) : []), ...E.checkTable(tb, E.DEFAULTS)]); };
  const K = G.replace('KILIP 2U', 'KILIP'), W = 'Título de la tabla · hoja';
  assert.deepStrictEqual(go(G, G, G), []); assert.deepStrictEqual(go(G, G.replace(/ - /g, ' – '), G), [], 'el guion largo es lo mismo');
  assert.deepStrictEqual(go(null, K, G), [`DIFERENCIA ${W} 1: KILIP 2U / KILIP (tabla)`], 'sin carta, contra la otra hoja');
  assert.deepStrictEqual(go(null, K, K), [`DIFERENCIA ${W}s 1 y 2: KILIP + número y letra / KILIP (tabla)`], 'sin nada contra qué comparar también se ve, una vez');
  assert.deepStrictEqual(go(K, G, G), ['DIFERENCIA Título de la carta: KILIP 2U / KILIP (carta)']);
  assert.deepStrictEqual(go(G, G.replace('OPKAN 2U', 'OPKAN 2'), G), [`DIFERENCIA ${W} 1: OPKAN 2U / OPKAN 2 (tabla)`]); assert.deepStrictEqual(go(G, G.replace('OPKAN 2U', 'OPKAN U'), G), [`DIFERENCIA ${W} 1: OPKAN 2U / OPKAN U (tabla)`]);
  assert.deepStrictEqual(go(G, G, G.replace('OPKAN 2U', 'OPKAN 2T')), [`DIFERENCIA ${W} 2: OPKAN 2U / OPKAN 2T (ambos)`]);
  assert.deepStrictEqual(go(G, G.replace('KILIP', 'KILIX'), G), [`DIFERENCIA ${W} 1: KILIP 2U / KILIX 2U (ambos)`]);
  assert.deepStrictEqual(go(G, G.replace(' - KILIP 2U', ''), G), [`DIFERENCIA ${W} 1: KILIP 2U / — (ambos)`]);
  assert.deepStrictEqual(go('LUTSO', 'LUTSO 2U', 'LUTSO 2U').filter(x => /carta:/.test(x)), ['DIFERENCIA Título de la carta: LUTSO 2U / LUTSO (carta)'], 'con un solo punto');
  // el rótulo del cuerpo de la carta tiene que decir lo mismo que el título
  const lab = E.compareChartTable({ ...pg, runs: pg.runs.map(r => r.t === 'LUTSO2U' ? { ...r, t: 'LUTSO2V', s: 'LUTSO 2V' } : r) }, t, E.DEFAULTS).filter(f => f.field === 'Designador en la carta');
  assert.strictEqual(lab.length, 1); assert.strictEqual(lab[0].expected, 'LUTSO 2U');
});

test('títulos de SID y STAR: todas las muestras correctas pasan sin avisos', async () => {
  const L = fs.readdirSync(path.join(__dirname, '..', 'samples')).filter(f => /-(tabla|arinc)\.pdf$/.test(f) && !/iac|re03/.test(f)); let n = 0;
  for (const d of await Promise.all(L.map(f => readPdf(S(f))))) for (const t of d.tables.values()) { n++; assert.ok(t.titles.every(x => x && x.ids.length && x.ids.every(i => i.id)), t.proc); assert.deepStrictEqual(E.checkTable(t, E.DEFAULTS).filter(f => f.des), []); }
  if (L.length) assert.ok(n >= L.length);
});

test('reporte, carta y tabla: un designador incompleto en la carta sale una sola vez, aunque esté completo en otro rótulo', { skip: !have3('sadf') }, async () => {
  const { R, pg } = await trio3('sadf'), t = [...(await readPdf(S('sadf-tabla.pdf'))).tables.values()][0];
  const cut = { ...pg, runs: pg.runs.map(r => /^SNT1U-LANDA1U-/.test(r.t) ? { ...r, t: r.t.replace('LANDA1U', 'LANDA'), s: r.s.replace('LANDA1U', 'LANDA') } : r).concat([{ s: 'LANDA 1U', t: 'LANDA1U', x: 200, y: 200, x0: 190, y0: 200, ang: 0, len: 20, h: 6 }]) };
  const all = p => E.arbitrate([...E.compareReportChart(R, { pages: [p], tables: [t] }, E.DEFAULTS).filter(f => f.kind !== 'Reporte vs tabla'), ...E.compareReportTable(R, t, { ...E.DEFAULTS, full: true, side: 'C' }), ...E.compareChartTable(p, t, E.DEFAULTS), ...E.checkTable(t, { ...E.DEFAULTS, side: 'C' })]).filter(f => f.status !== 'OK' && /^Designador/.test(f.field));
  assert.deepStrictEqual(all(pg), []); const l = all(cut); assert.strictEqual(l.length, 1, l.map(f => f.kind + f.ref + f.expected).join('\n')); assert.strictEqual(l[0].who, 'carta'); assert.match(l[0].note, /LANDA1U/);
});
