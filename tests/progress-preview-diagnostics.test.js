const test = require('node:test');
const assert = require('node:assert/strict');
const { createRuntime } = require('./helpers/runtime-harness');

function appendMessageBox(rt, buttonText, onConfirm) {
    const box = rt.document.createElement('div');
    box.className = 'el-message-box';
    const btns = rt.document.createElement('div');
    btns.className = 'el-message-box__btns';
    const btn = rt.document.createElement('button');
    btn.className = 'el-button el-button--primary';
    btn.textContent = buttonText;
    btn.onclick = () => {
        if (onConfirm) onConfirm();
        box.remove();
    };
    btns.appendChild(btn);
    box.appendChild(btns);
    rt.document.body.appendChild(box);
    return { box, btn };
}

test('fixed initial total locks denominator, shows (+added) on incoming items, preserves total on withdrawals, avoids remote echo, and resets on manual restart', () => {
    const rt = createRuntime({ url: 'https://cpms.hq.cmcc/librarySignature' });
    try {
        rt.api.resetRunProgressForNewRun();
        const badge = rt.document.querySelector('span[data-auto-sign-progress]');
        assert.equal(badge.style.display, 'inline-flex');
        assert.equal(badge.textContent, '统计中...');

        rt.api.syncBatchProgressTotal(45);
        assert.equal(badge.textContent, '已签 0/45');
        assert.equal(badge.getAttribute('data-progress-state'), 'active');

        rt.api.recordBatchSubmittedProgress(10);
        for (let i = 0; i < 10; i++) rt.api.incrementRunProgressSigned();
        assert.equal(badge.textContent, '已签 10/45');

        // 40 remaining => 10 + 40 = 50 => +5 new items arrived mid-run
        rt.api.syncBatchProgressTotal(40);
        assert.equal(badge.textContent, '已签 10/45 (+5)');
        assert.equal(badge.title.includes('初始总数 45 份'), true);
        assert.equal(badge.title.includes('运行期间新增 5 份'), true);

        // Second surge: +2 more arrived (42 remaining => 10 + 42 = 52 => +7)
        rt.api.syncBatchProgressTotal(42);
        assert.equal(badge.textContent, '已签 10/45 (+7)');

        // Withdrawals: sign 10, remaining drops to 28 => initial denominator stays 45
        rt.api.recordBatchSubmittedProgress(10);
        for (let i = 0; i < 10; i++) rt.api.incrementRunProgressSigned();
        rt.api.syncBatchProgressTotal(28);
        assert.equal(badge.textContent, '已签 20/45 (+7)');

        rt.api.markRunProgressCompleted();
        assert.equal(badge.getAttribute('data-progress-state'), 'completed');

        // Remote progress update renders locally with zero GM rebroadcast echo
        const writesBefore = rt.gmSetHistory.length;
        rt.emitRemoteGmChange('autoSignRunProgress', {
            active: true,
            initialTotal: 12,
            signedCount: 4,
            addedCount: 2,
            batchIndex: 1,
            batchTotal: 10,
            batchSigned: 4,
            completed: false
        });
        assert.equal(badge.textContent, '已签 4/12 (+2)');
        assert.equal(rt.gmSetHistory.length, writesBefore);

        rt.api.resetRunProgressForNewRun();
        assert.equal(badge.textContent, '统计中...');
    } finally {
        rt.cleanup();
    }
});

