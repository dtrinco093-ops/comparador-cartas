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
