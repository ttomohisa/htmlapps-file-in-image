'use strict';
// Real Chromium integration checks for the generated standalone artifacts.
// Exercises native PNG/Canvas, File, Blob, Worker, WebCrypto, GZIP, and download APIs.
// No fixture files, external data, or network dependencies at application runtime.
const assert = require('node:assert/strict');
const { readFileSync, mkdirSync, writeFileSync } = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');
const { randomBytes } = require('node:crypto');

const root = path.resolve(__dirname, '..');
const out = path.join(root, 'test-results', 'real-file-flow');
mkdirSync(out, { recursive: true });
const artifacts = ['dist/index.html', 'dist/index.self-extract.html', 'file-in-image.html'];
const payload = Buffer.from(Array.from({ length: 18_437 }, (_, i) => (i * 73 + (i >> 3) * 37 + (i >> 7) * 11) & 255));
const password = 'Päßword-秘密-🔐';

async function makeCarrier(page, { transparent = false, width = 768, height = 512, mimeType = 'image/png' } = {}) {
  const base64 = await page.evaluate(({transparent, width, height, mimeType}) => {
    const canvas = document.createElement('canvas');
    canvas.width = width; canvas.height = height;
    const context = canvas.getContext('2d');
    const pixels = context.createImageData(width, height);
    for (let p = 0, off = 0; p < width * height; p++, off += 4) {
      pixels.data[off] = (p * 31 + (p >> 5) * 13) & 255;
      pixels.data[off + 1] = (p * 71 + (p >> 8) * 53) & 255;
      pixels.data[off + 2] = (p * 17 + (p >> 4) * 97) & 255;
      pixels.data[off + 3] = transparent ? 0 : 255;
    }
    context.putImageData(pixels, 0, 0);
    return canvas.toDataURL(mimeType).split(',')[1];
  }, { transparent, width, height, mimeType });
  return Buffer.from(base64, 'base64');
}
async function selectFile(page, selector, name, mimeType, buffer) {
  await page.locator(selector).setInputFiles({ name, mimeType, buffer });
}
async function chooseFallback(page, button, inputId, file) {
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.locator(button).click()]);
  assert.equal(await chooser.element().getAttribute('id'), inputId, 'fallback uses the general file picker');
  assert.equal(await chooser.element().getAttribute('accept'), null, 'general file picker has no image filter');
  await chooser.setFiles(file);
}
async function waitReady(page, selector, timeout = 90_000) {
  await page.waitForFunction(sel => {
    const el = document.querySelector(sel);
    return el && !el.disabled;
  }, selector, { timeout });
}
async function save(page, buttonId, touch = false) {
  const event = page.waitForEvent('download', { timeout: 45_000 });
  if (touch) await page.locator(buttonId).tap();
  else await page.locator(buttonId).click();
  const download = await event;
  if (page.viewportSize().width <= 820) {
    await page.waitForFunction(() => getComputedStyle(document.querySelector('#appToast')).opacity === '1', undefined, { timeout: 3_000 });
    const bounds = await page.locator(buttonId).evaluate(button => {
      const toast = document.querySelector('#appToast.show');
      const form = button.closest('.export-row').getBoundingClientRect();
      const notice = toast?.getBoundingClientRect();
      return { message: toast?.textContent, formBottom: form.bottom, top: notice?.top, bottom: notice?.bottom, height: innerHeight };
    });
    assert.ok(bounds.message && bounds.formBottom <= bounds.top && bounds.top >= 0 &&
      bounds.bottom > bounds.top && bounds.bottom <= bounds.height,
      `Save feedback must be visible below the filename and button: ${JSON.stringify(bounds)}`);
  }
  const location = await download.path();
  assert.ok(location, 'browser download path must exist');
  return { name: download.suggestedFilename(), data: readFileSync(location) };
}
async function putExtract(page, png, { mimeLess = false, fallback = false, keyboard = false } = {}) {
  await page.locator('#extractTab').click();
  if (keyboard) {
    // Register before Tab so Chromium can enable file chooser interception before Enter.
    const opened = page.waitForEvent('filechooser');
    await page.keyboard.press('Tab');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'chooseExtractButton');
    await page.keyboard.press('Enter');
    const chooser = await opened;
    assert.equal(await chooser.element().getAttribute('id'), 'extractInput');
    // Start at the top so the browser cannot leave a focused password below a short viewport.
    await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
    await chooser.setFiles({ name: 'locked.png', mimeType: 'image/png', buffer: png });
  } else if (mimeLess) {
    await page.evaluate(bytes => {
      const file = new File([Uint8Array.from(atob(bytes), c => c.charCodeAt(0))], 'embedded.png', { type: '' });
      const transfer = new DataTransfer(); transfer.items.add(file);
      const input = document.querySelector('#extractInput');
      input.files = transfer.files;
      input.dispatchEvent(new Event('change', { bubbles: true }));
    }, png.toString('base64'));
  } else if (fallback) await chooseFallback(page, '#extractFallbackButton', 'extractFallbackInput', { name: 'embedded.png', mimeType: 'image/png', buffer: png });
  else await selectFile(page, '#extractInput', 'embedded.png', 'image/png', png);
  await page.locator('#extractSummary').waitFor({ state: 'visible', timeout: 30_000 });
  // A protected image intentionally keeps Extract disabled until a password is entered.
  if (!(await page.locator('#extractPasswordBox').isVisible())) {
    await waitReady(page, '#extractButton', 30_000);
  } else {
    assert.equal(await page.locator('#extractButton').isEnabled(), false);
  }
}
async function tamperedPng(page, png, kind) {
  const array = await page.evaluate(async ({base64, kind}) => {
    const bytes = Uint8Array.from(atob(base64), c => c.charCodeAt(0));
    const bitmap = await createImageBitmap(new Blob([bytes], { type:'image/png' }));
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width; canvas.height = bitmap.height;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(bitmap, 0, 0); bitmap.close();
    const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
    if (kind === 'header') {
      for (let bit = 96; bit < 128; bit++) {
        const pixel = Math.floor(bit / 3), channel = bit % 3;
        image.data[pixel * 4 + channel] |= 1;
      }
    } else {
      for (let pixel = 214; pixel < canvas.width * canvas.height; pixel++)
        image.data[pixel * 4] ^= 1;
    }
    ctx.putImageData(image, 0, 0);
    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
    return [...new Uint8Array(await blob.arrayBuffer())];
  }, {base64: png.toString('base64'), kind});
  return Buffer.from(array);
}
async function assertCompactMobileSaveForm(page, selector) {
  const layout = await page.locator(selector).evaluate(input => {
    const field = input.closest('.export-field');
    const control = input.closest('.filename-control').getBoundingClientRect();
    const label = field.querySelector('.export-label').getBoundingClientRect();
    const save = field.nextElementSibling.getBoundingClientRect();
    return { inputHeight: input.getBoundingClientRect().height, fieldHeight: field.getBoundingClientRect().height,
      labelGap: control.top - label.bottom, buttonGap: save.top - control.bottom };
  });
  assert.ok(layout.fieldHeight < 85 && layout.inputHeight >= 44 &&
    layout.labelGap >= 0 && layout.labelGap <= 8 && layout.buttonGap >= 0 && layout.buttonGap <= 12,
    `Mobile filename and save button should be compact and tappable: ${JSON.stringify(layout)}`);
}
async function assertFocusedInView(page, id) {
  const layout = await page.locator('#' + id).evaluate(input => {
    const { top, bottom } = input.getBoundingClientRect();
    return { focus: document.activeElement.id, top, bottom, header: document.querySelector('.app-header').getBoundingClientRect().bottom, height: innerHeight };
  });
  assert.equal(layout.focus, id);
  assert.ok(layout.top >= layout.header && layout.bottom <= layout.height && layout.bottom > layout.top,
    `${id} must be visible below the header: ${JSON.stringify(layout)}`);
}
async function realRoundTrip(browser, file, {
  encrypted = false, viewport = { width: 1280, height: 900 }, short = false, language = 'ja',
  mimeLess = false, carrierMime = 'image/png', fileBytes = payload, compression = null
} = {}) {
  const phone = viewport.width <= 767;
  const context = await browser.newContext({
    acceptDownloads: true, locale: language, viewport, isMobile: phone, hasTouch: phone,
    reducedMotion: 'reduce',
  });
  const page = await context.newPage();
  const failures = [], requests = [];
  page.on('pageerror', e => failures.push(e.message));
  page.on('console', message => { if (message.type() === 'error') failures.push(message.text()); });
  page.on('request', request => { if (/^https?:/i.test(request.url())) requests.push(request.url()); });
  const label = [file, language, carrierMime, fileBytes.length + 'B', encrypted ? 'encrypted' : 'plain', viewport.width + 'px', mimeLess ? 'no-mime' : 'normal'].join(' ');
  try {
    await page.goto(pathToFileURL(path.join(root, file)).href);
    await page.locator('#helpButton').waitFor();
    assert.equal(await page.locator('html').getAttribute('lang'), language);
    assert.equal(await page.locator('#fitStatus').isVisible(), false, 'no waiting hint before selecting files');
    const image = await makeCarrier(page, { mimeType: carrierMime });
    const ext = carrierMime === 'image/jpeg' ? 'jpg' : carrierMime === 'image/webp' ? 'webp' : 'png';
    if (phone) await chooseFallback(page, '#carrierFallbackButton', 'carrierFallbackInput', { name: '写真.' + ext, mimeType: carrierMime, buffer: image });
    else await selectFile(page, '#carrierInput', '写真.' + ext, carrierMime, image);
    await selectFile(page, '#payloadInput', '日本語 データ.bin', 'application/octet-stream', fileBytes);
    await waitReady(page, '#embedButton');
    assert.ok(await page.locator('#fitStatus.ok').isVisible(), 'capacity result is visible once both files are ready');
    if (compression === 'gzip') assert.match(await page.locator('#payloadCompression').innerText(), /GZIP/i);
    if (compression === 'none') assert.match(await page.locator('#payloadCompression').innerText(), /圧縮なし|no compression/i);
    if (phone) {
      assert.equal(await page.locator('.local-badge').isVisible(), false);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    } else assert.equal(await page.locator('.local-badge').isVisible(), true);
    if (encrypted) {
      await page.locator('#passwordProtectToggle').check();
      await page.locator('#embedPassword').fill(password);
      await page.locator('#embedPasswordConfirm').fill(password);
    }
    await page.locator('#embedButton').click();
    await page.locator('#embedResult').waitFor({ state: 'visible', timeout: 120_000 });
    assert.match(await page.locator('#selfVerifyResult').innerText(), /SHA-256/);
    if (phone) await assertCompactMobileSaveForm(page, '#outputFilename');
    await page.locator('#outputFilename').fill(phone ? '画像にファイル.png' : '画像にファイル');
    const png = await save(page, '#savePngButton', phone);
    assert.equal(png.name, '画像にファイル.png');
    assert.equal(png.data.subarray(0, 8).toString('hex'), '89504e470d0a1a0a', 'native PNG signature');
    if (short) await page.setViewportSize({ width: 393, height: 252 });
    await putExtract(page, png.data, { mimeLess, fallback: phone && !short, keyboard: short });
    if (encrypted) {
      await assertFocusedInView(page, 'extractPassword');
      await page.keyboard.type('incorrect');
      await page.keyboard.press('Tab'); // Password visibility toggle.
      await page.keyboard.press('Tab');
      await assertFocusedInView(page, 'extractButton');
      await page.keyboard.press('Enter');
      await page.locator('#extractError').waitFor({ state: 'visible', timeout: 90_000 });
      await assertFocusedInView(page, 'extractPassword');
      assert.equal(await page.locator('#extractResult').isVisible(), false, 'wrong password must never release data');
      await page.keyboard.insertText(password);
      assert.equal(await page.locator('#extractPassword').inputValue(), password, 'typing replaces the rejected password');
    }
    if (short) await page.setViewportSize(viewport);
    if (phone) await page.locator('#extractButton').tap();
    else await page.locator('#extractButton').click();
    await page.locator('#extractResult').waitFor({ state: 'visible', timeout: 120_000 });
    assert.equal(await page.locator('#recoveredOriginalName').innerText(), '日本語 データ.bin');
    if (phone) await assertCompactMobileSaveForm(page, '#recoveredFilename');
    const recovered = await save(page, '#saveRecoveredButton', phone);
    assert.equal(recovered.name, '日本語 データ.bin');
    assert.deepEqual(recovered.data, fileBytes, 'native downloaded payload is byte-exact');
    if (encrypted) {
      await page.locator('#recoveredFilename').fill('CON.txt');
      const renamed = await save(page, '#saveRecoveredButton', phone);
      assert.equal(renamed.name, 'file-CON.txt', 'reserved Windows basename must be prefixed');
      assert.deepEqual(renamed.data, fileBytes, 'renaming must not alter recovered bytes');
      await page.locator('#extractPassword').focus();
      await page.keyboard.press('Shift+Tab');
      await assertFocusedInView(page, 'clearExtractButton');
      await page.keyboard.press('Space');
      await assertFocusedInView(page, 'chooseExtractButton');
      for (const id of ['extractSummary','extractPasswordBox','extractError','extractResult']) {
        assert.equal(await page.locator('#' + id).isVisible(), false, id + ' hidden after clearing');
      }
      assert.equal(await page.locator('#extractPassword').inputValue(), '');
      assert.equal(await page.locator('#clearExtractButton').isDisabled(), true);
      assert.equal(await page.locator('#saveRecoveredButton').isDisabled(), true);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    }
    assert.deepEqual(failures, [], 'browser page errors');
    assert.deepEqual(requests, [], 'unexpected application network requests');
    console.log('PASS native round trip: ' + label);
    return png.data;
  } catch (error) {
    await page.screenshot({ path: path.join(out, 'failure-' + label.replace(/[^a-z0-9]/ig, '-') + '.png'), fullPage: true }).catch(() => {});
    throw new Error(label + ': ' + error.stack);
  } finally {
    await context.close();
  }
}
async function negativeCases(browser) {
  const context = await browser.newContext({ acceptDownloads: true, viewport:{ width:393, height:800 }, locale:'en-US' });
  const page = await context.newPage();
  const failures = [], requests = [];
  page.on('pageerror', e => failures.push(e.message));
  page.on('request', request => { if (/^https?:/i.test(request.url())) requests.push(request.url()); });
  try {
    await page.goto(pathToFileURL(path.join(root,'dist/index.html')).href);
    assert.equal(await page.locator('.local-badge').isVisible(), false);
    await selectFile(page, '#carrierInput','transparent.png','image/png',await makeCarrier(page,{transparent:true}));
    await page.locator('#embedError').waitFor({state:'visible',timeout:30_000});
    assert.equal(await page.locator('#embedButton').isEnabled(),false);
    await selectFile(page, '#carrierInput','carrier.png','image/png',await makeCarrier(page));
    await selectFile(page, '#payloadInput','too-large.bin','application/octet-stream',Buffer.alloc(32*1024*1024+1));
    await page.locator('#embedError').waitFor({state:'visible',timeout:30_000});
    assert.equal(await page.locator('#embedButton').isEnabled(),false);
    await selectFile(page, '#payloadInput','ok.bin','application/octet-stream',payload);
    await waitReady(page,'#embedButton');
    await page.evaluate(() => { document.querySelector('#embedButton').click(); document.querySelector('#cancelEmbedButton').click(); });
    await page.waitForTimeout(100);
    assert.equal(await page.locator('#embedResult').isVisible(),false,'cancel invalidates output');
    assert.equal(await page.locator('#savePngButton').isEnabled(),false,'cancel disables save');
    await page.locator('#embedButton').click();
    await page.locator('#embedResult').waitFor({state:'visible',timeout:120_000});
    const png=(await save(page,'#savePngButton')).data;
    const brokenHeader=await tamperedPng(page,png,'header');
    await page.locator('#extractTab').click();
    await selectFile(page,'#extractInput','bad.png','image/png',brokenHeader);
    await page.locator('#extractError').waitFor({state:'visible',timeout:30_000});
    assert.equal(await page.locator('#extractButton').isEnabled(),false);
    const brokenBody=await tamperedPng(page,png,'body');
    await selectFile(page,'#extractInput','damaged.png','image/png',brokenBody);
    await waitReady(page,'#extractButton');
    await page.locator('#extractButton').click();
    await page.locator('#extractError').waitFor({state:'visible',timeout:120_000});
    assert.equal(await page.locator('#extractResult').isVisible(),false,'corruption cannot be downloaded');
    assert.deepEqual(failures,[], 'negative-flow page errors');
    assert.deepEqual(requests,[], 'negative-flow network requests');
    console.log('PASS native invalid input, cancel, corrupt header, corrupt body, mobile');
  } catch (error) {
    await page.screenshot({path:path.join(out,'failure-negative.png'),fullPage:true}).catch(()=>{});
    throw error;
  } finally { await context.close(); }
}
(async()=>{
  const browser=await chromium.launch();
  try {
    for(const artifact of artifacts) await realRoundTrip(browser,artifact,{mimeLess:artifact===artifacts[0]});
    for (const language of ['ja','en']) {
      await realRoundTrip(browser, artifacts[0], { encrypted: true, viewport: { width: 320, height: 568 }, language });
      await realRoundTrip(browser, artifacts[0], { encrypted: true, viewport: { width: 390, height: 740 }, language, short: true });
    }
    await realRoundTrip(browser,artifacts[0],{carrierMime:'image/jpeg',fileBytes:Buffer.alloc(8192,65),compression:'gzip'});
    await realRoundTrip(browser,artifacts[0],{carrierMime:'image/webp',fileBytes:randomBytes(8192),compression:'none'});
    await realRoundTrip(browser,artifacts[0],{fileBytes:Buffer.alloc(0)});
    await negativeCases(browser);
    writeFileSync(path.join(out,'results.txt'),'PASS: three standalone variants, encrypted mobile recovery, JPEG/WebP carriers, gzip/incompressible/empty payloads, wrong password, invalid inputs, cancellation, corrupted images, byte equality and offline runtime.\n');
  } finally { await browser.close(); }
})().catch(err=>{console.error(err);process.exitCode=1;});
