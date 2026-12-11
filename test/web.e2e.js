/* Prueba de punta a punta de la página web en Chromium (Playwright):
   carga AIP y SUP, corre el modo "Todo" y verifica que haya resultados sin errores de consola.
   Uso: node test/web.e2e.js [carpeta-para-capturas] */
'use strict';
const path = require('path');
const { chromium } = require('playwright');
const root = path.join(__dirname, '..');
const shots = process.argv[2];

(async () => {
  // UTF-8: sin esto Chromium descarta los nombres de archivo con acentos (Cartografía) en contenedores con locale C
  const b = await chromium.launch({ env: { ...process.env, LANG: 'C.UTF-8', LC_ALL: 'C.UTF-8' } });
  const p = await b.newPage({ viewport: { width: 1300, height: 1000 } });
  const errs = [];
  p.on('pageerror', e => errs.push(e.message));
  p.on('console', m => { if (m.type() === 'error' && !m.text().includes('Failed to load resource')) errs.push(m.text()); }); // recursos bloqueados a propósito (fuentes)
  // Las mismas versiones que la página pide a cdnjs, servidas desde node_modules
  // (así la prueba corre sin red y siempre contra la versión exacta).
  const LOCAL = {
    'pdf.js/3.11.174/pdf.min.js': 'pdfjs-dist/build/pdf.min.js',
    'pdf.js/3.11.174/pdf.worker.min.js': 'pdfjs-dist/build/pdf.worker.min.js',
    'jspdf/2.5.1/jspdf.umd.min.js': 'jspdf/dist/jspdf.umd.min.js',
    'jspdf-autotable/3.8.2/jspdf.plugin.autotable.min.js': 'jspdf-autotable/dist/jspdf.plugin.autotable.min.js',
    'jszip/3.10.1/jszip.min.js': 'jszip/dist/jszip.min.js',
  };
  await p.route('https://cdnjs.cloudflare.com/**', route => {
    const k = Object.keys(LOCAL).find(x => route.request().url().endsWith(x));
    if (!k) return route.abort();
    route.fulfill({ path: path.join(root, 'node_modules', LOCAL[k]), contentType: 'application/javascript' });
  });
  await p.route('https://fonts.googleapis.com/**', route => route.abort());
  await p.goto('file://' + path.join(root, 'web', process.env.PAGE || 'index.html'));
  await p.waitForFunction(() => !!window.pdfjsLib, null, { timeout: 30000 });
  // por defecto los reportes no traen los ítems que coinciden: lo elige el usuario
  if (await p.isChecked('#optOk')) throw new Error('el tilde «Incluir los ítems que coinciden» tiene que arrancar desmarcado');
  await p.click('#types button[data-t=sid]');
  await p.setInputFiles('#fileA', path.join(root, 'samples', 'aip.pdf'));
  await p.waitForFunction(() => document.querySelector('#nameA').textContent.includes('pág'), null, { timeout: 60000 });
  await p.setInputFiles('#fileB', path.join(root, 'samples', 'sup.pdf'));
  await p.waitForFunction(() => document.querySelector('#nameB').textContent.includes('pág'), null, { timeout: 60000 });
  console.log(await p.textContent('#nameA'));
  console.log(await p.textContent('#nameB'));
  // eliminar el archivo B y volver a cargarlo
  if (!(await p.isVisible('#delB'))) throw new Error('el botón Eliminar del casillero B tiene que verse con un archivo cargado');
  await p.click('#delB');
  if (await p.isVisible('#delB')) throw new Error('tras eliminar, el botón tiene que ocultarse');
  if ((await p.textContent('#nameB')).includes('pág')) throw new Error('tras eliminar, el casillero B tiene que quedar vacío');
  await p.setInputFiles('#fileB', path.join(root, 'samples', 'sup.pdf'));
  await p.waitForFunction(() => document.querySelector('#nameB').textContent.includes('pág'), null, { timeout: 60000 });
  console.log('eliminar y recargar B: ok');
  console.log('pares activos:', await p.$$eval('#pairs input:checked', x => x.length));
  await p.click('#go');
  await p.waitForFunction(() => document.querySelector('#res').classList.contains('show') && !document.querySelector('#busy').classList.contains('on'), null, { timeout: 180000 });
  console.log(await p.textContent('#resTitle'));
  console.log(await p.$$eval('#tabs button', x => x.map(t => t.textContent).join(' | ')));
  // Cambios esperados: la regla del repositorio deja la leyenda como ESPERADO en las 4 cartas
  const esp = () => p.$eval('#sum button[data-s=ESPERADO] .n', n => +n.textContent);
  const nEsp = await esp();
  console.log('esperados (reglas del repositorio):', nEsp);
  if (nEsp !== 4) throw new Error('se esperaban 4 hallazgos ESPERADO (leyenda bilingüe en 4 cartas), hubo ' + nEsp);
  // marcar un hallazgo desde la lista y después quitar la regla
  const tabs0 = await p.$$('#tabs button');
  await tabs0[1].click();
  await p.waitForSelector('#list button.mk');
  await p.locator('#list button.mk').first().click();
  const nEsp2 = await esp();
  console.log('esperados tras marcar uno:', nEsp2);
  if (nEsp2 !== nEsp + 1) throw new Error('marcar como esperado no sumó 1');
  await p.click('details summary'); // el panel de reglas está dentro de "Opciones y tolerancias"
  await p.locator('#rules [data-del]').first().click();
  if ((await esp()) !== nEsp) throw new Error('quitar la regla no restauró el estado');
  // el reporte PDF se tiene que poder generar con el estado nuevo
  const dl = p.waitForEvent('download', { timeout: 60000 });
  await p.click('#dlPdf');
  const pdf = await dl;
  console.log('PDF:', pdf.suggestedFilename());
  if (shots) await pdf.saveAs(path.join(shots, 'reporte-web.pdf'));
  if (shots) {
    await p.evaluate(() => document.querySelector('#res').scrollIntoView());
    await p.screenshot({ path: path.join(shots, 'web-res.png') });
    const tabs = await p.$$('#tabs button');
    await tabs[1].click();
    await p.waitForTimeout(1500);
    await p.screenshot({ path: path.join(shots, 'web-cc.png') });
  }
  // Reporte de diseño vs carta: A = reporte, B = carta, B · hoja de texto (otro PDF), C = ARINC 424
  const sadf = ['sadf-reporte', 'sadf-carta', 'sadf-texto', 'sadf-tabla'].map(n => path.join(root, 'samples', n + '.pdf'));
  if (sadf.every(f => require('fs').existsSync(f))) {
    await p.reload();
    await p.waitForFunction(() => !!window.pdfjsLib, null, { timeout: 30000 });
    await p.click('#types button[data-t=star]');
    await p.setInputFiles('#fileA', sadf[0]);
    await p.waitForFunction(() => document.querySelector('#nameA').textContent.includes('reporte'), null, { timeout: 60000 });
    await p.setInputFiles('#fileB', sadf[1]);
    await p.waitForFunction(() => document.querySelector('#nameB').textContent.includes('pág'), null, { timeout: 60000 });
    console.log(await p.textContent('#nameA'));
    console.log(await p.textContent('#nameB'));
    // "Todo" ya incluye el par reporte → carta; se prueba el modo específico
    const pairsAll = await p.textContent('#pairs');
    if (!pairsAll.includes('Reporte vs carta')) throw new Error('el modo Todo no emparejó el reporte con la carta');
    await p.click('#modes button[data-m=cc]');
    if (await p.isVisible('#slotC') || await p.isVisible('#slotT')) throw new Error('los casilleros de hoja de texto y ARINC 424 solo van en «Reporte vs carta»');
    await p.click('#modes button[data-m=rc]');
    if (!(await p.isVisible('#slotC')) || !(await p.isVisible('#slotT'))) throw new Error('faltan los casilleros de hoja de texto y ARINC 424 en «Reporte vs carta»');
    // la hoja de texto y la ARINC se cargan aparte y no pisan la carta
    await p.setInputFiles('#fileT', sadf[2]);
    await p.waitForFunction(() => document.querySelector('#nameT').textContent.includes('hoja'), null, { timeout: 60000 });
    console.log(await p.textContent('#nameT'));
    await p.setInputFiles('#fileC', sadf[3]);
    await p.waitForFunction(() => /1 tablas/.test(document.querySelector('#nameC').textContent), null, { timeout: 60000 });
    if (!(await p.textContent('#nameB')).includes('sadf-carta')) throw new Error('cargar la hoja de texto o la ARINC borró la carta');
    console.log(await p.textContent('#nameC'));
    await p.click('#go');
    await p.waitForFunction(() => document.querySelector('#res').classList.contains('show') && !document.querySelector('#busy').classList.contains('on'), null, { timeout: 120000 });
    console.log(await p.textContent('#resTitle'));
    const txt = await p.textContent('#list');
    // con la ARINC del casillero C: coordenadas de la tabla controladas y sin avisos de altitud por tramo
    if (txt.includes('Altitud máxima por tramo')) throw new Error('el resultado no usó la ARINC 424 (siguen los avisos de altitud por tramo)');
    for (const want of ['CURSE', "369'", "S 34°25'42.97\""]) if (!txt.includes(want)) throw new Error('falta en la lista de reporte vs carta: ' + want);
    // la diferencia de texto de la hoja de texto se ve marcada sobre esa hoja, debajo de la carta
    await p.waitForSelector('#view .cv.sheet canvas', { timeout: 30000 });
    if (!(await p.textContent('#view')).includes('Hoja de texto')) throw new Error('falta el rótulo de la hoja de texto en la vista');
    if (shots) { await p.evaluate(() => document.querySelector('#res').scrollIntoView()); await p.screenshot({ path: path.join(shots, 'web-rc.png'), fullPage: false }); }
    const dl2 = p.waitForEvent('download', { timeout: 60000 });
    await p.click('#dlPdf');
    console.log('PDF reporte vs carta:', (await dl2).suggestedFilename());
    // Checklist de revisión (STAR): sin plantilla pide cargarla; con plantilla se completa y se descarga en Word y PDF
    await p.waitForSelector('#chk:not([hidden])', { timeout: 30000 });
    const tpl = path.join(root, 'plantillas', 'BXX_LRC_Draft_X_Cartografia.docx');
    if (!(await p.$('#chk .chkRow'))) {
      if (!(await p.textContent('#chk')).includes('Falta la plantilla')) throw new Error('sin plantilla, el panel de checklist tiene que pedirla');
      if (require('fs').existsSync(tpl)) await p.setInputFiles('#chk [data-chktpl]', tpl);
    }
    if (require('fs').existsSync(tpl)) {
      await p.waitForSelector('#chk .chkRow', { timeout: 30000 });
      const marks = await p.$$eval('#chk .chkRow', rs => rs.map(r => r.className.replace('chkRow ', '')));
      console.log('checklist:', marks.join(' '));
      if (!marks.includes('stN') || !marks.includes('stS')) throw new Error('la checklist tendría que tener ítems N (diferencias) y S');
      // la checklist se completa sola y se baja en Word desde la barra del resultado, con lo que el revisor cambió
      if (await p.isHidden('#dlChk')) throw new Error('falta el botón «Descargar checklist» junto al reporte');
      const row = p.locator('#chk .chkRow.st0').first();
      await row.locator('[data-st=NA]').click();
      await row.locator('textarea').fill('Observación del revisor de prueba');
      {
        const d = p.waitForEvent('download', { timeout: 60000 }); await p.click('#dlChk');
        const f = await d, n = f.suggestedFilename();
        console.log('checklist (barra):', n);
        if (n !== 'sadf-carta_LRC_Draft_A_Cartografía.docx') throw new Error('nombre de checklist inesperado: ' + n);
        const JSZip = require('jszip'), z = await JSZip.loadAsync(require('fs').readFileSync(await f.path()));
        if (!(await z.file('word/document.xml').async('string')).includes('Observación del revisor de prueba')) throw new Error('el Word no tomó lo que cambió el revisor');
      }
      if (await p.$('#chkOpt [data-chktpl]')) throw new Error('con las plantillas incluidas no tiene que pedir cargarlas');
      for (const id of ['#chkWord', '#chkPdfB']) {
        const d = p.waitForEvent('download', { timeout: 60000 }); await p.click(id);
        const f = await d, n = f.suggestedFilename();
        console.log('checklist:', n);
        if (!/^sadf-carta_LRC_Draft_A_Cartografía\.(docx|pdf)$/.test(n)) throw new Error('nombre de checklist inesperado: ' + n);
        if (n.endsWith('.docx')) {
          const JSZip = require('jszip'), z = await JSZip.loadAsync(require('fs').readFileSync(await f.path()));
          const x = await z.file('word/document.xml').async('string');
          if (!x.includes('☒') || !x.includes('SADF') || !x.includes('Nuevo draft')) throw new Error('el Word de la checklist no quedó completado');
        }
      }
      // Verificación independiente (diseñador/verificador): pestaña aparte; la página solo marca el apartado 2
      if (await p.isHidden('#dlVi')) throw new Error('falta el botón «Descargar verificación independiente»');
      await p.click('#chk [data-chkw=vi]');
      await p.waitForSelector('#chk .chkSec', { timeout: 30000 });
      const vi = await p.$$eval('#chk .chkRow', rs => rs.map(r => [r.querySelector('.chkN').textContent.trim(), r.className.replace('chkRow ', '')]));
      console.log('verificación:', vi.map(x => x.join(':')).join(' '));
      if (vi.some(([n, st]) => !/^2\./.test(n) && st !== 'st0')) throw new Error('la VI marcó algo fuera del apartado 2');
      if (!vi.some(([n, st]) => /^2\./.test(n) && st === 'stNA')) throw new Error('la VI tendría que marcar N/A los ítems sin uso');
      if (vi.some(([, st]) => st === 'stS')) throw new Error('la VI no pone S sola');
      const des = await p.inputValue('#chkDes'), ver = await p.inputValue('#chkVer');
      if (!des || !ver || des === ver) throw new Error('diseñador y verificador tienen que salir del reporte');
      if (await p.$('#chkAllS')) await p.click('#chkAllS');
      if (!(await p.$$eval('#chk .chkRow', rs => rs.some(r => r.classList.contains('stS'))))) throw new Error('«Marcar S lo que coincide» no marcó nada');
      await p.fill('#chkAixm', 'AIXM de prueba v9');
      for (const [id, ext] of [['#dlVi', 'docx'], ['#chkPdfB', 'pdf']]) {
        const d = p.waitForEvent('download', { timeout: 60000 }); await p.click(id);
        const f = await d, n = f.suggestedFilename();
        console.log('verificación:', n);
        if (!new RegExp(`^sadf-carta_LV[LAS]_Draft_A\\.${ext}$`).test(n)) throw new Error('nombre de verificación inesperado: ' + n);
        if (ext === 'docx') {
          const JSZip = require('jszip'), z = await JSZip.loadAsync(require('fs').readFileSync(await f.path()));
          const x = await z.file('word/document.xml').async('string');
          if (!x.includes('VERIFICACI') || !x.includes('SADF') || !x.includes('AIXM de prueba v9') || !x.includes('☒')) throw new Error('el Word de la verificación no quedó completado');
        }
      }
      await p.click('#chk [data-chkw=lrc]');
      await p.waitForSelector('#chkCart', { timeout: 30000 });
    } else console.log('(sin plantilla STAR en plantillas/: se prueba solo el aviso)');
  } else console.log('(sin muestras SADF: se salta reporte vs carta)');
  console.log('errores de consola:', errs.length ? errs : 'ninguno');
  await b.close();
  if (errs.length) process.exit(1);
})().catch(e => { console.error(e); process.exit(1); });
