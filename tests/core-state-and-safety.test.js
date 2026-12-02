const test = require('node:test');
const assert = require('node:assert/strict');
const { createRuntime } = require('./helpers/runtime-harness');

test('sign position options cover 3x3 grid and clamp margins to 5%', () => {
    const rt = createRuntime({ url: 'https://cpms.hq.cmcc/pageseal/signature' });
    try {
        const expectedValues = [
            'top-left', 'top-center', 'top-right',
            'middle-left', 'center', 'middle-right',
            'bottom-left', 'bottom-center', 'bottom-right'
        ];
        assert.deepEqual(Array.from(rt.api.SIGN_POSITION_OPTIONS, o => o.value), expectedValues);

        const rect = { left: 100, top: 200, width: 400, height: 600, right: 500, bottom: 800 };
        rt.api.setSignPositionMode('top-left');
        const tl = rt.api.calculateSignPosition({ getBoundingClientRect: () => rect });
        assert.deepEqual({ x: tl.x, y: tl.y }, { x: 120, y: 230 });

        rt.api.setSignPositionMode('bottom-right');
        const br = rt.api.calculateSignPosition({ getBoundingClientRect: () => rect });
        assert.deepEqual({ x: br.x, y: br.y }, { x: 480, y: 770 });

        rt.api.setSignPositionMode('random');
        const validPoints = new Set(
            expectedValues.map(mode => {
                const pt = rt.api.calculateFixedSignPosition(rect, mode, 20, 30);
                return `${pt.x},${pt.y}`;
            })
        );
        for (let i = 0; i < 30; i++) {
            const pt = rt.api.calculateSignPosition({ getBoundingClientRect: () => rect });
            assert.equal(validPoints.has(`${pt.x},${pt.y}`), true);
        }
    } finally {
        rt.cleanup();
    }
});

test('query interval and timeout clamp invalid or NaN storage safely', () => {
    const rt = createRuntime({
        initialGm: {
            autoSignQueryIntervalSeconds: 'not-a-number',
            autoSignNextFileTimeoutMinutes: 'NaN'
        }
    });
    try {
        assert.equal(rt.api.getQueryIntervalSeconds(), 3);
        assert.equal(rt.api.getNextFileTimeoutMinutes(), 5);

        assert.equal(rt.api.setQueryIntervalSeconds(1), 3);
        assert.equal(rt.api.setQueryIntervalSeconds(99), 15);
        assert.equal(rt.api.setNextFileTimeoutMinutes(0), 1);
        assert.equal(rt.api.setNextFileTimeoutMinutes(30), 10);
    } finally {
        rt.cleanup();
    }
});

test('bootstrap initializes immediately when document.readyState is complete and defers on loading', () => {
    const readyRt = createRuntime({
        readyState: 'complete',
        url: 'https://cpms.hq.cmcc/pageseal/signature'
    });
    try {
        assert.ok(readyRt.document.querySelector('button[data-auto-sign-control]'));
    } finally {
        readyRt.cleanup();
    }

    const loadingRt = createRuntime({
        readyState: 'loading',
        url: 'https://cpms.hq.cmcc/pageseal/signature'
    });
    try {
        assert.equal(loadingRt.document.querySelector('button[data-auto-sign-control]'), null);
        loadingRt.window.dispatchEvent('load');
        assert.ok(loadingRt.document.querySelector('button[data-auto-sign-control]'));
    } finally {
        loadingRt.cleanup();
    }
});

test('unsupported chinamobile pages never start, acquire wake lock, write session logs on remote stop, or render controls', () => {
    const rt = createRuntime({
        url: 'https://oa.chinamobile.com/portal/home',
        initialGm: { autoSignState: 'running' }
    });
    try {
        assert.equal(rt.api.isSupportedAutoSignPage(), false);
        assert.equal(rt.document.querySelector('div[data-auto-sign-toolbar]'), null);

        rt.api.startProcess();
        const snap = rt.api.getRuntimeSnapshot();
        assert.equal(snap.isRunning, false);
        assert.equal(snap.processStarted, false);
        assert.equal(rt.getWakeLockStats().wakeLockRequests, 0);

        rt.emitRemoteGmChange('autoSignState', 'stopped');
        assert.equal(rt.sessionMap.size, 0);
    } finally {
        rt.cleanup();
    }
});