test('notification sound resumes suspended AudioContext, closes safely on error, respects mute toggle, and handles missing AudioContext', async () => {
    const suspendedRt = createRuntime({
        url: 'https://cpms.hq.cmcc/pageseal/signature',
        initialAudioState: 'suspended'
    });
    try {
        suspendedRt.api.playNotificationSound('complete');
        assert.equal(suspendedRt.soundEvents.length, 1);
        assert.equal(suspendedRt.soundEvents[0].resumed, true);
        await new Promise(resolve => setTimeout(resolve, 650));
        assert.equal(suspendedRt.soundEvents[0].closed, true);

        // Muting prevents audio playback
        suspendedRt.api.setSoundEnabled(false);
        suspendedRt.api.playNotificationSound('attention');
        assert.equal(suspendedRt.soundEvents.length, 1);
    } finally {
        suspendedRt.cleanup();
    }

    const throwingRt = createRuntime({
        url: 'https://cpms.hq.cmcc/pageseal/signature',
        throwOnOscillator: true
    });
    try {
        assert.doesNotThrow(() => throwingRt.api.playNotificationSound('attention'));
        assert.equal(throwingRt.soundEvents.length, 1);
        assert.equal(throwingRt.soundEvents[0].closed, true);
    } finally {
        throwingRt.cleanup();
    }

    const noAudioRt = createRuntime({
        url: 'https://cpms.hq.cmcc/pageseal/signature',
        audioContextImpl: null
    });
    try {
        assert.doesNotThrow(() => noAudioRt.api.playNotificationSound('complete'));
    } finally {
        noAudioRt.cleanup();
    }
});

test('selecting a 3x3 sign position shows a 2s dashed preview overlay, clamps to viewport, replaces on re-click, and clears on start or expiry', async () => {
    const rt = createRuntime({ url: 'https://cpms.hq.cmcc/pageseal/signature', innerWidth: 800, innerHeight: 600 });
    try {
        const canvas = rt.document.createElement('canvas');
        canvas.className = 'canvasstyle';
        canvas._rect = { left: 100, top: 100, width: 400, height: 600, right: 500, bottom: 700 };
        rt.document.body.appendChild(canvas);

        rt.api.toggleSettingsPanel();
        const bottomRightBtn = rt.document.querySelector('button[data-auto-sign-position-option][data-value="bottom-right"]');
        const topLeftBtn = rt.document.querySelector('button[data-auto-sign-position-option][data-value="top-left"]');
        const randomBtn = rt.document.querySelector('button[data-auto-sign-position-option][data-value="random"]');

        // bottom-right y=670 exceeds innerHeight(600)-44=556 => clamped to 556px and flips label above box
        bottomRightBtn.click();
        let previews = rt.document.querySelectorAll('div[data-auto-sign-pos-preview]');
        assert.equal(previews.length, 1);
        assert.equal(previews[0].textContent, '预计落点：右下');
        assert.equal(previews[0].getAttribute('data-label-pos'), 'top');
        assert.equal(previews[0].style.left, '480px');
        assert.equal(previews[0].style.top, '556px');

        topLeftBtn.click();
        previews = rt.document.querySelectorAll('div[data-auto-sign-pos-preview]');
        assert.equal(previews.length, 1);
        assert.equal(previews[0].textContent, '预计落点：左上');
        assert.equal(previews[0].getAttribute('data-label-pos'), null);
        assert.equal(previews[0].style.left, '120px');
        assert.equal(previews[0].style.top, '130px');

        randomBtn.click();
        previews = rt.document.querySelectorAll('div[data-auto-sign-pos-preview]');
        assert.equal(previews.length, 1);
        assert.equal(previews[0].textContent.startsWith('随机示例：'), true);

        // Starting run immediately clears preview
        rt.api.startProcess();
        assert.equal(rt.document.querySelectorAll('div[data-auto-sign-pos-preview]').length, 0);
        rt.api.stopProcess();

        // Auto-expires after 2s
        rt.api.showSignPositionPreview('center');
        assert.equal(rt.document.querySelectorAll('div[data-auto-sign-pos-preview]').length, 1);
        await new Promise(resolve => setTimeout(resolve, 2100));
        assert.equal(rt.document.querySelectorAll('div[data-auto-sign-pos-preview]').length, 0);

        rt.api.closeSettingsPanel();
    } finally {
        rt.cleanup();
    }
});

