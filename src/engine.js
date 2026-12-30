/* Motor de comparación de cartas y tablas de codificación (AIP Argentina).
   Funciona en navegador (window.CartaEngine) y en Node (module.exports). */
(function (root) {
  'use strict';
  const DEG = Math.PI / 180;

  /* ---------- Extracción de texto ---------- */
  async function extractPage(page) {
    const tc = await page.getTextContent();
    let pg = readItems(page, tc, 0);
    // Carta horizontal guardada «acostada» en una hoja vertical (como se imprime en la AIP), o al revés:
    // si la mayor parte del texto no está derecho, se gira la página para leerla derecha. El giro queda
    // en pg.turn (grados, horario) y la imagen se dibuja con el mismo giro, así los círculos coinciden.
    const turn = pageTurn(pg.items);
    if (turn) pg = readItems(page, tc, turn);
    pg.turn = turn;
    pg.orient = pg.W > pg.H ? 'horizontal' : 'vertical';
    return pg;
  }
  // giro (0, 90, 180, 270) que deja derecha la mayor parte del texto, pesado por cantidad de letras
  function pageTurn(items) {
    const w = { 0: 0, 90: 0, 180: 0, 270: 0 };
    let tot = 0;
    for (const it of items) {
      const n = it.s.replace(/\s+/g, '').length; if (!n) continue;
      const a = ((Math.round(it.ang / 90) * 90) % 360 + 360) % 360, d = Math.abs(((it.ang - a) % 360 + 540) % 360 - 180);
      if (d > 10) continue; // texto inclinado (rótulos sobre rutas): no decide
      w[a] += n; tot += n;
    }
    if (tot < 40) return 0;
    const best = [90, 180, 270].sort((p, q) => w[q] - w[p])[0];
    // el texto a 90º antihorario (se lee de abajo hacia arriba) se endereza girando la hoja 90º en sentido horario
    return w[best] > tot * 0.5 && w[best] > w[0] * 1.5 ? best : 0;
  }
  function readItems(page, tc, turn) {
    const rotation = (((page.rotate || 0) + turn) % 360 + 360) % 360;
    const vp = turn ? page.getViewport({ scale: 1, rotation }) : page.getViewport({ scale: 1 });
    const W = vp.width, H = vp.height;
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
      items.push({ s, x: m[4], y: m[5], ang, len, cw: len / n, h: Math.hypot(m[2], m[3]) || 7 });
    }
    return { W, H, items, runs: buildRuns(items) };
  }

  const mul = (p, q) => [p[0] * q[0] + p[2] * q[1], p[1] * q[0] + p[3] * q[1], p[0] * q[2] + p[2] * q[3], p[1] * q[2] + p[3] * q[3], p[0] * q[4] + p[2] * q[5] + p[4], p[1] * q[4] + p[3] * q[5] + p[5]];

  // Une caracteres sueltos (texto rotado de MicroStation) en "runs" de texto.
  const FIX_NAME = /^(?:[A-Z]{5}|[A-Z]{2}\d{3})$/;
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
        // texto en curva letra por letra («WD6.2NM» sobre el óvalo) que termina junto a un renglón entero derecho («OUT OF SCALE»): no es el mismo
        if (d > 3 && (A.s.trim().length > 2 || B.s.trim().length > 2)) continue;
        const cw = Math.max(1.5, (Math.min(A.cw || 3, 8) + Math.min(B.cw || 3, 8)) / 2);
        if (Math.abs(B.x - A.x) > 60 || Math.abs(B.y - A.y) > 60) continue;
        const u = U[i], dx = B.x - A.x, dy = B.y - A.y;
        const along = dx * u[0] + dy * u[1];
        const perp = Math.abs(-dx * u[1] + dy * u[0]);
        if (perp > Math.max(1.6, cw * 0.55)) continue;
        // otro cuerpo de letra y otro renglón: dos rótulos encimados («GAXAV» y un «SAP 39» tapado por el recuadro), no uno solo
        if (perp > 1 && Math.max(A.h || 7, B.h || 7) > Math.min(A.h || 7, B.h || 7) * 1.2) continue;
        // B empieza cerca del final de A, o A empieza cerca del final de B
        const gap1 = along - A.len, gap2 = -along - B.len;
        // dos nombres de fijo que se tocan («ESLIG» y «DF238» → «ESLIGDF238»): son dos rótulos
        if (FIX_NAME.test(A.s.trim()) && FIX_NAME.test(B.s.trim())) continue;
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
      runs.push({ s: s.trim(), t: tok(s), x: cx, y: cy, x0: first.x, y0: first.y, ang: first.ang, len: Math.hypot(endx - first.x, endy - first.y), h: Math.max(...g.map(t => t.h || 7)) });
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
  const DESIG_T = /^[A-Z]{3,5}\d[A-Z](?:[-\/](?:[A-Z]{3,5})?\d[A-Z])*[-\/]?$/; // lo mismo sin espacios: solo designadores, sin nada más
  function procName(pg, yMax = pg.H * 0.2) {
    const top = pg.items.filter(i => i.y < yMax && Math.abs(i.ang) < 3).sort((a, b) => a.y - b.y || a.x - b.x);
    let base = '';
    for (const it of top) { const m = it.s.match(SIDSTAR_RE); if (m) { base = m[1]; break; } }
    if (!base) for (const it of top) { const m = it.s.replace(/^.*\(\w{4}\)\s*/, '').match(PROC_RE); if (m) { base = m[1]; break; } }
    let desig = '';
    if (/^(SID|STAR)/i.test(base)) { const d = top.find(it => DESIG_RE.test(it.s.trim())); if (d) desig = d.s.trim(); }
    if (!base) { const r = rotatedTitle(pg); base = r.base; desig = r.desig; }
    return normProc(base) + (desig ? ' · ' + normProc(desig) : '');
  }
  // Cartas con el rótulo girado 90° (bloque de título vertical en el borde, como la STAR RNP RWY 05 de SADF):
  // MicroStation escribe cada letra suelta y el run queda sin espacios ("STARRNPRWY05", "SNT1U-LANDA1U-...").
  function rotatedTitle(pg) {
    const out = { base: '', desig: '' };
    const runs = (pg.runs || []).filter(r => Math.abs(Math.abs(r.ang) - 90) < 5);
    for (const r of runs) {
      const m = r.t.match(/^(SID|STAR)(RNP|RNAV|GNSS)?RWY(\d{2}[LRC]?)$/) || r.t.match(/^(ILS|LOC|VOR|NDB|RNP|RNAV|GNSS|GLS)(\/DME|DME)?([XYZ])?RWY(\d{2}[LRC]?)$/);
      if (!m) continue;
      out.base = m[1] === 'SID' || m[1] === 'STAR' ? [m[1], m[2], 'RWY', m[3]].filter(Boolean).join(' ') : [m[1] + (m[2] ? '/DME' : ''), m[3], 'RWY', m[4]].filter(Boolean).join(' ');
      break;
    }
    if (/^(SID|STAR)/.test(out.base)) {
      const d = runs.find(r => /^[A-Z]{3,5}\d[A-Z](?:-(?:[A-Z]{3,5})?\d[A-Z])*$/.test(r.t));
      if (d) out.desig = d.t.split('-').map(x => x.replace(/^([A-Z]*)(\d[A-Z])$/, (q, a, b) => (a ? a + ' ' : '') + b)).join(' - ');
    }
    return out;
  }
  // Designadores del título, uno por uno: punto + número + letra («KILIP 2U»; con variantes, «ILPAR 2M/2N»). Se leen también los
  // incompletos, que antes hacían descartar el renglón entero sin avisar. null: el título no es de SID ni STAR.
  const DES_ITEM = /^([A-Z]{2,5})\s*(\d\s?[A-Z](?:\s*\/\s*\d\s?[A-Z])*)$/;
  function readDesig(txt) {
    return String(txt || '').toUpperCase().split(/\s*[-–—]\s*|\s*\/\s*(?=[A-Z]{2})/).map(x => x.trim()).filter(Boolean).map(raw => {
      const m = raw.match(DES_ITEM);
      return m ? { name: m[1], id: m[2].replace(/\s/g, ''), raw, txt: m[1] + ' ' + m[2].replace(/\s/g, '') } : { name: (raw.match(/^[A-Z]{2,5}(?![A-Z])/) || [raw])[0], id: '', raw, txt: raw };
    });
  }
  function titleIds(pg) {
    const runs = pg.runs || [], base = runs.filter(r => /(SID|STAR)(RNP|RNAV|GNSS)?RWY\d{2}[LRC]?$/.test(r.t)), flat = r => Math.abs(r.ang || 0) < 3, hd = pg.kind === 'table' ? tableHead(pg) : null;
    const b = base.find(r => flat(r) && r.y < (hd ? hd.seq.y : pg.H * 0.2)) || base.find(r => Math.abs(Math.abs(r.ang || 0) - 90) < 5); if (!b) return null;
    // en la carta el título va alineado con el tipo de procedimiento; al lado está la ciudad, que también es una palabra suelta
    const lines = flat(b) ? runs.filter(r => r !== b && flat(r) && r.y > b.y + 3 && (hd ? r.y < hd.seq.y - 6 : r.y < b.y + 26 && r.x0 + r.len > b.x0 + b.len * 0.5)).sort((p, q) => p.y - q.y) : runs.filter(r => r !== b && Math.abs(r.ang - b.ang) < 5 && Math.hypot(r.x - b.x, r.y - b.y) < 400);
    const out = [];
    for (const r of lines) {
      const it = readDesig(flat(b) ? r.s : r.t), full = it.filter(x => x.id).length;
      // un renglón es de designadores si alguno está completo o, sin ninguno completo, si va pegado al título y son solo nombres de punto
      if (!full && !(flat(b) && !out.length && r.y - b.y < 20 && it.length && it.every(x => /^[A-Z]{2,5}(\s*\d{1,2}|\s+[A-Z])?$/.test(x.raw)))) continue;
      if (!full && out.length) continue;
      if (it.some(x => !x.id && !/^[A-Z]{2,5}\s*[A-Z0-9]{0,3}$/.test(x.raw))) continue; // otra cosa con guiones, no un título
      if (!flat(b) && out.length) continue;
      let from = 0; const S = (flat(b) ? r.s : r.t).toUpperCase();
      for (const x of it) { const k = Math.max(from, S.indexOf(x.raw, from)), u = r.len / Math.max(1, S.length); from = k + x.raw.length; out.push({ ...x, run: r, box: flat(b) ? wordsBox([{ s: x.raw, x: r.x0 + k * u, y: r.y, len: x.raw.length * u, h: r.h || 7 }]) : null, pos: flat(b) ? { x: r.x0 + (k + x.raw.length / 2) * u, y: r.y } : { x: r.x, y: r.y } }); }
    }
    return { page: pg.num, ids: out, base: b, box: wordsBox([{ s: b.s, x: b.x0, y: b.y, len: b.len, h: b.h || 7 }]) };
  }
  // Hoja con el sello "SUSPENDIDA" (palabra sola en letra grande, en general roja y en diagonal): no se compara.
  // Se exige la palabra sola y de al menos 12 pt para no confundirla con una nota como "procedimiento suspendido".
  const isSuspended = pg => (pg.runs || []).some(r => /^(SUSPENDID[AO]|SUSPENDED)$/.test(r.t) && (r.h || 0) >= 12);
  function classifyPage(pg, chartType) {
    const c = classifyPage0(pg, chartType);
    return isSuspended(pg) && c.kind !== 'report' ? { ...c, kind: 'suspended', was: c.kind } : c;
  }
  function classifyPage0(pg, chartType) {
    const all = pg.items.map(i => i.s).join(' ');
    if (isReportPage(pg, all)) return { kind: 'report', proc: '', title: '' };
    const isTable = /\bSeq\b/.test(all) && /Terminator/i.test(all) && /Coordinates/i.test(all);
    if (isTable) {
      const hd = tableHead(pg), top = Math.max(pg.H * 0.2, hd ? hd.seq.y : 0); // el título va encima del encabezado de columnas
      const tl = pg.runs.find(r => /^\s*(\d\/\d\s+)?.*\(\w{4}\)\s+.+/.test(r.s) && r.y < top);
      const title = tl ? tl.s.trim() : '';
      const m = title.match(/^(?:(\d)\/(\d)\s+)?/);
      return { kind: 'table', proc: procName(pg, top), title, part: m && m[1] ? +m[1] : 1, of: m && m[2] ? +m[2] : 1 };
    }
    const proc = procName(pg);
    const isChart = !!proc || /approach chart|departure chart|arrival chart|aeronautical chart|Carta de|World Aeronautical|WAC|Requiere Certificaci/i.test(all);
    if (isChart) {
      let p = proc;
      if (!p) { const m = all.match(/(?:approach|departure|arrival) chart\s+(.{3,40}?)(?:\s{2,}|$)/i); if (m) p = normProc(m[1]); }
      if (!p && chartType === 'wac') { const m = all.match(/\b(\d{4})\b/); p = m ? 'WAC ' + m[1] : 'WAC'; }
      return { kind: 'chart', proc: p, title: p, textSheet: isTextSheet(pg) };
    }
    return { kind: 'other', proc: '', title: '' };
  }
  // Hoja de texto de la carta (segunda hoja: descripción, falla de comunicaciones…): tiene el rótulo del
  // procedimiento pero casi todo son renglones largos. Una carta es sobre todo rótulos cortos
  // (fijos, altitudes, rumbos): en las muestras, 78 % o más de rótulos de 1-2 palabras; la hoja de texto, 8 %.
  function isTextSheet(pg) {
    const rs = pg.runs.filter(r => r.s.trim()), n = rs.length; if (n < 8) return false;
    const w = r => r.s.trim().split(/\s+/).length;
    return rs.filter(r => w(r) <= 2).length / n < 0.4 && rs.filter(r => w(r) >= 6).length / n > 0.3;
  }
  const normProc = s => (s || '').toUpperCase().replace(/[“”"']/g, '').replace(/\s+/g, ' ').trim();

  /* Recuadros «FUERA DE ESCALA / OUT OF SCALE»: tapan el mapa y lo de adentro no está en su posición. El rectángulo se saca del dibujo
     del PDF: el menor formado por cuatro líneas que encierra la leyenda. */
  const OOS_RE = /FUERADEESCALA|OUTOFSCALE/;
  const inRect = (b, p, m = 0) => p.x >= b.x0 + m && p.x <= b.x1 - m && p.y >= b.y0 + m && p.y <= b.y1 - m;
  function readDrawing(ol, tr, runs) {
    const O = OPS_DEF, H = [], V = [], up = [], down = [], st = [], mul = (a, b) => [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3], a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]];
    let m = tr;
    const T = (x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
    const seg = (p, q) => {
      if (!p || !q) return; const dx = Math.abs(p[0] - q[0]), dy = Math.abs(p[1] - q[1]);
      if (dy < 0.3 && dx > 20) H.push([Math.min(p[0], q[0]), Math.max(p[0], q[0]), (p[1] + q[1]) / 2]); else if (dx < 0.3 && dy > 20) V.push([Math.min(p[1], q[1]), Math.max(p[1], q[1]), (p[0] + q[0]) / 2]);
      else if (dy > 3.6 && dy < 5.4 && dx > 1.2 && dx < 2.2) { const [t, b] = p[1] < q[1] ? [p, q] : [q, p]; (b[0] < t[0] ? up : down).push([t, b]); }
    };
    for (let i = 0; i < ol.fnArray.length; i++) {
      const f = ol.fnArray[i], a = ol.argsArray[i];
      if (f === O.save) st.push(m);
      else if (f === O.restore || f === O.paintFormXObjectEnd) m = st.pop() || m;
      else if (f === O.transform) m = mul(m, a);
      else if (f === O.paintFormXObjectBegin) { st.push(m); if (a && a[0]) m = mul(m, a[0]); }
      else if (f === O.constructPath) {
        const A = a[1]; let k = 0, cur = null, s0 = null;
        for (const o of a[0]) {
          if (o === O.moveTo) { cur = s0 = T(A[k], A[k + 1]); k += 2; }
          else if (o === O.lineTo) { const q = T(A[k], A[k + 1]); seg(cur, q); cur = q; k += 2; }
          else if (o === O.curveTo) { cur = T(A[k + 4], A[k + 5]); k += 6; }
          else if (o === O.curveTo2 || o === O.curveTo3) { cur = T(A[k + 2], A[k + 3]); k += 4; }
          else if (o === O.rectangle) { const [x, y, w, h] = A.slice(k, k + 4), P = [T(x, y), T(x + w, y), T(x + w, y + h), T(x, y + h)]; P.forEach((q, j) => seg(q, P[(j + 1) % 4])); k += 4; }
          else if (o === O.closePath) { seg(cur, s0); cur = s0; }
        }
      }
    }
    const out = [], e = 1.5;
    for (const r of runs.filter(q => OOS_RE.test(q.t))) {
      // lados que pasan junto a la leyenda, del más cercano al más lejano; para cada par izquierda-derecha, el primer techo y el primer piso que cierran
      const uq = (l, k) => [...new Map(l.map(q => [q.map(x => Math.round(x * 2)).join(), q])).values()].sort((a, b) => Math.abs(a[2] - k) - Math.abs(b[2] - k));
      const v = uq(V.filter(q => q[0] < r.y && q[1] > r.y), r.x), h = uq(H.filter(q => q[0] < r.x && q[1] > r.x), r.y), L = v.filter(q => q[2] < r.x), D = v.filter(q => q[2] > r.x), U = h.filter(q => q[2] < r.y), W = h.filter(q => q[2] > r.y); let b = null;
      for (const l of L) for (const d of D) {
        if (b && (d[2] - l[2]) * 20 >= b.area) break; // más ancho que el mejor: no puede ser menor (alto mínimo 20 pt)
        const fit = q => q[0] <= l[2] + e && q[1] >= d[2] - e, t = U.find(q => fit(q) && Math.max(l[0], d[0]) <= q[2] + e), u = t && W.find(q => fit(q) && Math.min(l[1], d[1]) >= q[2] - e);
        if (!u || u[2] - t[2] < 20) continue;
        const area = (d[2] - l[2]) * (u[2] - t[2]); if (!b || area < b.area) b = { x0: l[2], x1: d[2], y0: t[2], y1: u[2], area };
      }
      if (b && !out.some(q => Math.abs(q.x0 - b.x0) + Math.abs(q.x1 - b.x1) + Math.abs(q.y0 - b.y0) + Math.abs(q.y1 - b.y1) < 4)) out.push(b);
    }
    // picos «^» de los obstáculos: dos trazos simétricos que comparten la punta. En todas las cartas miden 3,4 × 4,5 pt (los de otros símbolos, 1,9 × 2,6 o 5,9 × 5,1)
    const peaks = [];
    for (const [t, b] of up) for (const [u, c] of down) if (Math.hypot(t[0] - u[0], t[1] - u[1]) < 0.4 && Math.abs(b[1] - c[1]) < 0.6 && Math.abs((t[0] - b[0]) - (c[0] - u[0])) < 0.6 && !peaks.some(q => Math.hypot(q.x - t[0], q.y - t[1]) < 0.8)) peaks.push({ x: t[0], y: t[1] });
    return { insets: out, peaks };
  }
  /* Cotas de la carta. Regla de la carta: el obstáculo lleva un pico «^» al lado; el punto de terreno (DTM), un punto; la altitud de vuelo, nada.
     Con los picos leídos del dibujo, cada cota sale con `peak` (su pico) y las altitudes redondas quedan afuera. También se recupera la cota que el
     PDF entrega pegada a otro rótulo («463'SAR 01»). Sin picos legibles se devuelven los textos, como antes. */
  function elevMarks(pg) {
    const L = elevLabels(pg.runs).map(r => ({ ...r, src: pg.runs.includes(r) ? r : pg.runs.find(q => q.x0 != null && q.y0 === r.y0 && q.x0 <= r.x0 + 0.1 && q.x0 + q.len >= r.x0 + r.len - 0.1) || r })); if (!pg.peaks || !pg.peaks.length) return L;
    const EL = /^\d{2,5}'$/, d = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
    for (const r of pg.runs) {
      if (Math.abs(r.ang) >= 3 || r.x0 == null || EL.test(r.t) || /\d\s*º|\(/.test(r.s) || L.some(l => l.src === r)) continue;
      const its = (pg.items || []).filter(i => EL.test(i.s.trim()) && Math.abs(i.ang) < 3 && Math.abs(i.y - r.y0) < 4 && i.x >= r.x0 - 1 && i.x + i.len <= r.x0 + r.len + 1).map(i => ({ s: i.s.trim(), x0: i.x, len: i.len, h: i.h }));
      const m = its.length ? null : /(^|[^\dA-Z.,])\s*(\d{2,4}')/.exec(r.s), w = r.len / r.s.length;
      for (const t of its.length ? its : m ? [{ s: m[2], x0: r.x0 + w * (m.index + m[0].length - m[2].length), len: w * m[2].length, h: r.h }] : []) {
        const c = { ...r, s: t.s, t: t.s, x0: t.x0, len: t.len, h: t.h, x: t.x0 + t.len / 2, src: r, glued: true };
        if (pg.peaks.some(k => d(k, c) <= 14)) L.push(c);
      }
    }
    // cada pico es de una sola cota: se reparten de la más cercana a la más lejana (la cota más alta va en un cuadro, más lejos de su pico)
    const pr = L.flatMap(l => pg.peaks.map(k => ({ l, k, d: d(l, k) }))).filter(x => x.d <= (x.l.h > 5.4 ? 28 : 16)).sort((a, b) => a.d - b.d), used = new Set();
    for (const x of pr) if (!x.l.peak && !used.has(x.k)) { x.l.peak = x.k; used.add(x.k); }
    const hs = L.filter(l => l.peak && d(l, l.peak) <= 14).map(l => l.h).sort((a, b) => a - b), h0 = hs[hs.length >> 1] || 5.1;
    // altitud de vuelo: redonda de 100 ft y en letra más grande que las cotas
    for (const l of L) l.alt = +l.t.slice(0, -1) % 100 === 0 && l.h > h0 * 1.06;
    return L;
  }
  // Marco del mapa a escala (los rótulos de la grilla van por dentro, a unos 11 pt) y recuadros que lo tapan, con los fijos que muestra cada uno
  function mapFrame(pg, G, fixes) {
    const gl = G && G.src === 'grilla' ? pg.runs.filter(r => Math.abs(r.ang) < 3 && r.h < 4.5 && /^(\d{2,3}º)?\d{2}'$/.test(r.t)) : [];
    const frame = gl.length >= 4 ? { x0: Math.min(...gl.map(r => r.x)) - 11, x1: Math.max(...gl.map(r => r.x)) + 11, y0: Math.min(...gl.map(r => r.y)) - 11, y1: Math.max(...gl.map(r => r.y)) + 11 } : null;
    let insets = (pg.insets || []).map(b => ({ ...b, real: true }));
    // sin el dibujo: la extensión sale de la leyenda y de los fijos que contiene
    if (!insets.length && frame) insets = pg.runs.filter(r => /FUERADEESCALA/.test(r.t)).map(o => {
      const P = fixes.filter(f => f.coord).flatMap(f => { const q = G(f.coord); return pg.runs.filter(r => r.t === f.ident && Math.hypot(r.x - q.x, r.y - q.y) > 40 && Math.hypot(r.x - o.x, r.y - o.y) < 110); });
      const X = P.map(r => r.x).concat(o.x), Y = P.map(r => r.y).concat(o.y);
      return { x0: Math.min(...X) - 12, x1: Math.max(...X) + 12, y0: Math.min(...Y) - 12, y1: Math.max(...Y) + 12 };
    });
    for (const b of insets) b.ids = [...new Set(pg.runs.filter(r => inRect(b, r) && fixes.some(f => f.ident === r.t)).map(r => r.t))];
    // tapado: adentro del recuadro. Con la carta ubicada por los fijos (error de 10 a 25 pt) hace falta que esté bien adentro
    const m = G && G.src === 'fijos' ? 15 : 3;
    return { gl, frame, insets, under: p => insets.find(b => inRect(b, p, m)) || null };
  }
  // Fijos cuyo nombre está escrito lejos de su posición (carta ubicada por la grilla). Los que van corridos en un recuadro no cuentan
  function misplacedLabels(pg, G, fixes, runs) {
    const out = new Map(); if (!G || G.src !== 'grilla') return out;
    const { frame, insets } = mapFrame(pg, G, fixes); if (!frame) return out;
    const d = (a, b) => Math.hypot(a.x - b.x, a.y - b.y), own = (r, p) => d(r, p) < 40 || (p.y - r.y >= 0 && p.y - r.y <= 65 && Math.abs(p.x - r.x) <= 35);
    const J = fixes.filter(f => f.coord && FIX_NAME.test(f.ident) && !/LTP|FTP/i.test(f.type || '')).map(f => ({ f, p: G(f.coord), L: runs.filter(r => r.t === f.ident && Math.abs(r.ang) < 5 && inRect(frame, r)) }));
    for (const j of J) {
      if (!inRect(frame, j.p, 3) || insets.some(b => inRect(b, j.p, -3)) || !j.L.length || j.L.some(r => own(r, j.p) || insets.some(b => inRect(b, r)))) continue;
      const r = [...j.L].sort((a, b) => d(a, j.p) - d(b, j.p))[0], q = J.filter(k => k !== j && d(k.p, r) < 40).sort((a, b) => d(a.p, r) - d(b.p, r))[0];
      // corrido, pero no en el punto de otro: con lugar escaso el rótulo se aleja (MUGUL en la STAR B22, a 60 pt), y sigue siendo el suyo
      if (d(r, j.p) < (q ? 60 : 100) && !(q && !q.L.some(x => own(x, q.p)))) continue;
      const at = J.find(k => k !== j && k.L.some(x => own(x, j.p)) && !k.L.some(x => own(x, k.p)));
      out.set(j.f.ident, { f: j.f, r, d: d(r, j.p), o: q && q.f, at: at && at.f });
    }
    return out;
  }
  const insetName = b => 'el recuadro «fuera de escala»' + (b.ids.length ? ' de ' + b.ids.join(', ') : '');

  async function readDocument(pdfDoc, chartType) {
    const pages = [];
    for (let n = 1; n <= pdfDoc.numPages; n++) {
      const page = await pdfDoc.getPage(n);
      const pg = await extractPage(page);
      pg.num = n;
      Object.assign(pg, classifyPage(pg, chartType));
      // En los reportes de diseño el color importa: lo que va a la carta está en azul o celeste.
      if (pg.kind === 'report' && typeof page.getOperatorList === 'function') {
        try { applyTextColors(await page.getOperatorList(), pg.items); pg.colors = true; } catch (e) { pg.colors = false; }
      }
      if (pg.kind === 'chart' && typeof page.getOperatorList === 'function') {
        try { Object.assign(pg, readDrawing(await page.getOperatorList(), page.getViewport({ scale: 1, rotation: (((page.rotate || 0) + (pg.turn || 0)) % 360 + 360) % 360 }).transform, pg.runs)); } catch (e) { /* sin el dibujo, el recuadro se estima con sus textos y las cotas se reconocen solo por el texto */ }
      }
      if (pg.kind !== 'report' && typeof page.getAnnotations === 'function') {
        try { pg.notes = readNotes(await page.getAnnotations(), page.getViewport({ scale: 1, rotation: (((page.rotate || 0) + (pg.turn || 0)) % 360 + 360) % 360 }).transform, pg); } catch (e) { /* sin comentarios */ }
      }
      pages.push(pg);
    }
    return { pages, tables: collectTables(pages), reports: collectReports(pages) };
  }

  /* ---------- Comentarios del revisor (anotaciones del PDF) ----------
     El revisor marca la carta en el lector de PDF (resaltado, tachado, recuadro, nota) y escribe qué corregir. Se leen de la
     carta comentada y se controla en la versión siguiente si cada pedido está hecho. Solo se decide lo que tiene una única
     lectura («borrar», «va 431'», «falta 431'»); el texto libre se lista para revisar a ojo. El autor no se guarda. */
  const NOTE_T = new Set(['Highlight', 'Underline', 'Squiggly', 'StrikeOut', 'Text', 'FreeText', 'Square', 'Circle', 'Polygon', 'PolyLine', 'Line', 'Ink', 'Stamp', 'Caret']);
  const NOTE_ON = new Set(['Highlight', 'Underline', 'Squiggly', 'StrikeOut', 'Square', 'Circle', 'Polygon']); // señalan el texto que tienen debajo
  function readNotes(annots, V, pg) {
    const at = (x, y) => [V[0] * x + V[2] * y + V[4], V[1] * x + V[3] * y + V[5]];
    const box = P => { const Q = P.map(p => at(p[0], p[1])), X = Q.map(q => q[0]), Y = Q.map(q => q[1]); return { x0: Math.min(...X), y0: Math.min(...Y), x1: Math.max(...X), y1: Math.max(...Y) }; };
    const say = a => String((a.contentsObj && a.contentsObj.str) || a.contents || '').replace(/°/g, 'º').replace(/\s+/g, ' ').trim();
    const L = annots.filter(a => NOTE_T.has(a.subtype) && a.rect && !((a.annotationFlags || 0) & 2)), byId = new Map(L.map(a => [a.id, a])), out = new Map();
    for (const a of L) {
      if (a.inReplyTo && byId.has(a.inReplyTo)) continue;
      const [x0, y0, x1, y1] = a.rect, b = box([[x0, y0], [x1, y1]]);
      // resaltado de varios renglones: un recuadro por renglón
      const q = Array.isArray(a.quadPoints) && a.quadPoints.length && Array.isArray(a.quadPoints[0]) ? a.quadPoints.map(k => box(k.map(p => [p.x, p.y]))) : [b];
      out.set(a.id, { type: a.subtype, text: say(a), box: b, under: NOTE_ON.has(a.subtype) ? textUnder(pg, q) : [], replies: [] });
    }
    // respuestas: el «reemplazar texto» de Acrobat es un tachado colgado de un signo de inserción; las demás se agregan al comentario
    for (const a of L) {
      if (!a.inReplyTo || !byId.has(a.inReplyTo)) continue;
      let r = a, k = 0; while (r.inReplyTo && byId.has(r.inReplyTo) && k++ < 20) r = byId.get(r.inReplyTo);
      const n = out.get(r.id); if (!n) continue;
      if (a.subtype === 'StrikeOut' && n.type === 'Caret') { const Q = a.quadPoints && Array.isArray(a.quadPoints[0]) ? a.quadPoints.map(k => box(k.map(p => [p.x, p.y]))) : [box([[a.rect[0], a.rect[1]], [a.rect[2], a.rect[3]]])]; n.under = textUnder(pg, Q); n.swap = true; n.box = Q[0]; }
      else if (say(a) && !a.stateModel) n.replies.push(say(a));
    }
    return [...out.values()].filter(n => n.text || n.replies.length || n.under.length || !NOTE_ON.has(n.type)).map(n => ({ ...n, x: (n.box.x0 + n.box.x1) / 2, y: (n.box.y0 + n.box.y1) / 2 }));
  }
  // texto que tapa la marca: el rótulo entero, o solo las palabras marcadas de un renglón largo
  function textUnder(pg, Q) {
    const out = [], add = (r, s, x, y) => { const t = s.replace(/\s+/g, ''); if (t && !out.some(o => o.t === t && Math.hypot(o.x - x, o.y - y) < 2)) out.push({ s: s.trim(), t, x, y, ang: r.ang }); };
    for (const b of Q) for (const r of pg.runs) {
      if (Math.abs(r.ang) >= 3 || r.x0 == null) {
        // texto girado: tiene que estar casi entero bajo la marca (un número de ruta que la cruza no cuenta)
        const a = r.ang * DEG, w2 = (Math.abs(Math.cos(a)) * r.len + Math.abs(Math.sin(a)) * (r.h || 6)) / 2, h2 = (Math.abs(Math.sin(a)) * r.len + Math.abs(Math.cos(a)) * (r.h || 6)) / 2;
        const ox = Math.min(b.x1, r.x + w2) - Math.max(b.x0, r.x - w2), oy = Math.min(b.y1, r.y + h2) - Math.max(b.y0, r.y - h2);
        if (ox >= 1.2 * w2 && oy >= 1.2 * h2) add(r, r.s, r.x, r.y);
        continue;
      }
      const h = r.h || 6, ry1 = r.y0 + h * 0.15, ry0 = r.y0 - h * 0.75, oy = Math.min(b.y1, ry1) - Math.max(b.y0, ry0), ox = Math.min(b.x1, r.x0 + r.len) - Math.max(b.x0, r.x0);
      if (oy < 0.45 * Math.min(ry1 - ry0, b.y1 - b.y0) || ox <= 0) continue;
      if (ox >= 0.75 * r.len) { add(r, r.s, r.x, r.y); continue; }
      const w = r.len / r.s.length, W = [...r.s.matchAll(/\S+/g)].filter(m => { const c = r.x0 + w * (m.index + m[0].length / 2); return c > b.x0 && c < b.x1; });
      if (W.length) { const a = W[0].index, z = W[W.length - 1].index + W[W.length - 1][0].length; add(r, r.s.slice(a, z), r.x0 + w * (a + z) / 2, r.y); }
    }
    return out;
  }
  // Qué pide el comentario: { op: 'del' | 'new' | 'add' | 'free', v }
  const ASK_DEL = /\b(?:borrar?|borre|eliminar?|elimine|sacar?|saque|quitar?|quite|suprimir|suprima|delete|remove)(?:l[oae]s?)?\b|^no va$/;
  function readAsk(n) {
    const T = [n.text, ...n.replies].filter(Boolean).join(' · '), tg = n.under.map(u => u.t).join(''), free = { op: 'free', T };
    if (!T) return n.type === 'StrikeOut' ? { op: 'del', T: 'tachado, sin texto' } : free;
    if (n.replies.length) return free; // hay una conversación: la decide una persona
    const N = T.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(), val = v => {
      const q = /^["«“'](.+)["»”']$/.exec(v.trim()), x = (q ? q[1] : v).replace(/[\s.;,]+$/, '').trim();
      return x && x.length <= 30 && (q || (/[\dA-ZÑ]/.test(x) && !/[a-zñáéíóú]/.test(x.replace(/\b(?:ft|kt|m)\b/g, '')))) ? x : null; };
    if (n.swap) { const v = val(`"${T}"`); return v ? { op: 'new', v, T } : free; }
    if (ASK_DEL.test(N)) {
      let r = N.replace(ASK_DEL, ' '); for (const u of n.under) r = r.replace(u.s.toLowerCase(), ' ').replace(u.s.toLowerCase().replace(/['º]$/, ''), ' ');
      r = r.replace(/\b(?:est[aeo]s?|l[aoe]s?|el|de|del|cotas?|obstaculos?|textos?|datos?|rotulos?|carta|mapa|por favor|favor|aca|aqui|no va)\b/g, ' ');
      return /[a-z0-9]/.test(r) ? free : { op: 'del', T };
    }
    let m = /(?:debe(?:r[ií]a)?|tiene que|corresponde)\s+(?:decir|ser|ir|figurar|poner)?\s*:?\s*(.+)$/i.exec(T) || /^(?:va|es|dir[ií]a|poner)\s*:?\s+(.+)$/i.exec(T) || /\b(?:cambiar|reemplazar|corregir|modificar|sustituir)\b(?:.*?\b(?:por|a)\b)\s*:?\s*(.+)$/i.exec(T) || /^\S+\s*(?:->|→|=>)\s*(.+)$/.exec(T);
    if (m) { const v = val(m[1]); return v ? { op: tg ? 'new' : 'add', v, T } : free; }
    m = /^(?:agregar|a[ñn]adir|incluir|falta)\s*:?\s+(.+)$/i.exec(T);
    if (m) { const v = val(m[1]); return v ? { op: 'add', v, T } : free; }
    // un valor suelto sobre un número: es el valor que va
    if (/\d/.test(tg) && /^\d[\d.,]*\s*['º%]?$/.test(T) && T.replace(/\s+/g, '') !== tg) return { op: 'new', v: T, T };
    return free;
  }
  // apariciones de un texto en la hoja (también pegado a otro en el mismo renglón), con su posición aproximada
  function placesOf(pg, t) {
    const out = [], D = /\d/; t = t.replace(/\s+/g, ''); if (!t) return out;
    for (const r of pg.runs) for (let i = r.t.indexOf(t); i >= 0; i = r.t.indexOf(t, i + 1)) {
      const p = r.t[i - 1] || '', q = r.t[i + t.length] || '';
      if ((D.test(t[0]) && /[\d.,]/.test(p)) || (D.test(t[t.length - 1]) && (D.test(q) || (/[.,]/.test(q) && D.test(r.t[i + t.length + 1] || ''))))) continue;
      out.push(t === r.t || Math.abs(r.ang) >= 3 || r.x0 == null ? { x: r.x, y: r.y } : { x: r.x0 + r.len * (i + t.length / 2) / r.t.length, y: r.y });
    }
    return out;
  }
  // Pasa un punto de una versión a la otra con los rótulos vecinos que están en las dos (la hoja puede venir corrida)
  function pageShift(A, B) {
    const one = pg => { const m = new Map(); for (const r of pg.runs) if (r.t.length >= 3) m.set(r.t, m.has(r.t) ? null : r); return new Map([...m].filter(x => x[1])); };
    const a = one(A), b = one(B), S = [...a].filter(([t]) => b.has(t)).map(([t, r]) => ({ x: r.x, y: r.y, dx: b.get(t).x - r.x, dy: b.get(t).y - r.y }));
    const med = v => v.sort((p, q) => p - q)[v.length >> 1];
    // misma hoja: los rótulos en común están en el mismo lugar, salvo un corrimiento parejo. Dos cartas del mismo aeródromo
    // comparten muchos rótulos, pero no el lugar (medido: 0,81 entre versiones, 0,49 como mucho entre procedimientos distintos)
    const mx = med(S.map(s => s.dx)), my = med(S.map(s => s.dy)), k = S.filter(s => Math.hypot(s.dx - mx, s.dy - my) < 15).length;
    return { score: k / Math.max(1, Math.min(a.size, b.size)), n: k, to: p => { const N = S.map(s => ({ s, d: Math.hypot(s.x - p.x, s.y - p.y) })).sort((p, q) => p.d - q.d).slice(0, 9).map(x => x.s); return N.length ? { x: p.x + med(N.map(s => s.dx)), y: p.y + med(N.map(s => s.dy)) } : { x: p.x, y: p.y }; } };
  }
  const NOTE_KIND = 'Comentarios del revisor';
  /* old: hojas con comentarios · cur: hojas de la versión a controlar ({...pg, side}); main: la carta de la vista (si no hay, null). Con old === cur
     (la única carta cargada tiene los comentarios) sale la lista de lo que hay que corregir. */
  function compareNotes(old, cur, main = cur[0]) {
    const out = [], near = (L, p) => L.map(q => ({ ...q, d: Math.hypot(q.x - p.x, q.y - p.y) })).sort((a, b) => a.d - b.d)[0];
    for (const A of old) {
      if (!A.notes || !A.notes.length) continue;
      const self = cur.find(p => p === A), c = self ? null : cur.map(B => ({ B, m: pageShift(A, B) })).sort((p, q) => q.m.score - p.m.score)[0];
      const ok = self || (c && c.m.n >= 5 && c.m.score >= 0.65), B = self || (c && c.B), to = self ? p => ({ x: p.x, y: p.y }) : c && c.m.to;
      const mA = elevMarks(A), mB = ok ? (self ? mA : elevMarks(B)) : [];
      for (const n of [...A.notes].sort((p, q) => p.y - q.y || p.x - q.x)) {
        const ask = readAsk(n), tg = n.under.map(u => u.s).join(' / '), add = f => {
          const p = ok ? to(n) : null, isMain = ok && B === main;
          out.push(F({ kind: NOTE_KIND, ref: tg ? (tg.length > 40 ? tg.slice(0, 39) + '…' : tg) : 'Marca sin texto debajo', field: `Comentario en la ${(ok ? B : A).kind === 'table' ? 'tabla' : 'carta'}`, expected: `«${ask.T || 'sin texto'}»`, cmt: f.status, proc: A.proc, tg: n.under.map(u => u.t),
            old: { side: A.side, num: A.num, x: n.x, y: n.y }, ...(p ? (isMain ? { pos: p } : { at: { side: B.side, num: B.num, ...p } }) : {}), who: (ok ? B : A).kind === 'table' ? 'tabla' : 'carta', ...f })); };
        if (!ok) { add({ found: 'sin controlar', status: 'REVISAR', note: 'La hoja comentada no se parece a ninguna de las cargadas: revisar que sea la misma carta' }); continue; }
        // cada texto marcado: sigue en su lugar, se fue, o se fue de ahí pero hay otro igual en la hoja
        const st = n.under.map(u => { const oA = placesOf(A, u.t), oB = self ? oA : placesOf(B, u.t), q = to(u), k = near(oB, q), twin = oA.filter(o => Math.hypot(o.x - u.x, o.y - u.y) < 45).length > 1;
          const here = k && k.d <= 25 && !(twin && k.d > 8 && oB.length < oA.length); return { u, q, here, moved: !here && oB.length >= oA.length, k }; });
        const still = st.filter(x => x.here), moved = st.filter(x => x.moved), yet = self ? 'Pedido del revisor en esta misma carta' : 'El pedido sigue sin hacer';
        if (ask.op === 'del' && st.length) {
          if (still.length) add({ found: `sigue: ${still.map(x => x.u.s).join(' / ')}`, status: 'DIFERENCIA', note: yet });
          else if (moved.length) add({ found: 'ya no está ahí', status: 'REVISAR', note: `En ese lugar no está, pero hay otro «${moved[0].u.s}» a ${Math.round(moved[0].k.d)} pt que antes no estaba: ver si se corrió en vez de borrarse` });
          else {
            // cota borrada: ¿quedó el pico suelto?
            const pk = st.map(x => mA.find(l => l.t === x.u.t && l.peak && Math.hypot(l.x - x.u.x, l.y - x.u.y) < 12)).filter(Boolean).find(l => { const p = to(l.peak); return (B.peaks || []).some(k => Math.hypot(k.x - p.x, k.y - p.y) < 4 && !mB.some(q => q.peak === k)); });
            // ink: dónde mirar el dibujo en las dos versiones (el texto del PDF es una capa invisible: puede faltar y la cota seguir a la vista)
            const ink = st.filter(x => Math.abs(x.u.ang) < 3).map(x => ({ from: { side: A.side, num: A.num, x: x.u.x, y: x.u.y }, to: { side: B.side, num: B.num, x: x.q.x, y: x.q.y }, w: x.u.t.length * 2.9 + 1, h: 6 }));
            add({ ...(pk ? { found: 'se borró la cota, quedó el pico', status: 'DIFERENCIA', note: 'Borrar también el símbolo del obstáculo' } : { found: 'ya no está', status: 'OK' }), ink });
          }
        } else if (ask.op === 'new' && st.length) {
          const v = ask.v.replace(/\s+/g, ''), k = near(self ? placesOf(A, v) : placesOf(B, v), st[0].q), was = near(placesOf(A, v), st[0].u), got = k && k.d <= 30 && !(was && was.d <= 30 && still.length);
          const old1 = still.filter(x => !v.includes(x.u.t) && !(x.k && k && Math.hypot(x.k.x - k.x, x.k.y - k.y) < 3));
          if (got && !old1.length) add({ found: ask.v, status: 'OK' });
          else if (got) add({ found: `${ask.v} y también ${old1[0].u.s}`, status: 'REVISAR', note: 'Está el dato nuevo, pero sigue el anterior al lado' });
          else if (still.length) add({ found: `sigue: ${still.map(x => x.u.s).join(' / ')}`, status: 'DIFERENCIA', note: yet });
          else add({ found: `no dice ${ask.v}`, status: 'DIFERENCIA', note: 'Lo marcado cambió, pero no aparece en ese lugar lo que pidió el revisor' });
        } else if (ask.op === 'add') {
          const q = to(n), k = near(placesOf(B, ask.v), q), was = near(placesOf(A, ask.v), n);
          if (k && k.d <= 60 && !(was && was.d <= 60)) add({ found: ask.v, status: 'OK' });
          else if (k) add({ found: `${ask.v} a ${Math.round(k.d)} pt de la marca`, status: 'REVISAR', note: 'El texto está en la hoja: ver si es el que pidió el revisor' });
          else add({ found: 'no aparece', status: 'DIFERENCIA', note: yet });
        } else {
          add({ found: self ? 'para corregir' : !st.length ? 'mirar en la carta' : still.length === st.length ? 'lo marcado sigue igual' : 'lo marcado cambió', status: 'REVISAR', note: self ? 'Pedido del revisor en esta misma carta: leer el comentario' : 'El comentario no se puede controlar solo: ver si se hizo lo que pide' });
        }
      }
    }
    return out;
  }
  /* Cuánto de lo dibujado en a (recorte de la versión anterior) sigue dibujado en b (el mismo lugar en la nueva, con m píxeles más
     de margen por lado): 1 = todo. Imágenes RGBA { data, w, h }. Se prueba con b corrida hasta m píxeles. */
  function inkKept(a, b, m) {
    const dark = (I, x, y) => { const i = (y * I.w + x) * 4; return I.data[i] * 0.3 + I.data[i + 1] * 0.59 + I.data[i + 2] * 0.11 < 110; }, P = [];
    for (let y = 0; y < a.h; y++) for (let x = 0; x < a.w; x++) if (dark(a, x, y)) P.push([x, y]);
    if (P.length < 12) return null; // no hay trazos oscuros que comparar
    let best = 0;
    for (let dy = 0; dy <= 2 * m; dy++) for (let dx = 0; dx <= 2 * m; dx++) { let k = 0; for (const [x, y] of P) if (x + dx < b.w && y + dy < b.h && dark(b, x + dx, y + dy)) k++; best = Math.max(best, k / P.length); }
    return best;
  }
  // El texto ya no está pero el dibujo sigue: no está corregido
  const inkStill = f => ({ ...f, status: 'DIFERENCIA', cmt: 'DIFERENCIA', found: 'se sigue viendo en la carta', note: 'El PDF ya no tiene el texto, pero el dibujo de ese lugar no cambió: borrarla en el archivo de origen y volver a exportar' });
  /* Un comentario sobre algo que la comparación ya marcó va en esa misma fila (no se repite el ítem). Un pedido claro sin hacer
     pasa la fila a DIFERENCIA, salvo que lo que haya que corregir sea el reporte (la cota es el determinante de un tramo). */
  function mergeNotes(fs, rows) {
    const out = [...fs], own = [];
    for (const r of rows) {
      // el mismo comentario en las dos versiones (se reenvió la carta sin borrar las marcas) va una sola vez
      if (own.some(x => x.expected === r.expected && x.ref === r.ref && r.pos && x.pos && Math.hypot(x.pos.x - r.pos.x, x.pos.y - r.pos.y) < 8)) continue;
      own.push(r);
      const i = r.status === 'OK' || !r.pos || !r.tg.length ? -1 : out.findIndex(f => f.kind !== NOTE_KIND && !f.cmt && f.pos && (f.status === 'REVISAR' || f.status === 'DIFERENCIA') && Math.hypot(f.pos.x - r.pos.x, f.pos.y - r.pos.y) < 12 && r.tg.some(t => String(f.found || '').replace(/\s+/g, '') === t));
      if (i < 0) { out.push(r); continue; }
      const f = out[i], rep = f.whoTxt === 'reporte';
      out[i] = { ...f, cmt: r.status, old: r.old, status: r.status === 'DIFERENCIA' && !rep ? 'DIFERENCIA' : f.status, note: [f.note, `El revisor pidió ${r.expected}${rep ? ': consultarlo antes de borrarla' : ''}`].filter(Boolean).join(' · ') };
    }
    return out;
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
      for (const p of parts) { if (p.trim()) out.push({ s: p, x: it.x + off * cw, y: it.y, len: p.length * cw, h: it.h || 7 }); off += p.length; }
    }
    return out;
  }
  // Encabezado de columnas: el renglón que empieza con «Seq» y tiene más títulos de columna a su altura. Puede estar en cualquier
  // parte de la hoja: la tabla va centrada, y en una hoja de continuación con pocas filas queda bastante más abajo.
  function tableHead(pg) {
    const words = splitItems(pg), at = (re, y) => words.filter(w => re.test(w.s) && Math.abs(w.y - y) <= 16).sort((a, b) => Math.abs(a.y - y) - Math.abs(b.y - y) || a.y - b.y)[0];
    let best = null;
    for (const s of words.filter(w => COLS[0][1].test(w.s)).sort((a, b) => a.y - b.y)) {
      const h = { seq: s }; for (const [k, re] of COLS.slice(1)) { const c = at(re, s.y); if (c) h[k] = c; }
      if (h.fix && (!best || Object.keys(h).length > Object.keys(best).length)) best = h;
    }
    return best;
  }
  function parseTablePage(pg) {
    const head = tableHead(pg);
    if (!head) return [];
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
            (cells[k] = cells[k] || []).push({ s: p, x: it.x + off * cw, y: it.y, len: p.length * cw, h: it.h || 7 });
          }
          off += p.length;
        }
      }
      const row = { page: pg.num, y: s.y, x: s.x, cell: {} };
      for (const k of keys) {
        const arr = (cells[k] || []).sort((a, b) => (Math.abs(a.y - b.y) > 2 ? a.y - b.y : a.x - b.x));
        row[k] = arr.map(a => a.s).join(' ').replace(/\s+/g, ' ').trim();
        if (arr.length) row.cell[k] = wordsBox(arr);
      }
      row.box = wordsBox(Object.values(cells).flat().concat([{ x: s.x, y: s.y, len: s.len, h: s.h || 7 }]));
      return normRow(row);
    });
    // área de la tabla en la página (encabezado + filas): para recortar la imagen en el PDF
    if (rows.length) {
      // se suma la franja del título (renglones horizontales hasta 70 pt por encima del encabezado de columnas)
      const title = pg.items.filter(it => Math.abs(it.ang) < 3 && it.y < headY - 14 && it.y > headY - 70);
      const a0 = unionBox([wordsBox(Object.values(head)), title.length ? wordsBox(title) : null].concat(rows.map(r => r.box)));
      // y el renglón que sigue a la última fila (p.ej. "Fecha de diseño"), para no cortarlo a la mitad
      const foot = pg.items.filter(it => Math.abs(it.ang) < 3 && it.y > a0.y + a0.h && it.y < a0.y + a0.h + 16);
      const a = unionBox([a0, foot.length ? wordsBox(foot) : null]), P = 8;
      rows.area = { x: a.x - P, y: a.y - P, w: a.w + 2 * P, h: a.h + 2 * P };
    }
    return rows;
  }
  // caja (en puntos de la página) que encierra un conjunto de palabras; y es la línea base del texto
  function wordsBox(ws) {
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (const w of ws) { const h = w.h || 7; x0 = Math.min(x0, w.x); x1 = Math.max(x1, w.x + (w.len || h * 0.6)); y0 = Math.min(y0, w.y - h * 0.8); y1 = Math.max(y1, w.y + h * 0.22); }
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  }
  function unionBox(bs) {
    bs = bs.filter(Boolean); if (!bs.length) return null;
    const x0 = Math.min(...bs.map(b => b.x)), y0 = Math.min(...bs.map(b => b.y)), x1 = Math.max(...bs.map(b => b.x + b.w)), y1 = Math.max(...bs.map(b => b.y + b.h));
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  }
  function normRow(r) {
    const o = { ...r };
    o.seq = (r.seq || '').trim();
    // tramo sin fijo (CA, VA, VM…): la tabla pone «N/A» en Fix Ident; no es un fijo
    o.fix = tok(r.fix || ''); if (/^N\/?A$/i.test(o.fix)) o.fix = '';
    const c = parseCoord(r.coord || '');
    o.lat = c ? c.lat : null; o.lon = c ? c.lon : null;
    o.coordTxt = c ? c.txt : (r.coord || '').trim();
    // coma decimal ("30,6"): se lee como punto y se anota, porque la tabla usa punto (se informa como formato en la consistencia)
    const dec = v => (v || '').replace(/(\d),(\d)/g, '$1.$2');
    o.commas = ['dist', 'course', 'rnp'].filter(k => /\d,\d/.test(r[k] || '')).map(k => ({ k, raw: (r[k] || '').replace(/\s+/g, ' ').trim() }));
    const cm = dec(r.course).match(/(\d{3}(?:\.\d)?)\s*\(?\s*(\d{3}(?:\.\d+)?)?\s*\)?/);
    o.crsM = cm ? cm[1] : (/N\/A/i.test(r.course || '') ? 'N/A' : tok(r.course || ''));
    o.crsT = cm && cm[2] ? cm[2] : '';
    o.pt = tok(r.pt || ''); o.fo = tok(r.fo || ''); o.turn = tok(r.turn || '');
    o.dist = tok(dec(r.dist)); o.alt = tok(r.alt || ''); o.speed = tok(r.speed || '');
    o.nav = (r.nav || '').replace(/\s+/g, ' ').trim().toUpperCase(); o.rnp = tok(dec(r.rnp));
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
      if (!map.has(key)) map.set(key, { proc: key, title: pg.title, pages: [], rows: [], margins: [], named: !!pg.proc, part: pg.part || 1, of: pg.of || 1, lastPart: pg.part || 1 });
      map.get(key).lastPart = pg.part || 1;
      const t = map.get(key); t.pages.push(pg.num); t.rows.push(...rows); t.margins.push(marginInfo(pg)); (t.titles = t.titles || []).push(titleIds(pg));
      (t.areas = t.areas || {})[pg.num] = rows.area || null;
    }
    return new Map(joinTables([...map.values()]).map(t => [t.proc, t]));
  }
  // Hojas de una misma tabla que quedaron como tablas distintas: la ARINC cargada en un PDF por hoja, o una hoja de
  // continuación sin el nombre completo del procedimiento. Sin unirlas, cada parte se comparaba con todo el reporte y le
  // «faltaban» los fijos de la otra. Dos copias o versiones de la misma tabla (mismas filas) no se unen.
  // No modifica las tablas recibidas: devuelve objetos nuevos donde une.
  function joinTables(list) {
    const sig = r => [r.seq, r.fix, r.pt].join('|'), baseOf = p => p.split(' · ')[0];
    const joinable = (u, t) => {
      if (!u.rows.length || !t.rows.length) return false;
      const S = new Set(u.rows.map(sig)), rep = t.rows.filter(r => S.has(sig(r))).length;
      if (rep >= Math.min(u.rows.length, t.rows.length) * 0.5) return false;
      if (u.named && t.named && u.proc === t.proc) return true;
      // nombre incompleto en una de las dos (sin nombre o sin designador): tiene que ser la hoja que sigue
      const partial = !u.named || !t.named || (baseOf(u.proc) === baseOf(t.proc) && (u.proc === baseOf(u.proc) || t.proc === baseOf(t.proc)));
      const a = +u.rows[u.rows.length - 1].seq, b = +t.rows[0].seq;
      return partial && ((t.of > 1 && t.of === u.of && t.part === u.lastPart + 1) || (t.rows[0].pt !== 'IF' && b > a));
    };
    const out = [], blank = list.filter(t => !t.rows.length);
    if (blank.length < list.length) list = list.filter(t => t.rows.length); else blank.length = 0;
    for (const t of list.slice().sort((a, b) => (a.named && b.named && a.proc === b.proc ? (a.part || 1) - (b.part || 1) : 0))) {
      const i = out.findIndex(u => joinable(u, t));
      if (i < 0) { out.push(t); continue; }
      const u = out[i], best = !u.named || (t.named && t.proc.length > u.proc.length) ? t : u;
      out[i] = { ...u, proc: best.proc, title: best.title, named: u.named || t.named, lastPart: t.lastPart, of: Math.max(u.of || 1, t.of || 1), unread: (u.unread || 0) + (t.unread || 0), pages: u.pages.concat(t.pages), rows: u.rows.concat(t.rows), titles: (u.titles || []).concat(t.titles || []), margins: (u.margins || []).concat(t.margins || []), areas: { ...(u.areas || {}), ...(t.areas || {}) } };
    }
    // una hoja con formato de tabla de la que no salió ninguna fila no es otra tabla: se anota para avisarlo
    for (const b of blank) { const i = Math.max(0, out.findIndex(u => u.proc === b.proc)); out[i] = { ...out[i], unread: (out[i].unread || 0) + (b.unread || 0) + b.pages.length }; }
    return out;
  }

  /* ---------- Márgenes: encabezado, pie y textos de borde (fecha de diseño, cambios, criterio) ----------
     Se leen como campos con nombre y se comparan campo por campo, no como rótulos sueltos.
     Así "Fecha de diseño: MAY 2025" contra "DISEÑO EANA" sale como "falta la fecha de diseño en B",
     y no como un par de textos mal emparejados. */
  const MES = '(?:ENERO|FEBRERO|MARZO|ABRIL|MAYO|JUNIO|JULIO|AGOSTO|SEPTIEMBRE|SETIEMBRE|OCTUBRE|NOVIEMBRE|DICIEMBRE|ENE|FEB|MAR|ABR|MAY|JUN|JUL|AGO|SEP|SET|OCT|NOV|DIC)(?![A-ZÁÉÍÓÚ])';
  const MARGIN_RUN = [
    ['disenio', /^\s*(?:F\s*E\s*C\s*H\s*A\s*D\s*E\s*)?D\s*I\s*S\s*E\s*[ÑN]\s*O/i], // tolera espacios corridos ("Fechad e diseño")
    ['cambios', /^\s*CAMBIOS\s*:/i],
    ['changes', /^\s*CHANGES\s*:/i],
    ['criterio', /^\s*(?:PANS\s*-?\s*OPS|TERPS)/i],
    ['area', /^\s*DIRECCI[ÓO]N/i],
  ];
  const isMarginRun = (pg, r) => { const ny = r.y / pg.H; return ny < 0.045 || ny > 0.955 || MARGIN_RUN.some(([, re]) => re.test(r.s)); };
  const nrm = v => (v || '').toUpperCase().replace(/\s+/g, '').replace(/\.$/, '');
  // caja de un run (texto horizontal o rotado), en puntos de la página
  function runBox(r) {
    const a = (r.ang || 0) * DEG, u = [Math.cos(a), -Math.sin(a)], up = [u[1], -u[0]], h = r.h || 7, L = r.len || h;
    const b0 = [r.x0 - up[0] * h * 0.22, r.y0 - up[1] * h * 0.22];
    const P = [b0, [b0[0] + u[0] * L, b0[1] + u[1] * L], [b0[0] + up[0] * h * 1.02, b0[1] + up[1] * h * 1.02], [b0[0] + u[0] * L + up[0] * h * 1.02, b0[1] + u[1] * L + up[1] * h * 1.02]];
    const xs = P.map(p => p[0]), ys = P.map(p => p[1]);
    return { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
  }
  // dónde está escrito cada campo del margen (para marcarlo con un círculo en el PDF)
  const MARGIN_AT = { publicacion: /AIP\s*ARGENTINA/i, pagina: /\b[A-Z]{4}\s*(?:AD\s*2\s*\.|ENR\s*\d|GEN\s*\d)/, edicion: /AMDT|^SUP\b/i, fecha: new RegExp('\\b\\d{1,2}\\s*' + MES + '\\s*\\d{4}', 'i'), departamento: /DEPARTAMENTO/i };
  function marginInfo(pg) {
    const m = { page: pg.num, kind: pg.kind, proc: pg.proc || '', at: {} };
    // renglón por renglón (separados con " | "): en las cartas de aproximación la tabla de descenso queda pegada al pie
    // y, ordenando solo por x, sus números se intercalaban con "SUP A130/2026"
    const line = f => {
      const rs = pg.runs.filter(r => f(r.y / pg.H)).sort((a, b) => a.y - b.y), rows = [];
      for (const r of rs) { const row = rows.find(q => Math.abs(q.y - r.y) < 3); if (row) row.rs.push(r); else rows.push({ y: r.y, rs: [r] }); }
      return rows.map(q => q.rs.sort((a, b) => a.x - b.x).map(r => r.s).join(' ')).join(' | ').replace(/\s+/g, ' ').trim();
    };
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
      m.at[k] = runBox(r);
    }
    const hfRuns = pg.runs.filter(r => r.y / pg.H < 0.045 || r.y / pg.H > 0.92);
    // un campo puede venir partido en varios textos seguidos del mismo renglón ("AMDT" + "AIRAC 1/2027"): se encadenan
    const chain = r => { const out = [r]; let last = r; for (let n = 0; n < 6; n++) { const end = last.x0 + last.len, nx = pg.runs.find(q => !out.includes(q) && Math.abs(q.ang) < 3 && Math.abs(q.y0 - last.y0) < 2 && q.x0 > end - 1 && q.x0 - end < (last.h || 7) * 1.2); if (!nx) break; out.push(nx); last = nx; } return out; };
    for (const [k, re] of Object.entries(MARGIN_AT)) if (m[k]) { const r = hfRuns.find(r => re.test(r.s)) || pg.runs.find(r => (r.y / pg.H < 0.12 || r.y / pg.H > 0.85) && re.test(r.s)); if (r) m.at[k] = Math.abs(r.ang) < 3 && k !== 'departamento' ? unionBox(chain(r).map(runBox)) : runBox(r); }
    // "AIP" y "ARGENTINA" a veces quedan como dos textos separados en el mismo renglón
    if (m.publicacion && !m.at.publicacion) {
      const a = hfRuns.find(r => /^AIP$/i.test(r.t)), b = a && hfRuns.find(r => /^ARGENTINA/i.test(r.t) && Math.abs(r.y - a.y) < 3 && r.x0 > a.x0 && r.x0 - a.x0 < 120);
      if (a) m.at.publicacion = unionBox([runBox(a), b ? runBox(b) : null]);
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
        const at = (m, tab) => m.at && m.at[k] && va !== vb ? { tab, page: m.page, box: m.at[k] } : null;
        const base = { proc, kind, ref, field: label, expected: va || '—', found: vb || '—', page: a.page || b.page, side: a.page ? 'A' : 'B', cells: cellsOf(at(a, 'A'), at(b, 'B')) };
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
  // Ubicación de un dato en la página de la tabla (para marcarlo con un círculo en el PDF).
  // tab: 'A' / 'B' (lado de la tabla) o 'T' (la única tabla de una comparación carta vs tabla).
  const CELLCOL = { coordTxt: 'coord', crsM: 'course', crsT: 'course' };
  const cellOf = (r, k, tab) => r && r.page != null ? { tab: tab || 'T', page: r.page, box: (r.cell && r.cell[CELLCOL[k] || k]) || r.box || null } : null;
  const cellsOf = (...cs) => cs.filter(c => c && c.box);

  // Divide la tabla en tramos (cada fila IF inicia uno)
  // Una transición nueva empieza con un IF o cuando la secuencia vuelve a empezar (en las SID cada transición arranca con un CF desde la pista).
  function segments(rows) {
    const segs = []; let cur = null, prev = null;
    for (const r of rows) {
      const restart = prev && /^\d+$/.test(r.seq) && /^\d+$/.test(prev.seq) && +r.seq <= +prev.seq;
      if (r.pt === 'IF' || !cur || restart) { cur = []; segs.push(cur); }
      cur.push(r); prev = r;
    }
    return segs;
  }

  /* --- Consistencia interna de una tabla --- */
  function checkTable(t, opt) {
    const out = checkTitles(t, opt.side).map(f => ({ ...f, proc: t.proc, kind: 'Consistencia', sides: ['título correcto', 'tabla'] }));
    const tolD = opt.tolDist, tolC = opt.tolCourse;
    // variación de cada fila (magnético − verdadero, −180 a 180) y la mediana de la tabla
    const mt = r => /^\d{3}/.test(r.crsM || '') && /^\d/.test(r.crsT || '') ? angDiff(parseInt(r.crsM, 10), +r.crsT) : null;
    const vars = t.rows.map(mt).filter(v => v != null).sort((a, b) => a - b), vMed = vars[vars.length >> 1];
    for (const seg of segments(t.rows)) {
      for (let i = 1; i < seg.length; i++) {
        const p = seg[i - 1], r = seg[i];
        if (r.pt === 'HM' || r.pt === 'HA' || r.pt === 'HF') continue;
        if (p.lat == null || r.lat == null) continue;
        const g = inverse(p.lat, p.lon, r.lat, r.lon);
        const ref = `${p.fix} → ${r.fix}`;
        if (g.nm < 0.05) {
          // dos fijos distintos en el mismo punto con una distancia publicada: casi siempre una coordenada copiada
          if (p.fix !== r.fix && /^\d/.test(r.dist) && +r.dist > 0.1) out.push(F({ proc: t.proc, kind: 'Consistencia', ref, seq: r.seq, field: 'Distancia (NM)', expected: r.dist, found: '0.00 (calc.)', status: 'DIFERENCIA', note: `${r.fix} tiene las mismas coordenadas que ${p.fix}: revisar la coordenada copiada`, page: r.page, side: opt.side, cells: cellsOf(cellOf(r, 'coordTxt', opt.side), cellOf(p, 'coordTxt', opt.side)) }));
          continue;
        }
        if (/^\d/.test(r.dist) && !Number.isFinite(+r.dist)) {
          out.push(F({ proc: t.proc, kind: 'Consistencia', ref, seq: r.seq, field: 'Distancia (NM)', expected: g.nm.toFixed(2) + ' (calc.)', found: r.dist, status: 'REVISAR', note: 'No se pudo leer el valor publicado como número', page: r.page, side: opt.side, cells: cellsOf(cellOf(r, 'dist', opt.side)) }));
        } else if (/^\d/.test(r.dist)) {
          const dd = Math.abs(g.nm - +r.dist);
          out.push(F({ proc: t.proc, kind: 'Consistencia', ref, seq: r.seq, field: 'Distancia (NM)', expected: r.dist, found: g.nm.toFixed(2) + ' (calc.)',
            status: dd <= tolD ? 'OK' : (dd <= tolD * 3 ? 'REVISAR' : 'DIFERENCIA'),
            note: dd <= tolD ? '' : `Diferencia ${dd.toFixed(2)} NM entre lo publicado y lo calculado desde las coordenadas`, page: r.page, side: opt.side, cells: cellsOf(cellOf(r, 'dist', opt.side)) }));
        }
        if (r.crsT && /^\d/.test(r.crsT)) {
          const c1 = Math.abs(angDiff(g.az1, +r.crsT)), c2 = Math.abs(angDiff(g.az2, +r.crsT)), cd = Math.min(c1, c2);
          // CF después de sobrevolar un fijo: el avión sale virando y toma el curso más adelante, así que no es el rumbo entre los dos
          // fijos. Solo se avisa si la recta del curso pasa a más de 6 NM del fijo de salida: ningún viraje se abre tanto
          if (r.pt === 'CF' && /^Y/i.test(p.fo || '') && cd > tolC && Math.abs(Math.sin(cd * DEG)) * g.nm <= 6 && cd < 120) {
            // un número mal copiado se ve igual: magnético menos verdadero tiene que dar lo mismo que en el resto de la tabla
            const v = mt(r);
            if (v != null && vars.length >= 4 && Math.abs(angDiff(v, vMed)) > 1.05) out.push(F({ proc: t.proc, kind: 'Consistencia', ref, seq: r.seq, field: 'Curso magnético y verdadero', expected: `diferencia de ${vMed.toFixed(1)}° (resto de la tabla)`, found: `${r.crsM} − ${r.crsT} = ${v.toFixed(1)}°`, status: 'REVISAR', note: 'Uno de los dos cursos de este tramo puede estar mal copiado', page: r.page, side: opt.side, cells: cellsOf(cellOf(r, 'crsM', opt.side), cellOf(r, 'crsT', opt.side)) }));
            continue;
          }
          out.push(F({ proc: t.proc, kind: 'Consistencia', ref, seq: r.seq, field: 'Curso verdadero (°)', expected: r.crsT, found: g.az1.toFixed(1) + ' (calc.)',
            status: cd <= tolC ? 'OK' : (r.pt === 'CF' || cd <= tolC * 3 ? 'REVISAR' : 'DIFERENCIA'),
            note: cd <= tolC ? '' : `Diferencia ${cd.toFixed(1)}° con el rumbo geodésico entre fijos` + (r.pt === 'CF' ? ' (tramo CF: el curso puede no ser el geodésico desde el fijo anterior)' : ''), page: r.page, side: opt.side, cells: cellsOf(cellOf(r, 'crsT', opt.side)) }));
        }
      }
    }
    for (const r of t.rows) for (const c of (r.commas || [])) {
      const label = { dist: 'Distancia (NM)', course: 'Curso', rnp: 'RNP' }[c.k];
      out.push(F({ proc: t.proc, kind: 'Consistencia', ref: rowRef(r), seq: r.seq, field: label + ' · formato', expected: c.raw.replace(/(\d),(\d)/g, '$1.$2'), found: c.raw, status: 'REVISAR', note: 'Separador decimal con coma; el resto de la tabla usa punto. El valor se leyó igual para los controles.', page: r.page, side: opt.side, cells: cellsOf(cellOf(r, c.k, opt.side)) }));
    }
    // La diferencia magnético − verdadero NO se compara entre tramos: la variación cambia según el fijo y la fecha
    // de cálculo, y no tiene por qué ser la misma en todo el procedimiento (criterio de los diseñadores).
    // coordenadas del mismo fijo repetidas con distinto valor
    const byFix = new Map();
    for (const r of t.rows) { if (r.lat == null) continue; if (!byFix.has(r.fix)) byFix.set(r.fix, []); byFix.get(r.fix).push(r); }
    const byCoord = new Map();
    for (const [fx, arr] of byFix) { const k = arr[0].coordTxt; if (!byCoord.has(k)) byCoord.set(k, []); byCoord.get(k).push(fx); }
    for (const [k, fxs] of byCoord) if (fxs.length > 1) out.push(F({ proc: t.proc, kind: 'Consistencia', ref: fxs.join(' = '), field: 'Coordenadas', expected: 'una coordenada por fijo', found: k, status: 'REVISAR', note: 'Fijos distintos con la misma coordenada exacta', page: byFix.get(fxs[0])[0].page, side: opt.side, cells: cellsOf(...fxs.map(fx => cellOf(byFix.get(fx)[0], 'coordTxt', opt.side))) }));
    for (const [fx, arr] of byFix) {
      const u = [...new Set(arr.map(r => r.coordTxt))];
      if (u.length > 1) out.push(F({ proc: t.proc, kind: 'Consistencia', ref: fx, field: 'Coordenadas', expected: u[0], found: u.slice(1).join(' / '), status: 'DIFERENCIA', note: 'El mismo fijo aparece con coordenadas distintas dentro de la tabla', page: arr[0].page, side: opt.side, cells: cellsOf(...arr.map(r => cellOf(r, 'coordTxt', opt.side))) }));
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
      if (!a) { out.push(F({ proc: tA.proc, kind: 'Tabla vs tabla', ref: rowRef(b), seq: b.seq, field: 'Fila', expected: '—', found: 'Fila presente solo en B', status: 'DIFERENCIA', page: b.page, side: 'B', cells: cellsOf(cellOf(b, 'row', 'B')) })); continue; }
      if (!b) { out.push(F({ proc: tA.proc, kind: 'Tabla vs tabla', ref: rowRef(a), seq: a.seq, field: 'Fila', expected: 'Fila presente solo en A', found: '—', status: 'DIFERENCIA', page: a.page, side: 'A', cells: cellsOf(cellOf(a, 'row', 'A')) })); continue; }
      if (a.fix !== b.fix) out.push(F({ proc: tA.proc, kind: 'Tabla vs tabla', ref: 'Seq ' + a.seq, seq: a.seq, field: 'Identificador de fijo', expected: a.fix, found: b.fix, status: 'DIFERENCIA', page: a.page, side: 'A', cells: cellsOf(cellOf(a, 'fix', 'A'), cellOf(b, 'fix', 'B')) }));
      for (const [k, label] of FIELDS) {
        let va = a[k] || '', vb = b[k] || '';
        if (k === 'coordTxt' && a.lat != null && b.lat != null) {
          const same = Math.abs(a.lat - b.lat) < 0.005 / 3600 && Math.abs(a.lon - b.lon) < 0.005 / 3600;
          out.push(F({ proc: tA.proc, kind: 'Tabla vs tabla', ref: rowRef(a), seq: a.seq, field: label, expected: va, found: vb, status: same ? 'OK' : 'DIFERENCIA', page: a.page, side: 'A', cells: cellsOf(cellOf(a, k, 'A'), cellOf(b, k, 'B')) }));
          continue;
        }
        const na = k === 'nav' ? va.replace(/\s/g, '') : va, nb = k === 'nav' ? vb.replace(/\s/g, '') : vb;
        if (!va && !vb) continue;
        out.push(F({ proc: tA.proc, kind: 'Tabla vs tabla', ref: rowRef(a), seq: a.seq, field: label, expected: va || '(vacío)', found: vb || '(vacío)', status: na === nb ? 'OK' : 'DIFERENCIA', page: a.page, side: 'A', cells: cellsOf(cellOf(a, k, 'A'), cellOf(b, k, 'B')) }));
      }
    }
    return out;
  }

  /* --- Carta vs tabla --- */
  const FIX_RE = /^(?:[A-Z]{5}|[A-Z]{2}\d{3}|RW\d{2}[LRC]?|FAP|MAPT)$/;
  const STOP = new Set(['AIRES', 'EMERG', 'AIRAC', 'ENERO', 'MARZO', 'ABRIL', 'JUNIO', 'JULIO', 'LOCAL', 'CHART', 'NOTAS', 'NOTES', 'CLIMB', 'RIGHT', 'TRACK', 'TURNO', 'SPEED', 'ABOVE', 'BELOW', 'ALTUR', 'LIGHT', 'ROUTE', 'VISTA', 'TODOS', 'HASTA', 'MAPTS', 'TOWER', 'GROUP', 'NORTE', 'MINIM', 'SALTA', 'TRAMO', 'LUJAN', 'RUMBO', 'HOLDS', 'DATUM', 'NOTAM', 'RADAR', 'DESDE', 'CAMPO', 'MEDIO', 'FINAL', 'ENTRY']);
  function segDist(px, py, ax, ay, bx, by) {
    const dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy;
    if (L2 < 1) return { d: Math.hypot(px - ax, py - ay), t: 0 };
    let t = ((px - ax) * dx + (py - ay) * dy) / L2;
    const tc = Math.max(0, Math.min(1, t));
    return { d: Math.hypot(px - (ax + tc * dx), py - (ay + tc * dy)), t };
  }
  // navs: radioayudas de 3 letras de la tabla (VOR/NDB de inicio de una STAR). Solo se aceptan esas, como rótulo suelto:
  // un patrón genérico de 3 letras tomaría GND, APP, TWR, etc.
  // nombres de países escritos en curva sobre el límite internacional: cada letra o sílaba va con otro ángulo y
  // un pedazo («BLICA», «NTINA», «IENTA») parece un fijo de 5 letras
  const BORDER_WORDS = ['REPUBLICA', 'ARGENTINA', 'ORIENTAL', 'URUGUAY', 'PARAGUAY', 'BRASIL', 'BOLIVIA', 'CHILE', 'FEDERATIVA', 'PLURINACIONAL'];
  const borderPiece = r => { const a = Math.abs(((r.ang || 0) % 90 + 90) % 90); if (a < 5 || a > 85) return false; const w = r.t.normalize('NFD').replace(/[\u0300-\u036f]/g, ''); return BORDER_WORDS.some(b => b.includes(w)); };
  function chartLabels(pg, navs) {
    const runs = pg.runs;
    const fixes = runs.filter(r => (FIX_RE.test(r.t) || (navs && navs.has(r.t) && r.s.trim() === r.t)) && !/\s/.test(r.s) && !/^FL\d{3}$/.test(r.t) && !STOP.has(r.t) && !borderPiece(r));
    const crs = runs.filter(r => /^\d{3}º$/.test(r.t)).map(r => ({ ...r, v: r.t.slice(0, 3) }));
    const dist = runs.filter(r => /^\d{1,3}\.\d$/.test(r.t)).map(r => ({ ...r, v: r.t }));
    const alts = [];
    for (const r of runs) { if (r.s.length > 24) continue; const re = /(\d{3,5})'|(FL\d{3})/g; let m; while ((m = re.exec(r.t))) alts.push({ ...r, v: m[1] || m[2] }); }
    return { fixes, crs, dist, alts };
  }
  function altVal(a) { const m = (a || '').match(/(FL\d{3}|\d{3,5})/); return m ? m[1] : null; }

  // Tramo que empieza con un viraje (sobrevuelo del fijo anterior y curso hasta el siguiente): la carta dibuja una curva y rotula
  // solo la parte recta que llega al fijo. Devuelve esa parte: el punto desde donde llega, según el curso verdadero, y el fijo.
  const turnTail = (a, b, crsT) => {
    const L = Math.hypot(b.x - a.x, b.y - a.y) * 0.6, z = crsT * DEG;
    return [{ ...a, x: b.x - L * Math.sin(z), y: b.y + L * Math.cos(z) }, b];
  };
  /* La tabla está incompleta: el título dice «1/2» y hay una sola hoja, o de una hoja no se pudo leer ninguna fila. Sin este aviso,
     los fijos que están en esa hoja salen como errores de la carta o del reporte. */
  /* ---------- Títulos de SID y STAR: cada punto con su número y su letra ----------
     ref: el título contra el que se controla, { src: 'la carta' | 'el reporte', ids }. Sin ref, las hojas de la tabla se controlan entre sí.
     opt.bad: solo los títulos mal escritos en sí mismos (para una carta sola). */
  const DES_FIELD = 'Designador del título';
  function titleRows(sheets, ref, opt = {}) {
    sheets = (sheets || []).filter(Boolean); const out = [], at = s => opt.where === 'carta' ? 'Título de la carta' : `Título de la tabla · hoja ${sheets.indexOf(s) + 1}`;
    const add = (s, it, o) => out.push({ ref: at(s), field: DES_FIELD, status: 'DIFERENCIA', ...o, des: [(it ? it.name : o.expected.split(' ')[0]) + '|' + (opt.where || 'tabla' + s.page)], _at: [{ it, s }] });
    const by = l => { const m = new Map(); for (const x of l) if (x.id) m.set(x.name, (m.get(x.name) || new Set()).add(x.id)); return m; }, txt = l => l.map(x => x.txt).join(' - ');
    const names = l => new Set(l.map(x => x.name));
    // entre hojas manda el título más completo que más se repite
    const main = sheets.slice().sort((a, b) => b.ids.filter(x => x.id).length - a.ids.filter(x => x.id).length || sheets.filter(x => txt(x.ids) === txt(b.ids)).length - sheets.filter(x => txt(x.ids) === txt(a.ids)).length)[0];
    for (const s of sheets) {
      const R = ref && ref.ids.length ? ref : s !== main && !opt.where ? { src: `la hoja ${sheets.indexOf(main) + 1}`, ids: main.ids } : null, want = R ? by(R.ids) : new Map(), RN = R ? names(R.ids) : null, all = by(sheets.flatMap(x => x.ids).concat(ref ? ref.ids : []));
      if (!s.ids.length) { add(s, null, { fault: opt.where || 'tabla', expected: R ? txt(R.ids) : 'punto, número y letra', found: '—', status: R ? 'DIFERENCIA' : 'REVISAR', note: 'No se leyó ningún designador debajo del título' }); continue; }
      const extra = RN ? s.ids.filter(x => !RN.has(x.name)) : [], lost = R ? R.ids.filter(x => !names(s.ids).has(x.name)) : [];
      for (const it of s.ids) {
        const known = all.get(it.name), W = want.get(it.name);
        if (!it.id) {
          const src = known ? (want.get(it.name) ? R.src[0].toUpperCase() + R.src.slice(1) : 'Otra hoja') : '';
          add(s, it, { fault: opt.where || 'tabla', expected: known ? `${it.name} ${[...known].join(' o ')}` : `${it.name} + número y letra`, found: it.txt, note: `${it.raw === it.name ? 'Falta el número y la letra' : /\d/.test(it.raw) ? 'Falta la letra o está mal escrito' : 'Falta el número o está mal escrito'}: cada punto del título lleva su identificador${src ? ` · ${src} dice «${it.name} ${[...known].join(' o ')}»` : ''}` });
        } else if (W && !W.has(it.id)) add(s, it, { expected: `${it.name} ${[...W].join(' o ')}`, found: it.txt, note: `No coincide con ${R.src}` });
        else if (extra.includes(it)) { const l = lost.shift(); add(s, it, l ? { expected: l.txt, found: it.txt, note: `No coincide con ${R.src}` } : { expected: '—', found: it.txt, note: `No figura en el título de ${R.src.replace(/^el /, 'l ')}`.replace('de l ', 'del ') }); }
        if (it.id && s.ids.find(x => x.name === it.name && x.id === it.id) !== it) add(s, it, { fault: opt.where || 'tabla', expected: 'una sola vez', found: it.txt, note: 'El mismo designador está repetido en el título' });
      }
      for (const l of lost) add(s, null, { expected: l.txt, found: '—', note: `Está en ${/^la hoja/.test(R.src) ? R.src : 'el título de ' + R.src} y falta acá`.replace('de el ', 'del ') });
    }
    // lo mismo en varias hojas es un solo hallazgo, con el lugar marcado en cada una
    const uni = new Map();
    for (const f of out) { const k = [f.expected, f.found, f.note].join('|'), u = uni.get(k); if (u) { u._at.push(...f._at); u.des.push(...f.des); } else uni.set(k, f); }
    for (const f of uni.values()) if (f._at.length > 1) { const n = [...new Set(f._at.map(x => sheets.indexOf(x.s) + 1))]; if (n.length > 1) f.ref = `Título de la tabla · hojas ${n.slice(0, -1).join(', ')} y ${n[n.length - 1]}`; }
    return [...uni.values()];
  }
  // las filas de título, con la celda marcada en la tabla o la posición en la carta
  const titleCells = (l, tab) => l.map(({ _at, ...f }) => F({ ...f, page: _at[0].s.page, side: tab, cells: _at.map(x => ({ tab: tab || 'T', page: x.s.page, box: (x.it && x.it.box) || x.s.box })) }));
  function checkTitles(t, side) {
    if (!(t.titles || []).some(Boolean)) return [];
    const l = titleRows(t.titles), fx = new Set(t.rows.map(r => r.fix));
    // un punto del título que no está en ninguna fila de la tabla (con todas las hojas cargadas)
    if (!missingSheets(t)) for (const s of (t.titles || []).filter(Boolean)) for (const it of s.ids) if (it.id && !fx.has(it.name) && !l.some(f => f._at.some(x => x.it === it))) l.push({ ref: `Título de la tabla · hoja ${t.titles.filter(Boolean).indexOf(s) + 1}`, field: DES_FIELD, status: 'REVISAR', expected: 'un punto de la tabla', found: it.txt, note: `${it.name} no está en ninguna fila de la tabla`, des: [it.name + '|tabla' + s.page], _at: [{ it, s }] });
    return titleCells(l, side);
  }
  // El mismo error de título visto en varias comparaciones va una sola vez (la primera: contra el reporte o la carta, que dicen qué va).
  // Las hojas de la tabla se comparan entre sí solo si ninguna otra comparación habla de ese punto.
  function onceTitles(fs) {
    const seen = new Set(), rep = fs.find(f => f.kind === 'Reporte vs carta' && f.field === 'Designadores' && f.status !== 'OK'), nm = f => (f.expected + ' ' + f.found).match(/[A-Z]{2,5}(?= |$)/g) || [];
    const said = new Set(fs.filter(f => f.des && f.kind !== 'Consistencia' && f.fault !== 'carta').flatMap(nm));
    return fs.filter(f => f.kind !== 'Consistencia').concat(fs.filter(f => f.kind === 'Consistencia')).filter(f => {
      if (!f.des) return true;
      if (f.des.every(d => seen.has(d)) || (f.kind === 'Consistencia' && /la hoja \d/.test(f.note) && !f.fault && nm(f).some(n => said.has(n))) || (rep && f.fault === 'carta' && tok(rep.note).includes(tok(f.expected)))) return false;
      f.des.forEach(d => seen.add(d)); return true;
    });
  }
  function missingSheets(t) {
    const n = t.pages.length + (t.unread || 0), of = Math.max(t.of || 1, n); if (!t.unread && n >= of) return null;
    return { ref: 'Tabla ARINC 424', field: 'Hojas de la tabla', expected: `${of} ${of === 1 ? 'hoja' : 'hojas'}`, found: t.unread ? `${t.unread} sin leer` : `${n} ${n === 1 ? 'cargada' : 'cargadas'}`, status: 'REVISAR',
      note: `${t.unread ? 'Hay una hoja de la tabla de la que no se pudo leer ninguna fila' : 'El título de la tabla dice que tiene más hojas: cargar las que faltan'}. Mientras tanto, los fijos que están ahí figuran como si no estuvieran en la tabla` };
  }
  // Fijos de la tabla cuya coordenada es de fiar: no la repite otro fijo y cierra con la distancia de algún tramo de la misma tabla.
  // Una coordenada mal copiada (la misma en tres filas seguidas) no puede hacer pasar por equivocado un rótulo bien puesto.
  function trustedFixes(t) {
    const key = r => r.lat.toFixed(5) + ',' + r.lon.toFixed(5), rows = t.rows.filter(r => r.fix && r.lat != null), own = new Map(), ok = new Set(), tried = new Set();
    for (const r of rows) { if (!own.has(key(r))) own.set(key(r), new Set()); own.get(key(r)).add(r.fix); }
    for (const seg of segments(t.rows)) for (let i = 1; i < seg.length; i++) {
      const a = seg[i - 1], b = seg[i], d = parseFloat(b.dist); if (b.pt !== 'TF' || !(d > 0) || a.lat == null || b.lat == null || !a.fix || !b.fix) continue;
      tried.add(a.fix).add(b.fix); if (Math.abs(inverse(a.lat, a.lon, b.lat, b.lon).nm - d) <= 0.3) ok.add(a.fix).add(b.fix);
    }
    return [...new Map(rows.filter(r => own.get(key(r)).size === 1 && (ok.has(r.fix) || !tried.has(r.fix))).map(r => [r.fix, { ident: r.fix, coord: { lat: r.lat, lon: r.lon, txt: r.coordTxt } }])).values()];
  }
  function compareChartTable(pg, t, opt) {
    const out = [];
    const tableFixes = new Set(t.rows.map(r => r.fix).filter(Boolean));
    const L = chartLabels(pg, new Set([...tableFixes].filter(f => /^[A-Z]{3}$/.test(f))));
    const occ = fx => L.fixes.filter(f => f.t === fx);
    const base0 = { proc: t.proc, kind: 'Carta vs tabla', page: pg.num, side: 'C' }, base = base0;
    // Umbral sin rótulo de fijo (RW13 en las cartas ILS): se ubica con la georreferencia de la carta (grilla o fijos rotulados)
    // y las coordenadas de la tabla, para que los tramos que llegan o salen de él tomen sus rótulos de curso y distancia
    const thrPos = new Map();
    const unl = [...tableFixes].filter(fx => /^RW\d/.test(fx) && !occ(fx).length);
    if (unl.length) {
      const tf = [...new Map(t.rows.filter(r => r.fix && r.coord).map(r => [r.fix, { ident: r.fix, coord: parseCoord(r.coord) }])).values()].filter(f => f.coord);
      const G = tf.length >= 3 ? georef(pg, tf) : null;
      if (G) for (const fx of unl) {
        const f = tf.find(x => x.ident === fx); if (!f) continue;
        const q = G(f.coord); if (q.x > 0 && q.y > 0 && q.x < pg.W && q.y < pg.H) thrPos.set(fx, { t: fx, s: fx, x: q.x, y: q.y, ang: 0, synth: true });
      }
    }
    /* Los fijos se reconocen por su posición, no por el parecido del nombre: con las coordenadas de la tabla se sabe dónde va cada uno
       en la carta. Los puntos numerados de un procedimiento (VC002, VC003, VC004…) difieren en un dígito y son todos distintos. */
    const geoFix = trustedFixes(t);
    const GP = geoFix.length >= 3 ? georef(pg, geoFix) : null, MF = GP && mapFrame(pg, GP, geoFix), badLab = misplacedLabels(pg, GP, geoFix, L.fixes);
    const place = fx => { const f = GP && geoFix.find(x => x.ident === fx); if (!f) return null; const p = GP(f.coord); return p.x > 0 && p.y > 0 && p.x < pg.W && p.y < pg.H && !(MF.frame && !inRect(MF.frame, p)) && !MF.under(p) ? p : null; };
    const dist2 = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
    for (const [fx, m] of badLab) thrPos.set(fx, { t: fx, s: fx, ...place(fx), ang: 0, synth: true });
    // stand: dónde está en la carta un fijo sin su rótulo (el nombre equivocado que lo ocupa, o el punto de sus coordenadas), para que
    // un solo nombre mal escrito no arrastre avisos de los cursos, distancias y altitudes de ese punto
    const stand = new Map();
    const occT = fx => { const o = badLab.has(fx) ? [] : occ(fx); return o.length ? o : stand.has(fx) ? [stand.get(fx)] : thrPos.has(fx) ? [thrPos.get(fx)] : []; };
    const lack = missingSheets(t); if (lack) out.push(F({ ...base, ...lack }));
    // 0) Título: los mismos designadores en la carta y en cada hoja de la tabla, y cada uno con su número y letra
    const T = titleIds(pg), sheets = (t.titles || []).filter(Boolean);
    if (T) {
      if (sheets.length) {
        const l = titleCells(titleRows(sheets, { src: 'la carta', ids: T.ids }), 'T'), ref = sheets.slice().sort((a, b) => b.ids.filter(x => x.id).length - a.ids.filter(x => x.id).length)[0];
        // lo esperado sale de la carta y lo encontrado es de la tabla, al revés que en el resto de carta vs tabla
        out.push(...l.map(f => ({ ...f, ...base, sides: ['carta', 'tabla'], pos: (T.ids.find(x => f.expected.split(' ')[0] === x.name) || T.ids.find(x => f.found.split(' ')[0] === x.name) || { pos: { x: T.base.x, y: T.base.y } }).pos })));
        const c = titleRows([T], { src: 'la tabla', ids: ref.ids }, { where: 'carta' }).filter(f => f.fault);
        out.push(...c.map(({ _at, ...f }) => F({ ...base, ...f, pos: _at[0].it ? _at[0].it.pos : { x: T.base.x, y: T.base.y } })));
        if (!l.length && !c.length && T.ids.length) out.push(F({ ...base, ref: 'Título', field: DES_FIELD, expected: T.ids.map(x => x.txt).join(' - '), found: 'igual en la tabla', pos: { x: T.base.x, y: T.base.y } }));
      }
      // rótulos del cuerpo de la carta («LUTSO 2U» en un recuadro o sobre la ruta): el mismo designador que en el título
      const W = new Map(); for (const x of T.ids) if (x.id) W.set(x.name, (W.get(x.name) || []).concat(x.id.split('/')));
      const own = new Set(T.ids.map(x => x.run)), said = new Set();
      for (const r of pg.runs) {
        const m = !own.has(r) && r.t.match(/^([A-Z]{2,5})(\d[A-Z])$/); if (!m || !W.has(m[1]) || W.get(m[1]).includes(m[2]) || tableFixes.has(r.t) || said.has(r.t)) continue; said.add(r.t);
        out.push(F({ ...base, ref: 'Rótulo de la carta', field: 'Designador en la carta', expected: W.get(m[1]).map(x => m[1] + ' ' + x).join(' o '), found: r.s, status: 'DIFERENCIA', note: 'No coincide con el título de la carta', fault: 'carta', sides: ['título de la carta', 'carta'], pos: r }));
      }
    }
    // 1) Fijos de la tabla en la carta
    for (const fx of tableFixes) {
      const o = occ(fx);
      const anyText = pg.runs.some(r => r.t.includes(fx));
      const isRw = /^RW\d/.test(fx);
      const p = o.length || isRw ? null : place(fx);
      if (p) {
        stand.set(fx, { t: fx, s: fx, ...p, ang: 0, synth: true });
        // en su punto está escrito el nombre de otro fijo de la tabla, que además figura donde le corresponde (rótulo copiado)
        const g = L.fixes.filter(l => dist2(l, p) < 45 && tableFixes.has(l.t) && occ(l.t).length > 1 && place(l.t) && dist2(place(l.t), l) > dist2(l, p) && occ(l.t).some(k => k !== l && dist2(k, place(l.t)) < 65)).sort((a, b) => dist2(a, p) - dist2(b, p))[0];
        if (g) {
          stand.set(fx, { ...g, synth: true });
          out.push(F({ ...base, _row: t.rows.find(x => x.fix === fx), _col: 'fix', ref: fx, field: 'Fijo', expected: fx, found: g.t, status: 'DIFERENCIA', note: `En la posición de ${fx} la carta dice «${g.t}», que ya figura en su propio punto: rótulo repetido`, pos: g }));
          continue;
        }
      }
      out.push(F({ ...base, _row: t.rows.find(x => x.fix === fx), _col: 'fix', ref: fx, field: 'Fijo', expected: fx, found: o.length ? `${o.length} rótulo(s)` : thrPos.has(fx) ? 'umbral ubicado por coordenadas' : (anyText ? 'solo en notas/textos' : '—'),
        status: o.length || thrPos.has(fx) ? 'OK' : (anyText || isRw ? 'REVISAR' : 'NO ENCONTRADO'),
        note: o.length ? '' : thrPos.has(fx) ? 'Umbral sin rótulo de fijo (habitual en cartas ILS/convencionales): se ubica con la grilla de la carta y las coordenadas de la tabla para controlar sus tramos' : isRw ? 'Umbral sin rótulo de fijo (habitual en cartas ILS/convencionales)' : (anyText ? 'El identificador aparece en un texto pero no como rótulo de fijo' : 'El fijo de la tabla no figura en la carta'), pos: o[0] || null }));
    }
    // 2) Fijos de la carta que no están en la tabla
    const seen = new Set(), hFix = Math.min(...L.fixes.filter(f => tableFixes.has(f.t)).map(f => f.h || 0));
    for (const f of L.fixes) {
      // «AEROPARQUE / JORGE / NEWBERY»: renglón de un topónimo, en letra bastante más chica que la de los fijos
      if (!tableFixes.has(f.t) && f.h < hFix * 0.75) continue;
      // FAP y MAPt son la función del punto (van junto al fijo que la cumple), no un identificador de la tabla
      if (tableFixes.has(f.t) || seen.has(f.t) || f.t === 'FAP' || f.t === 'MAPT') continue; seen.add(f.t);
      const one = x => x.length === f.t.length && [...x].filter((ch, k) => ch !== f.t[k]).length === 1, num = /\d{3}$/.test(f.t), inMap = GP && !(MF.frame && !inRect(MF.frame, f)) && !MF.insets.some(b => inRect(b, f));
      // por posición: el rótulo está en el punto de un fijo de la tabla que no tiene el suyo al lado
      const here = inMap ? geoFix.map(x => ({ id: x.ident, p: place(x.ident) })).filter(x => x.p && dist2(x.p, f) < 45 && !/^RW\d/.test(x.id) && !occ(x.id).some(o => dist2(o, x.p) < 65)).sort((a, b) => dist2(a.p, f) - dist2(b.p, f))[0] : null;
      // por el nombre, solo si la posición no lo descarta: un fijo de 5 letras con una cambiada, o un punto numerado que falta en la carta
      const far = x => { const p = inMap && place(x); return !!p && dist2(p, f) > 120; };
      const like = here ? [] : [...tableFixes].filter(x => one(x) && !far(x) && (!occ(x).length || !num)).sort((a, b) => occ(a).length - occ(b).length);
      const twin = here ? here.id : num && like.length > 1 ? null : like[0];
      if (!twin) { out.push(F({ ...base, ref: f.t, field: 'Fijo', expected: '—', found: f.t, status: 'REVISAR', note: 'Rótulo con formato de fijo que no figura en la tabla de este procedimiento' + (lack ? ': puede estar en la hoja de la tabla que falta' : ''), pos: f })); continue; }
      if (here) stand.set(twin, { ...f, synth: true });
      // el mismo fijo no se informa dos veces (como faltante y como mal escrito)
      const dup = out.findIndex(o => o.ref === twin && o.field === 'Fijo' && o.status !== 'OK' && !o.pos); if (dup >= 0) out.splice(dup, 1);
      out.push(F({ ...base, _row: t.rows.find(x => x.fix === twin), _col: 'fix', ref: twin, field: 'Fijo', expected: twin, found: f.t, status: here || !num ? 'DIFERENCIA' : 'REVISAR', pos: f,
        note: here ? `Está en la posición de ${twin} según las coordenadas de la tabla, y ese punto no tiene su rótulo: el nombre no coincide` : num ? `«${f.t}» no figura en la tabla y ${twin} falta en la carta: ver si es el mismo punto` : 'Rótulo casi igual a un fijo de la tabla: posible error de tipeo' }));
    }
    for (const [fx, m] of badLab) out.push(F({ ...base, _row: t.rows.find(x => x.fix === fx), _col: 'fix', ref: fx, field: 'Rótulo sobre su punto', expected: `${fx} en ${m.f.coord.txt}`, found: m.o ? `«${fx}» escrito junto a la posición de ${m.o.ident}` : `«${fx}» escrito lejos de su punto`, status: 'DIFERENCIA', pos: m.r,
      note: 'Según las coordenadas de la tabla' + (m.at ? ` · en el punto de ${fx} la carta dice «${m.at.ident}»` : ` · el punto de ${fx} no tiene rótulo`) }));
    // 3) Tramos: curso y distancia
    const pending = [];
    for (const seg of segments(t.rows)) {
      for (let i = 1; i < seg.length; i++) {
        const p = seg[i - 1], r = seg[i];
        const ref = r.pt === 'HM' ? `Espera ${r.fix}` : `${p.fix} → ${r.fix}`;
        const hold = /^H[MAF]$/.test(r.pt);
        const A = occT(p.fix), B = occT(r.fix);
        const combos = [];
        if (hold) for (const b of B) combos.push([b, b]);
        else for (const a of A) for (const b of B) combos.push([a, b]);
        // un rótulo girado tiene que ir paralelo al tramo (dirección entre los rótulos o, con coordenadas, la del rumbo verdadero)
        const ca = p.coord && r.coord && parseCoord(p.coord), cb = ca && parseCoord(r.coord);
        const azAng = ca && cb ? 90 - inverse(ca.lat, ca.lon, cb.lat, cb.lon).az1 : null;
        if (r.pt === 'CF' && ca && cb && Number.isFinite(parseFloat(r.crsT))) {
          const g = inverse(ca.lat, ca.lon, cb.lat, cb.lon);
          if (Math.abs(angDiff(g.az1, parseFloat(r.crsT))) > 15) for (const c of combos.slice()) combos.push(turnTail(c[0], c[1], parseFloat(r.crsT)));
        }
        const parallel = (lab, c) => { if (Math.abs(lab.ang || 0) < 3) return true; const angs = [Math.atan2(-(c[1].y - c[0].y), c[1].x - c[0].x) / DEG].concat(azAng != null ? [azAng] : []); return angs.some(a => { const d = Math.abs(((lab.ang - a) % 180 + 180) % 180); return Math.min(d, 180 - d) <= 20; }); };
        const near = (lab, c) => {
          if (hold) { const d = Math.hypot(lab.x - c[0].x, lab.y - c[0].y); return d < opt.holdRadius ? d : null; }
          if (!parallel(lab, c)) return null;
          const s = segDist(lab.x, lab.y, c[0].x, c[0].y, c[1].x, c[1].y);
          // una radioayuda de 3 letras suele estar dentro de un recuadro "fuera de escala": el rótulo no está sobre la línea
          // sino a un costado, así que el tramo que llega a ella se busca con un corredor 1.5× más ancho
          const w = opt.corridor * (/^[A-Z]{3}$/.test(c[0].t) || /^[A-Z]{3}$/.test(c[1].t) ? 1.5 : 1);
          return s.d < w && s.t > -0.15 && s.t < 1.15 ? s.d : null;
        };
        // Se juntan todos los tramos y después se asignan rótulos 1 a 1 (ver más abajo):
        // un mismo rótulo "9.0" ya no puede justificar dos tramos distintos.
        // Un tramo común a varias transiciones (p. ej. MUGUL → VUPOL repetido en cada STAR) se controla una sola vez:
        // si cada copia pidiera su propio rótulo, la 2.ª en adelante tomaría el rótulo de otro tramo como "error".
        const check = (field, val, labels, fmt, col) => {
          if (!val || !/^\d/.test(val)) return;
          const k = [hold ? 'H' : p.fix, r.fix, field, val].join('|'), prev = pending.find(q => q.key === k);
          if (prev) { prev.seqs.push(r.seq); return; }
          pending.push({ key: k, ref, seq: r.seq, seqs: [r.seq], field, val, labels, fmt, combos, near, row: r, col });
        };
        if (r.crsM && /^\d{3}/.test(r.crsM)) check('Curso magnético', r.crsM.slice(0, 3), L.crs, v => v + 'º', 'crsM');
        if (r.dist && /^\d/.test(r.dist)) {
          if (hold) {
            const v = r.dist.replace(/\.0$/, '');
            const lab = pg.runs.find(x => new RegExp('^' + v.replace('.', '\\.') + '(\\.0)?NM$').test(x.t));
            out.push(F({ ...base, _row: r, _col: 'dist', ref, seq: r.seq, field: 'Distancia de alejamiento', expected: r.dist + ' NM', found: lab ? lab.s : '—', status: lab ? 'OK' : 'NO ENCONTRADO', pos: lab || (B[0] || null) }));
          } else check('Distancia (NM)', r.dist, L.dist, v => v + ' NM', 'dist');
        }
      }
    }
    // Asignación global: pares (tramo, rótulo con el mismo valor) ordenados por distancia, sin repetir rótulo.
    const used = new Set(), got = new Map();
    const pairs = [];
    pending.forEach((q, qi) => { for (const c of q.combos) for (const lab of q.labels) { if (lab.v !== q.val) continue; const d = q.near(lab, c); if (d != null) pairs.push({ qi, lab, d }); } });
    pairs.sort((x, y) => x.d - y.d);
    for (const pr of pairs) { if (got.has(pr.qi) || used.has(pr.lab)) continue; got.set(pr.qi, pr.lab); used.add(pr.lab); }
    // 2.ª pasada: tramo corto o rótulo corrido del tramo. Se acepta el par curso/distancia del tramo (los dos valores iguales
    // a la tabla, con el mismo giro y uno junto al otro) hasta el doble del corredor: dos valores juntos no son casualidad.
    pending.forEach((q, qi) => {
      if (got.has(qi) || q.field !== 'Curso magnético' || !q.combos.length || /^H[MAF]$/.test(q.row.pt)) return;
      const di = pending.findIndex(x => x.row === q.row && x.field === 'Distancia (NM)'); if (di < 0 || got.has(di)) return;
      const dq = pending[di];
      let best = null;
      for (const c of q.labels) { if (c.v !== q.val || used.has(c)) continue;
        for (const d of dq.labels) { if (d.v !== dq.val || used.has(d) || Math.abs((c.ang || 0) - (d.ang || 0)) > 4 || Math.hypot(c.x - d.x, c.y - d.y) > 16) continue;
          for (const cb of q.combos) { const sd = segDist((c.x + d.x) / 2, (c.y + d.y) / 2, cb[0].x, cb[0].y, cb[1].x, cb[1].y); if (sd.d < opt.corridor * 2 && sd.t > -0.6 && sd.t < 1.6 && (!best || sd.d < best.d)) best = { c, d, d: sd.d }; } } }
      if (best) { got.set(qi, best.c); got.set(di, best.d); used.add(best.c); used.add(best.d); }
    });
    // 3.ª pasada: uno de los dos ya está asociado y el otro, con el valor de la tabla, va pegado a él (mismo giro): es del mismo tramo.
    // Pasa en los tramos que salen virando: la recta dibujada se aparta de la línea entre los dos rótulos.
    pending.forEach((q, qi) => {
      if (got.has(qi) || /^H[MAF]$/.test(q.row.pt)) return;
      const mi = pending.findIndex((x, i) => i !== qi && x.row === q.row && got.has(i)); if (mi < 0) return;
      const a = got.get(mi), b = q.labels.filter(l => l.v === q.val && !used.has(l) && Math.abs((l.ang || 0) - (a.ang || 0)) <= 4 && Math.hypot(l.x - a.x, l.y - a.y) <= 16).sort((x, y) => Math.hypot(x.x - a.x, x.y - a.y) - Math.hypot(y.x - a.x, y.y - a.y))[0];
      if (b) { got.set(qi, b); used.add(b); }
    });
    // Tramos que salen de un fijo sin rótulo (inicio fuera de escala, solo en un texto): su rótulo no se puede ubicar,
    // pero tampoco puede ser "el valor equivocado" de otro tramo. Se reservan los rótulos libres con su valor.
    for (const q of pending) if (!q.combos.length) for (const lab of q.labels) if (lab.v === q.val) used.add(lab);
    pending.forEach((q, qi) => {
      const { ref, seq, field, val, labels, fmt, combos, near } = q, base = { ...base0, _row: q.row, _col: q.col };
      const common = q.seqs.length > 1 ? `Tramo común a ${q.seqs.length} transiciones (Seq ${q.seqs.join(', ')}): se controla una vez` : '';
      if (got.has(qi)) { out.push(F({ ...base, ref, seq, field, expected: fmt(val), found: fmt(val), status: 'OK', note: common, pos: got.get(qi) })); return; }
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
      if (best && shared && shared.d <= best.d) best = null; // el rótulo correcto está más cerca: es compartido, no un error
      if (best) out.push(F({ ...base, ref, seq, field, expected: fmt(val), found: fmt(best.lab.v), status: 'DIFERENCIA', note: 'El rótulo junto al tramo tiene otro valor', pos: best.lab }));
      else if (shared) out.push(F({ ...base, ref, seq, field, expected: fmt(val), found: fmt(val) + ' (rótulo compartido)', status: 'REVISAR', note: 'El único rótulo con este valor ya corresponde a otro tramo: confirmar que un solo rótulo cubre los dos', pos: shared.lab }));
      else {
        const elsewhere = labels.find(l => l.v === val && !used.has(l));
        out.push(F({ ...base, ref, seq, field, expected: fmt(val), found: elsewhere ? 'en otra zona de la carta' : '—', status: elsewhere ? 'REVISAR' : 'NO ENCONTRADO',
          note: elsewhere ? 'El valor existe en la carta pero no junto a este tramo' : 'No hay rótulo con este valor junto al tramo', pos: elsewhere || (combos[0] && combos[0][1]) }));
      }
    });
    // 3b) Perfil de la IAC: fila «TO THR 13 (NM)» debajo de cada fijo = distancia por la trayectoria hasta el umbral,
    // y los cursos dibujados en el perfil = curso del tramo en el que caen (entre los fijos rotulados del perfil)
    const thrRow = pg.runs.find(x => /^TOTHR(\d{2}[LRC]?)/.test(x.t));
    const rwSeg = thrRow && segments(t.rows).find(sg => sg.some(r => r.fix === 'RW' + thrRow.t.match(/^TOTHR(\d{2}[LRC]?)/)[1]));
    if (rwSeg) {
      const rw = 'RW' + thrRow.t.match(/^TOTHR(\d{2}[LRC]?)/)[1], ri = rwSeg.findIndex(r => r.fix === rw);
      const rowVals = pg.runs.filter(x => Math.abs(x.y - thrRow.y) < 2.5 && x.x > thrRow.x && /^\d{1,2}\.\d$/.test(x.t));
      const coordOf = fx => { const r = t.rows.find(q => q.fix === fx && q.coord); return r ? parseCoord(r.coord) : null; };
      const profFix = [];
      for (let i = 0; i < ri; i++) {
        const fx = rwSeg[i].fix; if (!fx || profFix.some(q => q.fx === fx)) continue;
        // rótulo del fijo en el perfil: encima de la fila, a menos de 120 pt, con un valor de la fila debajo
        const lab = occ(fx).filter(l => thrRow.y - l.y > 15 && thrRow.y - l.y < 120 && rowVals.some(v => Math.abs(v.x - l.x) < 12)).sort((a, b) => b.y - a.y)[0];
        if (!lab) continue;
        const cell = rowVals.filter(v => Math.abs(v.x - lab.x) < 12).sort((a, b) => Math.abs(a.x - lab.x) - Math.abs(b.x - lab.x))[0];
        let sum = 0, geo = 0, okGeo = true;
        for (let j = i + 1; j <= ri; j++) {
          sum += +rwSeg[j].dist || 0;
          const a = coordOf(rwSeg[j - 1].fix), b = coordOf(rwSeg[j].fix);
          if (a && b) geo += inverse(a.lat, a.lon, b.lat, b.lon).nm; else okGeo = false;
        }
        const exps = [sum.toFixed(1)].concat(okGeo ? [(Math.floor(geo * 10 + 0.5 + 1e-9) / 10).toFixed(1)] : []);
        profFix.push({ fx, lab, i });
        out.push(F({ ...base, _row: rwSeg[i], _col: 'dist', ref: `${fx} → ${rw} (perfil)`, seq: rwSeg[i].seq, field: 'Distancia al umbral (perfil)', expected: [...new Set(exps)].join(' o ') + ' NM', found: cell.t + ' NM', status: exps.includes((+cell.t).toFixed(1)) ? 'OK' : 'DIFERENCIA',
          note: `Fila «${thrRow.s.trim()}» debajo de ${fx}: suma de los tramos de la tabla hasta el umbral (${sum.toFixed(1)} NM)` + (okGeo ? `; por coordenadas ${geo.toFixed(2)} NM` : ''), pos: cell }));
      }
      // cursos del perfil: rótulos «134º» entre la línea de los fijos y la fila de distancias
      if (profFix.length) {
        profFix.sort((a, b) => a.lab.x - b.lab.x);
        const top = Math.min(...profFix.map(q => q.lab.y));
        for (const c of L.crs.filter(x => x.y > top && x.y < thrRow.y)) {
          // tramo en el que cae: desde el último fijo del perfil a su izquierda hasta el siguiente (o el umbral)
          const k = profFix.filter(q => q.lab.x <= c.x).pop(); if (!k) continue;
          const nxt = profFix.find(q => q.lab.x > c.x), to = nxt ? nxt.i : ri;
          const legs = rwSeg.slice(k.i + 1, to + 1).filter(r => r.crsM && /^\d{3}/.test(r.crsM));
          if (!legs.length) continue;
          const want = [...new Set(legs.map(r => r.crsM.slice(0, 3)))], ref = `${k.fx} → ${nxt ? nxt.fx : rw} (perfil)`;
          out.push(F({ ...base, _row: legs[0], _col: 'crsM', ref, seq: legs[0].seq, field: 'Curso en el perfil', expected: want.join(' / ') + 'º', found: c.s.trim(), status: want.includes(c.v) ? 'OK' : 'DIFERENCIA', note: 'Rótulo de curso dibujado en el perfil, entre los fijos del tramo', pos: c }));
        }
      }
    }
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
          out.push(F({ ...base, _row: r, _col: 'alt', ref, seq: r.seq, field: 'Altitud de umbral', expected: r.alt, found: `THR ${thr}' + RDH ${rdh}' = ${sum}'`, status: sum === +v ? 'OK' : 'DIFERENCIA', note: sum === +v ? '' : 'La altitud del umbral en la tabla no coincide con elevación del umbral + RDH de la carta', pos: rdhL }));
        } else out.push(F({ ...base, _row: r, _col: 'alt', ref, seq: r.seq, field: 'Altitud de umbral', expected: r.alt, found: '—', status: 'REVISAR', note: 'No se encontraron elevación del umbral y RDH para verificar', pos: null }));
        continue;
      }
      // tramo sin fijo (CA hasta una altitud): no hay rótulo al que arrimarse; basta con que la altitud figure en la carta
      if (!r.fix) {
        const lab = L.alts.find(a => a.v === v), inTxt = !lab && new RegExp('\\b' + v + '(FT|\'|\\b)').test(pg.runs.map(x => x.s.toUpperCase()).join(' '));
        out.push(F({ ...base, _row: r, _col: 'alt', ref, seq: r.seq, field: 'Altitud', expected: r.alt, found: lab ? lab.s : inTxt ? v + ' (en texto)' : '—', status: lab || inTxt ? 'OK' : 'REVISAR',
          note: lab || inTxt ? `Tramo ${r.pt || ''} sin fijo: el valor figura en la carta` : `Tramo ${r.pt || ''} sin fijo: no se encontró la altitud en la carta`, pos: lab || null }));
        continue;
      }
      const o = occ(r.fix).length ? occ(r.fix) : stand.has(r.fix) ? [stand.get(r.fix)] : [];
      const near = [];
      for (const f of o) for (const a of L.alts) { const d = Math.hypot(a.x - f.x, a.y - f.y); if (d < opt.altRadius || (/MHA/.test(a.t) && d < opt.holdRadius)) near.push({ a, d }); }
      near.sort((p, q) => p.d - q.d);
      const hit = near.find(n => n.a.v === v);
      if (hit) {
        out.push(F({ ...base, _row: r, _col: 'alt', ref, seq: r.seq, field: 'Altitud', expected: r.alt, found: hit.a.s, status: 'OK', note: 'Valor coincide; la simbología (sub/sobrerrayado) se verifica a ojo', pos: hit.a }));
        // Si el fijo está rotulado más de una vez, cada rótulo tiene que llevar una altitud de la tabla.
        const okVals = new Set(t.rows.filter(x => x.fix === r.fix).map(x => altVal(x.alt)).filter(Boolean));
        for (const f of o) {
          const n = L.alts.map(a => ({ a, d: Math.hypot(a.x - f.x, a.y - f.y) })).filter(z => z.d < opt.altRadius && !/MHA|MSA/.test(z.a.t)).sort((p, q) => p.d - q.d)[0];
          if (n && n.a !== hit.a && !okVals.has(n.a.v)) out.push(F({ ...base, _row: r, _col: 'alt', ref, seq: r.seq, field: 'Altitud (otro rótulo del fijo)', expected: r.alt, found: n.a.s, status: 'REVISAR', note: 'Otro rótulo del mismo fijo muestra una altitud que no está en la tabla (¿error o cota de terreno?)', pos: n.a }));
        }
      }
      // Prioridad: un rótulo junto al fijo con otro valor pesa más que encontrar el valor en un texto.
      else if (near.length) out.push(F({ ...base, _row: r, _col: 'alt', ref, seq: r.seq, field: 'Altitud', expected: r.alt, found: near[0].a.s, status: 'DIFERENCIA', note: 'La altitud rotulada junto al fijo es distinta', pos: near[0].a }));
      else if (new RegExp('\\b' + v + '(FT|\'|\\b)').test(pg.runs.map(x => x.s.toUpperCase()).join(' ')))
        out.push(F({ ...base, _row: r, _col: 'alt', ref, seq: r.seq, field: 'Altitud', expected: r.alt, found: v + ' (en texto)', status: 'REVISAR', note: 'El valor figura en un texto de la carta (p.ej. frustrada) pero no junto al fijo', pos: o[0] || null }));
      else out.push(F({ ...base, _row: r, _col: 'alt', ref, seq: r.seq, field: 'Altitud', expected: r.alt, found: '—', status: 'REVISAR', note: 'No se encontró altitud rotulada junto al fijo', pos: o[0] || null }));
    }
    // 5) Velocidades (presencia)
    const sp = new Set(t.rows.map(r => (r.speed.match(/(\d{3})/) || [])[1]).filter(Boolean));
    const allT = pg.runs.map(r => r.t).join(' ');
    for (const v of sp) {
      const lab = pg.runs.find(r => new RegExp('(MAX)?' + v + 'KT').test(r.t));
      out.push(F({ ...base, _row: t.rows.find(r => (r.speed.match(/(\d{3})/) || [])[1] === v), _col: 'speed', ref: 'Velocidad', field: 'Límite de velocidad', expected: v + ' KT', found: lab ? lab.s : '—', status: lab ? 'OK' : 'REVISAR', note: lab ? 'Presente en la carta (no se vincula a un fijo puntual)' : 'No se encontró el límite de velocidad en la carta', pos: lab || null }));
    }
    // 6) Texto de aproximación frustrada (inglés) vs tabla
    const ma = pg.runs.map(r => r.s).join(' ').match(/Missed Approach:[^]*?(?=Aproximaci|$)/i);
    if (ma) {
      const re = /course\s+(\d{3})º?\s+(?:to|until)\s+([A-Z]{2}\d{3}|[A-Z]{5})/gi; let m;
      while ((m = re.exec(ma[0]))) {
        const row = t.rows.find(r => r.fix === m[2].toUpperCase() && r.crsM && r.crsM.startsWith(m[1]));
        const anyRow = t.rows.find(r => r.fix === m[2].toUpperCase() && /^\d/.test(r.crsM));
        out.push(F({ ...base, _row: row || anyRow, _col: 'crsM', ref: 'Frustrada → ' + m[2].toUpperCase(), field: 'Curso en texto de frustrada', expected: anyRow ? anyRow.crsM + 'º' : '—', found: m[1] + 'º', status: row ? 'OK' : (anyRow ? 'DIFERENCIA' : 'REVISAR'), note: row ? '' : (anyRow ? 'El texto de la frustrada no coincide con la tabla' : 'Fijo del texto no encontrado en la tabla') }));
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
        out.push(F({ ...base, _row: finalRows[0], _col: 'crsM', ref: 'Aproximación final', field: 'FINAL APCH CRS', expected: finalRows[0].crsM + 'º', found: near.t, status: finalRows[0].crsM.startsWith(v) ? 'OK' : 'DIFERENCIA', pos: near }));
      }
    }
    for (const f of out) { if ('_row' in f) { f.cells = cellsOf(cellOf(f._row, f._col, 'T')); delete f._row; delete f._col; } }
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
        unplaced: fs.filter(f => !f.pos && !f.box && !f.at).map(f => f.n) };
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

  /* ---------- Reportes de diseño (Instrument Procedure Report: SID, STAR, aproximación) ----------
     El reporte trae más datos que la carta. Lo que va a la carta está en azul o celeste: el color se lee
     del PDF (operador de relleno de cada texto), no de una imagen. Las secciones se reconocen por su
     título, no por el número, porque la numeración cambia entre el reporte de SID, STAR y aproximación. */
  const REPORT_RE = /Instrument\s+Procedure\s*\/\s*[\w ]*Report/i;
  function isReportPage(pg, all) {
    all = all || pg.items.map(i => i.s).join(' ');
    if (REPORT_RE.test(all)) return true;
    return /P[áa]gina\s+\d+\s+de\s+\d+/i.test(all) && pg.items.some(i => /^\d{1,2}[a-z]?\.\s+[A-Z][A-Za-z]/.test(i.s.trim()));
  }
  // Códigos de operador de pdf.js 3.11 (iguales en el navegador y en Node)
  const OPS_DEF = { save: 10, restore: 11, transform: 12, moveTo: 13, lineTo: 14, curveTo: 15, curveTo2: 16, curveTo3: 17, closePath: 18, rectangle: 19, paintFormXObjectBegin: 74, paintFormXObjectEnd: 75, constructPath: 91, setFillRGBColor: 59, showText: 44, showSpacedText: 45, nextLineShowText: 46, nextLineSetSpacingShowText: 47 };
  const rgbArg = a => {
    if (!a) return [0, 0, 0];
    const v = a.length === 1 || typeof a === 'string' ? a[0] || a : a;
    if (typeof v === 'string') { const h = v.replace('#', ''); return [0, 2, 4].map(k => parseInt(h.slice(k, k + 2), 16)); }
    const w = v && v[0] !== undefined && typeof v[0] !== 'number' ? v[0] : v;
    return [+w[0] || 0, +w[1] || 0, +w[2] || 0];
  };
  const isBlue = c => !!c && c[2] >= 150 && c[2] - c[0] >= 70 && c[2] - c[1] >= 25;
  const isWhite = c => !!c && c.every(v => v > 225);
  function applyTextColors(ol, items, OPS) {
    const O = Object.assign({}, OPS_DEF, OPS || (root.pdfjsLib && root.pdfjsLib.OPS) || {});
    const stream = [], stack = [];
    let col = [0, 0, 0];
    for (let i = 0; i < ol.fnArray.length; i++) {
      const f = ol.fnArray[i], a = ol.argsArray[i];
      if (f === O.save) stack.push(col);
      else if (f === O.restore) col = stack.pop() || col;
      else if (f === O.setFillRGBColor) col = rgbArg(a);
      else if (f === O.showText || f === O.showSpacedText || f === O.nextLineShowText || f === O.nextLineSetSpacingShowText) {
        const g = f === O.nextLineSetSpacingShowText ? a[2] : a[0];
        for (const gl of g || []) if (gl && typeof gl === 'object') for (const ch of String(gl.unicode || '').replace(/°/g, 'º')) if (ch.trim()) stream.push([ch, col]);
      }
    }
    // Los textos salen en el mismo orden que los operadores: se alinean carácter a carácter.
    let p = 0;
    for (const it of items) {
      const cnt = new Map();
      for (const ch of it.s.replace(/\s+/g, '')) {
        let q = p; const lim = Math.min(stream.length, p + 80);
        while (q < lim && stream[q][0] !== ch) q++;
        if (q < lim) { const k = stream[q][1].join(','); cnt.set(k, (cnt.get(k) || 0) + 1); p = q + 1; }
      }
      let best = null, bn = 0; for (const [k, n] of cnt) if (n > bn) { best = k; bn = n; }
      it.rgb = best ? best.split(',').map(Number) : null;
      it.blue = isBlue(it.rgb);
    }
  }

  const num = s => { if (s == null) return null; const m = String(s).match(/-?\d+(?:[.,]\d+)?/); return m ? parseFloat(m[0].replace(',', '.')) : null; };
  // rótulos de cota («561'»), también cuando quedaron pegados a otro texto que tienen al lado («561' GND» de un espacio aéreo)
  const elevLabels = runs => runs.flatMap(r => {
    if (/^\d{2,5}'$/.test(r.t)) return [r];
    const m = /^(\d{2,4}')\s+[^\d\s]/.exec(r.s) || /[^\d\s]\s+(\d{2,4}')$/.exec(r.s); if (!m || Math.abs(r.ang) >= 3 || r.x0 == null || r.s.length > 12 || /MHA|MAX|MNM|ALT|ELEV|TA\b|\(/i.test(r.s)) return [];
    const len = r.len * m[1].length / r.s.length, x0 = m.index === 0 && r.s.startsWith(m[1]) ? r.x0 : r.x0 + r.len - len;
    return [{ ...r, s: m[1], t: m[1], x0, len, x: x0 + len / 2 }];
  });
  const roundUp5 = v => Math.floor(v + 0.5 + 1e-9); // 0,5 o más: hacia arriba (criterio de las guías)
  const ftTxt = v => v == null ? '—' : (Math.round(v * 100) / 100).toString().replace('.', ',') + ' ft';
  const altLabel = a => !a ? '—' : a.fl ? 'FL' + String(a.fl).padStart(3, '0') : roundUp5(a.ft) + "'";
  function parseAlt(s) {
    const t = String(s || '');
    let m = t.match(/FL\s*(\d{2,3})/i); if (m) return { fl: +m[1], txt: t.trim() };
    m = t.match(/(\d{3,5}(?:[.,]\d+)?)\s*(?:ft|')/i); if (m) return { ft: num(m[1]), txt: t.trim() };
    return null;
  }
  // Coordenadas del reporte: "S 34°13'20,00" W 059°26'29,00"" o "S 33:55:22,85 W 58:24:50,27"
  function parseCoordR(s) {
    const t = String(s || '').replace(/,(?=\d)/g, '.').replace(/[’′]/g, "'").replace(/[”″]|''/g, '"').replace(/º/g, '°');
    const re = /([NS])\s*(\d{1,2})\s*[°:\s]\s*(\d{1,2})\s*['":\s]\s*(\d{1,2}(?:\.\d+)?)\s*"?\s*([EW])\s*(\d{1,3})\s*[°:\s]\s*(\d{1,2})\s*['":\s]\s*(\d{1,2}(?:\.\d+)?)/;
    let m = t.match(re);
    if (m) return mkCoord(m[1], m[2], m[3], m[4], m[5], m[6], m[7], m[8]);
    // formato de "Highest Point": 34° 36' 44.6000" S  58° 21' 36.9804" W
    m = t.match(/(\d{1,2})\s*°\s*(\d{1,2})\s*'\s*(\d{1,2}(?:\.\d+)?)\s*"?\s*([NS])\s+(\d{1,3})\s*°\s*(\d{1,2})\s*'\s*(\d{1,2}(?:\.\d+)?)\s*"?\s*([EW])/);
    return m ? mkCoord(m[4], m[1], m[2], m[3], m[8], m[5], m[6], m[7]) : null;
  }
  function mkCoord(ns, d1, m1, s1, ew, d2, m2, s2) {
    const lat = (+d1 + +m1 / 60 + +s1 / 3600) * (ns === 'S' ? -1 : 1), lon = (+d2 + +m2 / 60 + +s2 / 3600) * (ew === 'W' ? -1 : 1);
    return { lat, lon, txt: `${ns} ${String(d1).padStart(2, '0')}°${String(m1).padStart(2, '0')}'${(+s1).toFixed(2).padStart(5, '0')}" ${ew} ${String(d2).padStart(3, '0')}°${String(m2).padStart(2, '0')}'${(+s2).toFixed(2).padStart(5, '0')}"` };
  }
  const nmBetween = (a, b) => { const k = Math.cos((a.lat + b.lat) / 2 * DEG); return Math.hypot((a.lat - b.lat) * 60, (a.lon - b.lon) * 60 * k); };
  function nmToSeg(p, a, b) { // distancia (NM) de un punto a un tramo, en plano local
    const k = Math.cos(p.lat * DEG), P = [p.lon * 60 * k, p.lat * 60], A = [a.lon * 60 * k, a.lat * 60], B = [b.lon * 60 * k, b.lat * 60];
    return segDist(P[0], P[1], A[0], A[1], B[0], B[1]).d;
  }

  function reportLines(pages) {
    const L = [];
    for (const pg of pages) {
      const its = pg.items.filter(i => Math.abs(i.ang) < 3 && i.s.trim()).slice().sort((a, b) => a.y - b.y || a.x - b.x);
      let cur = null;
      for (const it of its) {
        if (cur && Math.abs(it.y - cur.y) <= 2.5) cur.items.push(it);
        else { cur = { page: pg.num, y: it.y, items: [it] }; L.push(cur); }
      }
    }
    for (const l of L) { l.items.sort((a, b) => a.x - b.x); l.text = l.items.map(i => i.s.trim()).join('  '); }
    return L.filter(l => !/^P[áa]gina\s+\d+\s+de\s+\d+$/i.test(l.text));
  }
  const subLine = (l, its) => ({ page: l.page, y: l.y, items: its, text: its.map(i => i.s.trim()).join('  ') });
  function reportSections(lines) {
    const S = [];
    let cur = null;
    for (const l of lines) {
      const hs = l.items.filter(it => /^\d{1,2}[a-z]?\.\s*[A-Za-z]/.test(it.s.trim()) && (!it.rgb || isWhite(it.rgb)));
      if (hs.length) {
        cur = hs.map((h, k) => { const m = h.s.trim().match(/^(\d{1,2}[a-z]?)\.\s*(.*)$/); return { num: m[1], title: m[2].trim(), page: l.page, y: l.y, head: h, x0: k ? h.x : -1e9, x1: k + 1 < hs.length ? hs[k + 1].x : 1e9, lines: [] }; });
        S.push(...cur);
        continue;
      }
      if (!cur) continue;
      if (cur.length === 1) cur[0].lines.push(l);
      else for (const s of cur) { const its = l.items.filter(it => it.x >= s.x0 - 2 && it.x < s.x1 - 2); if (its.length) s.lines.push(subLine(l, its)); }
    }
    for (const s of S) s.text = s.lines.map(l => l.text).join('\n');
    return S;
  }
  const SEC = {
    procId: /Procedure Identification/i, adName: /^AD Name/i, icao: /ICAO Identifier/i, classif: /^Classification/i,
    newRev: /New or Revised/i, effDate: /Effective Date/i, arp: /Aerodrome Reference Point/i, adElev: /AD Elevation/i,
    comm: /Communications? Block/i, variation: /Variation\s*\/\s*Declination/i, fixes: /NAVAID,?\s*Fix and Waypoint/i,
    thr: /Threshold Information/i, der: /Departure End of Runway/i, msa: /Minimum Sector Altitude/i,
    obst: /^Controlling Obstacles(?!.*Cont)/i, obstCont: /^Controlling Obstacles.*Cont/i, holding: /^Holding/i, remarks: /^Remarks/i,
    rdhta: /RDH\s*\/\s*TA/i, gp: /GP Angle/i, climb: /Climb Gradient/i, minima: /Landing Minima/i,
    text: /\btext\b|Operational Notes|Sketch Notes|Missed Approach Instruction/i
  };
  const secAll = (R, k) => R.sections.filter(s => SEC[k].test(s.title));
  const sec1 = (R, k) => secAll(R, k)[0] || null;

  // Tabla con encabezados: cada texto va a la columna de encabezado más cercana; las filas se arman
  // alrededor de una columna "ancla" (la que siempre tiene un valor, p.ej. la coordenada).
  function gridRows(sec, heads, anchor, anchorRe, maxGap = 13) {
    if (!sec) return [];
    let hl = -1, H = {};
    for (let i = 0; i < Math.min(sec.lines.length, 8) && hl < 0; i++) {
      const found = {};
      for (let j = i; j < Math.min(sec.lines.length, i + 4); j++) for (const it of sec.lines[j].items) for (const [k, re] of heads) if (!found[k] && re.test(it.s.trim())) found[k] = it;
      if (Object.keys(found).length >= Math.min(heads.length, 3)) { H = found; hl = i; }
    }
    if (hl < 0 || !H[anchor]) return [];
    const keys = Object.keys(H), cx = keys.map(k => H[k].x + (H[k].len || 0) / 2);
    const headLast = Math.max(...keys.map(k => sec.lines.findIndex(l => l.items.includes(H[k]))));
    const colOf = it => { const c = it.x + (it.len || 0) / 2; let b = 0; for (let i = 1; i < keys.length; i++) if (Math.abs(cx[i] - c) < Math.abs(cx[b] - c)) b = i; return keys[b]; };
    const data = sec.lines.slice(headLast + 1);
    const cells = data.map(l => { const o = {}; for (const it of l.items) { const k = colOf(it); (o[k] = o[k] || []).push(it); } return { l, o }; });
    const anchors = cells.filter(c => c.o[anchor] && c.o[anchor].some(it => anchorRe.test(it.s)));
    const rows = anchors.map(a => ({ anchor: a, parts: [a] }));
    for (const c of cells) {
      if (anchors.includes(c)) continue;
      let best = null;
      for (const r of rows) { if (r.anchor.l.page !== c.l.page) continue; const d = Math.abs(r.anchor.l.y - c.l.y); if (d <= maxGap && (!best || d < best.d)) best = { r, d }; }
      if (best) best.r.parts.push(c);
    }
    return rows.map(r => {
      const o = { page: r.anchor.l.page, y: r.anchor.l.y, blue: {} };
      r.parts.sort((a, b) => a.l.y - b.l.y);
      for (const k of keys) {
        const its = r.parts.flatMap(p => p.o[k] || []);
        o[k] = its.map(i => i.s.trim()).join(' ').replace(/\s+/g, ' ').trim();
        o.blue[k] = its.some(i => i.blue);
      }
      return o;
    });
  }
  const LEG_RE = /^(HM|HA|HF|TF|CF|DF|IF|RF|CA|FA|VA|VI|CI|FM|VM|PI|AF|CD|FC|FD|VD|VR|CR)$/;

  function parseReport(pages) {
    const lines = reportLines(pages);
    const R = { pages: pages.map(p => p.num), lines, sections: reportSections(lines), colors: pages.some(p => p.colors) };
    R.anyBlue = lines.some(l => l.items.some(i => i.blue));
    const txt = k => { const s = sec1(R, k); return s ? s.lines.map(l => l.text.replace(/\s{2,}/g, ' ')).join(' ').trim() : ''; };
    const head = pages[0] && pages[0].items.map(i => i.s).join(' ').match(/Instrument\s+Procedure\s*\/\s*([\w ]*?)\s*Report/i);
    R.kind = head ? head[1].trim().toUpperCase() : '';
    // 5 · identificación (+ designadores en SID/STAR)
    const pid = sec1(R, 'procId');
    if (pid) { const ls = pid.lines.map(l => l.text.replace(/\s{2,}/g, ' ').trim()).filter(Boolean); R.procBase = normProc(ls[0] || ''); R.desig = normProc(ls.slice(1).reduce((a, l) => !a ? l : /-\s*$/.test(a) || /^-/.test(l) || (/^\d[A-Z]\b/.test(l) && /(^|[\s-])[A-Z]{3,5}$/.test(a)) ? a + ' ' + l : a + ' - ' + l, '')); }
    R.desigIds = readDesig(R.desig);
    R.proc = (R.procBase || '') + (R.desig ? ' · ' + R.desig : '');
    R.adName = normProc(txt('adName'));
    R.icao = (txt('icao').match(/\b[A-Z]{4}\b/) || [''])[0];
    R.classif = txt('classif'); R.newRev = txt('newRev'); R.effDate = txt('effDate');
    const arp = parseCoordR(txt('arp')); R.arp = arp;
    // 9b · elevación del AD: el valor redondeado en ft entre paréntesis es el que va a la carta
    const ae = txt('adElev');
    let m;
    R.adElev = (m = ae.match(/\((\d+)\s*ft\)/i)) ? { ft: +m[1], raw: ae } : (m = ae.match(/(\d+(?:[.,]\d+)?)\s*ft/i)) ? { ft: roundUp5(num(m[1])), raw: ae } : null;
    // 10 · bloque de comunicaciones (a veces es una imagen pegada: sin texto)
    const cm = sec1(R, 'comm');
    R.comm = cm ? { freqs: [...new Set((cm.text.match(/\b1[1-3]\d[.,]\d{1,3}\b/g) || []).map(f => f.replace(',', '.')))] } : null;
    // 12 · variación y TA
    const vr = txt('variation');
    if ((m = vr.match(/(\d{1,2}(?:[.,]\d)?)\s*º\s*([EW])/))) R.variation = { deg: num(m[1]), dir: m[2], year: (vr.match(/\b(?:19|20)\d{2}\b/) || [null])[0] };
    const taSrc = [vr, txt('rdhta')].join(' ');
    if ((m = taSrc.match(/\bTA\b\s*(\d{3,5})\s*ft/i))) R.ta = +m[1];
    if ((m = txt('rdhta').match(/\bRDH\b\s*(\d{2,3}(?:[.,]\d+)?)\s*f/i))) R.rdh = num(m[1]);
    // NAVAID, fijos y waypoints
    R.fixes = [];
    for (const r of gridRows(sec1(R, 'fixes'), [['cat', /^(NAVAID\s*\/?|NAVAID \/ Fix \/ WPT)$/i], ['type', /^Type$/i], ['ident', /^Ident$/i], ['freq', /^Frequency/i], ['alt', /^Minimum/i], ['coord', /^Latitude/i]], 'coord', /[NS]\s*\d/)) {
      const ident = (r.ident || '').replace(/\s+/g, '').toUpperCase();
      if (!/^[A-Z0-9]{2,6}$/.test(ident) && !(/NAVAID/i.test(r.cat || '') && /^[A-Z]$/.test(ident))) continue; // NDB de una letra (p. ej. «N»)
      const c = parseCoordR(r.coord);
      const f = { cat: r.cat, type: r.type, ident, freq: r.freq, alt: parseAlt(r.alt), altTxt: r.alt, altBlue: !!r.blue.alt, coord: c, page: r.page };
      const prev = R.fixes.find(x => x.ident === ident);
      if (prev) { prev.altBlue = prev.altBlue || f.altBlue; prev.dup = (prev.dup || 1) + 1; continue; }
      R.fixes.push(f);
    }
    // umbral / DER
    R.thresholds = [];
    for (const k of ['thr', 'der']) for (const s of secAll(R, k)) for (const l of s.lines) {
      const id = l.items.find(i => /^(THR\s*RWY|DER)\s*\d{2}[LRC]?$/i.test(i.s.trim()));
      if (!id) continue;
      const elevs = l.items.filter(i => /ft/.test(i.s));
      const rounded = elevs.find(i => /~¼m|\(~/.test(i.s)) || elevs.find(i => /^\d+\s*ft/.test(i.s.trim()) && !/[.,]\d/.test(i.s));
      R.thresholds.push({ id: id.s.trim().replace(/\s+/g, ' ').toUpperCase(), kind: k, coord: parseCoordR(l.text), elev: num(elevs[0] && elevs[0].s), elevR: rounded ? num(rounded.s.replace(/\(~¼m\)|~¼m/g, '')) : null });
    }
    // MSA
    const ms = sec1(R, 'msa');
    if (ms) {
      const lab = re => { for (const l of ms.lines) { const k = l.items.findIndex(i => re.test(i.s.trim())); if (k >= 0 && l.items[k + 1]) return l.items[k + 1].s.trim(); } return ''; };
      const sectors = [];
      ms.lines.forEach((l, i) => {
        const sct = l.items.find(it => /^\d{1,3}\s*º\s*-\s*\d{1,3}\s*º$/.test(it.s.trim()));
        if (!sct) return;
        const near = ms.lines.filter(x => x.page === l.page && Math.abs(x.y - l.y) <= 4).flatMap(x => x.items);
        const fts = near.filter(it => /^\d{3,5}(?:[.,]\d+)?\s*ft$/i.test(it.s.trim())).sort((a, b) => b.x - a.x);
        const b = sct.s.match(/(\d{1,3})\s*º\s*-\s*(\d{1,3})/);
        sectors.push({ from: +b[1], to: +b[2], alt: fts[0] ? num(fts[0].s) : null, blue: !!(fts[0] && fts[0].blue) });
      });
      R.msa = { ref: lab(/^NAVAID\/ARP\/WPT$/i), ident: lab(/^Ident$/i), radius: (m = ms.text.replace(/\n/g, ' ').match(/NM\s*-\s*(\d+(?:[.,]\d+)?)\s*NM/i)) ? num(m[1]) : null, sectors, notes: (ms.text.match(/Magnetic Bearing[^\n]*/i) || [''])[0] };
    }
    // Obstáculos de control (con la altitud mínima de cada fila) y tramos (Cont.)
    // La tabla puede seguir en «(Cont.)» con otra variante (LNAV y BARO VNAV): se leen todas
    R.obstacles = secAll(R, 'obst').concat(secAll(R, 'obstCont')).flatMap(sec => { const v = (sec.lines.slice(0, 6).map(l => l.text.trim()).find(x => /^(LNAV(\s*\/\s*VNAV)?|BARO\s*-?\s*VNAV|LPV|LP|ILS|LOC|GLS)$/i.test(x)) || '').toUpperCase(); return gridRows(sec, [['seg', /^Segment$/i], ['obst', /^Obst/i], ['coord', /^Latitude/i], ['elev', /^Elevation$/i], ['moc', /^MOC$/i], ['alt', /^Minimum$/i]], 'coord', /[NS]\s*\d/, 9).map(r => ({ ...r, variant: v })); }).filter(r => parseCoordR(r.coord)).map(r => {
      const parts = (r.seg || '').split(/\s*-\s*/).map(x => x.trim()).filter(Boolean);
      const leg = [...parts].reverse().find(x => LEG_RE.test(x)) || '';
      return { seg: (r.seg || '').replace(/\s+/g, ' '), name: (parts[0] || '').toUpperCase(), leg, obst: r.obst, dtm: /^(DTM|TERRAIN)$/i.test((r.obst || '').trim()), coord: parseCoordR(r.coord), elev: num(r.elev), moc: num(r.moc), alt: parseAlt(r.alt), altTxt: r.alt, page: r.page, variant: r.variant };
    });
    markOptionalObstacles(R.obstacles);
    R.legs = [];
    for (const s of secAll(R, 'obstCont')) for (const l of s.lines) for (const it of l.items) {
      const q = it.s.trim().match(/^(.+?)\s+-\s+([A-Z]{2})\s*#\s*(\d+)\s*\(([^)]*)\)/);
      if (!q) continue;
      const ends = q[4].split(/\s*-\s*/).map(x => x.trim().toUpperCase());
      R.legs.push({ trans: q[1].trim().toUpperCase(), type: q[2], n: +q[3], from: ends[0], to: ends[1] || ends[0] });
    }
    assignObstaclesToLegs(R);
    // Esperas
    R.holdings = parseHoldings(sec1(R, 'holding'));
    // Observaciones: obstáculo más alto y cambios
    const rm = sec1(R, 'remarks');
    if (rm) {
      const hp = rm.lines.findIndex(l => /Highest (Point|Obst)/i.test(l.text));
      if (hp >= 0) {
        const its = rm.lines.slice(hp + 1, hp + 4).flatMap(l => l.items);
        const raw = its.find(i => /^\d+[.,]\d+\s*(ft)?$/i.test(i.s.trim())), rd = its.find(i => /^\d+\s*ft$/i.test(i.s.trim()));
        R.highest = { elev: raw ? num(raw.s) : null, label: rd ? num(rd.s) : (raw ? Math.ceil(num(raw.s)) : null), coord: parseCoordR(rm.lines.slice(hp + 1, hp + 3).map(l => l.text).join(' ')), blue: !!(rd && rd.blue) };
      }
      R.changes = rm.lines.map(l => l.text.replace(/\s{2,}/g, ' ').trim()).filter(t => /Cambios?\s*:|Changes?\s*:/i.test(t)).map(t => t.replace(/^\d+\s+/, ''));
      const fd = rm.text.match(/Fecha de dise[ñn]o\s*:?\s*([A-Z]{3,10}\.?\s*\d{4})/i); if (fd) R.designDate = fd[1].toUpperCase();
    }
    // Textos que van a la carta (notas, texto de SID/STAR, frustrada…)
    R.texts = [];
    for (const s of secAll(R, 'text')) {
      let cur = null;
      for (const l of s.lines) {
        const t = l.text.replace(/\s{2,}/g, ' ').trim();
        if (!t || /^N\/A$/i.test(t)) continue;
        // indicaciones para el cartógrafo («En planta», «En perfil»): no son texto de la carta
        if (/^(en (la )?(planta|perfil|encabezado|pie|carta|(otra|siguiente|segunda) (hoja|p[aá]gina)|hoja (aparte|de texto))|(in|on) (the )?(plan|profile|chart|next page|another page)( view)?)\s*:?$/i.test(t)) { cur = null; continue; }
        // continúa el párrafo: la línea arranca en minúscula, o la anterior termina en coma o en un conector
        // («…virar a la izquierda hasta» / «BE815 alcanzando…»): una oración no termina en «hasta», «a la», «to»…
        if (cur && !/[.:;]$/.test(cur.text) && ((/^[a-z0-9áéíóúñ(]/.test(t) && !/^\d+\)/.test(t)) || /,$/.test(cur.text) || /\b(a|al|la|las|el|los|de|del|y|e|o|en|con|sin|sobre|hasta|hacia|desde|para|por|entre|to|the|and|or|of|on|at|in|with|for|from|via|until)$/i.test(cur.text))) { cur.text += ' ' + t; cur.blue = cur.blue || l.items.some(i => i.blue); }
        else { cur = { section: s.num + '. ' + s.title, text: t, blue: l.items.some(i => i.blue) }; R.texts.push(cur); }
      }
    }
    // Tramos publicados (28. Segments, IAC): «LOLOD  PAKEG  STRAIGHT … 4,08 NM … 134,11° Mag»
    R.segLegs = [];
    for (const s of R.sections.filter(x => /^Segments/i.test(x.title))) for (const l of s.lines) {
      const m = l.text.trim().match(/^([A-Z][A-Z0-9]{1,4})\s+([A-Z][A-Z0-9]{1,4})\s+(STRAIGHT|TURNING)\b(.*)$/);
      if (!m) continue;
      const d = m[4].match(/(\d+[.,]\d+)\s*NM\b/), c = m[4].match(/(\d{1,3}[.,]\d+)\s*[°º˚]?\s*Mag/i);
      const prev = R.segLegs.find(x => x.from === m[1] && x.to === m[2]);
      if (prev) { if (prev.nm == null && d) prev.nm = num(d[1]); } // LNAV y Baro VNAV repiten el tramo: se completa la distancia que faltaba
      else if (d || c) R.segLegs.push({ from: m[1], to: m[2], kind: m[3], nm: d ? num(d[1]) : null, crs: c ? num(c[1]) : null });
    }
    // Coordinación: bloques «Name / Company / e-mail / Signature» con el rol escrito a la izquierda
    // («Diseñador original», «Verificador de / Actualización 2026», «Cartógrafo 2026»…)
    R.staff = [];
    const lab = (l, re) => l.items.find(x => re.test(x.s.trim()));
    for (let i = 0; i < lines.length; i++) {
      const nm = lab(lines[i], /^Name$/i); if (!nm) continue;
      const name = lines[i].items.filter(x => x.x > nm.x + 5).map(x => x.s.trim()).join(' ').trim();
      const role = lines[i].items.filter(x => x.x < nm.x - 5).map(x => x.s.trim());
      for (let j = i + 1; j < lines.length && j < i + 8; j++) {
        if (lab(lines[j], /^Name$/i)) break;
        role.push(...lines[j].items.filter(x => x.x < nm.x - 5).map(x => x.s.trim()));
        if (lab(lines[j], /^Signature$/i)) break;
      }
      if (name) R.staff.push({ role: role.join(' ').replace(/\s+/g, ' ').trim(), name });
    }
    const who = re => { const c = R.staff.filter(p => re.test(p.role)); return (c.filter(p => /actualizaci/i.test(p.role)).pop() || c.pop() || {}).name || ''; };
    R.designer = who(/^Dise[ñn]ador/i); R.verifier = who(/^Verificador(?!.*Cartograf)/i);
    return R;
  }

  function parseHoldings(sec) {
    if (!sec) return [];
    const out = [];
    let notes = '';
    const L = sec.lines;
    for (let i = 0; i < L.length; i++) {
      const l = L[i];
      if (/^Notes\s*:/i.test(l.text)) { notes = l.text.replace(/^Notes\s*:\s*/i, '').replace(/\s{2,}/g, ' '); continue; }
      const dir = l.items.find(it => /^(L|R)$/.test(it.s.trim()));
      if (!dir) continue;
      const id = l.items.filter(it => it.x < dir.x && /^[A-Z]{2,5}\d{0,3}$/.test(it.s.replace(/\s+/g, '')))[0]; // el PDF puede partir el nombre: «GETM O»
      if (!id) continue;
      const near = L.filter(x => x.page === l.page && Math.abs(x.y - l.y) <= 13).flatMap(x => x.items);
      const fts = near.filter(it => /^(?:\d{3,5}(?:[.,]\d+)?\s*ft|FL\s*\d{2,3}(?:\s*STD)?)$/i.test(it.s.trim())).sort((a, b) => b.x - a.x);
      const fl = fts[0] && /^FL/i.test(fts[0].s.trim()) ? +fts[0].s.match(/\d+/)[0] : null; // «FL 130 STD»
      const kt = near.find(it => /^\d{2,3}(?:[.,]\d+)?\s*kt$/i.test(it.s.trim()));
      const ident = id.s.replace(/\s+/g, '');
      // notas compartidas por varias esperas ("EDMEL 4NM Inbound 020° - UTNUM 4NM Inbound 289°"): se toma el tramo de este fijo
      let nt = notes;
      const pos = notes.toUpperCase().indexOf(ident);
      if (pos >= 0) { const rest = notes.slice(pos + ident.length); const nx = rest.search(/\b[A-Z]{5}\b\s+\d/); nt = ident + rest.slice(0, nx >= 0 ? nx : undefined).replace(/\s*-\s*$/, ''); }
      const h = { ident, dir: dir.s.trim(), notes: nt.trim(), alt: fl != null ? fl * 100 : fts[0] ? num(fts[0].s) : null, fl, altBlue: !!(fts[0] && fts[0].blue), mha: fts[1] ? num(fts[1].s) : null, ias: kt ? num(kt.s) : null, iasBlue: !!(kt && kt.blue) };
      let m;
      const N = nt.toUpperCase();
      if ((m = N.match(/(?:^|\s)(\d+(?:[.,]\d+)?)\s*NM(?!\S)/)) && !/WD\s*$/.test(N.slice(0, m.index + 1))) h.legNM = num(m[1]);
      if ((m = N.match(/(\d(?:[.,]\d)?)\s*MIN/))) h.min = num(m[1]);
      if ((m = N.match(/(\d{3})\s*KT/))) h.iasNote = +m[1];
      if ((m = N.match(/(\d{3})\s*º?\s*\/\s*(\d{3})\s*º?/))) h.courses = [m[1], m[2]];
      else if ((m = N.match(/INBOUND\s*(\d{3})/))) h.courses = [m[1], String((+m[1] + 180) % 360).padStart(3, '0')];
      if ((m = N.match(/WD\s*(\d+(?:[.,]\d+)?)(?:\s*NM|\s*$)/))) h.wd = num(m[1]);
      out.push(h);
    }
    return out;
  }

  // Cada fila de "Controlling Obstacles" corresponde a un tramo. Si la cantidad de filas coincide con la de
  // tramos de la transición se asignan en orden; si no, por cercanía geométrica respetando el orden.
  // Qué determinantes llevan cota en la carta: los de LNAV, todos; de Baro VNAV, solo la final y el primer tramo de la frustrada.
  // Los de la superficie VSS no llevan, en ninguna tabla.
  // Los dos primeros tramos de la frustrada pueden figurar igual («Missed Approach - CF»): cambia la altitud mínima de cada uno.
  const isBaro = t => /BARO|LNAV\s*\/\s*VNAV/i.test(t || '');
  function markOptionalObstacles(obs) {
    for (const o of obs) if (/\bVSS\b/i.test(o.seg)) o.optional = true;
    if (!obs.some(o => o.variant && !isBaro(o.variant))) return; // sin tabla LNAV no hay de dónde tomar el resto
    const B = obs.filter(o => isBaro(o.variant)), m1 = B.find(o => /^MISSED APPROACH/.test(o.name)), ft = o => o.alt ? (o.alt.fl != null ? o.alt.fl * 100 : o.alt.ft) : null;
    for (const o of B) if (!o.optional) o.optional = !(/^FINAL/.test(o.name) || (/^MISSED APPROACH/.test(o.name) && o.leg === m1.leg && ft(o) === ft(m1)));
  }
  function assignObstaclesToLegs(R) {
    const fx = id => { const f = R.fixes.find(x => x.ident === id); return f && f.coord; };
    for (const lg of R.legs) { lg.rows = []; lg.maxAlt = null; }
    const names = [...new Set(R.obstacles.map(o => o.name))];
    for (const nm of names) {
      const rows = R.obstacles.filter(o => o.name === nm), legs = R.legs.filter(l => l.trans === nm).sort((a, b) => a.n - b.n);
      if (!legs.length) continue;
      for (const type of [...new Set(rows.map(r => r.leg))]) {
        const rs = rows.filter(r => r.leg === type), ls = legs.filter(l => l.type === type);
        if (!ls.length) continue;
        let map;
        if (rs.length === ls.length) map = rs.map((_, i) => i);
        else {
          const cost = (r, l) => { const a = fx(l.from), b = fx(l.to); return r.coord && a && b ? nmToSeg(r.coord, a, b) : 0; };
          // programación dinámica: filas en orden, tramo no decreciente, mínima distancia total
          const n = rs.length, m = ls.length, D = Array.from({ length: n }, () => new Array(m).fill(Infinity)), P = Array.from({ length: n }, () => new Array(m).fill(-1));
          for (let j = 0; j < m; j++) D[0][j] = cost(rs[0], ls[j]);
          for (let i = 1; i < n; i++) for (let j = 0; j < m; j++) { let b = Infinity, bk = -1; for (let k = 0; k <= j; k++) if (D[i - 1][k] < b) { b = D[i - 1][k]; bk = k; } D[i][j] = b + cost(rs[i], ls[j]); P[i][j] = bk; }
          let j = 0; for (let k = 1; k < m; k++) if (D[n - 1][k] < D[n - 1][j]) j = k;
          map = new Array(n); for (let i = n - 1; i >= 0; i--) { map[i] = j; j = P[i][j]; }
        }
        rs.forEach((r, i) => { const l = ls[map[i]]; if (!l) return; r.legRef = l; l.rows.push(r); });
      }
    }
    for (const l of R.legs) {
      const alts = l.rows.map(r => r.alt).filter(a => a && a.ft != null);
      if (alts.length) l.maxAlt = alts.reduce((a, b) => (b.ft > a.ft ? b : a));
    }
  }

  function collectReports(pages) {
    const map = new Map();
    let grp = [];
    const flush = () => { if (!grp.length) return; const R = parseReport(grp); const key = R.proc || ('Reporte pág. ' + grp[0].num); R.key = key; let k = key, n = 2; while (map.has(k)) k = key + ' (' + n++ + ')'; map.set(k, R); grp = []; };
    for (const pg of pages) {
      if (pg.kind !== 'report') { flush(); continue; }
      const all = pg.items.map(i => i.s).join(' ');
      if (grp.length && (REPORT_RE.test(all) || /P[áa]gina\s+1\s+de\s+\d+/i.test(all))) flush();
      grp.push(pg);
    }
    flush();
    for (const [k, R] of map) R.key = k;
    return map;
  }


  /* ---------- Reporte vs carta ---------- */
  const normTxt = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  const words = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().match(/[A-Z]+|\d+(?:[.,]\d+)?/g) || [];
  // ¿Está el párrafo del reporte en la carta? Se cubre el texto (sin espacios ni signos) con los textos de la carta:
  // así no importa dónde corta la línea la carta ni si MicroStation pegó las palabras.
  function textMatch(par, runs) {
    const P = normTxt(par), n = P.length;
    if (!n) return { cov: 1, gaps: [] };
    const cov = new Uint8Array(n), grams = new Set();
    for (let i = 0; i + 6 <= n; i++) grams.add(P.slice(i, i + 6));
    let best = null;
    const cand = [];
    for (const r of runs) {
      const T = r.nt && r.ntS === r.s ? r.nt : (r.ntS = r.s, r.nt = normTxt(r.s));
      if (T.length < 3) continue;
      if (n >= 6 && T.length >= 6) { let hit = false; for (let i = 0; i + 6 <= T.length && !hit; i++) hit = grams.has(T.slice(i, i + 6)); if (!hit) continue; }
      // subcadena común más larga (programación dinámica de una fila)
      let bl = 0, bi = 0; const prev = new Uint16Array(T.length + 1), curr = new Uint16Array(T.length + 1);
      for (let i = 1; i <= n; i++) { for (let j = 1; j <= T.length; j++) { curr[j] = P[i - 1] === T[j - 1] ? prev[j - 1] + 1 : 0; if (curr[j] > bl) { bl = curr[j]; bi = i; } } prev.set(curr); curr.fill(0); }
      if (bl >= Math.min(8, n, T.length)) cand.push({ r, bl, from: bi - bl, to: bi, len: T.length });
    }
    // de mayor a menor: un texto de la carta suma solo si aporta un tramo propio (no una letra suelta que
    // casualmente coincide, como el "1)" de otro párrafo)
    cand.sort((a, b) => b.bl - a.bl);
    for (const c of cand) {
      // frase repetida en el párrafo («virar a la izquierda hasta» dos veces): se usa la aparición todavía sin cubrir
      const sub = P.slice(c.from, c.to), free = k => { let x = 0; for (let i = k; i < k + sub.length; i++) if (!cov[i]) x++; return x; };
      for (let k = P.indexOf(sub, c.from + 1); k >= 0; k = P.indexOf(sub, k + 1)) if (free(k) > free(c.from)) { c.from = k; c.to = k + sub.length; }
      let nw = 0; for (let k = c.from; k < c.to; k++) if (!cov[k]) nw++;
      if (nw && nw >= Math.min(8, Math.ceil(c.len * 0.8))) { for (let k = c.from; k < c.to; k++) cov[k] = 1; c.used = true; if (!best || c.bl > best.bl) best = c; }
    }
    // huecos chicos: se completan solo con un texto de la carta que sea exactamente ese hueco (≥ 2 caracteres)
    const gapsOf = () => { const g = []; for (let i = 0; i < n; i++) if (!cov[i]) { let j = i; while (j < n && !cov[j]) j++; g.push([i, j]); i = j; } return g; };
    for (const [a, b] of gapsOf()) { const G = P.slice(a, b); if (G.length >= 2 && runs.some(r => normTxt(r.s) === G)) for (let k = a; k < b; k++) cov[k] = 1; }
    const gaps = gapsOf();
    const c = cov.reduce((x, y) => x + y, 0) / n;
    return { cov: c, gaps: gaps.map(([a, b]) => P.slice(a, b)), best: best && best.r, cand };
  }
  // Diferencia palabra a palabra entre el texto del reporte y el de la carta (para el mensaje)
  function wordDiff(a, b) {
    const A = words(a), B = words(b), n = A.length, m = B.length;
    const L = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
    for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = A[i] === B[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
    const out = []; let i = 0, j = 0, da = [], db = [];
    // tercer elemento: las palabras de A que preceden al cambio (para decir dónde falta algo)
    const flush = () => { if (da.length || db.length) out.push([da.join(' '), db.join(' '), A.slice(Math.max(0, i - da.length - 3), i - da.length).join(' ')]); da = []; db = []; };
    while (i < n && j < m) { if (A[i] === B[j]) { flush(); i++; j++; } else if (L[i + 1][j] >= L[i][j + 1]) da.push(A[i++]); else db.push(B[j++]); }
    while (i < n) da.push(A[i++]); while (j < m) db.push(B[j++]);
    flush();
    return out;
  }
  const near = (runs, p, R, f) => runs.filter(r => Math.hypot(r.x - p.x, r.y - p.y) <= R && (!f || f(r))).sort((a, b) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(b.x - p.x, b.y - p.y));
  const ALT_LAB = /^(\d{3,5})'$|^FL(\d{3})$/;
  const labAlt = r => { const m = r.t.match(ALT_LAB); return m ? (m[1] ? { ft: +m[1] } : { fl: +m[2] }) : null; };
  const sameAlt = (a, b) => !!a && !!b && (a.fl != null || b.fl != null ? a.fl === b.fl : roundUp5(a.ft) === roundUp5(b.ft));
  const altStr = a => !a ? '—' : a.fl != null ? 'FL' + String(a.fl).padStart(3, '0') : ftTxt(a.ft);

  // Georreferencia de la carta: transformación afín (lon, lat) → (x, y) ajustada con los rótulos de los fijos
  // del reporte. Los fijos dibujados en recuadros "fuera de escala" quedan como atípicos y se descartan.
  // Grilla: rótulos de meridianos y paralelos ("59º 00'" o "34º" con "10'" debajo). Se separan latitudes de
  // longitudes comparando con las coordenadas de los fijos del reporte.
  function graticule(pg, fixes) {
    const cs = fixes.map(f => f.coord).filter(Boolean);
    if (cs.length < 2) return null;
    const mLat = cs.reduce((s, c) => s + Math.abs(c.lat), 0) / cs.length, mLon = cs.reduce((s, c) => s + Math.abs(c.lon), 0) / cs.length;
    const sLat = Math.sign(cs[0].lat) || -1, sLon = Math.sign(cs[0].lon) || -1;
    const labs = [];
    const hz = pg.runs.filter(r => Math.abs(r.ang) < 3);
    for (const r of hz) {
      let m = r.s.replace(/\s+/g, ' ').match(/^(\d{1,3})\s*º\s*(\d{1,2})\s*'$/);
      if (m) { labs.push({ v: +m[1] + +m[2] / 60, x: r.x, y: r.y }); continue; }
      m = r.s.trim().match(/^(\d{1,3})\s*º$/);
      // minutos debajo («34º» / «20'») o a la derecha en otro texto («58º» «30'»)
      if (m) { const b = hz.find(q => /^\d{1,2}'$/.test(q.s.trim()) && ((q.y - r.y >= 3 && q.y - r.y <= 12 && Math.abs(q.x - r.x) <= 6) || (Math.abs(q.y - r.y) <= 2 && q.x - r.x > 0 && q.x - r.x <= 22))); if (b) labs.push({ v: +m[1] + parseInt(b.s) / 60, x: (r.x + b.x) / 2, y: (r.y + b.y) / 2 }); }
    }
    const lon = labs.filter(l => Math.abs(l.v - mLon) < Math.abs(l.v - mLat) && Math.abs(l.v - mLon) < 3).map(l => ({ ...l, v: l.v * sLon }));
    const lat = labs.filter(l => Math.abs(l.v - mLat) < Math.abs(l.v - mLon) && Math.abs(l.v - mLat) < 3).map(l => ({ ...l, v: l.v * sLat }));
    if (new Set(lon.map(l => l.v.toFixed(4))).size < 2 || new Set(lat.map(l => l.v.toFixed(4))).size < 2) return null;
    // Las cartas son conformes: escala, giro y traslación (4 incógnitas) por mínimos cuadrados con todos los rótulos a la vez. El norte casi
    // nunca va justo hacia arriba; medir la escala y el giro por separado fallaba si ningún paralelo o meridiano se repetía en los dos bordes.
    const cosl = Math.cos(mLat * DEG), v0 = mLon * sLon, w0 = mLat * sLat, A = [];
    // u = k·cosφ·(lon − lon₀) + X₀ = x + g·y ;  v = −k·(lat − lat₀) + Y₀ = y − g·x
    for (const l of lon) A.push([cosl * (l.v - v0), 1, 0, -l.y / 100, l.x]);
    for (const l of lat) A.push([w0 - l.v, 0, 1, l.x / 100, l.y]);
    const fit = P => {
      const M = [0, 1, 2, 3].map(a => [0, 1, 2, 3, 4].map(b => P.reduce((t, q) => t + q[a] * q[b], 0)));
      for (let a = 0; a < 4; a++) {
        let q = a; for (let b = a + 1; b < 4; b++) if (Math.abs(M[b][a]) > Math.abs(M[q][a])) q = b;
        [M[a], M[q]] = [M[q], M[a]]; if (Math.abs(M[a][a]) < 1e-9) return null;
        for (let b = 0; b < 4; b++) if (b !== a) { const f = M[b][a] / M[a][a]; for (let c = a; c < 5; c++) M[b][c] -= f * M[a][c]; }
      }
      return M.map((m, a) => m[4] / m[a]);
    };
    const T = fit(A); if (!T) return null;
    const [k, X0, Y0] = T, g = T[3] / 100, err = Math.max(...A.map(q => Math.abs(q[0] * T[0] + q[1] * T[1] + q[2] * T[2] + q[3] * T[3] - q[4])));
    // un rótulo mal leído deforma todo el ajuste: en las cartas probadas el peor residuo es de 1 pt
    if (k <= 0 || Math.abs(g) > 0.4 || err > 6) return null;
    const f = c => { const U = k * cosl * (c.lon - v0) + X0, V = -k * (c.lat - w0) + Y0; return { x: (U - g * V) / (1 + g * g), y: (V + g * U) / (1 + g * g) }; };
    f.ptPerNM = k / 60 / Math.sqrt(1 + g * g); f.src = 'grilla'; f.err = err;
    return f;
  }
  function georef(pg, fixes) {
    const g = graticule(pg, fixes);
    if (g) {
      // control: los rótulos de al menos 3 fijos tienen que caer cerca de su posición calculada
      const ok = fixes.filter(f => f.coord && pg.runs.some(r => r.t === f.ident && Math.hypot(r.x - g(f.coord).x, r.y - g(f.coord).y) < 45));
      if (ok.length >= 3) { g.ids = ok.map(f => f.ident); return g; }
    }
    return georefFix(pg, fixes);
  }
  function georefFix(pg, fixes) {
    // plano local: longitud respecto de un meridiano del medio y coseno fijo (con la longitud entera y el coseno de cada punto el mapa queda inclinado)
    const co = fixes.map(f => f.coord).filter(Boolean); if (co.length < 4) return null;
    const mid = v => { const q = [...v].sort((a, b) => a - b); return q[q.length >> 1]; }, lon0 = mid(co.map(c => c.lon)), cos0 = Math.cos(mid(co.map(c => c.lat)) * DEG), east = c => (c.lon - lon0) * cos0;
    let pts = [];
    // los fijos dibujados en recuadros "FUERA DE ESCALA / OUT OF SCALE" no sirven para ajustar la escala
    const oos = pg.runs.filter(r => /FUERADEESCALA|OUTOFSCALE/.test(r.t));
    for (const f of fixes) {
      if (!f.coord) continue;
      const labs = pg.runs.filter(r => r.t === f.ident && Math.abs(r.ang) < 5 && !oos.some(o => Math.hypot(o.x - r.x, o.y - r.y) < 75));
      if (labs.length === 1) pts.push({ id: f.ident, X: east(f.coord), Y: f.coord.lat, x: labs[0].x, y: labs[0].y });
    }
    // Semejanza (escala + giro + traslación): las cartas son conformes, y con 4 parámetros los corrimientos
    // de los rótulos respecto del símbolo no deforman la escala como lo haría una afín completa.
    const solve = P => {
      if (P.length < 2) return null;
      const mx = P.reduce((s, p) => s + p.X, 0) / P.length, my = P.reduce((s, p) => s - p.Y, 0) / P.length;
      const cx = P.reduce((s, p) => s + p.x, 0) / P.length, cy = P.reduce((s, p) => s + p.y, 0) / P.length;
      let num_r = 0, num_i = 0, den = 0;
      for (const p of P) { const wr = p.X - mx, wi = -p.Y - my, zr = p.x - cx, zi = p.y - cy; num_r += zr * wr + zi * wi; num_i += zi * wr - zr * wi; den += wr * wr + wi * wi; }
      if (den < 1e-12) return null;
      const ar = num_r / den, ai = num_i / den;
      // x = ar·X − ai·(−Y) + bx ; y = ai·X + ar·(−Y) + by
      return { a: [ar, ai, cx - (ar * mx - ai * my)], b: [ai, -ar, cy - (ai * mx + ar * my)] };
    };
    const res = (T, p) => Math.hypot(T.a[0] * p.X + T.a[1] * p.Y + T.a[2] - p.x, T.b[0] * p.X + T.b[1] * p.Y + T.b[2] - p.y);
    // RANSAC con todos los tríos: los recuadros "fuera de escala" forman su propio grupo coherente
    // (otra escala), así que se queda el grupo más grande, no el promedio de todos.
    if (pts.length < 4) return null;
    const TOL = 25;
    let best = null;
    const n = pts.length, trios = [];
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) for (let k = j + 1; k < n; k++) trios.push([i, j, k]);
    for (const tr of trios.length > 600 ? trios.filter((_, q) => q % Math.ceil(trios.length / 600) === 0) : trios) {
      const T0 = solve(tr.map(q => pts[q])); if (!T0) continue;
      const inl = pts.filter(p => res(T0, p) <= TOL);
      if (inl.length < 4) continue;
      const T1 = solve(inl); if (!T1) continue;
      const err = inl.reduce((s, p) => s + res(T1, p), 0) / inl.length;
      if (!best || inl.length > best.inl.length || (inl.length === best.inl.length && err < best.err)) best = { T: T1, inl, err };
    }
    if (!best) return null;
    const T = best.T; pts = best.inl;
    const f = c => ({ x: T.a[0] * east(c) + T.a[1] * c.lat + T.a[2], y: T.b[0] * east(c) + T.b[1] * c.lat + T.b[2] });
    f.ids = pts.map(p => p.id); f.src = 'fijos'; f.err = best.err; f.ptPerNM = Math.hypot(T.a[0], T.a[1]) / 60;
    return f;
  }
  // Coordenada impresa en la carta: "325418.1S 0604653.0W"
  const CH_COORD = /(\d{2})(\d{2})(\d{2}(?:\.\d+)?)\s*([NS])\s*(\d{3})(\d{2})(\d{2}(?:\.\d+)?)\s*([EW])/;
  function fmtChartCoord(c, dec) {
    const part = (v, deg, hs) => { const a = Math.abs(v); let d = Math.floor(a), mi = Math.floor((a - d) * 60), se = (a - d - mi / 60) * 3600; const f = Math.pow(10, dec); se = Math.floor(se * f + 0.5 + 1e-9) / f; if (se >= 60) { se -= 60; mi++; } if (mi >= 60) { mi -= 60; d++; } return String(d).padStart(deg, '0') + String(mi).padStart(2, '0') + se.toFixed(dec).padStart(dec ? 3 + dec : 2, '0') + hs; };
    return part(c.lat, 2, c.lat < 0 ? 'S' : 'N') + ' ' + part(c.lon, 3, c.lon < 0 ? 'W' : 'E');
  }

  const pgName = p => { const f = p.fname || (p.file ? String(p.file).split(/[\\/]/).pop() : ''); return (f ? f + ' ' : '') + 'pág. ' + (p.pnum || p.num); };
  function compareReportChart(R, side, opt = {}) {
    const out = [], o = { ...DEFAULTS, ...opt };
    // la hoja de texto de la carta no es la carta: se usa solo para buscar textos (no tiene encabezado, planta ni perfil)
    const charts = (side.pages || []).filter(p => p.kind === 'chart' && !p.textSheet), others = (side.pages || []).filter(p => (p.kind !== 'chart' || p.textSheet) && p.kind !== 'table' && p.kind !== 'report');
    const allPg = charts.concat(others);
    const base = { kind: 'Reporte vs carta', proc: R.proc };
    if (!charts.length) return [F({ ...base, ref: 'Carta', field: 'Carta del procedimiento', expected: R.proc || 'carta', found: '—', status: 'NO ENCONTRADO', note: others.some(p => p.textSheet) ? 'Solo está la hoja de texto: falta la carta' : 'No hay una carta en el archivo de la carta' })];
    const score = pg => R.fixes.filter(f => pg.runs.some(r => r.t === f.ident)).length + (tok(pg.proc || '') === tok(R.proc || '') ? 5 : 0);
    const pg = charts.slice().sort((a, b) => score(b) - score(a))[0];
    // copias de los runs con su página (no se modifican los objetos de la página leída)
    const allRuns = allPg.flatMap(p => p.runs.map(r => ({ ...r, pg: p }))), runs = allRuns.filter(r => r.pg === pg);
    const on = r => (r && r.pg === pg ? { x: r.x, y: r.y } : null);
    // texto encontrado en otra página (hoja de texto): su posición en esa página, para marcarla con círculo y número
    const off = r => (r && r.pg && r.pg !== pg ? { x: r.x, y: r.y, side: r.pg.side || null, num: r.pg.num, label: pgName(r.pg) } : null);
    const add = f => out.push(F({ ...base, ...f }));
    // Procedimientos convencionales (NDB, VOR): un fijo sin nombre en la carta va rotulado por su distancia DME («D16.2 FDO»).
    // La distancia sale del reporte («DME FDO 16.8080NM») o, si no la trae, de las coordenadas del fijo y de la radioayuda.
    const dmeNav = R.fixes.filter(x => /NAVAID/i.test(x.cat || '') && /DME/i.test(x.type || '') && x.coord && x.ident);
    const dmeLabs = runs.map(r => ({ r, m: r.t.match(/^\(?D(\d{1,3}(?:\.\d)?)([A-Z]{2,4})\)?$/) })).filter(x => x.m && dmeNav.some(n => n.ident === x.m[2]));
    const dmeOf = f => {
      const m = (f.type || '').match(/DME\s*([A-Z]{2,4})\s*(\d+(?:[.,]\d+)?)\s*NM/i);
      if (m) return [{ nav: m[1].toUpperCase(), nm: num(m[2]), src: 'reporte' }];
      return f.coord ? dmeNav.map(n => ({ nav: n.ident, nm: inverse(n.coord.lat, n.coord.lon, f.coord.lat, f.coord.lon).nm, src: 'coordenadas' })) : [];
    };
    const dmeMatch = f => { for (const d of dmeOf(f)) { const want = Math.round(d.nm * 10) / 10; const hits = dmeLabs.filter(x => x.m[2] === d.nav && Math.abs(+x.m[1] - d.nm) <= 0.1 + 1e-9); if (hits.length) { const exact = hits.filter(x => +x.m[1] === want); return { d, want, labs: (exact.length ? exact : hits).map(x => x.r), exact: !!exact.length }; } } return null; };
    // para ubicar la carta (georreferencia y grilla) también sirven los fijos DME, por su rótulo de distancia
    const fixesG = R.fixes.map(f => { if (/NAVAID/i.test(f.cat || '') || runs.some(r => r.t === f.ident)) return f; const m = dmeMatch(f); return m && m.exact && m.labs.length === 1 ? { ...f, ident: m.labs[0].t } : f; });
    const G = georef(pg, fixesG);
    const T = c => (G && c ? G(c) : null), badLab = misplacedLabels(pg, G, R.fixes, runs);
    const inPage = p => p && p.x > 0 && p.y > 0 && p.x < pg.W && p.y < pg.H;

    // Identificación
    if (R.procBase) {
      const okB = runs.some(r => r.t.includes(tok(R.procBase))) || tok(pg.proc || '').startsWith(tok(R.procBase));
      add({ ref: 'Título', field: 'Procedimiento', expected: R.procBase, found: okB ? R.procBase : (pg.proc || '—'), status: okB ? 'OK' : 'DIFERENCIA', note: okB ? '' : 'El nombre de la carta tiene que ser igual al del reporte' });
    }
    if (R.desig) {
      const want = R.desig.split(/\s*-\s*/).map(tok).filter(Boolean);
      // se mira el título: el mismo designador en un rótulo del cuerpo de la carta no tapa que en el título esté incompleto
      const T = titleIds(pg), got = T && T.ids.length ? T.ids.map(x => tok(x.raw)) : runs.map(r => r.t).filter(t => DESIG_T.test(t)).flatMap(t => t.split('-'));
      const miss = want.filter(w => !got.includes(w)), extra = got.filter(g => !want.includes(g) && /^[A-Z]{3,5}\d[A-Z]$/.test(g));
      add({ ref: 'Título', field: 'Designadores', expected: R.desig, found: got.length ? [...new Set(got)].join(' - ') : '—', status: miss.length ? (got.length ? 'DIFERENCIA' : 'NO ENCONTRADO') : 'OK', note: miss.length ? 'Faltan en la carta: ' + miss.join(', ') + (extra.length ? ' · de más: ' + extra.join(', ') : '') : '' });
    }
    if (R.adName) { const r = runs.find(x => x.t.includes(tok(R.adName))); add({ ref: 'Título', field: 'Nombre del AD', expected: R.adName, found: r ? r.s : '—', status: r ? 'OK' : 'NO ENCONTRADO', pos: on(r) }); }
    if (R.icao) { const r = runs.find(x => x.t.includes('(' + R.icao + ')') || x.t === R.icao); add({ ref: 'Título', field: 'Indicador OACI', expected: R.icao, found: r ? r.s : '—', status: r ? 'OK' : 'NO ENCONTRADO', pos: on(r) }); }

    // Rótulo con valor: busca el valor cerca del rótulo (en las cartas giradas el valor queda "debajo" en el eje del texto)
    // labRe puede ser una lista, de la más precisa a la menos («TRANS ALT» antes que «TA»): se usa el primer rótulo que tenga valor.
    // Solo rótulos derechos o girados 90º (el encabezado): un «TA» inclinado sobre una ruta no es el rótulo de la altitud de transición
    const labelValue = (labRe, valRe, R0 = 70) => {
      const axis = r => { const a = ((r.ang || 0) % 90 + 90) % 90; return a < 3 || a > 87; };
      let first = null;
      for (const re of [].concat(labRe)) for (const lab of runs.filter(r => re.test(r.t) && axis(r))) { const v = labelValue1(lab, valRe, R0); if (v.val) return v; first = first || v; }
      return first;
    };
    const labelValue1 = (lab, valRe, R0) => {
      const m = lab.t.match(valRe); if (m) return { lab, val: lab, m };
      // el valor está en la misma línea que el rótulo (o justo debajo), en el sentido del texto: sirve para encabezados girados
      const u = [Math.cos(lab.ang * DEG), -Math.sin(lab.ang * DEG)];
      const sc = r => { const dx = r.x - lab.x, dy = r.y - lab.y, along = dx * u[0] + dy * u[1], perp = Math.abs(-dx * u[1] + dy * u[0]); return perp > 16 || along < -8 ? Infinity : perp * 3 + Math.abs(along) * 0.4; };
      const c = runs.filter(r => r !== lab && valRe.test(r.t) && Math.hypot(r.x - lab.x, r.y - lab.y) <= R0 && sc(r) < Infinity).sort((a, b) => sc(a) - sc(b))[0];
      return { lab, val: c || null, m: c ? c.t.match(valRe) : null };
    };
    if (R.adElev) {
      const v = labelValue(/^ADELEV/, /(\d{1,5})'$/);
      const got = v && v.m ? +v.m[1] : null;
      add({ ref: 'Encabezado', field: 'AD ELEV', expected: R.adElev.ft + "'", found: got != null ? got + "'" : (v ? 'sin valor' : 'sin rótulo AD ELEV'), status: got == null ? 'NO ENCONTRADO' : got === R.adElev.ft ? 'OK' : 'DIFERENCIA', note: 'Reporte: ' + R.adElev.raw.replace(/\s+/g, ' '), pos: on(v && (v.val || v.lab)) });
    }
    if (R.ta) {
      const v = labelValue([/^TRANSALT/, /^TA\d/, /^TA$/], /(\d{3,5})(?:'|FT)$/);
      const got = v && v.m ? +v.m[1] : null;
      add({ ref: 'Encabezado', field: 'Altitud de transición', expected: R.ta + "'", found: got != null ? got + "'" : '—', status: got == null ? 'NO ENCONTRADO' : got === R.ta ? 'OK' : 'DIFERENCIA', pos: on(v && (v.val || v.lab)) });
    }
    if (R.variation) {
      const cands = runs.map(r => ({ r, m: r.s.replace(/\s+/g, '').match(/(\d{1,2}(?:\.\d)?)º?([EW])\((\d{4})\)/) })).filter(x => x.m);
      const exp = `${String(R.variation.deg).padStart(2, '0')}º${R.variation.dir} (${R.variation.year})`;
      const ok = cands.find(c => +c.m[1] === R.variation.deg && c.m[2] === R.variation.dir && c.m[3] === R.variation.year);
      const c = ok || cands[0];
      add({ ref: 'Encabezado', field: 'Variación magnética (año)', expected: exp, found: c ? c.r.s : '—', status: ok ? 'OK' : c ? 'DIFERENCIA' : 'NO ENCONTRADO', pos: on(c && c.r) });
    }
    if (R.thresholds.length) {
      const v = labelValue(/^THRELEV/, /(\d{1,5})'$/);
      const thr = R.thresholds.find(t => t.kind === 'thr');
      if (v && thr && thr.elevR != null) { const got = v.m ? +v.m[1] : null; add({ ref: 'Encabezado', field: 'THR ELEV', expected: thr.elevR + "'", found: got != null ? got + "'" : '—', status: got === thr.elevR ? 'OK' : got == null ? 'NO ENCONTRADO' : 'DIFERENCIA', note: thr.id + ': ' + ftTxt(thr.elev), pos: on(v.val || v.lab) }); }
    }
    // Comunicaciones
    if (R.comm) {
      if (!R.comm.freqs.length) add({ ref: 'Comunicaciones', field: 'Bloque de comunicaciones', expected: 'imagen en el reporte', found: '—', status: 'REVISAR', note: 'El bloque del reporte es una imagen (sin texto): compararlo a ojo con el encabezado de la carta' });
      for (const fq of R.comm.freqs) { const r = runs.find(x => new RegExp('(^|[^\\d.])' + fq.replace('.', '\\.') + '0?($|[^\\d])').test(x.s)); add({ ref: 'Comunicaciones', field: 'Frecuencia', expected: fq, found: r ? fq : '—', status: r ? 'OK' : 'NO ENCONTRADO', pos: on(r) }); }
    }
    // MSA
    if (R.msa) {
      const lab = runs.find(r => /^MSA\d+NM/.test(r.t));
      const m = lab && lab.t.match(/^MSA(\d+)NM(\w*)/);
      const ref = R.msa.ref && !/^ARP$/i.test(R.msa.ref) ? (R.msa.ident || R.msa.ref) : 'ARP';
      if (R.msa.radius != null) add({ ref: 'MSA', field: 'Radio y referencia', expected: `MSA ${R.msa.radius} NM ${ref}`, found: lab ? lab.s : '—', status: !lab ? 'NO ENCONTRADO' : +m[1] === R.msa.radius && (!m[2] || m[2] === tok(ref)) ? 'OK' : 'DIFERENCIA', pos: on(lab) });
      const want = R.msa.sectors.filter(s => s.alt != null);
      if (want.length) {
        const got = lab ? near(runs, lab, 90, r => /^\d{4,5}'$/.test(r.t)) : [];
        for (const s of want) {
          const r = got.find(g => +g.t.replace("'", '') === roundUp5(s.alt));
          add({ ref: 'MSA', field: `Altitud sector ${s.from}°–${s.to}°`, expected: roundUp5(s.alt) + "'", found: r ? r.s : got.length ? got.map(g => g.s).join(', ') : '—', status: r ? 'OK' : got.length ? 'DIFERENCIA' : 'NO ENCONTRADO', pos: on(r || lab) });
        }
      }
    }
    // Fijos: rótulo, altitud mínima (si el reporte la marca en azul tiene que estar), coordenadas y frecuencia
    const obstLabels = new Set(R.obstacles.filter(x => x.elev != null).map(x => roundUp5(x.elev)));
    // altitud del fijo: rótulo de altitud justo debajo del nombre (no una cota de obstáculo)
    const altBelow = (lab, want) => runs.filter(r => r !== lab && ALT_LAB.test(r.t) && Math.abs(r.x - lab.x) <= 30 && r.y - lab.y > 0 && r.y - lab.y <= 22 && (sameAlt(labAlt(r), want) || ((labAlt(r).fl || labAlt(r).ft >= 1000) && !obstLabels.has(labAlt(r).ft)))).sort((a, b) => (a.y - lab.y) - (b.y - lab.y))[0];
    const chartCoords = runs.map(r => ({ r, m: r.s.replace(/\s+/g, ' ').match(CH_COORD) })).filter(x => x.m);
    // ARINC 424 cargada junto con la carta: es la que decide qué fijos llevan altitud y velocidad en la carta
    // (el reporte da la altitud mínima de diseño; la restricción publicada es la codificada)
    const arinc = (() => {
      const rows = (side.tables || []).flatMap(t => t.rows || []).filter(r => r.fix);
      if (!rows.length) return null;
      const A = { fixes: new Set(), alt: new Map(), spd: new Map(), rows: new Map(), spdRow: new Map(), crs: new Set() };
      // tramos con curso en la tabla: ese es el que vale para la carta (Carta vs tabla)
      for (const t of side.tables) for (const sg of segments(t.rows || [])) sg.forEach((r, i) => { if (i && /^\d{3}/.test(r.crsM || '')) A.crs.add(sg[i - 1].fix + '→' + r.fix); });
      for (const r of rows) {
        A.fixes.add(r.fix); if (!A.rows.has(r.fix)) A.rows.set(r.fix, []); A.rows.get(r.fix).push(r);
        const raw = String(r.alt || '').replace(/\s+/g, '').toUpperCase(), vals = /^RW\d/.test(r.fix) ? [] : raw.match(/FL\d{3}|\d{3,5}/g) || [];
        if (vals.length) { const L = A.alt.get(r.fix) || []; if (!L.some(x => x.raw === raw)) L.push({ raw, desc: /^[+\-@B]/.test(raw) ? raw[0] : '@', vals: vals.map(v => v.startsWith('FL') ? { fl: +v.slice(2) } : { ft: +v }), seq: r.seq, row: r }); A.alt.set(r.fix, L); }
        const sp = String(r.speed || '').match(/(\d{3})/);
        if (sp) { const L = A.spd.get(r.fix) || []; if (!L.includes(+sp[1])) { L.push(+sp[1]); A.spdRow.set(r.fix + '|' + sp[1], r); } A.spd.set(r.fix, L); }
      }
      return A;
    })();
    const ftOf = a => !a ? null : a.fl != null ? a.fl * 100 : a.ft;
    const arCell = (r, k) => cellsOf(cellOf(r, k, 'T'));
    const nearAlt = l => near(runs, l, 40, r => ALT_LAB.test(r.t) && !obstLabels.has(labAlt(r).ft) && (labAlt(r).fl || labAlt(r).ft >= 1000));
    const undecided = [];
    for (const f of R.fixes) {
      if (/^RW\d/.test(f.ident) || /LTP|FTP/i.test(f.type || '')) continue;
      // radioayuda rotulada con su frecuencia en el mismo texto: «AE 109.5»
      // o un nombre de 5 caracteres pegado a otro texto de la misma línea («2500 FT BE409»: el SAR junto al fijo)
      const labs = runs.filter(r => r.t === f.ident || r.t === '(' + f.ident + ')' || (/NAVAID/i.test(f.cat || '') && r.t.startsWith(f.ident) && /^1[01]\d\.\d{1,2}$/.test(r.t.slice(f.ident.length))) || (f.ident.length >= 5 && Math.abs(r.ang) < 5 && r.s.trim().split(/\s+/).length <= 4 && (r.s.trim().split(/\s+/).pop() === f.ident || r.s.trim().split(/\s+/)[0] === f.ident)));
      const inText = !labs.length && allRuns.find(r => r.t.includes(f.ident));
      const dme = !labs.length && !/NAVAID/i.test(f.cat || '') ? dmeMatch(f) : null;
      if (dme) {
        add({ ref: f.ident, field: 'Fijo en la carta', expected: `${f.ident} o D${dme.want.toFixed(1)} ${dme.d.nav}`, found: dme.labs[0].s, status: dme.exact ? 'OK' : 'REVISAR',
          note: dme.exact ? `Fijo DME: la carta lo rotula por la distancia a ${dme.d.nav} (${dme.d.src === 'reporte' ? 'reporte' : 'calculada de las coordenadas del reporte'}: ${dme.d.nm.toFixed(dme.d.src === 'reporte' ? 4 : 2)} NM)`
            : `La carta dice ${dme.labs[0].s}; ${dme.d.src === 'reporte' ? 'el reporte da' : 'según las coordenadas del reporte son'} ${dme.d.nm.toFixed(dme.d.src === 'reporte' ? 4 : 2)} NM, que redondea a D${dme.want.toFixed(1)}`, pos: on(dme.labs[0]) });
        // altitud del fijo DME: puede ir arriba o abajo del rótulo de distancia, o solo en el perfil
        if (f.alt && (R.anyBlue ? f.altBlue : true)) {
          // rol del fijo junto al rótulo de distancia («(FAF) D16.2 FDO») y su altitud en el perfil: «FAF» con «1700'» debajo;
          // el MAPt de una aproximación de no precisión va con la MDA («MDA» / «930'»)
          const role = dme.labs.map(l => runs.find(r => /^\((FAF|IF|IAF|MAPT|MAHF|FAP)\)$/.test(r.t) && Math.abs(r.x - l.x) <= 40 && l.y - r.y >= -4 && l.y - r.y <= 20)).find(Boolean);
          const rk = role ? role.t.slice(1, -1) : null, pk = rk === 'MAPT' ? 'MDA' : rk;
          const prof = pk ? runs.filter(r => r.t === pk).flatMap(t => runs.filter(r => r !== t && ALT_LAB.test(r.t) && Math.abs(r.x - t.x) <= 14 && r.y - t.y > 0 && r.y - t.y <= 12)).concat(pk === 'MDA' ? runs.filter(r => /^MDA\d{3,5}'$/.test(r.t)) : []) : [];
          const altOf = r => /^MDA/.test(r.t) ? { ft: +r.t.replace(/\D/g, '') } : labAlt(r);
          const near1 = dme.labs.flatMap(nearAlt).find(r => sameAlt(labAlt(r), f.alt)), inProf = prof.find(r => sameAlt(altOf(r), f.alt)), hit = near1 || inProf;
          add({ ref: f.ident, field: 'Altitud mínima del fijo', expected: altLabel(f.alt), found: hit ? hit.s : prof.length ? prof.map(r => r.s).join(', ') : '—', status: hit ? 'OK' : prof.length ? 'DIFERENCIA' : 'REVISAR',
            note: near1 ? 'Junto al rótulo DME' : inProf ? `En el perfil (${rk === 'MAPT' ? 'MDA del MAPt' : rk})` : prof.length ? `El perfil da otra altitud para el ${rk === 'MAPT' ? 'MAPt (MDA)' : rk}` : 'Fijo DME sin la altitud junto al rótulo de distancia ni en el perfil: controlar a ojo', pos: on(hit || prof[0] || dme.labs[0]) });
        }
        continue;
      }
      add({ ref: f.ident, field: 'Fijo en la carta', expected: f.ident, found: labs.length ? `${labs.length} rótulo(s)` : inText ? 'solo en textos' : '—', status: labs.length ? 'OK' : inText ? 'REVISAR' : 'NO ENCONTRADO', note: labs.length ? '' : 'El fijo del reporte no figura como rótulo en la carta', pos: on(labs[0]), at: labs.length ? null : off(inText) });
      const coded = arinc && arinc.fixes.has(f.ident) ? arinc.alt.get(f.ident) || [] : null;
      if (coded && coded.length) {
        // restricción codificada: tiene que estar en la carta, junto al fijo, con ese valor
        for (const c of coded) for (const v of c.vals) {
          if (!labs.length) break;
          const below = labs.map(l => altBelow(l, v)).filter(Boolean), around = labs.flatMap(nearAlt);
          const hit = below.concat(around).find(r => sameAlt(labAlt(r), v)), other = below.length ? below : around;
          add({ ref: f.ident, field: 'Altitud del fijo (ARINC)', expected: altLabel(v), found: hit ? hit.s : other.length ? [...new Set(other.map(r => r.s))].join(', ') : '—', status: hit ? 'OK' : other.length ? 'DIFERENCIA' : 'NO ENCONTRADO', cells: arCell(c.row, 'alt'), note: `ARINC 424: ${c.raw} (secuencia ${c.seq})${hit ? '; la simbología (sub/sobrerrayado) se controla a ojo' : other.length ? '; la altitud junto al fijo es otra' : '; la carta no muestra la altitud codificada'}`, pos: on(hit || other[0] || labs[0]) });
        }
        // la restricción codificada no puede quedar por debajo de la altitud mínima del reporte
        if (f.alt) for (const c of coded) {
          if (c.desc === '-') continue; // «a o por debajo»: no fija un piso
          const low = Math.min(...c.vals.map(ftOf)), min = ftOf(f.alt);
          add({ ref: f.ident, field: 'ARINC vs altitud mínima', expected: '≥ ' + altLabel(f.alt), found: c.raw, status: low >= min ? 'OK' : 'DIFERENCIA', cells: arCell(c.row, 'alt'), note: low >= min ? 'La restricción codificada respeta la altitud mínima del reporte' : `La ARINC 424 permite ${low} ft y el reporte da una mínima de ${min} ft (${f.altTxt || altStr(f.alt)})` });
        }
      } else if (coded) {
        // la ARINC no restringe este fijo: no hace falta altitud en la carta
        const shown = labs.map(l => altBelow(l, null)).filter(Boolean);
        if (shown.length) add({ ref: f.ident, field: 'Altitud del fijo (ARINC)', expected: 'sin restricción (N/A)', found: [...new Set(shown.map(r => r.s))].join(', '), status: 'REVISAR', note: 'La carta muestra una altitud en un fijo que la ARINC 424 no restringe', pos: on(shown[0]), cells: arCell((arinc.rows.get(f.ident) || [])[0], 'alt') });
        else if (f.alt && R.anyBlue && f.altBlue) add({ ref: f.ident, field: 'Altitud del fijo (ARINC)', expected: 'sin restricción (N/A)', found: altLabel(f.alt) + ' en el reporte (azul)', status: 'REVISAR', note: 'El reporte marca la altitud para la carta y la ARINC 424 no la codifica: definir cuál vale', pos: on(labs[0]), cells: arCell((arinc.rows.get(f.ident) || [])[0], 'alt') });
      } else if (f.alt) {
        const found = labs.map(l => altBelow(l, f.alt)).filter(Boolean);
        const okR = found.find(r => sameAlt(labAlt(r), f.alt));
        const exp = altLabel(f.alt);
        const required = R.anyBlue ? f.altBlue : false;
        if (okR) add({ ref: f.ident, field: 'Altitud mínima del fijo', expected: exp, found: okR.s, status: 'OK', note: required ? '' : 'No está marcada para la carta, pero coincide', pos: on(okR) });
        else if (found.length && required) add({ ref: f.ident, field: 'Altitud mínima del fijo', expected: exp, found: found.map(r => r.s).join(', '), status: 'DIFERENCIA', note: 'Reporte: ' + (f.altTxt || altStr(f.alt)), pos: on(found[0]) });
        // no marcada para la carta y la carta muestra otra: sin la ARINC no se puede decidir; van todas juntas en un aviso
        else if (found.length) undecided.push({ f, exp, found });
        else if (required && labs.length) {
          // el valor está como MHA de la espera de ese fijo (p. ej. un MAHF con su espera fuera de escala): no es el rótulo del fijo, pero se ve
          const mha = labs.flatMap(l => near(runs, l, o.holdRadius + 10, r => /^MHA\d{3,5}'?$/.test(r.t) && +r.t.replace(/\D/g, '') === ftOf(f.alt)))[0];
          add({ ref: f.ident, field: 'Altitud mínima del fijo', expected: exp, found: mha ? mha.s + ' (espera)' : '—', status: mha ? 'REVISAR' : 'NO ENCONTRADO', note: mha ? 'El reporte la marca para la carta (azul); la carta no la pone debajo del fijo, solo como MHA de su espera' : 'El reporte la marca para la carta (azul) y no está debajo del fijo', pos: on(mha || labs[0]) });
        }
      }
      if (f.coord && labs.length) {
        // la coordenada pertenece al rótulo más cercano: si otro fijo/radioayuda está más cerca (p. ej. «AE 109.5» junto al PAKEG del perfil), no es de este fijo
        const others = runs.filter(r => !labs.includes(r) && R.fixes.some(o => o !== f && o.ident && (r.t === o.ident || r.t === '(' + o.ident + ')' || r.t.startsWith(o.ident) && /^\d{3}\.\d/.test(r.t.slice(o.ident.length)))));
        const c = chartCoords.map(x => ({ ...x, d: Math.min(...labs.map(l => Math.hypot(x.r.x - l.x, x.r.y - l.y))) })).filter(x => x.d < 45 && !others.some(o => Math.hypot(x.r.x - o.x, x.r.y - o.y) < x.d)).sort((a, b) => a.d - b.d)[0];
        if (c) {
          const dec = (c.m[3].split('.')[1] || '').length, exp = fmtChartCoord(f.coord, dec), got = `${c.m[1]}${c.m[2]}${c.m[3]}${c.m[4]} ${c.m[5]}${c.m[6]}${c.m[7]}${c.m[8]}`;
          add({ ref: f.ident, field: 'Coordenadas en la carta', expected: exp, found: got, status: exp === got ? 'OK' : 'DIFERENCIA', note: 'Reporte: ' + f.coord.txt + ' (se redondea hacia arriba desde 5)', pos: on(c.r) });
        }
      }
      if (/NAVAID/i.test(f.cat || '') && num(f.freq) && labs.length) {
        const fq = num(f.freq);
        const r = labs.flatMap(l => near(runs, l, 40, x => /\b1[01]\d\.\d{1,2}\b/.test(x.s)))[0];
        if (r) { const g = +r.s.match(/\b(1[01]\d\.\d{1,2})\b/)[1]; add({ ref: f.ident, field: 'Frecuencia', expected: String(fq), found: String(g), status: g === fq ? 'OK' : 'DIFERENCIA', pos: on(r) }); }
        // NDB: frecuencia en kHz, sola o detrás del ident («N 375»)
        else if (/NDB/i.test(f.type || '') && fq >= 190 && fq <= 1750 && Number.isInteger(fq)) {
          const reK = new RegExp('^(?:' + f.ident + ')?(\\d{3,4})(?:KHZ)?$', 'i');
          const k = labs.flatMap(l => near(runs, l, 30, x => reK.test(x.t)))[0];
          if (k) { const g = +k.t.match(reK)[1]; add({ ref: f.ident, field: 'Frecuencia', expected: fq + ' kHz', found: g + ' kHz', status: g === fq ? 'OK' : 'DIFERENCIA', pos: on(k) }); }
          else add({ ref: f.ident, field: 'Frecuencia', expected: fq + ' kHz', found: '—', status: 'REVISAR', note: 'No se encontró la frecuencia del NDB junto a su rótulo', pos: on(labs[0]) });
        }
      }
    }
    if (undecided.length) add({ ref: 'Altitudes de fijos', field: 'Altitud del fijo sin decidir', expected: undecided.map(u => `${u.f.ident} ${u.exp}`).join(' · '), found: undecided.map(u => `${u.f.ident} ${u.found.map(r => r.s).join('/')}`).join(' · '), status: 'REVISAR', note: `El reporte da una altitud mínima que no está marcada para la carta y la carta muestra otra. ${arinc ? 'Estos fijos no están en la tabla cargada.' : 'Cargá la ARINC 424 junto con la carta: ella decide qué fijos llevan altitud.'}`, pos: on(undecided[0].found[0]) });
    // Velocidades codificadas en la ARINC 424 («-250»): «MAX 250KT» junto al fijo o en una nota que lo nombra
    if (arinc) for (const [fx, sps] of arinc.spd) {
      const fixR = R.fixes.find(x => x.ident === fx), labs = runs.filter(r => r.t === fx || r.t === '(' + fx + ')');
      const roles = ((fixR && fixR.type) || '').toUpperCase().match(/\b(IAF|IF|FAF|FAP|MAPT)\b/g) || [];
      if (!labs.length && !allRuns.some(r => r.t.includes(fx))) continue;
      for (const v of sps) {
        const re = new RegExp('MAX(IAS)?' + v + 'KTS?(?!\\d)'), anyMax = /MAX(IAS)?\d{3}KT/;
        const close = labs.flatMap(l => near(runs, l, 60, r => anyMax.test(r.t)));
        const hit = close.find(r => re.test(r.t)) || allRuns.find(r => re.test(r.t) && (r.t.includes(fx) || roles.some(ro => new RegExp('(^|[^A-Z])' + ro + 'MAX').test(r.t))));
        const any = !hit && allRuns.find(r => re.test(r.t));
        add({ ref: fx, field: 'Velocidad (ARINC)', cells: arCell(arinc.spdRow.get(fx + '|' + v), 'speed'), expected: `MAX ${v}KT`, found: hit ? hit.s : close.length ? close[0].s : any ? any.s + ' (no asociada al fijo)' : '—', status: hit ? 'OK' : close.length ? 'DIFERENCIA' : any ? 'REVISAR' : 'NO ENCONTRADO', note: `ARINC 424: velocidad máxima ${v} KT en ${fx}`, pos: on(hit || close[0] || any || labs[0]), at: off(hit || any) });
      }
    }
    // Esperas
    for (const h of R.holdings) {
      const labs = runs.filter(r => r.t === h.ident);
      if (!labs.length) { add({ ref: 'Espera ' + h.ident, field: 'Espera', expected: h.ident, found: '—', status: 'NO ENCONTRADO', note: 'No está el fijo de la espera en la carta' }); continue; }
      const others = R.holdings.filter(x => x !== h).flatMap(x => runs.filter(r => r.t === x.ident));
      const mine = r => labs.some(l => others.every(ol => Math.hypot(r.x - l.x, r.y - l.y) <= Math.hypot(r.x - ol.x, r.y - ol.y)));
      // El óvalo de la espera lleva sus dos rumbos (alejamiento y acercamiento) y adentro MHA, MAX KT y el tiempo:
      // el par de rumbos de esta espera ubica sus rótulos aunque el óvalo esté lejos del nombre del fijo o fuera de escala
      // (con el nombre de otra espera más cerca). Si hay varios pares iguales, el más cercano al fijo.
      const crs = (h.courses || []).map(c => c + 'º'), oval = (() => {
        if (crs.length < 2) return null;
        const A = runs.filter(r => r.t === crs[0]), B = runs.filter(r => r.t === crs[1]);
        let best = null;
        for (const a of A) for (const b of B) {
          const d = Math.hypot(a.x - b.x, a.y - b.y); if (d > 75) continue;
          const c = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, k = Math.min(...labs.map(l => Math.hypot(l.x - c.x, l.y - c.y)));
          if (!best || k < best.k) best = { c, k, d };
        }
        return best;
      })();
      const pool = oval ? near(runs, oval.c, Math.max(35, oval.d / 2 + 18)) : labs.flatMap(l => near(runs, l, o.holdRadius + 10, mine));
      const pick = re => pool.find(r => re.test(r.t));
      const chk = (field, exp, re, val, fmt, alt, why) => {
        if (exp == null) return;
        const r = pick(re) || (alt && alt()) || null, g = r ? val(r.t.match(re)) : null;
        add({ ref: 'Espera ' + h.ident, field, expected: fmt(exp), found: r ? r.s : '—', status: !r ? 'NO ENCONTRADO' : g === exp ? 'OK' : 'DIFERENCIA', note: r && g !== exp && why ? why(g) : '', pos: on(r || labs[0]) });
      };
      const hm = R.legs.find(l => l.type === 'HM' && l.from === h.ident && l.maxAlt), hAlt = h.fl != null ? { fl: h.fl } : { ft: h.alt };
      chk('Altitud mínima (MHA)', h.fl != null ? 'FL' + String(h.fl).padStart(3, '0') : h.alt != null ? roundUp5(h.alt) : null, /^MHA(FL\d{2,3}|\d{3,5})'?$/, m => /^FL/.test(m[1]) ? 'FL' + m[1].slice(2).padStart(3, '0') : +m[1], v => 'MHA ' + (typeof v === 'number' ? v + "'" : v), null,
        g => hm && !sameAlt(hm.maxAlt, hAlt) && sameAlt(hm.maxAlt, typeof g === 'number' ? { ft: g } : { fl: +g.slice(2) }) ? `El reporte se contradice: 19. Holding dice ${altStr(hAlt)} y 18. Controlling Obstacles, ${altStr(hm.maxAlt)}, igual que la carta. Lo más probable es que el error esté en 19. Holding` : '');
      // el reporte trae la velocidad dos veces (columna Max IAS y notas): si se contradice, es un aviso del reporte y la carta se controla con las notas
      const iasBad = h.ias != null && h.iasNote != null && Math.round(h.ias) !== h.iasNote;
      if (iasBad) add({ ref: 'Espera ' + h.ident, field: 'Consistencia del reporte', expected: h.iasNote + ' KT (notas de la espera)', found: Math.round(h.ias) + ' KT (Max IAS)', status: 'REVISAR', note: 'El reporte da dos velocidades máximas para la misma espera: definir cuál vale. La carta y la ARINC se comparan con la de las notas' });
      chk('Velocidad máxima', iasBad ? h.iasNote : h.ias != null ? Math.round(h.ias) : h.iasNote, /^MAX(\d{3})KT$/, m => +m[1], v => `MAX ${v} KT`);
      chk('Alejamiento', h.legNM, /^(\d+(?:\.\d)?)NM$/, m => +m[1], v => `${v} NM`);
      chk('Tiempo de alejamiento', h.min, /^(\d(?:\.\d)?)MIN$/, m => +m[1], v => `${v} MIN`);
      chk('Distancia WD', h.wd, /^WD(\d+(?:\.\d)?)NM$/, m => +m[1], v => `WD ${String(v).replace('.', ',')} NM`, () => {
        // escrito en curva sobre el óvalo, el PDF lo parte en pedazos («WD» + «5.1N» + «M»): se encadena cada pedazo con el más cercano
        for (const w of pool.filter(r => /^WD?$/.test(r.t))) {
          let t = w.t, last = w; const left = runs.filter(r => r !== w && /^[D0-9.NM]{1,5}$/.test(r.t) && Math.abs(r.ang || 0) >= 3);
          for (let k = 0; k < 7 && !/NM$/.test(t); k++) {
            const q = left.filter(r => Math.hypot(r.x - last.x, r.y - last.y) <= 16).sort((a, b) => Math.hypot(a.x - last.x, a.y - last.y) - Math.hypot(b.x - last.x, b.y - last.y))[0];
            if (!q) break; left.splice(left.indexOf(q), 1); t += q.t; last = q;
          }
          const m = t.match(/^WD(\d+(?:\.\d)?)N?M?$/); if (m) return { ...w, t: `WD${m[1]}NM`, s: `WD ${m[1]} NM` };
        }
        return null;
      });
      for (const c of h.courses || []) { const r = pool.find(x => x.t === c + 'º'); add({ ref: 'Espera ' + h.ident, field: 'Rumbo magnético', expected: c + 'º', found: r ? r.s : '—', status: r ? 'OK' : 'NO ENCONTRADO', pos: on(r || labs[0]) }); }
      // (si la carta ya salió distinta por eso, la contradicción está dicha en ese hallazgo)
      if (hm && h.alt != null && !sameAlt(hm.maxAlt, hAlt) && !out.some(f => f.ref === 'Espera ' + h.ident && f.field === 'Altitud mínima (MHA)' && /se contradice/.test(f.note || ''))) add({ ref: 'Espera ' + h.ident, field: 'Consistencia del reporte', expected: altStr(hm.maxAlt) + ' (máx. obstáculos HM)', found: altStr(hAlt) + ' (Holding)', status: 'REVISAR', note: 'La altitud de la espera no coincide con la máxima del tramo HM en "Controlling Obstacles"' });
    }
    // Altitud máxima por tramo: la mayor "Minimum Altitude" de los obstáculos de cada tramo tiene que estar en la carta, sobre ese tramo
    // rótulos de altitud de un fijo (justo debajo del nombre: «NEBOX» / «FL200») no son altitudes de tramo
    const fixNames = runs.filter(r => R.fixes.some(f => r.t === f.ident || r.t === '(' + f.ident + ')'));
    const fixAltLabs = new Set(runs.filter(r => ALT_LAB.test(r.t) && fixNames.some(l => Math.abs(r.x - l.x) <= 30 && r.y - l.y > 0 && r.y - l.y <= 22)));
    const legsByPair = new Map();
    // en una salida la "Minimum Altitude" de cada obstáculo es la altitud que pide el ascenso, no un rótulo de la carta
    const departure = /^SID/i.test(R.procBase || R.proc || '') || R.sections.some(x => /Departure Procedure|Departure End of Runway/i.test(x.title));
    for (const l of departure ? [] : R.legs) { if (l.type === 'HM' || !l.maxAlt) continue; const k = l.from + '→' + l.to; const e = legsByPair.get(k); if (!e || l.maxAlt.ft > e.maxAlt.ft) legsByPair.set(k, l); }
    const missingLegs = [];
    for (const [k, l] of legsByPair) {
      const pa = labsOrGeo(l.from), pb = labsOrGeo(l.to);
      if (!pa || !pb) continue;
      const cand = runs.filter(r => ALT_LAB.test(r.t) && !obstLabels.has(+r.t.replace("'", '')) && !fixAltLabs.has(r) && (labAlt(r).fl || labAlt(r).ft >= 1000)).map(r => ({ r, s: segDist(r.x, r.y, pa.x, pa.y, pb.x, pb.y) })).filter(c => c.s.d <= 22 && c.s.t > -0.08 && c.s.t < 1.08);
      const ok = cand.find(c => sameAlt(labAlt(c.r), l.maxAlt));
      if (ok) add({ ref: 'Tramo ' + k, field: 'Altitud máxima del tramo', expected: altLabel(l.maxAlt), found: ok.r.s, status: 'OK', note: `${l.rows.length} obstáculo(s) en el reporte`, pos: on(ok.r) });
      else if (cand.length && !arinc) add({ ref: 'Tramo ' + k, field: 'Altitud máxima del tramo', expected: altLabel(l.maxAlt), found: cand.map(c => c.r.s).join(', '), status: 'DIFERENCIA', note: `Máximo de "Minimum Altitude" de ${l.rows.length} obstáculo(s) del tramo en el reporte`, pos: on(cand[0].r) });
      else if (cand.length) {
        // con la ARINC, una altitud mayor sobre el tramo es una restricción publicada; solo importa si queda por debajo de la mínima
        const low = cand.filter(c => ftOf(labAlt(c.r)) < ftOf(l.maxAlt));
        if (low.length) add({ ref: 'Tramo ' + k, field: 'Altitud máxima del tramo', expected: '≥ ' + altLabel(l.maxAlt), found: low.map(c => c.r.s).join(', '), status: 'DIFERENCIA', note: `La altitud sobre el tramo queda por debajo del máximo de "Minimum Altitude" de ${l.rows.length} obstáculo(s) del reporte`, pos: on(low[0].r) });
      }
      else if (!arinc) missingLegs.push(`${k} ${altLabel(l.maxAlt)}`);
    }
    function labsOrGeo(id) {
      const f = R.fixes.find(x => x.ident === id), g = f && T(f.coord);
      if (g && inPage(g) && (badLab.has(id) || !G.ids || G.ids.includes(id) || !runs.some(r => r.t === id))) return g;
      const lab = runs.find(r => r.t === id); return lab ? { x: lab.x, y: lab.y, lab: true } : (g && inPage(g) ? g : null);
    }
    // Cursos y distancias de cada tramo: los publicados en el reporte (IAC, 28. Segments) se comparan exactos;
    // en SID/STAR se calculan con las coordenadas de los fijos y la DEC MAG del reporte (con tolerancia: la
    // declinación real en cada fijo no es exactamente la redondeada de la carta)
    const legDone = new Set();
    const legList = R.segLegs.map(l => ({ ...l, pub: true })).concat(R.legs.filter(l => /^(TF|CF|RF)$/.test(l.type) && l.from !== l.to).map(l => ({ from: l.from, to: l.to, pub: false })));
    const vdeg = R.variation ? (R.variation.dir === 'W' ? 1 : -1) * R.variation.deg : null;
    const cdiff = (a, b) => { const d = Math.abs(((a - b) % 360 + 360) % 360); return Math.min(d, 360 - d); };
    for (const l of legList) {
      const k = l.from + '→' + l.to; if (legDone.has(k)) continue; legDone.add(k);
      let nm = l.nm, crs = l.crs;
      if (!l.pub) {
        const a = R.fixes.find(x => x.ident === l.from), b = R.fixes.find(x => x.ident === l.to);
        if (!a || !b || !a.coord || !b.coord || vdeg == null) continue;
        const g = inverse(a.coord.lat, a.coord.lon, b.coord.lat, b.coord.lon); nm = g.nm; crs = (g.az1 + vdeg + 360) % 360;
      }
      // 28. Segments contra las coordenadas del propio reporte (ruido normal ≤ 0,3º por la DEC MAG redondeada)
      let geoCrs = null;
      if (l.pub && crs != null && vdeg != null) {
        const a = R.fixes.find(x => x.ident === l.from), b = R.fixes.find(x => x.ident === l.to);
        if (a && b && a.coord && b.coord && !/TURN/i.test(l.kind || '')) {
          const g = inverse(a.coord.lat, a.coord.lon, b.coord.lat, b.coord.lon), cm = (g.az1 + vdeg + 360) % 360, dc = cdiff(cm, crs);
          if (g.nm >= 0.5 && dc > 1) { geoCrs = cm; add({ ref: 'Tramo ' + k, field: 'Curso del tramo (reporte)', expected: cm.toFixed(1) + 'º (coordenadas del reporte)', found: crs.toFixed(2) + 'º (28. Segments)', status: dc > 5 ? 'DIFERENCIA' : 'REVISAR', note: `El curso publicado en 28. Segments no es el rumbo entre las coordenadas de ${l.from} y ${l.to} (diferencia ${dc.toFixed(1)}º; DEC MAG ${R.variation.deg}º${R.variation.dir}). Control interno del reporte, no de la carta.${dc > 5 ? ' Si en la carta el tramo es un arco DME, el reporte debería describirlo como arco.' : ''}` }); }
        }
      }
      let pa = labsOrGeo(l.from), pb = labsOrGeo(l.to);
      if (!pa || !pb || Math.hypot(pb.x - pa.x, pb.y - pa.y) < 15) continue;
      // rótulo sobre el tramo: dentro del corredor y, si está girado, paralelo al tramo (un rótulo inclinado de otro tramo que pasa cerca no cuenta)
      // dirección del tramo: entre los rótulos/posiciones y, con coordenadas, la del rumbo verdadero (carta norte arriba); basta con una
      const fa = R.fixes.find(x => x.ident === l.from), fb = R.fixes.find(x => x.ident === l.to);
      const legAngs = () => [Math.atan2(-(pb.y - pa.y), pb.x - pa.x) / DEG].concat(fa && fb && fa.coord && fb.coord ? [90 - inverse(fa.coord.lat, fa.coord.lon, fb.coord.lat, fb.coord.lon).az1] : []);
      const par = r => Math.abs(r.ang || 0) < 3 || legAngs().some(a => { const d = Math.abs(((r.ang - a) % 180 + 180) % 180); return Math.min(d, 180 - d) <= 20; });
      const along = r => segDist(r.x, r.y, pa.x, pa.y, pb.x, pb.y), on2 = r => { const s = along(r); return s.d <= 20 && s.t > 0.05 && s.t < 0.95 && par(r); };
      // un extremo ubicado por coordenadas y el otro por su rótulo (fuera de escala) pueden no formar el tramo dibujado: si ahí no hay rótulos, se prueba con los dos rótulos
      if (!!pa.lab !== !!pb.lab && !runs.some(r => /^\d{3}º$/.test(r.t) && on2(r))) { const la = runs.find(r => r.t === l.from), lb = runs.find(r => r.t === l.to); if (la && lb) { pa = la; pb = lb; } }
      const src = l.pub ? 'reporte (28. Segments)' : `calculado con las coordenadas del reporte y DEC MAG ${R.variation.deg}º${R.variation.dir}`;
      if (nm != null && nm >= 0.5) {
        // Tramo publicado también por partes (TIGSA→RW35 = TIGSA→DP501 + DP501→RW35, con un SDF en el medio): la carta rotula cada parte
        const parts = legList.filter(x => x.pub && x.nm != null && x.from === l.from).flatMap(x => legList.filter(y => y.pub && y.nm != null && y.from === x.to && y.to === l.to && Math.abs(x.nm + y.nm - nm) <= 0.05).flatMap(y => [x.nm, y.nm]));
        const partLab = r => parts.some(v => Math.abs(+r.t - v) <= 0.0501);
        const cands = runs.filter(r => /^\d{1,3}\.\d$/.test(r.t) && on2(r) && !(l.pub && partLab(r)));
        const exp = (Math.floor(nm * 10 + 0.5 + 1e-9) / 10).toFixed(1), hit = cands.find(r => Math.abs(+r.t - +exp) <= (l.pub ? 0.001 : 0.1001));
        if (cands.length) add({ ref: 'Tramo ' + k, field: 'Distancia del tramo', expected: exp + ' NM', found: hit ? hit.s : cands.map(r => r.s).join(', '), status: hit ? 'OK' : 'DIFERENCIA', note: `${src}: ${nm.toFixed(2)} NM`, pos: on(hit || cands[0]) });
      }
      if (crs != null && !(arinc && arinc.crs.has(k))) {
        const cands = runs.filter(r => /^\d{3}º$/.test(r.t) && on2(r));
        const exp = Math.floor(crs + 0.5) % 360, tol = l.pub ? 0 : 2;
        const hit = cands.find(r => cdiff(parseInt(r.t, 10), exp) <= tol);
        // la carta coincide con el rumbo entre las coordenadas del reporte aunque no con el 28. Segments: el error está en el reporte
        const geoHit = !hit && geoCrs != null && cands.find(r => cdiff(parseInt(r.t, 10), Math.floor(geoCrs + 0.5) % 360) === 0);
        if (cands.length) add({ ref: 'Tramo ' + k, field: 'Curso magnético del tramo', expected: String(exp).padStart(3, '0') + 'º', found: hit ? hit.s : geoHit ? geoHit.s : cands.map(r => r.s).join(', '), status: hit ? 'OK' : geoHit ? 'REVISAR' : l.pub || cands.every(r => cdiff(parseInt(r.t, 10), exp) > 5) ? 'DIFERENCIA' : 'REVISAR', note: `${src}: ${crs.toFixed(1)}º${l.pub ? '' : ' (tolerancia ±2º)'}` + (geoHit ? ` · la carta coincide con el rumbo calculado con las coordenadas del reporte (${geoCrs.toFixed(1)}º): revisar el 28. Segments` : ''), pos: on(hit || geoHit || cands[0]) });
      }
    }
    if (missingLegs.length) add({ ref: 'Tramos', field: 'Altitud máxima por tramo', expected: missingLegs.join(' · '), found: 'sin altitud junto al tramo', status: 'REVISAR', note: 'Máximo de "Minimum Altitude" de los obstáculos de cada tramo (Controlling Obstacles). No se encontró un rótulo de altitud sobre esos tramos en la carta. Si la carta no tiene que mostrarla, cargá la ARINC 424 junto con la carta y este aviso desaparece.' });
    // Cotas de obstáculos: las elevaciones de los obstáculos de control (no DTM) van en la carta, redondeadas (0,5 o más hacia arriba)
    const seen = new Set(), outMap = [], covered = [];
    const { gl, frame, under } = mapFrame(pg, G, R.fixes), inBox = inRect;
    const marks = elevMarks({ ...pg, runs }), byPeak = marks.some(r => r.peak); // con picos, una cota «equivocada» tiene que ser de obstáculo: ni altitud ni punto de terreno
    for (const ob of R.obstacles) {
      if (ob.dtm || ob.elev == null || !ob.coord) continue;
      // el mismo obstáculo en varios tramos (final y frustrada): una sola vez
      const need = R.obstacles.some(x => !x.optional && x.coord && x.coord.txt === ob.coord.txt);
      const key = ob.coord.txt, k2 = ob.obst ? 'o:' + String(ob.obst).replace(/\s+/g, '') + ':' + ob.elev : null;
      if (seen.has(key) || (k2 && seen.has(k2))) continue; seen.add(key); if (k2) seen.add(k2);
      // el obstáculo más alto de la carta se redondea siempre hacia arriba (802,17 → 803'); el resto, 0,5 o más hacia arriba
      const top = R.highest && R.highest.elev != null && Math.abs(ob.elev - R.highest.elev) < 0.015;
      const exp = top ? (R.highest.label != null ? R.highest.label : Math.ceil(ob.elev)) : roundUp5(ob.elev), p = T(ob.coord), rule = top ? 'obstáculo más alto de la carta: siempre hacia arriba' : 'redondeo: 0,5 o más hacia arriba' + (R.highest && R.highest.label != null ? ` (no es el más alto de la carta, que es ${R.highest.label}')` : '');
      if (G && !inPage(p)) { if (frame) outMap.push({ exp, ob }); continue; }
      const labs = marks.filter(r => (!r.alt || (top && r.peak)) && !gl.some(q => Math.hypot(q.x - r.x, q.y - r.y) < 0.1)); // «00'» de la grilla no es una cota
      // las cotas cercanas que son de otro obstáculo del reporte (561' junto al 278') no son una cota «equivocada» de este
      const at = p ? near(labs, p, 35, r => +r.t.replace("'", '') === exp || (!obstLabels.has(+r.t.replace("'", '')) && (!byPeak || r.peak))) : [];
      // un pico justo en su lugar, sin una cota leída: el símbolo está y el número no se pudo leer
      const bare = p && byPeak && pg.peaks.find(k => Math.hypot(k.x - p.x, k.y - p.y) <= 6 && !marks.some(r => r.peak === k));
      const cov = p && under(p);
      const hit = (p ? at : labs).find(r => +r.t.replace("'", '') === exp);
      // si no hace falta que lleve cota, solo se confirma cuando está
      if (!need && !hit) continue;
      const note = `Obstáculo ${ob.obst || ''} · ${ftTxt(ob.elev)} · ${ob.seg}${isBaro(ob.variant) ? ' (Baro VNAV)' : ''}`.replace(/\s+/g, ' ');
      if (hit) add({ ref: 'Obstáculo ' + exp + "'", field: 'Cota en la carta', expected: exp + "'", found: hit.s, status: 'OK', note: note + (p ? '' : ' · posición sin verificar (carta sin georreferencia)'), pos: on(hit) });
      else if (p && labs.some(r => +r.t.replace("'", '') === exp)) {
        // el valor está en la carta pero no donde lo ubica la georreferencia (zona del aeródromo fuera de escala, rótulo desplazado)
        const r = labs.filter(r => +r.t.replace("'", '') === exp).sort((a, b) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(b.x - p.x, b.y - p.y))[0];
        add({ ref: 'Obstáculo ' + exp + "'", field: 'Cota en la carta', expected: exp + "'", found: r.s + ` (a ${(Math.hypot(r.x - p.x, r.y - p.y) / (G.ptPerNM || 1)).toFixed(1)} NM de la posición del reporte)`, status: 'REVISAR', note: note + (() => { const h = byPeak && marks.filter(q => q.peak && !q.alt && Math.hypot(q.peak.x - p.x, q.peak.y - p.y) <= 12).sort((a, b) => Math.hypot(a.peak.x - p.x, a.peak.y - p.y) - Math.hypot(b.peak.x - p.x, b.peak.y - p.y))[0]; return h ? ` · en la posición del reporte la carta tiene ${h.s}: ver si esa cota está mal o si es otro obstáculo` : ' · el valor coincide; verificar la ubicación de la cota'; })(), pos: on(r) });
      }
      // DIFERENCIA solo si la cota cercana parece la misma con otro valor (redondeo, dígito); si es muy distinta es otra cota
      else if (at.length && Math.abs(+at[0].t.replace("'", '') - exp) <= (cov ? 2 : Math.max(20, exp * 0.1))) add({ ref: 'Obstáculo ' + exp + "'", field: 'Cota en la carta', expected: exp + "'", found: at[0].s, status: 'DIFERENCIA', note: note + ' · ' + rule, pos: on(at[0]) });
      else if (p && frame && !inBox(frame, p)) outMap.push({ exp, ob });
      // su lugar en el mapa está tapado por un recuadro: el fijo se dibuja corrido y el obstáculo no se llega a ver
      else if (cov) covered.push({ exp, ob, b: cov });
      else if (at.length) add({ ref: 'Obstáculo ' + exp + "'", field: 'Cota en la carta', expected: exp + "'", found: '—', status: 'REVISAR', note: note + ` · no hay cota ${exp}' en esa posición; cerca hay ${at.map(r => r.s).join(', ')}, que no corresponde${at.length > 1 ? 'n' : ''} a este obstáculo`, pos: on(at[0]) });
      else {
        // sin georreferencia: una cota a 1 ft que no es de otro obstáculo del reporte puede ser esta con otro redondeo (802,17 → 803')
        const close = !p && labs.find(r => Math.abs(+r.t.replace("'", '') - exp) === 1 && !obstLabels.has(+r.t.replace("'", '')));
        add({ ref: 'Obstáculo ' + exp + "'", field: 'Cota en la carta', expected: exp + "'", found: close ? close.s + ' (¿este obstáculo?)' : '—', status: 'REVISAR', note: note + (p ? (bare ? ' · en esa posición hay un pico de obstáculo, pero no se pudo leer su cota: mirarla en la carta' : ' · no hay cota en esa posición') : close ? ` · la carta tiene ${close.s}: si es este obstáculo, está redondeado distinto (0,5 o más hacia arriba da ${exp}'); sin georreferencia no se puede confirmar la posición` : ''), pos: p ? { x: p.x, y: p.y } : close ? on(close) : null });
      }
    }
    // Al revés: cota dibujada en el mapa que no es de ningún obstáculo ni punto de terreno del reporte. Suele ser de otra versión del diseño y hay que borrarla
    if (frame && byPeak && R.obstacles.some(x => x.elev != null)) {
      const V = R.obstacles.filter(x => x.elev != null).map(x => x.elev), hi = R.highest && R.highest.label, hs = marks.filter(r => r.peak && r.h < 5.4).map(r => r.h).sort((a, b) => a - b), h0 = hs[hs.length >> 1];
      for (const r of marks) {
        const v = +r.t.slice(0, -1); if (r.alt || !inBox(frame, r) || gl.some(q => Math.hypot(q.x - r.x, q.y - r.y) < 0.1) || v === hi || V.some(e => v === Math.floor(e) || v === Math.ceil(e))) continue;
        if (!r.peak && !(h0 && Math.abs(r.h - h0) < 0.15)) continue; // sin pico: solo si está en la letra de las cotas (punto de terreno)
        add({ ref: `Obstáculo ${v}'`, field: 'Cota en la carta', expected: 'no está en el reporte', found: r.s, status: 'REVISAR', extra: v, note: `Ningún ${r.peak ? 'obstáculo' : 'punto de terreno'} del reporte mide ${v}': borrarla de la carta, o ver si falta en el reporte`, pos: on(r.src) });
      }
    }
    if (outMap.length) add({ ref: 'Obstáculos fuera del mapa', field: 'Cota en la carta', expected: 'no se dibujan', found: outMap.map(o => o.exp + "'").join(', '), status: 'OK', note: 'Su posición cae fuera del marco del mapa a escala: ' + outMap.map(o => `${o.exp}' ${o.ob.obst || ''} (${o.ob.seg})`.replace(/\s+/g, ' ')).join(' · ') });
    if (covered.length) add({ ref: 'Obstáculos bajo un recuadro', field: 'Cota en la carta', expected: 'no se aprecian en la carta', found: covered.map(o => o.exp + "'").join(', '), status: 'OK', note: 'Hay un fijo fuera de escala y su recuadro tapa el lugar del obstáculo: ' + covered.map(o => `${o.exp}' ${o.ob.obst || ''} (${o.ob.seg}), bajo ${insetName(o.b)}`.replace(/\s+/g, ' ')).join(' · ') });
    if (R.highest && R.highest.label != null) {
      const r = marks.find(x => x.t === R.highest.label + "'");
      add({ ref: 'Obstáculo más alto', field: 'Cota máxima', expected: R.highest.label + "'", found: r ? r.s : '—', status: r ? 'OK' : 'NO ENCONTRADO', note: R.highest.elev != null ? 'Reporte: ' + ftTxt(R.highest.elev) : '', pos: on(r) });
    }
    // Textos: notas, texto de la SID/STAR, frustrada, cambios
    const pars = R.texts.map(t => ({ ref: t.section, text: t.text })).concat((R.changes || []).flatMap(c => c.split(/(?=Changes?\s*:)/i).map(x => ({ ref: 'Cambios (Remarks)', text: x.trim() }))));
    // la carta remite a otra página («Ver página siguiente» / «See next page») que no se cargó: los párrafos que no
    // aparecen se juntan en un solo aviso en vez de un NO ENCONTRADO por renglón
    const nextRef = allRuns.find(r => /VERP[AÁ]GINASIGUIENTE|SEENEXTPAGE/.test(r.t));
    const elsewhere = [];
    // Bloques de la carta: el título (procedimiento y designadores, arriba) no es el texto. «URINO 1K - … - KUKEN 1K» está en los dos lados
    const isTitle = r => r.pg === pg && Math.abs(r.ang || 0) < 3 && r.y < pg.H * 0.15 && (DESIG_T.test(r.t) || (R.procBase && r.t === tok(R.procBase)) || (R.adName && r.t.startsWith(tok(R.adName))));
    const txtRuns = allRuns.filter(r => !isTitle(r)), usedLike = new Set();
    // el renglón que es ese párrafo con alguna palabra cambiada: comparte la mayoría de las palabras, en orden
    const likeOf = body => {
      const W = words(body); if (W.length < 3) return null; let b = null;
      for (const r of txtRuns) {
        if (usedLike.has(r)) continue; const Q = words(r.s); if (Q.length < W.length * 0.6 || Q.length > W.length * 1.6) continue;
        const df = wordDiff(body, r.s), lost = df.reduce((n, [a]) => n + (a ? a.split(' ').length : 0), 0), more = df.reduce((n, [, x]) => n + (x ? x.split(' ').length : 0), 0), k = 1 - Math.max(lost, more) / Math.max(W.length, Q.length);
        // con varios números, la mayoría tiene que coincidir: «133 ft, 250 m» y «131 ft, 618 m» son renglones de obstáculos distintos
        const nP = W.filter(w => /^\d/.test(w)), nQ = Q.filter(w => /^\d/.test(w)); if (nP.length && nP.filter(w => nQ.includes(w)).length < nP.length / 2) continue;
        if (df.length && df.length <= 4 && k >= (W.length < 6 ? 0.75 : 0.7) && (!b || k > b.k + 1e-9 || (k > b.k - 1e-9 && r.pg === b.r.pg && r.y < b.r.y - 1))) b = { r, df, k };
      }
      return b;
    };
    const diffTxt = d => d.map(([a, b, c]) => a && b ? `«${b}» en vez de «${a}»` : a ? `falta «${a}»${c ? ` después de «${c}»` : ''}` : `sobra «${b}»${c ? ` después de «${c}»` : ''}`).join(' · ');
    // numeración del párrafo («1) …», «a) …»): en la hoja de texto suele ir en un texto aparte, separado por una tabulación.
    // Se compara aparte del cuerpo: número distinto o separación más grande que un espacio → REVISAR (no es el texto lo que cambió)
    const MK = /^\s*(\d{1,2}|[a-zA-Z])\s*[).]\s+(?=\S)/;
    const numCheck = (mk, b) => {
      if (!mk || !b) return null;
      const want = mk[1].toUpperCase();
      const own = b.s.match(/^\s*(\d{1,2}|[a-zA-Z])\s*[).](\s*)/);
      if (own) return own[1].toUpperCase() === want ? (own[2].length > 2 ? { st: 'REVISAR', txt: `numeración «${own[1]})» separada del texto por más de un espacio` } : null) : { st: 'REVISAR', txt: `numeración «${own[1]})» en vez de «${mk[1]})»` };
      const u = [Math.cos((b.ang || 0) * DEG), -Math.sin((b.ang || 0) * DEG)], h = b.h || 7;
      const left = allRuns.filter(r => r.pg === b.pg && r !== b && Math.abs((r.ang || 0) - (b.ang || 0)) < 3 && /^\s*(\d{1,2}|[a-zA-Z])\s*[).]\s*$/.test(r.s)).map(r => {
        const dx = b.x0 - r.x0, dy = b.y0 - r.y0, al = dx * u[0] + dy * u[1], pp = Math.abs(-dx * u[1] + dy * u[0]);
        return { r, gap: al - (r.len || 0), pp };
      }).filter(o => o.pp < h * 0.6 && o.gap > -1 && o.gap < 90).sort((a, c) => a.gap - c.gap)[0];
      if (!left) return { st: 'REVISAR', txt: `no se encontró la numeración «${mk[1]})» delante del texto` };
      const got = left.r.s.trim().replace(/\s*[).]$/, '');
      if (got.toUpperCase() !== want) return { st: 'REVISAR', txt: `numeración «${got})» en vez de «${mk[1]})»`, r: left.r };
      return left.gap > Math.max(4, (b.h || 7) * 0.9) ? { st: 'REVISAR', txt: `numeración «${got})» separada del texto por más de un espacio (${left.gap.toFixed(0)} pt)`, r: left.r } : null;
    };
    for (let ti = 0; ti < pars.length; ti++) {
      const t = pars[ti];
      if (normTxt(t.text).length < 4) continue;
      // «Change:» y «Changes:» son el mismo rótulo de la carta: lo que se controla es el texto que sigue
      const mk = t.text.match(MK), body = (mk ? t.text.slice(mk[0].length) : t.text).replace(/^Change\s*:/i, 'Changes:');
      let m = textMatch(body, txtRuns);
      // el reporte corta el renglón en otro lugar que la carta («… join ILRAR IAF» / «HLDG until being cleared by ATC.»):
      // se prueba unido al renglón de al lado de la misma sección; si así está entero, es el mismo texto
      let joined = '';
      if (m.cov < 0.999 && m.cov >= 0.3) {
        const pv = pars[ti - 1], nx = pars[ti + 1], tries = [];
        if (pv && pv.ref === t.ref && !/[.:;]\s*$/.test(pv.text) && !MK.test(t.text)) tries.push([pv.text + ' ' + body, pv.text]);
        if (nx && nx.ref === t.ref && !/[.:;]\s*$/.test(t.text) && !MK.test(nx.text)) tries.push([body + ' ' + nx.text, nx.text]);
        for (const [jt, other] of tries) { const mj = textMatch(jt, txtRuns); if (mj.cov >= 0.999) { m = mj; joined = other; break; } }
      }
      if (nextRef && m.cov < 0.9 && !(m.best && m.cand.some(c => c.r === m.best && c.bl >= normTxt(body).length * 0.4))) { elsewhere.push(t); continue; }
      // «Árboles, Elev 131 ft, a 251 m»: cada pedazo está en la carta, pero en renglones distintos (133 a 251 m, 131 a 618 m). Si el mismo
      // renglón está solo con otros números, el que vale es ese
      let swap = null;
      if (m.cov >= 0.999 && !joined && /\d/.test(body)) {
        const sk = x => normTxt(x).replace(/\d+/g, '#'), P = normTxt(body), K = sk(body);
        if (K.length >= 12 && !allRuns.some(r => normTxt(r.s).includes(P))) {
          const nP = words(body).filter(w => /^\d/.test(w)), same = r => words(r.s).filter((w, i, a) => /^\d/.test(w)).filter((w, i) => w === nP[i]).length;
          const alt = allRuns.filter(r => sk(r.s) === K).sort((a, b) => same(b) - same(a))[0];
          if (alt) swap = alt;
        }
      }
      if (swap) { const d = wordDiff(body, swap.s); add({ ref: t.ref, field: 'Texto', expected: t.text, found: d.map(([a, b]) => `«${b}» en vez de «${a}»`).join(' · '), status: 'DIFERENCIA', note: `Texto de la ${swap.pg === pg ? 'carta' : pgName(swap.pg)}: ${swap.s.trim().slice(0, 220)}`, pos: on(swap), at: off(swap) }); continue; }
      const where = m.best ? (m.best.pg === pg ? 'carta' : pgName(m.best.pg)) : '';
      const nc = m.cov >= 0.5 ? numCheck(mk, m.best) : null;
      if (m.cov >= 0.999) {
        const jn = joined ? ` · el renglón está cortado en otro lugar que en el reporte (sigue con «${joined.slice(0, 60)}»)` : '';
        if (nc) add({ ref: t.ref, field: 'Texto', expected: t.text, found: nc.txt, status: nc.st, note: `El texto es igual (${where}); cambia solo la numeración o su separación${jn}`, pos: on(nc.r || m.best), at: off(nc.r || m.best) });
        else add({ ref: t.ref, field: 'Texto', expected: t.text, found: 'igual (' + where + ')', status: 'OK', note: jn.replace(/^ · /, ''), pos: on(m.best), at: off(m.best) });
        continue;
      }
      const lk = likeOf(body); let whole = false;
      if (lk) m.best = lk.r;
      const src = m.cand.filter(c => c.used || c.r === m.best).sort((a, b) => a.from - b.from).map(c => c.r.s).filter((s, i, a) => a.indexOf(s) === i).join(' ');
      let diff = src ? wordDiff(body, src).filter(([a, b]) => a && b && a.split(' ').length <= 4 && b.split(' ').length <= 4) : [];
      // el párrafo de la carta suele ocupar el renglón mejor encontrado y los de al lado: comparar contra ese bloque
      // dice qué falta y dónde («falta "MNM 2500 FT" después de "HASTA BE310"») mejor que contra rótulos sueltos de la carta
      if (m.best && m.cov >= 0.5) {
        const b0 = m.best, hh = (b0.h || 5) * 2.6;
        const blk = allRuns.filter(r => r.pg === b0.pg && Math.abs((r.ang || 0) - (b0.ang || 0)) < 3 && Math.abs(r.y - b0.y) <= hh).sort((x, y) => x.y - y.y || x.x - y.x).map(r => r.s).join(' ');
        const d2 = wordDiff(body, blk), miss = d2.filter(([a, b]) => a && !b), rep = d2.filter(([a, b]) => a && b && a.split(' ').length <= 4 && b.split(' ').length <= 4);
        if (miss.length + rep.length && miss.length + rep.length <= 4 && d2.filter(([a]) => a).length === miss.length + rep.length)
          { diff = rep.concat(miss.map(([a, , c]) => [a, '', c])); whole = true; }
      }
      if (lk) {
        usedLike.add(lk.r); const nk = numCheck(mk, lk.r);
        add({ ref: t.ref, field: 'Texto', expected: t.text, found: diffTxt(whole && diff.length <= lk.df.length ? diff : lk.df), status: 'DIFERENCIA', note: `Texto de la ${lk.r.pg === pg ? 'carta' : pgName(lk.r.pg)}: ${lk.r.s.trim().slice(0, 220)}${nk ? ' · ' + nk.txt : ''}`, pos: on(lk.r), at: off(lk.r) });
        continue;
      }
      if (m.cov < 0.5) add({ ref: t.ref, field: 'Texto', expected: t.text, found: '—', status: 'NO ENCONTRADO', note: 'No se encontró este texto en la carta ni en las páginas de texto cargadas' });
      else add({ ref: t.ref, field: 'Texto', expected: t.text, found: diff.length ? diff.map(([a, b, c]) => b ? `«${b}» en vez de «${a}»` : `falta «${a}»${c ? ` después de «${c}»` : ''}`).join(' · ') : 'falta: ' + m.gaps.join(' / '), status: 'DIFERENCIA', note: `Texto de la ${where}: ${src.slice(0, 220)}${nc ? ' · ' + nc.txt : ''}`, pos: on(m.best), at: off(m.best) });
    }
    if (elsewhere.length) add({ ref: elsewhere[0].ref, field: 'Texto en otra página', expected: elsewhere.map(t => t.text).join(' / '), found: '—', status: 'REVISAR', note: `${elsewhere.length} párrafo(s) del reporte no están en la carta, y la carta remite a otra página («${nextRef.s.trim()}»). Cargá esa página junto con la carta para compararlos.`, pos: on(nextRef), at: off(nextRef) });
    if (R.designDate) {
      const r = allRuns.find(x => /FECHADEDISE[ÑN]O/.test(x.t));
      const g = r && (r.s.match(/dise[ñn]o\s*:?\s*([A-Z]{3,10}\.?\s*\d{4})/i) || [])[1];
      add({ ref: 'Margen', field: 'Fecha de diseño', expected: R.designDate, found: g ? g.toUpperCase() : '—', status: g && tok(g) === tok(R.designDate) ? 'OK' : g ? 'DIFERENCIA' : 'NO ENCONTRADO', pos: on(r), at: off(r) });
    }
    // Tablas de codificación cargadas junto con la carta: coordenadas de cada fijo contra el reporte
    for (const t of side.tables || []) out.push(...compareReportTable(R, t, { also: fixesOf(side.tables) }));
    // Escala gráfica contra la grilla de la carta
    if (G && G.src === 'grilla') {
      const nm = runs.find(r => r.t === 'NM' && Math.abs(r.ang) < 3 && runs.some(q => q.t === '0' && Math.abs(q.y - r.y) <= 6 && r.x - q.x > 0 && r.x - q.x < 120));
      if (nm) {
        const row = runs.filter(r => /^\d{1,3}$/.test(r.t) && Math.abs(r.y - nm.y) <= 6 && r.x < nm.x && nm.x - r.x < 160).sort((a, b) => a.x - b.x);
        const z = row.findIndex(r => r.t === '0'), seq = z >= 0 ? row.slice(z) : [];
        const last = seq[seq.length - 1];
        if (seq.length >= 2 && seq.every((r, i) => !i || +r.t > +seq[i - 1].t)) {
          const bar = (last.x - seq[0].x) / +last.t, rel = bar / G.ptPerNM - 1;
          add({ ref: 'Escala', field: 'Escala gráfica vs grilla', expected: `${last.t} NM = ${(G.ptPerNM * +last.t).toFixed(0)} pt (según la grilla)`, found: `${last.t} NM = ${(bar * +last.t).toFixed(0)} pt`, status: Math.abs(rel) <= 0.1 ? 'OK' : 'REVISAR', note: Math.abs(rel) <= 0.1 ? '' : `La escala gráfica no coincide con los paralelos/meridianos rotulados (${(rel * 100).toFixed(0)} %). Medición aproximada: confirmar con la carta.`, pos: on(nm) });
        }
      }
    }
    // Rótulo sobre otro punto: con la grilla se sabe dónde va cada fijo; si su nombre está escrito lejos, está mal puesto
    for (const m of badLab.values()) {
      const nm = (m.d / G.ptPerNM).toFixed(1).replace('.', ',');
      add({ ref: m.f.ident, field: 'Rótulo sobre su punto', expected: `${m.f.ident} en ${m.f.coord.txt || 'su posición'}`, found: m.o ? `«${m.f.ident}» escrito junto a la posición de ${m.o.ident}` : `«${m.f.ident}» escrito a ${nm} NM`, status: 'DIFERENCIA',
        note: `El rótulo está a ${nm} NM de la posición que da el reporte` + (m.at ? ` · en el punto de ${m.f.ident} la carta dice «${m.at.ident}»` : ` · el punto de ${m.f.ident} no tiene rótulo`), pos: on(m.r) });
    }
    // Grilla LAT/LONG: paralelos y meridianos rotulados que ubican a los fijos donde dice el reporte
    {
      const gr = graticule(pg, fixesG);
      if (gr) {
        // junto al rótulo: a menos de 40 pt, o encima del símbolo con el bloque de coordenadas/altitud en el medio (hasta 65 pt arriba)
        const byLab = (r, p) => Math.hypot(r.x - p.x, r.y - p.y) < 40 || (p.y - r.y >= 0 && p.y - r.y <= 65 && Math.abs(p.x - r.x) <= 35);
        const near40 = R.fixes.filter(f => f.coord && runs.some(r => r.t === f.ident && byLab(r, gr(f.coord))));
        const conLab = R.fixes.filter(f => f.coord && runs.some(r => r.t === f.ident) && inPage(gr(f.coord)));
        add({ ref: 'Grilla', field: 'Grilla LAT/LONG', expected: 'fijos del reporte ubicados por la grilla junto a su rótulo', found: `${near40.length} de ${conLab.length} fijos rotulados`, status: near40.length >= 3 && near40.length >= conLab.length * 0.6 ? 'OK' : 'REVISAR', note: near40.length >= 3 ? 'Los rótulos de paralelos y meridianos son coherentes con las coordenadas del reporte (fijos en recuadros fuera de escala no cuentan)' : 'Los rótulos de la grilla no ubican a los fijos donde están dibujados: revisar los valores de paralelos/meridianos' });
      } else if (runs.some(r => /^\d{1,3}º$/.test(r.t) && Math.abs(r.ang) < 3) && runs.some(r => /^\d{1,2}'$/.test(r.t))) add({ ref: 'Grilla', field: 'Grilla LAT/LONG', expected: 'paralelos y meridianos rotulados', found: 'no se pudieron leer', status: 'REVISAR', note: 'Hay rótulos de grados y minutos pero no forman una grilla coherente con las coordenadas del reporte' });
    }
    // Flecha del norte magnético: valor de la DEC MAG (sin el año, que va en el encabezado)
    if (R.variation) {
      const arr = runs.filter(r => Math.abs(r.ang) >= 5 && /^\d{1,2}(?:[.,]\d)?º[EW]$/.test(r.t));
      const exp = R.variation.deg + 'º' + R.variation.dir, hit = arr.find(r => r.t === exp);
      add({ ref: 'DEC MAG', field: 'Flecha NM (DEC MAG)', expected: exp, found: hit ? hit.s : arr.length ? arr.map(r => r.s).join(', ') : '—', status: hit ? 'OK' : arr.length ? 'DIFERENCIA' : 'REVISAR', note: hit ? 'Se controla el valor del rótulo de la flecha; la orientación de la flecha se controla a ojo' : arr.length ? '' : 'No se encontró el rótulo inclinado de la flecha del norte magnético', pos: on(hit || arr[0]) });
    }
    // Nota de unidades de medida
    {
      const want = [['ALT, ELEV & HGT: FT', /ALT,?ELEV&HGT:FT/], ['DIST: NM', /DIST:NM/], ['BRG: MAG', /BRG:MAG/]];
      const got = want.map(([n, re]) => [n, runs.find(r => re.test(r.t))]);
      const miss = got.filter(g => !g[1]).map(g => g[0]);
      add({ ref: 'Unidades', field: 'Unidades de medida', expected: want.map(w => w[0]).join(' · '), found: miss.length === want.length ? '—' : miss.length ? 'falta: ' + miss.join(' · ') : 'completa', status: miss.length ? (miss.length === want.length ? 'NO ENCONTRADO' : 'DIFERENCIA') : 'OK', pos: on((got.find(g => g[1]) || [])[1]) });
    }
    // Círculo de 10 NM (IAC): rótulo «10 NM» + ARP o identificación de la radioayuda
    if (/^(ILS|LOC|VOR|NDB|RNP|RNAV|GLS|GNSS)/i.test(R.procBase || R.proc || '') && !/^(SID|STAR)/i.test(R.procBase || R.proc || '')) {
      const ring = runs.find(r => /^10NM/.test(r.t));
      const ids = ['ARP'].concat(R.fixes.filter(f => /NAVAID/i.test(f.cat || '')).map(f => f.ident));
      const ref = ring && (ids.find(id => ring.t.slice(4).includes(id)) || ids.find(id => runs.some(r => r !== ring && r.t === id && Math.hypot(r.x - ring.x, r.y - ring.y) < 40)));
      add({ ref: 'Círculo 10 NM', field: 'Rótulo del círculo de 10 NM', expected: '10 NM + ARP o ID de la radioayuda', found: ring ? ring.s + (ref && !ring.t.includes(ref) ? ' ' + ref : '') : '—', status: ring && ref ? 'OK' : ring ? 'REVISAR' : 'NO ENCONTRADO', note: ring && ref ? 'Se controla el rótulo; el dibujo del círculo se controla a ojo' : ring ? 'No se encontró ARP ni la identificación de la radioayuda junto al rótulo' : 'No se encontró el rótulo «10 NM» del círculo', pos: on(ring) });
    }
    if (!G) out.push(F({ ...base, ref: 'Georreferencia', field: 'Ubicación de cotas y tramos', expected: '≥ 4 fijos rotulados', found: 'no se pudo ajustar', status: 'REVISAR', note: 'Sin georreferencia las cotas se buscan por valor en toda la carta y los tramos por los rótulos de los fijos' }));
    out.forEach(f => { f.page = pg.num; });
    return out;
  }

  /* ---------- Reporte vs tabla de codificación ---------- */
  /* Reporte de diseño vs tabla ARINC 424.
     Siempre: fijos (en los dos) y coordenadas. Con opt.full (modo «Reporte vs tabla»), además:
     - transiciones y tramos: cada tramo del reporte (tipo y fijo de llegada) en la transición de la tabla que le corresponde, y al revés;
     - esperas: viraje, altitud, velocidad, distancia y rumbo contra la fila HM/HA/HF de la tabla;
     - altitudes: la restricción codificada no puede quedar por debajo de la mínima del reporte, y la altitud que el reporte manda
       a la carta (azul) tiene que estar codificada.
     opt.side: casillero de la tabla, para marcar las celdas con círculos. */
  const fixesOf = tables => new Set((tables || []).flatMap(t => t.rows.map(r => r.fix)).filter(Boolean));
  function compareReportTable(R, t, opt = {}) {
    const out = [], base = { kind: 'Reporte vs tabla', proc: t.proc }, sd = opt.side;
    const cells = (r, ...ks) => sd ? cellsOf(...ks.map(k => cellOf(r, k, sd))) : undefined;
    const lack = missingSheets(t); if (lack) out.push(F({ ...base, ...lack }));
    if (R.desig && R.desigIds) out.push(...titleCells(titleRows(t.titles, { src: 'el reporte', ids: R.desigIds }), sd).map(f => ({ ...f, ...base })));
    const seen = new Set();
    for (const r of t.rows) {
      if (!r.fix || seen.has(r.fix)) continue; seen.add(r.fix);
      const f = R.fixes.find(x => x.ident === r.fix);
      if (!f) { if (!/^RW\d/.test(r.fix)) out.push(F({ ...base, ref: r.fix, seq: r.seq, field: 'Fijo', expected: '—', found: r.fix, status: 'REVISAR', note: 'Está en la tabla y no en el reporte (NAVAID, Fix and Waypoint)', page: r.page, side: sd, cells: cells(r, 'fix') })); continue; }
      if (!f.coord || r.lat == null) continue;
      const d = Math.max(Math.abs(f.coord.lat - r.lat), Math.abs(f.coord.lon - r.lon)) * 3600;
      out.push(F({ ...base, ref: r.fix, seq: r.seq, field: 'Coordenadas (tabla)', expected: f.coord.txt, found: r.coordTxt, status: d <= 0.006 ? 'OK' : 'DIFERENCIA', note: d <= 0.006 ? '' : `Diferencia de ${d >= 60 ? (d / 60).toFixed(1) + "'" : d.toFixed(2) + '"'} · tabla pág. ${r.page}, secuencia ${r.seq}`, page: r.page, side: sd, cells: cells(r, 'coordTxt') }));
    }
    // opt.also: fijos de las otras tablas cargadas del procedimiento (si está en alguna, no falta)
    for (const f of R.fixes) if (!seen.has(f.ident) && !(opt.also && opt.also.has(f.ident)) && !/NAVAID/i.test(f.cat || '')) out.push(F({ ...base, ref: f.ident, field: 'Fijo', expected: f.ident, found: '—', status: 'REVISAR', note: 'Está en el reporte y no en la tabla' }));
    if (!opt.full) return out;

    const segs = segments(t.rows), isHold = pt => /^H[MAF]$/.test(pt || '');
    const fixSet = new Set(R.fixes.map(f => f.ident).concat(t.rows.map(r => r.fix).filter(Boolean)));
    // 1) transiciones y tramos
    const byTrans = new Map();
    for (const l of R.legs || []) { if (!byTrans.has(l.trans)) byTrans.set(l.trans, []); byTrans.get(l.trans).push(l); }
    const usedSeg = new Set(), holdNoRow = [];
    for (const [tr, legs] of byTrans) {
      const tos = new Set(legs.map(l => l.to).filter(x => fixSet.has(x)));
      // la transición de la tabla: la que empieza (STAR) o termina (SID) en el fijo que le da nombre; si no, la que más fijos comparte
      const score = sg => (sg[0].fix === tr || sg[sg.length - 1].fix === tr ? 1000 : 0) + sg.filter(r => tos.has(r.fix)).length - (usedSeg.has(sg) ? 0.5 : 0);
      const sg = segs.slice().sort((x, y) => score(y) - score(x))[0];
      if (!sg || score(sg) < 1) { out.push(F({ ...base, ref: 'Transición ' + tr, field: 'Transición', expected: tr, found: '—', status: 'NO ENCONTRADO', note: 'La transición del reporte no está en la tabla' })); continue; }
      usedSeg.add(sg);
      const name = `${tr} (Seq ${sg[0].seq}–${sg[sg.length - 1].seq})`;
      const matched = new Set();
      for (const l of legs) {
        const ref = `${tr} · ${l.from} → ${l.to}`;
        if (l.type === 'HM' || l.type === 'HA' || l.type === 'HF') {
          const hr = sg.find(r => isHold(r.pt) && r.fix === l.to) || t.rows.find(r => isHold(r.pt) && r.fix === l.to);
          if (hr) { matched.add(hr); out.push(F({ ...base, ref, seq: hr.seq, field: 'Path terminator', expected: l.type, found: hr.pt, status: hr.pt === l.type ? 'OK' : 'DIFERENCIA', page: hr.page, side: sd, cells: cells(hr, 'pt') })); }
          else holdNoRow.push(l.to);
          continue;
        }
        let r = fixSet.has(l.to) ? sg.find(x => x.fix === l.to && !isHold(x.pt) && !matched.has(x)) : sg.find(x => x.pt === l.type && !matched.has(x) && !fixSet.has(x.fix));
        if (!r) { const fr = sg.find(x => x.fix === l.from); out.push(F({ ...base, ref, field: 'Tramo', expected: `${l.type} hasta ${l.to}`, found: '—', status: 'NO ENCONTRADO', note: `El tramo del reporte no está en la transición ${name} de la tabla` + (fr ? ` (se marca ${l.from}, de donde sale)` : ''), page: fr && fr.page, side: sd, cells: fr ? cells(fr, 'fix') : undefined })); continue; }
        matched.add(r);
        out.push(F({ ...base, ref, seq: r.seq, field: 'Path terminator', expected: l.type, found: r.pt || '—', status: r.pt === l.type ? 'OK' : 'DIFERENCIA', note: r.pt === l.type ? '' : 'El tipo de tramo de la tabla no es el del reporte', page: r.page, side: sd, cells: cells(r, 'pt') }));
      }
      // filas de la tabla que el reporte no tiene (la primera, IF o inicio de la transición, no es un tramo)
      for (const r of sg.slice(1)) if (!matched.has(r) && !isHold(r.pt) && r.pt !== 'IF') out.push(F({ ...base, ref: `${tr} · ${rowRef(r)}`, seq: r.seq, field: 'Tramo', expected: '—', found: `${r.pt || '?'} hasta ${r.fix || '—'}`, status: 'REVISAR', note: 'Tramo de la tabla que no figura en el reporte para esta transición', page: r.page, side: sd, cells: cells(r, 'row') }));
    }
    if (byTrans.size) for (const sg of segs) if (!usedSeg.has(sg)) out.push(F({ ...base, ref: `Transición ${sg[0].fix} (Seq ${sg[0].seq}–${sg[sg.length - 1].seq})`, seq: sg[0].seq, field: 'Transición', expected: '—', found: sg.map(r => r.fix).filter(Boolean).join(' → '), status: 'REVISAR', note: 'Transición de la tabla que no figura en el reporte', page: sg[0].page, side: sd, cells: cells(sg[0], 'row') }));

    // 2) esperas
    const holdRows = t.rows.filter(r => isHold(r.pt));
    for (const h of R.holdings || []) {
      const r = holdRows.find(x => x.fix === h.ident);
      if (!r) { if (!holdNoRow.includes(h.ident)) holdNoRow.push(h.ident); continue; }
      const ref = 'Espera ' + h.ident, add = (field, exp, got, ok, col, note) => out.push(F({ ...base, ref, seq: r.seq, field, expected: exp, found: got || '—', status: ok ? 'OK' : 'DIFERENCIA', note: ok ? '' : note || '', page: r.page, side: sd, cells: cells(r, col) }));
      if (h.dir) add('Viraje', h.dir, r.turn, String(r.turn || '').toUpperCase().startsWith(h.dir), 'turn', 'El sentido de la espera no coincide: mirar para qué lado está dibujado el óvalo en la carta para saber cuál de los dos está mal');
      if (h.alt) { const v = (String(r.alt || '').replace(/\s+/g, '').match(/FL\d{2,3}|\d{3,5}/gi) || []).map(x => /^FL/i.test(x) ? +x.slice(2) * 100 : +x); add('Altitud de la espera', h.fl != null ? altLabel({ fl: h.fl }) : h.alt + ' ft', r.alt, v.includes(h.alt), 'alt'); }
      const ias = h.iasNote || h.ias;
      if (ias) { const v = (String(r.speed || '').match(/\d{3}/) || [])[0]; add('Velocidad de la espera', ias + ' KT', r.speed, +v === Math.round(ias), 'speed'); }
      if (h.legNM && /^\d/.test(r.dist || '')) add('Distancia de alejamiento', h.legNM + ' NM', r.dist, Math.abs(+r.dist - h.legNM) < 0.05, 'dist');
      if ((h.courses || []).length && /^\d{3}/.test(r.crsM || '')) add('Rumbo de la espera', h.courses.join(' / ') + 'º', r.crsM, h.courses.includes(r.crsM.slice(0, 3)), 'crsM', 'El rumbo de la tabla no es ninguno de los del reporte');
    }
    // una por fijo, con la fila del fijo marcada en la tabla: se ve dónde tendría que seguir la fila de la espera
    for (const hx of [...new Set(holdNoRow)]) { const rr = t.rows.filter(r => r.fix === hx), last = rr[rr.length - 1];
      out.push(F({ ...base, ref: 'Espera ' + hx, seq: last && last.seq, field: 'Espera en la tabla', expected: 'fila HM/HA/HF de ' + hx, found: rr.length ? `${hx} está en la tabla (${rr.map(r => r.pt || '—').join(', ')}) sin fila de espera` : `${hx} no está en la tabla`, status: 'REVISAR', page: last && last.page, side: sd, cells: rr.length ? cellsOf(...rr.slice(-2).map(r => cellOf(r, 'fix', sd))) : undefined, note: 'El reporte tiene esta espera y la tabla no la codifica (puede estar en otra tabla de esperas)' })); }

    // 3) altitudes de los fijos
    const ftOf = a => !a ? null : a.fl != null ? a.fl * 100 : a.ft;
    const done = new Set();
    for (const r of t.rows) {
      if (!r.fix || /^RW\d/.test(r.fix) || isHold(r.pt)) continue;
      const f = R.fixes.find(x => x.ident === r.fix); if (!f) continue;
      const raw = String(r.alt || '').replace(/\s+/g, '').toUpperCase(), vals = (raw.match(/FL\d{3}|\d{3,5}/g) || []).map(v => v.startsWith('FL') ? +v.slice(2) * 100 : +v);
      const k = r.fix + '|' + raw; if (done.has(k)) continue; done.add(k);
      if (vals.length && f.alt && !raw.startsWith('-')) {
        const low = Math.min(...vals), min = ftOf(f.alt);
        out.push(F({ ...base, ref: r.fix, seq: r.seq, field: 'ARINC vs altitud mínima', expected: '≥ ' + altLabel(f.alt), found: r.alt, status: low >= min ? 'OK' : 'DIFERENCIA', note: low >= min ? '' : `La tabla permite ${low} ft y el reporte da una mínima de ${min} ft`, page: r.page, side: sd, cells: cells(r, 'alt') }));
      }
      if (R.anyBlue && f.altBlue && f.alt) {
        const want = ftOf(f.alt), has = vals.includes(want);
        const altsOf = x => (String(x.alt || '').replace(/\s+/g, '').toUpperCase().match(/FL\d{3}|\d{3,5}/g) || []).map(v => v.startsWith('FL') ? +v.slice(2) * 100 : +v);
        // «-FL 160» o «+4000'»: el signo también manda (como máximo / como mínimo)
        const sg = (String(f.altTxt || '').trim().match(/^[+-]/) || [''])[0], sgT = (raw.match(/^[+-]/) || [''])[0];
        if (has && vals.length === 1 && sg && sg !== sgT)
          out.push(F({ ...base, ref: r.fix, seq: r.seq, field: 'Altitud para la carta (azul)', expected: sg + altLabel(f.alt), found: r.alt, status: 'DIFERENCIA', note: `El reporte la da ${sg === '-' ? 'como máximo («-»: a esa altitud o por debajo)' : 'como mínimo («+»: a esa altitud o por encima)'} y la tabla la codifica ${sgT === '+' ? 'como mínimo' : sgT === '-' ? 'como máximo' : 'exacta'}`, page: r.page, side: sd, cells: cells(r, 'alt') }));
        else if (!t.rows.some(x => x.fix === r.fix && altsOf(x).includes(want)))
          out.push(F({ ...base, ref: r.fix, seq: r.seq, field: 'Altitud para la carta (azul)', expected: altLabel(f.alt), found: r.alt || '—', status: 'REVISAR', note: vals.length ? 'El reporte manda esta altitud a la carta y la tabla codifica otra' : 'El reporte manda esta altitud a la carta (azul) y la tabla no la codifica', page: r.page, side: sd, cells: cells(r, 'alt') }));
        else if (has) out.push(F({ ...base, ref: r.fix, seq: r.seq, field: 'Altitud para la carta (azul)', expected: altLabel(f.alt), found: r.alt, status: 'OK', page: r.page, side: sd, cells: cells(r, 'alt') }));
      }
    }

    // 4) distancia de cada tramo, calculada con las coordenadas del REPORTE (la fuente del diseño). El curso no: lo manda la ARINC
    // (en un tramo que sale de un viraje no es el rumbo entre los dos fijos) y se controla dentro de la propia tabla (checkTable).
    // Así un error de la tabla se marca en su celda aunque la tabla sea coherente consigo misma
    // (coordenada y distancia copiadas juntas mal), y sirve para decidir quién tiene razón cuando carta y tabla no coinciden.
    const tolD = opt.tolDist != null ? opt.tolDist : DEFAULTS.tolDist;
    const cRep = new Map(R.fixes.filter(f => f.coord).map(f => [f.ident, f.coord])), doneL = new Set();
    for (const sg of segs) for (let i = 1; i < sg.length; i++) {
      const p = sg[i - 1], r = sg[i];
      if (isHold(r.pt) || !p.fix || !r.fix || p.fix === r.fix) continue;
      const a = cRep.get(p.fix), b = cRep.get(r.fix); if (!a || !b) continue;
      const g = inverse(a.lat, a.lon, b.lat, b.lon); if (g.nm < 0.05) continue;
      const ref = `${p.fix} → ${r.fix}`;
      if (/^\d/.test(r.dist || '') && Number.isFinite(+r.dist) && !doneL.has(ref + '|d|' + r.dist)) {
        doneL.add(ref + '|d|' + r.dist);
        const dd = Math.abs(g.nm - +r.dist);
        out.push(F({ ...base, ref, seq: r.seq, field: 'Distancia (NM)', expected: g.nm.toFixed(2) + ' (coord. del reporte)', found: r.dist, status: dd <= tolD ? 'OK' : dd <= tolD * 3 ? 'REVISAR' : 'DIFERENCIA', note: dd <= tolD ? '' : `Diferencia de ${dd.toFixed(2)} NM con la distancia entre las coordenadas del reporte`, page: r.page, side: sd, cells: cells(r, 'dist') }));
      }
    }
    return out;
  }

  /* ---------- Carta, reporte y tabla juntos: el reporte desempata ----------
     - Carta vs tabla en distancia: si el reporte coincide con la tabla, el error está en la carta; si no, en la tabla.
     - La consistencia interna de distancia se omite cuando el reporte ya controló esa celda (es la fuente). */
  // Qué archivo hay que corregir: 'carta', 'tabla' o 'ambos' (carta vs tabla sin desempate del reporte, o «definir cuál vale»).
  function whoOf(f) {
    if (f.fault) return f.fault;
    if (f.kind === 'Reporte vs tabla' || f.kind === 'Consistencia' || f.field === 'ARINC vs altitud mínima') return 'tabla';
    if (f.kind === 'Carta vs tabla') return 'ambos';
    if (f.kind === 'Obstáculos vs carta' || f.kind === NOTE_KIND) return 'carta';
    if (/definir cuál vale/.test(f.note || '')) return 'ambos';
    return 'carta';
  }
  function arbitrate(fs) {
    fs = onceTitles(fs);
    const rt = new Map(fs.filter(f => f.kind === 'Reporte vs tabla' && /^Distancia \(NM\)$/.test(f.field)).map(f => [f.ref + '|' + f.field, f]));
    const out = [], once = new Set();
    for (const f of fs) {
      // el mismo problema visto en dos comparaciones (hoja que falta, rótulo mal ubicado) va una sola vez
      if (f.field === 'Hojas de la tabla' || f.field === 'Rótulo sobre su punto') { const k = f.ref + '|' + f.field; if (once.has(k)) continue; once.add(k); }
      if (f.kind === 'Consistencia' && rt.has(f.ref + '|' + f.field)) continue;
      if (f.kind === 'Carta vs tabla' && f.field === 'Distancia (NM)' && f.status !== 'OK') {
        const g = rt.get(f.ref + '|Distancia (NM)');
        if (g) { const ok = g.status === 'OK'; out.push({ ...f, who: ok ? 'carta' : 'tabla', note: [f.note, ok ? 'El reporte coincide con la tabla: corregir la carta' : `El reporte tampoco coincide con la tabla (${g.expected}): revisar la tabla`].filter(Boolean).join(' · ') }); continue; }
      }
      // la diferencia puede ser del propio reporte: se ve con los dos filtros (carta y tabla) y dice dónde mirar
      const txt = f.kind === 'Obstáculos vs reporte' || f.field === 'Consistencia del reporte' || f.field === 'Curso del tramo (reporte)' || (f.status !== 'OK' && /^El reporte se contradice/.test(f.note || '')) ? 'reporte' : f.kind === 'Reporte vs tabla' && f.status !== 'OK' && ((/^Espera /.test(f.ref) && f.field === 'Viraje') || /^Tramo de la tabla que no figura/.test(f.note || '')) ? 'reporte o tabla' : null;
      out.push(txt ? { ...f, who: 'ambos', whoTxt: f.whoTxt || txt } : { ...f, who: whoOf(f) });
    }
    return out;
  }

  /* ---------- Obstáculos: XML (AIXM) y KMZ que exporta FPDAM ----------
     El XML trae la base del proyecto con la precisión vertical de cada obstáculo; el KMZ, el determinante de cada tramo. */
  const FT = 1 / 0.3048;
  const unXml = t => String(t || '').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d)).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&').trim();
  // Lector por partes: el archivo del proyecto pasa los 100 MB y solo interesan los VerticalStructure. push(texto) las veces que haga falta y end().
  function obstacleXmlReader() {
    const OPEN = /<(?:([\w.-]+):)?VerticalStructure[\s>]/g, db = [];
    let buf = '', skipped = 0, total = 0;
    const tag = (b, k) => b.match(new RegExp('<(?:[\\w.-]+:)?' + k + '\\b([^>]*)>([^<]*)<'));
    const ft = m => { if (!m || m[2].trim() === '' || !isFinite(+m[2])) return null; const u = (m[1].match(/uom="(\w+)"/) || [])[1] || 'FT'; return u === 'M' ? +m[2] * FT : u === 'FT' ? +m[2] : null; };
    const block = b => {
      total++;
      const name = unXml((tag(b, 'name') || [])[2]), P = b.match(/<(?:[\w.-]+:)?VerticalStructurePart[\s>][\s\S]*?<\/(?:[\w.-]+:)?VerticalStructurePart>/g) || [b];
      let ok = false;
      for (const q of P) {
        const pos = (tag(q, 'pos') || [])[2], n = pos ? pos.trim().split(/\s+/).map(Number) : [], el = ft(tag(q, 'elevation'));
        if (n.length < 2 || n.some(v => !isFinite(v)) || el == null) continue;
        const swap = /CRS:?84/i.test((q.match(/srsName="([^"]*)"/) || [])[1] || ''); // CRS84: longitud primero
        db.push({ name: name || unXml((tag(q, 'designator') || [])[2]), lat: swap ? n[1] : n[0], lon: swap ? n[0] : n[1], ft: el, acc: ft(tag(q, 'verticalAccuracy')) || 0 }); ok = true;
      }
      if (!ok) skipped++;
    };
    return {
      push(t) {
        buf += t; let at = 0;
        for (;;) {
          OPEN.lastIndex = at; const m = OPEN.exec(buf);
          if (!m) { buf = buf.slice(Math.max(at, buf.length - 80)); return; }
          const close = `</${m[1] ? m[1] + ':' : ''}VerticalStructure>`, e = buf.indexOf(close, m.index);
          if (e < 0) { buf = buf.slice(m.index); return; }
          block(buf.slice(m.index, e)); at = e + close.length;
        }
      },
      end() { buf = ''; return { kind: 'xml', db, total, skipped }; }
    };
  }
  function parseObstacleKml(text) {
    const db = [], ctrl = [], path = [], RE = /<(\/?)(Folder|Document|Placemark)\b[^>]*>|<name>([\s\S]*?)<\/name>/g;
    // áreas de protección: las trae la carpeta «Protection Areas» de cada tramo, antes o después del determinante
    const areas = [];
    let m, pm = -1, named = [];
    while ((m = RE.exec(text))) {
      if (m[3] != null) { if (pm < 0 && path.length && !named[path.length - 1]) { path[path.length - 1] = unXml(m[3]); named[path.length - 1] = true; } continue; }
      if (m[2] === 'Placemark') {
        if (!m[1]) { pm = m.index; continue; }
        const b = text.slice(pm, m.index); pm = -1;
        if (/^Protection Areas?$/i.test(path[path.length - 1] || '')) {
          for (const q of b.matchAll(/<outerBoundaryIs>[\s\S]*?<coordinates>([^<]*)</g)) { const P = q[1].trim().split(/\s+/).map(x => x.split(',').map(Number)).filter(x => isFinite(x[0]) && isFinite(x[1])); if (P.length > 2 && areas[path.length - 2]) areas[path.length - 2].push(P); }
          continue;
        }
        const c = b.match(/<Point\b[\s\S]*?<coordinates>\s*(-?[\d.]+)\s*,\s*(-?[\d.]+)(?:\s*,\s*(-?[\d.]+))?/); if (!c) continue;
        const isC = /controlling obstacle/i.test(path[path.length - 1] || ''), isDb = !isC && path.some(x => /^(Obstacles?|Obst[aá]culos)$/i.test(x)); if (!isDb && !isC) continue; // la base: «Obstacles», con una subcarpeta por obstáculo
        const desc = unXml((b.match(/<description>([\s\S]*?)<\/description>/) || [])[1]).replace(/<[^>]+>/g, ' '), dft = desc.match(/(-?\d+(?:\.\d+)?)\s*ft\b/i);
        // la altitud del punto sirve solo si es absoluta (sobre el nivel del mar); si no, la que dice la descripción, redondeada al pie
        const abs = /<altitudeMode>\s*absolute/.test(b) && c[3] != null, ft = abs ? +c[3] * FT : dft ? +dft[1] : null;
        const o = { name: unXml((b.match(/<name>([\s\S]*?)<\/name>/) || [])[1]), lat: +c[2], lon: +c[1], ft, rough: !abs, terrain: /^\s*(terrain|DTM)/i.test(desc) };
        if (ft == null) continue;
        if (isDb) db.push({ ...o, name: o.name.replace(/\s+(OTHER|NATURAL HIGHPOINT|ANTENNA|BUILDING|TOWER|TREE|POLE|STACK)$/i, ''), acc: null });
        else {
          const P = path.slice(0, -1).filter(x => x && !/controlling obstacle/i.test(x)), ph = P.findIndex(x => /^(Initial|Intermediate|Final|Missed Approach|Holding|Departure|En-?route|Arrival)\s*$/i.test(x) && !/^Arrival$/i.test(x));
          ctrl.push({ ...o, proc: P.find(x => /RWY/i.test(x)) || P[0] || '', msa: P.some(x => /^MSA/i.test(x)), phase: ph >= 0 ? P[ph].toUpperCase() : '', leg: P[P.length - 1] || '', area: areas[path.map(x => !!x && !/controlling obstacle/i.test(x)).lastIndexOf(true)] || [] });
        }
      } else if (m[1]) { path.pop(); areas.length = path.length; named = named.slice(0, path.length); } else { path.push(''); areas[path.length - 1] = []; named[path.length - 1] = false; }
    }
    return { kind: 'kmz', db, ctrl, total: db.length, skipped: 0 };
  }
  // Junta los archivos cargados: la base sale del XML si está (tiene la precisión); si no, del KMZ
  function mergeObstacles(list) {
    const x = list.filter(d => d.kind === 'xml' && d.db.length), k = list.filter(d => d.kind === 'kmz'), uniq = l => [...new Map(l.map(o => [[o.name, o.lat.toFixed(6), o.lon.toFixed(6), o.ft.toFixed(1)].join('|'), o])).values()];
    const src = x.length ? x : k;
    return { exact: x.length > 0, src: x.length ? 'XML' : 'KMZ', db: uniq(src.flatMap(d => d.db)), ctrl: k.flatMap(d => d.ctrl), skipped: src.reduce((s, d) => s + (d.skipped || 0), 0) };
  }
  const obKey = v => String(v || '').replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  const mBetween = (a, b) => inverse(a.lat, a.lon, b.lat, b.lon).nm * 1852;
  const nearBox = (l, c, d) => l.filter(o => Math.abs(o.lat - c.lat) < d && Math.abs(o.lon - c.lon) < d * 1.6);
  // elevaciones que puede publicar el reporte: con el XML, elevación + precisión; con el KMZ no se sabe la precisión (0, 0,5 o 1 m)
  const obElevs = o => o.acc != null ? [o.ft + o.acc] : [o.ft, o.ft + 0.5 * FT, o.ft + FT];
  const f2 = v => v.toFixed(2).replace('.', ','), obTxt = o => o.acc != null ? (o.acc ? `${f2(o.ft)} + ${f2(o.acc)} = ${f2(o.ft + o.acc)} ft` : f2(o.ft) + ' ft') : `${f2(o.ft)} ft (sin la precisión)`;
  const TOL_OB_M = 3, TOL_OB_FT = 0.1;
  // Metros entre un punto y el área de protección del tramo (0 si está dentro de alguno de sus polígonos; null si el KMZ no la trae)
  function mOutside(c, area) {
    if (!area || !area.length) return null;
    const kx = 111320 * Math.cos(c.lat * DEG), ky = 110950; let best = Infinity;
    for (const P of area) {
      let ins = false;
      for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
        const ax = (P[j][0] - c.lon) * kx, ay = (P[j][1] - c.lat) * ky, bx = (P[i][0] - c.lon) * kx, by = (P[i][1] - c.lat) * ky, dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy;
        if ((ay > 0) !== (by > 0) && 0 < ax - ay * dx / dy) ins = !ins;
        const t = L ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / L)) : 0; best = Math.min(best, Math.hypot(ax + t * dx, ay + t * dy));
      }
      if (ins) return 0;
    }
    return best;
  }
  const FUERA_M = 500; // margen por la precisión horizontal de los obstáculos del borde
  function compareReportObstacles(R, O) {
    const out = [], base = { kind: 'Obstáculos vs reporte', proc: R.proc }, add = f => out.push(F({ ...base, ...f }));
    const rows = R.obstacles.filter(o => o.coord && o.elev != null), seen = new Set();
    if (O.db.length) for (const ob of rows) {
      const k = [obKey(ob.obst), ob.elev, ob.coord.lat.toFixed(4), ob.coord.lon.toFixed(4)].join('|'); if (ob.dtm || seen.has(k)) continue; seen.add(k);
      const ref = `Obstáculo ${String(ob.obst || '').replace(/\s+/g, ' ')}`.trim(), note0 = `${ob.seg} · ${ftTxt(ob.elev)}`;
      const byD = l => l.map(o => ({ o, d: mBetween(o, ob.coord) })).sort((a, b) => a.d - b.d);
      const same = byD(O.db.filter(o => obKey(o.name) === obKey(ob.obst)))[0], close = byD(nearBox(O.db, ob.coord, 0.002)).filter(x => x.d <= TOL_OB_M);
      const fits = x => obElevs(x.o).some(v => Math.abs(v - ob.elev) <= TOL_OB_FT + (x.o.rough ? 0.5 : 0));
      let hit = same && same.d <= TOL_OB_M ? same : null, renamed = false;
      if (!hit && close.length) { hit = close.find(fits) || close[0]; renamed = true; }
      if (!hit && same && same.d <= 1852 * 2) {
        add({ ref, field: 'Posición del obstáculo', expected: fmtChartCoord(same.o, 2), found: ob.coord.txt || fmtChartCoord(ob.coord, 2), status: 'DIFERENCIA', note: `${note0} · el reporte lo ubica a ${Math.round(same.d)} m de donde está en la base` });
        hit = same;
      } else if (!hit) { add({ ref, field: 'Obstáculo en la base', expected: 'en la base de obstáculos', found: '—', status: O.skipped ? 'REVISAR' : 'NO ENCONTRADO', note: `${note0} · no hay un obstáculo con ese número ni a menos de ${TOL_OB_M} m de esa posición en el ${O.src}` + (O.skipped ? ` · ${O.skipped} obstáculos del XML son áreas o no tienen elevación y no se leyeron: puede ser uno de esos` : '') }); continue; }
      else add({ ref, field: 'Posición del obstáculo', expected: fmtChartCoord(hit.o, 2), found: ob.coord.txt || fmtChartCoord(ob.coord, 2), status: renamed ? 'REVISAR' : 'OK', note: `${note0} · a ${hit.d.toFixed(1)} m` + (renamed ? ` · en esa posición la base tiene el «${hit.o.name}», no el «${String(ob.obst || '—').replace(/\s+/g, ' ')}»` : '') });
      const ok = fits(hit), bare = !ok && Math.abs(hit.o.ft - ob.elev) <= TOL_OB_FT;
      add({ ref, field: 'Elevación del obstáculo', expected: obTxt(hit.o), found: f2(ob.elev) + ' ft', status: ok ? 'OK' : bare ? 'REVISAR' : 'DIFERENCIA', note: ok ? (O.exact ? 'Elevación + precisión vertical del obstáculo' : 'Coincide sumando 0, 0,5 o 1 m de precisión; con el XML el control es exacto') : bare ? 'El reporte tiene la elevación sin sumar la precisión vertical' : `Diferencia de ${f2(ob.elev - obElevs(hit.o)[0])} ft · ${ob.seg}` });
    }
    // determinantes de cada tramo según el KMZ
    const baro = isBaro, nrm = t => tok(String(t || '').replace(/[_\s-]*(BARO\s*-?\s*VNAV|copy\d*|clone\d*).*$/i, '')), all = O.ctrl.filter(c => !c.msa);
    if (all.length) {
      // el KMZ es de este procedimiento si no es de otra pista y coincide el nombre o los fijos de los tramos (hay reportes que solo dicen «RNP»)
      const want = nrm(R.procBase || R.proc), rwOf = t => (String(t || '').toUpperCase().match(/(?:RWY|RW)\s*(\d{2}[LCR]?)/) || [])[1], ids = new Set(R.fixes.map(f => f.ident));
      const rwy = rwOf(R.procBase) || rwOf([...ids].filter(x => /^RW\d{2}[LCR]?$/.test(x)).slice(0, 1).join('')), own = new Map();
      for (const pr of new Set(all.map(c => c.proc))) {
        const p = nrm(pr), w = rwOf(pr), fx = [...new Set(all.filter(c => c.proc === pr).flatMap(c => c.leg.replace(/^Holding\s+/i, '').toUpperCase().split(/\s*-\s*/)))].filter(x => /^[A-Z][A-Z0-9]{2,5}$/.test(x)), hits = fx.filter(x => ids.has(x)).length;
        own.set(pr, !(rwy && w && rwy !== w) && ((!!w && !!p && !!want && (p === want || want.includes(p))) || (fx.length > 0 && hits >= fx.length / 2)));
      }
      const mine = all.filter(c => own.get(c.proc));
      if (!mine.length) add({ ref: 'Obstáculos determinantes', field: 'Procedimiento del KMZ', expected: R.proc || '—', found: [...new Set(all.map(c => c.proc))].join(', '), status: 'REVISAR', note: 'El KMZ parece de otro procedimiento (otra pista u otros fijos): no se comparan los determinantes de cada tramo' });
      const phaseOf = o => o.leg === 'HM' || /^HOLDING/.test(o.name) ? 'HOLDING' : o.name === 'VSS' ? 'FINAL' : o.name;
      const twoV = rows.some(o => baro(o.variant)) && rows.some(o => !baro(o.variant));
      for (const v of [false, true]) {
        const K = mine.filter(c => baro(c.proc) === v); if (!K.length) continue;
        const L = rows.filter(o => !twoV || baro(o.variant) === v), tag = twoV ? (v ? ' (Baro VNAV)' : ' (LNAV)') : '', used = new Set(), done = new Set(), told = new Set();
        if (!twoV && rows.some(o => o.variant) && !rows.some(o => baro(o.variant) === v)) { add({ ref: 'Obstáculos determinantes', field: 'Tabla del reporte', expected: v ? 'tabla Baro VNAV' : 'tabla LNAV', found: '—', status: 'REVISAR', note: 'El KMZ tiene esta variante y en el reporte no se encontró su tabla de obstáculos' }); continue; }
        for (const c of K) {
          const at = L.filter(o => mBetween(o.coord, c) <= TOL_OB_M), ph = at.filter(o => !c.phase || !phaseOf(o) || phaseOf(o) === c.phase || !/^(INITIAL|INTERMEDIATE|FINAL|MISSED APPROACH|HOLDING)$/.test(phaseOf(o)));
          at.forEach(o => used.add(o));
          const key = c.leg + '|' + c.lat + c.lon; if (done.has(key)) continue; done.add(key);
          // en la base, el mismo punto con la misma elevación: da el nombre y (con el XML) la precisión que suma el reporte
          const o0 = nearBox(O.db, c, 0.001).map(o => ({ o, d: mBetween(o, c) + Math.abs(o.ft - c.ft) })).filter(x => x.d <= TOL_OB_M).sort((a, b) => a.d - b.d)[0], bo = o0 && o0.o;
          const nm = bo ? bo.name : c.terrain ? 'terreno (DTM)' : 'obstáculo', ex = !!bo && bo.acc != null, want = ex ? [c.ft + bo.acc] : c.terrain ? [c.ft] : [c.ft, c.ft + 0.5 * FT, c.ft + FT];
          const r = ph[0] || at[0], el = r && want.some(x => Math.abs(x - r.elev) <= TOL_OB_FT + (c.rough ? 0.5 : 0));
          // el determinante de un tramo está dentro de su área de protección: si no, el KMZ le puso el de otro lado (no es el reporte el que está mal)
          const off = mOutside(c, c.area);
          if (off > FUERA_M) {
            const of = L.filter(o => o.legRef && (`${o.legRef.from}-${o.legRef.to}` === c.leg.toUpperCase().replace(/\s+/g, '') || `CF ${o.legRef.to}` === c.leg.toUpperCase())), rs = [...new Map(of.map(o => [o.obst + '|' + o.elev, o])).values()];
            const inA = rs.length > 0 && rs.every(o => mOutside(o.coord, c.area) <= FUERA_M);
            if (inA) of.forEach(o => told.add(o));
            add({ ref: `Determinante ${c.leg}${tag}`, field: 'Obstáculo determinante', expected: `KMZ: ${nm} · ${f2(want[0])} ft`, found: rs.length ? `reporte: ${rs.map(o => `${String(o.obst || '—').replace(/\s+/g, ' ')} · ${f2(o.elev)} ft`).join(' / ')}` : '—', status: 'DIFERENCIA', whoTxt: inA ? 'KMZ' : rs.length ? 'KMZ y reporte' : 'KMZ',
              note: `El determinante del KMZ (${fmtChartCoord(c, 2)}) está a ${(off / 1000).toFixed(1).replace('.', ',')} km del área de protección que el mismo KMZ dibuja para ${c.leg}: no puede ser el de este tramo.` + (inA ? ' El del reporte sí está dentro del área.' : rs.length ? ' El del reporte tampoco está dentro del área.' : ' El reporte no trae el determinante de este tramo.') });
            continue;
          }
          add({ ref: `Determinante ${/^Holding/i.test(c.leg) ? c.leg.replace(/^Holding/i, 'espera') : c.leg}${tag}`, field: 'Obstáculo determinante', expected: `${nm} · ${f2(want[0])} ft${ex || c.terrain ? '' : ' (sin la precisión)'}`, found: r ? `${String(r.obst || '—').replace(/\s+/g, ' ')} · ${f2(r.elev)} ft` : 'no está en la tabla del reporte', status: !r ? 'NO ENCONTRADO' : !el ? 'DIFERENCIA' : ph.length ? 'OK' : 'REVISAR',
            note: !r ? `El KMZ da este obstáculo como determinante (${fmtChartCoord(c, 2)}). El reporte puede ser de otra versión del diseño` : !el ? 'Misma posición, distinta elevación' : ph.length ? '' : `En el reporte figura en ${[...new Set(at.map(o => o.seg))].join(', ')} y en el KMZ en ${c.phase}` });
        }
        const extra = L.filter(o => !used.has(o) && !told.has(o)), tx = o => `${String(o.obst || '').replace(/\s+/g, ' ')} (${o.seg}, ${f2(o.elev)} ft)`;
        if (extra.length) add({ ref: `Obstáculos determinantes${tag}`, field: 'Obstáculo determinante', expected: 'solo los del KMZ', found: extra.slice(0, 6).map(tx).join(' · ') + (extra.length > 6 ? ` y ${extra.length - 6} más` : ''), status: 'REVISAR', note: `${extra.length === 1 ? 'Está' : 'Están'} en la tabla de determinantes del reporte y no en el KMZ` });
      }
    }
    return out;
  }
  // Cotas de la carta contra la base: el valor tiene que ser el de un obstáculo dibujado junto al rótulo
  function compareChartObstacles(R, pg, O) {
    const out = [], base = { kind: 'Obstáculos vs carta', proc: R.proc, page: pg.num }, add = f => out.push(F({ ...base, ...f }));
    if (!O.db.length) return out;
    const G = georef(pg, R.fixes);
    if (!G) { add({ ref: 'Georreferencia', field: 'Cota contra la base', expected: 'carta ubicada por la grilla o los fijos', found: 'no se pudo ubicar', status: 'REVISAR', note: 'Sin eso no se sabe qué obstáculo es cada cota' }); return out; }
    // solo la planta: entre los rótulos de la grilla (el perfil, los mínimos y el encabezado también tienen altitudes)
    const g = pg.runs.filter(r => Math.abs(r.ang) < 3 && /^\d{2}'$/.test(r.t) && r.h < 4.5), fx = pg.runs.filter(r => (G.ids || []).includes(r.t));
    const ref = g.length >= 3 ? g : fx, pad = g.length >= 3 ? 0 : 60, X = ref.map(r => r.x), Y = ref.map(r => r.y); if (!ref.length) return out;
    const box = { x0: Math.min(...X) - pad, x1: Math.max(...X) + pad, y0: Math.min(...Y) - pad, y1: Math.max(...Y) + pad };
    // sin grilla la carta se ubica por los rótulos de los fijos, con un error de 10 a 25 pt: no alcanza para afirmar que una cota está mal
    const rough = G.src === 'fijos' && G.err > 3, ap = rough ? ' · posición aproximada: la grilla de la carta no se pudo leer' : '';
    const names = pg.runs.filter(r => R.fixes.some(f => f.ident === r.t)), rnd = v => [roundUp5(v), Math.ceil(v - 1e-6)];
    // el terreno (DTM) no está en la base del XML: se toma del reporte y de los determinantes del KMZ
    const dtm = R.obstacles.filter(o => o.dtm && o.coord && o.elev != null).map(o => ({ name: 'terreno (DTM) del reporte', lat: o.coord.lat, lon: o.coord.lon, ft: o.elev, acc: 0 })).concat(O.ctrl.filter(c => c.terrain).map(c => ({ ...c, name: 'terreno (DTM) del KMZ', acc: 0 })));
    const D = O.db.concat(dtm).map(o => ({ o, q: G(o) })).filter(d => d.q.x > box.x0 - 40 && d.q.x < box.x1 + 40 && d.q.y > box.y0 - 40 && d.q.y < box.y1 + 40);
    const { frame, insets, under } = mapFrame(pg, G, R.fixes);
    // determinantes del KMZ que la carta no puede mostrar: fuera del mapa a escala o tapados por el recuadro de un fijo fuera de escala
    {
      const K = O.ctrl.filter(c => !c.msa && !c.terrain && !(mOutside(c, c.area) > FUERA_M)), lg = c => c.leg.replace(/^(CF|Holding)\s+/i, '').toUpperCase().split(/\s*-\s*/), own = K.filter(c => lg(c).every(x => R.fixes.some(f => f.ident === x)) && !(isBaro(c.proc) && K.some(k => !isBaro(k.proc))));
      const no = new Map();
      for (const c of own) {
        const p = G(c), b = under(p), of = frame && !inRect(frame, p); if (!b && !of) continue;
        const k = c.lat + '|' + c.lon, bo = nearBox(O.db, c, 0.001).map(o => ({ o, d: mBetween(o, c) + Math.abs(o.ft - c.ft) })).filter(x => x.d <= TOL_OB_M).sort((x, y) => x.d - y.d)[0];
        if (!no.has(k)) no.set(k, { nm: bo ? bo.o.name : 'obstáculo', ft: c.ft + (bo && bo.o.acc || 0), why: b && !of ? 'bajo ' + insetName(b) : 'fuera del marco del mapa', legs: new Set() });
        no.get(k).legs.add(c.leg);
      }
      if (no.size) add({ ref: 'Determinantes que la carta no muestra', field: 'Determinante del KMZ en la carta', expected: 'no se aprecian en la carta', found: [...no.values()].map(d => `${d.nm} · ${f2(d.ft)} ft`).join(' / ') + (O.exact ? '' : ' (sin la precisión)'), status: 'OK', note: [...no.values()].map(d => `${d.nm} (${[...d.legs].join(', ')}): ${d.why}`).join(' · ') + '. Se controlan contra el reporte y la base, no contra la carta' });
    }
    const marks = elevMarks(pg), byPeak = marks.some(r => r.peak);
    for (const r of marks) {
      if (r.alt && !(R.highest && R.highest.label === +r.t.slice(0, -1))) continue;
      if (!/^\d{2,4}'$/.test(r.t) || Math.abs(r.ang) >= 3 || !(r.peak || (r.h >= 4.55 && r.h <= 6.3))) continue;
      if (r.x < box.x0 || r.x > box.x1 || r.y < box.y0 || r.y > box.y1) continue;
      const v = +r.t.slice(0, -1);
      // altitudes: debajo del nombre de un fijo, o redondas de 100 pies
      if (names.some(n => Math.abs(n.x - r.x) <= 14 && r.y - n.y > 0 && r.y - n.y <= 14) || (v % 100 === 0 && !D.some(d => Math.hypot(d.q.x - r.x, d.q.y - r.y) <= 14 && obElevs(d.o).some(e => roundUp5(e) === v)))) continue;
      const top = R.highest && R.highest.label === v, lim = rough ? 30 : top ? 35 : 14;
      const near = D.map(d => ({ ...d, k: Math.hypot(d.q.x - r.x, d.q.y - r.y) })).filter(d => d.k <= 35).sort((a, b) => a.k - b.k);
      const eq = near.filter(d => obElevs(d.o).some(e => (top ? rnd(e) : [roundUp5(e)]).includes(v))), pos = { x: r.x, y: r.y }, nmOf = d => (d.k / G.ptPerNM).toFixed(1).replace('.', ',');
      const c = { ref: `Obstáculo ${v}'`, field: 'Cota contra la base', found: r.s, pos };
      // cota dibujada adentro de un recuadro: ahí la posición no está a escala; se compara el valor con los determinantes de los tramos de sus fijos
      const ins = insets.find(b => b.real && inRect(b, r));
      if (ins) {
        const L = R.obstacles.filter(o => o.legRef && o.elev != null && [o.legRef.from, o.legRef.to].some(x => ins.ids.includes(x))).map(o => ({ n: `${o.obst || ''} (${o.legRef.from}-${o.legRef.to}) en el reporte`, e: [o.elev] }))
          .concat(O.ctrl.filter(k => !k.msa && k.leg.toUpperCase().split(/[\s-]+/).some(x => ins.ids.includes(x))).map(k => ({ n: `${k.leg} en el KMZ`, e: obElevs({ ...k, acc: k.terrain ? 0 : null }) })));
        const h = L.find(o => o.e.some(x => (top ? rnd(x) : [roundUp5(x)]).includes(v)));
        add({ ...c, expected: h ? v + "'" : L.length ? 'un determinante de los tramos de ' + ins.ids.join(', ') : 'sin posición a escala', status: h ? 'OK' : 'REVISAR', note: `Dentro de ${insetName(ins)} la posición no está a escala: se compara el valor, no el lugar` + (h ? ` · ${h.n}`.replace(/\s+/g, ' ') : ` · ningún determinante de esos tramos mide ${v}'`) });
        continue;
      }
      if (eq.length && eq[0].k <= lim) add({ ...c, expected: v + "'", status: 'OK', note: `${eq[0].o.name} · ${obTxt(eq[0].o)}` + (O.exact ? '' : ' · redondeo aproximado: el KMZ no trae la precisión') + ap });
      // sin pico no es un obstáculo: es un punto de terreno, que no está en la base; se busca entre los DTM del reporte
      else if (byPeak && !r.peak) {
        const t = R.obstacles.find(o => o.dtm && o.elev != null && roundUp5(o.elev) === v);
        add({ ...c, expected: t ? v + "'" : 'un punto de terreno (DTM) del reporte', status: t ? 'OK' : 'REVISAR', note: 'La cota no lleva pico: es un punto de terreno, que no está en la base de obstáculos' + (t ? ` · DTM del reporte: ${ftTxt(t.elev)}` : ` · ningún DTM del reporte mide ${v}'` + (eq.length ? `; el obstáculo ${eq[0].o.name} de la base mide eso, a ${nmOf(eq[0])} NM` : '')) + ap });
      }
      else if (eq.length) add({ ...c, expected: `${v}' (${eq[0].o.name})`, status: 'REVISAR', note: `Ese obstáculo está a ${nmOf(eq[0])} NM del rótulo: verificar que la cota esté junto a su símbolo` + ap });
      else {
        // casi el mismo valor (redondeo o tipeo): error. Otro valor puede ser un punto de terreno, que no está en la base: a revisar
        const val = d => obElevs(d.o).map(roundUp5).sort((a, b) => Math.abs(a - v) - Math.abs(b - v))[0], in14 = near.filter(d => d.k <= 14);
        const cl = in14.filter(d => Math.abs(val(d) - v) <= 2).sort((a, b) => Math.abs(val(a) - v) - Math.abs(val(b) - v))[0], hi = cl || in14.sort((a, b) => b.o.ft - a.o.ft)[0];
        add({ ...c, expected: hi ? `${val(hi)}' (${hi.o.name})` : 'un obstáculo de la base', status: cl && !rough ? 'DIFERENCIA' : 'REVISAR', note: (cl ? `En la base, ${cl.o.name}: ${obTxt(cl.o)}` : `Ningún obstáculo de la base cerca de la cota mide ${v}'${hi ? ` (el más alto es ${hi.o.name}: ${obTxt(hi.o)})` : ''}${r.peak ? '. Lleva pico, así que es un obstáculo: ver si es de otra versión del diseño' : '. Puede ser un punto de terreno (DTM), que no está en la base'}`) + ap });
      }
    }
    return out;
  }

  // Todo el control de obstáculos. prev: hallazgos ya hechos (la misma cota marcada por reporte–carta no se repite: se agrega a su nota)
  function compareObstacles(R, pg, O, prev = []) {
    const out = compareReportObstacles(R, O);
    // cota que no está en el reporte pero es el determinante de un tramo en el KMZ: el que está incompleto es el reporte, no hay que borrarla
    for (const x of prev) if (x.extra != null && x.status === 'REVISAR') {
      const legs = [...new Set(O.ctrl.filter(k => !k.msa && !(mOutside(k, k.area) > FUERA_M) && (k.terrain ? [k.ft] : obElevs(nearBox(O.db, k, 0.001).find(o => mBetween(o, k) <= TOL_OB_M && Math.abs(o.ft - k.ft) < 1) || { ...k, acc: null })).some(e => roundUp5(e) === x.extra)).map(k => k.leg))];
      if (legs.length) { x.note = `Es el determinante de ${legs.join(', ')} en el KMZ y falta en el reporte: no borrarla; corregir el reporte`; x.who = 'ambos'; x.whoTxt = 'reporte'; }
    }
    for (const f of pg ? compareChartObstacles(R, pg, O) : []) {
      const p = f.status !== 'OK' && f.pos && prev.find(x => x.field === 'Cota en la carta' && x.status !== 'OK' && x.pos && Math.hypot(x.pos.x - f.pos.x, x.pos.y - f.pos.y) < 3);
      if (p) p.note = [p.note, 'Base de obstáculos: ' + f.note].filter(Boolean).join(' · '); else out.push(f);
    }
    return out;
  }

  /* ---------- Reporte vs reporte ---------- */
  function compareReports(A, B) {
    const out = [], base = { kind: 'Reporte vs reporte', proc: A.proc || B.proc };
    const add = (ref, field, a, b, note) => { const sa = a == null || a === '' ? '—' : String(a), sb = b == null || b === '' ? '—' : String(b); out.push(F({ ...base, ref, field, expected: sa, found: sb, status: sa === sb ? 'OK' : sa === '—' || sb === '—' ? 'NO ENCONTRADO' : 'DIFERENCIA', note: note || (sa === '—' ? 'Solo en B' : sb === '—' ? 'Solo en A' : '') })); };
    const altS = a => a ? altStr(a) : null, cS = c => c ? c.txt : null;
    add('Identificación', 'Procedimiento', A.procBase, B.procBase);
    add('Identificación', 'Designadores', A.desig, B.desig);
    add('Identificación', 'Nombre del AD', A.adName, B.adName);
    add('Identificación', 'Indicador OACI', A.icao, B.icao);
    add('Identificación', 'Clasificación', A.classif, B.classif);
    add('Identificación', 'Nuevo / revisado', A.newRev, B.newRev);
    add('Identificación', 'Fecha efectiva pedida', A.effDate, B.effDate);
    add('Aeródromo', 'ARP', cS(A.arp), cS(B.arp));
    add('Aeródromo', 'Elevación (ft, carta)', A.adElev && A.adElev.ft, B.adElev && B.adElev.ft);
    add('Variación', 'Valor y año', A.variation && `${A.variation.deg}°${A.variation.dir} ${A.variation.year}`, B.variation && `${B.variation.deg}°${B.variation.dir} ${B.variation.year}`);
    add('Variación', 'Altitud de transición', A.ta, B.ta);
    add('Comunicaciones', 'Frecuencias', A.comm && A.comm.freqs.join(' '), B.comm && B.comm.freqs.join(' '));
    const keyed = (ref, la, lb, key, fields) => {
      const ka = new Map(la.map(x => [key(x), x])), kb = new Map(lb.map(x => [key(x), x]));
      for (const k of new Set([...ka.keys(), ...kb.keys()])) {
        const a = ka.get(k), b = kb.get(k);
        if (!a || !b) { out.push(F({ ...base, ref: ref + ' ' + k, field: 'Registro', expected: a ? k : '—', found: b ? k : '—', status: 'NO ENCONTRADO', note: a ? 'Solo en A' : 'Solo en B' })); continue; }
        for (const [field, g] of fields) add(ref + ' ' + k, field, g(a), g(b));
      }
    };
    keyed('Fijo', A.fixes, B.fixes, f => f.ident, [['Tipo', f => f.type], ['Frecuencia', f => f.freq], ['Altitud mínima', f => altS(f.alt)], ['Va a la carta (azul)', f => (f.altBlue ? 'sí' : 'no')], ['Coordenadas', f => cS(f.coord)]]);
    keyed('Umbral', A.thresholds, B.thresholds, t => t.id, [['Coordenadas', t => cS(t.coord)], ['Elevación', t => t.elev], ['Elevación redondeada', t => t.elevR]]);
    if (A.msa || B.msa) {
      const a = A.msa || { sectors: [] }, b = B.msa || { sectors: [] };
      add('MSA', 'Referencia', a.ref && a.ref + ' ' + (a.ident || ''), b.ref && b.ref + ' ' + (b.ident || ''));
      add('MSA', 'Radio (NM)', a.radius, b.radius);
      keyed('MSA sector', a.sectors, b.sectors, s => `${s.from}°–${s.to}°`, [['Altitud publicada', s => s.alt]]);
    }
    keyed('Obstáculo', A.obstacles, B.obstacles, x => `${x.seg} · ${x.coord ? x.coord.txt : x.obst}`, [['N° de obstáculo', x => x.obst], ['Elevación', x => x.elev], ['MOC', x => x.moc], ['Altitud mínima', x => altS(x.alt)]]);
    keyed('Tramo', A.legs, B.legs, l => `${l.trans} ${l.type} #${l.n} (${l.from}–${l.to})`, [['Altitud máxima del tramo', l => altS(l.maxAlt)]]);
    keyed('Espera', A.holdings, B.holdings, h => h.ident, [['Notas', h => h.notes], ['Sentido', h => h.dir], ['Altitud mínima', h => h.fl != null ? altLabel({ fl: h.fl }) : h.alt], ['Velocidad máx.', h => h.ias], ['MHA calculada', h => h.mha]]);
    add('Observaciones', 'Obstáculo más alto', A.highest && A.highest.elev, B.highest && B.highest.elev);
    add('Observaciones', 'Cota máxima publicada', A.highest && A.highest.label, B.highest && B.highest.label);
    add('Observaciones', 'Cambios', (A.changes || []).join(' '), (B.changes || []).join(' '));
    const ta = A.texts.map(t => t.text), tb = B.texts.map(t => t.text), na = new Set(ta.map(normTxt)), nb = new Set(tb.map(normTxt));
    for (const t of ta) if (!nb.has(normTxt(t))) { const twin = tb.find(x => !na.has(normTxt(x)) && wordDiff(t, x).length <= 3 && words(t).length > 2); out.push(F({ ...base, ref: 'Texto', field: 'Párrafo', expected: t, found: twin || '—', status: twin ? 'DIFERENCIA' : 'NO ENCONTRADO', note: twin ? wordDiff(t, twin).map(([a, b]) => `«${a || '—'}» → «${b || '—'}»`).join(' · ') : 'Solo en A' })); }
    for (const t of tb) if (!na.has(normTxt(t)) && !out.some(f => f.found === t)) out.push(F({ ...base, ref: 'Texto', field: 'Párrafo', expected: '—', found: t, status: 'NO ENCONTRADO', note: 'Solo en B' }));
    // Resto de las secciones: comparación línea a línea
    const done = /Procedure Identification|AD Name|ICAO|Classification|New or Revised|Effective Date|Reference Point|AD Elevation|Communications|Variation|NAVAID|Threshold|Departure End|Minimum Sector|Controlling Obstacles|^Holding|^Remarks|text\b|Operational Notes|Sketch Notes|Missed Approach Instruction/i;
    const secMap = R => { const m = new Map(); for (const s of R.sections) { if (done.test(s.title)) continue; const k = s.title.replace(/\s*\(Cont\.?\)\s*/i, ''); m.set(k, (m.get(k) || []).concat(s.lines.map(l => l.text.replace(/\s{2,}/g, ' ').trim()))); } return m; };
    const sa = secMap(A), sb = secMap(B);
    for (const k of new Set([...sa.keys(), ...sb.keys()])) {
      const la = sa.get(k) || [], lb = sb.get(k) || [];
      const xa = la.filter(l => !lb.includes(l)), xb = lb.filter(l => !la.includes(l));
      if (!xa.length && !xb.length) { out.push(F({ ...base, ref: k, field: 'Sección', expected: `${la.length} línea(s)`, found: 'igual', status: 'OK' })); continue; }
      for (let i = 0; i < Math.max(xa.length, xb.length); i++) out.push(F({ ...base, ref: k, field: 'Línea', expected: xa[i] || '—', found: xb[i] || '—', status: xa[i] && xb[i] ? 'DIFERENCIA' : 'NO ENCONTRADO', note: !sa.has(k) ? 'Sección solo en B' : !sb.has(k) ? 'Sección solo en A' : '' }));
    }
    return out;
  }

  const DEFAULTS = { tolDist: 0.06, tolCourse: 0.2, corridor: 30, holdRadius: 80, altRadius: 26, chartPosTol: 0.012 };

  /* ---------- Checklist de revisión cartográfica (LRC) ----------
     La plantilla de la checklist (Word) la lee la página; acá se decide, para cada ítem, qué hallazgos de
     "Reporte vs carta" le corresponden y cómo queda marcado. Ítem de la plantilla: { num, text, rep } con
     text = "Ítem a verificar" y rep = columna "Reporte" (números de sección del reporte de diseño). */
  // ubicación por el contenido del ítem (no depende de la numeración del reporte, que cambia entre ILS, VOR y RNP)
  const CHK_RE = {
    procId: /Identificaci[oó]n del procedimiento/i, adName: /Nombre del AD/i, icao: /Identificaci[oó]n OACI/i, adElev: /Elevaci[oó]n del AD/i,
    comm: /^\s*FREQ\s*:/m, rdhta: /Altitud de transici[oó]n/i, variation: /Declinaci[oó]n magn[eé]tica/i, fixes: /Nombre de los fijos/i,
    thr: /Pista principal/i, msa: /MSA:\s*Radioayuda|Sector m[ií]nimo de altitud/i, obst: /Elevaciones y ubicaciones/i,
    holding: /HLDG/, remarks: /m[aá]s elevad/i, legs: /Cursos y distancias/i, scale: /^\s*Escala\.?\s*$/im, grid: /Grilla/i,
    notes: /Notas del Aer[oó]dromo|Texto descripci[oó]n/i, missed: /aproximaci[oó]n frustrada/i,
    decmag: /NM DEC MAG|S[ií]mbolo de identificaci[oó]n NG/i, units: /Unidades de medida/i, ring: /C[ií]rculo 10 NM/i
  };
  // ítems que la herramienta controla completos: si todo coincide se marcan S; el resto queda para completar a ojo
  const CHK_FULL = [CHK_RE.icao, CHK_RE.adElev, CHK_RE.obst, CHK_RE.scale, CHK_RE.comm, CHK_RE.units];
  // de qué parte del reporte (o de la carta) sale cada hallazgo
  function chkSource(f) {
    const r = String(f.ref || ''), d = String(f.field || '');
    const m = r.match(/^(\d{1,2})[a-z]?\.\s/);
    if (m) return { num: +m[1], keys: /Missed|frustrada/i.test(r) ? ['missed'] : ['notes'] };
    if (/^(Carta del procedimiento|Procedimiento|Designadores|Designador del título)$/.test(d)) return { keys: ['procId'] };
    if (d === 'Nombre del AD') return { keys: ['adName'] };
    if (d === 'Indicador OACI') return { keys: ['icao'] };
    if (d === 'AD ELEV') return { keys: ['adElev'] };
    if (d === 'THR ELEV') return { keys: ['thr'] };
    if (d === 'Altitud de transición') return { keys: ['rdhta', 'variation'] };
    if (/^Variación magnética/.test(d)) return { keys: ['variation'] };
    if (r === 'Comunicaciones') return { keys: ['comm'] };
    if (r === 'MSA') return { keys: ['msa'] };
    if (/^Esperas?\b/.test(r)) return { keys: ['holding'] };
    if (f.kind === NOTE_KIND) return /^\d{2,5}'$/.test(r) ? { keys: ['obst'] } : null;
    if (d === 'Cota en la carta' || /^Obstáculos vs/.test(f.kind || '')) return { keys: ['obst'] };
    if (d === 'Cota máxima' || /^Cambios/.test(r)) return { keys: ['remarks'] };
    if (/^(Fijo en la carta|Altitud mínima del fijo|Altitud del fijo \(ARINC\)|ARINC vs altitud mínima|Altitud del fijo sin decidir|Coordenadas en la carta|Fijo|Rótulo sobre su punto|Coordenadas \(tabla\)|Frecuencia)$/.test(d)) return { keys: ['fixes'] };
    if (d === 'Velocidad (ARINC)') return { keys: ['legs', 'notes'] };
    if (/^Tramos?\b/.test(r)) return { keys: ['legs'] };
    // carta vs tabla, tabla vs tabla y consistencia: tramos (cursos y distancias) y altitudes de los fijos
    if (/^(Curso magnético|Curso verdadero|Distancia \(NM\)|Path terminator|Transición|Tramo)$/.test(d) || /^(Curso|Distancia)/.test(d) && f.kind !== 'Reporte vs carta') return { keys: ['legs'] };
    if (/^(Altitud|Altitud \(otro rótulo del fijo\)|Coordenadas|Identificador de fijo|Altitud para la carta \(azul\))$/.test(d)) return { keys: ['fixes'] };
    if (r === 'Escala') return { keys: ['scale'] };
    if (r === 'Georreferencia' || r === 'Grilla') return { keys: ['grid'] };
    if (r === 'DEC MAG') return { keys: ['decmag'] };
    if (r === 'Unidades') return { keys: ['units'] };
    if (r === 'Círculo 10 NM') return { keys: ['ring'] };
    return null;
  }
  /* ---------- Dónde está, en el reporte, el dato de referencia de cada hallazgo ----------
     Para mostrar el reporte junto a la carta y la tabla: f.rep = [{ num, x, y, w, h }] (página del reporte y recuadro, en pt).
     Se busca en la sección del reporte que corresponde al hallazgo (la misma que usa la checklist) el renglón con el fijo
     y el valor; los tramos calculados desde coordenadas marcan el renglón de cada fijo. Si no aparece el valor, se marca el
     título de la sección. Los hallazgos que no salen del reporte (carta vs tabla) se ubican solo si el renglón es inequívoco. */
  const REP_SEC = { procId: ['procId'], adName: ['adName'], icao: ['icao'], adElev: ['adElev'], comm: ['comm'], rdhta: ['rdhta', 'variation'], variation: ['variation'], fixes: ['fixes'], thr: ['thr', 'der'], msa: ['msa'], obst: ['obst', 'obstCont'], holding: ['holding'], remarks: ['remarks'], legs: ['obstCont', 'segments', 'fixes'], notes: ['text'], missed: ['text'] };
  const repToks = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().match(/[A-Z0-9]+/g) || [];
  const repNums = s => (String(s || '').replace(/(\d),(\d)/g, '$1.$2').match(/\d+(?:\.\d+)?/g) || []).map(Number);
  const itemBox = (it, page) => ({ num: page, x: it.x, y: it.y - it.h * 0.82, w: Math.max(it.len || 0, it.h), h: it.h * 1.05 });
  function locateInReport(R, fs) {
    if (!R || !R.lines) return fs;
    const known = new Set(R.fixes.map(f => f.ident).concat(R.holdings ? R.holdings.map(h => h.fix).filter(Boolean) : []));
    const L = R.lines.map(l => ({ l, its: l.items.map(it => ({ it, t: repToks(it.s), n: repNums(it.s) })) }));
    const inSec = (secs) => { const set = new Set(secs.flatMap(s => s.lines)); return L.filter(x => set.has(x.l) || secs.some(s => s.lines.some(sl => sl.page === x.l.page && sl.y === x.l.y))); };
    const secsOf = keys => keys.flatMap(k => k === 'segments' ? R.sections.filter(s => /^Segments/i.test(s.title)) : SEC[k] ? secAll(R, k) : []);
    for (const f of fs) {
      if (f.kind === 'Consistencia' || f.kind === 'Carta vs carta' || f.kind === 'Tabla vs tabla') continue;
      if (f.extra != null || f.kind === NOTE_KIND) continue; // cota que justamente no está en el reporte: no hay renglón para señalar
      const fromRep = /^Reporte/.test(f.kind || ''), obR = f.kind === 'Obstáculos vs reporte', obC = f.kind === 'Obstáculos vs carta';
      const src = chkSource(f) || {};
      let secs = src.num ? R.sections.filter(s => parseInt(s.num, 10) === src.num) : secsOf((src.keys || []).flatMap(k => REP_SEC[k] || []));
      const head = `${f.ref || ''} ${f.field || ''}`, exp = String((obR && f.status !== 'NO ENCONTRADO' ? f.found : f.expected) || '').replace(/\((coord\.|calc\.)[^)]*\)/g, '').replace(obC ? /\(.*$/ : /$^/, ''); // el nombre del obstáculo comparte palabras con otros («CArga3»): se busca su elevación
      let ids = obR ? [] : [...new Set(repToks(head).filter(t => known.has(t)))];
      if (!ids.length && fromRep) ids = [...new Set(repToks(exp).filter(t => known.has(t)))].slice(0, 4);
      const isText = !!src.num || /^Texto|text/i.test(f.ref || '');
      // valores del hallazgo: con decimales o de dos cifras o más (un «1» suelto coincide con cualquier cosa)
      const valsRaw = isText ? [] : (exp.replace(/(\d),(\d)/g, '$1.$2').match(/\d+(?:\.\d+)?/g) || []).filter(t => t.length >= 2);
      const vals = valsRaw.map(Number), dec = new Map(valsRaw.map(t => [Number(t), (t.split('.')[1] || '').length]));
      // tramo «A → B»: el renglón que nombra A y B en ese orden (las cabeceras de tramo del reporte: «X - TF #4 (A - B)»)
      const leg = (head.match(/([A-Z][A-Z0-9]{1,5})\s*→\s*([A-Z][A-Z0-9]{1,5})/) || []).slice(1);
      const words = isText ? new Set(repToks(exp).filter(t => t.length >= 3)) : new Set(exp.length <= 60 ? repToks(exp).filter(t => /^[A-Z]{2,}\d*$/.test(t) && !/^(FT|NM|KT|MSL)$/.test(t) && !known.has(t)) : []);
      // texto: las palabras entre «» que también están en el reporte («falta «X»», «Y» en vez de «X») señalan el renglón
      const key = new Set(isText ? [...(String(f.found || '') + ' ' + String(f.note || '')).matchAll(/«([^»]+)»/g)].flatMap(m => repToks(m[1])).filter(t => words.has(t)) : []);
      const hitIt = (x, id) => x.t.includes(id);
      // un entero del hallazgo (cota, altitud redondeada) coincide con el decimal del reporte que redondea a él
      const numEq = (n, v) => Math.abs(n - v) < 0.006 || (Number.isInteger(v) && !Number.isInteger(n) && (Math.round(n) === v || Math.ceil(n) === v)) || (dec.get(v) === 1 && Math.abs(n - v) <= 0.05 + 1e-9);
      const valHit = x => obC && !/ft/i.test(x.it.s) ? false : vals.some(v => x.n.some(n => numEq(n, v))) || x.t.some(t => words.has(t));
      const keyHit = x => x.t.some(t => key.has(t));
      const score = ln => {
        const idH = ids.filter(id => ln.its.some(x => hitIt(x, id))).length;
        if (isText) { const tk = new Set(ln.its.flatMap(x => x.t)), vH = [...tk].filter(t => words.has(t)).length, kH = [...tk].filter(t => key.has(t)).length; return { idH, vH, s: vH + kH * 4 }; }
        const vH = ln.its.filter(valHit).length, tk = leg.length ? ln.its.flatMap(x => x.t) : [];
        const inOrder = leg.length && tk.some((t, i) => t === leg[0] && tk[i + 1] === leg[1]);
        return { idH, vH, s: idH * 3 + Math.min(vH, 8) * 2 + (inOrder ? 5 : 0) };
      };
      const boxOf = (ln, pick) => { const its = ln.its.filter(pick); const use = its.length ? its : ln.its; const bs = use.map(x => itemBox(x.it, ln.l.page)); const x0 = Math.min(...bs.map(b => b.x)), y0 = Math.min(...bs.map(b => b.y)); return { num: ln.l.page, x: x0, y: y0, w: Math.max(...bs.map(b => b.x + b.w)) - x0, h: Math.max(...bs.map(b => b.y + b.h)) - y0 }; };
      const pool = secs.length ? inSec(secs) : [];
      const best = (cands, ok) => { let b = null; for (const ln of cands) { const sc = score(ln); if (ok(sc) && (!b || sc.s > b.sc.s)) b = { ln, sc }; } return b; };
      let out = [];
      const perFix = /coord\. del reporte/.test(String(f.expected || '')) || /^Coordenadas/.test(f.field || '');
      if (!perFix) {
        const need = isText ? sc => sc.vH >= Math.min(3, words.size) : sc => (ids.length ? sc.idH === ids.length : true) && (sc.vH > 0 || (ids.length && !vals.length && !words.size));
        const b = best(pool, need) || (fromRep && ids.length && !pool.length ? best(L, sc => sc.idH === ids.length && sc.vH > 0) : null) || (obC ? best(inSec(secsOf(['remarks'])), need) : null); // el más alto de la carta está en Remarks
        if (b) out = [boxOf(b.ln, isText ? (b.ln.its.some(keyHit) ? keyHit : () => true) : x => ids.some(id => hitIt(x, id)) || valHit(x))];
        // el fijo y el valor en renglones distintos del mismo bloque (espera: «Notes: … RUMBO 224º / 044º» arriba del ident)
        else if (ids.length === 1 && !isText) {
          const I = pool.filter(ln => ln.its.some(x => hitIt(x, ids[0]))), V = pool.filter(ln => ln.its.some(valHit));
          // el valor va en el renglón del fijo o arriba (las notas encabezan el bloque); abajo empieza el bloque siguiente
          let pr = null; for (const i of I) for (const v of V) { const dy = i.l.y - v.l.y, d = Math.abs(dy); if (i.l.page === v.l.page && dy >= -15 && dy <= 100 && (!pr || d < pr.d)) pr = { i, v, d }; }
          if (pr) out = [boxOf(pr.i, x => hitIt(x, ids[0])), boxOf(pr.v, valHit)];
        }
      }
      if (!out.length && ids.length && (perFix || fromRep)) {
        const fx = inSec(secsOf(['fixes']));
        // un renglón por fijo (el del extremo de cada tramo), en la tabla de fijos del reporte
        for (const id of ids.slice(-3)) {
          const has = ln => ln.its.some(x => hitIt(x, id)), c = best(pool.some(has) && !perFix ? pool.filter(has) : (fx.length ? fx : pool).filter(has), () => true);
          if (c) out.push(boxOf(c.ln, x => hitIt(x, id) || valHit(x)));
        }
      }
      // sin el valor: el título de la sección (el dato es una imagen, o la sección lo dice con otras palabras)
      if (!out.length && fromRep && secs.length && secs[0].head) out = [{ ...itemBox(secs[0].head, secs[0].page), sec: true }];
      if (out.length) f.rep = out;
    }
    return fs;
  }
  /* Verificación independiente (VI, diseñador/verificador): solo el apartado 2 «Reporte y ARINC 424».
     El ítem 2.n sigue la sección n del reporte de diseño; se ubica primero por el texto del ítem. */
  const VI_RE = {
    procId: /Identificaci[oó]n del IFP/i, adName: /Nombre del AD/i, icao: /Sigla OACI/i, adElev: /Elevaci[oó]n (del )?AD/i,
    comm: /Frecuencia de comunicaciones/i, rdhta: /RDH\s*\/\s*TA|\/\s*TA\b/i, variation: /Variaci[oó]n\s*\/\s*Declinaci[oó]n|Declinaci[oó]n magn[eé]tica/i,
    fixes: /Coordenadas de puntos/i, thr: /Informaci[oó]n de umbrales|Informaci[oó]n DER/i, msa: /^\s*MSA\s*$/i, obst: /Obst[aá]culos determinantes/i,
    holding: /Circuitos de espera/i, remarks: /Comentarios adicionales/i, legs: /Segmentos del procedimiento/i, arinc: /Controlar Tabla ARINC/i,
    notes: /^\s*Notas/i, missed: /aproximaci[oó]n frustrada/i
  };
  // hallazgos de cartografía pura (no son del diseño): quedan fuera de la VI
  const VI_CARTO = new Set(['scale', 'grid', 'decmag', 'units', 'ring']);
  function viSource(f) {
    const d = String(f.field || '');
    if (f.kind === 'Reporte vs tabla' || /\(ARINC\)|^ARINC vs|sin decidir$/.test(d)) return { keys: d === 'Velocidad (ARINC)' ? ['arinc', 'notes'] : ['arinc', 'fixes'] };
    const src = chkSource(f);
    if (src && src.keys.some(k => VI_CARTO.has(k))) return { carto: true, keys: [] };
    return src;
  }
  const CHK_SECNUM = { procId: 'procId', adName: 'adName', icao: 'icao', adElev: 'adElev', comm: 'comm', rdhta: 'rdhta', variation: 'variation', fixes: 'fixes', thr: 'thr', msa: 'msa', obst: 'obst', holding: 'holding', remarks: 'remarks' };
  const BAD = s => s === 'DIFERENCIA' || s === 'NO ENCONTRADO';
  // en la observación de un ítem: cómo se llama cada lado del hallazgo (esperado, encontrado) según la comparación
  const CHK_SIDES = { [NOTE_KIND]: ['pedido', 'carta'], 'Obstáculos vs reporte': ['archivo de obstáculos', 'reporte'], 'Obstáculos vs carta': ['archivo de obstáculos', 'carta'], 'Reporte vs carta': ['reporte', 'carta'], 'Reporte vs tabla': ['reporte', 'tabla'], 'Carta vs tabla': ['tabla', 'carta'], 'Tabla vs tabla': ['tabla A', 'tabla B'], 'Carta vs carta': ['carta A', 'carta B'], 'Reporte vs reporte': ['reporte A', 'reporte B'], Consistencia: ['publicado', 'calculado'] };
  function checklistFill(items, findings, R, opt = {}) {
    const vi = !!opt.vi, RE = vi ? VI_RE : CHK_RE;
    const nums = it => (String(it.rep || '').match(/\d{1,2}/g) || []).map(Number);
    const byRe = re => (re ? items.findIndex(it => re.test(it.text)) : -1);
    const byNum = n => (n == null || isNaN(n) ? -1 : items.findIndex(it => nums(it).includes(n)));
    const secNum = k => { const s = R && CHK_SECNUM[k] && R.sections.find(x => SEC[CHK_SECNUM[k]].test(x.title)); return s ? parseInt(s.num, 10) : null; };
    const where = f => {
      const src = vi ? viSource(f) : chkSource(f); if (!src) return -1;
      if (src.carto) return -2;
      if (src.num != null) { const i = byNum(src.num); if (i >= 0) return i; }
      for (const k of src.keys) { let i = byRe(RE[k]); if (i < 0) i = byNum(secNum(k)); if (i >= 0) return i; }
      return -1;
    };
    const cut = (v, n = 70) => { const t = String(v == null ? '—' : v).replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n - 1) + '…' : t; };
    const out = items.map(it => ({ ...it, fs: [], st: '', obs: [], acts: [] })), loose = [];
    for (const f of findings) { if (f.kind === NOTE_KIND && f.status === 'OK') continue; const i = where(f); if (i >= 0) out[i].fs.push(f); else if (i === -1) loose.push(f); }
    for (const it of out) {
      const bad = it.fs.filter(f => BAD(f.status)), rev = it.fs.filter(f => f.status === 'REVISAR'), ok = it.fs.filter(f => f.status === 'OK' || f.status === 'ESPERADO');
      // en la VI la herramienta solo ve la carta (y la ARINC 424): no da por verificado un ítem del diseño; marca U y los N/A de la plantilla
      const full = !vi && CHK_FULL.some(re => re.test(it.text));
      // opt.noS: comparaciones entre versiones (A vs B) o sin reporte: que coincidan no prueba que el dato esté bien
      it.st = bad.length ? 'N' : vi && /^\s*N\/A\s*$/i.test(it.text) ? 'NA' : !rev.length && ok.length && full && !opt.noS ? 'S' : '';
      for (const f of bad) {
        const fd = cut(f.found), [ref, where] = f.sides || CHK_SIDES[f.kind] || CHK_SIDES['Reporte vs carta'];
        it.obs.push(`N° ${f.n} · ${cut(f.ref, 40)} · ${f.field}: ${ref} «${cut(f.expected)}», ${where} ${/«/.test(fd) ? fd : '«' + fd + '»'}`);
        it.acts.push(`${f.status === 'NO ENCONTRADO' ? 'Agregar' : 'Corregir'} ${cut(f.ref, 40)} (${f.field}) según ${/^(tabla|carta)/.test(ref) ? 'la ' : 'el '}${ref}: ${cut(f.expected, 90)} [N° ${f.n}]`);
      }
      if (rev.length) it.obs.push(`Revisar a ojo: N° ${rev.map(f => f.n).join(', ')}`);
      if (ok.length) it.obs.push(vi ? `Coincide con ${opt.against || 'la carta' + (it.fs.some(f => viSource(f).keys.includes('arinc')) ? ' y la ARINC 424' : '')} en ${ok.length} ${ok.length === 1 ? 'control' : 'controles'}; falta verificar el dato en su fuente`
        : `Sin diferencias en ${ok.length} ${ok.length === 1 ? 'control automático' : 'controles automáticos'}${full ? '' : '; el resto del ítem se controla a ojo'}`);
      it.auto = it.fs.length > 0;
    }
    return { items: out, loose };
  }

  const API = { onceTitles, titleIds, readNotes, readAsk, compareNotes, mergeNotes, inkKept, inkStill, elevMarks, checklistFill, chkSource, locateInReport, compareReportChart, compareReportTable, arbitrate, whoOf, compareReports, textMatch, georef, parseReport, collectReports, isReportPage, parseCoordR, symbolDiff, symbolFindings, SYMBOLS: SYMBOLS.map(([id, label, , , real]) => ({ id, label, real: !!real })), statusLayers, marginInfo, compareMargins, checkMarginsFile, drawingFindings, colorName, validateRule, applyExpected, buildRuns, pixelDiff, checkFixRegistry, procName, extractPage, readDocument, classifyPage, parseTablePage, collectTables, joinTables, fixesOf, obstacleXmlReader, parseObstacleKml, mergeObstacles, compareObstacles, checkTable, compareTables, compareChartTable, compareChartsText, inverse, parseCoord, chartLabels, DEFAULTS };
  if (typeof module !== 'undefined' && module.exports) module.exports = API; else root.CartaEngine = API;
})(typeof window !== 'undefined' ? window : globalThis);

