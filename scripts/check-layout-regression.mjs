// Source/CSS contracts for the Help/header layout. These do not measure browser
// geometry, native dialog focus, wheel/touch scrolling, or loaded file flows.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';

let html = readFileSync(process.argv[2] || new URL('../src/index.template.html', import.meta.url), 'utf8');
if (html.includes('id="self-extract-payload"')) {
  const payload = html.match(/id="self-extract-payload"[^>]*>([\s\S]*?)<\/script>/);
  assert.ok(payload, 'self-extract wrapper contains a payload');
  html = gunzipSync(Buffer.from(payload[1].replace(/\s/g, ''), 'base64')).toString('utf8');
}
const css = html.match(/<style>([\s\S]*?)<\/style>/)?.[1].replace(/\/\*[\s\S]*?\*\//g, '');
assert.ok(css, 'application styles exist');

function block(start, source = css) {
  const index = source.indexOf(start);
  assert.ok(index >= 0, `Missing CSS block: ${start}`);
  const open = source.indexOf('{', index);
  let depth = 1, end = open + 1;
  while (end < source.length && depth) {
    if (source[end] === '{') depth++;
    if (source[end] === '}') depth--;
    end++;
  }
  assert.equal(depth, 0, `Balanced CSS block: ${start}`);
  return source.slice(open + 1, end - 1);
}
function rule(selector, source = css) {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const found = source.match(new RegExp(`(?:^|[{}])\\s*${escaped}\\s*\\{([^{}]*)\\}`));
  assert.ok(found, `Missing CSS rule: ${selector}`);
  return Object.fromEntries(found[1].split(';').filter(x => x.trim()).map(declaration => {
    const colon = declaration.indexOf(':');
    return [declaration.slice(0, colon).trim(), declaration.slice(colon + 1).trim()];
  }));
}

test('only a modal Help dialog locks both document scrolling elements', () => {
  const lock = rule('html:has(#helpDialog:modal),body:has(#helpDialog:modal)');
  assert.equal(lock.overflow, 'hidden');
  assert.doesNotMatch(css, /(?:html|body):has\(#helpDialog\[open\]\)/, 'non-modal Help must not lock the document');
  assert.notEqual(rule('html').overflow, 'hidden');
  assert.notEqual(rule('body').overflow, 'hidden');
});

test('at 420px and below title can wrap without clipping or shrinking the actions', () => {
  const narrow = block('@media (max-width: 420px)');
  const name = rule('.brand-name', narrow);
  assert.equal(name.display, 'flex');
  assert.equal(name['flex-wrap'], 'wrap');
  assert.equal(name['white-space'], 'normal');
  assert.equal(name.overflow, 'visible');
  const title = rule('#brandName', narrow);
  assert.equal(title['min-width'], '0');
  assert.equal(title['overflow-wrap'], 'anywhere');
  assert.doesNotMatch(html, /versionBadge|version-badge/);
  assert.equal(rule('.header-actions', narrow).flex, '0 0 auto');
  assert.equal(rule('.header-actions > button', narrow).flex, '0 0 auto');
  // The existing wider-screen presentation remains unchanged.
  assert.equal(rule('.brand-name')['white-space'], 'nowrap');
  assert.equal(rule('.brand-name').overflow, 'hidden');
});

test('Help retains its bounded flex shell, sibling header, and internal scroll owner', () => {
  const shell = rule('#helpDialog[open]');
  assert.equal(shell.display, 'flex');
  assert.equal(shell['flex-direction'], 'column');
  assert.match(shell['max-height'], /100dvh.*safe-area-inset-top.*safe-area-inset-bottom/);
  assert.equal(rule('.dialog-header').flex, '0 0 auto');
  const body = rule('.dialog-body');
  assert.equal(body['min-height'], '0');
  assert.equal(body.flex, '1 1 auto');
  assert.equal(body.overflow, 'auto');
  assert.equal(body['overscroll-behavior'], 'contain');
  assert.match(body.padding, /safe-area-inset-bottom/);
  const mobile = block('@media (max-width: 520px)');
  assert.match(rule('#helpDialog', mobile)['max-height'], /100dvh.*safe-area-inset-top.*safe-area-inset-bottom/);
  assert.match(rule('#helpDialog .dialog-body', mobile).padding, /safe-area-inset-bottom/);
  assert.match(html, /<dialog id="helpDialog"[^>]*>\s*<div class="dialog-header">[\s\S]*?<\/button><\/div>\s*<div class="dialog-body">/);
  assert.match(html, /data-i18n="helpOffline"[^>]*>[\s\S]*?<!-- APP:HELP:END -->\s*<\/div>\s*<\/dialog>/);
});

test('language, Help, and close buttons have 44px targets', () => {
  assert.equal(rule('.language-button')['min-width'], '44px');
  assert.equal(rule('.language-button')['min-height'], '44px');
  assert.equal(rule('.icon-button').width, '44px');
  assert.equal(rule('.icon-button').height, '44px');
  assert.equal(rule('.header-icon-button').width, '44px');
  assert.equal(rule('.header-icon-button').height, '44px');
  assert.match(html, /class="dialog-close" id="closeHelpButton"/);
  assert.equal(rule('.dialog-close').width, '44px');
  assert.equal(rule('.dialog-close').height, '44px');
  assert.equal(rule('.dialog-close').flex, 'none');
});

test('local-only privacy badge keeps its shield/check artwork and network policy', () => {
  const badge = html.match(/<div class="local-badge">([\s\S]*?)<\/div>/)?.[1];
  assert.ok(badge);
  assert.match(badge, /M12 3 5 6v5c0 4\.6 2\.8 8 7 10 4\.2-2 7-5\.4 7-10V6z/);
  assert.match(badge, /m9 12 2 2 4-5/);
  assert.match(badge, /data-i18n="localBadge"/);
  assert.match(html, /connect-src 'none'/);
});

test('the privacy badge and informational footer share the 820px breakpoint', () => {
  const compact = block('@media (max-width: 820px)');
  assert.equal(rule('.local-badge, [data-bk-footer]', compact).display, 'none');
  assert.equal(rule('.local-badge').display, 'inline-flex');
  assert.equal(rule('[data-bk-footer]').display, 'block');
  assert.match(html, /<footer data-bk-footer>/);
  assert.doesNotMatch(block('@media (max-width: 520px)'), /\.local-badge|\bfooter\b/);
});

test('save notifications use the space below the result on compact screens', () => {
  const compact = block('@media (max-width: 820px)');
  assert.equal(rule('.app-toast').position, 'fixed');
  assert.equal(rule('.app-toast', compact).position, 'static');
  assert.match(rule('.app-toast', compact)['scroll-margin-bottom'], /safe-area-inset-bottom/);
  assert.match(rule('.export-row .button', compact)['scroll-margin-bottom'], /safe-area-inset-bottom/);
});

test('build information is the final Help body item with unique native disclosure values', () => {
  const main = html.match(/<main\b[^>]*>([\s\S]*?)<\/main>/)?.[1] || '';
  const help = html.match(/<dialog id="helpDialog"[^>]*>([\s\S]*?)<\/dialog>/)?.[1] || '';
  assert.doesNotMatch(main, /data-i18n="buildInfo"/);
  assert.match(help, /<section class="info-section">\s*<details data-bk-about class="build-details">\s*<summary>[\s\S]*?<span data-i18n="buildInfo">[\s\S]*?<\/details>\s*<\/section>\s*<!-- APP:HELP:END -->\s*<\/div>\s*$/);
  for (const id of ['buildVersion', 'builtAt', 'appLicenseText', 'footerVersion']) assert.equal(html.split(`id="${id}"`).length, 2, id);
  assert.doesNotMatch(css, /\.info-section\s*\{[^}]*display:\s*none/, 'build details remain available on phones');
});

test('keyboard activation inside Help stays open while backdrop clicks still dismiss', () => {
  const body = html.match(/helpDialog\.addEventListener\('click',event=>\{([^\n]+)\}\);/)?.[1];
  assert.ok(body, 'production Help click handler exists');
  const dialog = { open: true, getBoundingClientRect: () => ({left:100,top:100,right:740,bottom:700}), close() { this.open = false; } };
  const click = new Function('helpDialog', 'event', body);
  click(dialog, {target:{},clientX:0,clientY:0});
  assert.equal(dialog.open, true, 'native summary keyboard click is not a backdrop click');
  click(dialog, {target:dialog,clientX:0,clientY:0});
  assert.equal(dialog.open, false, 'real backdrop remains dismissible');
});

test('stacked save forms size the filename field to its contents', () => {
  const stacked = block('@media (max-width: 760px)');
  assert.match(rule('.action-row,.export-row', stacked)['flex-direction'], /^column$/);
  assert.equal(rule('.export-field', stacked).flex, '0 1 auto');
});

test('each step has one frame without decorative nested frames', () => {
  for (const selector of ['.workspace', '.protection-box']) {
    assert.equal(rule(selector).border, '0', selector);
  }
  assert.equal(rule('.step-card').border, '1px solid var(--line)');
  assert.equal(rule('.step-card').background, 'var(--surface)');
  assert.match(html, /<div class="step-card extract-source">[\s\S]+id="extractDropZone"/);
  assert.equal(rule('.source-actions .button').border, '0');
  assert.match(rule('.result-card').border, /^1px solid /);
  assert.equal(rule('.metric').background, 'transparent');
  assert.equal(rule('#helpDialog .help-more').border, '0');
  assert.match(rule('.drop-zone').border, /dashed/);
  const touch = block('@media (max-width: 767px), (pointer: coarse) and (max-height: 600px)');
  assert.equal(rule('.drop-zone:not(.is-dragover)', touch)['border-color'], 'transparent');
  assert.equal(rule('.filename-control').border, '1px solid var(--line)');
  assert.match(rule('.warning-box').border, /^1px solid /);
});

test('embed panel retains its accessible heading without the redundant capacity intro', () => {
  assert.match(html, /id="embedPanel"[^>]*>\s*<h2 class="sr-only" data-i18n="embedTitle">/);
  assert.doesNotMatch(html, /data-i18n="(?:embedBody|fitWaiting)"/);
});

test('keyboard scrolling leaves room for the sticky header and focus ring', () => {
  assert.match(block('html {'),/scroll-padding-top:\s*calc\(var\(--header-height\) \+ 12px \+ env\(safe-area-inset-top\)\)/);
});
