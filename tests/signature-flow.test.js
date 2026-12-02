const test = require('node:test');
const assert = require('node:assert/strict');
const { createRuntime } = require('./helpers/runtime-harness');

function buildSignatureDom(rt, fileConfigs) {
    const ul = rt.document.createElement('ul');
    ul.className = 'tempList';
    const files = fileConfigs.map(cfg => {
        const li = rt.document.createElement('li');
        li.className = `flex ${cfg.selected ? 'is-active' : ''}`.trim();
        const title = rt.document.createElement('span');
        title.className = 'tem-title';
        title.textContent = cfg.name;
        li.appendChild(title);
        if (cfg.pending) {
            const status = rt.document.createElement('span');
            status.className = 'status-box status-pending';
            li.appendChild(status);
        }
        if (cfg.signedIcon) {
            const icon = rt.document.createElement('i');
            icon.className = 'el-icon-circle-check';
            li.appendChild(icon);
        }
        ul.appendChild(li);
        return { li, title };
    });
    rt.document.body.appendChild(ul);

    const canvas = rt.document.createElement('canvas');
    canvas.className = 'canvasstyle';
    canvas._rect = { left: 0, top: 0, width: 600, height: 800, right: 600, bottom: 800 };
    rt.document.body.appendChild(canvas);

    const sigModule = rt.document.createElement('div');
    sigModule.className = 'carousel-i-New';
    rt.document.body.appendChild(sigModule);

    return { ul, files, canvas, sigModule };
}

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

test('isFileItemSelected ignores signed checkmark icons and only matches active selection', () => {
    const rt = createRuntime({ url: 'https://cpms.hq.cmcc/pageseal/signature' });
    try {
        const { files } = buildSignatureDom(rt, [
            { name: '文件A', pending: false, signedIcon: true, selected: false },
            { name: '文件B', pending: true, signedIcon: false, selected: true }
        ]);
        assert.equal(rt.api.isFileItemSelected(files[0].li), false);
        assert.equal(rt.api.isFileItemSelected(files[1].li), true);
    } finally {
        rt.cleanup();
    }
});

test('signProcess completes explicit confirm popup without background auto-closer interference and does not log real file names', async () => {
    const rt = createRuntime({ url: 'https://cpms.hq.cmcc/pageseal/signature' });
    try {
        const { files } = buildSignatureDom(rt, [
            { name: '敏感项目真实文件名-机密.pdf', pending: true, selected: true }
        ]);

        let errorBoxClicked = false;
        const { box: errBox } = appendMessageBox(rt, '知道了', () => { errorBoxClicked = true; });

        const confirmSignBtn = rt.document.createElement('button');
        confirmSignBtn.className = 'el-button el-button--primary';
        confirmSignBtn.textContent = '确认签署';
        let confirmDialogClicked = false;
        confirmSignBtn.onclick = () => {
            errBox.remove();
            appendMessageBox(rt, '确定', () => { confirmDialogClicked = true; });
        };
        rt.document.body.appendChild(confirmSignBtn);

        rt.api.startProcess();
        await new Promise(resolve => setTimeout(resolve, 800));
        assert.equal(errorBoxClicked, false);
        assert.equal(confirmDialogClicked, true);
        assert.equal(files[0].li.getAttribute('data-auto-sign-locally-signed'), 'true');

        rt.api.exportAutoSignLogs();
        const exported = rt.createdBlobs[0].textContent;
        assert.equal(exported.includes('敏感项目真实文件名-机密.pdf'), false);
    } finally {
        rt.cleanup();
    }
});