test('same-tab GM listener echo is ignored, active page status is preserved on remote RUNNING, and remote STOPPED does not rebroadcast', () => {
    const rt = createRuntime({ url: 'https://cpms.hq.cmcc/pageseal/signature' });
    try {
        rt.api.startProcess();
        const badgeText = rt.document.querySelector('span[data-auto-sign-status-text]')?.textContent || '';
        assert.equal(badgeText.includes('其他页面正在执行'), false);

        // Remote RUNNING while this page is already executing must not overwrite active status
        rt.emitRemoteGmChange('autoSignState', 'running');
        const badgeAfterRemoteRunning = rt.document.querySelector('span[data-auto-sign-status-text]')?.textContent || '';
        assert.equal(badgeAfterRemoteRunning.includes('其他页面正在执行'), false);

        const writesBeforeRemoteStop = rt.gmSetHistory.length;
        rt.emitRemoteGmChange('autoSignState', 'stopped');
        assert.equal(rt.api.getRuntimeSnapshot().isRunning, false);
        assert.equal(rt.api.getRuntimeSnapshot().manualStopped, true);
        assert.equal(rt.gmSetHistory.length, writesBeforeRemoteStop);
    } finally {
        rt.cleanup();
    }
});

test('log URL redaction strips sensitive query params and jsessionid in both search and Vue hash routes, and exported logs use GM_info version', () => {
    const rt = createRuntime({
        url: 'https://cpms.hq.cmcc/pageseal/signature;jsessionid=ABC123?ut=secret1&token=secret2&ticket=secret3&userId=u99&page=1#/todoList;jsessionid=HASH99?ut=hashSecret1&ticket=hashSecret2&tab=pending',
        scriptVersion: '1.2.0-test'
    });
    try {
        const safeUrl = rt.api.getSafeLogUrl();
        assert.equal(safeUrl.includes('ABC123'), false);
        assert.equal(safeUrl.includes('secret1'), false);
        assert.equal(safeUrl.includes('secret2'), false);
        assert.equal(safeUrl.includes('secret3'), false);
        assert.equal(safeUrl.includes('u99'), false);
        assert.equal(safeUrl.includes('HASH99'), false);
        assert.equal(safeUrl.includes('hashSecret1'), false);
        assert.equal(safeUrl.includes('hashSecret2'), false);
        assert.equal(safeUrl.includes('page=1'), true);
        assert.equal(safeUrl.includes('tab=pending'), true);

        rt.api.exportAutoSignLogs();
        assert.equal(rt.createdBlobs.length, 1);
        const content = rt.createdBlobs[0].textContent;
        assert.equal(content.includes('脚本版本：1.2.0-test'), true);
        assert.equal(content.includes('secret1'), false);
        assert.equal(content.includes('hashSecret1'), false);
    } finally {
        rt.cleanup();
    }
});

test('sessionStorage failure does not crash logging or state transitions', () => {
    const rt = createRuntime({
        url: 'https://cpms.hq.cmcc/pageseal/signature',
        throwOnSessionStorage: true
    });
    try {
        assert.doesNotThrow(() => rt.api.startProcess());
        assert.doesNotThrow(() => rt.api.stopProcess());
        assert.doesNotThrow(() => rt.api.exportAutoSignLogs());
    } finally {
        rt.cleanup();
    }
});

test('settings panel cleans up document listeners, cancels pending 0ms timer, and disables config controls while running', async () => {
    const rt = createRuntime({ url: 'https://cpms.hq.cmcc/pageseal/signature' });
    try {
        // Rapid open then synchronous close before setTimeout(0) fires
        rt.api.toggleSettingsPanel();
        rt.api.closeSettingsPanel();
        await new Promise(resolve => setTimeout(resolve, 20));
        assert.equal(rt.getDocListenerCount('mousedown', true), 0);
        assert.equal(rt.getDocListenerCount('keydown', true), 0);

        // Open, wait for listeners, then enter running state via real startProcess()
        rt.api.toggleSettingsPanel();
        await new Promise(resolve => setTimeout(resolve, 20));
        assert.equal(rt.getDocListenerCount('mousedown', true), 1);
        assert.equal(rt.getDocListenerCount('keydown', true), 1);

        rt.api.startProcess();
        const posButtons = rt.document.querySelectorAll('button[data-auto-sign-position-option]');
        const stepperButtons = rt.document.querySelectorAll('[data-auto-sign-stepper-btn]');
        const exportBtn = rt.document.querySelector('button[data-auto-sign-export-log]');
        assert.ok(posButtons.length === 10 && posButtons.every(b => b.disabled === true));
        assert.ok(stepperButtons.length === 4 && stepperButtons.every(b => b.disabled === true));
        assert.equal(exportBtn.disabled, false);

        rt.api.stopProcess();
        assert.ok(posButtons.every(b => b.disabled === false));
        assert.ok(stepperButtons.every(b => b.disabled === false));

        rt.document.dispatchEvent('keydown', { key: 'Escape' }, true);
        assert.equal(rt.document.querySelector('div[data-auto-sign-settings-panel]'), null);
        assert.equal(rt.getDocListenerCount('mousedown', true), 0);
        assert.equal(rt.getDocListenerCount('keydown', true), 0);
    } finally {
        rt.cleanup();
    }
});
