/* Reporte HTML autocontenido (imágenes de superposición embebidas). */
'use strict';
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ST = { DIFERENCIA: 'Diferencia', 'NO ENCONTRADO': 'No encontrado', REVISAR: 'Revisar', ESPERADO: 'Esperado', OK: 'Coincide' };
const MODE = { tt: 'Tabla vs tabla', cons: 'Consistencia interna', fix: 'Fijos entre tablas', cc: 'Carta vs carta', marg: 'Márgenes de cada archivo' };
const cnt = fs => { const c = { DIFERENCIA: 0, 'NO ENCONTRADO': 0, REVISAR: 0, ESPERADO: 0, OK: 0 }; fs.forEach(f => c[f.status]++); return c; };

function rows(fs, showOk) {
  const list = fs.filter(f => showOk || f.status !== 'OK');
  if (!list.length) return '<p class="clean">Sin diferencias ni ítems para revisar.</p>';
  return `<table><thead><tr><th>Estado</th><th>Ref.</th><th>Campo</th><th>A</th><th>B</th><th>Nota</th></tr></thead><tbody>${list.map(f => `
    <tr class="s-${f.status.split(' ')[0]}"><td><span class="pill">${ST[f.status]}</span></td><td>${esc(f.ref)}</td><td>${esc(f.field)}</td><td class="v">${esc(f.expected)}</td><td class="v">${esc(f.found)}</td><td class="n">${esc(f.note)}</td></tr>`).join('')}</tbody></table>`;
}

