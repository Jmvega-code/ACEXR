// node tests/smoke.cjs con Playwright y Chromium. BROWSER_CHANNEL=msedge usa Edge.
'use strict';
const assert = require('node:assert/strict');
const {existsSync} = require('node:fs');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {chromium} = require('playwright');
const daily = require('../data/acexr_daily.json');

const root = path.resolve(__dirname, '..');
const build = path.join(root, '_site');
const publicDir = existsSync(build) ? build : root;
const local = pathToFileURL(path.join(root, 'index.html')).href;
const site = 'http://127.0.0.1/ACEXR/';
const days = daily.days;
const stages = day => day.best.filter(b => !b.match_total);
const rows = days.flatMap(d => d.best);
const names = new Set(rows.map(b => b.challenge));
const catalog = new Set(rows.filter(b => !b.match_total).map(b => b.challenge));
const sample = days.findIndex(day => stages(day).length > 1 && stages(day).some(b => daily.photos[b.challenge]));

// Simula el subdirectorio de Pages con archivos reales, sin un servidor ni red externa.
async function serve(route) {
  const url = route.request().url();
  assert.ok(url.startsWith(site), 'Ruta fuera del sitio: ' + url);
  const file = decodeURIComponent(new URL(url).pathname.slice('/ACEXR/'.length)) || 'index.html';
  const target = path.resolve(publicDir, file);
  assert.ok(target.startsWith(publicDir + path.sep));
  await route.fulfill({path: target});
}

async function fit(page) {
  await page.evaluate(() => document.fonts.ready);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  assert.ok(overflow <= 1, 'Desbordamiento horizontal de ' + overflow + ' px');
}

async function theme(page) {
  const button = page.locator('#theme[aria-pressed]');
  async function check(amber) {
    assert.equal(await button.getAttribute('aria-pressed'), String(amber));
    assert.equal(await page.evaluate(() => document.body.classList.contains('amber')), amber);
  }
  await check(false); // Lima al abrir un perfil nuevo.
  await button.click();
  await check(true);
  await page.reload();
  await check(true);
  await button.click();
  await check(false);
}

async function session(page) {
  const el = q => page.locator(q);
  await el('#date').waitFor({state: 'attached'});
  assert.equal(await el('#date option').count(), days.length);
  for (const i of new Set([(sample + 1) % days.length, sample])) {
    await el('#date').selectOption(String(i));
    const day = days[i];
    const items = stages(day);
    const matches = day.best.length - items.length;
    assert.equal(await el('.result').count(), items.length || matches, day.date);
    if (matches && items.length) {
      await el('[data-kind="1"]').click();
      assert.equal(await el('.result').count(), matches);
      await el('[data-kind="0"]').click();
    }
  }
  const items = stages(days[sample]);
  await el('#filter').selectOption('pb');
  assert.equal(await el('.result').count(), items.filter(b => b.pb).length);
  await el('#filter').selectOption('below');
  const below = items.filter(b => b.gold_threshold != null && b.hit_factor != null && b.hit_factor < b.gold_threshold);
  assert.equal(await el('.result').count(), below.length);
  await el('#filter').selectOption('all');
  assert.equal(await el('.result').count(), items.length);
  await fit(page);

  if (await el('.chart-switch').isVisible()) await el('.chart-switch').click();
  const plot = el('#mainPlot');
  await plot.locator('svg').waitFor();
  await plot.press('Home');
  assert.equal(await plot.getAttribute('aria-valuenow'), '1');
  await plot.press('ArrowRight');
  assert.equal(await plot.getAttribute('aria-valuenow'), String(Math.min(2, items[0].attempts)));
  await plot.press('End');
  assert.equal(await plot.getAttribute('aria-valuenow'), String(items[0].attempts));
  await el('[data-shift="1"]').press('Enter');
  await el('.primary').press('Enter');
  await el('dialog[open]').waitFor();
  assert.equal(await el('#modal-title').textContent(), items[1].challenge);
  await page.keyboard.press('Escape');
  await el('dialog[open]').waitFor({state: 'hidden'});
  assert.ok(await el('.primary').evaluate(e => e === document.activeElement));
}