test('handleSignaturePage escalates with error status and preserved title flash when signProcess and runDetectionFlow both fail', async () => {
    const rt = createRuntime({ url: 'https://cpms.hq.cmcc/pageseal/signature' });
    try {
        const { files, canvas, sigModule } = buildSignatureDom(rt, [
            { name: '待签文档1', pending: true, selected: true }
        ]);
        let signCanvas = canvas;
        let rectCalls = 0;
        const makeFailingCanvas = c => {
            c.getBoundingClientRect = () => {
                rectCalls += 1;
                if (c._armedForSign) {
                    c._armedForSign = false;
                    throw new Error('simulated canvas detach');
                }
                return { left: 0, top: 0, width: 600, height: 800, right: 600, bottom: 800 };
            };
        };
        makeFailingCanvas(signCanvas);
        sigModule.onclick = () => {
            signCanvas._armedForSign = true;
        };

        files[0].title.onclick = () => {
            signCanvas.remove();
            const nextCanvas = rt.document.createElement('canvas');
            nextCanvas.className = 'canvasstyle';
            makeFailingCanvas(nextCanvas);
            rt.document.body.appendChild(nextCanvas);
            signCanvas = nextCanvas;
        };

        rt.api.startProcess();
        const deadline = Date.now() + 5000;
        while (Date.now() < deadline && rt.alerts.length === 0) {
            await new Promise(resolve => setTimeout(resolve, 100));
        }

        assert.equal(rt.alerts.length, 1);
        assert.equal(rt.alerts[0].includes('当前文件签名失败'), true);
        assert.equal(rt.api.getRuntimeSnapshot().isRunning, false);
        assert.equal(rt.api.getRuntimeSnapshot().manualStopped, true);

        await new Promise(resolve => setTimeout(resolve, 650));
        assert.equal(rt.document.title.includes('【需要处理】'), true);
        const badgeType = rt.document.querySelector('span[data-auto-sign-status]')?.getAttribute('data-auto-sign-status-type');
        assert.equal(badgeType, 'error');
        assert.ok(rectCalls > 0);
    } finally {
        rt.cleanup();
    }
});

test('handleSignaturePage alerts and stops when final completion dialog never appears instead of silently staying running', async () => {
    const rt = createRuntime({ url: 'https://cpms.hq.cmcc/pageseal/signature' });
    try {
        buildSignatureDom(rt, [
            { name: '唯一文件', pending: true, selected: true }
        ]);

        const confirmSignBtn = rt.document.createElement('button');
        confirmSignBtn.className = 'el-button el-button--primary';
        confirmSignBtn.textContent = '确认签署';
        confirmSignBtn.onclick = () => {
            appendMessageBox(rt, '确定');
        };
        rt.document.body.appendChild(confirmSignBtn);

        rt.api.startProcess();
        const deadline = Date.now() + 8500;
        while (Date.now() < deadline && rt.alerts.length === 0) {
            await new Promise(resolve => setTimeout(resolve, 150));
        }

        assert.equal(rt.alerts.length, 1);
        assert.equal(rt.alerts[0].includes('仍未出现完成确认弹窗'), true);
        assert.equal(rt.api.getRuntimeSnapshot().isRunning, false);
        assert.equal(rt.api.getRuntimeSnapshot().manualStopped, true);
    } finally {
        rt.cleanup();
    }
});

test('handleSignaturePage confirms final completion dialog and returns without re-entering runDetectionFlow', async () => {
    const rt = createRuntime({ url: 'https://cpms.hq.cmcc/pageseal/signature' });
    try {
        const { files } = buildSignatureDom(rt, [
            { name: '唯一文件', pending: true, selected: true }
        ]);

        const confirmSignBtn = rt.document.createElement('button');
        confirmSignBtn.className = 'el-button el-button--primary';
        confirmSignBtn.textContent = '确认签署';
        let finalDialogConfirmed = false;
        confirmSignBtn.onclick = () => {
            appendMessageBox(rt, '确定', () => {
                setTimeout(() => {
                    appendMessageBox(rt, '确定', () => { finalDialogConfirmed = true; });
                }, 100);
            });
        };
        rt.document.body.appendChild(confirmSignBtn);

        rt.api.startProcess();
        await new Promise(resolve => setTimeout(resolve, 3000));
        assert.equal(finalDialogConfirmed, true);
        assert.equal(files[0].li.getAttribute('data-auto-sign-locally-signed'), 'true');
        const statusText = rt.document.querySelector('span[data-auto-sign-status-text]')?.textContent || '';
        assert.equal(statusText, '本批次签章已完成');
        assert.equal(rt.alerts.length, 0);
        rt.api.stopProcess();
    } finally {
        rt.cleanup();
    }
});
