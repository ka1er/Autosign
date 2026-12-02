const test = require('node:test');
const assert = require('node:assert/strict');
const { createRuntime } = require('./helpers/runtime-harness');

test('manual stop during waiting suppresses false timeout alert and prevents stale run from clearing processStarted', async () => {
    const rt = createRuntime({ url: 'https://cpms.hq.cmcc/librarySignature' });
    try {
        rt.api.startProcess();
        const firstToken = rt.api.getRuntimeSnapshot().activeRunToken;
        await new Promise(resolve => setTimeout(resolve, 60));

        rt.api.stopProcess();
        await new Promise(resolve => setTimeout(resolve, 160));
        assert.equal(rt.alerts.length, 0);

        rt.api.startProcess({ forceFromManualStart: true });
        const snap = rt.api.getRuntimeSnapshot();
        assert.ok(snap.activeRunToken > firstToken);
        assert.equal(snap.isRunning, true);
        assert.equal(snap.processStarted, true);

        await new Promise(resolve => setTimeout(resolve, 150));
        assert.equal(rt.api.getRuntimeSnapshot().processStarted, true);
        rt.api.stopProcess();
    } finally {
        rt.cleanup();
    }
});

test('batch dialog helpers strictly stay scoped inside dialog and never leak into background table', async () => {
    const rt = createRuntime({ url: 'https://cpms.hq.cmcc/librarySignature' });
    try {
        const bgTotal = rt.document.createElement('span');
        bgTotal.className = 'el-pagination__total';
        bgTotal.textContent = '共 999 条';
        rt.document.body.appendChild(bgTotal);

        const bgQueryBtn = rt.document.createElement('button');
        bgQueryBtn.className = 'el-button';
        bgQueryBtn.textContent = '查询';
        rt.document.body.appendChild(bgQueryBtn);

        const bgBody = rt.document.createElement('div');
        bgBody.className = 'el-table__body-wrapper';
        const bgCb = rt.document.createElement('span');
        bgCb.className = 'el-checkbox__input';
        bgBody.appendChild(bgCb);
        rt.document.body.appendChild(bgBody);

        const dialog = rt.document.createElement('div');
        dialog.className = 'el-dialog';
        const dialogTotal = rt.document.createElement('span');
        dialogTotal.className = 'el-pagination__total';
        dialogTotal.textContent = '共 0 条';
        dialog.appendChild(dialogTotal);

        const dlgBody = rt.document.createElement('div');
        dlgBody.className = 'el-table__body-wrapper';
        const dlgWrapper = rt.document.createElement('label');
        dlgWrapper.className = 'el-checkbox';
        const dlgCb = rt.document.createElement('span');
        dlgCb.className = 'el-checkbox__input';
        dlgWrapper.appendChild(dlgCb);
        dlgBody.appendChild(dlgWrapper);
        dialog.appendChild(dlgBody);
        rt.document.body.appendChild(dialog);

        assert.equal(rt.api.getBatchTotalCount(dialog), 0);
        assert.equal(rt.api.findBatchQueryButton(dialog), null);

        rt.api.startProcess();
        const token = rt.api.getRuntimeSnapshot().activeRunToken;
        const uncheckedResult = await rt.api.selectAllBatchRowsInDialog(dialog, token);
        assert.equal(uncheckedResult, false);

        dlgWrapper.onclick = () => dlgCb.classList.add('is-checked');
        const checkedResult = await rt.api.selectAllBatchRowsInDialog(dialog, token);
        assert.equal(checkedResult, true);
        assert.equal(bgCb.classList.contains('is-checked'), false);

        rt.api.stopProcess();
    } finally {
        rt.cleanup();
    }
});

