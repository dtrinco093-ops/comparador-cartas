/* Motor de comparación de cartas y tablas de codificación (AIP Argentina).
   Funciona en navegador (window.CartaEngine) y en Node (module.exports). */
(function (root) {
  'use strict';
  const DEG = Math.PI / 180;

  /* ---------- Extracción de texto ---------- */
  async function extractPage(page) {
    const vp = page.getViewport({ scale: 1 });
    const W = vp.width, H = vp.height;
    const tc = await page.getTextContent();
    const items = [];
    // Se pasa cada texto al espacio de pantalla del viewport: así las páginas con /Rotate 90
    // (tablas apaisadas del SUP) quedan con la misma geometría que las que no están rotadas.
    const V = vp.transform;
    for (const it of tc.items) {
      const s = (it.str || '').replace(/°/g, 'º');
      if (!s.trim()) continue;
      const m = mul(V, it.transform);
      const ang = Math.atan2(-m[1], m[0]) / DEG; // antihorario, como se ve en pantalla
      const len = it.width || 0;
      const n = Math.max(1, s.length);
      items.push({ s, x: m[4], y: m[5], ang, len, cw: len / n });
    }
    return { W, H, items, runs: buildRuns(items) };
  }

  const mul = (p, q) => [p[0] * q[0] + p[2] * q[1], p[1] * q[0] + p[3] * q[1], p[0] * q[2] + p[2] * q[3], p[1] * q[2] + p[3] * q[3], p[0] * q[4] + p[2] * q[5] + p[4], p[1] * q[4] + p[3] * q[5] + p[5]];

  // Une caracteres sueltos (texto rotado de MicroStation) en "runs" de texto.
  function buildRuns(items) {
    const N = items.length, parent = items.map((_, i) => i);
    const find = i => (parent[i] === i ? i : (parent[i] = find(parent[i])));
    const U = items.map(it => [Math.cos(it.ang * DEG), -Math.sin(it.ang * DEG)]);
    for (let i = 0; i < N; i++) {
      const A = items[i];
      for (let j = i + 1; j < N; j++) {
        const B = items[j];
        let d = Math.abs(A.ang - B.ang) % 360; if (d > 180) d = 360 - d;
        if (d > 7) continue;
        const cw = Math.max(1.5, (Math.min(A.cw || 3, 8) + Math.min(B.cw || 3, 8)) / 2);
        if (Math.abs(B.x - A.x) > 60 || Math.abs(B.y - A.y) > 60) continue;
        const u = U[i], dx = B.x - A.x, dy = B.y - A.y;
        const along = dx * u[0] + dy * u[1];
        const perp = Math.abs(-dx * u[1] + dy * u[0]);
        if (perp > Math.max(1.6, cw * 0.55)) continue;
        // B empieza cerca del final de A, o A empieza cerca del final de B
        const gap1 = along - A.len, gap2 = -along - B.len;
        if ((gap1 > -cw * 0.9 && gap1 < cw * 0.9) || (gap2 > -cw * 0.9 && gap2 < cw * 0.9)) parent[find(j)] = find(i);
      }
    }
    const groups = new Map();
    items.forEach((it, i) => { const r = find(i); if (!groups.has(r)) groups.set(r, []); groups.get(r).push(it); });
    const runs = [];
    for (const g of groups.values()) {
      const u = [Math.cos(g[0].ang * DEG), -Math.sin(g[0].ang * DEG)];
      g.sort((p, q) => (p.x * u[0] + p.y * u[1]) - (q.x * u[0] + q.y * u[1]));
      let s = '';
      for (let k = 0; k < g.length; k++) {
        if (k > 0) {
          const p = g[k - 1], q = g[k];
          const gap = ((q.x - p.x) * u[0] + (q.y - p.y) * u[1]) - p.len;
          if (gap > Math.max(1.2, (p.cw || 3) * 0.45) && !s.endsWith(' ') && !q.s.startsWith(' ')) s += ' ';
        }
        s += g[k].s;
      }
      const first = g[0], last = g[g.length - 1];
      const endx = last.x + u[0] * last.len, endy = last.y + u[1] * last.len;
      const cw = Math.min(...g.map(t => t.cw || 3).filter(v => v > 0.5).concat([5]));
      // centro aproximado (corrimos medio alto de letra hacia "arriba" del texto)
      const nrm = [u[1], -u[0]];
      const hh = cw * 0.7;
      const cx = (first.x + endx) / 2 + nrm[0] * hh, cy = (first.y + endy) / 2 + nrm[1] * hh;
      runs.push({ s: s.trim(), t: tok(s), x: cx, y: cy, x0: first.x, y0: first.y, ang: first.ang, len: Math.hypot(endx - first.x, endy - first.y) });
    }
    return runs;
  }
  const illegible = s => /[\u0000\uFFFD\uE000-\uF8FF\u20AC]|\u00EF\u00BB\u00BF|\u00BB\u00BF/.test(s);
  const tok = s => s.replace(/\s+/g, '').toUpperCase();

  /* ---------- Clasificación de páginas ---------- */
  const PROC_RE = /\b((?:ILS|LOC|VOR|NDB|RNP|RNAV|GNSS|GLS|DME|TACAN|SID|STAR|VOR\/DME|ILS\/DME|LOC\/DME)\b[^\n]{0,30}?RWY\s*\d{2}[LRC]?)/i;

  // Nombre del procedimiento = tipo + pista + designador (p.ej. "SID RNP RWY 02 · LIVUL 2C").
  // Sin el designador, dos SID de la misma pista (LIVUL 2C y USIXU 2C) se mezclaban en una sola tabla.
  const SIDSTAR_RE = /\b((?:SID|STAR)(?:\s+(?:RNP|RNAV|GNSS))?\s+RWY\s*\d{2}[LRC]?)\b/i;
  const DESIG_RE = /^[A-Z]{3,5}\s\d[A-Z](?:\s*[-\/]\s*(?:[A-Z]{3,5}\s)?\d[A-Z])*$/;
  function procName(pg) {
    const top = pg.items.filter(i => i.y < pg.H * 0.2 && Math.abs(i.ang) < 3).sort((a, b) => a.y - b.y || a.x - b.x);
    let base = '';
    for (const it of top) { const m = it.s.match(SIDSTAR_RE); if (m) { base = m[1]; break; } }
    if (!base) for (const it of top) { const m = it.s.replace(/^.*\(\w{4}\)\s*/, '').match(PROC_RE); if (m) { base = m[1]; break; } }
    let desig = '';
    if (/^(SID|STAR)/i.test(base)) { const d = top.find(it => DESIG_RE.test(it.s.trim())); if (d) desig = d.s.trim(); }
    return normProc(base) + (desig ? ' · ' + normProc(desig) : '');
  }
  function classifyPage(pg, chartType) {
    const all = pg.items.map(i => i.s).join(' ');
    const isTable = /\bSeq\b/.test(all) && /Terminator/i.test(all) && /Coordinates/i.test(all);
    if (isTable) {
      const tl = pg.runs.find(r => /^\s*(\d\/\d\s+)?.*\(\w{4}\)\s+.+/.test(r.s) && r.y < pg.H * 0.2);
      const title = tl ? tl.s.trim() : '';
      const m = title.match(/^(?:(\d)\/(\d)\s+)?/);
      return { kind: 'table', proc: procName(pg), title, part: m && m[1] ? +m[1] : 1, of: m && m[2] ? +m[2] : 1 };
    }
    const proc = procName(pg);
    const isChart = !!proc || /approach chart|departure chart|arrival chart|aeronautical chart|Carta de|World Aeronautical|WAC|Requiere Certificaci/i.test(all);
    if (isChart) {
      let p = proc;
      if (!p) { const m = all.match(/(?:approach|departure|arrival) chart\s+(.{3,40}?)(?:\s{2,}|$)/i); if (m) p = normProc(m[1]); }
      if (!p && chartType === 'wac') { const m = all.match(/\b(\d{4})\b/); p = m ? 'WAC ' + m[1] : 'WAC'; }
      return { kind: 'chart', proc: p, title: p };
    }
    return { kind: 'other', proc: '', title: '' };
  }
  const normProc = s => (s || '').toUpperCase().replace(/[“”"']/g, '').replace(/\s+/g, ' ').trim();

  async function readDocument(pdfDoc, chartType) {
    const pages = [];
    for (let n = 1; n <= pdfDoc.numPages; n++) {
      const page = await pdfDoc.getPage(n);
      const pg = await extractPage(page);
      pg.num = n;
      Object.assign(pg, classifyPage(pg, chartType));
      pages.push(pg);
    }
    return { pages, tables: collectTables(pages) };
  }

  /* ---------- Tablas de codificación ---------- */
  const COLS = [
    ['seq', /^Seq$/], ['fix', /^Fix$/], ['coord', /^Coordinates$/], ['pt', /^Path$/], ['fo', /^Fly$/],
    ['dist', /^Distance$/], ['course', /^Course$/], ['turn', /^Turn$/], ['alt', /^Alt\b/], ['speed', /^Speed/],
    ['nav', /^Navigation$/], ['rnp', /^RNP$/]
  ];
  function splitItems(pg) {
    // separa items de varias palabras en palabras con x aproximada (para encabezados)
    const out = [];
    for (const it of pg.items) {
      if (Math.abs(it.ang) > 3) continue;
      const parts = it.s.split(/(\s+)/); let off = 0; const cw = it.len / Math.max(1, it.s.length);
      for (const p of parts) { if (p.trim()) out.push({ s: p, x: it.x + off * cw, y: it.y, len: p.length * cw }); off += p.length; }
    }
    return out;
  }
  function parseTablePage(pg) {
    const words = splitItems(pg);
    const head = {};
    for (const [k, re] of COLS) {
      const c = words.filter(w => re.test(w.s) && w.y < pg.H * 0.3).sort((a, b) => a.y - b.y)[0];
      if (c) head[k] = c;
    }
    if (head.seq) for (const k of Object.keys(head)) {
      if (Math.abs(head[k].y - head.seq.y) > 16) {
        const alt = words.filter(w => COLS.find(c => c[0] === k)[1].test(w.s) && Math.abs(w.y - head.seq.y) <= 16)[0];
        if (alt) head[k] = alt; else delete head[k];
      }
    }
    if (!head.seq || !head.fix) return [];
    const keys = COLS.map(c => c[0]).filter(k => head[k]);
    const cx = keys.map(k => head[k].x + head[k].len / 2);
    const bounds = cx.map((x, i) => (i === 0 ? -1e9 : (cx[i - 1] + x) / 2));
    const colOf = x => { let c = 0; for (let i = 0; i < bounds.length; i++) if (x >= bounds[i]) c = i; return keys[c]; };
    const headY = Math.max(...Object.values(head).map(h => h.y));
    const body = pg.items.filter(it => Math.abs(it.ang) < 3 && it.y > headY + 8 && !/Fecha de dise|DEPARTAMENTO|AIRAC|AIP ARG|Num\b|Ident\b|Terminator|Over|\(NM\)|M°|Mº|\(Kt\)|\(ft\/FL\)|Specification/i.test(it.s));
    const seqCol = keys.indexOf('seq');
    const seqItems = body.filter(it => colOf(it.x + it.len / 2) === 'seq' && /^\d{1,3}$/.test(it.s.trim())).sort((a, b) => a.y - b.y);
    if (!seqItems.length) return [];
    const ys = seqItems.map(s => s.y);
    const gaps = ys.slice(1).map((y, i) => y - ys[i]);
    const step = gaps.length ? Math.min(...gaps) : 30;
    const stopY = (body.find(it => false) || {}).y;
    const rows = seqItems.map((s, i) => {
      const lo = i === 0 ? s.y - step / 2 : (ys[i - 1] + s.y) / 2;
      const hi = i === ys.length - 1 ? s.y + step / 2 : (s.y + ys[i + 1]) / 2;
      const cells = {};
      for (const it of body) {
        if (it.y < lo || it.y >= hi) continue;
        // un item puede abarcar varias columnas (p.ej. "RNAV 1 or" + "1.0"): se divide por palabra
        const cw = it.len / Math.max(1, it.s.length);
        let off = 0;
        const parts = it.s.split(/(\s+)/);
        for (let q = 0; q < parts.length; q++) {
          let p = parts[q];
          if (/^[NSEW]$/.test(p) && q + 2 < parts.length && /^\d/.test(parts[q + 2])) { p = p + parts[q + 1] + parts[q + 2]; q += 2; }
          if (p.trim()) {
            const k = colOf(it.x + (off + p.length / 2) * cw);
            (cells[k] = cells[k] || []).push({ s: p, x: it.x + off * cw, y: it.y });
          }
          off += p.length;
        }
      }
      const row = { page: pg.num, y: s.y, x: s.x };
      for (const k of keys) {
        const arr = (cells[k] || []).sort((a, b) => (Math.abs(a.y - b.y) > 2 ? a.y - b.y : a.x - b.x));
        row[k] = arr.map(a => a.s).join(' ').replace(/\s+/g, ' ').trim();
      }
      return normRow(row);
    });
    return rows;
  }
  function normRow(r) {
    const o = { ...r };
    o.seq = (r.seq || '').trim();
    o.fix = tok(r.fix || '');
    const c = parseCoord(r.coord || '');
    o.lat = c ? c.lat : null; o.lon = c ? c.lon : null;
    o.coordTxt = c ? c.txt : (r.coord || '').trim();
    const cm = (r.course || '').match(/(\d{3}(?:\.\d)?)\s*\(?\s*(\d{3}(?:\.\d+)?)?\s*\)?/);
    o.crsM = cm ? cm[1] : (/N\/A/i.test(r.course || '') ? 'N/A' : tok(r.course || ''));
    o.crsT = cm && cm[2] ? cm[2] : '';
    o.pt = tok(r.pt || ''); o.fo = tok(r.fo || ''); o.turn = tok(r.turn || '');
    o.dist = tok(r.dist || ''); o.alt = tok(r.alt || ''); o.speed = tok(r.speed || '');
    o.nav = (r.nav || '').replace(/\s+/g, ' ').trim().toUpperCase(); o.rnp = tok(r.rnp || '');
    return o;
  }
  function parseCoord(s) {
    const t = s.replace(/[’′]/g, "'").replace(/[”″]/g, '"').replace(/º/g, '°');
    const re = /([NS])\s*(\d{1,2})\s*°?\s*(\d{2})\s*'?\s*(\d{2}(?:\.\d+)?)\s*"?.*?([EW])\s*(\d{1,3})\s*°?\s*(\d{2})\s*'?\s*(\d{2}(?:\.\d+)?)/;
    const m = t.match(re);
    if (!m) return null;
    const lat = (+m[2] + +m[3] / 60 + +m[4] / 3600) * (m[1] === 'S' ? -1 : 1);
    const lon = (+m[6] + +m[7] / 60 + +m[8] / 3600) * (m[5] === 'W' ? -1 : 1);
    const txt = `${m[1]} ${m[2].padStart(2, '0')}°${m[3]}'${(+m[4]).toFixed(2).padStart(5, '0')}" ${m[5]} ${m[6].padStart(3, '0')}°${m[7]}'${(+m[8]).toFixed(2).padStart(5, '0')}"`;
    return { lat, lon, txt };
  }
  function collectTables(pages) {
    const map = new Map();
    for (const pg of pages) {
      if (pg.kind !== 'table') continue;
      const rows = parseTablePage(pg);
      const key = pg.proc || ('Tabla pág. ' + pg.num);
      if (!map.has(key)) map.set(key, { proc: key, title: pg.title, pages: [], rows: [], margins: [] });
      const t = map.get(key); t.pages.push(pg.num); t.rows.push(...rows); t.margins.push(marginInfo(pg));
    }
    return map;
  }

  /* ---------- Márgenes: encabezado, pie y textos de borde (fecha de diseño, cambios, criterio) ----------
     Se leen como campos con nombre y se comparan campo por campo, no como rótulos sueltos.
     Así "Fecha de diseño: MAY 2025" contra "DISEÑO EANA" sale como "falta la fecha de diseño en B",
     y no como un par de textos mal emparejados. */
  const MES = '(?:ENERO|FEBRERO|MARZO|ABRIL|MAYO|JUNIO|JULIO|AGOSTO|SEPTIEMBRE|SETIEMBRE|OCTUBRE|NOVIEMBRE|DICIEMBRE|ENE|FEB|MAR|ABR|MAY|JUN|JUL|AGO|SEP|SET|OCT|NOV|DIC)(?![A-ZÁÉÍÓÚ])';
  const MARGIN_RUN = [
    ['disenio', /^\s*(?:FECHA\s*DE\s*)?DISE[ÑN]O/i],
    ['cambios', /^\s*CAMBIOS\s*:/i],
    ['changes', /^\s*CHANGES\s*:/i],
    ['criterio', /^\s*(?:PANS\s*-?\s*OPS|TERPS)/i],
    ['area', /^\s*DIRECCI[ÓO]N/i],
  ];
  const isMarginRun = (pg, r) => { const ny = r.y / pg.H; return ny < 0.045 || ny > 0.955 || MARGIN_RUN.some(([, re]) => re.test(r.s)); };
  const nrm = v => (v || '').toUpperCase().replace(/\s+/g, '').replace(/\.$/, '');
  function marginInfo(pg) {
    const m = { page: pg.num, kind: pg.kind, proc: pg.proc || '' };
    const line = f => pg.runs.filter(r => f(r.y / pg.H)).sort((a, b) => a.x - b.x).map(r => r.s).join(' ').replace(/\s+/g, ' ').trim();
    const head = line(y => y < 0.045), foot = line(y => y > 0.92), hf = head + ' ' + foot; // pie: en tablas apaisadas de la AIP está al 93,7 %
    let x;
    if (/AIP\s*ARGENTINA/i.test(hf)) m.publicacion = 'AIP ARGENTINA';
    if ((x = hf.match(/\b([A-Z]{4})\s*(AD\s*2\s*\.\s*[A-Z]+\s*\d*|ENR\s*[\d.]+[\d]|GEN\s*[\d.]+[\d])/))) m.pagina = (x[1] + ' ' + x[2]).replace(/\s+(?=[\d.])|(?<=AD)\s+/g, '');
    if ((x = foot.match(/(AMDT\s*AIRAC\s*\d+\s*\/\s*\d{4}|AIRAC\s*AMDT\s*\d+\s*\/\s*\d{4}|AMDT\s*\d+\s*\/\s*\d{4}|SUP\s*(?:AIRAC\s*)?A?\s*\d+\s*\/\s*\d{4})/i) || hf.match(/(AMDT\s*AIRAC\s*\d+\s*\/\s*\d{4}|SUP\s*(?:AIRAC\s*)?A?\s*\d+\s*\/\s*\d{4})/i))) m.edicion = x[1].replace(/\s+/g, ' ').replace(/\s*\/\s*/, '/');
    if ((x = foot.match(new RegExp('\\b(\\d{1,2})\\s*(' + MES + ')\\s*(\\d{4})', 'i')))) m.fecha = `${x[1]} ${x[2].toUpperCase()} ${x[3]}`;
    if (/DEPARTAMENTO\s*INFORMACI[ÓO]N\s*AERON[ÁA]UTICA/i.test(hf)) m.departamento = 'DEPARTAMENTO INFORMACIÓN AERONÁUTICA';
    for (const r of pg.runs) for (const [k, re] of MARGIN_RUN) if (re.test(r.s) && !m[k]) {
      m[k] = r.s.replace(/\s+/g, ' ').trim();
      if (k === 'disenio') { const d = r.s.match(new RegExp('(' + MES + ')\\.?\\s*(\\d{4})', 'i')); m.disenioFecha = d ? `${d[1].toUpperCase().slice(0, 3)} ${d[2]}` : ''; }
      if (k === 'cambios' || k === 'changes') m[k + 'Txt'] = r.s.replace(/^\s*\w+\s*:\s*/, '').trim();
    }
    return m;
  }
  const MFIELDS = [
    ['publicacion', 'Publicación', 'REVISAR', 'Esperable entre publicaciones distintas (AIP, SUP)'],
    ['pagina', 'Página AIP', 'DIFERENCIA', 'El procedimiento cambió de página'],
    ['edicion', 'Edición', 'REVISAR', 'Esperable entre publicaciones distintas (AMDT, SUP)'],
    ['fecha', 'Fecha de vigencia', 'REVISAR', 'Esperable entre publicaciones distintas (AMDT, SUP)'],
    ['departamento', 'Responsable de publicación', 'DIFERENCIA', ''],
    ['disenio', 'Fecha de diseño', 'DIFERENCIA', ''],
    ['cambios', 'Cambios (es)', 'REVISAR', 'La nota de cambios se reescribe en cada edición: verificá que describa lo que realmente cambió'],
    ['changes', 'Changes (en)', 'REVISAR', 'La nota de cambios se reescribe en cada edición: verificá que describa lo que realmente cambió'],
    ['criterio', 'Criterio de diseño', 'DIFERENCIA', ''],
    ['area', 'Área de diseño', 'DIFERENCIA', ''],
  ];
  function compareMargins(mA, mB, kind, proc) {
    const out = [];
    const n = Math.max(mA.length, mB.length);
    for (let i = 0; i < n; i++) {
      const a = mA[i] || {}, b = mB[i] || {}, ref = n > 1 ? `Margen hoja ${i + 1}/${n}` : 'Margen';
      for (const [k, label, st, note] of MFIELDS) {
        const va = a[k], vb = b[k];
        if (!va && !vb) continue;
        const base = { proc, kind, ref, field: label, expected: va || '—', found: vb || '—', page: a.page || b.page, side: a.page ? 'A' : 'B' };
        if (k === 'disenio') {
          const da = a.disenioFecha, db = b.disenioFecha;
          if (da && db && da === db) { out.push(F({ ...base, status: 'OK' })); continue; }
          const why = !va ? 'A no tiene fecha de diseño' : !vb ? 'B no tiene fecha de diseño' : !da && !db ? 'Ninguno indica fecha' : !da ? 'Falta la fecha de diseño en A' : !db ? 'Falta la fecha de diseño en B' : `Fecha de diseño distinta (${da} vs ${db}): esperable solo si hubo rediseño`;
          // sin fecha en ninguna de las dos no es una diferencia entre A y B (la falta se informa en "Márgenes de cada archivo")
          out.push(F({ ...base, status: !da && !db ? 'REVISAR' : !da || !db ? 'DIFERENCIA' : 'REVISAR', note: why }));
          continue;
        }
        if (nrm(va) === nrm(vb)) { out.push(F({ ...base, status: 'OK' })); continue; }
        out.push(F({ ...base, status: !va || !vb ? 'REVISAR' : st, note: !va ? 'Solo aparece en B' : !vb ? 'Solo aparece en A' : note }));
      }
    }
    return out;
  }
  /* Coherencia de márgenes dentro de un mismo archivo: todas las hojas con la misma edición y fecha,
     cada carta con fecha de diseño y nota de cambios en los dos idiomas, sin páginas AIP repetidas
     y sin errores de tipeo evidentes (mayúsculas mezcladas como "ACtualización"). */
  function checkMarginsFile(pages, side) {
    const out = [], ms = pages.filter(p => p.kind === 'chart' || p.kind === 'table').map(marginInfo);
    const K = 'Márgenes del archivo', P = `Márgenes ${side}`;
    for (const [k, label] of [['edicion', 'Edición'], ['fecha', 'Fecha de vigencia']]) {
      const cnt = new Map(); for (const m of ms) if (m[k]) cnt.set(m[k], (cnt.get(m[k]) || 0) + 1);
      if (!cnt.size) continue;
      const maj = [...cnt].sort((a, b) => b[1] - a[1])[0][0];
      for (const m of ms) {
        if (!m[k]) { out.push(F({ proc: P, kind: K, ref: `${side} pág. ${m.page}`, field: label, expected: maj, found: '—', status: 'REVISAR', note: 'No se encontró en el pie de la hoja', page: m.page, side })); continue; }
        out.push(F({ proc: P, kind: K, ref: `${side} pág. ${m.page}`, field: label, expected: maj, found: m[k], status: m[k] === maj ? 'OK' : 'DIFERENCIA', note: m[k] === maj ? '' : 'Esta hoja tiene otra edición que el resto del archivo', page: m.page, side }));
      }
    }
    const seen = new Map();
    for (const m of ms) if (m.pagina) { if (seen.has(m.pagina)) out.push(F({ proc: P, kind: K, ref: `${side} pág. ${m.page}`, field: 'Página AIP', expected: `única (ya usada en pág. ${seen.get(m.pagina)})`, found: m.pagina, status: 'DIFERENCIA', note: 'Dos hojas con el mismo número de página AIP', page: m.page, side })); else seen.set(m.pagina, m.page); }
    for (const m of ms.filter(m => m.kind === 'chart')) {
      const ref = `${side} pág. ${m.page} · ${m.proc}`;
      out.push(F({ proc: P, kind: K, ref, field: 'Fecha de diseño', expected: 'presente', found: m.disenioFecha || (m.disenio ? `sin fecha ("${m.disenio}")` : '—'), status: m.disenioFecha ? 'OK' : 'REVISAR', note: m.disenioFecha ? '' : 'La carta no indica fecha de diseño', page: m.page, side }));
      if (!!m.cambios !== !!m.changes) out.push(F({ proc: P, kind: K, ref, field: 'Nota de cambios', expected: 'en español y en inglés', found: m.cambios ? 'solo en español' : 'solo en inglés', status: 'REVISAR', page: m.page, side }));
      for (const k of ['disenio', 'cambios', 'changes', 'criterio', 'area']) {
        const w = (m[k] || '').match(/\b[A-ZÁÉÍÓÚÑ]{2}[a-záéíóúñ]{2,}\w*/);
        if (w) out.push(F({ proc: P, kind: K, ref, field: 'Tipeo en margen', expected: w[0][0] + w[0].slice(1).toLowerCase(), found: w[0], status: 'REVISAR', note: `Mayúsculas mezcladas en "${m[k]}"`, page: m.page, side }));
      }
    }
    return out;
  }

  /* ---------- Geodesia (Vincenty inversa, WGS-84) ---------- */
  function inverse(lat1, lon1, lat2, lon2) {
    const a = 6378137, f = 1 / 298.257223563, b = a * (1 - f);
    const L = (lon2 - lon1) * DEG, U1 = Math.atan((1 - f) * Math.tan(lat1 * DEG)), U2 = Math.atan((1 - f) * Math.tan(lat2 * DEG));
    const sU1 = Math.sin(U1), cU1 = Math.cos(U1), sU2 = Math.sin(U2), cU2 = Math.cos(U2);
    let lam = L, it = 0, sinS, cosS, sig, sinA, cos2A, cos2Sm, C, lamP;
    do {
      const sl = Math.sin(lam), cl = Math.cos(lam);
      sinS = Math.sqrt((cU2 * sl) ** 2 + (cU1 * sU2 - sU1 * cU2 * cl) ** 2);
      if (sinS === 0) return { nm: 0, az1: 0, az2: 0 };
      cosS = sU1 * sU2 + cU1 * cU2 * cl; sig = Math.atan2(sinS, cosS);
      sinA = cU1 * cU2 * sl / sinS; cos2A = 1 - sinA * sinA;
      cos2Sm = cos2A ? cosS - 2 * sU1 * sU2 / cos2A : 0;
      C = f / 16 * cos2A * (4 + f * (4 - 3 * cos2A));
      lamP = lam; lam = L + (1 - C) * f * sinA * (sig + C * sinS * (cos2Sm + C * cosS * (-1 + 2 * cos2Sm * cos2Sm)));
    } while (Math.abs(lam - lamP) > 1e-12 && ++it < 200);
    const u2 = cos2A * (a * a - b * b) / (b * b);
    const A = 1 + u2 / 16384 * (4096 + u2 * (-768 + u2 * (320 - 175 * u2)));
    const B = u2 / 1024 * (256 + u2 * (-128 + u2 * (74 - 47 * u2)));
    const dS = B * sinS * (cos2Sm + B / 4 * (cosS * (-1 + 2 * cos2Sm * cos2Sm) - B / 6 * cos2Sm * (-3 + 4 * sinS * sinS) * (-3 + 4 * cos2Sm * cos2Sm)));
    const s = b * A * (sig - dS);
    const sl = Math.sin(lam), cl = Math.cos(lam);
    const az1 = (Math.atan2(cU2 * sl, cU1 * sU2 - sU1 * cU2 * cl) / DEG + 360) % 360;
    const az2 = (Math.atan2(cU1 * sl, -sU1 * cU2 + cU1 * sU2 * cl) / DEG + 360) % 360;
    return { nm: s / 1852, az1, az2 };
  }
  const angDiff = (a, b) => { let d = ((a - b) % 360 + 540) % 360 - 180; return d; };

  /* ---------- Hallazgos ---------- */
  function F(o) { return Object.assign({ status: 'OK', note: '' }, o); }
  const rowRef = r => `Seq ${r.seq} · ${r.fix}`;

  // Divide la tabla en tramos (cada fila IF inicia uno)
  function segments(rows) {
    const segs = []; let cur = null;
    for (const r of rows) { if (r.pt === 'IF' || !cur) { cur = []; segs.push(cur); } cur.push(r); }
    return segs;
  }

  /* --- Consistencia interna de una tabla --- */
  function checkTable(t, opt) {
    const out = [];
    const tolD = opt.tolDist, tolC = opt.tolCourse;
    const decl = [];
    for (const seg of segments(t.rows)) {
      for (let i = 1; i < seg.length; i++) {
        const p = seg[i - 1], r = seg[i];
        if (r.crsM && r.crsT && /^\d/.test(r.crsM) && /^\d/.test(r.crsT)) decl.push({ r, d: angDiff(+r.crsM, +r.crsT) });
        if (r.pt === 'HM' || r.pt === 'HA' || r.pt === 'HF') continue;
        if (p.lat == null || r.lat == null) continue;
        const g = inverse(p.lat, p.lon, r.lat, r.lon);
        if (g.nm < 0.05) continue;
        const ref = `${p.fix} → ${r.fix}`;
        if (/^\d/.test(r.dist)) {
          const dd = Math.abs(g.nm - +r.dist);
          out.push(F({ proc: t.proc, kind: 'Consistencia', ref, seq: r.seq, field: 'Distancia (NM)', expected: r.dist, found: g.nm.toFixed(2) + ' (calc.)',
            status: dd <= tolD ? 'OK' : (dd <= tolD * 3 ? 'REVISAR' : 'DIFERENCIA'),
            note: dd <= tolD ? '' : `Diferencia ${dd.toFixed(2)} NM entre lo publicado y lo calculado desde las coordenadas`, page: r.page, side: opt.side }));
        }
        if (r.crsT && /^\d/.test(r.crsT)) {
          const c1 = Math.abs(angDiff(g.az1, +r.crsT)), c2 = Math.abs(angDiff(g.az2, +r.crsT)), cd = Math.min(c1, c2);
          out.push(F({ proc: t.proc, kind: 'Consistencia', ref, seq: r.seq, field: 'Curso verdadero (°)', expected: r.crsT, found: g.az1.toFixed(1) + ' (calc.)',
            status: cd <= tolC ? 'OK' : (r.pt === 'CF' || cd <= tolC * 3 ? 'REVISAR' : 'DIFERENCIA'),
            note: cd <= tolC ? '' : `Diferencia ${cd.toFixed(1)}° con el rumbo geodésico entre fijos` + (r.pt === 'CF' ? ' (tramo CF: el curso puede no ser el geodésico desde el fijo anterior)' : ''), page: r.page, side: opt.side }));
        }
      }
    }
    if (decl.length > 1) {
      const sorted = decl.map(d => d.d).sort((a, b) => a - b), med = sorted[Math.floor(sorted.length / 2)];
      for (const d of decl) {
        const dev = Math.abs(d.d - med);
        if (dev > 1.0) out.push(F({ proc: t.proc, kind: 'Consistencia', ref: rowRef(d.r), seq: d.r.seq, field: 'Variación (M−T)', expected: med.toFixed(1) + '°', found: d.d.toFixed(1) + '°', status: 'REVISAR', note: 'La diferencia magnético−verdadero de este tramo no coincide con el resto del procedimiento', page: d.r.page, side: opt.side }));
      }
    }
    // coordenadas del mismo fijo repetidas con distinto valor
    const byFix = new Map();
    for (const r of t.rows) { if (r.lat == null) continue; if (!byFix.has(r.fix)) byFix.set(r.fix, []); byFix.get(r.fix).push(r); }
    for (const [fx, arr] of byFix) {
      const u = [...new Set(arr.map(r => r.coordTxt))];
      if (u.length > 1) out.push(F({ proc: t.proc, kind: 'Consistencia', ref: fx, field: 'Coordenadas', expected: u[0], found: u.slice(1).join(' / '), status: 'DIFERENCIA', note: 'El mismo fijo aparece con coordenadas distintas dentro de la tabla', page: arr[0].page, side: opt.side }));
    }
    return out;
  }

  /* --- Tabla vs tabla --- */
  const FIELDS = [['coordTxt', 'Coordenadas'], ['pt', 'Path terminator'], ['fo', 'Fly over'], ['dist', 'Distancia (NM)'], ['crsM', 'Curso magnético'], ['crsT', 'Curso verdadero'], ['turn', 'Viraje'], ['alt', 'Altitud'], ['speed', 'Velocidad'], ['nav', 'Especificación de navegación'], ['rnp', 'RNP']];
  function alignRows(A, B) {
    const key = r => r.seq + '|' + r.fix;
    const n = A.length, m = B.length, L = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
    for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = key(A[i]) === key(B[j]) ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
    const pairs = []; let i = 0, j = 0;
    while (i < n && j < m) {
      if (key(A[i]) === key(B[j])) { pairs.push([A[i++], B[j++]]); }
      else if (A[i].seq === B[j].seq && L[i + 1][j + 1] >= Math.max(L[i + 1][j], L[i][j + 1])) { pairs.push([A[i++], B[j++]]); }
      else if (L[i + 1][j] >= L[i][j + 1]) pairs.push([A[i++], null]); else pairs.push([null, B[j++]]);
    }
    while (i < n) pairs.push([A[i++], null]); while (j < m) pairs.push([null, B[j++]]);
    return pairs;
  }
  function compareTables(tA, tB, opt) {
    const out = [];
    if (tA.margins && tB.margins) out.push(...compareMargins(tA.margins, tB.margins, 'Tabla vs tabla', tA.proc));
    for (const [a, b] of alignRows(tA.rows, tB.rows)) {
      if (!a) { out.push(F({ proc: tA.proc, kind: 'Tabla vs tabla', ref: rowRef(b), seq: b.seq, field: 'Fila', expected: '—', found: 'Fila presente solo en B', status: 'DIFERENCIA', page: b.page, side: 'B' })); continue; }
      if (!b) { out.push(F({ proc: tA.proc, kind: 'Tabla vs tabla', ref: rowRef(a), seq: a.seq, field: 'Fila', expected: 'Fila presente solo en A', found: '—', status: 'DIFERENCIA', page: a.page, side: 'A' })); continue; }
      if (a.fix !== b.fix) out.push(F({ proc: tA.proc, kind: 'Tabla vs tabla', ref: 'Seq ' + a.seq, seq: a.seq, field: 'Identificador de fijo', expected: a.fix, found: b.fix, status: 'DIFERENCIA', page: a.page, side: 'A' }));
      for (const [k, label] of FIELDS) {
        let va = a[k] || '', vb = b[k] || '';
        if (k === 'coordTxt' && a.lat != null && b.lat != null) {
          const same = Math.abs(a.lat - b.lat) < 0.005 / 3600 && Math.abs(a.lon - b.lon) < 0.005 / 3600;
          out.push(F({ proc: tA.proc, kind: 'Tabla vs tabla', ref: rowRef(a), seq: a.seq, field: label, expected: va, found: vb, status: same ? 'OK' : 'DIFERENCIA', page: a.page, side: 'A' }));
          continue;
        }
        const na = k === 'nav' ? va.replace(/\s/g, '') : va, nb = k === 'nav' ? vb.replace(/\s/g, '') : vb;
        if (!va && !vb) continue;
        out.push(F({ proc: tA.proc, kind: 'Tabla vs tabla', ref: rowRef(a), seq: a.seq, field: label, expected: va || '(vacío)', found: vb || '(vacío)', status: na === nb ? 'OK' : 'DIFERENCIA', page: a.page, side: 'A' }));
      }
    }
    return out;
  }

  /* --- Carta vs tabla --- */
  const FIX_RE = /^(?:[A-Z]{5}|[A-Z]{2}\d{3}|RW\d{2}[LRC]?|FAP|MAPT)$/;
  const STOP = new Set(['EMERG', 'AIRAC', 'ENERO', 'MARZO', 'ABRIL', 'JUNIO', 'JULIO', 'LOCAL', 'CHART', 'NOTAS', 'NOTES', 'CLIMB', 'RIGHT', 'TRACK', 'TURNO', 'SPEED', 'ABOVE', 'BELOW', 'ALTUR', 'LIGHT', 'ROUTE', 'VISTA', 'TODOS', 'HASTA', 'MAPTS', 'TOWER', 'GROUP', 'NORTE', 'MINIM', 'SALTA', 'TRAMO', 'LUJAN', 'RUMBO', 'HOLDS', 'DATUM', 'NOTAM', 'RADAR', 'DESDE', 'CAMPO', 'MEDIO', 'FINAL', 'ENTRY']);
  function segDist(px, py, ax, ay, bx, by) {
    const dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy;
    if (L2 < 1) return { d: Math.hypot(px - ax, py - ay), t: 0 };
    let t = ((px - ax) * dx + (py - ay) * dy) / L2;
    const tc = Math.max(0, Math.min(1, t));
    return { d: Math.hypot(px - (ax + tc * dx), py - (ay + tc * dy)), t };
  }
  function chartLabels(pg) {
    const runs = pg.runs;
    const fixes = runs.filter(r => FIX_RE.test(r.t) && !/\s/.test(r.s) && !/^FL\d{3}$/.test(r.t) && !STOP.has(r.t));
    const crs = runs.filter(r => /^\d{3}º$/.test(r.t)).map(r => ({ ...r, v: r.t.slice(0, 3) }));
    const dist = runs.filter(r => /^\d{1,3}\.\d$/.test(r.t)).map(r => ({ ...r, v: r.t }));
    const alts = [];
    for (const r of runs) { if (r.s.length > 24) continue; const re = /(\d{3,5})'|(FL\d{3})/g; let m; while ((m = re.exec(r.t))) alts.push({ ...r, v: m[1] || m[2] }); }
    return { fixes, crs, dist, alts };
  }
  function altVal(a) { const m = (a || '').match(/(FL\d{3}|\d{3,5})/); return m ? m[1] : null; }

  function compareChartTable(pg, t, opt) {
    const out = [];
    const L = chartLabels(pg);
    const occ = fx => L.fixes.filter(f => f.t === fx);
    const base = { proc: t.proc, kind: 'Carta vs tabla', page: pg.num, side: 'C' };
    const tableFixes = new Set(t.rows.map(r => r.fix));
    // 1) Fijos de la tabla en la carta
    for (const fx of tableFixes) {
      const o = occ(fx);
      const anyText = pg.runs.some(r => r.t.includes(fx));
      const isRw = /^RW\d/.test(fx);
      out.push(F({ ...base, ref: fx, field: 'Fijo', expected: fx, found: o.length ? `${o.length} rótulo(s)` : (anyText ? 'solo en notas/textos' : '—'),
        status: o.length ? 'OK' : (anyText || isRw ? 'REVISAR' : 'NO ENCONTRADO'),
        note: o.length ? '' : isRw ? 'Umbral sin rótulo de fijo (habitual en cartas ILS/convencionales)' : (anyText ? 'El identificador aparece en un texto pero no como rótulo de fijo' : 'El fijo de la tabla no figura en la carta'), pos: o[0] || null }));
    }
    // 2) Fijos de la carta que no están en la tabla
    const seen = new Set();
    for (const f of L.fixes) {
      if (tableFixes.has(f.t) || seen.has(f.t)) continue; seen.add(f.t);
      const twin = [...tableFixes].filter(x => x.length === f.t.length && [...x].filter((ch, k) => ch !== f.t[k]).length === 1).sort((a, b) => occ(a).length - occ(b).length)[0]; // si hay varios candidatos, el que quedó sin rótulo
      if (twin) out.push(F({ ...base, ref: twin, field: 'Fijo', expected: twin, found: f.t, status: 'DIFERENCIA', note: 'Rótulo casi igual a un fijo de la tabla: posible error de tipeo', pos: f }));
      else out.push(F({ ...base, ref: f.t, field: 'Fijo', expected: '—', found: f.t, status: 'REVISAR', note: 'Rótulo con formato de fijo que no figura en la tabla de este procedimiento', pos: f }));
    }
    // 3) Tramos: curso y distancia
    const pending = [];
    for (const seg of segments(t.rows)) {
      for (let i = 1; i < seg.length; i++) {
        const p = seg[i - 1], r = seg[i];
        const ref = r.pt === 'HM' ? `Espera ${r.fix}` : `${p.fix} → ${r.fix}`;
        const hold = /^H[MAF]$/.test(r.pt);
        const A = occ(p.fix), B = occ(r.fix);
        const combos = [];
        if (hold) for (const b of B) combos.push([b, b]);
        else for (const a of A) for (const b of B) combos.push([a, b]);
        const near = (lab, c) => {
          if (hold) { const d = Math.hypot(lab.x - c[0].x, lab.y - c[0].y); return d < opt.holdRadius ? d : null; }
          const s = segDist(lab.x, lab.y, c[0].x, c[0].y, c[1].x, c[1].y);
          return s.d < opt.corridor && s.t > -0.15 && s.t < 1.15 ? s.d : null;
        };
        // Se juntan todos los tramos y después se asignan rótulos 1 a 1 (ver más abajo):
        // un mismo rótulo "9.0" ya no puede justificar dos tramos distintos.
        const check = (field, val, labels, fmt) => { if (val && /^\d/.test(val)) pending.push({ ref, seq: r.seq, field, val, labels, fmt, combos, near }); };
        if (r.crsM && /^\d{3}/.test(r.crsM)) check('Curso magnético', r.crsM.slice(0, 3), L.crs, v => v + 'º');
        if (r.dist && /^\d/.test(r.dist)) {
          if (hold) {
            const v = r.dist.replace(/\.0$/, '');
            const lab = pg.runs.find(x => new RegExp('^' + v.replace('.', '\\.') + '(\\.0)?NM$').test(x.t));
            out.push(F({ ...base, ref, seq: r.seq, field: 'Distancia de alejamiento', expected: r.dist + ' NM', found: lab ? lab.s : '—', status: lab ? 'OK' : 'NO ENCONTRADO', pos: lab || (B[0] || null) }));
          } else check('Distancia (NM)', r.dist, L.dist, v => v + ' NM');
        }
      }
    }
    // Asignación global: pares (tramo, rótulo con el mismo valor) ordenados por distancia, sin repetir rótulo.
    const used = new Set(), got = new Map();
    const pairs = [];
    pending.forEach((q, qi) => { for (const c of q.combos) for (const lab of q.labels) { if (lab.v !== q.val) continue; const d = q.near(lab, c); if (d != null) pairs.push({ qi, lab, d }); } });
    pairs.sort((x, y) => x.d - y.d);
    for (const pr of pairs) { if (got.has(pr.qi) || used.has(pr.lab)) continue; got.set(pr.qi, pr.lab); used.add(pr.lab); }
    pending.forEach((q, qi) => {
      const { ref, seq, field, val, labels, fmt, combos, near } = q;
      if (got.has(qi)) { out.push(F({ ...base, ref, seq, field, expected: fmt(val), found: fmt(val), status: 'OK', pos: got.get(qi) })); return; }
      if (!combos.length) {
        const any = labels.find(l => l.v === val);
        out.push(F({ ...base, ref, seq, field, expected: fmt(val), found: any ? fmt(any.v) + ' (sin vincular)' : '—', status: any ? 'REVISAR' : 'NO ENCONTRADO',
          note: any ? 'Falta un fijo rotulado: el valor está en la carta pero no se puede asociar al tramo' : 'Falta un fijo rotulado y el valor no aparece en la carta', pos: any || null }));
        return;
      }
      let best = null, shared = null;
      for (const c of combos) for (const lab of labels) {
        const d = near(lab, c); if (d == null) continue;
        if (lab.v === val) { if (!shared || d < shared.d) shared = { lab, d }; continue; }
        if (used.has(lab)) continue;
        if (!best || d < best.d) best = { lab, d };
      }
      if (best) out.push(F({ ...base, ref, seq, field, expected: fmt(val), found: fmt(best.lab.v), status: 'DIFERENCIA', note: 'El rótulo junto al tramo tiene otro valor', pos: best.lab }));
      else if (shared) out.push(F({ ...base, ref, seq, field, expected: fmt(val), found: fmt(val) + ' (rótulo compartido)', status: 'REVISAR', note: 'El único rótulo con este valor ya corresponde a otro tramo: confirmar que un solo rótulo cubre los dos', pos: shared.lab }));
      else {
        const elsewhere = labels.find(l => l.v === val && !used.has(l));
        out.push(F({ ...base, ref, seq, field, expected: fmt(val), found: elsewhere ? 'en otra zona de la carta' : '—', status: elsewhere ? 'REVISAR' : 'NO ENCONTRADO',
          note: elsewhere ? 'El valor existe en la carta pero no junto a este tramo' : 'No hay rótulo con este valor junto al tramo', pos: elsewhere || (combos[0] && combos[0][1]) }));
      }
    });
    // 4) Altitudes junto a los fijos
    const doneAlt = new Set();
    const txtAll = pg.runs.map(r => r.t).join(' ');
    const valNear = (lab, re) => { const c = pg.runs.filter(x => x !== lab && Math.abs(x.y - lab.y) < 3 && x.x > lab.x && x.x - lab.x < 90).sort((p, q) => p.x - q.x).map(x => (x.t.match(re) || [])[1]).filter(Boolean); return c[0]; };
    for (const r of t.rows) {
      const v = altVal(r.alt); if (!v) continue;
      const k = r.fix + '|' + r.alt; if (doneAlt.has(k)) continue; doneAlt.add(k);
      const ref = rowRef(r);
      if (/^RW\d/.test(r.fix) && r.alt.startsWith('@')) {
        const thrL = pg.runs.find(x => /THRELEV/.test(x.t)), rdhL = pg.runs.find(x => /^RDH/.test(x.t) || /RDH\d/.test(x.t));
        const thr = thrL && (thrL.t.match(/THRELEV(\d{2,5})/) || [])[1] || (thrL && valNear(thrL, /^(\d{2,5})'$/));
        const rdh = rdhL && (rdhL.t.match(/RDH(\d{2,3})/) || [])[1];
        if (thr && rdh) {
          const sum = +thr + +rdh;
          out.push(F({ ...base, ref, seq: r.seq, field: 'Altitud de umbral', expected: r.alt, found: `THR ${thr}' + RDH ${rdh}' = ${sum}'`, status: sum === +v ? 'OK' : 'DIFERENCIA', note: sum === +v ? '' : 'La altitud del umbral en la tabla no coincide con elevación del umbral + RDH de la carta', pos: rdhL }));
        } else out.push(F({ ...base, ref, seq: r.seq, field: 'Altitud de umbral', expected: r.alt, found: '—', status: 'REVISAR', note: 'No se encontraron elevación del umbral y RDH para verificar', pos: null }));
        continue;
      }
      const o = occ(r.fix);
      const near = [];
      for (const f of o) for (const a of L.alts) { const d = Math.hypot(a.x - f.x, a.y - f.y); if (d < opt.altRadius || (/MHA/.test(a.t) && d < opt.holdRadius)) near.push({ a, d }); }
      near.sort((p, q) => p.d - q.d);
      const hit = near.find(n => n.a.v === v);
      if (hit) {
        out.push(F({ ...base, ref, seq: r.seq, field: 'Altitud', expected: r.alt, found: hit.a.s, status: 'OK', note: 'Valor coincide; la simbología (sub/sobrerrayado) se verifica a ojo', pos: hit.a }));
        // Si el fijo está rotulado más de una vez, cada rótulo tiene que llevar una altitud de la tabla.
        const okVals = new Set(t.rows.filter(x => x.fix === r.fix).map(x => altVal(x.alt)).filter(Boolean));
        for (const f of o) {
          const n = L.alts.map(a => ({ a, d: Math.hypot(a.x - f.x, a.y - f.y) })).filter(z => z.d < opt.altRadius && !/MHA|MSA/.test(z.a.t)).sort((p, q) => p.d - q.d)[0];
          if (n && n.a !== hit.a && !okVals.has(n.a.v)) out.push(F({ ...base, ref, seq: r.seq, field: 'Altitud (otro rótulo del fijo)', expected: r.alt, found: n.a.s, status: 'REVISAR', note: 'Otro rótulo del mismo fijo muestra una altitud que no está en la tabla (¿error o cota de terreno?)', pos: n.a }));
        }
      }
      // Prioridad: un rótulo junto al fijo con otro valor pesa más que encontrar el valor en un texto.
      else if (near.length) out.push(F({ ...base, ref, seq: r.seq, field: 'Altitud', expected: r.alt, found: near[0].a.s, status: 'DIFERENCIA', note: 'La altitud rotulada junto al fijo es distinta', pos: near[0].a }));
      else if (new RegExp('\\b' + v + '(FT|\'|\\b)').test(pg.runs.map(x => x.s.toUpperCase()).join(' ')))
        out.push(F({ ...base, ref, seq: r.seq, field: 'Altitud', expected: r.alt, found: v + ' (en texto)', status: 'REVISAR', note: 'El valor figura en un texto de la carta (p.ej. frustrada) pero no junto al fijo', pos: o[0] || null }));
      else out.push(F({ ...base, ref, seq: r.seq, field: 'Altitud', expected: r.alt, found: '—', status: 'REVISAR', note: 'No se encontró altitud rotulada junto al fijo', pos: o[0] || null }));
    }
    // 5) Velocidades (presencia)
    const sp = new Set(t.rows.map(r => (r.speed.match(/(\d{3})/) || [])[1]).filter(Boolean));
    const allT = pg.runs.map(r => r.t).join(' ');
    for (const v of sp) {
      const lab = pg.runs.find(r => new RegExp('(MAX)?' + v + 'KT').test(r.t));
      out.push(F({ ...base, ref: 'Velocidad', field: 'Límite de velocidad', expected: v + ' KT', found: lab ? lab.s : '—', status: lab ? 'OK' : 'REVISAR', note: lab ? 'Presente en la carta (no se vincula a un fijo puntual)' : 'No se encontró el límite de velocidad en la carta', pos: lab || null }));
    }
    // 6) Texto de aproximación frustrada (inglés) vs tabla
    const ma = pg.runs.map(r => r.s).join(' ').match(/Missed Approach:[^]*?(?=Aproximaci|$)/i);
    if (ma) {
      const re = /course\s+(\d{3})º?\s+(?:to|until)\s+([A-Z]{2}\d{3}|[A-Z]{5})/gi; let m;
      while ((m = re.exec(ma[0]))) {
        const row = t.rows.find(r => r.fix === m[2].toUpperCase() && r.crsM && r.crsM.startsWith(m[1]));
        const anyRow = t.rows.find(r => r.fix === m[2].toUpperCase() && /^\d/.test(r.crsM));
        out.push(F({ ...base, ref: 'Frustrada → ' + m[2].toUpperCase(), field: 'Curso en texto de frustrada', expected: anyRow ? anyRow.crsM + 'º' : '—', found: m[1] + 'º', status: row ? 'OK' : (anyRow ? 'DIFERENCIA' : 'REVISAR'), note: row ? '' : (anyRow ? 'El texto de la frustrada no coincide con la tabla' : 'Fijo del texto no encontrado en la tabla') }));
      }
    }
    // 7) Curso de aproximación final
    const fin = pg.runs.find(r => /FINALAPCHCRS/.test(r.t));
    if (fin) {
      const near = pg.runs.filter(r => /^\d{3}º$/.test(r.t) && Math.abs(r.x - fin.x) < 60 && r.y > fin.y && r.y - fin.y < 25).sort((a, b) => a.y - b.y)[0];
      const ffix = t.rows.find(r => /^(FAP|FAF)$/.test(r.fix)) ? null : null;
      const finalRows = t.rows.filter(r => /^RW/.test(r.fix) && /^\d/.test(r.crsM));
      if (near && finalRows.length) {
        const v = near.t.slice(0, 3);
        out.push(F({ ...base, ref: 'Aproximación final', field: 'FINAL APCH CRS', expected: finalRows[0].crsM + 'º', found: near.t, status: finalRows[0].crsM.startsWith(v) ? 'OK' : 'DIFERENCIA', pos: near }));
      }
    }
    return out;
  }


  // Agrupa rótulos sin pareja de A y de B: enlace simple entre renglones a < LINK (coordenadas normalizadas),
  // y después une un grupo de A con uno de B si sus cajas están a < NEAR (la misma leyenda movida un poco).
  function textBlocks(RA, RB, LINK = 0.03, NEAR = 0.07) {
    const P = RA.map(r => ({ r, s: 'A' })).concat(RB.map(r => ({ r, s: 'B' })));
    const par = P.map((_, i) => i), f = i => (par[i] === i ? i : (par[i] = f(par[i])));
    for (let i = 0; i < P.length; i++) for (let j = i + 1; j < P.length; j++)
      if (P[i].s === P[j].s && Math.hypot(P[i].r.nx - P[j].r.nx, P[i].r.ny - P[j].r.ny) < LINK) par[f(j)] = f(i);
    const box = idx => { const xs = idx.map(i => P[i].r.nx), ys = idx.map(i => P[i].r.ny); return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) }; };
    const gap = (a, b) => Math.hypot(Math.max(0, a.x0 - b.x1, b.x0 - a.x1), Math.max(0, a.y0 - b.y1, b.y0 - a.y1));
    const G = new Map(); P.forEach((_, i) => { const r = f(i); if (!G.has(r)) G.set(r, []); G.get(r).push(i); });
    const gs = [...G.values()].map(idx => ({ idx, side: P[idx[0]].s, b: box(idx) }));
    // emparejar grupos A con grupos B por cercanía (el más cercano primero)
    const cand = [];
    gs.forEach((a, i) => gs.forEach((b, j) => { if (a.side === 'A' && b.side === 'B') { const d = gap(a.b, b.b); if (d < NEAR) cand.push({ i, j, d }); } }));
    cand.sort((x, y) => x.d - y.d);
    const took = new Set(), out = [];
    for (const c of cand) { if (took.has(c.i) || took.has(c.j)) continue; took.add(c.i); took.add(c.j); out.push([gs[c.i], gs[c.j]]); }
    gs.forEach((g, i) => { if (!took.has(i)) out.push([g]); });
    const ord = (p, q) => (Math.abs(p.ny - q.ny) > 0.004 ? p.ny - q.ny : p.nx - q.nx);
    return out.map(list => ({
      A: list.filter(g => g.side === 'A').flatMap(g => g.idx.map(i => P[i].r)).sort(ord),
      B: list.filter(g => g.side === 'B').flatMap(g => g.idx.map(i => P[i].r)).sort(ord),
    }));
  }


  // ¿a y b son el mismo valor con distinta resolución? Mismo "esqueleto" no numérico y cada número
  // del más preciso, redondeado a los decimales del otro, da igual. Ej.: "245108.16S" ≈ "245108.2S".
  function sameAtResolution(a, b) {
    if (a === b) return false;
    const re = /\d+(?:\.\d+)?/g, sk = s => s.replace(re, '#').replace(/\s+/g, '');
    if (sk(a) !== sk(b)) return false;
    const na = a.match(re) || [], nb = b.match(re) || [];
    if (!na.length || na.length !== nb.length) return false;
    const dec = x => (x.split('.')[1] || '').length;
    return na.every((x, i) => {
      const y = nb[i], dx = dec(x), dy = dec(y);
      if (Math.floor(+x) !== Math.floor(+y) && Math.round(+x) !== Math.round(+y) && dx === dy) return false;
      const d = Math.min(dx, dy);
      return (+x).toFixed(d) === (+y).toFixed(d) && (dx !== dy || x === y);
    });
  }

  /* --- Carta vs carta (texto) --- */
  function compareChartsText(pA, pB, opt) {
    const out = [];
    const norm = (pg, r) => ({ ...r, nx: r.x / pg.W, ny: r.y / pg.H });
    const skip = r => r.t.length < 2 && !/\d/.test(r.t);
    const inFrame = r => r.ny < 0.045 || r.ny > 0.955;
    // Rótulos dibujados con fuentes sin mapeo Unicode (Type3 de MicroStation) salen como basura
    // ("ï»¿1", "»¿"). No se comparan como texto: se marcan para control visual en la superposición.
    const A1 = pA.runs.filter(r => !skip(r)).map(r => norm(pA, r)), B1 = pB.runs.filter(r => !skip(r)).map(r => norm(pB, r));
    const illA = A1.filter(r => illegible(r.s)), illB = B1.filter(r => illegible(r.s));
    const A0 = A1.filter(r => !illegible(r.s)), B0 = B1.filter(r => !illegible(r.s));
    const near2 = (r, q) => Math.hypot(r.nx - q.nx, r.ny - q.ny) < opt.chartPosTol * 1.5;
    // Solo cuentan los ilegibles SIN pareja en el otro archivo: si los dos tienen el mismo ilegible ahí,
    // no explica la falta de un rótulo legible (antes un cambio real junto a un ilegible quedaba en Revisar).
    const illAu = illA.filter(a => !illB.some(b => near2(a, b))), illBu = illB.filter(b => !illA.some(a => near2(a, b)));
    const nearIll = (r, list) => list.find(q => near2(r, q));
    const mg = compareMargins([marginInfo(pA)], [marginInfo(pB)], 'Carta vs carta', pA.proc);
    out.push(...mg);
    // resto del encabezado y del pie: si cambió algo que ningún campo explica, igual se avisa
    const fA = A0.filter(inFrame).map(r => r.s).join(' · '), fB = B0.filter(inFrame).map(r => r.s).join(' · ');
    const HF = ['Publicación', 'Página AIP', 'Edición', 'Fecha de vigencia', 'Responsable de publicación'];
    if (nrm(fA) !== nrm(fB) && !mg.some(f => HF.includes(f.field) && f.status !== 'OK'))
      out.push(F({ kind: 'Carta vs carta', ref: 'Margen', field: 'Encabezado / pie', expected: fA || '—', found: fB || '—', status: 'REVISAR', note: 'Cambió un texto del encabezado o del pie que no es edición, fecha ni página', page: pA.num, side: 'A' }));
    const A = A0.filter(r => !inFrame(r) && !isMarginRun(pA, r)), B = B0.filter(r => !inFrame(r) && !isMarginRun(pB, r));
    const usedB = new Set(), unA = [];
    const tol = opt.chartPosTol;
    for (const a of A) {
      let bi = -1, bd = 1e9;
      B.forEach((b, i) => { if (usedB.has(i) || b.t !== a.t) return; const d = Math.hypot(a.nx - b.nx, a.ny - b.ny); if (d < bd) { bd = d; bi = i; } });
      if (bi >= 0 && bd < tol) usedB.add(bi); else unA.push(a);
    }
    const unB = B.filter((b, i) => !usedB.has(i));
    const usedB2 = new Set(), moved = new Set();
    unA.forEach((a, ia) => {
      const i = unB.findIndex((b, k) => !usedB2.has(k) && b.t === a.t);
      if (i >= 0) { usedB2.add(i); moved.add(ia); out.push(F({ kind: 'Carta vs carta', ref: 'Rótulo', field: 'Posición', expected: a.s, found: unB[i].s, status: 'REVISAR', minor: true, note: 'Mismo texto en otra posición: cambio de ubicación (en general menor)', pos: a, posB: unB[i], page: pA.num, pageB: pB.num, side: 'A' })); }
    });
    // Mismo valor publicado con otra resolución (245108.2S vs 245108.16S, 254522.0S vs 254522.00S):
    // no es un error de dato, pero se informa para revisar (cerca = misma posición; lejos = además desplazado).
    unA.forEach((a, ia) => {
      if (moved.has(ia)) return;
      let bi = -1, bd = 1e9;
      unB.forEach((b, k) => { if (usedB2.has(k) || !sameAtResolution(a.s, b.s)) return; const d = Math.hypot(a.nx - b.nx, a.ny - b.ny); if (d < bd) { bd = d; bi = k; } });
      if (bi < 0 || bd > 0.15) return;
      usedB2.add(bi); moved.add(ia);
      out.push(F({ kind: 'Carta vs carta', ref: 'Rótulo', field: 'Resolución', expected: a.s, found: unB[bi].s, status: 'REVISAR', minor: bd >= tol * 1.5,
        note: 'Mismo valor con distinta cantidad de decimales (el más preciso redondea al otro)' + (bd >= tol * 1.5 ? '; además cambió de ubicación' : ''), pos: a, posB: unB[bi], page: pA.num, pageB: pB.num, side: 'A' }));
    });
    // Restos sin pareja (los ilegibles se resuelven después, solo si no hay contraparte legible)
    const keepA = unA.filter((_, ia) => !moved.has(ia)), keepB = unB.filter((_, i) => !usedB2.has(i));
    // Agrupación en bloques: renglones cercanos que cambiaron (p.ej. una leyenda completa)
    // se informan como UN hallazgo con el texto entero de A y de B, en vez de renglones sueltos mal emparejados.
    for (const g of textBlocks(keepA, keepB)) {
      const As = g.A, Bs = g.B;
      const posOf = r => r.side === 'B' ? { x: r.nx * pA.W, y: r.ny * pA.H } : r;
      const txt = L => L.length ? L.map(r => r.s).join(' / ') : '—';
      if (As.length + Bs.length >= 3 || As.length >= 2 || Bs.length >= 2) {
        out.push(F({ kind: 'Carta vs carta', ref: 'Bloque de texto', field: 'Bloque', expected: txt(As), found: txt(Bs), status: 'DIFERENCIA',
          note: `Bloque de texto distinto: ${As.length} renglón(es) en A, ${Bs.length} en B` + (As.length && Bs.length ? '' : As.length ? ' (falta en B)' : ' (nuevo en B)'),
          pos: As[0] || posOf({ ...Bs[0], side: 'B' }), posB: Bs[0], page: pA.num, pageB: pB.num, side: As.length ? 'A' : 'B' }));
      } else if (As.length && Bs.length) {
        out.push(F({ kind: 'Carta vs carta', ref: 'Rótulo', field: 'Texto', expected: As[0].s, found: Bs[0].s, status: 'DIFERENCIA', note: 'Texto cambiado en la misma posición', pos: As[0], posB: Bs[0], page: pA.num, pageB: pB.num, side: 'A' }));
      } else if (As.length && nearIll(As[0], illBu)) {
        out.push(F({ kind: 'Carta vs carta', ref: 'Rótulo', field: 'Texto', expected: As[0].s, found: '(ilegible en B)', status: 'REVISAR', note: 'En esa posición B tiene un rótulo con fuente no legible como texto: verificar en la superposición', pos: As[0], page: pA.num, side: 'A' }));
      } else if (Bs.length && !As.length && nearIll(Bs[0], illAu)) {
        const b = Bs[0];
        out.push(F({ kind: 'Carta vs carta', ref: 'Rótulo', field: 'Texto', expected: '(ilegible en A)', found: b.s, status: 'REVISAR', note: 'En esa posición A tiene un rótulo con fuente no legible como texto: verificar en la superposición', pos: { x: b.nx * pA.W, y: b.ny * pA.H }, posB: b, pageB: pB.num, side: 'B' }));
      } else if (As.length) {
        out.push(F({ kind: 'Carta vs carta', ref: 'Rótulo', field: 'Texto', expected: As[0].s, found: '—', status: 'DIFERENCIA', note: 'Texto presente solo en A (o desplazado)', pos: As[0], page: pA.num, side: 'A' }));
      } else {
        const b = Bs[0];
        out.push(F({ kind: 'Carta vs carta', ref: 'Rótulo', field: 'Texto', expected: '—', found: b.s, status: 'DIFERENCIA', note: 'Texto presente solo en B (o desplazado)', pos: { x: b.nx * pA.W, y: b.ny * pA.H }, posB: b, pageB: pB.num, side: 'B' }));
      }
    }
    out.push(F({ kind: 'Carta vs carta', ref: 'Resumen', field: 'Rótulos de A iguales en B', expected: String(A.length), found: `${A.length - unA.length} de ${A.length}`, status: unA.length || unB.length ? 'REVISAR' : 'OK', note: `${unA.length} solo en A o cambiados · ${unB.length} solo en B o cambiados` }));
    if (illA.length || illB.length) out.push(F({ kind: 'Carta vs carta', ref: 'Resumen', field: 'Rótulos no legibles como texto', expected: `A: ${illA.length}`, found: `B: ${illB.length}`, status: 'REVISAR', note: 'Fuente sin mapeo de caracteres (típico de cursos y marcas de lat/long exportados de MicroStation). Esos rótulos solo se controlan en la superposición gráfica.' }));
    return out;
  }


  /* --- Diferencia gráfica (carta vs carta) sobre píxeles RGBA ---
     Común al navegador (canvas) y a Node (PNG). A y B: { data, w, h } ya rasterizados al mismo ancho.
     sc = píxeles por punto PDF (para devolver las cajas en coordenadas de la página). */
  function darkMask(d, w, h) {
    const m = new Uint8Array(w * h);
    for (let i = 0, j = 0; j < m.length; i += 4, j++) m[j] = (d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11) < 140 ? 1 : 0;
    return m;
  }
  function dilate(m, w, h, r) {
    const t = new Uint8Array(m.length), o = new Uint8Array(m.length);
    for (let y = 0; y < h; y++) { let run = -1e9; for (let x = 0; x < w; x++) { if (m[y * w + x]) run = x; t[y * w + x] = x - run <= r ? 1 : 0; } run = 1e9; for (let x = w - 1; x >= 0; x--) { if (m[y * w + x]) run = x; if (run - x <= r) t[y * w + x] = 1; } }
    for (let x = 0; x < w; x++) { let run = -1e9; for (let y = 0; y < h; y++) { if (t[y * w + x]) run = y; o[y * w + x] = y - run <= r ? 1 : 0; } run = 1e9; for (let y = h - 1; y >= 0; y--) { if (t[y * w + x]) run = y; if (run - y <= r) o[y * w + x] = 1; } }
    return o;
  }

  /* Imágenes de reporte separadas por estado: "Diferencias" (DIFERENCIA y NO ENCONTRADO) y "Para revisar".
     Fondo = carta A atenuada; encima, los píxeles reales de la superposición SOLO en las zonas de los hallazgos
     de ese grupo (así un cambio "para revisar" no ensucia la imagen de diferencias y viceversa).
     base: {data,w,h} de la carta A; vis: {pixels,w,h} de pixelDiff (misma escala) o null; sc: px por punto. */
  const LAYERS = [{ key: 'dif', label: 'Diferencias', st: ['DIFERENCIA', 'NO ENCONTRADO'] }, { key: 'rev', label: 'Para revisar', st: ['REVISAR'] }];
  function statusLayers(base, vis, sc, findings) {
    const w = base.w, h = vis ? Math.min(base.h, vis.h) : base.h, PAD = 14; // ventana de 14 pt alrededor de un rótulo
    return LAYERS.map(g => {
      const fs = findings.filter(f => g.st.includes(f.status));
      const px = new Uint8ClampedArray(w * h * 4);
      for (let i = 0; i < w * h * 4; i += 4) { px[i] = 255 - (255 - base.data[i]) * 0.38; px[i + 1] = 255 - (255 - base.data[i + 1]) * 0.38; px[i + 2] = 255 - (255 - base.data[i + 2]) * 0.38; px[i + 3] = 255; }
      const zones = f => f.zones || (f.box ? [f.box] : []);
      if (vis) for (const f of fs) {
        const rs = zones(f).map(b => [b.x - 3, b.y - 3, b.x + b.w + 3, b.y + b.h + 3]);
        if (!rs.length && f.pos) rs.push([f.pos.x - PAD, f.pos.y - PAD, f.pos.x + PAD, f.pos.y + PAD]);
        // solo los píxeles de la capa que corresponde al hallazgo: verde para color, magenta/azul para el resto
        const want = f.field === 'Relleno o color' ? (r, g, b) => r === 0 && g === 166 && b === 110 : (r, g, b) => (r === 214 && g === 20 && b === 98) || (r === 20 && g === 96 && b === 214);
        for (const [x0, y0, x1, y1] of rs) {
          const X0 = Math.max(0, Math.floor(x0 * sc)), Y0 = Math.max(0, Math.floor(y0 * sc)), X1 = Math.min(w - 1, Math.ceil(x1 * sc)), Y1 = Math.min(h - 1, Math.ceil(y1 * sc));
          for (let y = Y0; y <= Y1; y++) for (let x = X0; x <= X1; x++) {
            const k = (y * w + x) * 4, q = (y * vis.w + x) * 4;
            if (!want(vis.pixels[q], vis.pixels[q + 1], vis.pixels[q + 2])) continue;
            px[k] = vis.pixels[q]; px[k + 1] = vis.pixels[q + 1]; px[k + 2] = vis.pixels[q + 2];
          }
        }
      }
      return { key: g.key, label: g.label, n: fs.length, pixels: px, w, h,
        marks: fs.filter(f => f.pos).map(f => ({ n: f.n, status: f.status, x: f.pos.x * sc, y: f.pos.y * sc })),
        boxes: fs.flatMap(f => zones(f).map(b => ({ n: f.n, status: f.status, x: b.x * sc, y: b.y * sc, w: b.w * sc, h: b.h * sc }))),
        unplaced: fs.filter(f => !f.pos && !f.box).map(f => f.n) };
    });
  }

  /* Nombre aproximado de un color de carta, para describir cambios de relleno sin abrir la superposición. */
  function colorName(r, g, b) {
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    if (mx - mn < 16) return mx >= 250 ? 'blanco' : mx >= 225 ? 'gris muy claro' : mx >= 140 ? 'gris' : 'negro';
    if (b >= r + 20 && b >= g - 12) return 'celeste o azul';
    if (g > r + 10 && g > b + 10) return 'verde';
    if (r > g + 8 && g > b + 8) return r - b > 90 ? 'marrón (relieve)' : 'beige (relieve)';
    if (r > 150 && g > 150 && b < r - 50) return 'amarillo';
    if (r > g + 40 && b > g + 20) return 'magenta';
    return 'otro color';
  }
  const COLOR_HINT = k => /celeste/.test(k) ? 'Posible hidrografía (ríos, espejos de agua) agregada o quitada.'
    : /^blanco → gris|^gris[^→]* → blanco/.test(k) ? 'Posible relleno de pista o de zona urbana (opaco vs. transparente).'
    : /relieve/.test(k) ? 'Posible cambio en el sombreado de relieve o en la curva de nivel.' : 'Cambio de color o de relleno.';
  /* Hallazgos de la superposición: una fila por zona de trazo y, para color, una fila por tipo de cambio
     (agrupa todas las zonas con el mismo par de colores: p.ej. toda la hidrografía quitada sale en una fila). */
  function drawingFindings(boxes, symbols, ctx) {
    const out = symbolFindings(symbols || [], ctx), groups = new Map();
    // una zona de trazo chica que solo contiene un símbolo ya informado no se repite como "Dibujo"
    const isSym = bx => bx.w <= 30 && bx.h <= 30 && out.some(f => f.pos.x >= bx.x - 2 && f.pos.x <= bx.x + bx.w + 2 && f.pos.y >= bx.y - 2 && f.pos.y <= bx.y + bx.h + 2);
    boxes.forEach((bx, k) => {
      if (bx.kind !== 'color') {
        if (isSym(bx)) return; out.push({ kind: 'Carta vs carta', ref: 'Zona gráfica ' + (k + 1), field: 'Dibujo', expected: '—', found: bx.frac + ' % de píxeles distintos', status: 'REVISAR', note: 'Diferencia de trazo o símbolo (ver superposición: magenta = solo en A, azul = solo en B)', pos: { x: bx.cx, y: bx.cy }, box: bx }); return; }
      if (!groups.has(bx.change)) groups.set(bx.change, []);
      groups.get(bx.change).push(bx);
    });
    for (const [chg, zs] of groups) {
      const big = zs.reduce((p, q) => q.px > p.px ? q : p), [ca, cb] = chg.split(' → '), n = zs.reduce((t, z) => t + z.px, 0);
      // Hidrografía en un solo archivo (celeste de un lado y no del otro): es contenido de la carta que se agregó
      // o se perdió, no un cambio de estilo. Va como DIFERENCIA (confirmado en SASA: no era intencional).
      const hidro = /celeste/.test(ca) !== /celeste/.test(cb);
      out.push({ kind: 'Carta vs carta', ref: zs.length === 1 ? 'Zona de color' : `${zs.length} zonas de color`, field: 'Relleno o color', expected: ca, found: cb,
        status: hidro ? 'DIFERENCIA' : 'REVISAR', note: `${hidro ? `Hidrografía (ríos, espejos de agua) ${/celeste/.test(ca) ? 'presente en A y ausente en B' : 'presente en B y ausente en A'}.` : COLOR_HINT(chg)} ${n} píx. en ${zs.length} zona${zs.length > 1 ? 's' : ''}; en la superposición, en verde.`, pos: { x: big.cx, y: big.cy }, box: big, zones: zs });
    }
    return out;
  }
  /* ---------- Simbología de puntos significativos (AIP GEN 2.3) ----------
     Catálogo de símbolos dibujado con la geometría medida en las cartas de SASA (estrella de 4 puntas: círculo
     r 3,1 pt + puntas a 5 pt; FAF: cuatro lóbulos en diagonal; VOR/DME: rectángulo 9,3 x 7,7 con hexágono) y,
     para los que no hay muestra, con la notación de la tabla "Funcionalidad de puntos significativos":
     abierto = facultativo, lleno = obligatorio, con círculo = sobrevuelo. real = 1 si se calibró con una carta.
     Se buscan por correlación normalizada sobre la tinta (negro = 1, papel y rellenos claros = 0). */
  const SYM_W = 0.45;
  const segD = (x, y, a, b) => { const vx = b[0] - a[0], vy = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * vx + (y - a[1]) * vy) / (vx * vx + vy * vy))); return Math.hypot(x - a[0] - t * vx, y - a[1] - t * vy); };
  const inPoly = (x, y, P) => { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) if ((P[i][1] > y) !== (P[j][1] > y) && x < (P[j][0] - P[i][0]) * (y - P[i][1]) / (P[j][1] - P[i][1]) + P[i][0]) c = !c; return c; };
  const polyD = (x, y, P) => { let d = 1e9; for (let i = 0, j = P.length - 1; i < P.length; j = i++) d = Math.min(d, segD(x, y, P[j], P[i])); return d; };
  const sRing = r => (x, y) => Math.abs(Math.hypot(x, y) - r) <= SYM_W / 2;
  const sDisc = r => (x, y) => Math.hypot(x, y) <= r;
  const sFill = P => (x, y) => inPoly(x, y, P);
  const sLine = P => (x, y) => polyD(x, y, P) <= SYM_W / 2;
  const sAny = (...f) => (x, y) => f.some(g => g(x, y));
  const SPIKES = [[0, -1], [1, 0], [0, 1], [-1, 0]].map(([ux, uy]) => [[5 * ux, 5 * uy], [2.7 * ux - 1.55 * uy, 2.7 * uy + 1.55 * ux], [2.7 * ux + 1.55 * uy, 2.7 * uy - 1.55 * ux]]);
  const STAR_OPEN = sAny(sRing(3.1), ...SPIKES.map(([t, a, b]) => (x, y) => Math.hypot(x, y) > 3.1 && Math.min(segD(x, y, t, a), segD(x, y, t, b)) <= SYM_W / 2));
  const STAR_FULL = sAny(sDisc(3.1), ...SPIKES.map(sFill));
  const TRI = [[0, -2.9], [2.5, 1.45], [-2.5, 1.45]];
  const HEX = [[-4.55, 0], [-2.28, -3.85], [2.28, -3.85], [4.55, 0], [2.28, 3.85], [-2.28, 3.85]];
  const RECT = [[-4.65, -3.85], [4.65, -3.85], [4.65, 3.85], [-4.65, 3.85]];
  const SQ = [[-3.85, -3.85], [3.85, -3.85], [3.85, 3.85], [-3.85, 3.85]];
  const FAF = (x, y) => { if (Math.hypot(x, y) <= 0.55) return true; const a = (Math.abs(x) + Math.abs(y)) / Math.SQRT2, p = Math.abs(Math.abs(x) - Math.abs(y)) / Math.SQRT2; return a <= 4.1 && p <= (a < 1.8 ? 0.28 : 0.28 + (a - 1.8) / 2.3 * 1.04); };
  const NDB = c => (x, y) => { const r = Math.hypot(x, y); if (c && r <= 1) return true; if (r < 1.6 || r > 4.4) return false; const k = Math.round((r - 1.6) / 0.7); return Math.abs(r - 1.6 - k * 0.7) < 0.22 && Math.abs(((Math.atan2(y, x) * r) % 0.7 + 0.7) % 0.7 - 0.35) < 0.22; };
  // [id, nombre GEN 2.3, forma, radio (pt), calibrado con carta real]
  const SYMBOLS = [
    ['WPT_PASO_F', 'WPT de paso facultativo (fly-by, estrella abierta)', STAR_OPEN, 5.2, 1],
    ['WPT_PASO_O', 'WPT de paso obligatorio (fly-by, estrella llena)', STAR_FULL, 5.2, 1],
    ['WPT_SOBRE_F', 'WPT de sobrevuelo facultativo (fly-over, estrella abierta en círculo)', sAny(STAR_OPEN, sRing(5.3)), 5.6, 0],
    ['WPT_SOBRE_O', 'WPT de sobrevuelo obligatorio (fly-over, estrella llena en círculo)', sAny(STAR_FULL, sRing(5.3)), 5.6, 0],
    ['TRI_F', 'Notificación facultativa / INT (triángulo abierto)', sLine(TRI), 3.2, 0],
    ['TRI_O', 'Notificación obligatoria / INT (triángulo lleno)', sFill(TRI), 3.2, 1],
    ['TRI_SOBRE_F', 'Notificación facultativa de sobrevuelo (triángulo abierto en círculo)', sAny(sLine(TRI), sRing(4.4)), 4.7, 0],
    ['TRI_SOBRE_O', 'Notificación obligatoria de sobrevuelo (triángulo lleno en círculo)', sAny(sFill(TRI), sRing(4.4)), 4.7, 0],
    ['VOR_F', 'VOR facultativo (hexágono abierto)', sAny(sLine(HEX), sDisc(0.7)), 4.8, 0],
    ['VOR_O', 'VOR obligatorio (hexágono lleno)', sFill(HEX), 4.8, 0],
    ['VORDME_F', 'VOR/DME facultativo (hexágono abierto en rectángulo)', sAny(sLine(RECT), sLine(HEX), sDisc(0.7)), 5, 0],
    ['VORDME_O', 'VOR/DME obligatorio (hexágono lleno en rectángulo)', sAny(sLine(RECT), sFill(HEX)), 5, 1],
    ['DME', 'DME (cuadrado con punto)', sAny(sLine(SQ), sDisc(0.7)), 4.1, 0],
    ['NDB_F', 'NDB facultativo (círculos de puntos)', NDB(false), 4.6, 0],
    ['NDB_O', 'NDB obligatorio (círculos de puntos con centro lleno)', NDB(true), 4.6, 0],
    ['FAF', 'FAF / FAP (punto de referencia de aproximación final)', FAF, 3.9, 1],
    ['ATS_MET', 'Notificación ATS/MET obligatoria (triángulo lleno en cuadrado)', sAny(sLine(SQ), sFill(TRI)), 4.1, 0]
  ];
  // umbral de correlación para dar un símbolo por reconocido (el FAF y la estrella abierta tienen más trazos
  // finos y quedan más bajos aun siendo idénticos; las flechas de rumbo llegan a ~0,73 contra el triángulo)
  const SYM_MIN = { FAF: 0.7, WPT_PASO_F: 0.72 }, symThr = id => SYM_MIN[id] || 0.8, SYM_SAME = 0.55;
  const tplCache = new Map();
  function symTemplates(sc) {
    const key = sc.toFixed(3);
    if (tplCache.has(key)) return tplCache.get(key);
    const out = [];
    for (const [id, label, f, ext, real] of SYMBOLS) for (const s of [0.88, 1, 1.14]) {
      const R = Math.ceil((ext * s + 1.3) * sc), n = 2 * R + 1, cov = new Float32Array(n * n), v = new Float32Array(n * n);
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { let c = 0; for (let b = 0; b < 4; b++) for (let a = 0; a < 4; a++) if (f((i - R + (a + 0.5) / 4 - 0.5) / sc / s, (j - R + (b + 0.5) / 4 - 0.5) / sc / s)) c++; cov[j * n + i] = c / 16; }
      let m = 0; for (const x of cov) m += x; m /= cov.length; let ss = 0; for (let k = 0; k < cov.length; k++) { v[k] = cov[k] - m; ss += v[k] * v[k]; }
      out.push({ id, label, real, s, R, n, cov, v, norm: Math.sqrt(ss) });
    }
    tplCache.set(key, out);
    return out;
  }
  function inkMap(data, w, h) {
    const o = new Float32Array(w * h);
    for (let k = 0; k < w * h; k++) { const g = 0.3 * data[4 * k] + 0.59 * data[4 * k + 1] + 0.11 * data[4 * k + 2]; o[k] = Math.max(0, Math.min(1, (190 - g) / 130)); }
    return o;
  }
  function integ(I, w, h) {
    const W = w + 1, S = new Float64Array(W * (h + 1)), Q = new Float64Array(W * (h + 1));
    for (let y = 0; y < h; y++) { let a = 0, b = 0; for (let x = 0; x < w; x++) { const v = I[y * w + x]; a += v; b += v * v; S[(y + 1) * W + x + 1] = S[y * W + x + 1] + a; Q[(y + 1) * W + x + 1] = Q[y * W + x + 1] + b; } }
    return { I, w, h, S, Q };
  }
  function ncc(M, cx, cy, T) {
    const { I, w, h } = M, R = T.R, n = T.n, W = w + 1;
    if (cx - R < 0 || cy - R < 0 || cx + R >= w || cy + R >= h) return -1;
    const x0 = cx - R, y0 = cy - R, bx = A => A[(y0 + n) * W + x0 + n] - A[y0 * W + x0 + n] - A[(y0 + n) * W + x0] + A[y0 * W + x0];
    const s = bx(M.S), va = bx(M.Q) - s * s / (n * n);
    if (va < 0.5) return 0;
    let st = 0;
    for (let j = 0; j < n; j++) { const row = (y0 + j) * w + x0, tr = j * n; for (let i = 0; i < n; i++) st += I[row + i] * T.v[tr + i]; }
    return st / (Math.sqrt(va) * T.norm);
  }
  // mejor símbolo alrededor de (cx,cy) px buscando ±rad px: pasada gruesa a escala 1 y se afinan las 3 mejores familias
  function symClassify(M, cx, cy, TS, rad, only) {
    const fam = new Map();
    for (const T of TS) { if (only && T.id !== only) continue; if (!fam.has(T.id)) fam.set(T.id, []); fam.get(T.id).push(T); }
    const coarse = [];
    for (const [id, L] of fam) {
      const T = L[1] || L[0]; let bt = { score: -1, x: cx, y: cy };
      for (let dy = -rad; dy <= rad; dy += 2) for (let dx = -rad; dx <= rad; dx += 2) { const v = ncc(M, cx + dx, cy + dy, T); if (v > bt.score) bt = { score: v, x: cx + dx, y: cy + dy }; }
      coarse.push({ id, L, ...bt });
    }
    coarse.sort((a, b) => b.score - a.score);
    let best = { score: -1, x: cx, y: cy };
    for (const c of coarse.slice(0, only ? 1 : 3)) {
      if (!only && c.score < 0.45) break;
      for (const T of c.L) for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const v = ncc(M, c.x + dx, c.y + dy, T); if (v > best.score) best = { score: v, x: c.x + dx, y: c.y + dy, id: T.id, label: T.label, s: T.s, real: T.real }; }
    }
    return best;
  }
  /* Símbolos que cambian entre A y B. Candidatos: celdas donde la tinta suavizada difiere (no la máscara dilatada
     de la capa de trazo: un FAF borrado debajo del rayado de la senda queda "tapado" por la tolerancia de 2 px)
     y el centroide de esa diferencia (cae en el centro del símbolo aunque el centro esté vacío). En cada uno se
     reconoce el símbolo de cada lado y se pregunta al otro lado si tiene el mismo en el mismo lugar. */
  function symbolDiff(A, B, sc, align) {
    const w = A.w, h = Math.min(A.h, B.h), hB = B.h, { T, tx, off } = align;
    const IA = inkMap(A.data, w, A.h), IB0 = inkMap(B.data, B.w, hB), IB = new Float32Array(w * A.h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const q = off[Math.floor(y / T) * tx + Math.floor(x / T)], bx = x + q.dx, by = y + q.dy; IB[y * w + x] = bx < 0 || by < 0 || bx >= w || by >= hB ? 0 : IB0[by * w + bx]; }
    const blur = (I, r) => {
      const t = new Float32Array(w * h), u = new Float32Array(w * h), n = 2 * r + 1, cl = (v, m) => Math.min(m - 1, Math.max(0, v));
      for (let y = 0; y < h; y++) { let s = 0; for (let x = -r; x <= r; x++) s += I[y * w + cl(x, w)]; for (let x = 0; x < w; x++) { t[y * w + x] = s / n; s += I[y * w + cl(x + r + 1, w)] - I[y * w + cl(x - r, w)]; } }
      for (let x = 0; x < w; x++) { let s = 0; for (let y = -r; y <= r; y++) s += t[cl(y, h) * w + x]; for (let y = 0; y < h; y++) { u[y * w + x] = s / n; s += t[cl(y + r + 1, h) * w + x] - t[cl(y - r, h) * w + x]; } }
      return u;
    };
    const r0 = Math.max(1, Math.round(0.9 * sc)), bA = blur(IA, r0), bB = blur(IB, r0);
    const C = Math.max(4, Math.round(3 * sc)), gx = Math.ceil(w / C), gy = Math.ceil(h / C), hot = [];
    for (let j = 0; j < gy; j++) for (let i = 0; i < gx; i++) {
      let m = 0, mx = 0, my = 0;
      for (let y = j * C; y < Math.min(h, j * C + C); y++) for (let x = i * C; x < Math.min(w, i * C + C); x++) { const d = Math.abs(bA[y * w + x] - bB[y * w + x]); if (d > m) { m = d; mx = x; my = y; } }
      if (m > 0.2) hot.push({ x: mx, y: my, d: m, i, j });
    }
    const cells = new Map(); for (const c of hot) cells.set(c.j * gx + c.i, c);
    const cand = [], k6 = Math.ceil(6 * sc / C);
    for (const c of hot) {
      let sx = 0, sy = 0, sw = 0;
      for (let j = c.j - k6; j <= c.j + k6; j++) for (let i = c.i - k6; i <= c.i + k6; i++) { const q = cells.get(j * gx + i); if (q && Math.hypot(q.x - c.x, q.y - c.y) <= 6 * sc) { sx += q.x * q.d; sy += q.y * q.d; sw += q.d; } }
      cand.push({ x: Math.round(sx / sw), y: Math.round(sy / sw), d: c.d + 1 }, c);
    }
    cand.sort((p, q) => q.d - p.d);
    const TS = symTemplates(sc), MA = integ(IA, w, h), MB = integ(IB, w, h), rad = Math.round(3 * sc), r15 = Math.round(1.5 * sc);
    const G4 = 4 * sc, grid = new Map(), done = { A: [], B: [] }, out = [];
    const close = (c, R) => { const i0 = Math.floor(c.x / G4), j0 = Math.floor(c.y / G4); for (let j = j0 - 1; j <= j0 + 1; j++) for (let i = i0 - 1; i <= i0 + 1; i++) for (const p of grid.get(j * 1e5 + i) || []) if (Math.hypot(p.x - c.x, p.y - c.y) < R) return true; return false; };
    for (const c of cand) {
      if (c.y / h < 0.06 || c.y / h > 0.94 || close(c, (c.d > 1 ? 1.5 : 3) * sc)) continue;
      const key = Math.floor(c.y / G4) * 1e5 + Math.floor(c.x / G4); if (!grid.has(key)) grid.set(key, []); grid.get(key).push(c);
      const ca = symClassify(MA, c.x, c.y, TS, rad), cb = symClassify(MB, c.x, c.y, TS, rad);
      for (const [s, Mo, side] of [[ca, MB, 'A'], [cb, MA, 'B']]) {
        if (s.score < symThr(s.id) || done[side].some(p => Math.hypot(p.x - s.x, p.y - s.y) < 2.5 * sc)) continue;
        done[side].push({ x: s.x, y: s.y });
        const same = symClassify(Mo, s.x, s.y, TS, r15, s.id), alt = symClassify(Mo, s.x, s.y, TS, r15);
        const changed = alt.id && alt.id !== s.id && alt.score >= 0.9 * symThr(alt.id) && (same.score < SYM_SAME || alt.score - same.score >= 0.12);
        if (same.score >= SYM_SAME && !changed) continue;
        if (out.some(f => Math.hypot(f.px - s.x, f.py - s.y) < 3 * sc && (f.to || changed))) continue;
        out.push({ side, id: s.id, label: s.label, s: s.s, real: s.real, score: +s.score.toFixed(2), other: +same.score.toFixed(2),
          to: changed ? alt.id : null, toLabel: changed ? alt.label : null, toS: changed ? alt.s : null, toScore: +alt.score.toFixed(2), px: s.x, py: s.y, x: s.x / sc, y: s.y / sc });
      }
    }
    return out;
  }
  // pinta el símbolo en la superposición: magenta lo que está solo en A, azul lo que está solo en B
  function paintSymbols(px, w, h, sc, syms) {
    const TS = symTemplates(sc), get = (id, s) => TS.find(t => t.id === id && t.s === s);
    for (const f of syms) {
      const a = get(f.id, f.s), b = f.to ? get(f.to, f.toS) : null;
      const [TA, TB] = f.side === 'A' ? [a, b] : [b, a];
      const R = Math.max(TA ? TA.R : 0, TB ? TB.R : 0), at = (Tt, i, j) => { if (!Tt) return 0; const q = (j + Tt.R) * Tt.n + i + Tt.R; return Math.abs(i) <= Tt.R && Math.abs(j) <= Tt.R ? Tt.cov[q] : 0; };
      for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) {
        const x = f.px + i, y = f.py + j; if (x < 0 || y < 0 || x >= w || y >= h) continue;
        const ia = at(TA, i, j) >= 0.5, ib = at(TB, i, j) >= 0.5, k = (y * w + x) * 4;
        if (ia && !ib) { px[k] = 214; px[k + 1] = 20; px[k + 2] = 98; } else if (ib && !ia) { px[k] = 20; px[k + 1] = 96; px[k + 2] = 214; }
      }
    }
  }
  const SYM_FIX_RE = /^(?:[A-Z]{5}|[A-Z]{2}\d{3}|[A-Z]{3})$/, ROLE_RE = /^\((?:FAP|FAF|IAF|IF|MAPT|MAP|FACF|COP)\)$/i;
  function symbolName(x, y, runs) {
    let fix = null, role = null;
    for (const r of runs || []) {
      const s = r.s.trim(), d = Math.hypot(r.x - x, r.y - y);
      if (d > 26) continue;
      if (SYM_FIX_RE.test(s) && (!fix || d < fix.d)) fix = { s, d };
      if (ROLE_RE.test(s) && (!role || d < role.d)) role = { s: s.toUpperCase(), d };
    }
    return [fix && fix.s, role && role.s].filter(Boolean).join(' ') || 'Símbolo sin rótulo';
  }
  function symbolFindings(syms, ctx = {}) {
    return syms.map(f => {
      const name = symbolName(f.x, f.y, f.side === 'A' ? ctx.runsA : ctx.runsB);
      const [la, lb] = f.side === 'A' ? [f.label, f.to ? f.toLabel : 'sin símbolo'] : [f.to ? f.toLabel : 'sin símbolo', f.label];
      const cal = f.real ? '' : ' (plantilla sin muestra real en las cartas: confirmá a ojo)';
      const note = f.to ? `Cambió la simbología del punto (GEN 2.3): ${la} en A, ${lb} en B.${cal}`
        : `${f.label} presente solo en ${f.side} (GEN 2.3); en ${f.side === 'A' ? 'B' : 'A'} no hay símbolo en ese lugar.${cal} En la imagen: magenta = solo en A, azul = solo en B.`;
      const R = 6;
      return { kind: 'Carta vs carta', ref: name, field: 'Símbolo', expected: la, found: lb, status: f.real ? 'DIFERENCIA' : 'REVISAR', note,
        pos: { x: f.x, y: f.y }, box: { x: f.x - R, y: f.y - R, w: 2 * R, h: 2 * R, cx: f.x, cy: f.y }, score: f.score };
    });
  }
  function pixelDiff(A, B, sc) {
    const w = A.w, h = Math.min(A.h, B.h), hB = B.h;
    const mA = darkMask(A.data, A.w, A.h), mB = darkMask(B.data, B.w, B.h);
    const at = (m, ww, hh, x, y) => (x < 0 || y < 0 || x >= ww || y >= hh) ? 0 : m[y * ww + x];
    let best = { s: -1, dx: 0, dy: 0 };
    for (let dy = -24; dy <= 24; dy += 3) for (let dx = -24; dx <= 24; dx += 3) { let s = 0; for (let y = 0; y < h; y += 6) for (let x = 0; x < w; x += 3) if (mA[y * w + x] && at(mB, w, hB, x + dx, y + dy)) s++; if (s > best.s) best = { s, dx, dy }; }
    for (let dy = best.dy - 2; dy <= best.dy + 2; dy++) for (let dx = best.dx - 2; dx <= best.dx + 2; dx++) { let s = 0; for (let y = 0; y < h; y += 3) for (let x = 0; x < w; x += 2) if (mA[y * w + x] && at(mB, w, hB, x + dx, y + dy)) s++; if (s > best.s) best = { s, dx, dy }; }
    const dA = dilate(mA, w, A.h, 2), dB = dilate(mB, w, hB, 2);
    const T = 100, tx = Math.ceil(w / T), ty = Math.ceil(h / T), off = [];
    for (let j = 0; j < ty; j++) for (let i = 0; i < tx; i++) {
      let b2 = { s: -1, dx: best.dx, dy: best.dy };
      for (let dy = best.dy - 4; dy <= best.dy + 4; dy++) for (let dx = best.dx - 4; dx <= best.dx + 4; dx++) { let s = 0; for (let y = j * T; y < Math.min(h, j * T + T); y += 2) for (let x = i * T; x < Math.min(w, i * T + T); x += 2) if (mA[y * w + x] && at(mB, w, hB, x + dx, y + dy)) s++; if (s > b2.s || (s === b2.s && Math.abs(dx - best.dx) + Math.abs(dy - best.dy) < Math.abs(b2.dx - best.dx) + Math.abs(b2.dy - best.dy))) b2 = { s, dx, dy }; }
      off.push(b2);
    }
    const px = new Uint8ClampedArray(w * h * 4);
    const G = 20, gx = Math.ceil(w / G), gy = Math.ceil(h / G), cnt = new Uint32Array(gx * gy);
    let nDark = 0, nDiff = 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const o = off[Math.floor(y / T) * tx + Math.floor(x / T)], k = (y * w + x) * 4, a = mA[y * w + x];
      const bx = x + o.dx, by = y + o.dy, b = at(mB, w, hB, bx, by);
      let r = 255, g = 255, bl = 255;
      if (a) { nDark++; r = g = bl = 185; }
      const onlyA = a && !at(dB, w, hB, bx, by), onlyB = b && !dA[y * w + x];
      if (onlyA) { r = 214; g = 20; bl = 98; } else if (onlyB) { r = 20; g = 96; bl = 214; }
      if (onlyA || onlyB) { nDiff++; cnt[Math.floor(y / G) * gx + Math.floor(x / G)]++; }
      px[k] = r; px[k + 1] = g; px[k + 2] = bl; px[k + 3] = 255;
    }
    /* Capa de color: tonos claros que la máscara de tinta (gris < 140) no ve — rellenos de pista,
       hidrografía, grilla urbana, sombreado de relieve. Compara RGB con el mismo alineamiento y exige que
       el pixel de A no tenga ningún vecino 3x3 de B con color parecido (tolera 1 px de antialiasing). */
    const eA = dilate(mA, w, A.h, 1), eB = dilate(mB, w, hB, 1);
    const cnt2 = new Uint32Array(gx * gy), CT = 48, ST = 8, CMIN = 12, pairs = new Map();
    let nCol = 0;
    const dd = A.data, de = B.data;
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      const k = (y * w + x) * 4;
      if (px[k] !== 255 || px[k + 1] !== 255 || px[k + 2] !== 255) { if (!(px[k] === 185 && px[k + 1] === 185)) continue; }
      if (mA[y * w + x]) continue;
      const o = off[Math.floor(y / T) * tx + Math.floor(x / T)], bx = x + o.dx, by = y + o.dy;
      if (bx < 1 || by < 1 || bx >= w - 1 || by >= hB - 1 || at(mB, w, hB, bx, by)) continue;
      // bordes de tinta (antialiasing de textos y trazos negros): ya los cubre la capa de trazo y el texto
      if (eA[y * w + x] || at(eB, w, hB, bx, by)) continue;
      let best2 = 1e9;
      for (let j = -1; j <= 1 && best2 > CT; j++) for (let i = -1; i <= 1; i++) {
        const q = ((by + j) * w + bx + i) * 4;
        const dlt = Math.max(Math.abs(dd[k] - de[q]), Math.abs(dd[k + 1] - de[q + 1]), Math.abs(dd[k + 2] - de[q + 2]));
        if (dlt < best2) best2 = dlt;
      }
      // y al revés: un pixel de B sin vecino parecido en A (rasgo agregado en B). Basta con que falle uno de los dos.
      // cambio de relleno sutil (p.ej. pista blanca 255 vs. transparente sobre gris 244): diferencia exacta >= ST
      // en todo el vecindario 3x3, cosa que un borde corrido 1 px no produce
      let area = true;
      for (let j = -1; j <= 1 && area; j++) for (let i = -1; i <= 1; i++) {
        const p1 = ((y + j) * w + x + i) * 4, p2 = ((by + j) * w + bx + i) * 4;
        if (Math.max(Math.abs(dd[p1] - de[p2]), Math.abs(dd[p1 + 1] - de[p2 + 1]), Math.abs(dd[p1 + 2] - de[p2 + 2])) < ST) { area = false; break; }
      }
      if (best2 <= CT && !area) {
        const q0 = (by * w + bx) * 4;
        let best3 = 1e9;
        for (let j = -1; j <= 1 && best3 > CT; j++) for (let i = -1; i <= 1; i++) {
          const q = ((y + j) * w + x + i) * 4;
          const dlt = Math.max(Math.abs(de[q0] - dd[q]), Math.abs(de[q0 + 1] - dd[q + 1]), Math.abs(de[q0 + 2] - dd[q + 2]));
          if (dlt < best3) best3 = dlt;
        }
        if (best3 <= CT) continue;
      }
      nCol++; const cell = Math.floor(y / G) * gx + Math.floor(x / G); cnt2[cell]++;
      const q1 = (by * w + bx) * 4, key = colorName(dd[k], dd[k + 1], dd[k + 2]) + ' → ' + colorName(de[q1], de[q1 + 1], de[q1 + 2]);
      if (!pairs.has(cell)) pairs.set(cell, new Map()); const pm = pairs.get(cell); pm.set(key, (pm.get(key) || 0) + 1);
      px[k] = 0; px[k + 1] = 166; px[k + 2] = 110; // verde: relleno o color distinto
    }
    const zones = (cnt, minC, kind) => {
      const hot = new Uint8Array(gx * gy), seen = new Uint8Array(gx * gy), out = [];
      for (let i = 0; i < cnt.length; i++) hot[i] = cnt[i] >= minC ? 1 : 0;
      for (let i = 0; i < hot.length; i++) {
        if (!hot[i] || seen[i]) continue;
        const st = [i]; seen[i] = 1; let x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1, sum = 0; const zp = new Map();
        while (st.length) { const c = st.pop(), cx = c % gx, cy = (c - cx) / gx; x0 = Math.min(x0, cx); x1 = Math.max(x1, cx); y0 = Math.min(y0, cy); y1 = Math.max(y1, cy); sum += cnt[c]; if (kind === 'color' && pairs.has(c)) for (const [kk, n] of pairs.get(c)) zp.set(kk, (zp.get(kk) || 0) + n);
          for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const nx = cx + dx, ny = cy + dy; if (nx < 0 || ny < 0 || nx >= gx || ny >= gy) continue; const q = ny * gx + nx; if (hot[q] && !seen[q]) { seen[q] = 1; st.push(q); } } }
        const cyf = ((y0 + y1 + 1) / 2 * G) / h;
        if (cyf < 0.045 || cyf > 0.955) continue;
        out.push({ kind, change: kind === 'color' ? [...zp].sort((p, q) => q[1] - p[1])[0][0] : undefined, px: sum, x: x0 * G / sc, y: y0 * G / sc, w: (x1 - x0 + 1) * G / sc, h: (y1 - y0 + 1) * G / sc, cx: (x0 + x1 + 1) / 2 * G / sc, cy: (y0 + y1 + 1) / 2 * G / sc, frac: (100 * sum / ((x1 - x0 + 1) * (y1 - y0 + 1) * G * G)).toFixed(1) });
      }
      return out;
    };
    const boxes = zones(cnt, 14, 'trazo');
    const inside = (c, b) => c.cx >= b.x && c.cx <= b.x + b.w && c.cy >= b.y && c.cy <= b.y + b.h;
    const cboxes = zones(cnt2, CMIN, 'color').filter(c => !boxes.some(b => inside(c, b)));
    boxes.push(...cboxes);
    boxes.sort((p, q) => p.cy - q.cy || p.cx - q.cx);
    const ratio = nDark ? nDiff / nDark : 0;
    // símbolos GEN 2.3 (solo si las cartas coinciden en lo general: con otra carta todo sería "distinto")
    const symbols = ratio > 0.25 ? [] : symbolDiff(A, B, sc, { T, tx, ty, off });
    paintSymbols(px, w, h, sc, symbols);
    return { pixels: px, w, h, sc, boxes: boxes.slice(0, 60), symbols, ratio, colorPx: nCol, align: { T, tx, ty, off }, warn: ratio > 0.25 ? `${Math.round(ratio * 100)} % del dibujo no coincide` : '' };
  }

  /* --- Fijos repetidos entre procedimientos (y entre archivos) ---
     Un mismo identificador debe tener las mismas coordenadas en todas las tablas publicadas. */
  function checkFixRegistry(tables) {
    const by = new Map();
    for (const { side, t } of tables) for (const r of t.rows) {
      if (r.lat == null || !r.fix) continue;
      if (!by.has(r.fix)) by.set(r.fix, []);
      by.get(r.fix).push({ side, proc: t.proc, page: r.page, txt: r.coordTxt, lat: r.lat, lon: r.lon, seq: r.seq });
    }
    const out = [];
    for (const [fx, arr] of by) {
      const vals = [...new Set(arr.map(a => a.txt))];
      if (vals.length < 2) continue;
      const ref = arr[0];
      for (const a of arr) {
        if (a.txt === ref.txt) continue;
        const g = inverse(ref.lat, ref.lon, a.lat, a.lon);
        out.push(F({ proc: 'Registro de fijos', kind: 'Fijos entre tablas', ref: fx, field: 'Coordenadas',
          expected: `${ref.txt} (${ref.side} pág. ${ref.page}, ${ref.proc})`, found: `${a.txt} (${a.side} pág. ${a.page}, ${a.proc})`,
          status: 'DIFERENCIA', note: `El mismo fijo tiene coordenadas distintas: separación ${(g.nm * 1852).toFixed(1)} m`, page: a.page, side: a.side }));
      }
    }
    return out;
  }


  /* --- Cambios esperados (reglas de diseño nuevas) ---
     Regla: { id, desc, tipo: 'Carta vs carta', campo, a?, b?, ambos_sentidos?, proc?, cerca?, radio?, max? }
     - a / b: expresiones regulares sobre el texto de A (esperado) y de B (encontrado).
     - campo 'Dibujo': zona gráfica; 'cerca' = regex de un rótulo de A a menos de 'radio' pt del centro de la zona.
     Seguridad: solo cartas (nunca datos de tablas), regex de al menos 6 caracteres que no acepte texto vacío,
     y si una regla coincide con más de 'max' hallazgos de una carta no se aplica (se avisa como REVISAR). */
  function validateRule(r) {
    const e = [];
    if (!r || typeof r !== 'object') return ['regla vacía'];
    if (!r.id) e.push('falta id');
    if (!r.desc) e.push('falta desc');
    if (r.tipo !== 'Carta vs carta') e.push("tipo debe ser 'Carta vs carta' (las reglas no se aplican a datos de tablas)");
    if (!r.campo) e.push('falta campo');
    const pats = r.campo === 'Dibujo' ? [['cerca', r.cerca]] : [['a', r.a], ['b', r.b]].filter(x => x[1] != null);
    if (!pats.length) e.push(r.campo === 'Dibujo' ? "falta 'cerca'" : "falta 'a' o 'b'");
    for (const [k, v] of pats) {
      let re; try { re = new RegExp(v); } catch (x) { e.push(`${k}: regex inválida`); continue; }
      const exact = /^\^.+\$$/.test(String(v)); // texto exacto anclado: alcanza con 3 caracteres, porque no puede coincidir con otra cosa
      if (String(v).length < (exact ? 3 : 6)) e.push(`${k}: demasiado corta (mínimo ${exact ? 3 : 6} caracteres)`);
      if (re.test('')) e.push(`${k}: acepta texto vacío`);
    }
    if (r.proc) try { new RegExp(r.proc); } catch (x) { e.push('proc: regex inválida'); }
    return e;
  }
  function ruleMatches(r, f, ctx) {
    if (f.kind !== r.tipo || f.field !== r.campo || f.status === 'OK') return false;
    if (r.proc && !new RegExp(r.proc).test(ctx.proc || '')) return false;
    if (r.campo === 'Dibujo') {
      if (!f.box || !ctx.runsA) return false;
      const re = new RegExp(r.cerca), rad = r.radio || 30;
      return ctx.runsA.some(q => re.test(q.s) && Math.hypot(q.x - f.box.cx, q.y - f.box.cy) <= rad);
    }
    const t = (re, v) => re == null || new RegExp(re).test(v || '');
    return (t(r.a, f.expected) && t(r.b, f.found)) || (!!r.ambos_sentidos && t(r.a, f.found) && t(r.b, f.expected));
  }
  function applyExpected(findings, rules, ctx = {}) {
    const out = findings.slice();
    for (const r of rules || []) {
      const errs = validateRule(r);
      if (errs.length) { out.push(F({ kind: 'Regla', ref: r.id || '(sin id)', field: 'Regla de cambio esperado', expected: '—', found: errs.join('; '), status: 'REVISAR', note: 'Regla inválida: no se aplicó' })); continue; }
      const hit = out.filter(f => ruleMatches(r, f, ctx));
      const max = r.max || 2;
      if (hit.length > max) { out.push(F({ kind: 'Regla', ref: r.id, field: 'Regla de cambio esperado', expected: `máx. ${max}`, found: `${hit.length} coincidencias`, status: 'REVISAR', note: 'La regla es demasiado amplia para esta carta: no se aplicó (podría tapar un error real)' })); continue; }
      for (const f of hit) { f.prevStatus = f.status; f.status = 'ESPERADO'; f.rule = r.id; f.note = `Cambio esperado: ${r.desc}` + (f.note ? ` · ${f.note}` : ''); }
    }
    return out;
  }

  const DEFAULTS = { tolDist: 0.06, tolCourse: 0.2, corridor: 30, holdRadius: 80, altRadius: 26, chartPosTol: 0.012 };
  const API = { symbolDiff, symbolFindings, SYMBOLS: SYMBOLS.map(([id, label, , , real]) => ({ id, label, real: !!real })), statusLayers, marginInfo, compareMargins, checkMarginsFile, drawingFindings, colorName, validateRule, applyExpected, buildRuns, pixelDiff, checkFixRegistry, procName, extractPage, readDocument, classifyPage, parseTablePage, collectTables, checkTable, compareTables, compareChartTable, compareChartsText, inverse, parseCoord, chartLabels, DEFAULTS };
  if (typeof module !== 'undefined' && module.exports) module.exports = API; else root.CartaEngine = API;
})(typeof window !== 'undefined' ? window : globalThis);

