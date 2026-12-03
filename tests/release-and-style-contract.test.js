const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const source = fs.readFileSync(path.join(ROOT, 'autoSign.js'), 'utf8');
const readme = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8');
const changelog = fs.readFileSync(path.join(ROOT, 'CHANGELOG.md'), 'utf8');

test('userscript header follows least-privilege and stable update channel contract', () => {
    assert.equal(source.charCodeAt(0) === 0xFEFF, false, 'autoSign.js must not start with UTF-8 BOM');
    assert.equal(source.includes('\r\n'), false, 'autoSign.js must use pure LF line endings');

    assert.match(source, /\/\/ @updateURL\s+https:\/\/github\.com\/ka1er\/Autosign\/releases\/latest\/download\/autoSign\.js/);
    assert.match(source, /\/\/ @downloadURL\s+https:\/\/github\.com\/ka1er\/Autosign\/releases\/latest\/download\/autoSign\.js/);
    assert.match(source, /\/\/ @grant\s+GM_info/);

    assert.equal(source.includes('@grant        GM_xmlhttpRequest'), false, 'must not grant GM_xmlhttpRequest in pure mainline');
    assert.equal(source.includes('@connect'), false, 'must not declare @connect in pure mainline');
});

test('removed beta/legacy subsystems and anti-patterns stay removed', () => {
    const forbiddenTokens = [
        'startAutoCloseMessageBox',
        'autoSignRunning',
        'autoSignManualStopped',
        'GM_xmlhttpRequest',
        'handleSurveyReportSignProcess',
        'signPositionTemplates',
        'openSignAuditLedgerModal',
        'autoSignPauseKeywords',
        'findMatchedPauseKeyword',
        'pausedByKeyword',
        '.as-input',
        '脚本版本：1.1.',
        '.innerHTML',
        '.onmouseover',
        '.onmouseout'
    ];
    for (const token of forbiddenTokens) {
        assert.equal(source.includes(token), false, `autoSign.js should not contain forbidden token: ${token}`);
    }
});

test('AUTO_SIGN_UI_STYLES stays strictly scoped under [data-theme="autosign"] and respects STYLE.md bans', () => {
    const match = source.match(/const AUTO_SIGN_UI_STYLES = `([\s\S]*?)`;/);
    assert.ok(match, 'AUTO_SIGN_UI_STYLES block must exist');
    const css = match[1];

    assert.equal(css.includes(':root'), false, 'CSS must not pollute :root');
    assert.equal(css.includes('transition: all'), false, 'CSS must not use transition: all');
    assert.equal(css.includes('100vw'), false, 'CSS must not use 100vw');

    // Every selector line before '{' outside @media must include [data-theme="autosign"]
    const stripped = css.replace(/\/\*[\s\S]*?\*\//g, '');
    const selectorBlocks = stripped.match(/^[^{}@\n][^{}]*\{/gm) || [];
    assert.ok(selectorBlocks.length > 0, 'CSS should contain selector rules');
    for (const block of selectorBlocks) {
        const selectors = block.replace(/\{$/, '').split(',').map(s => s.trim()).filter(Boolean);
        for (const sel of selectors) {
            assert.equal(
                sel.includes('[data-theme="autosign"]'),
                true,
                `CSS selector must be scoped under [data-theme="autosign"]: ${sel}`
            );
        }
    }
});

test('README and CHANGELOG do not contain contradictory legacy wording', () => {
    assert.equal(readme.includes('Release 附件会带版本号'), false, 'README must not contradict unversioned release asset rule');
    assert.equal(
        changelog.includes('本测试版只保存落点'),
        false,
        'CHANGELOG v1.1.10 formal release section must not contain stale beta wording'
    );
});
