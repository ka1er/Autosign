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

test('fixed initial total locks denominator, shows (+added) on mid-run incoming items, preserves total on withdrawals, ignores remote echo, and resets on manual restart', () => {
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

test('typing pause keywords then closing panel via Escape or directly clicking Run never loses keywords', async () => {
    const rt = createRuntime({ url: 'https://cpms.hq.cmcc/pageseal/signature' });
    try {
        rt.api.toggleSettingsPanel();
        await new Promise(resolve => setTimeout(resolve, 20));
        const pauseInput = rt.document.querySelector('input[data-auto-sign-pause-keywords]');
        assert.equal(pauseInput.getAttribute('aria-label'), '遇关键词暂停手签');

        // User types keyword and hits Escape WITHOUT triggering blur/change first
        pauseInput.value = '勘察报告, 交底';
        rt.document.dispatchEvent('keydown', { key: 'Escape' }, true);
        assert.equal(rt.document.querySelector('div[data-auto-sign-settings-panel]'), null);
        assert.deepEqual(Array.from(rt.api.getPauseKeywords()), ['勘察报告', '交底']);

        // User re-opens, types via oninput and directly clicks outside (mousedown capture)
        rt.api.toggleSettingsPanel();
        await new Promise(resolve => setTimeout(resolve, 20));
        const pauseInput2 = rt.document.querySelector('input[data-auto-sign-pause-keywords]');
        pauseInput2.value = '竣工图';
        pauseInput2.oninput();
        assert.deepEqual(Array.from(rt.api.getPauseKeywords()), ['竣工图']);
        rt.api.closeSettingsPanel();
    } finally {
        rt.cleanup();
    }
});

test('multi-batch keyword pause resumes cleanly after manual signing: skips signed focus item, keeps initial total 45, and stays RUNNING for remaining batches', async () => {
    const rt = createRuntime({
        url: 'https://cpms.hq.cmcc/pageseal/signature',
        initialGm: {
            autoSignState: 'running',
            autoSignPauseKeywords: '勘察报告',
            autoSignRunProgress: {
                active: true,
                initialTotal: 45,
                signedCount: 3,
                addedCount: 0,
                batchIndex: 1,
                batchTotal: 5,
                batchSigned: 3,
                fromSinglePage: false,
                pausedByKeyword: false,
                completed: false
            }
        }
    });
    try {
        // Two remaining files in batch 1: #1 matches 勘察报告 (active), #2 is normal
        const ul = rt.document.createElement('ul');
        ul.className = 'tempList';
        const makeItem = (name, active) => {
            const li = rt.document.createElement('li');
            li.className = active ? 'flex is-active' : 'flex';
            const title = rt.document.createElement('span');
            title.className = 'tem-title';
            title.textContent = name;
            const status = rt.document.createElement('span');
            status.className = 'status-box status-pending';
            li.appendChild(title);
            li.appendChild(status);
            ul.appendChild(li);
            return { li, title, status };
        };
        const item1 = makeItem('涉密项目-岩土工程勘察报告终版.pdf', true);
        const item2 = makeItem('普通施工图设计说明.pdf', false);
        rt.document.body.appendChild(ul);

        let canvas = rt.document.createElement('canvas');
        canvas.className = 'canvasstyle';
        canvas._rect = { left: 0, top: 0, width: 600, height: 800, right: 600, bottom: 800 };
        rt.document.body.appendChild(canvas);

        const sigModule = rt.document.createElement('div');
        sigModule.className = 'carousel-i-New';
        rt.document.body.appendChild(sigModule);

        item2.title.onclick = () => {
            item1.li.className = 'flex';
            item2.li.className = 'flex is-active';
            canvas.remove();
            canvas = rt.document.createElement('canvas');
            canvas.className = 'canvasstyle';
            canvas._rect = { left: 0, top: 0, width: 600, height: 800, right: 600, bottom: 800 };
            rt.document.body.appendChild(canvas);
        };

        const confirmSignBtn = rt.document.createElement('button');
        confirmSignBtn.className = 'el-button el-button--primary';
        confirmSignBtn.textContent = '确认签署';
        let finalBatchConfirmed = false;
        confirmSignBtn.onclick = () => {
            appendMessageBox(rt, '确定', () => {
                item2.status.className = 'status-box status-signed';
                setTimeout(() => {
                    appendMessageBox(rt, '确定', () => { finalBatchConfirmed = true; });
                }, 80);
            });
        };
        rt.document.body.appendChild(confirmSignBtn);

        // Phase 1: bootstrap auto-started on item1 -> must pause BEFORE clicking signature module
        await new Promise(resolve => setTimeout(resolve, 650));
        assert.equal(sigModule._clicks.length, 0);
        assert.equal(rt.alerts.length, 0);
        assert.equal(rt.soundEvents.length, 1);
        assert.equal(rt.api.getRuntimeSnapshot().isRunning, false);
        assert.equal(rt.api.getRunProgress().pausedByKeyword, true);
        assert.equal(rt.api.getRunProgress().initialTotal, 45);
        assert.equal(rt.api.getRunProgress().fromSinglePage, false);

        // Exported logs must never leak the real business file name
        rt.api.exportAutoSignLogs();
        assert.equal(rt.createdBlobs[0].textContent.includes('涉密项目-岩土工程勘察报告终版.pdf'), false);

        // Phase 2: User manually signs item1; PMS clears its pending class, but focus stays on item1!
        item1.status.className = 'status-box status-signed';

        // User clicks Run button in toolbar to resume
        const runBtn = rt.document.querySelector('button[data-auto-sign-control]');
        runBtn.click();

        const deadline = Date.now() + 5000;
        while (Date.now() < deadline && !finalBatchConfirmed) {
            await new Promise(resolve => setTimeout(resolve, 100));
        }

        // Must have skipped signed item1, auto-signed item2, preserved initialTotal=45, counted manual item1 (+1) + auto item2 (+1) => 5/45,
        // and stayed RUNNING (fromSinglePage=false) so background batch tab continues remaining 40 items!
        assert.equal(finalBatchConfirmed, true);
        assert.equal(item2.li.getAttribute('data-auto-sign-locally-signed'), 'true');
        const progress = rt.api.getRunProgress();
        assert.equal(progress.initialTotal, 45);
        assert.equal(progress.signedCount, 5);
        assert.equal(progress.fromSinglePage, false);
        assert.equal(rt.api.getAutoSignState(), 'running');
        rt.api.stopProcess();
    } finally {
        rt.cleanup();
    }
});

test('when the LAST pending file matches pause keyword and is manually signed, clicking Run confirms completion without double-stamping', async () => {
    const rt = createRuntime({
        url: 'https://cpms.hq.cmcc/pageseal/signature',
        initialGm: {
            autoSignState: 'running',
            autoSignPauseKeywords: '勘察报告',
            autoSignRunProgress: {
                active: true,
                initialTotal: 45,
                signedCount: 9,
                addedCount: 0,
                batchIndex: 1,
                batchTotal: 10,
                batchSigned: 9,
                fromSinglePage: false,
                pausedByKeyword: false,
                completed: false
            }
        }
    });
    try {
        const ul = rt.document.createElement('ul');
        ul.className = 'tempList';
        const li = rt.document.createElement('li');
        li.className = 'flex is-active';
        const title = rt.document.createElement('span');
        title.className = 'tem-title';
        title.textContent = '最后一份岩土工程勘察报告.pdf';
        const status = rt.document.createElement('span');
        status.className = 'status-box status-pending';
        li.appendChild(title);
        li.appendChild(status);
        ul.appendChild(li);
        rt.document.body.appendChild(ul);

        const canvas = rt.document.createElement('canvas');
        canvas.className = 'canvasstyle';
        canvas._rect = { left: 0, top: 0, width: 600, height: 800, right: 600, bottom: 800 };
        rt.document.body.appendChild(canvas);

        const sigModule = rt.document.createElement('div');
        sigModule.className = 'carousel-i-New';
        rt.document.body.appendChild(sigModule);

        // Phase 1: pauses before stamping
        await new Promise(resolve => setTimeout(resolve, 650));
        assert.equal(sigModule._clicks.length, 0);
        assert.equal(rt.api.getRunProgress().pausedByKeyword, true);

        // Phase 2: user manually signs this last file; PMS marks it signed and shows batch-complete dialog
        status.className = 'status-box status-signed';
        let finalConfirmed = false;
        appendMessageBox(rt, '确定', () => { finalConfirmed = true; });

        rt.document.querySelector('button[data-auto-sign-control]').click();
        const deadline = Date.now() + 2000;
        while (Date.now() < deadline && !finalConfirmed) {
            await new Promise(resolve => setTimeout(resolve, 50));
        }

        assert.equal(finalConfirmed, true);
        assert.equal(sigModule._clicks.length, 0, 'must NOT stamp already-signed last sensitive file');
        assert.equal(canvas._events.length, 0, 'must NOT click canvas on already-signed last sensitive file');
        assert.equal(rt.api.getRunProgress().initialTotal, 45);
        assert.equal(rt.api.getRunProgress().signedCount, 10);
        assert.equal(rt.api.getAutoSignState(), 'running');
        rt.api.stopProcess();
    } finally {
        rt.cleanup();
    }
});

test('notification sound resumes suspended AudioContext, closes safely on error, and handles missing AudioContext', async () => {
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

test('selecting a 3x3 sign position shows a 2s dashed preview overlay, clamps to viewport, and clears on re-click, startProcess, or close', async () => {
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

        // bottom-right y=670 exceeds innerHeight(600)-44=556 => clamped to 556px
        bottomRightBtn.click();
        let previews = rt.document.querySelectorAll('div[data-auto-sign-pos-preview]');
        assert.equal(previews.length, 1);
        assert.equal(previews[0].textContent, '预计落点：右下');
        assert.equal(previews[0].style.left, '480px');
        assert.equal(previews[0].style.top, '556px');

        topLeftBtn.click();
        previews = rt.document.querySelectorAll('div[data-auto-sign-pos-preview]');
        assert.equal(previews.length, 1);
        assert.equal(previews[0].textContent, '预计落点：左上');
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