test('batch dialog checkbox wait stays scoped to dialog even when an earlier hidden dialog exists', async () => {
    const rt = createRuntime({ url: 'https://cpms.hq.cmcc/librarySignature' });
    try {
        const hiddenDialog = rt.document.createElement('div');
        hiddenDialog.className = 'el-dialog';
        hiddenDialog.style.display = 'none';
        const hiddenBody = rt.document.createElement('div');
        hiddenBody.className = 'el-dialog__body';
        const hiddenCb = rt.document.createElement('span');
        hiddenCb.className = 'el-checkbox__input';
        hiddenCb.style.display = 'none';
        hiddenBody.appendChild(hiddenCb);
        hiddenDialog.appendChild(hiddenBody);
        rt.document.body.appendChild(hiddenDialog);

        const trigger = rt.document.createElement('i');
        trigger.className = 'icon font_family icon-piliangchuli';
        let confirmClicked = false;
        trigger.onclick = () => {
            const dlg = rt.document.createElement('div');
            dlg.className = 'el-dialog';
            const hdr = rt.document.createElement('div');
            hdr.className = 'el-dialog__header';
            hdr.textContent = '批量签章';
            const body = rt.document.createElement('div');
            body.className = 'el-dialog__body';
            const total = rt.document.createElement('span');
            total.className = 'el-pagination__total';
            total.textContent = '共 1 条';
            const tableBody = rt.document.createElement('div');
            tableBody.className = 'el-table__body-wrapper';
            const rowLabel = rt.document.createElement('label');
            rowLabel.className = 'el-checkbox';
            const rowCb = rt.document.createElement('span');
            rowCb.className = 'el-checkbox__input';
            rowLabel.onclick = () => rowCb.classList.add('is-checked');
            rowLabel.appendChild(rowCb);
            tableBody.appendChild(rowLabel);
            body.appendChild(total);
            body.appendChild(tableBody);

            const footer = rt.document.createElement('div');
            footer.className = 'el-dialog__footer';
            const confirmBtn = rt.document.createElement('button');
            confirmBtn.className = 'el-button el-button--primary';
            confirmBtn.textContent = '确定';
            confirmBtn.onclick = () => { confirmClicked = true; };
            footer.appendChild(confirmBtn);

            dlg.appendChild(hdr);
            dlg.appendChild(body);
            dlg.appendChild(footer);
            rt.document.body.appendChild(dlg);
        };
        rt.document.body.appendChild(trigger);

        const startedAt = Date.now();
        rt.api.startProcess();
        const deadline = Date.now() + 2500;
        while (Date.now() < deadline && !confirmClicked) {
            await new Promise(resolve => setTimeout(resolve, 60));
        }

        assert.equal(confirmClicked, true);
        assert.ok(Date.now() - startedAt < 2500, 'must not block 15s on earlier hidden dialog checkbox');
        rt.api.stopProcess();
    } finally {
        rt.cleanup();
    }
});

test('todo page initializeProcess waits for delayed sign entry and clicks exact 处理 button without misclicking 批量处理', async () => {
    const rt = createRuntime({ url: 'https://cpms.hq.cmcc/todoList' });
    try {
        const wrongBtn = rt.document.createElement('button');
        wrongBtn.className = 'el-button';
        wrongBtn.textContent = '批量处理';
        rt.document.body.appendChild(wrongBtn);

        let signEntryClicked = false;
        let processClicked = false;

        setTimeout(() => {
            const signBtn = rt.document.createElement('button');
            signBtn.className = 'el-button el-button--primary is-plain';
            signBtn.textContent = '电子签章';
            signBtn.onclick = () => {
                signEntryClicked = true;
                setTimeout(() => {
                    const exactProcessBtn = rt.document.createElement('button');
                    exactProcessBtn.className = 'el-button';
                    exactProcessBtn.textContent = '处理';
                    exactProcessBtn.onclick = () => {
                        processClicked = true;
                        rt.window.location.href = 'https://cpms.hq.cmcc/librarySignature';
                    };
                    rt.document.body.appendChild(exactProcessBtn);
                }, 80);
            };
            rt.document.body.appendChild(signBtn);
        }, 120);

        rt.api.startProcess();
        const deadline = Date.now() + 3000;
        while (Date.now() < deadline && !processClicked) {
            await new Promise(resolve => setTimeout(resolve, 60));
        }

        assert.equal(signEntryClicked, true);
        assert.equal(processClicked, true);
        assert.equal(wrongBtn._clicks.length, 0);
        rt.api.stopProcess();
    } finally {
        rt.cleanup();
    }
});