exports.html = r => {
  const groups = ['tt', 'fix', 'cons', 'marg', 'cc'];
  const tot = cnt(r.sections.flatMap(s => s.findings));
  const secs = groups.map(g => {
    const S = r.sections.filter(s => s.mode === g);
    if (!S.length) return '';
    return `<section class="grp"><h2>${MODE[g]}</h2>${S.map(s => {
      const c = cnt(s.findings);
      const ok = g === 'cons' && !c.DIFERENCIA && !c.REVISAR && !c['NO ENCONTRADO'];
      return `<details class="sec" ${ok ? '' : 'open'}><summary><span class="t">${esc(s.title)}</span><span class="c"><b class="d">${c.DIFERENCIA + c['NO ENCONTRADO']}</b> dif · <b class="r">${c.REVISAR}</b> rev · ${c.ESPERADO ? c.ESPERADO + ' esp · ' : ''}${c.OK} ok</span></summary>
      ${s.overlay ? `<figure><img src="${s.overlay}" alt="Superposición de ${esc(s.proc)}: gris = igual, magenta = solo en A, azul = solo en B, verde = relleno o color distinto, recuadros = zonas con diferencias"><figcaption><i class="k a"></i>solo en A (${esc(r.A)}) <i class="k b"></i>solo en B (${esc(r.B)}) <i class="k g"></i>relleno o color distinto <i class="k y"></i>zona con diferencias · ${(100 * (s.ratio || 0)).toFixed(1)} % del dibujo distinto</figcaption></figure>` : ''}
      ${rows(s.findings, g === 'tt')}</details>`;
    }).join('')}</section>`;
  }).join('');
  const un = r.unpaired.length ? `<section class="grp"><h2>Sin pareja en el otro archivo</h2><p class="lead">No se comparan contra el otro archivo. Las tablas igual pasan por la consistencia interna y el registro de fijos.</p><ul class="un">${r.unpaired.map(u => `<li><b>${u.what}</b> ${esc(u.proc)} <span>solo en ${u.side}${u.page ? ' · pág. ' + u.page : ''}</span></li>`).join('')}</ul></section>` : '';
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Registro de comparación</title>
<link href="https://fonts.googleapis.com/css2?family=Barlow+Condensed:wght@600;700&family=Source+Sans+3:wght@400;600&family=JetBrains+Mono:wght@400&display=swap" rel="stylesheet">
<style>
:root{--bg:#f3f1ea;--card:#fffdf7;--ink:#1d2321;--mute:#5d6662;--line:#d8d3c4;--acc:#0f5c4e;--dif:#b3123e;--rev:#9a6a00;--ok:#6c7570;--esp:#2f5d9a}
@media (prefers-color-scheme:dark){:root:not([data-theme=light]){--bg:#121615;--card:#1a201e;--ink:#e6ebe8;--mute:#9aa59f;--line:#2c3532;--acc:#4fc2a6;--dif:#ff6b8b;--rev:#f0c04a;--ok:#8c9792;--esp:#8fb4ee}}
:root[data-theme=dark]{--bg:#121615;--card:#1a201e;--ink:#e6ebe8;--mute:#9aa59f;--line:#2c3532;--acc:#4fc2a6;--dif:#ff6b8b;--rev:#f0c04a;--ok:#8c9792;--esp:#8fb4ee}
*{box-sizing:border-box;min-width:0}body{margin:0;background:var(--bg);color:var(--ink);font:15px/1.5 "Source Sans 3",system-ui,sans-serif}
header{background:var(--acc);color:#fff;padding:28px max(4vw,16px) 22px;border-bottom:6px solid var(--ink)}
h1,h2{font-family:"Barlow Condensed",sans-serif;margin:0;line-height:1}h1{font-size:clamp(30px,5vw,52px);text-transform:uppercase;letter-spacing:.02em}
header p{margin:8px 0 0;opacity:.9}.files{display:grid;grid-template-columns:auto 1fr;gap:2px 10px;margin-top:14px;font-family:"JetBrains Mono",monospace;font-size:13px}
main{max-width:1180px;margin:0 auto;padding:20px max(3vw,16px) 60px}
.tot{display:flex;flex-wrap:wrap;gap:0;border:2px solid var(--ink);background:var(--card);margin-bottom:26px}.tot div{flex:1 1 140px;padding:12px 16px;border-right:1px solid var(--line)}.tot b{display:block;font:700 40px/1 "Barlow Condensed",sans-serif}
.tot .d b{color:var(--dif)}.tot .r b{color:var(--rev)}.tot .o b{color:var(--ok)}
.grp{margin-top:34px}.grp>h2{font-size:28px;text-transform:uppercase;border-bottom:2px solid var(--ink);padding-bottom:6px;margin-bottom:12px}
.lead{color:var(--mute);margin:0 0 10px}
.sec{background:var(--card);border:1px solid var(--line);margin-bottom:10px}.sec summary{cursor:pointer;padding:12px 14px;display:flex;flex-wrap:wrap;gap:6px 16px;justify-content:space-between;font-weight:600}
.sec summary .c{font-weight:400;color:var(--mute);font-size:14px}.c .d{color:var(--dif)}.c .r{color:var(--rev)}
table{width:100%;border-collapse:collapse;font-size:13.5px}th{text-align:left;color:var(--mute);font-weight:600;padding:6px 10px;border-top:1px solid var(--line);border-bottom:1px solid var(--line)}
td{padding:6px 10px;border-bottom:1px solid var(--line);vertical-align:top}td.v{font-family:"JetBrains Mono",monospace;font-size:12.5px;overflow-wrap:anywhere}td.n{color:var(--mute)}
.pill{display:inline-block;padding:1px 8px;border:1.5px solid currentColor;font-weight:600;font-size:12px;white-space:nowrap}
.s-DIFERENCIA .pill,.s-NO .pill{color:var(--dif)}.s-REVISAR .pill{color:var(--rev)}.s-OK .pill{color:var(--ok);border-style:dashed}.s-ESPERADO .pill{color:var(--esp);border-style:dotted}.tot .e b{color:var(--esp)}.rules{background:var(--card);border:1px solid var(--line);padding:10px 14px;margin:0 0 10px}.rules li{margin:4px 0}.rules code{font-family:"JetBrains Mono",monospace;font-size:12.5px}
.clean{padding:4px 14px 14px;color:var(--mute);margin:0}
figure{margin:0 14px 12px;border:1px solid var(--line)}figure img{display:block;width:100%;max-width:640px;margin:0 auto;height:auto;background:#fff}
figcaption{font-size:13px;color:var(--mute);padding:8px;display:flex;flex-wrap:wrap;gap:4px 10px;align-items:center}.k{display:inline-block;width:12px;height:12px}.k.a{background:#d61462}.k.b{background:#1460d6}.k.g{background:#00a66e}.k.y{border:2px solid #f2be00}
.un{list-style:none;padding:0;margin:0;display:grid;gap:4px}.un li{background:var(--card);border:1px solid var(--line);padding:6px 10px}.un span{color:var(--mute);font-size:13px}
footer{color:var(--mute);font-size:13px;margin-top:40px;border-top:1px solid var(--line);padding-top:12px}
@media(max-width:640px){table,thead,tbody,tr,td{display:block}thead{display:none}tr{padding:8px 0;border-bottom:1px solid var(--line)}td{border:0;padding:2px 12px}}
</style></head><body>
<header><h1>Registro de comparación</h1><p>Tabla vs tabla, carta vs carta, consistencia interna y fijos entre tablas.</p>
<div class="files"><b>A</b><span>${esc(r.A)}</span><b>B</b><span>${esc(r.B)}</span><b>Fecha</b><span>${esc(new Date(r.generated).toLocaleString('es-AR'))}</span></div></header>
<main><div class="tot"><div class="d"><b>${tot.DIFERENCIA + tot['NO ENCONTRADO']}</b>diferencias</div><div class="r"><b>${tot.REVISAR}</b>para revisar</div><div class="e"><b>${tot.ESPERADO}</b>esperados</div><div class="o"><b>${tot.OK}</b>coinciden</div><div><b>${r.unpaired.length}</b>sin pareja</div></div>
${r.rules && r.rules.length ? `<section class="grp"><h2>Cambios esperados aplicados</h2><p class="lead">Reglas de config/esperados.json. Lo que coincide pasa a «Esperado» y no se cuenta como diferencia.</p><ul class="rules">${r.rules.map(x => `<li><code>${esc(x.id)}</code> ${esc(x.desc)}${x.desde ? ` <span class="lead">(desde ${esc(x.desde)})</span>` : ''}</li>`).join('')}</ul></section>` : ''}${secs}${un}
<footer>La herramienta señala diferencias; no aprueba datos. Cada hallazgo lo revisa y decide quien firma. Los rótulos con fuentes no legibles como texto solo se controlan en la superposición gráfica.</footer></main></body></html>`;
};