test('batch popup-blocked diagnosis fires when batch tab stays visible with no progress, flashes title + plays chime without alert, and records triage summary in exported logs', async () => {
    const rt = createRuntime({
        url: 'https://cpms.hq.cmcc/librarySignature?ut=secret123&ticket=tk999'
    });
    try {
        rt.api.startProcess();
        rt.api.syncBatchProgressTotal(25);
        const token = rt.api.getRuntimeSnapshot().activeRunToken;
        rt.api.scheduleBatchPopupBlockedWatch(token, 0, 80);

        await new Promise(resolve => setTimeout(resolve, 750));

        assert.equal(rt.api.getRuntimeSnapshot().isRunning, false);
        assert.equal(rt.alerts.length, 0, 'popup diagnosis must not block browser with alert()');
        assert.equal(rt.soundEvents.length, 1, 'popup diagnosis must play attention sound');
        assert.equal(rt.document.title.includes('【需要处理】'), true, 'popup diagnosis must flash tab title');

        const statusBadge = rt.document.querySelector('span[data-auto-sign-status]');
        assert.equal(statusBadge.getAttribute('data-auto-sign-status-type'), 'waiting');
        assert.equal(statusBadge.textContent.includes('签字弹窗被拦截'), true);

        // Export logs twice to verify quick-triage header is preserved and URL stays redacted
        rt.api.exportAutoSignLogs();
        rt.api.exportAutoSignLogs();
        assert.equal(rt.createdBlobs.length, 2);

        const logText = rt.createdBlobs[1].textContent;
        assert.equal(logText.includes('=== 快速排查摘要 ==='), true);
        assert.equal(logText.includes('当前步骤：签字弹窗被拦截'), true);
        assert.equal(logText.includes('本轮进度：已签 0/25（初始总数 25 份）'), true);
        assert.equal(logText.includes('弹窗拦截诊断：疑似被浏览器拦截签字弹窗'), true);
        assert.equal(logText.includes('最近异常/警告：[warn] batch_popup_possibly_blocked：签字弹窗被拦截'), true);
        assert.equal(logText.includes('secret123'), false);
        assert.equal(logText.includes('tk999'), false);
    } finally {
        rt.cleanup();
    }
});

test('batch popup-blocked watch cancels cleanly on tab hide, signature-page open handshake, remote signed progress, or URL change', async () => {
    // Case A: Tab becomes hidden (normal popup tab focus switch)
    const rtHide = createRuntime({ url: 'https://cpms.hq.cmcc/librarySignature' });
    try {
        rtHide.api.startProcess();
        const token = rtHide.api.getRuntimeSnapshot().activeRunToken;
        rtHide.api.scheduleBatchPopupBlockedWatch(token, 10, 80);

        rtHide.document.visibilityState = 'hidden';
        rtHide.document.dispatchEvent('visibilitychange', {}, false);
        await new Promise(resolve => setTimeout(resolve, 150));

        assert.equal(rtHide.api.getRuntimeSnapshot().isRunning, true);
        assert.equal(rtHide.soundEvents.length, 0);
        rtHide.api.stopProcess();
    } finally {
        rtHide.cleanup();
    }

    // Case B: Stale remote progress (batch 2 baseline=10, old tab reports signedCount=10 with no new open) must NOT cancel watch
    const rtStale = createRuntime({ url: 'https://cpms.hq.cmcc/librarySignature' });
    try {
        rtStale.api.startProcess();
        const token = rtStale.api.getRuntimeSnapshot().activeRunToken;
        rtStale.api.scheduleBatchPopupBlockedWatch(token, 10, 100);

        rtStale.emitRemoteGmChange('autoSignRunProgress', {
            active: true,
            initialTotal: 45,
            signedCount: 10,
            lastSignatureOpenedAt: 0
        });
        await new Promise(resolve => setTimeout(resolve, 180));

        assert.equal(rtStale.api.getRuntimeSnapshot().isRunning, false, 'stale remote write must not suppress popup diagnosis');
        assert.equal(rtStale.soundEvents.length, 1);

        // Hidden batch tab clears popupBlockedSuspected when a new remote RUNNING starts elsewhere
        rtStale.document.visibilityState = 'hidden';
        rtStale.emitRemoteGmChange('autoSignState', 'running');
        rtStale.api.exportAutoSignLogs();
        assert.equal(rtStale.createdBlobs[0].textContent.includes('弹窗拦截诊断：未触发'), true);
    } finally {
        rtStale.cleanup();
    }

    // Case C: Real signature-page open handshake OR remote signedCount increment cancels watch cleanly
    const rtHandshake = createRuntime({ url: 'https://cpms.hq.cmcc/librarySignature' });
    try {
        rtHandshake.api.startProcess();
        const token = rtHandshake.api.getRuntimeSnapshot().activeRunToken;
        rtHandshake.api.scheduleBatchPopupBlockedWatch(token, 10, 100);

        rtHandshake.emitRemoteGmChange('autoSignRunProgress', {
            active: true,
            initialTotal: 45,
            signedCount: 10,
            lastSignatureOpenedAt: Date.now()
        });
        await new Promise(resolve => setTimeout(resolve, 160));
        assert.equal(rtHandshake.api.getRuntimeSnapshot().isRunning, true);
        assert.equal(rtHandshake.soundEvents.length, 0);

        // Also test remote signedCount > baseline without lastSignatureOpenedAt
        rtHandshake.api.scheduleBatchPopupBlockedWatch(token, 10, 100);
        rtHandshake.emitRemoteGmChange('autoSignRunProgress', {
            active: true,
            initialTotal: 45,
            signedCount: 11,
            lastSignatureOpenedAt: 0
        });
        await new Promise(resolve => setTimeout(resolve, 160));
        assert.equal(rtHandshake.api.getRuntimeSnapshot().isRunning, true);
        assert.equal(rtHandshake.soundEvents.length, 0);
        rtHandshake.api.stopProcess();
    } finally {
        rtHandshake.cleanup();
    }

    // Case D: URL navigates away from librarySignature
    const rtNav = createRuntime({ url: 'https://cpms.hq.cmcc/librarySignature' });
    try {
        rtNav.api.startProcess();
        const token = rtNav.api.getRuntimeSnapshot().activeRunToken;
        rtNav.api.scheduleBatchPopupBlockedWatch(token, 0, 80);

        rtNav.window.location.href = 'https://cpms.hq.cmcc/pageseal/signature';
        rtNav.window.dispatchEvent('hashchange', {});
        await new Promise(resolve => setTimeout(resolve, 150));

        assert.equal(rtNav.soundEvents.length, 0);
        rtNav.api.stopProcess();
    } finally {
        rtNav.cleanup();
    }
});