async function navigation(page) {
  await page.click('[data-page="catalog"]');
  assert.equal(await page.locator('.tile').count(), catalog.size);
  await fit(page);
  const name = [...catalog].find(n => daily.stage_maps[n] && daily.photos[n]);
  assert.ok(name, 'Se necesita un stage con foto y plano para probar el detalle');
  await page.fill('#find', name);
  await page.locator('.tile').filter({has: page.getByText(name, {exact: true})}).click();
  await page.click('[data-modal="map"]');
  await page.locator('#modalcontent .map-svg').waitFor();
  const key = page.locator('.map-key'), tips = page.locator('.coach');
  assert.ok(await key.locator('li').count() >= 3, 'La leyenda explica los símbolos del plano');
  assert.equal(await tips.getAttribute('open'), null);
  await tips.locator('summary').click();
  assert.equal(await tips.locator('p').nth(1).textContent(), daily.stage_tips[name].plan);
  await fit(page);
  assert.doesNotMatch(await page.innerHTML('#modalcontent'), /NaN|undefined/);
  await page.click('[data-modal="photo"]');
  await page.locator('.photo-full').evaluate(img => img.decode());
  await page.click('.history-link');
  const history = page.locator('#history');
  assert.equal(await history.inputValue(), name);
  assert.equal(await history.locator('option').count(), names.size);
  const best = rows.find(b => b.challenge === name).hist_best_ace;
  if (best != null) {
    assert.equal(await page.locator('.hist-picture strong').textContent(), best.toFixed(2).replace('.', ','));
  }
  const other = [...names].find(n => n !== name);
  await history.focus();
  await history.selectOption(other);
  assert.ok(await history.evaluate(e => e === document.activeElement), 'El selector perdió el foco');
  await page.locator('#historyPlot svg').waitFor();
  assert.equal(await page.locator('.historyrow').count(), rows.filter(b => b.challenge === other).length);
  await fit(page);
}

async function fallbacks(page) {
  // Simula errores solo en este navegador. El JSON y las fotos del repo quedan intactos.
  const images = site + 'images/**';
  await page.route(images, route => route.fulfill({status: 404, body: ''}));
  await page.reload();
  await page.selectOption('#date', String(sample));
  await page.locator('#main .no-img[role="img"]').first().waitFor();
  assert.equal(await page.locator('.result').count(), stages(days[sample]).length);
  await page.unroute(images);

  const json = site + 'data/acexr_daily.json';
  const empty = days.map((day, i) => i === 0 ? {...day, best: []} : day);
  await page.route(json, route => route.fulfill({json: {...daily, days: empty}}));
  await page.reload();
  await page.selectOption('#date', '0');
  await page.locator('#main .nothing').first().waitFor();
  assert.equal(await page.locator('.result').count(), 0);
  assert.equal(await page.locator('[role="alert"]').count(), 0);
  await page.unroute(json);

  await page.route(json, route => route.fulfill({json: {...daily, days: []}}));
  await page.reload();
  await page.locator('#main .nothing:not([role])').waitFor();
  assert.equal(await page.locator('.result').count(), 0);
  await page.unroute(json);

  await page.route(json, route => route.fulfill({contentType: 'application/json', body: '{'}));
  await page.reload();
  await page.locator('[role="alert"]').waitFor();
  assert.equal(await page.locator('.result').count(), 0);
  await page.unroute(json);
  await page.locator('[role="alert"] button').click();
  await page.locator('#date').waitFor({state: 'attached'});
}

async function main() {
  assert.ok(sample >= 0, 'Se necesita una sesión con dos stages y al menos una foto');
  const browser = await chromium.launch({headless: true, channel: process.env.BROWSER_CHANNEL || undefined});
  try {
    for (const mobile of [true, false]) {
      const errors = [];
      const page = await browser.newPage({
        locale: 'es-ES', isMobile: mobile, hasTouch: mobile, offline: mobile,
        viewport: mobile ? {width: 390, height: 844} : {width: 1440, height: 900}
      });
      page.setDefaultTimeout(6000);
      page.on('pageerror', error => errors.push(error.message));
      if (mobile) {
        page.on('request', req => { if (/^https?:/.test(req.url())) errors.push(req.url()); });
      } else {
        await page.route('**/*', serve);
      }
      await page.goto(mobile ? local : site);
      await theme(page);
      await session(page);
      await navigation(page);
      if (!mobile) await fallbacks(page);
      await page.close();
      assert.deepEqual(errors, []);
      console.log(mobile ? 'OK · móvil local sin conexión' : 'OK · escritorio /ACEXR/ y fallos simulados');
    }
  } finally {
    await browser.close();
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
