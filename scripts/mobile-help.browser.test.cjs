'use strict';
// Run against the official generated files in the unprivileged PR build job.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');
const buildSelector = 'section.info-section:has(> details.build-details)';

async function main() {
  const results = path.resolve(__dirname, '..', 'test-results', 'mobile-help');
  fs.mkdirSync(results, { recursive: true });
  const browser = await chromium.launch();
  try {
    for (const file of ['dist/index.html', 'dist/index.self-extract.html', 'file-in-image.html']) {
      for (const language of ['ja', 'en']) {
        for (const [width, height] of [[1360, 900], [821, 700], [820, 700], [521, 568], [520, 568], [360, 640], [320, 568], [393, 252]]) {
          const context = await browser.newContext({ viewport: { width, height }, locale: language, reducedMotion: 'reduce' });
          const page = await context.newPage();
          const errors = [], requests = [];
          page.on('pageerror', error => errors.push(error.message));
          page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
          page.on('request', request => { if (/^https?:/.test(request.url())) requests.push(request.url()); });
          const label = `${file} ${language} ${width}x${height}`;
          try {
            await page.goto(pathToFileURL(path.resolve(__dirname, '..', file)).href);
            await page.locator('#helpButton').waitFor();
            if (await page.locator('html').getAttribute('lang') !== language) await page.locator('#languageButton').click();
            assert.equal(await page.locator('[data-i18n="localBadge"]').textContent(), language === 'en' ? 'Fully local processing' : '完全ローカル処理', label);
            assert.equal(await page.locator('.local-badge').isVisible(), width > 820, label + ': phone privacy badge visibility');
            if (width > 820) {
              assert.ok(await page.locator('.local-badge').evaluate(el => {
                const box = el.getBoundingClientRect();
                const range = document.createRange();
                range.selectNodeContents(el.querySelector('[data-i18n="localBadge"]'));
                return box.left >= 0 && box.right <= innerWidth && el.scrollWidth <= el.clientWidth + 1
                  && [...range.getClientRects()].every(rect => rect.left >= box.left - 1 && rect.right <= box.right + 1 && rect.top >= box.top - 1 && rect.bottom <= box.bottom + 1);
              }), label + ': badge text fits');
            }
            assert.equal(await page.locator('main').locator(buildSelector).count(), 0, label);
            assert.equal(await page.locator('footer').isVisible(), width > 820, label);

            assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), label + ': page width');

            assert.equal(await page.locator('#heroTitle').evaluate(el => el.getBoundingClientRect().width), 1, label + ': semantic hero is not visually displayed');
            assert.equal(await page.locator('#embedPanel h2').evaluate(el => el.getBoundingClientRect().width), 1, label + ': redundant embed heading is not visually displayed');
            for (const key of ['dropImage', 'dropFile']) {
              assert.equal(await page.locator('#embedPanel [data-i18n="' + key + '"]').isVisible(), width > 767, label + ': desktop-only drop instructions');
            }
            assert.equal(await page.locator('#choosePayloadButton').isVisible(), true, label + ': file chooser remains available');
            assert.equal(await page.locator('#carrierFallbackButton').isVisible(), width <= 767, label + ': fallback availability');
            if (width <= 767) {
              assert.equal(await page.locator('#carrierFallbackButton').evaluate(el => getComputedStyle(el).textDecorationLine), 'underline', label + ': fallback looks like a secondary link');
              assert.ok((await page.locator('#carrierFallbackButton').boundingBox()).height >= 44, label + ': fallback retains a 44px touch target');
              assert.notEqual(await page.locator('#chooseCarrierButton').evaluate(el => getComputedStyle(el).backgroundColor), 'rgba(0, 0, 0, 0)', label + ': image chooser retains a button surface');
            }
            await page.locator('#extractTab').click();
            assert.equal(await page.locator('#extractPanel [data-i18n="dropEncoded"]').isVisible(), width > 767, label + ': desktop-only PNG drop instructions');
            assert.equal(await page.locator('#extractPanel [data-i18n="chooseEncoded"]').isVisible(), true, label + ': PNG chooser remains available');
            assert.equal(await page.locator('#extractFallbackButton').isVisible(), width <= 767, label + ': fallback availability');
            if (width <= 767) {
              assert.equal(await page.locator('#extractFallbackButton').evaluate(el => getComputedStyle(el).textDecorationLine), 'underline', label + ': fallback looks like a secondary link');
              assert.ok((await page.locator('#extractFallbackButton').boundingBox()).height >= 44, label + ': fallback retains a 44px touch target');
              assert.notEqual(await page.locator('#extractEmpty [data-file-picker-button]').evaluate(el => getComputedStyle(el).backgroundColor), 'rgba(0, 0, 0, 0)', label + ': image chooser retains a button surface');
            }
            await page.locator('#embedTab').click();
            await page.locator('#helpButton').click();
            const close = await page.locator('#closeHelpButton').boundingBox();
            assert.ok(close && close.width >= 44 && close.height >= 44, label + ': Help close target');
            const body = page.locator('#helpDialog .dialog-body');
            assert.ok(await body.evaluate(el => Boolean(el.lastElementChild.querySelector('summary [data-i18n="buildInfo"]'))), label);
            assert.equal(await page.locator(buildSelector).count(), 1, label);
            assert.equal(await page.locator(buildSelector).isVisible(), true, label);
            for (const id of ['buildVersion', 'builtAt', 'appLicenseText', 'footerVersion']) assert.equal(await page.locator('#' + id).count(), 1, label);
            assert.equal(await page.locator('#versionBadge').count(), 0, label);
            assert.equal(await page.locator('.footer-link').getAttribute('href'), 'https://github.com/ttomohisa/htmlapps-file-in-image', label);
            const about = page.locator('.build-details > summary');
            assert.equal(await about.innerText(), language === 'ja' ? 'アプリ情報' : 'About this app', label);
            await about.focus();
            await page.keyboard.press('Enter');
            assert.equal(await page.locator('.build-details').getAttribute('open'), '', label);
            assert.equal(await page.locator('#buildVersion').innerText(), await page.locator('#footerVersion').textContent(), label);
            assert.match(await page.locator('#builtAt').innerText(), / UTC$/, label);
            const disclosures = page.locator('#helpDialog details.help-more');
            assert.equal(await disclosures.count(), 3, label + ': format, encryption, license disclosures');
            for (const key of ['helpEmbed1', 'helpExtract3', 'helpPrivacyBody', 'helpNoteImage', 'helpNoteShare', 'helpNotePassword']) {
              assert.equal(await page.locator('#helpDialog [data-i18n="' + key + '"]').isVisible(), true, label + ': visible essential guidance ' + key);
            }
            assert.equal(await page.locator('#appLicenseText').isVisible(), false, label + ': license text starts collapsed');
            for (const key of ['helpNoteCapacity', 'helpNoteEncryption']) {
              assert.equal(await page.locator('#helpDialog [data-i18n="' + key + '"]').isVisible(), false, label + ': optional details are initially closed ' + key);
            }
            const expectedHeadings = language === 'ja'
              ? ['対応形式と詳しい注意', '暗号化について', 'ライセンス全文']
              : ['Supported formats and details', 'Encryption details', 'Full license text'];
            for (let i = 0; i < expectedHeadings.length; i++) {
              const summary = disclosures.nth(i).locator('summary');
              assert.equal(await summary.innerText(), expectedHeadings[i], label + ': translated disclosure summary');
              await summary.focus();
              await page.keyboard.press('Enter');
              assert.equal(await disclosures.nth(i).getAttribute('open'), '', label + ': keyboard disclosure opens');
            }
            assert.equal(await page.locator('#helpDialog [data-i18n="helpNoteFormat"]').count(), 0, label + ': no technical format version copy');
            const privacy = await page.locator('#helpDialog .help-privacy').evaluate(el => {
              const css = getComputedStyle(el);
              return [css.borderLeftWidth, css.backgroundColor];
            });
            assert.deepEqual(privacy, ['0px', 'rgba(0, 0, 0, 0)'], label + ': privacy is plain text, not a callout');
            assert.equal(await page.locator('#helpDialog [data-i18n="helpNoteEncryption"]').isVisible(), true, label + ': encryption algorithm retained');
            assert.equal(await page.locator('#appLicenseText').isVisible(), true, label + ': MIT attribution retained');
            assert.equal(await page.locator('#helpDialog .help-license-links a').count(), 2, label + ': full license and notices');
            const hrefs = await page.locator('#helpDialog .help-license-links a').evaluateAll(links => links.map(link => link.href));
            assert.ok(hrefs[0].endsWith('/LICENSE'), label + ': full license destination');
            assert.ok(hrefs[1].endsWith('/THIRD_PARTY_NOTICES.md'), label + ': third-party notices destination');
            assert.ok(await body.evaluate(el => el.scrollWidth <= el.clientWidth + 1), label + ': expanded Help width');

            await body.evaluate(el => { el.scrollTop = el.scrollHeight; });
            const finalItem = page.locator('[data-i18n="helpThirdPartyFile"]');
            // The shared About details now follow the license links.
            await finalItem.scrollIntoViewIfNeeded();
            const finalBox = await finalItem.boundingBox(), bodyBox = await body.boundingBox();
            assert.ok(finalBox && bodyBox && finalBox.y >= bodyBox.y - 1 && finalBox.y + finalBox.height <= bodyBox.y + bodyBox.height + 1, label + ': final Help item reachable');
            const aboutTitle = page.locator('#helpDialog [data-bk-about] > summary');
            await aboutTitle.scrollIntoViewIfNeeded();
            const summaryBox = await aboutTitle.boundingBox();
            assert.ok(summaryBox && summaryBox.y >= bodyBox.y - 1 && summaryBox.y + summaryBox.height <= bodyBox.y + bodyBox.height + 1, label + ': About summary reachable');
            assert.ok(await body.evaluate(el => el.scrollWidth <= el.clientWidth + 1), label + ': Help width');
            const headerBox = await page.locator('#helpDialog .dialog-header').boundingBox();
            assert.ok(headerBox && headerBox.y >= 0 && headerBox.y + headerBox.height <= height, label + ': header visible');
            if (file === 'dist/index.html' && [1360, 320].includes(width)) {
              await page.screenshot({ path: path.join(results, `help-${language}-${width}.png`) });
            }
            const beforeScroll = await page.evaluate(() => scrollY);
            await page.mouse.move(2, Math.floor(height / 2));
            await page.mouse.wheel(0, 400);
            await page.waitForTimeout(100);
            assert.equal(await page.evaluate(() => scrollY), beforeScroll, label + ': background locked');
            await page.keyboard.press('Escape');
            assert.equal(await page.locator('#helpDialog').isVisible(), false, label + ': Escape');
            assert.equal(await page.evaluate(() => document.activeElement.id), 'helpButton', label + ': Escape restores focus');
            await page.locator('#helpButton').click();
            assert.equal(await body.evaluate(el => el.scrollTop), 0, label + ': Help resets to top on reopen');
            for (let i = 0; i < 3; i++) {
              assert.equal(await disclosures.nth(i).getAttribute('open'), null, label + ': details reset on reopen');
            }
            await page.locator('#closeHelpButton').click();
            assert.equal(await page.locator('#helpDialog').isVisible(), false, label + ': reopen and Close');
            await page.locator('#helpButton').click();
            await page.mouse.click(2, Math.floor(height / 2));
            assert.equal(await page.locator('#helpDialog').isVisible(), false, label + ': backdrop');
            assert.deepEqual(errors, [], label + ': console errors');
            assert.deepEqual(requests, [], label + ': external runtime requests');
            console.log('PASS ' + label);
          } catch (error) {
            await page.screenshot({ path: path.join(results, `failure-${file.replace(/[^a-z0-9]/gi, '-')}-${language}-${width}x${height}.png`) }).catch(() => {});
            throw error;
          } finally {
            await context.close();
          }
        }
      }
    }
  } finally {
    await browser.close();
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