test('exported log quick-triage shows clean 无 issue after normal manual stop and skips double-stamping when signature list has zero pending items', async () => {
    const rt = createRuntime({ url: 'https://cpms.hq.cmcc/pageseal/signature' });
    try {
        const ul = rt.document.createElement('ul');
        ul.className = 'tempList';
        const li = rt.document.createElement('li');
        li.className = 'flex is-active';
        const title = rt.document.createElement('span');
        title.className = 'tem-title';
        title.textContent = '示例文件.pdf';
        const status = rt.document.createElement('span');
        status.className = 'status-box status-signed';
        li.appendChild(title);
        li.appendChild(status);
        ul.appendChild(li);
        rt.document.body.appendChild(ul);

        const sigModule = rt.document.createElement('div');
        sigModule.className = 'carousel-i-New';
        rt.document.body.appendChild(sigModule);

        let finalConfirmed = false;
        appendMessageBox(rt, '确定', () => { finalConfirmed = true; });

        rt.api.startProcess({ forceFromManualStart: true });
        const deadline = Date.now() + 2000;
        while (Date.now() < deadline && !finalConfirmed) {
            await new Promise(resolve => setTimeout(resolve, 50));
        }

        assert.equal(finalConfirmed, true);
        assert.equal(sigModule._clicks.length, 0, 'must not stamp already-signed file');
        assert.ok(rt.api.getRunProgress().lastSignatureOpenedAt > 0, 'handleSignaturePage must stamp open handshake');

        rt.api.stopProcess();
        rt.api.exportAutoSignLogs();
        const logText = rt.createdBlobs[0].textContent;
        assert.equal(logText.includes('弹窗拦截诊断：未触发'), true);
        assert.equal(logText.includes('最近异常/警告：无'), true);
        assert.equal(logText.includes('示例文件.pdf'), false);
    } finally {
        rt.cleanup();
    }
});
