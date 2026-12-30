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
  // Tema: Auto sigue al sistema; Claro/Oscuro fijan data-theme y sobreviven a una recarga
  {
    await p.emulateMedia({ colorScheme: 'light' });
    const bg = () => p.evaluate(() => getComputedStyle(document.body).backgroundColor);
    const st = () => p.evaluate(() => ({ t: document.documentElement.dataset.theme || 'auto', on: document.querySelector('[data-theme-set][aria-pressed=true]')?.dataset.themeSet }));
    let s = await st(); if (s.t !== 'auto' || s.on !== 'auto') throw new Error('el tema tiene que arrancar en Auto: ' + JSON.stringify(s));
    const light = await bg();
    await p.click('[data-theme-set=dark]');
    s = await st(); if (s.t !== 'dark' || s.on !== 'dark') throw new Error('Oscuro no se aplicó: ' + JSON.stringify(s));
    if (await bg() === light) throw new Error('Oscuro no cambió el fondo');
    await p.reload(); await p.waitForFunction(() => !!window.pdfjsLib, null, { timeout: 30000 });
    s = await st(); if (s.t !== 'dark' || s.on !== 'dark') throw new Error('Oscuro no se recordó al recargar: ' + JSON.stringify(s));
    await p.emulateMedia({ colorScheme: 'dark' });
    await p.click('[data-theme-set=light]');
    if (await bg() !== light) throw new Error('Claro no se impuso sobre un sistema oscuro');
    await p.click('[data-theme-set=auto]');
    s = await st(); if (s.t !== 'auto' || await p.evaluate(() => localStorage.getItem('cmp.theme')) !== null) throw new Error('Auto no limpió el tema guardado');
    if (await bg() === light) throw new Error('Auto no siguió al sistema oscuro');
    await p.emulateMedia({ colorScheme: 'light' });
    console.log('Tema: Auto / Claro / Oscuro OK');
  }
  // por defecto los reportes no traen los ítems que coinciden: lo elige el usuario
  if (await p.isChecked('#optOk')) throw new Error('el tilde «Incluir los ítems que coinciden» tiene que arrancar desmarcado');
  // inicio: tipos STAR · IAC · SID · WAC (STAR elegido) y «Reporte - carta - tabla» primero y elegido
  {
    const ty = await p.$$eval('#types button', x => x.map(b => b.textContent + (b.getAttribute('aria-pressed') === 'true' ? '*' : '')));
    if (ty.join(' ') !== 'STAR* IAC SID WAC') throw new Error('tipos al inicio: ' + ty.join(' '));
    const md = await p.$$eval('#modes button', x => x.map(b => b.textContent + (b.getAttribute('aria-pressed') === 'true' ? '*' : '')));
    if (md[0] !== 'Reporte - carta - tabla*' || md.some(m => /Reporte vs tabla|Carta vs tabla/.test(m))) throw new Error('modos al inicio: ' + md.join(' | '));
    const h1 = await p.textContent('h1'), want = (process.env.PAGE || 'index.html') === 'eana.html' ? 'COMPARADOR EANA' : 'COMPARADOR';
    if (h1 !== want || await p.title() !== want) throw new Error(`título: «${h1}» / «${await p.title()}», se esperaba «${want}»`);
    console.log('inicio:', ty.join(' '), '|', md.join(' | '), '|', h1);
  }
  await p.click('#types button[data-t=sid]');
  await p.click('#modes button[data-m=all]');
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
  // las dos checklists en cualquier comparación (acá carta vs carta, sin reporte): sin S automática
  await p.waitForSelector('#chk:not([hidden]) .chkRow', { timeout: 30000 });
  if (await p.isHidden('#dlChk') || await p.isHidden('#dlVi')) throw new Error('faltan las dos checklists en «Todo»');
  if (await p.$$eval('#chk .chkRow', rs => rs.some(r => r.classList.contains('stS')))) throw new Error('sin reporte la checklist no pone S sola');
  { const d = p.waitForEvent('download', { timeout: 60000 }); await p.click('#dlVi'); console.log('verificación en «Todo»:', (await d).suggestedFilename()); }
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
    await p.click('[data-theme-set=dark]'); await p.waitForTimeout(300);
    await p.evaluate(() => document.querySelector('#res').scrollIntoView());
    await p.screenshot({ path: path.join(shots, 'web-cc-oscuro.png') });
    await p.evaluate(() => scrollTo(0, 0)); await p.screenshot({ path: path.join(shots, 'web-top-oscuro.png') });
    await p.click('[data-theme-set=auto]');
    await p.screenshot({ path: path.join(shots, 'web-top-claro.png') });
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
    // «Reporte - carta - tabla» con reporte y carta: compara esos dos
    const pairsRC = await p.textContent('#pairs');
    if (!pairsRC.includes('Reporte + carta ·')) throw new Error('con reporte y carta tiene que emparejarlos: ' + pairsRC);
    await p.click('#modes button[data-m=cc]');
    if (await p.isVisible('#slotC') || await p.isVisible('#slotT')) throw new Error('los casilleros de hoja de texto y ARINC 424 solo van en «Reporte - carta - tabla»');
    await p.click('#modes button[data-m=rc]');
    if (!(await p.isVisible('#slotC')) || !(await p.isVisible('#slotT'))) throw new Error('faltan los casilleros de hoja de texto y ARINC 424 en «Reporte - carta - tabla»');
    // la hoja de texto y la ARINC se cargan aparte y no pisan la carta
    await p.setInputFiles('#fileT', sadf[2]);
    await p.waitForFunction(() => document.querySelector('#nameT').textContent.includes('sadf-texto'), null, { timeout: 60000 });
    console.log(await p.textContent('#nameT'));
    await p.setInputFiles('#fileC', sadf[3]);
    await p.waitForFunction(() => /1 tablas/.test(document.querySelector('#nameC').textContent), null, { timeout: 60000 });
    if (!(await p.textContent('#nameB')).includes('sadf-carta')) throw new Error('cargar la hoja de texto o la ARINC borró la carta');
    console.log(await p.textContent('#nameC'));
    const slots = async () => Object.fromEntries(await Promise.all(['A', 'B', 'C', 'T'].map(async k => [k, (await p.textContent('#name' + k)).split(' · ')[0]])));
    if (!(await p.textContent('#pairs')).includes('Reporte + carta + tabla ·')) throw new Error('con los tres archivos el par tiene que decir «Reporte + carta + tabla»');
    // sin el reporte, el mismo modo compara carta con tabla
    await p.click('#delA');
    if (!(await p.textContent('#pairs')).includes('Carta + tabla ·') || await p.isDisabled('#go')) throw new Error('sin reporte tiene que emparejar carta con tabla: ' + await p.textContent('#pairs'));
    await p.click('#go');
    await p.waitForFunction(() => document.querySelector('#res').classList.contains('show') && !document.querySelector('#busy').classList.contains('on'), null, { timeout: 120000 });
    await p.waitForSelector('#view .tabcap', { timeout: 30000 });
    const ctCaps = await p.$$eval('#view .tabcap', x => x.map(e => e.textContent));
    if (!(await p.$('#view .cv canvas')) || !ctCaps.some(c => /^Tabla C/.test(c))) throw new Error('carta + tabla no mostró la carta B y la tabla C: ' + ctCaps.join(' | '));
    console.log('carta + tabla:', await p.textContent('#resTitle'), '|', ctCaps.join(' | '));
    // vuelve el reporte: cada archivo en su casillero
    await p.setInputFiles('#fileA', sadf[0]);
    await p.waitForFunction(() => document.querySelector('#nameA').textContent.includes('reporte'), null, { timeout: 60000 });
    let sl = await slots();
    if (sl.A !== 'sadf-reporte.pdf' || sl.B !== 'sadf-carta.pdf' || sl.T !== 'sadf-texto.pdf' || sl.C !== 'sadf-tabla.pdf' || await p.isVisible('#parked')) throw new Error('los archivos no están en su casillero: ' + JSON.stringify(sl));
    // una carta soltada por error en el casillero del reporte va sola al de la carta
    await p.click('#delB');
    await p.setInputFiles('#fileA', sadf[1]);
    await p.waitForFunction(() => document.querySelector('#nameB').textContent.includes('sadf-carta'), null, { timeout: 60000 });
    if (!(await p.textContent('#nameA')).includes('sadf-reporte')) throw new Error('la carta soltada en A pisó el reporte');
    console.log('casilleros por tipo de archivo: ok');
    await p.click('#go');
    await p.waitForFunction(() => document.querySelector('#res').classList.contains('show') && !document.querySelector('#busy').classList.contains('on'), null, { timeout: 120000 });
    console.log(await p.textContent('#resTitle'));
    const txt = await p.textContent('#list');
    // carta + reporte + ARINC: el resultado junta las tres comparaciones de a pares
    for (const via of ['reporte vs carta', 'reporte vs tabla']) if (!txt.includes(via)) throw new Error('falta en la lista de los tres archivos: ' + via);
    if (!(await p.$('#view .cv canvas'))) throw new Error('falta la carta en la vista de los tres archivos');
    // con la ARINC del casillero C: coordenadas de la tabla controladas y sin avisos de altitud por tramo
    if (txt.includes('Altitud máxima por tramo')) throw new Error('el resultado no usó la ARINC 424 (siguen los avisos de altitud por tramo)');
    for (const want of ['CURSE', "369'", "S 34°25'42.97\""]) if (!txt.includes(want)) throw new Error('falta en la lista de reporte vs carta: ' + want);
    // la diferencia de texto de la hoja de texto se ve marcada sobre esa hoja, debajo de la carta
    await p.waitForSelector('#view .cv.sheet canvas', { timeout: 30000 });
    if (!(await p.textContent('#view')).includes('Hoja de texto')) throw new Error('falta el rótulo de la hoja de texto en la vista');
    // la tabla con sus círculos va debajo de la carta; la barra «Ir a» lleva a cada imagen y tocar una fila de la tabla lleva a su celda
    {
      if (!(await p.textContent('#modes')).includes('Reporte - carta - tabla')) throw new Error('el modo tiene que llamarse «Reporte - carta - tabla»');
      const caps = await p.$$eval('#view .tabcap', x => x.map(e => e.textContent));
      if (!/^Tabla C/.test(caps[0] || '')) throw new Error('la tabla tiene que ir justo debajo de la carta: ' + caps.join(' | '));
      const jump = await p.$$eval('#view .jump button', x => x.map(e => e.textContent));
      if (jump.length < 3 || !jump.some(j => /^Tabla C/.test(j))) throw new Error('falta la barra para saltar a carta, tabla y hoja de texto: ' + jump.join(' | '));
      await p.locator('#list tr.f', { hasText: 'Coordenadas (tabla)' }).first().click();
      // tocar la fila abre arriba de la vista el detalle: recortes ampliados del reporte y de la tabla en el lugar del dato, nítidos
      await p.waitForSelector('#view .det .dt canvas', { timeout: 30000 });
      const det = await p.$$eval('#view .det .dt', x => x.map(e => ({ doc: e.querySelector('.cap b').textContent, w: e.querySelector('canvas').width, cw: e.querySelector('canvas').getBoundingClientRect().width })));
      if (!det.some(d => d.doc === 'reporte') || !det.some(d => d.doc === 'tabla')) throw new Error('el detalle de una coordenada de la tabla tiene que mostrar el reporte y la tabla: ' + JSON.stringify(det));
      if (det.some(d => d.w < 1.5 * d.cw)) throw new Error('los recortes del detalle no están dibujados en alta resolución: ' + JSON.stringify(det));
      if (await p.evaluate(() => { const v = document.querySelector('#view'), d = v.querySelector('.det'); return d.getBoundingClientRect().top - v.getBoundingClientRect().top > 140; })) throw new Error('la vista no abrió en el detalle');
      // el reporte también aparece en la vista, con su dato encerrado, y en la barra «Ir a»
      if (!(await p.$$eval('#view .tabcap', x => x.some(e => /^Reporte A/.test(e.textContent))))) throw new Error('falta la página del reporte en la vista');
      if (!(await p.$$eval('#view .jump button', x => x.some(e => /^Reporte/.test(e.textContent))))) throw new Error('falta el reporte en la barra «Ir a»');
      // tocar un recorte abre el visor en esa hoja completa; ‹ › pasan solo entre los recortes del hallazgo
      await p.locator('#view .det .dt canvas').first().click();
      await p.waitForFunction(() => !document.querySelector('#zoom').hidden && document.querySelector('#zStage canvas') && /^N° \d+ · Reporte/.test(document.querySelector('#zTitle').textContent), null, { timeout: 30000 });
      if (!/de 2$/.test((await p.textContent('#zTitle')).trim())) throw new Error('desde el detalle, el visor tiene que recorrer solo sus recortes: ' + await p.textContent('#zTitle'));
      await p.keyboard.press('Escape');
      await p.locator('#list tr.f', { hasText: 'Coordenadas (tabla)' }).first().click(); // deseleccionar
      // tocar la carta abre el visor ampliado en alta resolución; + acerca, › pasa a la tabla, Esc cierra y devuelve el foco
      {
        const thumb = await p.$eval('#view .cv canvas', c => c.getBoundingClientRect().width);
        await p.locator('#view .cv canvas').first().click({ position: { x: thumb / 2, y: 150 } });
        await p.waitForFunction(() => !document.querySelector('#zoom').hidden && document.querySelector('#zStage canvas'), null, { timeout: 30000 });
        const z = await p.evaluate(() => ({ w: document.querySelector('#zStage canvas').width, t: document.querySelector('#zTitle').textContent, pct: parseInt(document.querySelector('#zPct').textContent), f: document.activeElement.id }));
        if (z.w < 2 * thumb || !/^Carta/.test(z.t) || z.f !== 'zClose') throw new Error('el visor no abrió la carta ampliada: ' + JSON.stringify(z));
        await p.click('#zIn'); if (parseInt(await p.textContent('#zPct')) <= z.pct) throw new Error('el botón + no acercó');
        await p.click('#zFit'); if ((await p.textContent('#zPct')) !== '100 %') throw new Error('Ajustar no volvió al 100 %');
        await p.click('#zNext'); await p.waitForFunction(() => /^Tabla C/.test(document.querySelector('#zTitle').textContent) && document.querySelector('#zStage canvas'), null, { timeout: 30000 });
        await p.keyboard.press('Escape'); if (!(await p.isHidden('#zoom'))) throw new Error('Esc no cerró el visor');
        // el botón «Ampliar» (teclado) abre la tabla
        await p.evaluate(() => [...document.querySelectorAll('#view .cv')].find(b => /Tabla C/.test(b._label || ''))?.querySelector('.zbtn').click());
        await p.waitForFunction(() => !document.querySelector('#zoom').hidden && /^Tabla C/.test(document.querySelector('#zTitle').textContent));
        await p.click('#zClose'); if (!(await p.isHidden('#zoom'))) throw new Error('✕ no cerró el visor');
      }
      // filtro «Qué hay que corregir en»: Tabla deja solo lo de la tabla (lista y vista); Carta, solo lo de la carta
      if (await p.isHidden('#whoBar')) throw new Error('falta el filtro Todo / Carta / Tabla con los tres archivos');
      const nAll = await p.$$eval('#list tr.f', x => x.length);
      await p.click('#whoBar [data-who=tabla]');
      const tabTxt = await p.textContent('#list'), nTab = await p.$$eval('#list tr.f', x => x.length);
      if (!tabTxt.includes('LANDA') || tabTxt.includes('CURSE') || nTab >= nAll) throw new Error('el filtro Tabla no dejó solo lo de la tabla');
      if (await p.$('#view .cv canvas') && (await p.$$eval('#view .tabcap', x => x.length)) < 1) throw new Error('con el filtro Tabla falta la tabla en la vista');
      await p.click('#whoBar [data-who=carta]');
      const carTxt = await p.textContent('#list');
      if (!carTxt.includes('CURSE') || carTxt.includes('Coordenadas (tabla)')) throw new Error('el filtro Carta no dejó solo lo de la carta');
      if (shots) {
        await p.click('#whoBar [data-who=tabla]');
        await p.evaluate(() => document.querySelector('#res').scrollIntoView()); await p.screenshot({ path: path.join(shots, 'web-who-tabla.png') });
        const dlw = p.waitForEvent('download', { timeout: 60000 }); await p.click('#dlPdf'); const dw = await dlw;
        if (!/^registro-diferencias-tabla-/.test(dw.suggestedFilename())) throw new Error('el PDF filtrado tiene que decir «tabla» en el nombre: ' + dw.suggestedFilename());
        await dw.saveAs(path.join(shots, dw.suggestedFilename()));
      }
      await p.click('#whoBar [data-who=all]');
      if ((await p.$$eval('#list tr.f', x => x.length)) !== nAll) throw new Error('Todo no volvió a mostrar la lista completa');
      console.log(`filtro qué corregir: todo ${nAll}, tabla ${nTab}`);
      console.log('vista del trío: tabla debajo de la carta, barra', jump.join(' | '));
    }
    if (shots) { await p.evaluate(() => document.querySelector('#res').scrollIntoView()); await p.screenshot({ path: path.join(shots, 'web-rc.png'), fullPage: false }); }
    const dl2 = p.waitForEvent('download', { timeout: 60000 });
    await p.click('#dlPdf');
    { const d2 = await dl2; console.log('PDF reporte vs carta:', d2.suggestedFilename()); if (shots) await d2.saveAs(path.join(shots, 'rc-' + d2.suggestedFilename())); }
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
      // la sección de abajo (ítems no satisfactorios y otras consideraciones) la arma el usuario: arranca vacía, con sugerencias
      const nN = marks.filter(m => m === 'stN').length, nNs = await p.$$eval('#chkEnd .chkNs', x => x.length);
      if (nNs !== nN) throw new Error(`una fila de corrección por ítem N: ${nNs} vs ${nN}`);
      if (await p.inputValue('#chkOther') || (await p.$$eval('#chkEnd [data-ns]', x => x.map(t => t.value).join(''))) !== '') throw new Error('la sección de observaciones tiene que arrancar vacía');
      const sOther = p.locator('#chkEnd [data-sug^="o:"]'), nSug = await sOther.count();
      if (nSug < 2) throw new Error('faltan sugerencias para «Otras consideraciones»');
      await sOther.nth(1).click();
      const pick = (await sOther.nth(1).textContent()).trim(), skip = (await sOther.nth(0).textContent()).trim();
      if ((await p.inputValue('#chkOther')).trim() !== pick) throw new Error('tocar una sugerencia tiene que agregarla al texto');
      const ns0 = p.locator('#chkEnd .chkNs').first();
      await ns0.locator('[data-sug]').first().click();
      await ns0.locator('textarea').fill((await ns0.locator('textarea').inputValue()) + '\nCorregir según el reporte (prueba)');
      {
        const d = p.waitForEvent('download', { timeout: 60000 }); await p.click('#chkWord');
        const JSZip = require('jszip'), z = await JSZip.loadAsync(require('fs').readFileSync(await (await d).path()));
        const x = await z.file('word/document.xml').async('string'), xe = t => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
        if (!x.includes('Corregir según el reporte (prueba)')) throw new Error('el Word no tomó la corrección escrita por el usuario');
        if (!x.includes(xe(pick).slice(0, 40)) && !x.includes(pick.slice(0, 40))) throw new Error('el Word no tomó la sugerencia elegida');
        if (x.includes(xe(skip).slice(0, 60)) || x.includes(skip.slice(0, 60))) throw new Error('el Word escribió una sugerencia que el usuario no eligió');
      }
      console.log('observaciones armadas por el usuario: ok');
      if (shots) { await p.locator('#chkEnd').scrollIntoViewIfNeeded(); await p.locator('#chkEnd').screenshot({ path: path.join(shots, 'web-chk-obs.png') }); }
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
        } else {
          // el apartado 1 lo numera Word solo: en el PDF los números tienen que salir igual
          const pd = await require('pdfjs-dist/legacy/build/pdf.js').getDocument({ data: new Uint8Array(require('fs').readFileSync(await f.path())), isEvalSupported: false, verbosity: 0 }).promise, tx = [];
          for (let i = 1; i <= pd.numPages; i++) tx.push(...(await (await pd.getPage(i)).getTextContent()).items.map(t => t.str.trim()));
          if (tx.some(t => /^P[aá]gina \d+ de \d+$/.test(t))) throw new Error('el PDF arrastra el número de página guardado en la plantilla');
          const falta = vi.map(v => v[0]).filter(n => /^\d+\.\d+$/.test(n) && !tx.includes(n));
          if (!vi.some(v => v[0] === '1.1') || falta.length) throw new Error('ítems sin número en el PDF de la verificación: ' + falta.join(' '));
        }
      }
      // Draft uno solo por carta: se escribe en la VI y la LRC sale con el mismo; Estado lo elige el usuario
      await p.fill('#chkDraft', 'b'); await p.fill('#chkEstado', 'Aprobado con observaciones');
      {
        const d = p.waitForEvent('download', { timeout: 60000 }); await p.click('#chkWord'); const f = await d;
        const x = await (await require('jszip').loadAsync(require('fs').readFileSync(await f.path()))).file('word/document.xml').async('string');
        if (f.suggestedFilename() !== 'sadf-carta_LVL_Draft_B.docx' || !x.includes('Aprobado con observaciones') || !/<w:t[^>]*>B<\/w:t>/.test(x)) throw new Error('la VI no tomó el Draft B o el Estado: ' + f.suggestedFilename());
      }
      await p.click('#chk [data-chkw=lrc]');
      await p.waitForSelector('#chkCart', { timeout: 30000 });
      if (await p.inputValue('#chkDraft') !== 'B') throw new Error('la LRC tiene que tomar el Draft escrito en la VI');
      {
        const d = p.waitForEvent('download', { timeout: 60000 }); await p.click('#chkWord'); const f = await d;
        const x = await (await require('jszip').loadAsync(require('fs').readFileSync(await f.path()))).file('word/document.xml').async('string');
        if (f.suggestedFilename() !== 'sadf-carta_LRC_Draft_B_Cartografía.docx' || !/DRAFT:\s*(<[^>]+>\s*)*B</.test(x)) throw new Error('la LRC no salió con Draft B: ' + f.suggestedFilename());
      }
      // reporte y tabla, sin carta: el mismo modo compara reporte con tabla (A = reporte, C = ARINC 424)
      await p.click('#delB'); if (await p.isVisible('#delT')) await p.click('#delT');
      const rtA = await p.textContent('#nameA'), rtC = await p.textContent('#nameC');
      if (!rtA.startsWith('sadf-reporte.pdf') || !rtC.startsWith('sadf-tabla.pdf')) throw new Error(`reporte + tabla no ubicó reporte y ARINC: ${rtA} | ${rtC}`);
      if (!(await p.textContent('#pairs')).includes('Reporte + tabla ·')) throw new Error('sin carta tiene que emparejar reporte con tabla');
      await p.click('#go');
      await p.waitForFunction(() => document.querySelector('#res').classList.contains('show') && !document.querySelector('#busy').classList.contains('on'), null, { timeout: 120000 });
      const rtT = await p.textContent('#resTitle'), rtL = await p.textContent('#list');
      console.log('reporte vs tabla:', rtT);
      if (!/LANDA/.test(rtL) || !/Coordenadas \(tabla\)/.test(rtL)) throw new Error('reporte + tabla no encontró la diferencia de coordenadas de LANDA');
      await p.waitForSelector('#view .cv canvas', { timeout: 30000 });
      if (shots) { await p.evaluate(() => document.querySelector('#res').scrollIntoView()); await p.screenshot({ path: path.join(shots, 'web-rt.png'), fullPage: false }); }
      await p.waitForSelector('#chk [data-chkw=vi]', { timeout: 30000 });
      await p.click('#chk [data-chkw=vi]');
      await p.waitForSelector('#chk .chkSec', { timeout: 30000 });
      if (!(await p.$('#chk [data-chkw=lrc]')) || await p.isHidden('#dlChk')) throw new Error('«Reporte vs tabla» también tiene que ofrecer la checklist cartográfica');
      for (const id of ['#dlVi', '#dlPdf']) {
        const d = p.waitForEvent('download', { timeout: 60000 }); await p.click(id);
        const dd = await d, n = dd.suggestedFilename(); console.log('reporte vs tabla:', n);
        if (shots) await dd.saveAs(path.join(shots, 'rt-' + n));
        if (id === '#dlVi' && n !== 'sadf-tabla_LVL_Draft_A.docx') throw new Error('nombre de la VI en reporte vs tabla: ' + n);
      }
    } else console.log('(sin plantilla STAR en plantillas/: se prueba solo el aviso)');
  } else console.log('(sin muestras SADF: se salta reporte vs carta)');
  // Obstáculos: XML y KMZ de FPDAM. Se arman acá con los obstáculos del propio reporte (los archivos reales no se versionan)
  const dp = ['reporte', 'carta', 'tabla'].map(n => path.join(root, 'samples', `dp35-iac-${n}.pdf`));
  if (dp.every(f => require('fs').existsSync(f))) {
    const E = require('../src/engine.js'), pdfjs = require('pdfjs-dist/legacy/build/pdf.js'), fsx = require('fs');
    const D = await E.readDocument(await pdfjs.getDocument({ data: new Uint8Array(fsx.readFileSync(dp[0])), isEvalSupported: false, verbosity: 0 }).promise, 'iac');
    const ob = [...new Map([...D.reports.values()][0].obstacles.filter(o => !o.dtm).map(o => [o.obst, o])).values()];
    const el = (o, plus) => (o.elev / 3.280839895 - 1 + (plus && /^47$/.test(o.obst) ? 5 : 0)).toFixed(4); // al obstáculo 47 se le cambia la elevación en el XML «malo»
    const xml = plus => '<x xmlns:aixm="http://www.aixm.aero/schema/5.1">' + ' '.repeat(5 << 20) + ob.map(o => `<aixm:VerticalStructure><aixm:name>${o.obst}</aixm:name><gml:pos>${o.coord.lat} ${o.coord.lon}</gml:pos><aixm:elevation uom="M">${el(o, plus)}</aixm:elevation><aixm:verticalAccuracy uom="M">1</aixm:verticalAccuracy></aixm:VerticalStructure>`).join('') + '</x>';
    const pt = o => `<Placemark><name>${o.obst} OTHER</name><description>OTHER</description><Point><altitudeMode>absolute</altitudeMode><coordinates>${o.coord.lon},${o.coord.lat},${el(o)}</coordinates></Point></Placemark>`;
    const kml = '<kml><Document><Folder><name>Obstacles</name>' + ob.map(o => `<Folder><name>${o.obst} OTHER</name>${pt(o)}</Folder>`).join('') + '</Folder></Document></kml>';
    const Z = new (require('jszip'))(); Z.file('doc.kml', kml);
    const F = { ok: { name: 'obst.xml', mimeType: 'text/xml', buffer: Buffer.from(xml(false)) }, mal: { name: 'obst.xml', mimeType: 'text/xml', buffer: Buffer.from(xml(true)) }, kmz: { name: 'obst.kmz', mimeType: 'application/vnd.google-earth.kmz', buffer: await Z.generateAsync({ type: 'nodebuffer' }) }, nada: { name: 'otro.xml', mimeType: 'text/xml', buffer: Buffer.from('<a/>') } };
    const idle = () => p.waitForFunction(() => !document.querySelector('#busy').classList.contains('on'), null, { timeout: 120000 });
    const go = async () => { await p.click('#go'); await p.waitForFunction(() => document.querySelector('#res').classList.contains('show') && !document.querySelector('#busy').classList.contains('on'), null, { timeout: 120000 }); return p.textContent('#list'); };
    await p.reload(); await p.waitForFunction(() => !!window.pdfjsLib, null, { timeout: 30000 });
    await p.click('#types button[data-t=iac]');
    // un XML que no es de obstáculos se rechaza con aviso
    await p.setInputFiles('#fileO', F.nada); await p.waitForFunction(() => /no tiene obstáculos/.test(document.querySelector('#toast').textContent), null, { timeout: 30000 });
    // reporte solo + KMZ (soltado en el casillero del reporte: va solo al suyo)
    await p.setInputFiles('#fileA', dp[0]); await p.waitForFunction(() => /reporte/.test(document.querySelector('#nameA').textContent), null, { timeout: 60000 });
    await p.setInputFiles('#fileA', F.kmz); await p.waitForFunction(() => /obst\.kmz/.test(document.querySelector('#nameO').textContent), null, { timeout: 30000 }); await idle();
    if (!(await p.textContent('#nameA')).includes('dp35-iac-reporte')) throw new Error('el KMZ pisó el reporte');
    if (!(await p.textContent('#pairs')).includes('Reporte + obstáculos ·')) throw new Error('reporte y obstáculos no se emparejaron');
    await go(); if (await p.textContent('#resTitle') !== 'Todo coincide') throw new Error('reporte vs KMZ: ' + await p.textContent('#resTitle'));
    // los tres PDF + XML con un obstáculo distinto
    await p.setInputFiles('#fileB', dp.slice(1)); await p.waitForFunction(() => /carta/.test(document.querySelector('#nameB').textContent) && /tabla/.test(document.querySelector('#nameC').textContent), null, { timeout: 60000 }); await idle();
    await p.setInputFiles('#fileO', F.mal); await p.waitForFunction(() => /obst\.xml/.test(document.querySelector('#nameO').textContent), null, { timeout: 30000 }); await idle();
    let l = await go();
    if (!/Obstáculos vs reporte/.test(l) || !/Obstáculos vs carta/.test(l) || !/Elevación del obstáculo/.test(l)) throw new Error('falta el control de obstáculos en la lista');
    const bad = await p.$$eval('#list tr.f', x => x.map(r => r.textContent).filter(t => /obstáculos vs reporte/.test(t)));
    if (bad.length !== 1 || !/Obstáculo 47/.test(bad[0]) || !/reporte/.test(bad[0])) throw new Error('la elevación cambiada del obstáculo 47: ' + bad.join(' | '));
    await p.locator('#list tr.f', { hasText: 'Elevación del obstáculo' }).first().click(); await p.waitForSelector('#view .det .dt canvas', { timeout: 30000 });
    if (!/Archivo de obstáculos:/.test(await p.textContent('#view .det'))) throw new Error('el detalle no dice qué trae el archivo de obstáculos');
    if (shots) await p.screenshot({ path: path.join(shots, 'web-obst.png') });
    const d = p.waitForEvent('download', { timeout: 60000 }); await p.click('#dlPdf'); await d;
    // el XML corregido reemplaza al anterior, y los obstáculos se pueden quitar
    await p.setInputFiles('#fileO', F.ok); await idle(); await p.waitForFunction(() => !document.querySelector('#res').classList.contains('show')); l = await go();
    if (/Elevación del obstáculo/.test(l)) throw new Error('el XML nuevo no reemplazó al anterior');
    await p.click('#delO'); l = await go(); if (/Obstáculos vs/.test(l) || /obst\./.test(await p.textContent('#nameO'))) throw new Error('eliminar los obstáculos no los sacó de la comparación');
    await p.click('#modes button[data-m=cc]'); if (await p.isVisible('#slotO')) throw new Error('el casillero de obstáculos solo va en «Reporte - carta - tabla»');
    console.log('obstáculos XML / KMZ: ok');
  } else console.log('(sin muestras de la RWY 35: se saltan los obstáculos)');
  // Comentarios del revisor: la carta comentada, y después la corregida (PDF armados acá)
  {
    const N = require('./note-pdf.js'), f = (name, buffer) => ({ name, mimeType: 'application/pdf', buffer }), v1 = f('carta-v1.pdf', N.V1), v2 = f('carta-v2.pdf', N.V2);
    const idle = () => p.waitForFunction(() => !document.querySelector('#busy').classList.contains('on'), null, { timeout: 60000 });
    const go = async () => { await p.click('#go'); await p.waitForFunction(() => document.querySelector('#res').classList.contains('show') && !document.querySelector('#busy').classList.contains('on'), null, { timeout: 60000 }); return (await p.textContent('#list .kinds')).replace(/\s+/g, ' '); };
    const need = (t, re, q) => { if (!re.test(t)) throw new Error(q + ': ' + t); };
    await p.reload(); await p.waitForFunction(() => !!window.pdfjsLib, null, { timeout: 30000 }); await p.click('#types button[data-t=sid]');
    await p.setInputFiles('#fileB', v1); await p.waitForFunction(() => /carta-v1/.test(document.querySelector('#nameB').textContent), null, { timeout: 30000 }); await idle();
    need(await p.textContent('#nameB'), /7 comentarios del revisor/, 'el casillero no dice cuántos comentarios tiene');
    need(await p.textContent('#pairs'), /Carta \+ comentarios/, 'la carta comentada sola no se puede revisar');
    need(await go(), /5 para corregir.*2 para mirar a ojo/, 'lista de lo pedido');
    // la versión corregida va a B y la comentada pasa sola a su casillero
    await p.setInputFiles('#fileB', v2); await p.waitForFunction(() => /carta-v2/.test(document.querySelector('#nameB').textContent), null, { timeout: 30000 }); await idle();
    need(await p.textContent('#nameN'), /carta-v1\.pdf · 7 comentarios/, 'la carta comentada no pasó a su casillero');
    need(await go(), /3 corregidos.*2 sin corregir.*2 para mirar a ojo/, 'control de los comentarios');
    await p.locator('#list tr.f', { hasText: "299'" }).first().click(); await p.waitForFunction(() => document.querySelectorAll('#view .det .dt canvas').length === 2, null, { timeout: 30000 });
    need(await p.textContent('#view .det'), /carta comentada/i, 'el detalle no muestra la marca del revisor');
    if (shots) await p.screenshot({ path: path.join(shots, 'web-comentarios.png') });
    if (/Persona Revisora/.test(await p.textContent('body'))) throw new Error('aparece el nombre del revisor');
    const d = p.waitForEvent('download', { timeout: 60000 }); await p.click('#dlPdf'); await d;
    // soltadas juntas, o en su casillero a mano: mismo resultado
    await p.click('#delN'); await p.click('#delB'); await p.setInputFiles('#fileB', [v2, v1]); await p.waitForFunction(() => /carta-v1/.test(document.querySelector('#nameN').textContent) && /carta-v2/.test(document.querySelector('#nameB').textContent), null, { timeout: 30000 }); await idle();
    await p.click('#delN'); await p.setInputFiles('#fileN', v1); await p.waitForFunction(() => /carta-v1/.test(document.querySelector('#nameN').textContent), null, { timeout: 30000 }); await idle();
    need(await go(), /3 corregidos/, 'cargada a mano');
    // carta vs carta: los comentarios de A se controlan en B
    await p.reload(); await p.waitForFunction(() => !!window.pdfjsLib, null, { timeout: 30000 }); await p.click('#types button[data-t=sid]'); await p.click('#modes button[data-m=cc]');
    if (await p.isVisible('#slotN')) throw new Error('el casillero de la carta comentada solo va en «Reporte - carta - tabla»');
    await p.setInputFiles('#fileA', v1); await p.waitForFunction(() => /carta-v1/.test(document.querySelector('#nameA').textContent), null, { timeout: 30000 }); await idle();
    await p.setInputFiles('#fileB', v2); await p.waitForFunction(() => /carta-v2/.test(document.querySelector('#nameB').textContent), null, { timeout: 30000 }); await idle();
    need(await go(), /3 corregidos.*2 sin corregir/, 'carta vs carta');
    console.log('comentarios del revisor: ok');
  }
  console.log('errores de consola:', errs.length ? errs : 'ninguno');
  await b.close();
  if (errs.length) process.exit(1);
})().catch(e => { console.error(e); process.exit(1); });
