// ==UserScript==
// @name         PMS系统自动签章助手
// @namespace    http://tampermonkey.net/
// @version      1.2.0-beta.1
// @updateURL    https://github.com/ka1er/Autosign/releases/latest/download/autoSign.js
// @downloadURL  https://github.com/ka1er/Autosign/releases/latest/download/autoSign.js
// @description  PMS系统签章自动化助手 - 支持待办进入、批量签章、九宫格/随机签章位置与稳定切页流程
// @author       kaler
// @match        *://*.chinamobile.com/*
// @match        *://cpms.hq.cmcc/*
// @match        *://*/pageseal/signature*
// @grant        GM_setValue
// @grant        GM_getValue
// @grant        GM_addValueChangeListener
// @grant        GM_info
// ==/UserScript==

(function() {
    'use strict';

    // ==================== 1. 常量、选择器与作用域样式 ====================
    const SIGN_POSITION_KEY = 'autoSignPosition';
    const QUERY_INTERVAL_KEY = 'autoSignQueryIntervalSeconds';
    const NEXT_FILE_TIMEOUT_KEY = 'autoSignNextFileTimeoutMinutes';
    const PAUSE_KEYWORDS_KEY = 'autoSignPauseKeywords';
    const SOUND_ENABLED_KEY = 'autoSignSoundEnabled';
    const RUN_PROGRESS_KEY = 'autoSignRunProgress';
    const AUTO_SIGN_STATE_KEY = 'autoSignState';
    const BATCH_SUBMITTED_KEY = 'autoSignBatchSubmittedOnce';
    const AUTO_SIGN_LOG_KEY = 'autoSignRecentLogs';
    const LOCAL_SIGNED_FILE_ATTR = 'data-auto-sign-locally-signed';

    const DEFAULT_SIGN_POSITION = 'top-right';
    const DEFAULT_QUERY_INTERVAL_SECONDS = 3;
    const MIN_QUERY_INTERVAL_SECONDS = 3;
    const MAX_QUERY_INTERVAL_SECONDS = 15;
    const DEFAULT_NEXT_FILE_TIMEOUT_MINUTES = 5;
    const MIN_NEXT_FILE_TIMEOUT_MINUTES = 1;
    const MAX_NEXT_FILE_TIMEOUT_MINUTES = 10;
    const POSITION_PREVIEW_DURATION_MS = 2000;
    const ENTRY_FLOW_READY_TIMEOUT_MS = 120000;
    const PROCESS_BUTTON_WAIT_TIMEOUT_MS = 120000;

    const AUTO_SIGN_STATES = Object.freeze({
        IDLE: 'idle',
        RUNNING: 'running',
        STOPPED: 'stopped'
    });

    const SELECTORS = Object.freeze({
        batchSignIcon: 'i.icon.font_family.icon-piliangchuli',
        batchDialog: '.el-dialog',
        batchDialogBodyCheckbox: '.el-dialog__body .el-checkbox__input, .el-dialog__body .el-checkbox__original',
        batchBodyCheckboxInput: '.el-table__body-wrapper .el-checkbox__input',
        batchCheckedCheckboxInput: '.el-table__body-wrapper .el-checkbox__input.is-checked',
        batchBodyUncheckedCheckboxInput: '.el-table__body-wrapper .el-checkbox__input:not(.is-checked)',
        batchBodyWrapper: '.el-table__body-wrapper',
        batchHeaderCheckbox: '.el-dialog__body th.el-table-column--selection .el-checkbox__input, .el-dialog__body th.el-table-column--selection .el-checkbox, .el-dialog__body .el-table__header-wrapper th .el-checkbox, .el-dialog__body .el-table__header-wrapper .el-checkbox',
        batchPaginationTotal: '.el-pagination__total',
        dialogHeader: '.el-dialog__header',
        dialogDefaultFooterButton: '.el-dialog__footer .el-button--default',
        dialogPrimaryFooterButton: '.el-dialog__footer .dialog-footer button.el-button--primary, .el-dialog__footer button.el-button--primary',
        elementButton: 'button.el-button',
        signEntryButton: 'button.el-button.el-button--primary.is-plain',
        fileListItem: 'ul.tempList li.flex',
        pendingStatus: '.status-box.status-pending',
        fileTitle: '.tem-title',
        signatureCanvas: 'canvas.canvasstyle',
        signatureModule: 'div.carousel-i-New',
        primaryButton: 'button.el-button--primary',
        messageBox: '.el-message-box',
        messageBoxButton: '.el-message-box__btns .el-button, button.el-button',
        loadingMask: '.el-loading-mask'
    });

    const SIGN_POSITION_OPTIONS = Object.freeze([
        { value: 'top-left', label: '左上' },
        { value: 'top-center', label: '上中' },
        { value: 'top-right', label: '右上' },
        { value: 'middle-left', label: '左中' },
        { value: 'center', label: '居中' },
        { value: 'middle-right', label: '右中' },
        { value: 'bottom-left', label: '左下' },
        { value: 'bottom-center', label: '下中' },
        { value: 'bottom-right', label: '右下' }
    ]);
    const RANDOM_SIGN_POSITION_MODES = SIGN_POSITION_OPTIONS.map(option => option.value);
    const RANDOM_SIGN_POSITION_OPTION = Object.freeze({ value: 'random', label: '随机' });
    const ALL_SIGN_POSITION_OPTIONS = Object.freeze([...SIGN_POSITION_OPTIONS, RANDOM_SIGN_POSITION_OPTION]);

    const REDACTED_URL_PARAM_RE = /^(ut|token|access_token|ticket|auth|sid|sessionid|jsessionid|code|userid|user_id|account|phone|mobile|sign|signature)$/i;

    const AUTO_SIGN_UI_STYLES = `
[data-theme="autosign"] {
    --as-font-sans: -apple-system, BlinkMacSystemFont, 'PingFang SC', 'Microsoft YaHei', 'Segoe UI', sans-serif;
    --as-surface: #ffffff;
    --as-surface-subtle: #f5f7fb;
    --as-surface-hover: #ebf0f7;
    --as-ink: #162033;
    --as-ink-muted: #475569;
    --as-border: #dce3ee;
    --as-border-control: #7d8da3;
    --as-primary: #1565c0;
    --as-primary-hover: #0f52a0;
    --as-primary-ink: #ffffff;
    --as-primary-soft: #eef5ff;
    --as-primary-soft-hover: #dcebff;
    --as-primary-soft-ink: #124894;
    --as-primary-border: #8db9f2;
    --as-danger: #c62828;
    --as-danger-hover: #a61e1e;
    --as-danger-ink: #ffffff;
    --as-danger-soft: #fef2f2;
    --as-danger-soft-ink: #991b1b;
    --as-danger-border: #e57373;
    --as-success-soft: #eefaf2;
    --as-success-ink: #166534;
    --as-success-border: #7ad99c;
    --as-success-dot: #15803d;
    --as-warning-soft: #fff8eb;
    --as-warning-soft-ink: #8a4b00;
    --as-warning-border: #e9b963;
    --as-warning-dot: #c26d00;
    --as-idle-soft: #f4f6fa;
    --as-idle-ink: #334155;
    --as-idle-border: #cbd5e1;
    --as-idle-dot: #5c6d84;
    --as-focus: #1565c0;
    --as-space-1: 4px;
    --as-space-2: 8px;
    --as-space-3: 12px;
    --as-space-4: 16px;
    --as-radius-sm: 6px;
    --as-radius-lg: 10px;
    --as-radius-pill: 999px;
    --as-shadow-dock: 0 4px 12px rgba(15, 23, 42, 0.12);
    --as-shadow-panel: 0 8px 20px rgba(15, 23, 42, 0.16);
    --as-dur-micro: 100ms;
    --as-dur-short: 160ms;
    --as-ease-out: cubic-bezier(0.2, 0, 0, 1);

    box-sizing: border-box;
    font-family: var(--as-font-sans);
    font-size: 13px;
    line-height: 1.45;
    color: var(--as-ink);
    letter-spacing: normal;
    -webkit-font-smoothing: antialiased;
}
[data-theme="autosign"] *,
[data-theme="autosign"] *::before,
[data-theme="autosign"] *::after {
    box-sizing: border-box;
    font-family: inherit;
    letter-spacing: normal;
}
[data-theme="autosign"].as-toolbar {
    position: fixed;
    top: var(--as-space-2);
    left: var(--as-space-2);
    z-index: 9999;
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: var(--as-space-2);
    max-width: calc(100% - var(--as-space-4));
    padding: var(--as-space-1) var(--as-space-2);
    background-color: var(--as-surface);
    border: 1px solid var(--as-border);
    border-radius: var(--as-radius-lg);
    box-shadow: var(--as-shadow-dock);
    pointer-events: auto;
}
[data-theme="autosign"] .as-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: var(--as-space-1);
    min-height: 32px;
    padding: 0 var(--as-space-3);
    border: 1px solid transparent;
    border-radius: var(--as-radius-sm);
    font-size: 13px;
    font-weight: 600;
    line-height: 1;
    white-space: nowrap;
    cursor: pointer;
    user-select: none;
    transition: background-color var(--as-dur-short) var(--as-ease-out),
        border-color var(--as-dur-short) var(--as-ease-out),
        color var(--as-dur-short) var(--as-ease-out),
        transform var(--as-dur-micro) var(--as-ease-out);
}
[data-theme="autosign"] .as-btn:focus-visible {
    outline: 2px solid var(--as-focus);
    outline-offset: 2px;
}
[data-theme="autosign"] .as-btn:active:not(:disabled) {
    transform: translateY(1px);
}
[data-theme="autosign"] .as-btn:disabled {
    opacity: 0.55;
    cursor: not-allowed;
    transform: none;
}
[data-theme="autosign"] .as-btn--full {
    width: 100%;
}
[data-theme="autosign"] .as-btn--primary {
    background-color: var(--as-primary);
    border-color: var(--as-primary);
    color: var(--as-primary-ink);
}
[data-theme="autosign"] .as-btn--danger-solid {
    background-color: var(--as-danger);
    border-color: var(--as-danger);
    color: var(--as-danger-ink);
}
[data-theme="autosign"] .as-btn--secondary {
    background-color: var(--as-surface);
    border-color: var(--as-border-control);
    color: var(--as-ink);
}
[data-theme="autosign"] .as-btn--secondary[data-open="true"] {
    background-color: var(--as-primary-soft);
    border-color: var(--as-primary-border);
    color: var(--as-primary-soft-ink);
}
[data-theme="autosign"] .as-btn--secondary[data-running="true"] {
    background-color: var(--as-surface-subtle);
    border-color: var(--as-border);
    color: var(--as-ink-muted);
}
[data-theme="autosign"] .as-btn--soft {
    background-color: var(--as-primary-soft);
    border-color: var(--as-primary-border);
    color: var(--as-primary-soft-ink);
}
[data-theme="autosign"] .as-btn--choice {
    min-height: 32px;
    padding: 0 var(--as-space-2);
    font-size: 12px;
    font-weight: 500;
    background-color: var(--as-surface);
    border-color: var(--as-border-control);
    color: var(--as-ink);
}
[data-theme="autosign"] .as-btn--choice[data-active="true"] {
    background-color: var(--as-primary-soft);
    border-color: var(--as-primary);
    color: var(--as-primary-soft-ink);
    font-weight: 600;
}
[data-theme="autosign"] .as-btn--stepper {
    width: 44px;
    min-height: 32px;
    padding: 0;
    font-size: 14px;
    font-weight: 700;
    background-color: var(--as-surface);
    border-color: var(--as-border-control);
    color: var(--as-ink);
}
@media (hover: hover) {
    [data-theme="autosign"] .as-btn--primary:hover:not(:disabled) {
        background-color: var(--as-primary-hover);
        border-color: var(--as-primary-hover);
    }
    [data-theme="autosign"] .as-btn--danger-solid:hover:not(:disabled) {
        background-color: var(--as-danger-hover);
        border-color: var(--as-danger-hover);
    }
    [data-theme="autosign"] .as-btn--secondary:hover:not(:disabled),
    [data-theme="autosign"] .as-btn--choice:hover:not(:disabled),
    [data-theme="autosign"] .as-btn--stepper:hover:not(:disabled) {
        background-color: var(--as-surface-hover);
        color: var(--as-ink);
    }
    [data-theme="autosign"] .as-btn--soft:hover:not(:disabled),
    [data-theme="autosign"] .as-btn--choice[data-active="true"]:hover:not(:disabled) {
        background-color: var(--as-primary-soft-hover);
    }
}
[data-theme="autosign"] .as-close-btn {
    position: relative;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 28px;
    height: 28px;
    padding: 0;
    border: 1px solid transparent;
    border-radius: var(--as-radius-sm);
    background-color: transparent;
    color: var(--as-ink-muted);
    font-size: 18px;
    line-height: 1;
    cursor: pointer;
    transition: background-color var(--as-dur-short) var(--as-ease-out),
        color var(--as-dur-short) var(--as-ease-out),
        transform var(--as-dur-micro) var(--as-ease-out);
}
[data-theme="autosign"] .as-close-btn::before {
    content: "";
    position: absolute;
    inset: -8px;
}
[data-theme="autosign"] .as-close-btn:focus-visible {
    outline: 2px solid var(--as-focus);
    outline-offset: 2px;
}
[data-theme="autosign"] .as-close-btn:active {
    transform: translateY(1px);
}
@media (hover: hover) {
    [data-theme="autosign"] .as-close-btn:hover {
        background-color: var(--as-surface-hover);
        color: var(--as-ink);
    }
}
[data-theme="autosign"] .as-status {
    display: inline-flex;
    align-items: center;
    gap: var(--as-space-2);
    min-height: 32px;
    max-width: 420px;
    min-width: 0;
    padding: var(--as-space-1) var(--as-space-3);
    border: 1px solid var(--as-idle-border);
    border-radius: var(--as-radius-pill);
    background-color: var(--as-idle-soft);
    color: var(--as-idle-ink);
    font-size: 12px;
    font-weight: 600;
    line-height: 1.4;
    white-space: normal;
}
[data-theme="autosign"] .as-status-dot {
    width: 8px;
    height: 8px;
    border-radius: var(--as-radius-pill);
    flex: 0 0 auto;
    background-color: var(--as-idle-dot);
}
[data-theme="autosign"] .as-status-text {
    overflow-wrap: break-word;
    min-width: 0;
}
[data-theme="autosign"] .as-status[data-auto-sign-status-type="running"] {
    background-color: var(--as-primary-soft);
    border-color: var(--as-primary-border);
    color: var(--as-primary-soft-ink);
}
[data-theme="autosign"] .as-status[data-auto-sign-status-type="running"] .as-status-dot {
    background-color: var(--as-primary);
}
[data-theme="autosign"] .as-status[data-auto-sign-status-type="waiting"] {
    background-color: var(--as-warning-soft);
    border-color: var(--as-warning-border);
    color: var(--as-warning-soft-ink);
}
[data-theme="autosign"] .as-status[data-auto-sign-status-type="waiting"] .as-status-dot {
    background-color: var(--as-warning-dot);
}
[data-theme="autosign"] .as-status[data-auto-sign-status-type="success"] {
    background-color: var(--as-success-soft);
    border-color: var(--as-success-border);
    color: var(--as-success-ink);
}
[data-theme="autosign"] .as-status[data-auto-sign-status-type="success"] .as-status-dot {
    background-color: var(--as-success-dot);
}
[data-theme="autosign"] .as-status[data-auto-sign-status-type="error"] {
    background-color: var(--as-danger-soft);
    border-color: var(--as-danger-border);
    color: var(--as-danger-soft-ink);
}
[data-theme="autosign"] .as-status[data-auto-sign-status-type="error"] .as-status-dot {
    background-color: var(--as-danger);
}
[data-theme="autosign"].as-settings-panel {
    position: fixed;
    top: 56px;
    left: var(--as-space-2);
    z-index: 9999;
    width: 312px;
    max-width: calc(100% - var(--as-space-4));
    max-height: calc(100dvh - 72px);
    overflow-y: auto;
    padding: 0;
    background-color: var(--as-surface);
    border: 1px solid var(--as-border);
    border-radius: var(--as-radius-lg);
    box-shadow: var(--as-shadow-panel);
    color: var(--as-ink);
    scrollbar-width: thin;
    scrollbar-color: var(--as-border-control) transparent;
}
[data-theme="autosign"] .as-settings-header {
    position: sticky;
    top: 0;
    z-index: 2;
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: var(--as-space-3) var(--as-space-4);
    background-color: var(--as-surface);
    border-bottom: 1px solid var(--as-border);
    border-top-left-radius: var(--as-radius-lg);
    border-top-right-radius: var(--as-radius-lg);
}
[data-theme="autosign"] .as-settings-title {
    font-size: 14px;
    font-weight: 700;
    color: var(--as-ink);
}
[data-theme="autosign"] .as-section {
    padding: var(--as-space-3) var(--as-space-4);
    border-top: 1px solid var(--as-border);
}
[data-theme="autosign"] .as-section--first {
    border-top: none;
}
[data-theme="autosign"] .as-section--tinted {
    background-color: var(--as-surface-subtle);
}
[data-theme="autosign"] .as-section-title {
    font-size: 13px;
    font-weight: 700;
    color: var(--as-ink);
    margin-bottom: var(--as-space-2);
}
[data-theme="autosign"] .as-grid-3 {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: var(--as-space-2);
}
[data-theme="autosign"] .as-stepper-row {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: var(--as-space-2);
    width: 100%;
}
[data-theme="autosign"] .as-stepper-value {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 96px;
    height: 32px;
    padding: 0 var(--as-space-2);
    border: 1px solid var(--as-border);
    border-radius: var(--as-radius-sm);
    background-color: var(--as-surface-subtle);
    font-size: 13px;
    font-weight: 700;
    color: var(--as-ink);
    font-variant-numeric: tabular-nums;
}
[data-theme="autosign"] .as-mt-2 {
    margin-top: var(--as-space-2);
}
[data-theme="autosign"] .as-help {
    margin-top: var(--as-space-2);
    font-size: 12px;
    line-height: 1.5;
    color: var(--as-ink-muted);
}
[data-theme="autosign"] .as-running-hint {
    margin: 0 var(--as-space-4) var(--as-space-3);
    padding: var(--as-space-2) var(--as-space-3);
    border-radius: var(--as-radius-sm);
    background-color: var(--as-warning-soft);
    color: var(--as-warning-soft-ink);
    font-size: 12px;
    line-height: 1.5;
}
[data-theme="autosign"] .as-progress-pill {
    display: inline-flex;
    align-items: center;
    min-height: 32px;
    padding: 0 var(--as-space-3);
    border: 1px solid var(--as-idle-border);
    border-radius: var(--as-radius-pill);
    background-color: var(--as-idle-soft);
    color: var(--as-idle-ink);
    font-size: 12px;
    font-weight: 700;
    white-space: nowrap;
    font-variant-numeric: tabular-nums;
}
[data-theme="autosign"] .as-progress-pill[data-progress-state="active"] {
    background-color: var(--as-primary-soft);
    border-color: var(--as-primary-border);
    color: var(--as-primary-soft-ink);
}
[data-theme="autosign"] .as-progress-pill[data-progress-state="completed"] {
    background-color: var(--as-success-soft);
    border-color: var(--as-success-border);
    color: var(--as-success-ink);
}
[data-theme="autosign"] .as-input {
    width: 100%;
    height: 32px;
    margin: 0;
    padding: 0 var(--as-space-2);
    border: 1px solid var(--as-border-control);
    border-radius: var(--as-radius-sm);
    background-color: var(--as-surface);
    box-shadow: none;
    color: var(--as-ink);
    font-size: 12px;
    outline: 2px solid transparent;
    outline-offset: -2px;
    transition: background-color var(--as-dur-short) var(--as-ease-out),
        border-color var(--as-dur-short) var(--as-ease-out);
}
[data-theme="autosign"] .as-input:focus-visible {
    outline-color: var(--as-focus);
    border-color: var(--as-focus);
}
[data-theme="autosign"] .as-input:disabled {
    opacity: 0.55;
    cursor: not-allowed;
    background-color: var(--as-surface-subtle);
}
[data-theme="autosign"] .as-checkbox-label {
    display: inline-flex;
    align-items: center;
    gap: var(--as-space-2);
    font-size: 12px;
    font-weight: 600;
    color: var(--as-ink);
    cursor: pointer;
    user-select: none;
}
[data-theme="autosign"] .as-checkbox-label:has(.as-checkbox:disabled) {
    opacity: 0.55;
    cursor: not-allowed;
}
[data-theme="autosign"] .as-checkbox {
    width: 15px;
    height: 15px;
    margin: 0;
    accent-color: var(--as-primary);
    cursor: pointer;
}
[data-theme="autosign"] .as-checkbox:focus-visible {
    outline: 2px solid var(--as-focus);
    outline-offset: 2px;
}
[data-theme="autosign"] .as-checkbox:disabled {
    opacity: 0.55;
    cursor: not-allowed;
}
[data-theme="autosign"].as-pos-preview {
    position: fixed;
    z-index: 10000;
    width: 88px;
    height: 44px;
    pointer-events: none;
    transform: translate(-50%, -50%);
}
[data-theme="autosign"] .as-pos-preview-box {
    position: relative;
    width: 100%;
    height: 100%;
    border: 2px dashed var(--as-primary);
    border-radius: var(--as-radius-sm);
    background-color: var(--as-primary-soft);
    opacity: 0.88;
}
[data-theme="autosign"] .as-pos-preview-dot {
    position: absolute;
    top: 50%;
    left: 50%;
    width: 8px;
    height: 8px;
    border-radius: var(--as-radius-pill);
    background-color: var(--as-danger);
    transform: translate(-50%, -50%);
}
[data-theme="autosign"] .as-pos-preview-label {
    position: absolute;
    top: calc(100% + var(--as-space-1));
    left: 50%;
    transform: translateX(-50%);
    padding: 2px var(--as-space-2);
    border: 1px solid var(--as-primary-border);
    border-radius: var(--as-radius-pill);
    background-color: var(--as-surface);
    color: var(--as-primary-soft-ink);
    font-size: 11px;
    font-weight: 700;
    white-space: nowrap;
    box-shadow: var(--as-shadow-dock);
}
@media (prefers-reduced-motion: reduce) {
    [data-theme="autosign"] .as-btn,
    [data-theme="autosign"] .as-close-btn,
    [data-theme="autosign"] .as-input {
        transition: none;
    }
    [data-theme="autosign"] .as-btn:active:not(:disabled),
    [data-theme="autosign"] .as-close-btn:active {
        transform: none;
    }
}
`;

    // ==================== 2. 运行态、安全存储与代际令牌 ====================
    let isRunning = false;
    let processStarted = false;
    let manualStopped = false;
    let activeRunToken = 0;
    let currentProcessingFile = null;
    let statusBadge = null;
    let progressBadge = null;
    let settingsListenerTimer = null;
    let posPreviewTimer = null;
    let screenWakeLock = null;
    let wakeLockRequestPending = false;
    let attentionFlashTimer = null;
    let attentionStopTimer = null;
    let attentionOriginalTitle = null;
    let bootstrapped = false;

    function getScriptVersion() {
        try {
            if (typeof GM_info !== 'undefined' && GM_info && GM_info.script && GM_info.script.version) {
                return String(GM_info.script.version);
            }
        } catch (e) {}
        return 'unknown';
    }

    function readGmValue(key, fallback) {
        try {
            if (typeof GM_getValue === 'function') {
                const val = GM_getValue(key);
                if (val !== undefined && val !== null) return val;
            }
        } catch (e) {
            console.warn(`GM_getValue(${key}) failed:`, e);
        }
        return fallback;
    }

    function writeGmValue(key, value) {
        try {
            if (typeof GM_setValue === 'function') {
                GM_setValue(key, value);
            }
        } catch (e) {
            console.warn(`GM_setValue(${key}) failed:`, e);
        }
    }

    function readSessionItem(key, fallback = null) {
        try {
            if (typeof sessionStorage !== 'undefined') {
                const value = sessionStorage.getItem(key);
                return value === null ? fallback : value;
            }
        } catch (e) {
            console.warn(`sessionStorage.getItem(${key}) failed:`, e);
        }
        return fallback;
    }

    function writeSessionItem(key, value) {
        try {
            if (typeof sessionStorage !== 'undefined') {
                sessionStorage.setItem(key, String(value));
            }
        } catch (e) {
            console.warn(`sessionStorage.setItem(${key}) failed:`, e);
        }
    }

    function removeSessionItem(key) {
        try {
            if (typeof sessionStorage !== 'undefined') {
                sessionStorage.removeItem(key);
            }
        } catch (e) {
            console.warn(`sessionStorage.removeItem(${key}) failed:`, e);
        }
    }

    function normalizeClampedInt(raw, fallback, min, max) {
        if (raw === null || raw === undefined || raw === '') return fallback;
        const parsed = Number(raw);
        if (!Number.isFinite(parsed)) return fallback;
        return Math.min(Math.max(Math.round(parsed), min), max);
    }

    function getSignPositionMode() {
        const mode = readGmValue(SIGN_POSITION_KEY, DEFAULT_SIGN_POSITION);
        return ALL_SIGN_POSITION_OPTIONS.some(option => option.value === mode)
            ? mode
            : DEFAULT_SIGN_POSITION;
    }

    function getSignPositionLabel(mode) {
        const option = ALL_SIGN_POSITION_OPTIONS.find(item => item.value === mode);
        return option ? option.label : '右上';
    }

    function setSignPositionMode(mode) {
        if (!ALL_SIGN_POSITION_OPTIONS.some(option => option.value === mode)) return;
        writeGmValue(SIGN_POSITION_KEY, mode);
    }

    function getQueryIntervalSeconds() {
        const raw = readGmValue(QUERY_INTERVAL_KEY, DEFAULT_QUERY_INTERVAL_SECONDS);
        return normalizeClampedInt(
            raw,
            DEFAULT_QUERY_INTERVAL_SECONDS,
            MIN_QUERY_INTERVAL_SECONDS,
            MAX_QUERY_INTERVAL_SECONDS
        );
    }

    function setQueryIntervalSeconds(seconds) {
        const normalized = normalizeClampedInt(
            seconds,
            DEFAULT_QUERY_INTERVAL_SECONDS,
            MIN_QUERY_INTERVAL_SECONDS,
            MAX_QUERY_INTERVAL_SECONDS
        );
        writeGmValue(QUERY_INTERVAL_KEY, normalized);
        return normalized;
    }

    function getQueryIntervalMs() {
        return getQueryIntervalSeconds() * 1000;
    }

    function getNextFileTimeoutMinutes() {
        const raw = readGmValue(NEXT_FILE_TIMEOUT_KEY, DEFAULT_NEXT_FILE_TIMEOUT_MINUTES);
        return normalizeClampedInt(
            raw,
            DEFAULT_NEXT_FILE_TIMEOUT_MINUTES,
            MIN_NEXT_FILE_TIMEOUT_MINUTES,
            MAX_NEXT_FILE_TIMEOUT_MINUTES
        );
    }

    function setNextFileTimeoutMinutes(minutes) {
        const normalized = normalizeClampedInt(
            minutes,
            DEFAULT_NEXT_FILE_TIMEOUT_MINUTES,
            MIN_NEXT_FILE_TIMEOUT_MINUTES,
            MAX_NEXT_FILE_TIMEOUT_MINUTES
        );
        writeGmValue(NEXT_FILE_TIMEOUT_KEY, normalized);
        return normalized;
    }

    function getNextFileTimeoutMs() {
        return getNextFileTimeoutMinutes() * 60 * 1000;
    }

    function parsePauseKeywords(raw) {
        const parts = String(raw || '')
            .split(/[,，、;；\n]+/)
            .map(item => item.trim())
            .filter(Boolean);
        return Array.from(new Set(parts));
    }

    function getPauseKeywordsRaw() {
        return String(readGmValue(PAUSE_KEYWORDS_KEY, '') || '');
    }

    function getPauseKeywords() {
        return parsePauseKeywords(getPauseKeywordsRaw());
    }

    function setPauseKeywords(raw) {
        const normalizedList = parsePauseKeywords(raw);
        const normalizedText = normalizedList.join(', ');
        writeGmValue(PAUSE_KEYWORDS_KEY, normalizedText);
        return normalizedList;
    }

    function isSoundEnabled() {
        return readGmValue(SOUND_ENABLED_KEY, true) !== false;
    }

    function setSoundEnabled(enabled) {
        const next = Boolean(enabled);
        writeGmValue(SOUND_ENABLED_KEY, next);
        return next;
    }

    function createEmptyRunProgress(active = false) {
        return {
            active: Boolean(active),
            initialTotal: null,
            signedCount: 0,
            addedCount: 0,
            batchIndex: 0,
            batchTotal: 0,
            batchSigned: 0,
            fromSinglePage: false,
            pausedByKeyword: false,
            completed: false
        };
    }

    function normalizeRunProgress(raw) {
        if (!raw || typeof raw !== 'object') return createEmptyRunProgress(false);
        const initialTotal = Number.isInteger(raw.initialTotal) && raw.initialTotal > 0 ? raw.initialTotal : null;
        return {
            active: Boolean(raw.active),
            initialTotal,
            signedCount: Number.isInteger(raw.signedCount) && raw.signedCount >= 0 ? raw.signedCount : 0,
            addedCount: Number.isInteger(raw.addedCount) && raw.addedCount >= 0 ? raw.addedCount : 0,
            batchIndex: Number.isInteger(raw.batchIndex) && raw.batchIndex >= 0 ? raw.batchIndex : 0,
            batchTotal: Number.isInteger(raw.batchTotal) && raw.batchTotal >= 0 ? raw.batchTotal : 0,
            batchSigned: Number.isInteger(raw.batchSigned) && raw.batchSigned >= 0 ? raw.batchSigned : 0,
            fromSinglePage: Boolean(raw.fromSinglePage),
            pausedByKeyword: Boolean(raw.pausedByKeyword),
            completed: Boolean(raw.completed)
        };
    }

    function getRunProgress() {
        return normalizeRunProgress(readGmValue(RUN_PROGRESS_KEY, null));
    }

    function saveRunProgress(progress) {
        const normalized = normalizeRunProgress(progress);
        writeGmValue(RUN_PROGRESS_KEY, normalized);
        renderRunProgressBadge(normalized);
        return normalized;
    }

    function resetRunProgressForNewRun() {
        return saveRunProgress(createEmptyRunProgress(true));
    }

    function syncBatchProgressTotal(currentRemaining) {
        if (!Number.isInteger(currentRemaining) || currentRemaining <= 0) return getRunProgress();
        const progress = getRunProgress();
        progress.active = true;
        progress.pausedByKeyword = false;
        progress.completed = false;
        if (progress.initialTotal === null) {
            progress.initialTotal = currentRemaining;
            progress.addedCount = 0;
        } else {
            const estimatedTotal = progress.signedCount + currentRemaining;
            const delta = Math.max(0, estimatedTotal - progress.initialTotal);
            progress.addedCount = Math.max(progress.addedCount, delta);
        }
        return saveRunProgress(progress);
    }

    function recordBatchSubmittedProgress(selectedCount) {
        const progress = getRunProgress();
        progress.active = true;
        progress.pausedByKeyword = false;
        progress.completed = false;
        progress.batchIndex += 1;
        progress.batchTotal = Number.isInteger(selectedCount) && selectedCount > 0 ? selectedCount : 0;
        progress.batchSigned = 0;
        return saveRunProgress(progress);
    }

    function ensureSignaturePageProgressInitialized(pendingCount) {
        const count = Number.isInteger(pendingCount) && pendingCount > 0 ? pendingCount : 0;
        if (count === 0) return getRunProgress();
        const progress = getRunProgress();
        let changed = false;
        if (progress.initialTotal === null) {
            progress.initialTotal = count;
            progress.addedCount = 0;
            progress.batchIndex = 1;
            progress.batchTotal = count;
            progress.batchSigned = 0;
            progress.fromSinglePage = true;
            changed = true;
        } else if (progress.batchTotal === 0) {
            progress.batchTotal = count;
            progress.batchSigned = 0;
            changed = true;
        }
        if (!progress.active || progress.completed || progress.pausedByKeyword) {
            progress.active = true;
            progress.completed = false;
            progress.pausedByKeyword = false;
            changed = true;
        }
        return changed ? saveRunProgress(progress) : progress;
    }

    function resumeRunProgressAfterKeywordPause(remainingPending) {
        const progress = getRunProgress();
        if (progress.batchTotal > 0 && Number.isInteger(remainingPending) && remainingPending >= 0) {
            const observedBatchDone = Math.max(0, progress.batchTotal - remainingPending);
            const manualDelta = Math.max(0, observedBatchDone - progress.batchSigned);
            progress.signedCount += manualDelta;
            progress.batchSigned += manualDelta;
        }
        progress.active = true;
        progress.pausedByKeyword = false;
        progress.completed = false;
        return saveRunProgress(progress);
    }

    function incrementRunProgressSigned() {
        const progress = getRunProgress();
        progress.signedCount += 1;
        progress.batchSigned += 1;
        return saveRunProgress(progress);
    }

    function markRunProgressCompleted() {
        const progress = getRunProgress();
        progress.active = false;
        progress.pausedByKeyword = false;
        progress.completed = true;
        return saveRunProgress(progress);
    }

    function markRunProgressStopped(pausedByKeyword = false) {
        const progress = getRunProgress();
        if (!progress.active && progress.pausedByKeyword === pausedByKeyword) return progress;
        progress.active = false;
        progress.pausedByKeyword = Boolean(pausedByKeyword);
        return saveRunProgress(progress);
    }

    function formatRunProgressText(progress) {
        const p = normalizeRunProgress(progress);
        if (p.initialTotal !== null) {
            const base = `已签 ${p.signedCount}/${p.initialTotal}`;
            return p.addedCount > 0 ? `${base} (+${p.addedCount})` : base;
        }
        if (p.signedCount > 0) {
            return `已签 ${p.signedCount}`;
        }
        if (p.active) {
            return '统计中...';
        }
        return '';
    }

    function formatRunProgressTitle(progress) {
        const p = normalizeRunProgress(progress);
        const parts = [];
        if (p.batchIndex > 0 && p.batchTotal > 0) {
            parts.push(`第 ${p.batchIndex} 批（本批已签 ${p.batchSigned}/${p.batchTotal}）`);
        }
        if (p.initialTotal !== null) {
            parts.push(`初始总数 ${p.initialTotal} 份`);
        }
        if (p.addedCount > 0) {
            parts.push(`运行期间新增 ${p.addedCount} 份`);
        }
        if (p.completed) {
            parts.push('本轮已全部清空');
        }
        return parts.join('，') || '本轮签章进度';
    }

    function normalizeAutoSignState(state) {
        return Object.values(AUTO_SIGN_STATES).includes(state) ? state : AUTO_SIGN_STATES.IDLE;
    }

    function getAutoSignState() {
        return normalizeAutoSignState(readGmValue(AUTO_SIGN_STATE_KEY, AUTO_SIGN_STATES.IDLE));
    }

    function setAutoSignState(state, syncGmState = true) {
        const normalizedState = normalizeAutoSignState(state);
        if (syncGmState) {
            writeGmValue(AUTO_SIGN_STATE_KEY, normalizedState);
        }
        manualStopped = normalizedState === AUTO_SIGN_STATES.STOPPED;
        return normalizedState;
    }

    function isAutoSignRunningState() {
        return getAutoSignState() === AUTO_SIGN_STATES.RUNNING;
    }

    function isAutoSignManuallyStoppedState() {
        return getAutoSignState() === AUTO_SIGN_STATES.STOPPED;
    }

    function isRunActive(runToken) {
        return runToken === activeRunToken && isRunning && !manualStopped;
    }

    function getPageType(url = window.location.href) {
        const currentUrl = String(url || '');
        if (currentUrl.includes('todoList')) return 'todoList';
        if (currentUrl.includes('librarySignature')) return 'librarySignature';
        if (currentUrl.includes('pageseal/signature')) return 'signature';
        return 'unknown';
    }

    function isSupportedAutoSignPage() {
        return getPageType() !== 'unknown';
    }

    function isCurrentPageVisible() {
        return document.visibilityState === 'visible';
    }

    // ==================== 3. 隐私脱敏日志与导出 ====================
    function getSafeLogUrl(rawUrl = window.location.href) {
        const text = String(rawUrl || '');
        if (!text) return '';
        try {
            const parsed = new URL(text);
            parsed.pathname = parsed.pathname.replace(/;jsessionid=[^/?#]*/gi, ';jsessionid=[已隐藏]');
            for (const key of Array.from(parsed.searchParams.keys())) {
                if (REDACTED_URL_PARAM_RE.test(key)) {
                    parsed.searchParams.set(key, '[已隐藏]');
                }
            }
            if (parsed.hash) {
                let safeHash = parsed.hash.replace(/;jsessionid=[^/?#&]*/gi, ';jsessionid=[已隐藏]');
                const qIndex = safeHash.indexOf('?');
                if (qIndex !== -1) {
                    const hashPath = safeHash.slice(0, qIndex);
                    const hashParams = new URLSearchParams(safeHash.slice(qIndex + 1));
                    for (const key of Array.from(hashParams.keys())) {
                        if (REDACTED_URL_PARAM_RE.test(key)) {
                            hashParams.set(key, '[已隐藏]');
                        }
                    }
                    safeHash = `${hashPath}?${hashParams.toString()}`;
                }
                parsed.hash = safeHash;
            }
            return parsed.toString();
        } catch (e) {
            return '[无效URL]';
        }
    }

    function readLogBuffer() {
        const raw = readSessionItem(AUTO_SIGN_LOG_KEY, '[]');
        try {
            const parsed = JSON.parse(raw);
            return Array.isArray(parsed) ? parsed : [];
        } catch (e) {
            writeSessionItem(AUTO_SIGN_LOG_KEY, '[]');
            return [];
        }
    }

    function appendLogEntry(entry) {
        const logs = readLogBuffer();
        logs.push(entry);
        writeSessionItem(AUTO_SIGN_LOG_KEY, JSON.stringify(logs.slice(-300)));
    }

    function addAutoSignLog(message, level = 'info') {
        appendLogEntry({
            time: new Date().toLocaleString(),
            level,
            message: String(message || '')
        });
    }

    function getSafeLogDetail(detail) {
        try {
            return JSON.parse(JSON.stringify(detail || {}));
        } catch (e) {
            return { value: String(detail || '') };
        }
    }

    function addAutoSignEvent(event, detail = {}, level = 'info') {
        appendLogEntry({
            time: new Date().toLocaleString(),
            level,
            event: String(event || 'unknown_event'),
            detail: getSafeLogDetail(detail),
            context: {
                pageType: getPageType(),
                url: getSafeLogUrl(),
                state: getAutoSignState(),
                isRunning,
                processStarted,
                manualStopped,
                batchSubmitted: hasSubmittedBatchOnce(),
                queryIntervalSeconds: getQueryIntervalSeconds(),
                nextFileTimeoutMinutes: getNextFileTimeoutMinutes()
            }
        });
    }

    function formatAutoSignLogItem(item) {
        if (!item) return '';
        if (item.event) {
            const detailText = item.detail && Object.keys(item.detail).length
                ? ` detail=${JSON.stringify(item.detail)}`
                : '';
            const contextText = item.context ? ` context=${JSON.stringify(item.context)}` : '';
            return `[${item.time}] [${item.level}] ${item.event}${detailText}${contextText}`;
        }
        return `[${item.time}] [${item.level}] ${item.message}`;
    }

    function exportAutoSignLogs() {
        try {
            const logs = readLogBuffer();
            const lines = [
                'Autosign 问题日志',
                `导出时间：${new Date().toLocaleString()}`,
                `脚本版本：${getScriptVersion()}`,
                `当前页面：${getSafeLogUrl()}`,
                `页面类型：${getPageType()}`,
                `浏览器：${navigator.userAgent}`,
                `运行状态：${getAutoSignState()}`,
                `签章位置：${getSignPositionLabel(getSignPositionMode())}`,
                `查询间隔：${getQueryIntervalSeconds()} 秒`,
                `文件加载超时：${getNextFileTimeoutMinutes()} 分钟`,
                `暂停关键词数：${getPauseKeywords().length} 个`,
                `轻提示音：${isSoundEnabled() ? '开启' : '静音'}`,
                `本轮进度：${formatRunProgressText(getRunProgress()) || '未开始'}`,
                `批次已提交标记：${hasSubmittedBatchOnce() ? '是' : '否'}`,
                '',
                '最近日志：',
                ...(logs.some(item => !item.event) ? logs.filter(item => !item.event).map(formatAutoSignLogItem) : ['暂无日志']),
                '',
                '最近事件：',
                ...(logs.some(item => item.event) ? logs.filter(item => item.event).map(formatAutoSignLogItem) : ['暂无事件'])
            ];
            const blob = new Blob(['\ufeff' + lines.join('\n')], { type: 'text/plain;charset=utf-8' });
            const url = URL.createObjectURL(blob);
            const link = document.createElement('a');
            const stamp = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14);
            link.href = url;
            link.download = `autosign-log-${stamp}.txt`;
            document.body.appendChild(link);
            link.click();
            link.remove();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
            setStatus('日志已导出', 'success');
        } catch (e) {
            console.error('导出日志失败:', e);
            setStatus('日志导出失败', 'error');
        }
    }

    // ==================== 4. 可取消 DOM 等待与交互原语 ====================
    function hasClass(element, className) {
        if (!element) return false;
        if (element.classList && typeof element.classList.contains === 'function') {
            return element.classList.contains(className);
        }
        return (` ${String(element.className || '')} `).includes(` ${className} `);
    }

    async function sleepCancelable(ms, runToken) {
        const target = Math.max(0, Number(ms) || 0);
        if (target === 0) return isRunActive(runToken);
        const deadline = Date.now() + target;
        while (Date.now() < deadline) {
            if (!isRunActive(runToken)) return false;
            const remaining = deadline - Date.now();
            await new Promise(resolve => setTimeout(resolve, Math.min(100, Math.max(1, remaining))));
        }
        return isRunActive(runToken);
    }

    function isElementVisible(element) {
        if (!element) return false;
        if (typeof element.isConnected === 'boolean' && !element.isConnected) return false;
        try {
            const style = window.getComputedStyle(element);
            if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') {
                return false;
            }
        } catch (e) {}
        if (typeof element.getBoundingClientRect !== 'function') return true;
        const rect = element.getBoundingClientRect();
        return rect.width > 0 && rect.height > 0;
    }

    function isElementClickable(element) {
        if (!element) return false;
        if (element.disabled) return false;
        const className = typeof element.className === 'string' ? element.className : '';
        if (/is-disabled|\bdisabled\b/.test(className)) return false;
        return isElementVisible(element);
    }

    function findClickableElementByText(container, selectors, text, exact = false) {
        const selectorList = Array.isArray(selectors) ? selectors : [selectors];
        const root = container || document;
        for (const selector of selectorList) {
            const nodes = Array.from(root.querySelectorAll(selector));
            const match = nodes.find(node => {
                const content = (node.textContent || '').trim();
                const textOk = exact ? content === text : content.includes(text);
                return textOk && isElementClickable(node);
            });
            if (match) return match;
        }
        return null;
    }

    async function waitForElement(selector, timeout = 10000, checkVisible = false, runToken = activeRunToken, root = document) {
        const scope = root || document;
        const startTime = Date.now();
        while (Date.now() - startTime < timeout) {
            if (!isRunActive(runToken)) return null;
            const element = checkVisible
                ? Array.from(scope.querySelectorAll(selector)).find(isElementVisible) || null
                : scope.querySelector(selector);
            if (element) {
                return element;
            }
            if (!(await sleepCancelable(100, runToken))) return null;
        }
        return null;
    }

    async function waitForClickableElementByText(selectors, text, timeout = 10000, runToken = activeRunToken, exact = false) {
        const startTime = Date.now();
        while (Date.now() - startTime < timeout) {
            if (!isRunActive(runToken)) return null;
            const match = findClickableElementByText(document, selectors, text, exact);
            if (match) return match;
            if (!(await sleepCancelable(100, runToken))) return null;
        }
        return null;
    }

    async function waitForMessageBoxButtonByText(buttonTexts, timeout = 10000, runToken = activeRunToken) {
        const textList = Array.isArray(buttonTexts) ? buttonTexts : [buttonTexts];
        const startTime = Date.now();
        while (Date.now() - startTime < timeout) {
            if (!isRunActive(runToken)) return null;
            const boxes = Array.from(document.querySelectorAll(SELECTORS.messageBox)).filter(isElementVisible);
            for (const box of boxes) {
                const buttons = Array.from(box.querySelectorAll(SELECTORS.messageBoxButton));
                const button = buttons.find(btn => {
                    const text = (btn.textContent || '').trim();
                    return textList.some(targetText => text.includes(targetText)) && isElementClickable(btn);
                });
                if (button) return button;
            }
            if (!(await sleepCancelable(100, runToken))) return null;
        }
        return null;
    }

    async function waitForMessageBoxClosed(timeout = 5000, runToken = activeRunToken) {
        const startTime = Date.now();
        while (Date.now() - startTime < timeout) {
            if (!isRunActive(runToken)) return false;
            const visibleBox = Array.from(document.querySelectorAll(SELECTORS.messageBox)).some(isElementVisible);
            if (!visibleBox) return true;
            if (!(await sleepCancelable(100, runToken))) return false;
        }
        return false;
    }

    async function waitForLoadingGone(timeout = 15000, runToken = activeRunToken) {
        const startTime = Date.now();
        const isAnyMaskVisible = () => Array.from(document.querySelectorAll(SELECTORS.loadingMask)).some(isElementVisible);
        while (Date.now() - startTime < timeout) {
            if (!isRunActive(runToken)) return false;
            if (!isAnyMaskVisible()) return true;
            if (!(await sleepCancelable(100, runToken))) return false;
        }
        return !isAnyMaskVisible();
    }

    async function waitForDialogByHeaderText(text, timeout = 10000, runToken = activeRunToken) {
        const startTime = Date.now();
        while (Date.now() - startTime < timeout) {
            if (!isRunActive(runToken)) return null;
            const dialogs = Array.from(document.querySelectorAll(SELECTORS.batchDialog));
            const found = dialogs.find(dlg => {
                const header = dlg.querySelector(SELECTORS.dialogHeader);
                return header && (header.textContent || '').includes(text) && isElementVisible(dlg);
            });
            if (found) return found;
            if (!(await sleepCancelable(100, runToken))) return null;
        }
        return null;
    }

    async function waitForUrlIncludes(fragment, timeout = 10000, runToken = activeRunToken) {
        const startTime = Date.now();
        while (Date.now() - startTime < timeout) {
            if (!isRunActive(runToken)) return false;
            if (String(window.location.href || '').includes(fragment)) return true;
            if (!(await sleepCancelable(100, runToken))) return false;
        }
        return false;
    }

    async function waitForAllVisible(selectors, timeout = 10000, runToken = activeRunToken, root = document) {
        const list = Array.isArray(selectors) ? selectors : [selectors];
        const scope = root || document;
        const start = Date.now();
        while (Date.now() - start < timeout) {
            if (!isRunActive(runToken)) return false;
            const allReady = list.every(sel =>
                Array.from(scope.querySelectorAll(sel)).some(isElementVisible)
            );
            if (allReady) return true;
            if (!(await sleepCancelable(100, runToken))) return false;
        }
        return false;
    }

    async function waitForStableProcessButton(timeout = 10000, runToken = activeRunToken) {
        const selectors = [SELECTORS.elementButton, 'button', '.el-button', 'a.el-button'];
        const startTime = Date.now();
        let lastButton = null;
        let stableSince = 0;

        while (Date.now() - startTime < timeout) {
            if (!isRunActive(runToken)) return null;
            if (String(window.location.href || '').includes('librarySignature')) return null;

            await waitForLoadingGone(3000, runToken);
            if (!isRunActive(runToken)) return null;

            const button = findClickableElementByText(document, selectors, '处理', true);
            if (button) {
                if (button === lastButton) {
                    if (Date.now() - stableSince >= 300) {
                        return button;
                    }
                } else {
                    lastButton = button;
                    stableSince = Date.now();
                }
            } else {
                lastButton = null;
                stableSince = 0;
            }

            if (!(await sleepCancelable(100, runToken))) return null;
        }
        return null;
    }

    function simulateClick(element, x, y) {
        const opts = { bubbles: true, cancelable: true, clientX: Math.round(x), clientY: Math.round(y) };
        try {
            if (typeof PointerEvent === 'function') {
                element.dispatchEvent(new PointerEvent('pointerdown', { ...opts, pointerType: 'mouse' }));
            }
        } catch (e) {}
        try { element.dispatchEvent(new MouseEvent('mousedown', opts)); } catch (e) {}
        try {
            if (typeof PointerEvent === 'function') {
                element.dispatchEvent(new PointerEvent('pointerup', { ...opts, pointerType: 'mouse' }));
            }
        } catch (e) {}
        try { element.dispatchEvent(new MouseEvent('mouseup', opts)); } catch (e) {}
        try {
            element.dispatchEvent(new MouseEvent('click', opts));
        } catch (e) {
            try { element.click(); } catch (e2) {}
        }
    }

    async function performReliableClick(element, runToken = activeRunToken) {
        if (!element) return false;
        try {
            if (typeof element.scrollIntoView === 'function') {
                element.scrollIntoView({ behavior: 'instant', block: 'center', inline: 'center' });
            }
            if (!(await sleepCancelable(50, runToken))) return false;
            let target = element;
            if (!isElementClickable(target) && typeof element.closest === 'function') {
                const clickableAncestor = element.closest('label, button, a, .el-checkbox, .el-button');
                if (clickableAncestor) target = clickableAncestor;
            }
            if (!isElementClickable(target)) {
                try { target.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true })); } catch (e) {}
                try { target.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, cancelable: true })); } catch (e) {}
                try { return target.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })); } catch (e) { return false; }
            }
            target.click();
            return true;
        } catch (e) {
            try { element.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true })); } catch (e2) {}
            try { element.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, cancelable: true })); } catch (e3) {}
            try { return element.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })); } catch (e4) { return false; }
        }
    }

    function stopAttentionFlash() {
        if (attentionFlashTimer) {
            clearInterval(attentionFlashTimer);
            attentionFlashTimer = null;
        }
        if (attentionStopTimer) {
            clearTimeout(attentionStopTimer);
            attentionStopTimer = null;
        }
        if (attentionOriginalTitle !== null) {
            try { document.title = attentionOriginalTitle; } catch (e) {}
            attentionOriginalTitle = null;
        }
    }

    function playNotificationSound(kind = 'complete') {
        if (!isSoundEnabled()) return;
        let ctx = null;
        try {
            const AudioCtx = window.AudioContext;
            if (typeof AudioCtx !== 'function') return;
            ctx = new AudioCtx();
            if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
                Promise.resolve(ctx.resume()).catch(() => {});
            }
            const notes = kind === 'attention'
                ? [{ freq: 440, delay: 0, duration: 0.14 }, { freq: 349.23, delay: 0.18, duration: 0.16 }]
                : [{ freq: 523.25, delay: 0, duration: 0.12 }, { freq: 659.25, delay: 0.14, duration: 0.16 }];
            const now = ctx.currentTime || 0;
            notes.forEach(note => {
                const osc = ctx.createOscillator();
                const gain = ctx.createGain();
                osc.type = 'sine';
                osc.frequency.setValueAtTime(note.freq, now + note.delay);
                gain.gain.setValueAtTime(0.08, now + note.delay);
                gain.gain.exponentialRampToValueAtTime(0.001, now + note.delay + note.duration);
                osc.connect(gain);
                gain.connect(ctx.destination);
                osc.start(now + note.delay);
                osc.stop(now + note.delay + note.duration);
            });
            const closingCtx = ctx;
            setTimeout(() => {
                Promise.resolve(closingCtx.close?.()).catch(() => {});
            }, 600);
        } catch (e) {
            if (ctx) {
                Promise.resolve(ctx.close?.()).catch(() => {});
            }
            console.warn('playNotificationSound failed:', e);
        }
    }

    function notifyAttention(message, options = {}) {
        const showAlert = options.showAlert !== false;
        const skipLog = options.skipLog === true;
        const notificationTitle = options.notificationTitle || '签章需要人工介入';
        if (!skipLog) {
            addAutoSignLog(message, showAlert ? 'error' : 'status');
        }
        addAutoSignEvent('attention_required', { message, showAlert }, showAlert ? 'error' : 'warn');
        playNotificationSound('attention');
        if (showAlert) {
            try {
                if (typeof alert === 'function') alert(message);
            } catch (e) {}
        }
        try {
            stopAttentionFlash();
            attentionOriginalTitle = document.title;
            let flash = true;
            attentionFlashTimer = setInterval(() => {
                document.title = flash ? `【需要处理】${attentionOriginalTitle}` : attentionOriginalTitle;
                flash = !flash;
            }, 600);
            attentionStopTimer = setTimeout(stopAttentionFlash, 30000);
        } catch (e) {}
        try {
            if (window.Notification && Notification.permission === 'granted') {
                new Notification(notificationTitle, { body: message });
            } else if (window.Notification && Notification.permission !== 'denied') {
                Notification.requestPermission();
            }
        } catch (e) {}
    }

    // ==================== 5. 隔离样式与轻量 UI 组件 ====================
    function ensureAutoSignStyles() {
        if (typeof document === 'undefined') return;
        if (document.querySelector('style[data-auto-sign-styles]')) return;
        const styleEl = document.createElement('style');
        styleEl.setAttribute('data-auto-sign-styles', 'true');
        styleEl.textContent = AUTO_SIGN_UI_STYLES;
        const container = document.head || document.documentElement || document.body;
        if (container) container.appendChild(styleEl);
    }

    function getControlToolbar() {
        ensureAutoSignStyles();
        let toolbar = document.querySelector('div[data-auto-sign-toolbar]');
        if (toolbar) return toolbar;

        toolbar = document.createElement('div');
        toolbar.setAttribute('data-auto-sign-toolbar', 'true');
        toolbar.setAttribute('data-theme', 'autosign');
        toolbar.className = 'as-toolbar';
        document.body.appendChild(toolbar);
        return toolbar;
    }

    function setStatus(text, type = 'running', shouldLog = true) {
        try {
            const badge = document.querySelector('span[data-auto-sign-status]') || statusBadge;
            const normalizedText = String(text || '');
            if (badge) {
                const textEl = badge.querySelector('span[data-auto-sign-status-text]');
                badge.setAttribute('data-auto-sign-status-type', type);
                badge.title = normalizedText;
                if (textEl) {
                    textEl.textContent = normalizedText;
                } else {
                    badge.textContent = normalizedText;
                }
            }
            if (shouldLog) {
                addAutoSignLog(normalizedText, type === 'error' ? 'error' : 'status');
            }
        } catch (e) {}
    }

    function renderRunProgressBadge(progressOverride = null) {
        try {
            const badge = document.querySelector('span[data-auto-sign-progress]') || progressBadge;
            if (!badge) return;
            const progress = progressOverride ? normalizeRunProgress(progressOverride) : getRunProgress();
            const text = formatRunProgressText(progress);
            if (!text) {
                badge.style.display = 'none';
                badge.textContent = '';
                badge.removeAttribute('data-progress-state');
                badge.title = '';
                return;
            }
            const state = progress.completed ? 'completed' : (progress.active ? 'active' : 'idle');
            badge.style.display = 'inline-flex';
            badge.setAttribute('data-progress-state', state);
            badge.textContent = text;
            badge.title = formatRunProgressTitle(progress);
        } catch (e) {}
    }

    function clearSignPositionPreview() {
        if (posPreviewTimer !== null) {
            clearTimeout(posPreviewTimer);
            posPreviewTimer = null;
        }
        document.querySelectorAll('div[data-auto-sign-pos-preview]').forEach(el => el.remove());
    }

    function showSignPositionPreview(mode) {
        clearSignPositionPreview();
        if (getPageType() !== 'signature') return null;
        const canvas = Array.from(document.querySelectorAll(SELECTORS.signatureCanvas)).find(isElementVisible);
        if (!canvas || typeof canvas.getBoundingClientRect !== 'function') return null;

        const rect = canvas.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return null;

        const isRandom = mode === 'random';
        const effectiveMode = isRandom
            ? RANDOM_SIGN_POSITION_MODES[Math.floor(Math.random() * RANDOM_SIGN_POSITION_MODES.length)]
            : mode;
        const pos = calculateFixedSignPosition(rect, effectiveMode, rect.width * 0.05, rect.height * 0.05);
        const vpW = (typeof window.innerWidth === 'number' && window.innerWidth > 0) ? window.innerWidth : 1280;
        const vpH = (typeof window.innerHeight === 'number' && window.innerHeight > 0) ? window.innerHeight : 800;
        const clampedX = Math.min(Math.max(Math.round(pos.x), 56), Math.max(56, vpW - 56));
        const clampedY = Math.min(Math.max(Math.round(pos.y), 44), Math.max(44, vpH - 44));

        ensureAutoSignStyles();
        const preview = document.createElement('div');
        preview.setAttribute('data-auto-sign-pos-preview', 'true');
        preview.setAttribute('data-theme', 'autosign');
        preview.setAttribute('aria-hidden', 'true');
        preview.className = 'as-pos-preview';
        preview.style.left = `${clampedX}px`;
        preview.style.top = `${clampedY}px`;

        const box = document.createElement('div');
        box.className = 'as-pos-preview-box';
        const dot = document.createElement('span');
        dot.className = 'as-pos-preview-dot';
        box.appendChild(dot);

        const label = document.createElement('span');
        label.className = 'as-pos-preview-label';
        const labelName = getSignPositionLabel(effectiveMode);
        label.textContent = isRandom ? `随机示例：${labelName}` : `预计落点：${labelName}`;

        const host = document.body || document.documentElement;
        if (!host) return null;

        preview.appendChild(box);
        preview.appendChild(label);
        host.appendChild(preview);

        posPreviewTimer = setTimeout(() => {
            posPreviewTimer = null;
            preview.remove();
        }, POSITION_PREVIEW_DURATION_MS);

        return preview;
    }

    function createControlButton() {
        const toolbar = getControlToolbar();
        let button = document.querySelector('button[data-auto-sign-control]');
        if (!button) {
            button = document.createElement('button');
            button.type = 'button';
            button.setAttribute('data-auto-sign-control', 'true');
            const runningNow = isAutoSignRunningState();
            button.textContent = runningNow ? '停止运行' : '运行';
            button.className = runningNow ? 'as-btn as-btn--danger-solid' : 'as-btn as-btn--primary';
            button.onclick = function() {
                const currentRunning = isAutoSignRunningState();
                if (currentRunning) {
                    addAutoSignEvent('manual_stop_click', { running: currentRunning }, 'warn');
                    stopProcess();
                } else {
                    addAutoSignEvent('manual_start_click', { running: currentRunning }, 'info');
                    manualStopped = false;
                    resetSignEntryClickedFlags();
                    startProcess({ forceFromManualStart: true });
                }
            };
            toolbar.appendChild(button);
        }

        createSettingsButton(toolbar);

        const existingProgress = document.querySelector('span[data-auto-sign-progress]');
        if (!existingProgress || (progressBadge && !progressBadge.isConnected)) {
            progressBadge = document.createElement('span');
            progressBadge.setAttribute('data-auto-sign-progress', 'true');
            progressBadge.className = 'as-progress-pill';
            progressBadge.style.display = 'none';
            toolbar.appendChild(progressBadge);
            renderRunProgressBadge();
        } else {
            progressBadge = existingProgress;
            renderRunProgressBadge();
        }

        const existingBadge = document.querySelector('span[data-auto-sign-status]');
        if (!existingBadge || (statusBadge && !statusBadge.isConnected)) {
            statusBadge = document.createElement('span');
            statusBadge.setAttribute('data-auto-sign-status', 'true');
            statusBadge.setAttribute('data-auto-sign-status-type', 'idle');
            statusBadge.setAttribute('role', 'status');
            statusBadge.setAttribute('aria-live', 'polite');
            statusBadge.className = 'as-status';
            const statusDot = document.createElement('span');
            statusDot.setAttribute('data-auto-sign-status-dot', 'true');
            statusDot.className = 'as-status-dot';
            const statusText = document.createElement('span');
            statusText.setAttribute('data-auto-sign-status-text', 'true');
            statusText.className = 'as-status-text';
            statusText.textContent = '就绪';
            statusBadge.appendChild(statusDot);
            statusBadge.appendChild(statusText);
            toolbar.appendChild(statusBadge);
            setStatus('就绪', 'idle', false);
        } else {
            statusBadge = existingBadge;
        }
        return button;
    }

    function createSettingsButton(toolbar) {
        if (document.querySelector('button[data-auto-sign-settings]')) return;
        const settingsButton = document.createElement('button');
        settingsButton.type = 'button';
        settingsButton.setAttribute('data-auto-sign-settings', 'true');
        settingsButton.setAttribute('aria-expanded', 'false');
        settingsButton.textContent = '设置';
        settingsButton.className = 'as-btn as-btn--secondary';
        settingsButton.onclick = function() {
            toggleSettingsPanel();
        };
        (toolbar || getControlToolbar()).appendChild(settingsButton);
        updateSettingsButtonState(isAutoSignRunningState());
    }

    function updateSignPositionButtons() {
        const currentMode = getSignPositionMode();
        const running = isAutoSignRunningState();
        document.querySelectorAll('button[data-auto-sign-position-option]').forEach(button => {
            const active = button.dataset.value === currentMode;
            button.setAttribute('data-active', active ? 'true' : 'false');
            button.setAttribute('aria-pressed', active ? 'true' : 'false');
            button.disabled = running;
        });
    }

    function setSettingsDisabledState(running) {
        const disabledHint = document.querySelector('div[data-auto-sign-settings-running-hint]');
        updateSignPositionButtons();
        document.querySelectorAll('[data-auto-sign-stepper-btn], [data-auto-sign-config-control]').forEach(ctrl => {
            ctrl.disabled = running === true;
        });
        if (disabledHint) {
            disabledHint.style.display = running ? 'block' : 'none';
        }
    }

    function updateSettingsButtonState(running) {
        const settingsButton = document.querySelector('button[data-auto-sign-settings]');
        if (settingsButton) {
            settingsButton.setAttribute('data-running', running ? 'true' : 'false');
            settingsButton.title = running ? '运行中可查看设置或导出日志，停止后可修改配置' : '打开签章设置';
        }
        setSettingsDisabledState(running);
    }

    function clearPendingSettingsListeners() {
        if (settingsListenerTimer !== null) {
            clearTimeout(settingsListenerTimer);
            settingsListenerTimer = null;
        }
    }

    function flushPauseKeywordsInput(panel) {
        if (!panel || isAutoSignRunningState()) return;
        const pauseInput = panel.querySelector('input[data-auto-sign-pause-keywords]');
        if (!pauseInput) return;
        const prevRaw = getPauseKeywordsRaw();
        const list = setPauseKeywords(pauseInput.value);
        const nextRaw = list.join(', ');
        if (nextRaw !== prevRaw) {
            setStatus(list.length ? `已设置 ${list.length} 个暂停关键词` : '已清空暂停关键词', 'idle');
        }
    }

    function closeSettingsPanel() {
        clearPendingSettingsListeners();
        clearSignPositionPreview();
        const panel = document.querySelector('div[data-auto-sign-settings-panel]');
        if (panel) {
            flushPauseKeywordsInput(panel);
            panel.remove();
        }
        const settingsButton = document.querySelector('button[data-auto-sign-settings]');
        if (settingsButton) {
            settingsButton.setAttribute('aria-expanded', 'false');
            settingsButton.setAttribute('data-open', 'false');
        }
        document.removeEventListener('mousedown', handleSettingsOutsideClick, true);
        document.removeEventListener('keydown', handleSettingsEscapeKey, true);
    }

    function handleSettingsOutsideClick(event) {
        const panel = document.querySelector('div[data-auto-sign-settings-panel]');
        const settingsButton = document.querySelector('button[data-auto-sign-settings]');
        if (!panel) {
            closeSettingsPanel();
            return;
        }
        if (panel.contains(event.target) || settingsButton?.contains(event.target)) {
            return;
        }
        closeSettingsPanel();
    }

    function handleSettingsEscapeKey(event) {
        if (event.key === 'Escape') {
            closeSettingsPanel();
        }
    }

    function createStepperSection({
        title,
        helpText,
        decreaseAttr,
        valueAttr,
        increaseAttr,
        getValueText,
        onStep
    }) {
        const section = document.createElement('div');
        section.className = 'as-section';

        const label = document.createElement('div');
        label.className = 'as-section-title';
        label.textContent = title;

        const row = document.createElement('div');
        row.className = 'as-stepper-row';

        const decreaseBtn = document.createElement('button');
        decreaseBtn.type = 'button';
        decreaseBtn.setAttribute(decreaseAttr, 'true');
        decreaseBtn.setAttribute('data-auto-sign-stepper-btn', 'true');
        decreaseBtn.setAttribute('aria-label', `减少${title}`);
        decreaseBtn.className = 'as-btn as-btn--stepper';
        decreaseBtn.textContent = '-';

        const valueEl = document.createElement('span');
        valueEl.setAttribute(valueAttr, 'true');
        valueEl.className = 'as-stepper-value';
        valueEl.textContent = getValueText();

        const increaseBtn = document.createElement('button');
        increaseBtn.type = 'button';
        increaseBtn.setAttribute(increaseAttr, 'true');
        increaseBtn.setAttribute('data-auto-sign-stepper-btn', 'true');
        increaseBtn.setAttribute('aria-label', `增加${title}`);
        increaseBtn.className = 'as-btn as-btn--stepper';
        increaseBtn.textContent = '+';

        decreaseBtn.onclick = () => {
            onStep(-1);
            valueEl.textContent = getValueText();
        };
        increaseBtn.onclick = () => {
            onStep(1);
            valueEl.textContent = getValueText();
        };

        row.appendChild(decreaseBtn);
        row.appendChild(valueEl);
        row.appendChild(increaseBtn);

        const help = document.createElement('div');
        help.className = 'as-help';
        help.textContent = helpText;

        section.appendChild(label);
        section.appendChild(row);
        section.appendChild(help);
        return section;
    }

    function toggleSettingsPanel() {
        ensureAutoSignStyles();
        if (document.querySelector('div[data-auto-sign-settings-panel]')) {
            closeSettingsPanel();
            return;
        }

        const panel = document.createElement('div');
        panel.setAttribute('data-auto-sign-settings-panel', 'true');
        panel.setAttribute('data-theme', 'autosign');
        panel.setAttribute('role', 'dialog');
        panel.setAttribute('aria-label', '签章设置');
        panel.className = 'as-settings-panel';

        const toolbar = document.querySelector('div[data-auto-sign-toolbar]');
        if (toolbar && typeof toolbar.getBoundingClientRect === 'function') {
            const rect = toolbar.getBoundingClientRect();
            if (rect.bottom > 0) {
                const topPx = Math.round(rect.bottom + 8);
                panel.style.top = `${topPx}px`;
                panel.style.maxHeight = `calc(100dvh - ${topPx + 12}px)`;
            }
        }

        const header = document.createElement('div');
        header.className = 'as-settings-header';
        const title = document.createElement('span');
        title.className = 'as-settings-title';
        title.textContent = '签章设置';
        const closeBtn = document.createElement('button');
        closeBtn.type = 'button';
        closeBtn.className = 'as-close-btn';
        closeBtn.setAttribute('aria-label', '关闭设置');
        closeBtn.textContent = '×';
        closeBtn.onclick = closeSettingsPanel;
        header.appendChild(title);
        header.appendChild(closeBtn);

        const positionSection = document.createElement('div');
        positionSection.className = 'as-section as-section--first as-section--tinted';

        const positionLabel = document.createElement('div');
        positionLabel.className = 'as-section-title';
        positionLabel.textContent = '签章位置';

        const positionGrid = document.createElement('div');
        positionGrid.setAttribute('data-auto-sign-position-grid', 'true');
        positionGrid.className = 'as-grid-3';

        const createPositionButton = option => {
            const item = document.createElement('button');
            item.type = 'button';
            item.setAttribute('data-auto-sign-position-option', 'true');
            item.dataset.value = option.value;
            item.className = 'as-btn as-btn--choice';
            item.textContent = option.label;
            item.onclick = function() {
                if (isAutoSignRunningState()) {
                    setStatus('运行中：停止后才能修改签字位置', 'waiting');
                    return;
                }
                setSignPositionMode(option.value);
                updateSignPositionButtons();
                showSignPositionPreview(option.value);
                setStatus(`已选择签字位置：${option.label}`, 'idle');
            };
            return item;
        };

        SIGN_POSITION_OPTIONS.forEach(option => {
            positionGrid.appendChild(createPositionButton(option));
        });

        const randomPositionButton = createPositionButton(RANDOM_SIGN_POSITION_OPTION);
        randomPositionButton.className = 'as-btn as-btn--choice as-btn--full as-mt-2';

        positionSection.appendChild(positionLabel);
        positionSection.appendChild(positionGrid);
        positionSection.appendChild(randomPositionButton);

        const querySection = createStepperSection({
            title: '查询间隔',
            helpText: '后续批次点击“查询”的间隔；网速慢可适当调大。',
            decreaseAttr: 'data-auto-sign-query-interval-decrease',
            valueAttr: 'data-auto-sign-query-interval-value',
            increaseAttr: 'data-auto-sign-query-interval-increase',
            getValueText: () => `${getQueryIntervalSeconds()} 秒`,
            onStep: step => {
                if (isAutoSignRunningState()) {
                    setStatus('运行中：停止后才能修改查询间隔', 'waiting');
                    return;
                }
                const seconds = setQueryIntervalSeconds(getQueryIntervalSeconds() + step);
                setStatus(`已设置查询间隔：${seconds} 秒`, 'idle');
            }
        });

        const timeoutSection = createStepperSection({
            title: '文件加载超时',
            helpText: '切换下一个文件后，等待画布和签名模块加载的最长时间；网速慢可适当调大。',
            decreaseAttr: 'data-auto-sign-next-file-timeout-decrease',
            valueAttr: 'data-auto-sign-next-file-timeout-value',
            increaseAttr: 'data-auto-sign-next-file-timeout-increase',
            getValueText: () => `${getNextFileTimeoutMinutes()} 分钟`,
            onStep: step => {
                if (isAutoSignRunningState()) {
                    setStatus('运行中：停止后才能修改文件加载超时', 'waiting');
                    return;
                }
                const minutes = setNextFileTimeoutMinutes(getNextFileTimeoutMinutes() + step);
                setStatus(`已设置文件加载超时：${minutes} 分钟`, 'idle');
            }
        });

        const pauseSection = document.createElement('div');
        pauseSection.className = 'as-section';
        const pauseLabel = document.createElement('div');
        pauseLabel.className = 'as-section-title';
        pauseLabel.textContent = '遇关键词暂停手签';
        const pauseInput = document.createElement('input');
        pauseInput.type = 'text';
        pauseInput.setAttribute('data-auto-sign-pause-keywords', 'true');
        pauseInput.setAttribute('data-auto-sign-config-control', 'true');
        pauseInput.setAttribute('aria-label', '遇关键词暂停手签');
        pauseInput.setAttribute('autocomplete', 'off');
        pauseInput.className = 'as-input';
        pauseInput.placeholder = '如：勘察报告,交底（留空则全部自动签）';
        pauseInput.value = getPauseKeywordsRaw();
        pauseInput.oninput = () => {
            if (isAutoSignRunningState()) return;
            setPauseKeywords(pauseInput.value);
        };
        const savePauseInput = () => {
            if (isAutoSignRunningState()) return;
            const prevRaw = getPauseKeywordsRaw();
            const list = setPauseKeywords(pauseInput.value);
            const nextRaw = list.join(', ');
            pauseInput.value = nextRaw;
            if (nextRaw !== prevRaw) {
                setStatus(list.length ? `已设置 ${list.length} 个暂停关键词` : '已清空暂停关键词', 'idle');
            }
        };
        pauseInput.onchange = savePauseInput;
        pauseInput.onblur = savePauseInput;
        const pauseHelp = document.createElement('div');
        pauseHelp.className = 'as-help';
        pauseHelp.textContent = '文件名命中任意关键词时暂停并提示音提醒，由你手动落章；多个词用逗号分隔。';
        pauseSection.appendChild(pauseLabel);
        pauseSection.appendChild(pauseInput);
        pauseSection.appendChild(pauseHelp);

        const soundSection = document.createElement('div');
        soundSection.className = 'as-section';
        const soundLabel = document.createElement('label');
        soundLabel.className = 'as-checkbox-label';
        const soundCheckbox = document.createElement('input');
        soundCheckbox.type = 'checkbox';
        soundCheckbox.setAttribute('data-auto-sign-sound-toggle', 'true');
        soundCheckbox.setAttribute('data-auto-sign-config-control', 'true');
        soundCheckbox.className = 'as-checkbox';
        soundCheckbox.checked = isSoundEnabled();
        soundCheckbox.onchange = () => {
            if (isAutoSignRunningState()) {
                soundCheckbox.checked = isSoundEnabled();
                return;
            }
            const next = setSoundEnabled(soundCheckbox.checked);
            setStatus(next ? '已开启完成与暂停轻提示音' : '已关闭轻提示音', 'idle');
        };
        const soundText = document.createElement('span');
        soundText.textContent = '完成或暂停时播放轻提示音';
        soundLabel.appendChild(soundCheckbox);
        soundLabel.appendChild(soundText);
        soundSection.appendChild(soundLabel);

        const feedbackSection = document.createElement('div');
        feedbackSection.className = 'as-section';
        const feedbackLabel = document.createElement('div');
        feedbackLabel.className = 'as-section-title';
        feedbackLabel.textContent = '问题反馈';
        const exportLogButton = document.createElement('button');
        exportLogButton.type = 'button';
        exportLogButton.setAttribute('data-auto-sign-export-log', 'true');
        exportLogButton.className = 'as-btn as-btn--soft as-btn--full';
        exportLogButton.textContent = '导出日志';
        exportLogButton.onclick = exportAutoSignLogs;
        const feedbackHelp = document.createElement('div');
        feedbackHelp.className = 'as-help';
        feedbackHelp.textContent = '遇到异常时导出排障日志（自动隐藏敏感链接参数，不含业务文件名）。';
        feedbackSection.appendChild(feedbackLabel);
        feedbackSection.appendChild(exportLogButton);
        feedbackSection.appendChild(feedbackHelp);

        const disabledHint = document.createElement('div');
        disabledHint.setAttribute('data-auto-sign-settings-running-hint', 'true');
        disabledHint.className = 'as-running-hint';
        disabledHint.textContent = '运行中请先停止再修改配置（仍可导出日志）';

        panel.appendChild(header);
        panel.appendChild(positionSection);
        panel.appendChild(pauseSection);
        panel.appendChild(querySection);
        panel.appendChild(timeoutSection);
        panel.appendChild(soundSection);
        panel.appendChild(feedbackSection);
        panel.appendChild(disabledHint);
        document.body.appendChild(panel);

        const settingsButton = document.querySelector('button[data-auto-sign-settings]');
        if (settingsButton) {
            settingsButton.setAttribute('aria-expanded', 'true');
            settingsButton.setAttribute('data-open', 'true');
        }

        setSettingsDisabledState(isAutoSignRunningState());
        clearPendingSettingsListeners();
        settingsListenerTimer = setTimeout(() => {
            settingsListenerTimer = null;
            if (!panel.isConnected) return;
            document.addEventListener('mousedown', handleSettingsOutsideClick, true);
            document.addEventListener('keydown', handleSettingsEscapeKey, true);
        }, 0);
    }

    function removeControlUi() {
        closeSettingsPanel();
        clearSignPositionPreview();
        const toolbar = document.querySelector('div[data-auto-sign-toolbar]');
        if (toolbar) toolbar.remove();
        statusBadge = null;
        progressBadge = null;
    }

    function syncControlVisibility() {
        if (isSupportedAutoSignPage()) {
            createControlButton();
            return;
        }
        if (!isRunning && !processStarted) {
            removeControlUi();
        }
    }

    // ==================== 6. 三页业务控制器（待办 / 批量 / 签字） ====================
    function calculateFixedSignPosition(rect, mode, marginX, marginY) {
        if (mode === 'top-left') return { x: rect.left + marginX, y: rect.top + marginY };
        if (mode === 'top-center') return { x: rect.left + (rect.width * 0.5), y: rect.top + marginY };
        if (mode === 'bottom-left') return { x: rect.left + marginX, y: rect.bottom - marginY };
        if (mode === 'bottom-center') return { x: rect.left + (rect.width * 0.5), y: rect.bottom - marginY };
        if (mode === 'bottom-right') return { x: rect.right - marginX, y: rect.bottom - marginY };
        if (mode === 'middle-left') return { x: rect.left + marginX, y: rect.top + (rect.height * 0.5) };
        if (mode === 'center') return { x: rect.left + (rect.width * 0.5), y: rect.top + (rect.height * 0.5) };
        if (mode === 'middle-right') return { x: rect.right - marginX, y: rect.top + (rect.height * 0.5) };
        return { x: rect.right - marginX, y: rect.top + marginY };
    }

    function calculateSignPosition(canvas) {
        const rect = canvas.getBoundingClientRect();
        let mode = getSignPositionMode();
        const marginX = rect.width * 0.05;
        const marginY = rect.height * 0.05;
        if (mode === 'random') {
            mode = RANDOM_SIGN_POSITION_MODES[Math.floor(Math.random() * RANDOM_SIGN_POSITION_MODES.length)];
            addAutoSignEvent('random_sign_position', {
                selectedMode: mode,
                selectedLabel: getSignPositionLabel(mode)
            }, 'info');
        }
        return calculateFixedSignPosition(rect, mode, marginX, marginY);
    }

    function hasSubmittedBatchOnce() {
        return readSessionItem(BATCH_SUBMITTED_KEY) === 'true';
    }

    function markBatchSubmitted(detail = {}) {
        writeSessionItem(BATCH_SUBMITTED_KEY, 'true');
        addAutoSignEvent('batch_submit', detail, 'info');
    }

    function resetBatchSubmitted() {
        removeSessionItem(BATCH_SUBMITTED_KEY);
    }

    function resetSignEntryClickedFlags() {
        try {
            document.querySelectorAll('[data-auto-sign-entry-clicked]').forEach(element => {
                delete element.dataset.autoSignEntryClicked;
            });
        } catch (e) {}
    }

    // ---- 6.1 待办页 ----
    async function findSignButton(timeout = 10000, runToken = activeRunToken) {
        const startTime = Date.now();
        while (Date.now() - startTime < timeout) {
            if (!isRunActive(runToken)) return null;
            await waitForLoadingGone(3000, runToken);
            if (!isRunActive(runToken)) return null;

            const button =
                findClickableElementByText(document, SELECTORS.signEntryButton, '电子签章') ||
                findClickableElementByText(document, 'button', '电子签章');
            if (button) return button;

            if (!(await sleepCancelable(200, runToken))) return null;
        }
        return null;
    }

    async function waitForEntryFlowReady(timeout = ENTRY_FLOW_READY_TIMEOUT_MS, runToken = activeRunToken) {
        const start = Date.now();
        addAutoSignEvent('entry_flow_wait_start', { timeout }, 'info');

        while (Date.now() - start < timeout) {
            if (!isRunActive(runToken)) return false;

            await waitForLoadingGone(3000, runToken);
            if (!isRunActive(runToken)) return false;

            if (String(window.location.href || '').includes('librarySignature')) {
                addAutoSignEvent('entry_flow_ready', {
                    reason: 'library_signature_url',
                    elapsedMs: Date.now() - start
                }, 'info');
                return true;
            }

            const processButton = await waitForStableProcessButton(800, runToken);
            if (processButton) {
                addAutoSignEvent('entry_flow_ready', {
                    reason: 'process_button_ready',
                    elapsedMs: Date.now() - start
                }, 'info');
                return true;
            }

            if (!(await sleepCancelable(200, runToken))) return false;
        }

        if (isRunActive(runToken)) {
            addAutoSignEvent('entry_flow_timeout', { timeout }, 'error');
        }
        return false;
    }

    async function initializeProcess(runToken = activeRunToken) {
        try {
            setStatus('正在等待待办页面加载...');
            await waitForLoadingGone(15000, runToken);
            if (!isRunActive(runToken)) return false;

            setStatus('正在查找电子签章入口...');
            const signButton = await findSignButton(10000, runToken);
            if (!isRunActive(runToken)) return false;

            if (!signButton) {
                addAutoSignEvent('todo_no_sign_entry', { pageType: getPageType() }, 'info');
                stopProcess({ statusText: '没有电子签章待办，已停止', statusType: 'idle' });
                return true;
            }

            setStatus('正在进入电子签章流程...');
            if (signButton.dataset.autoSignEntryClicked) {
                addAutoSignEvent('sign_entry_click_skipped', {
                    reason: 'entry_button_already_clicked'
                }, 'warn');
            } else {
                signButton.dataset.autoSignEntryClicked = 'true';
                const clicked = await performReliableClick(signButton, runToken);
                if (!isRunActive(runToken)) return false;
                addAutoSignEvent('sign_entry_click', { clicked }, clicked ? 'info' : 'warn');
            }

            const entryReady = await waitForEntryFlowReady(ENTRY_FLOW_READY_TIMEOUT_MS, runToken);
            if (!isRunActive(runToken)) return false;
            if (!entryReady) {
                notifyAttention('进入电子签章流程超过 2 分钟仍未出现处理按钮或批量签章页面，请检查页面加载状态或浏览器弹窗权限。');
                stopProcess({
                    statusText: '进入电子签章流程超时，请检查页面状态或弹窗权限',
                    statusType: 'error',
                    keepAttentionFlash: true
                });
                return false;
            }

            setStatus('正在等待待办列表刷新...');
            await waitForLoadingGone(15000, runToken);
            if (!isRunActive(runToken)) return false;

            setStatus('正在查找处理按钮...');
            let processButton = null;
            const waitProcessStart = Date.now();
            while (Date.now() - waitProcessStart < PROCESS_BUTTON_WAIT_TIMEOUT_MS) {
                if (!isRunActive(runToken)) return false;
                if (String(window.location.href || '').includes('librarySignature')) break;
                processButton = await waitForStableProcessButton(3000, runToken);
                if (processButton) break;
                if (!(await sleepCancelable(500, runToken))) return false;
            }
            if (!isRunActive(runToken)) return false;

            if (processButton) {
                setStatus('正在打开待处理签章任务...');
                await performReliableClick(processButton, runToken);
                if (!isRunActive(runToken)) return false;
            } else if (!String(window.location.href || '').includes('librarySignature')) {
                notifyAttention('等待待办“处理”按钮超时，请人工检查待办列表状态。');
                stopProcess({
                    statusText: '等待待办“处理”按钮超时，请人工检查列表状态',
                    statusType: 'error',
                    keepAttentionFlash: true
                });
                return false;
            }

            setStatus('正在等待进入批量签章页面...');
            const jumpedToList = await waitForUrlIncludes('librarySignature', 15000, runToken);
            if (!isRunActive(runToken)) return false;
            if (!jumpedToList) {
                await waitForElement(SELECTORS.batchSignIcon, 15000, true, runToken);
                if (!isRunActive(runToken)) return false;
            }
            if (!String(window.location.href || '').includes('librarySignature')) {
                setStatus('正在等待页面进入批量签章流程...', 'waiting');
                addAutoSignEvent('todo_wait_library_signature', { url: getSafeLogUrl() }, 'info');
                return true;
            }

            setStatus('已进入批量签章页面，准备打开批量签章窗口...');
            return await handleBatchSignaturePage(runToken);
        } catch (error) {
            console.error('初始化流程出错:', error);
            if (isRunActive(runToken)) {
                playNotificationSound('attention');
                stopProcess({ statusText: '待办流程异常，已停止，请检查页面状态', statusType: 'error' });
            }
            return false;
        }
    }

    // ---- 6.2 批量签章页 ----
    function getVisibleBatchTotalElement(dialog) {
        if (!dialog) return null;
        const totals = Array.from(dialog.querySelectorAll(SELECTORS.batchPaginationTotal));
        return totals.find(el => isElementVisible(el) && /共\s*\d+\s*条/.test(el.textContent || '')) || null;
    }

    function getBatchTotalCount(dialog) {
        const totalEl = getVisibleBatchTotalElement(dialog);
        if (!totalEl) return null;
        const match = (totalEl.textContent || '').match(/共\s*(\d+)\s*条/);
        return match ? Number(match[1]) : null;
    }

    function getVisibleBatchRowCount(dialog) {
        if (!dialog) return 0;
        return Array.from(dialog.querySelectorAll(SELECTORS.batchBodyCheckboxInput))
            .filter(el => isElementVisible(el.closest ? (el.closest('.el-checkbox') || el) : el))
            .length;
    }

    function getCheckedBatchRowCount(dialog) {
        if (!dialog) return 0;
        return Array.from(dialog.querySelectorAll(SELECTORS.batchCheckedCheckboxInput))
            .filter(el => isElementVisible(el.closest ? (el.closest('.el-checkbox') || el) : el))
            .length;
    }

    function findBatchQueryButton(dialog) {
        if (!dialog) return null;
        return findClickableElementByText(dialog, [SELECTORS.elementButton, 'button'], '查询');
    }

    async function waitForBatchTotalReady(dialog, timeout = 15000, zeroStableMs = 2000, runToken = activeRunToken) {
        const start = Date.now();
        let zeroSince = null;

        while (Date.now() - start < timeout) {
            if (!isRunActive(runToken)) return null;

            await waitForLoadingGone(3000, runToken);
            if (!isRunActive(runToken)) return null;

            const totalCount = getBatchTotalCount(dialog);
            const rowCount = getVisibleBatchRowCount(dialog);

            if (typeof totalCount === 'number' && totalCount > 0) {
                addAutoSignEvent('batch_total_ready', { totalCount, rowCount }, 'info');
                return totalCount;
            }
            if (rowCount > 0) {
                addAutoSignEvent('batch_total_ready_by_rows', { totalCount, rowCount }, 'info');
                return rowCount;
            }
            if (totalCount === 0) {
                if (zeroSince === null) {
                    zeroSince = Date.now();
                    setStatus('正在等待待签章列表加载完成...');
                    addAutoSignEvent('batch_total_zero_loading', { totalCount, rowCount }, 'info');
                }
                if (Date.now() - zeroSince >= zeroStableMs) {
                    addAutoSignEvent('batch_total_zero_stable', { totalCount, rowCount, zeroStableMs }, 'warn');
                    return 0;
                }
            } else {
                zeroSince = null;
            }

            if (!(await sleepCancelable(200, runToken))) return null;
        }

        return isRunActive(runToken) ? getBatchTotalCount(dialog) : null;
    }

    async function waitForBatchListReadyByTrend(dialog, interval = getQueryIntervalMs(), timeout = null, runToken = activeRunToken) {
        const effectiveTimeout = timeout !== null ? timeout : Math.max(60000, interval * 8);
        const start = Date.now();
        let previousCount = null;
        let nonDecreasingCount = 0;

        while (Date.now() - start < effectiveTimeout) {
            if (!isRunActive(runToken)) return 'cancelled';

            const queryButton = findBatchQueryButton(dialog);
            if (queryButton) {
                setStatus('正在刷新待签章列表...');
                await performReliableClick(queryButton, runToken);
                // 等待请求发出与 loading 挂载，避免读到点击前的陈旧计数
                if (!(await sleepCancelable(250, runToken))) return 'cancelled';
            }

            const currentCount = await waitForBatchTotalReady(dialog, 15000, 2000, runToken);
            if (!isRunActive(runToken)) {
                return 'cancelled';
            }
            if (currentCount === null) {
                return 'retry';
            }

            setStatus(`正在刷新待签章列表，当前待签 ${currentCount} 条`);
            addAutoSignEvent('batch_trend_count', {
                currentCount,
                previousCount,
                nonDecreasingCount,
                intervalMs: interval
            }, 'info');

            if (currentCount === 0) {
                addAutoSignEvent('batch_trend_zero_ready', { currentCount }, 'info');
                return 'ready';
            }

            if (previousCount !== null) {
                if (currentCount < previousCount) {
                    addAutoSignEvent('batch_trend_decreasing', {
                        currentCount,
                        previousCount,
                        intervalMs: interval
                    }, 'info');
                    previousCount = currentCount;
                    nonDecreasingCount = 0;
                    if (!(await sleepCancelable(interval, runToken))) return 'cancelled';
                    continue;
                }
                nonDecreasingCount += 1;
                if (nonDecreasingCount >= 2) {
                    addAutoSignEvent('batch_trend_ready', {
                        currentCount,
                        previousCount,
                        nonDecreasingCount,
                        intervalMs: interval
                    }, 'info');
                    return 'ready';
                }
            }

            previousCount = currentCount;
            if (!(await sleepCancelable(interval, runToken))) return 'cancelled';
        }

        if (isRunActive(runToken)) {
            notifyAttention('待签章列表长时间仍在减少，请人工检查列表刷新状态。');
            return 'timeout';
        }
        return 'cancelled';
    }

    function areAllBatchRowsChecked(dialog) {
        if (!dialog) return false;
        const bodyInputs = Array.from(dialog.querySelectorAll(SELECTORS.batchBodyCheckboxInput));
        return bodyInputs.length > 0 && bodyInputs.every(cb => hasClass(cb, 'is-checked'));
    }

    async function selectAllBatchRowsInDialog(dialog, runToken = activeRunToken) {
        if (!dialog) return false;
        try {
            await waitForLoadingGone(15000, runToken);
            if (!isRunActive(runToken)) return false;

            const headerCheck = dialog.querySelector(SELECTORS.batchHeaderCheckbox);
            if (headerCheck) {
                const headerLabel = hasClass(headerCheck, 'el-checkbox__input')
                    ? (headerCheck.closest?.('.el-checkbox') || headerCheck)
                    : headerCheck;
                const headerInput = headerLabel.querySelector?.('.el-checkbox__input') || headerCheck;
                if (!hasClass(headerInput, 'is-checked') || hasClass(headerInput, 'is-indeterminate')) {
                    const clickTarget = headerLabel.querySelector?.('.el-checkbox__inner') || headerLabel;
                    await performReliableClick(clickTarget, runToken);
                    const startHeaderWait = Date.now();
                    while (Date.now() - startHeaderWait < 3000) {
                        if (!isRunActive(runToken)) return false;
                        if (areAllBatchRowsChecked(dialog)) return true;
                        if (!(await sleepCancelable(100, runToken))) return false;
                    }
                } else if (areAllBatchRowsChecked(dialog)) {
                    return true;
                }
            }

            const bodyUnchecked = Array.from(dialog.querySelectorAll(SELECTORS.batchBodyUncheckedCheckboxInput));
            if (bodyUnchecked.length > 0) {
                const body = dialog.querySelector(SELECTORS.batchBodyWrapper);
                if (body && body.scrollHeight > body.clientHeight) {
                    body.scrollTop = 0;
                }
                const wrappers = dialog.querySelectorAll(`${SELECTORS.batchBodyWrapper} .el-checkbox`);
                for (const wrapper of wrappers) {
                    if (!isRunActive(runToken)) return false;
                    const input = wrapper.querySelector('.el-checkbox__input');
                    if (input && !hasClass(input, 'is-checked')) {
                        try { wrapper.scrollIntoView({ block: 'center' }); } catch (e) {}
                        wrapper.click();
                        if (!(await sleepCancelable(100, runToken))) return false;
                    }
                }
            }

            const start = Date.now();
            while (Date.now() - start < 3000) {
                if (!isRunActive(runToken)) return false;
                const rest = dialog.querySelectorAll(SELECTORS.batchBodyUncheckedCheckboxInput);
                if (rest.length === 0) break;
                let clickedAny = false;
                for (const el of Array.from(rest)) {
                    if (!isRunActive(runToken)) return false;
                    const wrapper = el.closest?.('.el-checkbox');
                    if (wrapper) {
                        clickedAny = true;
                        try { wrapper.scrollIntoView({ block: 'center' }); } catch (e) {}
                        wrapper.click();
                        if (!(await sleepCancelable(80, runToken))) return false;
                    }
                }
                if (!clickedAny) break;
                if (!(await sleepCancelable(80, runToken))) return false;
            }

            return areAllBatchRowsChecked(dialog);
        } catch (e) {
            console.error('selectAllBatchRowsInDialog 出错:', e);
            return false;
        }
    }

    async function closeBatchDialog(dialog, runToken) {
        const cancelBtn =
            dialog.querySelector(SELECTORS.dialogDefaultFooterButton) ||
            findClickableElementByText(dialog, [SELECTORS.elementButton, '.el-button'], '取消') ||
            findClickableElementByText(dialog, [SELECTORS.elementButton, '.el-button'], '关闭');
        if (cancelBtn) {
            await performReliableClick(cancelBtn, runToken);
        }
    }

    async function handleBatchSignaturePage(runToken = activeRunToken) {
        try {
            for (let attempt = 1; attempt <= 2 && isRunActive(runToken); attempt++) {
                const batchSignLink = await waitForElement(SELECTORS.batchSignIcon, 15000, true, runToken);
                if (!isRunActive(runToken)) return false;
                if (!batchSignLink) {
                    if (!(await sleepCancelable(1000, runToken))) return false;
                    continue;
                }

                setStatus('正在打开批量签章窗口...');
                const linkElement = batchSignLink.closest?.('a') || batchSignLink;
                await performReliableClick(linkElement, runToken);
                if (!isRunActive(runToken)) return false;

                const dialog = await waitForDialogByHeaderText('批量签章', 15000, runToken);
                if (!isRunActive(runToken)) return false;
                if (!dialog) {
                    if (!(await sleepCancelable(1000, runToken))) return false;
                    continue;
                }

                await waitForLoadingGone(15000, runToken);
                if (!isRunActive(runToken)) return false;

                if (hasSubmittedBatchOnce()) {
                    const trendState = await waitForBatchListReadyByTrend(dialog, getQueryIntervalMs(), null, runToken);
                    if (!isRunActive(runToken) || trendState === 'cancelled') return false;
                    if (trendState === 'retry') {
                        await closeBatchDialog(dialog, runToken);
                        if (!(await sleepCancelable(500, runToken))) return false;
                        continue;
                    }
                    if (trendState !== 'ready') {
                        stopProcess({
                            statusText: '待签章列表刷新超时，请人工检查列表状态',
                            statusType: 'error',
                            keepAttentionFlash: true
                        });
                        return false;
                    }
                }

                await waitForLoadingGone(15000, runToken);
                if (!isRunActive(runToken)) return false;

                const totalCount = await waitForBatchTotalReady(dialog, 15000, 2000, runToken);
                if (!isRunActive(runToken)) return false;
                if (totalCount === 0) {
                    await closeBatchDialog(dialog, runToken);
                    const finishedProgress = markRunProgressCompleted();
                    const completedText = finishedProgress.signedCount > 0
                        ? '待签已全部清空，已停止'
                        : '没有检测到待签文件，已停止';
                    if (finishedProgress.signedCount > 0) {
                        playNotificationSound('complete');
                    }
                    stopProcess({
                        statusText: completedText,
                        statusType: finishedProgress.signedCount > 0 ? 'success' : 'idle',
                        keepCompletedProgress: true
                    });
                    return true;
                }
                if (totalCount === null) {
                    await closeBatchDialog(dialog, runToken);
                    if (!(await sleepCancelable(500, runToken))) return false;
                    continue;
                }

                syncBatchProgressTotal(totalCount);

                setStatus('正在勾选待签章文件...');
                await waitForElement(SELECTORS.batchDialogBodyCheckbox, 15000, true, runToken, dialog);
                if (!isRunActive(runToken)) return false;

                let okSelected = await selectAllBatchRowsInDialog(dialog, runToken);
                if (!isRunActive(runToken)) return false;
                if (!okSelected) {
                    const body = dialog.querySelector(SELECTORS.batchBodyWrapper);
                    if (body) {
                        body.scrollTop = 0;
                        if (!(await sleepCancelable(150, runToken))) return false;
                        body.scrollTop = body.scrollHeight;
                        if (!(await sleepCancelable(150, runToken))) return false;
                    }
                    okSelected = await selectAllBatchRowsInDialog(dialog, runToken);
                    if (!isRunActive(runToken)) return false;
                }

                if (!areAllBatchRowsChecked(dialog)) {
                    await closeBatchDialog(dialog, runToken);
                    if (!(await sleepCancelable(300, runToken))) return false;
                    continue;
                }

                const confirmButton = dialog.querySelector(SELECTORS.dialogPrimaryFooterButton);
                if (!confirmButton || !isElementClickable(confirmButton)) {
                    await closeBatchDialog(dialog, runToken);
                    if (!(await sleepCancelable(300, runToken))) return false;
                    continue;
                }

                await waitForLoadingGone(8000, runToken);
                if (!isRunActive(runToken)) return false;

                const selectedCount = getCheckedBatchRowCount(dialog);
                const clicked = await performReliableClick(confirmButton, runToken);
                if (!isRunActive(runToken)) return false;
                if (!clicked) {
                    await closeBatchDialog(dialog, runToken);
                    if (!(await sleepCancelable(300, runToken))) return false;
                    continue;
                }

                recordBatchSubmittedProgress(selectedCount);
                markBatchSubmitted({
                    totalCount,
                    selectedCount,
                    visibleRowCount: getVisibleBatchRowCount(dialog)
                });
                setStatus('正在提交本批次签章...');
                return true;
            }

            if (!isRunActive(runToken)) return false;
            notifyAttention('批量签章对话框勾选失败（已重试 1 次）。请人工检查对话框内容或页面状态。');
            stopProcess({
                statusText: '批量签章勾选失败，请人工检查页面状态',
                statusType: 'error',
                keepAttentionFlash: true
            });
            return false;
        } catch (error) {
            console.error('批量签章页面处理出错:', error);
            if (isRunActive(runToken)) {
                playNotificationSound('attention');
                stopProcess({ statusText: '批量签章处理异常，已停止，请检查页面状态', statusType: 'error' });
            }
            return false;
        }
    }

    // ---- 6.3 签名操作页 ----
    function isFileItemSelected(file) {
        if (!file) return false;
        if (typeof file.matches === 'function' && file.matches('.is-active, .active, .current, .selected, [aria-selected="true"]')) {
            return true;
        }
        return !!file.querySelector(
            '.el-radio__input.is-checked, .is-current, [aria-selected="true"]'
        );
    }

    function getFileItemIndex(file) {
        const list = Array.from(document.querySelectorAll(SELECTORS.fileListItem));
        const idx = list.indexOf(file);
        return idx >= 0 ? idx + 1 : 0;
    }

    function isLocallySignedFile(file) {
        return file?.getAttribute(LOCAL_SIGNED_FILE_ATTR) === 'true';
    }

    function clearLocalSignedFileMarkers() {
        document.querySelectorAll(`[${LOCAL_SIGNED_FILE_ATTR}="true"]`).forEach(file => {
            file.removeAttribute(LOCAL_SIGNED_FILE_ATTR);
        });
        currentProcessingFile = null;
    }

    function setCurrentProcessingFile(file, source) {
        currentProcessingFile = file || null;
        if (file) {
            addAutoSignEvent('current_processing_file', {
                source,
                fileIndex: getFileItemIndex(file)
            }, 'info');
        }
    }

    function getCurrentProcessingFile() {
        if (currentProcessingFile && document.documentElement.contains(currentProcessingFile)) {
            return currentProcessingFile;
        }
        currentProcessingFile = null;
        return null;
    }

    function ensureCurrentProcessingFileBound() {
        const existing = getCurrentProcessingFile();
        if (existing) return existing;
        const files = Array.from(document.querySelectorAll(SELECTORS.fileListItem));
        const hasAnyStatusBox = files.some(file => !!file.querySelector('.status-box'));
        const selectedPending = files.find(file => isFileItemSelected(file) && file.querySelector(SELECTORS.pendingStatus) && !isLocallySignedFile(file));
        const firstPending = files.find(file => file.querySelector(SELECTORS.pendingStatus) && !isLocallySignedFile(file));
        const selectedAny = !hasAnyStatusBox
            ? files.find(file => isFileItemSelected(file) && !isLocallySignedFile(file))
            : null;
        const bound = selectedPending || firstPending || selectedAny || null;
        if (bound) {
            setCurrentProcessingFile(bound, 'initial_bind');
        }
        return bound;
    }

    function markSelectedFileSignedLocally() {
        const selectedFile =
            getCurrentProcessingFile() ||
            Array.from(document.querySelectorAll(SELECTORS.fileListItem)).find(file => isFileItemSelected(file) && !isLocallySignedFile(file));
        if (!selectedFile) {
            addAutoSignEvent('local_file_signed_missing_selected', {}, 'warn');
            return;
        }
        selectedFile.setAttribute(LOCAL_SIGNED_FILE_ATTR, 'true');
        addAutoSignEvent('local_file_signed', {
            fileIndex: getFileItemIndex(selectedFile)
        }, 'info');
        currentProcessingFile = null;
    }

    async function waitForNextFileReady(targetFile, previousCanvas = null, timeout = getNextFileTimeoutMs(), runToken = activeRunToken) {
        const start = Date.now();
        let readySince = null;
        let lastSnapshotAt = 0;
        addAutoSignEvent('next_file_wait_start', {
            timeout,
            timeoutMinutes: getNextFileTimeoutMinutes(),
            fileIndex: getFileItemIndex(targetFile)
        }, 'info');

        while (Date.now() - start < timeout) {
            if (!isRunActive(runToken)) return false;

            await waitForLoadingGone(3000, runToken);
            if (!isRunActive(runToken)) return false;

            const canvas = document.querySelector(SELECTORS.signatureCanvas);
            const signatureModule = document.querySelector(SELECTORS.signatureModule);
            const canvasReady = !!canvas && isElementVisible(canvas);
            const signatureReady = !!signatureModule && isElementVisible(signatureModule);
            const targetSelected = !targetFile || isFileItemSelected(targetFile);
            const canvasChanged = !previousCanvas || canvas !== previousCanvas;
            const canvasChangedOrStable = canvasChanged || (targetSelected && Date.now() - start >= 800) || Date.now() - start >= 1500;

            if (Date.now() - lastSnapshotAt >= 10000) {
                addAutoSignEvent('next_file_wait_snapshot', {
                    elapsedMs: Date.now() - start,
                    canvasReady,
                    signatureReady,
                    targetSelected,
                    canvasChangedOrStable
                }, canvasReady && signatureReady ? 'info' : 'warn');
                lastSnapshotAt = Date.now();
            }

            if (canvasReady && signatureReady && canvasChangedOrStable) {
                if (readySince === null) {
                    readySince = Date.now();
                }
                if (Date.now() - readySince >= 300) {
                    addAutoSignEvent('next_file_ready', {
                        elapsedMs: Date.now() - start,
                        canvasChanged
                    }, 'info');
                    return true;
                }
            } else {
                readySince = null;
            }

            if (!(await sleepCancelable(100, runToken))) return false;
        }

        if (isRunActive(runToken)) {
            addAutoSignEvent('next_file_timeout', {
                timeout,
                timeoutMinutes: getNextFileTimeoutMinutes()
            }, 'error');
        }
        return false;
    }

    async function clickNextFile(runToken = activeRunToken) {
        try {
            const fileList = Array.from(document.querySelectorAll(SELECTORS.fileListItem));
            if (!fileList.length) {
                notifyAttention('未找到待签文件列表，请人工检查页面状态后重试。');
                stopProcess({
                    statusText: '未找到文件列表，请刷新页面后重试',
                    statusType: 'error',
                    keepAttentionFlash: true
                });
                return null;
            }

            let targetFile = null;
            for (const file of fileList) {
                if (file.querySelector(SELECTORS.pendingStatus)) {
                    if (isLocallySignedFile(file)) {
                        addAutoSignEvent('skip_locally_signed_file', {
                            fileIndex: getFileItemIndex(file)
                        }, 'warn');
                        continue;
                    }
                    targetFile = file;
                    break;
                }
            }

            if (!targetFile) {
                setStatus('没有检测到待签文件');
                return false;
            }

            const titleEl = targetFile.querySelector(SELECTORS.fileTitle);
            if (!titleEl) {
                addAutoSignEvent('next_file_missing_title_el', {
                    fileIndex: getFileItemIndex(targetFile)
                }, 'error');
                playNotificationSound('attention');
                stopProcess({ statusText: '待签文件节点异常，请人工检查列表', statusType: 'error' });
                return null;
            }

            const targetIndex = getFileItemIndex(targetFile);
            setStatus(`正在切换至第 ${targetIndex} 份待签文件...`);
            const previousCanvas = document.querySelector(SELECTORS.signatureCanvas);
            setCurrentProcessingFile(targetFile, 'click_next_file');
            titleEl.click();

            setStatus('正在切换下一个待签文件，等待页面就绪...');
            const ready = await waitForNextFileReady(targetFile, previousCanvas, getNextFileTimeoutMs(), runToken);
            if (!isRunActive(runToken)) return null;
            if (!ready) {
                notifyAttention(`切换待签文件超过 ${getNextFileTimeoutMinutes()} 分钟仍未加载完成，请检查网络、页面加载状态或浏览器弹窗权限。`);
                stopProcess({
                    statusText: '切换待签文件超时，请检查页面加载状态',
                    statusType: 'error',
                    keepAttentionFlash: true
                });
                return null;
            }
            return true;
        } catch (error) {
            console.error('切换文件时出错:', error);
            if (isRunActive(runToken)) {
                playNotificationSound('attention');
                stopProcess({ statusText: '切换待签文件失败，请刷新页面后重试', statusType: 'error' });
            }
            return null;
        }
    }

    function findMatchedPauseKeyword(fileElement) {
        const keywords = getPauseKeywords();
        if (!keywords.length || !fileElement) return null;
        const rawTitle = (fileElement.querySelector?.(SELECTORS.fileTitle)?.textContent || '').trim();
        if (!rawTitle) return null;
        const lowerTitle = rawTitle.toLowerCase();
        return keywords.find(kw => lowerTitle.includes(kw.toLowerCase())) || null;
    }

    function countPendingSignatureFiles() {
        const list = Array.from(document.querySelectorAll(SELECTORS.fileListItem));
        if (!list.length) return 0;
        const pendingCount = list.filter(file => file.querySelector(SELECTORS.pendingStatus) && !isLocallySignedFile(file)).length;
        if (pendingCount > 0) return pendingCount;
        const hasAnyStatusBox = list.some(file => !!file.querySelector('.status-box'));
        const hasAnyLocallySigned = list.some(file => isLocallySignedFile(file));
        return (!hasAnyStatusBox && !hasAnyLocallySigned) ? list.length : 0;
    }

    function finishConfirmedBatch(continueStatusText) {
        if (getRunProgress().fromSinglePage) {
            markRunProgressCompleted();
            playNotificationSound('complete');
            stopProcess({
                statusText: '本批次签章已完成',
                statusType: 'success',
                keepCompletedProgress: true
            });
        } else {
            setStatus(continueStatusText, 'success');
        }
    }

    async function signProcess(runToken = activeRunToken) {
        try {
            setStatus('正在等待画布和签名模块加载...');
            const pageReady = await waitForAllVisible(
                [SELECTORS.signatureCanvas, SELECTORS.signatureModule],
                getNextFileTimeoutMs(),
                runToken
            );
            if (!isRunActive(runToken)) {
                return false;
            }
            if (!pageReady) {
                notifyAttention(`签章页面超过 ${getNextFileTimeoutMinutes()} 分钟仍未加载完成，请检查网络、页面加载状态或浏览器弹窗权限。`);
                stopProcess({
                    statusText: '签章页面加载超时，请检查页面状态',
                    statusType: 'error',
                    keepAttentionFlash: true
                });
                return false;
            }

            ensureSignaturePageProgressInitialized(countPendingSignatureFiles());
            const boundFile = ensureCurrentProcessingFileBound();
            if (!boundFile && document.querySelectorAll(SELECTORS.fileListItem).length > 0) {
                setStatus('当前列表已无可签文件', 'idle');
                return false;
            }
            const matchedKeyword = findMatchedPauseKeyword(boundFile);
            if (matchedKeyword) {
                const fileIndex = getFileItemIndex(boundFile);
                const pauseText = `第 ${fileIndex || 1} 份命中关键词「${matchedKeyword}」，已暂停等待手动签章`;
                addAutoSignEvent('pause_keyword_matched', { matchedKeyword, fileIndex }, 'warn');
                notifyAttention(pauseText, {
                    showAlert: false,
                    skipLog: true,
                    notificationTitle: '发现需人工签章的文件'
                });
                stopProcess({
                    statusText: pauseText,
                    statusType: 'waiting',
                    keepAttentionFlash: true,
                    pausedByKeyword: true
                });
                return false;
            }

            if (!(await sleepCancelable(500, runToken))) return false;

            const canvasNow = document.querySelector(SELECTORS.signatureCanvas);
            if (!canvasNow || !isElementVisible(canvasNow)) {
                setStatus('签章画布未就绪，准备重试', 'waiting');
                return false;
            }
            const signatureModuleNow = document.querySelector(SELECTORS.signatureModule);
            if (!signatureModuleNow || !isElementVisible(signatureModuleNow)) {
                setStatus('签名模块未出现，请检查浏览器是否拦截弹窗', 'error');
                return false;
            }

            setStatus('正在执行签名操作...');
            try {
                if (typeof canvasNow.scrollIntoView === 'function') {
                    canvasNow.scrollIntoView({ behavior: 'instant', block: 'center', inline: 'center' });
                }
            } catch (e) {}
            try {
                signatureModuleNow.click();
            } catch (e) {
                try {
                    signatureModuleNow.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
                } catch (e2) {}
            }
            const posNow = calculateSignPosition(canvasNow);
            simulateClick(canvasNow, posNow.x, posNow.y);

            setStatus('正在查找确认签署按钮...');
            const confirmButton = await waitForClickableElementByText(SELECTORS.primaryButton, '确认签署', 10000, runToken);
            if (!isRunActive(runToken)) return false;
            if (!confirmButton) {
                setStatus('未找到确认签署按钮，请刷新页面后重试', 'error');
                return false;
            }

            setStatus('正在提交当前文件签名...');
            confirmButton.click();

            setStatus('正在等待签名确认弹窗...');
            const confirmDialog = await waitForMessageBoxButtonByText(['确定', '确认'], 10000, runToken);
            if (!isRunActive(runToken)) return false;
            if (!confirmDialog) {
                setStatus('未找到确认弹窗按钮，请检查浏览器是否拦截弹窗', 'error');
                return false;
            }

            setStatus('正在确认当前文件签名...');
            confirmDialog.click();
            markSelectedFileSignedLocally();
            incrementRunProgressSigned();
            await waitForMessageBoxClosed(3000, runToken);
            if (!isRunActive(runToken)) return false;

            setStatus('当前文件签名成功', 'success');
            return true;
        } catch (error) {
            console.error('签署过程出错:', error);
            if (isRunActive(runToken)) {
                setStatus('签署过程失败，请刷新页面后重试', 'error');
            }
            return false;
        }
    }

    async function runDetectionFlow(runToken = activeRunToken) {
        try {
            setStatus('正在复查待签文件列表...');
            const fileList = Array.from(document.querySelectorAll(SELECTORS.fileListItem));
            if (!fileList.length) {
                return false;
            }

            const pendingFiles = [];
            for (const file of fileList) {
                if (file.querySelector(SELECTORS.pendingStatus)) {
                    if (isLocallySignedFile(file)) {
                        addAutoSignEvent('skip_locally_signed_file', {
                            fileIndex: getFileItemIndex(file),
                            source: 'detection_flow'
                        }, 'warn');
                        continue;
                    }
                    pendingFiles.push(file);
                }
            }

            if (pendingFiles.length > 0) {
                setStatus(`检测到 ${pendingFiles.length} 个待签文件，继续处理...`);
                for (const file of pendingFiles) {
                    if (!isRunActive(runToken)) return false;
                    const titleEl = file.querySelector(SELECTORS.fileTitle);
                    if (!titleEl) {
                        setStatus('复查列表项异常，缺少文件标题入口', 'error');
                        return false;
                    }

                    const fileIndex = getFileItemIndex(file);
                    setStatus(`正在复查第 ${fileIndex} 份待签文件...`);
                    const previousCanvas = document.querySelector(SELECTORS.signatureCanvas);
                    setCurrentProcessingFile(file, 'detection_flow');
                    titleEl.click();

                    const ready = await waitForNextFileReady(file, previousCanvas, getNextFileTimeoutMs(), runToken);
                    if (!isRunActive(runToken)) return false;
                    if (!ready) {
                        setStatus('切换待签文件超时，请检查页面加载状态', 'error');
                        return false;
                    }

                    const canvas = await waitForElement(SELECTORS.signatureCanvas, 5000, true, runToken);
                    if (!isRunActive(runToken)) return false;
                    if (!canvas) {
                        setStatus('待签文件画布未出现，请刷新页面后重试', 'error');
                        return false;
                    }
                    const sig = document.querySelector(SELECTORS.signatureModule);
                    if (!sig || !isElementVisible(sig)) {
                        setStatus('待签文件签名模块未出现，请检查浏览器是否拦截弹窗', 'error');
                        return false;
                    }

                    setStatus('正在执行签名操作...');
                    let ok = await signProcess(runToken);
                    if (!isRunActive(runToken)) return false;
                    if (!ok) {
                        setStatus('签名失败，正在重试...');
                        ok = await signProcess(runToken);
                        if (!isRunActive(runToken)) return false;
                    }
                    if (!ok) {
                        return false;
                    }

                    const finalBtn = await waitForMessageBoxButtonByText(['确定', '确认'], 3000, runToken);
                    if (!isRunActive(runToken)) return false;
                    if (finalBtn) {
                        setStatus('正在确认本批次签章完成...');
                        await performReliableClick(finalBtn, runToken);
                        await waitForMessageBoxClosed(5000, runToken);
                        if (isRunActive(runToken)) {
                            finishConfirmedBatch('本批次签章完成，继续检查下一批...');
                        }
                        return true;
                    }
                }
            }

            // 最后再等待一次延迟弹出的完成确认弹窗；仅在真实确认完成弹窗时返回 true
            const lateFinalBtn = await waitForMessageBoxButtonByText(['确定', '确认'], 2000, runToken);
            if (!isRunActive(runToken)) return false;
            if (lateFinalBtn) {
                setStatus('正在确认本批次签章完成...');
                await performReliableClick(lateFinalBtn, runToken);
                await waitForMessageBoxClosed(5000, runToken);
                if (isRunActive(runToken)) {
                    finishConfirmedBatch('本批次签章完成，继续检查下一批...');
                }
                return true;
            }

            return false;
        } catch (e) {
            console.error('检测流程出错:', e);
            return false;
        }
    }

    async function finalizeSignatureBatch(runToken) {
        setStatus('没有检测到待签文件，正在处理完成确认...');
        const finalConfirmButton = await waitForMessageBoxButtonByText(['确定', '确认'], 2500, runToken);
        if (!isRunActive(runToken)) return;
        if (finalConfirmButton) {
            setStatus('正在确认本批次签章完成...');
            finalConfirmButton.click();
            await waitForMessageBoxClosed(5000, runToken);
            if (isRunActive(runToken)) {
                finishConfirmedBatch('本批次签章已完成');
            }
            return;
        }

        setStatus('正在复查待签文件列表...');
        const ok = await runDetectionFlow(runToken);
        if (!isRunActive(runToken)) return;
        if (!ok) {
            notifyAttention('签章检测遍历完成，仍未出现完成确认弹窗，请人工检查可能被跳过的文件');
            stopProcess({
                statusText: '复查后未出现完成弹窗，请人工检查页面状态',
                statusType: 'error',
                keepAttentionFlash: true
            });
        }
    }

    async function handleSignaturePage(runToken = activeRunToken) {
        try {
            setStatus('正在等待画布和签名模块加载...');

            const initialFiles = Array.from(document.querySelectorAll(SELECTORS.fileListItem));
            if (initialFiles.length > 0) {
                // 全表已无待签文件（如刚手签完本批最后一份敏感文件后点击运行），直接走完成收尾，绝不误入 signProcess
                if (countPendingSignatureFiles() === 0) {
                    await finalizeSignatureBatch(runToken);
                    return;
                }
                // 若刚手签完一份文件且列表焦点仍停留在已签项上，先自动切到下一份待签文件
                const selectedFile = initialFiles.find(file => isFileItemSelected(file));
                if (
                    selectedFile &&
                    (!selectedFile.querySelector(SELECTORS.pendingStatus) || isLocallySignedFile(selectedFile))
                ) {
                    const switched = await clickNextFile(runToken);
                    if (!isRunActive(runToken) || switched === null) return;
                }
            }

            while (isRunActive(runToken)) {
                setStatus('正在执行签名操作...');
                let signedOk = false;
                for (let attempt = 1; attempt <= 2; attempt++) {
                    const ok = await signProcess(runToken);
                    if (ok) {
                        signedOk = true;
                        setStatus('当前文件签名成功，准备处理下一个...', 'success');
                        break;
                    }
                    if (!isRunActive(runToken)) return;
                    setStatus('签名失败，正在重试...', 'waiting');
                }

                if (!signedOk) {
                    setStatus('签名失败，正在检测待签列表状态...', 'waiting');
                    const ok = await runDetectionFlow(runToken);
                    if (!isRunActive(runToken)) return;
                    if (!ok) {
                        notifyAttention('当前文件签名失败，且未能确认整批签署完成。请人工检查页面状态或弹窗权限。');
                        stopProcess({
                            statusText: '签名失败，请检查浏览器是否拦截弹窗或刷新页面后重试',
                            statusType: 'error',
                            keepAttentionFlash: true
                        });
                    }
                    return;
                }

                if (!(await sleepCancelable(2000, runToken))) return;

                setStatus('正在切换下一个待签文件，等待画布和签名模块加载...');
                const hasNextFile = await clickNextFile(runToken);
                if (!isRunActive(runToken)) return;

                if (hasNextFile) {
                    continue;
                }
                if (hasNextFile === null) {
                    return;
                }

                await finalizeSignatureBatch(runToken);
                return;
            }
        } catch (error) {
            console.error('签名页面处理出错:', error);
            if (isRunActive(runToken)) {
                playNotificationSound('attention');
                stopProcess({ statusText: '签名页面处理失败，请刷新页面后重试', statusType: 'error' });
            }
        }
    }

    // ==================== 7. 引导入口、WakeLock 与跨页同步 ====================
    async function acquireWakeLock() {
        if (screenWakeLock || wakeLockRequestPending) return;
        try {
            if (typeof navigator !== 'undefined' && 'wakeLock' in navigator && navigator.wakeLock) {
                wakeLockRequestPending = true;
                const lock = await navigator.wakeLock.request('screen');
                wakeLockRequestPending = false;
                if (!isRunning) {
                    try { await lock.release(); } catch (e) {}
                    return;
                }
                screenWakeLock = lock;
                screenWakeLock.addEventListener?.('release', () => {
                    if (screenWakeLock === lock) {
                        screenWakeLock = null;
                    }
                });
            }
        } catch (e) {
            wakeLockRequestPending = false;
            console.warn('Wake Lock request failed:', e);
        }
    }

    async function releaseWakeLock() {
        try {
            if (screenWakeLock) {
                const lock = screenWakeLock;
                screenWakeLock = null;
                await lock.release();
            }
        } catch (e) {
            console.warn('Wake Lock release failed:', e);
        }
    }

    function updateRunningState(running, syncGmRunning = true, stateOverride = null) {
        const targetState = stateOverride || (running ? AUTO_SIGN_STATES.RUNNING : AUTO_SIGN_STATES.IDLE);
        setAutoSignState(targetState, syncGmRunning);

        const button = document.querySelector('button[data-auto-sign-control]');
        if (button) {
            button.textContent = running ? '停止运行' : '运行';
            button.className = running ? 'as-btn as-btn--danger-solid' : 'as-btn as-btn--primary';
        }
        updateSettingsButtonState(running);
    }

    function runProcessHandler(handler, label, runToken) {
        Promise.resolve()
            .then(() => handler(runToken))
            .catch(error => {
                console.error(`${label}执行出错:`, error);
            })
            .finally(() => {
                if (runToken === activeRunToken) {
                    processStarted = false;
                }
            });
    }

    function startProcess(options = {}) {
        if (!isSupportedAutoSignPage()) {
            return;
        }
        const forceFromManualStart = options.forceFromManualStart === true;
        if (!forceFromManualStart && (manualStopped || isAutoSignManuallyStoppedState())) {
            return;
        }
        if (processStarted) {
            return;
        }

        stopAttentionFlash();
        clearSignPositionPreview();
        const prevProgress = getRunProgress();
        const wasAlreadyRunning = !forceFromManualStart && isAutoSignRunningState();
        const isResumingKeywordPause =
            forceFromManualStart &&
            getPageType() === 'signature' &&
            prevProgress.pausedByKeyword &&
            !prevProgress.completed;

        if (isResumingKeywordPause) {
            currentProcessingFile = null;
            resumeRunProgressAfterKeywordPause(countPendingSignatureFiles());
        } else if (!wasAlreadyRunning) {
            resetBatchSubmitted();
            clearLocalSignedFileMarkers();
            resetRunProgressForNewRun();
        } else {
            renderRunProgressBadge();
        }

        const selectedPosition = getSignPositionMode();
        const runToken = ++activeRunToken;
        processStarted = true;
        isRunning = true;
        manualStopped = false;

        addAutoSignEvent('start_process', {
            signPosition: selectedPosition,
            signPositionLabel: getSignPositionLabel(selectedPosition),
            wasAlreadyRunning
        }, 'info');

        updateRunningState(true, !wasAlreadyRunning, AUTO_SIGN_STATES.RUNNING);
        acquireWakeLock();
        setStatus(`运行中：签字位置 ${getSignPositionLabel(selectedPosition)}`, 'running');

        const pageType = getPageType();
        switch (pageType) {
            case 'signature':
                runProcessHandler(handleSignaturePage, '签名页面流程', runToken);
                return;
            case 'todoList':
                runProcessHandler(initializeProcess, '待办页面初始化流程', runToken);
                return;
            case 'librarySignature':
                runProcessHandler(handleBatchSignaturePage, '批量签章页面流程', runToken);
                return;
            default:
                processStarted = false;
                isRunning = false;
                releaseWakeLock();
                return;
        }
    }

    function stopProcess(options = {}) {
        const opts = (options && typeof options === 'object') ? options : {};
        const syncGm = opts.syncGm !== false;
        const statusText = opts.statusText || '已停止';
        const statusType = opts.statusType || 'idle';
        const keepAttentionFlash = opts.keepAttentionFlash === true;
        const keepCompletedProgress = opts.keepCompletedProgress === true;
        const pausedByKeyword = opts.pausedByKeyword === true;

        activeRunToken += 1;
        processStarted = false;
        isRunning = false;

        addAutoSignEvent('stop_process', {
            syncGm,
            statusType,
            pausedByKeyword,
            batchSubmitted: hasSubmittedBatchOnce()
        }, statusType === 'error' ? 'error' : 'warn');

        releaseWakeLock();
        clearSignPositionPreview();
        if (!keepAttentionFlash) {
            stopAttentionFlash();
        }
        if (!keepCompletedProgress && syncGm) {
            markRunProgressStopped(pausedByKeyword);
        } else {
            renderRunProgressBadge();
        }
        resetSignEntryClickedFlags();
        const preserveBatchFlag = pausedByKeyword || getRunProgress().pausedByKeyword;
        if (!preserveBatchFlag) {
            resetBatchSubmitted();
        }
        setStatus(statusText, statusType);
        updateRunningState(false, syncGm, AUTO_SIGN_STATES.STOPPED);
    }

    function handleRemoteStateChange(newVal, remote) {
        if (remote === false) return;
        const nextState = normalizeAutoSignState(newVal);

        if (nextState === AUTO_SIGN_STATES.RUNNING) {
            manualStopped = false;
            if (!isSupportedAutoSignPage()) return;
            updateRunningState(true, false, AUTO_SIGN_STATES.RUNNING);
            if (isCurrentPageVisible() && !processStarted && !isRunning) {
                resetBatchSubmitted();
                startProcess();
            } else if (!processStarted) {
                setStatus('运行中：其他页面正在执行', 'running');
            }
            return;
        }

        if (nextState === AUTO_SIGN_STATES.STOPPED) {
            if (!isSupportedAutoSignPage() && !isRunning && !processStarted) {
                manualStopped = true;
                return;
            }
            if (isRunning || processStarted || !manualStopped) {
                stopProcess({ syncGm: false });
            }
            return;
        }

        if (isRunning || processStarted) {
            activeRunToken += 1;
            processStarted = false;
            isRunning = false;
            releaseWakeLock();
            stopAttentionFlash();
            setStatus('已停止', 'idle');
            updateRunningState(false, false, nextState);
        }
    }

    function bootstrap() {
        if (bootstrapped) return;
        bootstrapped = true;

        syncControlVisibility();

        let lastKnownUrl = window.location.href;
        const checkUrlChange = () => {
            const currentUrl = window.location.href;
            if (currentUrl !== lastKnownUrl) {
                lastKnownUrl = currentUrl;
                syncControlVisibility();
                if (isSupportedAutoSignPage() && isAutoSignRunningState() && !manualStopped && !processStarted && isCurrentPageVisible()) {
                    startProcess();
                }
            }
        };

        window.addEventListener('hashchange', checkUrlChange);
        window.addEventListener('popstate', checkUrlChange);
        setInterval(checkUrlChange, 500);

        document.addEventListener('visibilitychange', () => {
            if (isSupportedAutoSignPage() && isCurrentPageVisible() && isAutoSignRunningState() && !manualStopped && !processStarted) {
                startProcess();
            } else if (isSupportedAutoSignPage() && isCurrentPageVisible() && isRunning) {
                acquireWakeLock();
            }
        });

        try {
            if (typeof GM_addValueChangeListener === 'function') {
                GM_addValueChangeListener(AUTO_SIGN_STATE_KEY, (name, oldVal, newVal, remote) => {
                    handleRemoteStateChange(newVal, remote);
                });
                GM_addValueChangeListener(RUN_PROGRESS_KEY, (name, oldVal, newVal, remote) => {
                    if (remote === false || !isSupportedAutoSignPage()) return;
                    renderRunProgressBadge(newVal);
                });
            }
        } catch (e) {
            console.warn('GM_addValueChangeListener failed:', e);
        }

        const initialState = getAutoSignState();
        if (initialState === AUTO_SIGN_STATES.STOPPED) {
            manualStopped = true;
            updateRunningState(false, false, AUTO_SIGN_STATES.STOPPED);
            return;
        }

        if (initialState === AUTO_SIGN_STATES.RUNNING && isSupportedAutoSignPage()) {
            if (isCurrentPageVisible()) {
                startProcess();
            } else {
                updateRunningState(true, false, AUTO_SIGN_STATES.RUNNING);
                setStatus('运行中：其他页面正在执行', 'running');
            }
        }
    }

    if (typeof window !== 'undefined' && typeof document !== 'undefined') {
        if (document.readyState === 'complete') {
            bootstrap();
        } else {
            window.addEventListener('load', bootstrap, { once: true });
        }
    }

    // 测试环境安全导出（浏览器 PMS 页面中 module 未定义，零全局污染）
    if (typeof module !== 'undefined' && module.exports) {
        module.exports = {
            AUTO_SIGN_STATES,
            SELECTORS,
            SIGN_POSITION_OPTIONS,
            AUTO_SIGN_UI_STYLES,
            getScriptVersion,
            normalizeClampedInt,
            getSignPositionMode,
            getSignPositionLabel,
            setSignPositionMode,
            getQueryIntervalSeconds,
            setQueryIntervalSeconds,
            getNextFileTimeoutMinutes,
            setNextFileTimeoutMinutes,
            parsePauseKeywords,
            getPauseKeywords,
            setPauseKeywords,
            isSoundEnabled,
            setSoundEnabled,
            getRunProgress,
            resetRunProgressForNewRun,
            syncBatchProgressTotal,
            recordBatchSubmittedProgress,
            ensureSignaturePageProgressInitialized,
            incrementRunProgressSigned,
            markRunProgressCompleted,
            formatRunProgressText,
            formatRunProgressTitle,
            findMatchedPauseKeyword,
            playNotificationSound,
            showSignPositionPreview,
            clearSignPositionPreview,
            getAutoSignState,
            setAutoSignState,
            getPageType,
            isSupportedAutoSignPage,
            getSafeLogUrl,
            calculateFixedSignPosition,
            calculateSignPosition,
            isFileItemSelected,
            areAllBatchRowsChecked,
            getBatchTotalCount,
            findBatchQueryButton,
            selectAllBatchRowsInDialog,
            waitForBatchListReadyByTrend,
            handleBatchSignaturePage,
            findSignButton,
            initializeProcess,
            signProcess,
            clickNextFile,
            runDetectionFlow,
            handleSignaturePage,
            createControlButton,
            toggleSettingsPanel,
            closeSettingsPanel,
            exportAutoSignLogs,
            startProcess,
            stopProcess,
            handleRemoteStateChange,
            bootstrap,
            getRuntimeSnapshot: () => ({
                isRunning,
                processStarted,
                manualStopped,
                activeRunToken
            })
        };
    }
})();
