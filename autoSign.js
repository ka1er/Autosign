// ==UserScript==
// @name         PMS系统自动签章助手
// @namespace    http://tampermonkey.net/
// @version      1.2.0-beta.1
// @updateURL    https://raw.githubusercontent.com/ka1er/Autosign/main/autoSign.js
// @downloadURL  https://raw.githubusercontent.com/ka1er/Autosign/main/autoSign.js
// @description  PMS系统签章自动化助手 - 支持签字位置设置和优化的签名流程
// @author       kaler
// @match        *://*.chinamobile.com/*
// @match        *://cpms.hq.cmcc/*
// @match        *://*/pageseal/signature*
// @grant        GM_setValue
// @grant        GM_getValue
// @grant        GM_addValueChangeListener
// @grant        GM_xmlhttpRequest
// @grant        GM_info
// @connect      localhost
// @connect      127.0.0.1
// @connect      *
// ==/UserScript==

(function() {
    'use strict';

    const SIGN_POSITION_KEY = 'autoSignPosition';
    const QUERY_INTERVAL_KEY = 'autoSignQueryIntervalSeconds';
    const NEXT_FILE_TIMEOUT_KEY = 'autoSignNextFileTimeoutMinutes';
    const AUTO_SIGN_STATE_KEY = 'autoSignState';
    const MANUAL_STOP_KEY = 'autoSignManualStopped';
    const BATCH_SUBMITTED_KEY = 'autoSignBatchSubmittedOnce';
    const AUTO_SIGN_LOG_KEY = 'autoSignRecentLogs';
    const SIGN_PLACEMENT_MODE_KEY = 'autoSignPlacementMode';
    const SIGN_POSITION_TEMPLATES_KEY = 'autoSignPositionTemplates';
    const ACTIVE_SIGN_TEMPLATE_KEY = 'autoSignActivePositionTemplate';
    const SURVEY_KEYWORDS_KEY = 'autoSignSurveyKeywords';
    const SURVEY_PROMPT_CHOICE_KEY = 'autoSignSurveyPromptChoice';
    const SURVEY_REMEMBER_CHOICE_KEY = 'autoSignSurveyRememberChoice';
    const SURVEY_SUPPRESS_SESSION_KEY = 'autoSignSurveySuppressPromptSession';
    const AI_VISION_BASE_URL_KEY = 'autoSignAiVisionBaseUrl';
    const AI_VISION_MODEL_KEY = 'autoSignAiVisionModel';
    const AI_VISION_API_KEY_KEY = 'autoSignAiVisionApiKey';
    const AI_VISION_SIGNING_ROLE_KEY = 'autoSignAiVisionSigningRole';
    const AI_VISION_SLOT_TYPE_PREF_KEY = 'autoSignAiVisionSlotTypePref';
    const AI_VISION_STAMP_HINT_KEY = 'autoSignAiVisionStampHint';
    const AI_VISION_MIN_CONFIDENCE_KEY = 'autoSignAiVisionMinConfidence';
    const AI_VISION_TIMEOUT_MS_KEY = 'autoSignAiVisionTimeoutMs';
    const AI_VISION_CAPTURE_QUALITY_KEY = 'autoSignAiVisionCaptureQuality';
    const AI_VISION_CAPABILITY_CACHE_KEY = 'autoSignAiVisionCapabilityCache';
    const SIGN_AUDIT_LEDGER_KEY = 'autoSignAuditLedger';
    const LOCAL_SIGNED_FILE_ATTR = 'data-auto-sign-locally-signed';
    const ENTRY_FLOW_READY_TIMEOUT = 120000;
    const DEFAULT_SURVEY_KEYWORDS = Object.freeze(['勘察报告', '岩土工程勘察', '工程勘察', '勘察']);
    const DEFAULT_AI_VISION_MODEL = 'deepseek-v4.1-flash';
    const DEFAULT_AI_VISION_SIGNING_ROLE = '设计';
    const DEFAULT_AI_VISION_SLOT_TYPE_PREF = 'auto';
    const DEFAULT_AI_VISION_MIN_CONFIDENCE = 0.75;
    const DEFAULT_AI_VISION_TIMEOUT_MS = 9000;
    const DEFAULT_AI_VISION_CAPTURE_QUALITY = 'light';
    const DEFAULT_AI_VISION_STAMP_HINT = '';
    const AI_VISION_PROBE_CODE = 'SIGN-OK-41';
    const AI_VISION_CAPTURE_QUALITIES = Object.freeze({
        light: Object.freeze({ value: 'light', label: '轻量（≤1024px 长边，推荐默认 · 更快）', maxSide: 1024 }),
        high: Object.freeze({ value: 'high', label: '高清（≥1600px 长边 · 密排/倾斜扫描）', maxSide: 1600 })
    });
    const AI_VISION_SLOT_TYPES = Object.freeze({
        SIGNATURE: 'signature',
        SEAL: 'seal'
    });
    const SIGNING_ROLE_OPTIONS = Object.freeze([
        { value: '设计', label: '设计（默认）' },
        { value: '甲方', label: '甲方 / 建设单位' },
        { value: '勘察', label: '勘察' },
        { value: '监理', label: '监理' }
    ]);
    const SIGNING_ROLE_PROFILES = Object.freeze({
        '设计': Object.freeze({
            role: '设计',
            positiveExamples: ['勘察设计人员', '勘察设计', '设计单位', '设计单位（盖章）', '设计单位章', '设计人', '设计人签字', '设计负责人', '设计单位负责人', '项目设计负责人'],
            selfKeywords: ['设计'],
            forbiddenKeywords: ['建设单位', '甲方', '委托单位', '业主单位', '业主代表', '勘察单位', '勘察人', '勘察负责人', '监理单位', '总监理工程师', '施工单位'],
            guidance: '仅匹配属于设计方的签署/盖章空位（含「勘察设计人员」「勘察设计」「设计单位」「设计人签字」「设计负责人」「设计单位负责人」「设计单位（盖章）」「设计单位章」等语义变体）；严禁签在「建设单位」「甲方/甲方公司」「委托单位」「业主单位」「监理单位」的落款或盖章位。'
        }),
        '甲方': Object.freeze({
            role: '甲方',
            positiveExamples: ['建设单位', '建设单位（盖章）', '甲方', '甲方公司', '委托单位', '业主单位', '甲方代表', '建设单位负责人'],
            selfKeywords: ['甲方', '建设单位', '委托单位', '业主'],
            forbiddenKeywords: ['设计单位', '设计人', '设计负责人', '勘察单位', '勘察人', '监理单位', '总监理工程师', '施工单位'],
            guidance: '仅匹配属于甲方/建设方的签署/盖章空位（含「建设单位」「甲方」「甲方公司」「委托单位」「业主单位」「甲方代表」等）；严禁签在「设计单位」「勘察单位」「监理单位」「施工单位」的签章位。'
        }),
        '勘察': Object.freeze({
            role: '勘察',
            positiveExamples: ['勘察单位', '勘察单位（盖章）', '勘察项目负责人', '勘察负责人', '勘察人', '勘察编制人', '勘察设计人员', '岩土工程勘察负责人'],
            selfKeywords: ['勘察'],
            forbiddenKeywords: ['建设单位', '甲方', '委托单位', '业主单位', '设计单位', '设计人', '设计负责人', '监理单位', '总监理工程师', '施工单位'],
            guidance: '仅匹配属于勘察方的签署/盖章空位（含「勘察单位」「勘察项目负责人」「勘察人」「勘察编制人」「勘察设计人员」「勘察单位（盖章）」等）；严禁签在「建设单位」「甲方」「委托单位」「监理单位」的签章位。'
        }),
        '监理': Object.freeze({
            role: '监理',
            positiveExamples: ['监理单位', '监理单位（盖章）', '总监理工程师', '专业监理工程师', '监理工程师', '监理人'],
            selfKeywords: ['监理'],
            forbiddenKeywords: ['建设单位', '甲方', '委托单位', '设计单位', '设计人', '勘察单位', '施工单位'],
            guidance: '仅匹配属于监理方的签署/盖章空位（含「监理单位」「总监理工程师」「监理工程师」「监理单位（盖章）」等）；严禁签在「建设单位/甲方」「设计单位」「勘察单位」的签章位。'
        })
    });
    const AI_VISION_CAPABILITY_STATUS = Object.freeze({
        AVAILABLE: 'available',
        UNAVAILABLE: 'unavailable',
        UNCONFIGURED: 'unconfigured'
    });
    const SURVEY_PROMPT_CHOICES = Object.freeze({
        ASK: 'ask',
        AI: 'ai',
        MANUAL: 'manual',
        DISMISS: 'dismiss'
    });
    const LEDGER_FINAL_SOURCES = Object.freeze({
        AI: 'AI',
        ANCHOR: '锚点',
        MANUAL: '手动'
    });
    const AUTO_SIGN_STATES = Object.freeze({
        IDLE: 'idle',
        RUNNING: 'running',
        STOPPED: 'stopped',
        ERROR: 'error'
    });
    const SELECTORS = Object.freeze({
        batchSignIcon: 'i.icon.font_family.icon-piliangchuli',
        batchDialog: '.el-dialog',
        batchDialogBodyCheckbox: '.el-dialog__body .el-checkbox__input, .el-dialog__body .el-checkbox__original',
        batchBodyCheckboxInput: '.el-table__body-wrapper .el-checkbox__input',
        batchCheckedCheckboxInput: '.el-table__body-wrapper .el-checkbox__input.is-checked',
        batchBodyUncheckedCheckboxInput: '.el-table__body-wrapper .el-checkbox__input:not(.is-checked)',
        batchBodyWrapper: '.el-table__body-wrapper',
        batchHeaderCheckboxInput: '.el-dialog__body th.el-table-column--selection .el-checkbox__input, .el-dialog__body .el-table__header-wrapper th.el-table-column--selection .el-checkbox__input, th.el-table-column--selection .el-checkbox__input',
        batchHeaderCheckbox: '.el-dialog__body th.el-table-column--selection .el-checkbox__input, .el-dialog__body th.el-table-column--selection .el-checkbox, .el-dialog__body .el-table__header-wrapper th .el-checkbox, .el-dialog__body .el-table__header-wrapper .el-checkbox',
        batchPaginationTotal: '.el-pagination__total',
        dialogHeader: '.el-dialog__header',
        dialogFooterButton: '.el-dialog__footer .el-button',
        dialogDefaultFooterButton: '.el-dialog__footer .el-button--default',
        dialogPrimaryFooterButton: '.el-dialog__footer .dialog-footer button.el-button--primary',
        elementButton: 'button.el-button',
        signEntryButton: 'button.el-button.el-button--primary.is-plain',
        fileListItem: 'ul.tempList li.flex',
        pendingStatus: '.status-box.status-pending',
        fileTitle: '.tem-title',
        formMainTitle: '.form-title, .doc-title, .file-title, .pdf-title, .seal-title, .header-title, [data-doc-title], [data-form-title], h1, h2, .el-page-header__content, .el-breadcrumb__item:last-child',
        signatureCanvas: 'canvas.canvasstyle',
        signatureCanvasBox: '.canvasbox',
        signaturePage: '.cans',
        signatureOverlay: '.myDragArea',
        signatureModule: 'div.carousel-i-New',
        primaryButton: 'button.el-button--primary',
        messageBox: '.el-message-box',
        loadingMask: '.el-loading-mask'
    });
    const SIGN_POSITION_OPTIONS = [
        { value: 'top-left', label: '左上' },
        { value: 'top-center', label: '上中' },
        { value: 'top-right', label: '右上' },
        { value: 'middle-left', label: '左中' },
        { value: 'center', label: '居中' },
        { value: 'middle-right', label: '右中' },
        { value: 'bottom-left', label: '左下' },
        { value: 'bottom-center', label: '下中' },
        { value: 'bottom-right', label: '右下' }
    ];
    const RANDOM_SIGN_POSITION_MODES = SIGN_POSITION_OPTIONS.map(option => option.value);
    const RANDOM_SIGN_POSITION_OPTION = { value: 'random', label: '随机' };
    const SIGN_PLACEMENT_MODES = Object.freeze({
        FIXED: 'fixed',
        TEMPLATE: 'template'
    });
    const VISUAL_ANCHOR_FEATURE_COLUMNS = 24;
    const VISUAL_ANCHOR_FEATURE_ROWS = 16;
    const VISUAL_ANCHOR_THUMBNAIL_WIDTH = 320;
    const VISUAL_ANCHOR_SCAN_STEP = 4;
    const VISUAL_ANCHOR_MAX_SCORE = 0.16;
    const VISUAL_ANCHOR_MIN_SCORE_GAP = 0.018;
    let positionTemplateLearningState = null;

    const AUTO_SIGN_UI_STYLES = `
/* Hallmark · checked: 2026-12-01 · genre: modern-minimal · shape: app screen
 * floor: 0 FAIL · fixed: 10a, 20, 24b, 26a, 27, 40, 48, F7, F24
 * built: the project · redesign: polish · v2.0.0 */
[data-theme="autosign"] {
    --as-font-sans: -apple-system, BlinkMacSystemFont, 'PingFang SC', 'Microsoft YaHei', 'Segoe UI', sans-serif;
    --as-font-mono: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;

    --as-surface: #ffffff;
    --as-surface-subtle: #f5f7fb;
    --as-surface-hover: #ebf0f7;
    --as-backdrop: rgba(15, 23, 42, 0.46);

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

    --as-warning: #a15c00;
    --as-warning-hover: #854b00;
    --as-warning-ink: #ffffff;
    --as-warning-soft: #fff8eb;
    --as-warning-soft-ink: #8a4b00;
    --as-warning-border: #e9b963;
    --as-warning-dot: #c26d00;

    --as-idle-soft: #f4f6fa;
    --as-idle-ink: #334155;
    --as-idle-border: #cbd5e1;
    --as-idle-dot: #5c6d84;

    --as-focus: #1565c0;

    --as-preview-seal-ring: #c62828;
    --as-preview-seal-fill: rgba(198, 40, 40, 0.14);
    --as-preview-seal-halo: 0 0 0 4px rgba(198, 40, 40, 0.10);
    --as-preview-sig-ring: #1565c0;
    --as-preview-sig-fill: rgba(21, 101, 192, 0.14);
    --as-preview-sig-halo: 0 0 0 4px rgba(21, 101, 192, 0.10);
    --as-preview-badge-bg: rgba(255, 255, 255, 0.94);

    --as-space-1: 4px;
    --as-space-2: 8px;
    --as-space-3: 12px;
    --as-space-4: 16px;
    --as-space-5: 20px;

    --as-radius-sm: 6px;
    --as-radius-md: 8px;
    --as-radius-lg: 10px;
    --as-radius-pill: 999px;

    --as-shadow-dock: 0 4px 12px rgba(15, 23, 42, 0.12);
    --as-shadow-panel: 0 8px 20px rgba(15, 23, 42, 0.16);
    --as-shadow-modal: 0 12px 20px rgba(15, 23, 42, 0.22);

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

/* Floating toolbar dock */
.as-toolbar {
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

/* Unified button hierarchy */
.as-btn {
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
.as-btn:focus-visible {
    outline: 2px solid var(--as-focus);
    outline-offset: 2px;
}
.as-btn:active:not(:disabled) {
    transform: translateY(1px);
}
.as-btn:disabled,
.as-btn[aria-disabled="true"] {
    opacity: 0.55;
    cursor: not-allowed;
    transform: none;
}
.as-btn--full {
    width: 100%;
}
.as-btn--sm {
    min-height: 28px;
    padding: 0 var(--as-space-2);
    font-size: 12px;
}
.as-btn--primary {
    background-color: var(--as-primary);
    border-color: var(--as-primary);
    color: var(--as-primary-ink);
}
.as-btn--danger-solid {
    background-color: var(--as-danger);
    border-color: var(--as-danger);
    color: var(--as-danger-ink);
}
.as-btn--warning {
    background-color: var(--as-warning);
    border-color: var(--as-warning);
    color: var(--as-warning-ink);
}
.as-btn--secondary {
    background-color: var(--as-surface);
    border-color: var(--as-border-control);
    color: var(--as-ink);
}
.as-btn--soft {
    background-color: var(--as-primary-soft);
    border-color: var(--as-primary-border);
    color: var(--as-primary-soft-ink);
}
.as-btn--danger {
    background-color: var(--as-surface);
    border-color: var(--as-danger-border);
    color: var(--as-danger-soft-ink);
}
.as-btn--ghost {
    background-color: transparent;
    border-color: var(--as-border);
    color: var(--as-ink-muted);
}
.as-btn--secondary[data-open="true"] {
    background-color: var(--as-primary-soft);
    border-color: var(--as-primary-border);
    color: var(--as-primary-soft-ink);
}
.as-btn--secondary[data-running="true"] {
    background-color: var(--as-surface-subtle);
    border-color: var(--as-border);
    color: var(--as-ink-muted);
}
.as-btn--choice {
    min-height: 32px;
    padding: 0 var(--as-space-2);
    font-size: 12px;
    font-weight: 500;
    background-color: var(--as-surface);
    border-color: var(--as-border-control);
    color: var(--as-ink);
}
.as-btn--choice[data-active="true"] {
    background-color: var(--as-primary-soft);
    border-color: var(--as-primary);
    color: var(--as-primary-soft-ink);
    font-weight: 600;
}
.as-btn--stepper {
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
    .as-btn--primary:hover:not(:disabled) {
        background-color: var(--as-primary-hover);
        border-color: var(--as-primary-hover);
    }
    .as-btn--danger-solid:hover:not(:disabled) {
        background-color: var(--as-danger-hover);
        border-color: var(--as-danger-hover);
    }
    .as-btn--warning:hover:not(:disabled) {
        background-color: var(--as-warning-hover);
        border-color: var(--as-warning-hover);
    }
    .as-btn--secondary:hover:not(:disabled),
    .as-btn--choice:hover:not(:disabled),
    .as-btn--stepper:hover:not(:disabled),
    .as-btn--ghost:hover:not(:disabled) {
        background-color: var(--as-surface-hover);
        color: var(--as-ink);
    }
    .as-btn--soft:hover:not(:disabled),
    .as-btn--choice[data-active="true"]:hover:not(:disabled) {
        background-color: var(--as-primary-soft-hover);
    }
    .as-btn--danger:hover:not(:disabled) {
        background-color: var(--as-danger-soft);
        border-color: var(--as-danger);
    }
}

/* Close icon button with 44px hit target expansion */
.as-close-btn {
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
.as-close-btn::before {
    content: "";
    position: absolute;
    inset: -8px;
}
.as-close-btn:focus-visible {
    outline: 2px solid var(--as-focus);
    outline-offset: 2px;
}
.as-close-btn:active {
    transform: translateY(1px);
}
@media (hover: hover) {
    .as-close-btn:hover {
        background-color: var(--as-surface-hover);
        color: var(--as-ink);
    }
}

/* Live status pill */
.as-status {
    display: inline-flex;
    align-items: center;
    gap: var(--as-space-2);
    min-height: 32px;
    max-width: min(440px, 58cqi);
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
.as-status-dot {
    width: 8px;
    height: 8px;
    border-radius: var(--as-radius-pill);
    flex: 0 0 auto;
    background-color: var(--as-idle-dot);
}
.as-status-text {
    overflow-wrap: break-word;
    min-width: 0;
}
.as-status[data-auto-sign-status-type="running"] {
    background-color: var(--as-primary-soft);
    border-color: var(--as-primary-border);
    color: var(--as-primary-soft-ink);
}
.as-status[data-auto-sign-status-type="running"] .as-status-dot {
    background-color: var(--as-primary);
}
.as-status[data-auto-sign-status-type="waiting"] {
    background-color: var(--as-warning-soft);
    border-color: var(--as-warning-border);
    color: var(--as-warning-soft-ink);
}
.as-status[data-auto-sign-status-type="waiting"] .as-status-dot {
    background-color: var(--as-warning-dot);
}
.as-status[data-auto-sign-status-type="success"] {
    background-color: var(--as-success-soft);
    border-color: var(--as-success-border);
    color: var(--as-success-ink);
}
.as-status[data-auto-sign-status-type="success"] .as-status-dot {
    background-color: var(--as-success-dot);
}
.as-status[data-auto-sign-status-type="error"] {
    background-color: var(--as-danger-soft);
    border-color: var(--as-danger-border);
    color: var(--as-danger-soft-ink);
}
.as-status[data-auto-sign-status-type="error"] .as-status-dot {
    background-color: var(--as-danger);
}

/* Floating panels & settings drawer */
.as-panel {
    position: fixed;
    z-index: 10001;
    background-color: var(--as-surface);
    border: 1px solid var(--as-border);
    border-radius: var(--as-radius-lg);
    box-shadow: var(--as-shadow-panel);
    color: var(--as-ink);
    scrollbar-width: thin;
    scrollbar-color: var(--as-border-control) transparent;
}
.as-settings-panel {
    top: 60px;
    left: var(--as-space-2);
    z-index: 9999;
    width: 344px;
    max-width: calc(100% - var(--as-space-4));
    padding: 0;
}
.as-settings-header {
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
.as-settings-title {
    font-size: 14px;
    font-weight: 700;
    color: var(--as-ink);
}
.as-section {
    padding: var(--as-space-3) var(--as-space-4);
    border-top: 1px solid var(--as-border);
}
.as-section--first {
    border-top: none;
}
.as-section--tinted {
    background-color: var(--as-surface-subtle);
}
.as-section-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--as-space-2);
    margin-bottom: var(--as-space-2);
}
.as-section-title {
    font-size: 13px;
    font-weight: 700;
    color: var(--as-ink);
    margin-bottom: var(--as-space-2);
}
.as-section-header .as-section-title {
    margin-bottom: 0;
}
.as-field-label {
    display: block;
    font-size: 12px;
    font-weight: 600;
    color: var(--as-ink);
    margin-top: var(--as-space-2);
    margin-bottom: var(--as-space-1);
}
.as-help {
    margin-top: var(--as-space-2);
    font-size: 12px;
    line-height: 1.5;
    color: var(--as-ink-muted);
}

/* Form controls (constant 1px border, instant inset focus ring) */
.as-input,
.as-select {
    width: 100%;
    height: 32px;
    padding: 0 var(--as-space-2);
    border: 1px solid var(--as-border-control);
    border-radius: var(--as-radius-sm);
    background-color: var(--as-surface);
    color: var(--as-ink);
    font-size: 12px;
    outline: 2px solid transparent;
    outline-offset: -2px;
    transition: background-color var(--as-dur-short) var(--as-ease-out),
        border-color var(--as-dur-short) var(--as-ease-out);
}
.as-input:focus-visible,
.as-select:focus-visible {
    outline-color: var(--as-focus);
    border-color: var(--as-focus);
}
.as-input:disabled,
.as-select:disabled {
    opacity: 0.55;
    cursor: not-allowed;
    background-color: var(--as-surface-subtle);
}
@media (hover: hover) {
    .as-input:hover:not(:disabled),
    .as-select:hover:not(:disabled) {
        background-color: var(--as-surface-subtle);
    }
}
.as-input--narrow {
    width: 84px;
    flex: 0 0 auto;
    font-variant-numeric: tabular-nums;
}
.as-checkbox-label {
    display: inline-flex;
    align-items: center;
    gap: var(--as-space-2);
    font-size: 12px;
    color: var(--as-ink-muted);
    cursor: pointer;
}
.as-checkbox {
    width: 15px;
    height: 15px;
    margin: 0;
    accent-color: var(--as-primary);
    cursor: pointer;
}
.as-checkbox:focus-visible {
    outline: 2px solid var(--as-focus);
    outline-offset: 2px;
}

/* Grids and rows */
.as-grid-2 {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: var(--as-space-2);
}
.as-grid-3 {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: var(--as-space-2);
}
.as-grid-preview-actions {
    display: grid;
    grid-template-columns: minmax(0, 1.35fr) minmax(0, 1fr) minmax(0, 0.8fr);
    gap: var(--as-space-2);
    margin-top: var(--as-space-3);
}
.as-row {
    display: flex;
    align-items: center;
    gap: var(--as-space-2);
}
.as-row--between {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--as-space-2);
}
.as-row--wrap {
    display: flex;
    flex-wrap: wrap;
    gap: var(--as-space-2);
}
.as-mt-2 { margin-top: var(--as-space-2); }
.as-mt-3 { margin-top: var(--as-space-3); }
.as-mb-2 { margin-bottom: var(--as-space-2); }
.as-flex-1 { flex: 1 1 0; min-width: 0; }
.as-tabular { font-variant-numeric: tabular-nums; }

/* Stepper value readout */
.as-stepper-value {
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

/* Semantic notice wells & capability pills */
.as-well {
    padding: var(--as-space-2) var(--as-space-3);
    border-radius: var(--as-radius-sm);
    background-color: var(--as-surface-subtle);
    color: var(--as-ink-muted);
    font-size: 12px;
    line-height: 1.5;
    overflow-wrap: break-word;
}
.as-section--tinted > .as-well:not(.as-well--success):not(.as-well--danger):not(.as-well--warning):not(.as-well--info) {
    background-color: var(--as-surface);
    border: 1px solid var(--as-border);
}
.as-well--info {
    background-color: var(--as-primary-soft);
    color: var(--as-ink);
}
.as-well--success {
    background-color: var(--as-success-soft);
    color: var(--as-success-ink);
}
.as-well--warning {
    background-color: var(--as-warning-soft);
    color: var(--as-warning-soft-ink);
}
.as-well--danger {
    background-color: var(--as-danger-soft);
    color: var(--as-danger-soft-ink);
}
.as-pill {
    display: inline-flex;
    align-items: center;
    padding: 2px var(--as-space-2);
    border: 1px solid var(--as-idle-border);
    border-radius: var(--as-radius-pill);
    background-color: var(--as-idle-soft);
    color: var(--as-idle-ink);
    font-size: 11px;
    font-weight: 700;
    white-space: nowrap;
}
.as-pill[data-cap-state="available"] {
    background-color: var(--as-success-soft);
    border-color: var(--as-success-border);
    color: var(--as-success-ink);
}
.as-pill[data-cap-state="unavailable"] {
    background-color: var(--as-danger-soft);
    border-color: var(--as-danger-border);
    color: var(--as-danger-soft-ink);
}

/* Right-side floating workflow panels (review, progress, preview, fallback, proofread) */
.as-review-panel {
    top: 60px;
    left: var(--as-space-2);
    width: 312px;
    max-width: calc(100% - var(--as-space-4));
    padding: var(--as-space-4);
}
.as-float-panel {
    right: var(--as-space-4);
    top: 64px;
    width: 368px;
    max-width: calc(100% - var(--as-space-4));
    max-height: calc(100dvh - 80px);
    overflow-y: auto;
    padding: var(--as-space-4);
    z-index: 10012;
}
.as-float-panel--progress { z-index: 10014; }
.as-float-panel--fallback {
    z-index: 10015;
    border-color: var(--as-danger-border);
}
.as-float-panel--warning {
    z-index: 10016;
    border-color: var(--as-warning-border);
}
.as-panel-heading {
    font-size: 14px;
    font-weight: 700;
    color: var(--as-ink);
    margin-bottom: var(--as-space-2);
}
.as-panel-heading--primary { color: var(--as-primary-soft-ink); }
.as-panel-heading--danger { color: var(--as-danger-soft-ink); }
.as-panel-heading--warning { color: var(--as-warning-soft-ink); }

/* GPU-composited progress bar (zero width layout reflow) */
.as-progress-track {
    margin-top: var(--as-space-2);
    height: 8px;
    border-radius: var(--as-radius-pill);
    background-color: var(--as-border);
    overflow: hidden;
}
.as-progress-fill {
    width: 100%;
    height: 100%;
    border-radius: var(--as-radius-pill);
    background-color: var(--as-primary);
    transform-origin: left center;
    transform: scaleX(0.05);
    transition: transform var(--as-dur-short) var(--as-ease-out);
}
.as-progress-list {
    margin-top: var(--as-space-3);
    max-height: 192px;
    overflow-y: auto;
    padding: var(--as-space-2) var(--as-space-3);
    border-radius: var(--as-radius-sm);
    background-color: var(--as-surface-subtle);
    font-size: 12px;
    line-height: 1.65;
    color: var(--as-ink);
    font-variant-numeric: tabular-nums;
    white-space: pre-line;
}
.as-elapsed {
    font-size: 12px;
    font-weight: 600;
    color: var(--as-ink-muted);
    font-variant-numeric: tabular-nums;
}

/* Page jump chips in multi-page preview */
.as-tab-chip {
    display: inline-flex;
    align-items: center;
    min-height: 28px;
    padding: 0 var(--as-space-2);
    border: 1px solid var(--as-border-control);
    border-radius: var(--as-radius-pill);
    background-color: var(--as-surface);
    color: var(--as-ink-muted);
    font-size: 12px;
    font-weight: 600;
    white-space: nowrap;
    cursor: pointer;
    font-variant-numeric: tabular-nums;
    transition: background-color var(--as-dur-short) var(--as-ease-out),
        border-color var(--as-dur-short) var(--as-ease-out),
        color var(--as-dur-short) var(--as-ease-out);
}
.as-tab-chip[data-active="true"] {
    background-color: var(--as-primary-soft);
    border-color: var(--as-primary);
    color: var(--as-primary-soft-ink);
}
.as-tab-chip:focus-visible {
    outline: 2px solid var(--as-focus);
    outline-offset: 2px;
}

/* Modal dialogs & ledger table */
.as-backdrop {
    position: fixed;
    inset: 0;
    z-index: 10010;
    background-color: var(--as-backdrop);
    display: flex;
    align-items: center;
    justify-content: center;
    padding: var(--as-space-4);
}
.as-backdrop--ledger {
    z-index: 10020;
}
.as-modal {
    width: 432px;
    max-width: 100%;
    background-color: var(--as-surface);
    border-radius: var(--as-radius-lg);
    padding: var(--as-space-5);
    box-shadow: var(--as-shadow-modal);
    color: var(--as-ink);
}
.as-modal--ledger {
    width: min(880px, 100%);
    max-height: 82dvh;
    padding: 0;
    display: flex;
    flex-direction: column;
    overflow: hidden;
}
.as-ledger-header {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: var(--as-space-4);
    padding: var(--as-space-4) var(--as-space-5);
    border-bottom: 1px solid var(--as-border);
}
.as-ledger-stats {
    display: flex;
    flex-wrap: wrap;
    gap: var(--as-space-1) var(--as-space-3);
    margin-top: var(--as-space-1);
    font-size: 12px;
    color: var(--as-ink-muted);
    font-variant-numeric: tabular-nums;
}
.as-ledger-body {
    padding: var(--as-space-3) var(--as-space-5) var(--as-space-4);
    overflow: auto;
}
.as-ledger-empty {
    padding: var(--as-space-5);
    text-align: center;
    color: var(--as-ink-muted);
    font-size: 13px;
}
.as-table {
    width: 100%;
    border-collapse: collapse;
    font-size: 12px;
    color: var(--as-ink);
}
.as-table th {
    padding: var(--as-space-2);
    border-bottom: 1px solid var(--as-border);
    background-color: var(--as-surface-subtle);
    color: var(--as-ink);
    font-weight: 700;
    text-align: left;
    white-space: nowrap;
}
.as-table td {
    padding: var(--as-space-2);
    border-bottom: 1px solid var(--as-border);
    vertical-align: top;
}
.as-table-num {
    white-space: nowrap;
    font-variant-numeric: tabular-nums;
}
.as-source-tag {
    font-weight: 700;
    white-space: nowrap;
}
.as-source-tag--ai { color: var(--as-success-ink); }
.as-source-tag--anchor { color: var(--as-primary-soft-ink); }
.as-source-tag--manual { color: var(--as-warning-soft-ink); }

/* Draggable AI pre-stamp target overlay on PDF canvas */
.as-stamp-overlay {
    position: absolute;
    transform: translate(-50%, -50%);
    z-index: 9998;
    cursor: move;
    user-select: none;
    display: flex;
    align-items: center;
    justify-content: center;
    pointer-events: auto;
}
.as-stamp-overlay--seal {
    width: 112px;
    height: 112px;
    border-radius: 50%;
    border: 2px dashed var(--as-preview-seal-ring);
    background-color: var(--as-preview-seal-fill);
    box-shadow: var(--as-preview-seal-halo);
}
.as-stamp-overlay--signature {
    width: 144px;
    height: 64px;
    border-radius: var(--as-radius-lg);
    border: 2px dashed var(--as-preview-sig-ring);
    background-color: var(--as-preview-sig-fill);
    box-shadow: var(--as-preview-sig-halo);
}
.as-stamp-inner {
    width: calc(100% - 16px);
    height: calc(100% - 16px);
    border-radius: inherit;
    position: relative;
    pointer-events: none;
}
.as-stamp-overlay--seal .as-stamp-inner {
    border: 1px solid var(--as-preview-seal-ring);
}
.as-stamp-overlay--signature .as-stamp-inner {
    border: 1px solid var(--as-preview-sig-ring);
}
.as-stamp-crosshair {
    position: absolute;
    left: 50%;
    top: 50%;
    width: 10px;
    height: 10px;
    transform: translate(-50%, -50%);
    border-radius: 50%;
    pointer-events: none;
}
.as-stamp-overlay--seal .as-stamp-crosshair {
    background-color: var(--as-preview-seal-ring);
}
.as-stamp-overlay--signature .as-stamp-crosshair {
    background-color: var(--as-preview-sig-ring);
}
.as-stamp-crosshair::before,
.as-stamp-crosshair::after {
    content: "";
    position: absolute;
    left: 50%;
    top: 50%;
    transform: translate(-50%, -50%);
    background-color: inherit;
}
.as-stamp-crosshair::before {
    width: 22px;
    height: 1.5px;
}
.as-stamp-crosshair::after {
    width: 1.5px;
    height: 22px;
}
.as-stamp-badge {
    position: absolute;
    left: 50%;
    bottom: -12px;
    transform: translateX(-50%);
    padding: 2px var(--as-space-2);
    border-radius: var(--as-radius-pill);
    background-color: var(--as-preview-badge-bg);
    border: 1px solid var(--as-border);
    box-shadow: var(--as-shadow-dock);
    font-size: 11px;
    font-weight: 700;
    line-height: 1.3;
    white-space: nowrap;
    pointer-events: none;
}
.as-stamp-overlay--seal .as-stamp-badge {
    border-color: var(--as-preview-seal-ring);
    color: var(--as-danger-soft-ink);
}
.as-stamp-overlay--signature .as-stamp-badge {
    border-color: var(--as-preview-sig-ring);
    color: var(--as-primary-soft-ink);
}

/* Narrow viewport protection */
@media (max-width: 760px) {
    .as-status {
        max-width: 100%;
    }
    .as-float-panel {
        right: var(--as-space-2);
        top: 64px;
    }
}

@media (prefers-reduced-motion: reduce) {
    [data-theme="autosign"] .as-btn,
    [data-theme="autosign"] .as-close-btn,
    [data-theme="autosign"] .as-input,
    [data-theme="autosign"] .as-select,
    [data-theme="autosign"] .as-tab-chip,
    [data-theme="autosign"] .as-progress-fill {
        transition: none;
    }
    [data-theme="autosign"] .as-btn:active:not(:disabled),
    [data-theme="autosign"] .as-close-btn:active {
        transform: none;
    }
}
`;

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
        if (toolbar) {
            return toolbar;
        }

        toolbar = document.createElement('div');
        toolbar.setAttribute('data-auto-sign-toolbar', 'true');
        toolbar.setAttribute('data-theme', 'autosign');
        toolbar.className = 'as-toolbar';
        toolbar.style.display = 'flex';
        toolbar.style.gap = '8px';
        document.body.appendChild(toolbar);
        return toolbar;
    }

    // 创建控制按钮
    let statusBadge = null;
    function createControlButton() {
        ensureAutoSignStyles();
        // 检查是否已存在按钮
        let existingButton = document.querySelector('button[data-auto-sign-control]');
        if (existingButton) {
            return existingButton;
        }

        const button = document.createElement('button');
        button.type = 'button';
        button.setAttribute('data-auto-sign-control', 'true');
        const isRunning = isAutoSignRunningState();
        button.innerHTML = isRunning ? '停止运行' : '运行';
        button.className = isRunning ? 'as-btn as-btn--danger-solid' : 'as-btn as-btn--primary';

        // 修改点击事件处理
        button.onclick = function() {
            const currentRunning = isAutoSignRunningState();
            console.log('按钮点击，当前运行状态:', currentRunning);
            
            if (currentRunning) {
                console.log('手动停止脚本运行');
                addAutoSignEvent('manual_stop_click', { running: currentRunning }, 'warn');
                stopProcess(true); // 传入true表示手动停止
            } else {
                if (positionTemplateLearningState) {
                    setStatus('请先保存位置或取消学习，再开始运行', 'error');
                    return;
                }
                console.log('启动脚本运行');
                addAutoSignEvent('manual_start_click', { running: currentRunning }, 'info');
                manualStopped = false; // 重置手动停止标记
                setAutoSignState(AUTO_SIGN_STATES.IDLE);
                resetBatchSubmitted();
                resetSignEntryClickedFlags();
                clearLocalSignedFileMarkers();
                startProcess();
            }
        };
        
        const toolbar = getControlToolbar();
        toolbar.appendChild(button);
        createSettingsButton();
        if (!statusBadge) {
            statusBadge = document.createElement('span');
            statusBadge.setAttribute('data-auto-sign-status', 'true');
            statusBadge.setAttribute('data-auto-sign-status-type', 'idle');
            statusBadge.setAttribute('role', 'status');
            statusBadge.setAttribute('aria-live', 'polite');
            statusBadge.className = 'as-status';
            statusBadge.style.whiteSpace = 'normal';
            const statusDot = document.createElement('span');
            statusDot.setAttribute('data-auto-sign-status-dot', 'true');
            statusDot.setAttribute('aria-hidden', 'true');
            statusDot.className = 'as-status-dot';
            const statusText = document.createElement('span');
            statusText.setAttribute('data-auto-sign-status-text', 'true');
            statusText.className = 'as-status-text';
            statusText.innerText = '就绪';
            statusBadge.appendChild(statusDot);
            statusBadge.appendChild(statusText);
            toolbar.appendChild(statusBadge);
            setStatus('就绪', 'idle', false);
        }
        return button;
    }

    function getSignPositionMode() {
        let mode = localStorage.getItem(SIGN_POSITION_KEY);
        try {
            mode = (GM_getValue && GM_getValue(SIGN_POSITION_KEY)) || mode;
        } catch (e) {}
        if (!SIGN_POSITION_OPTIONS.concat(RANDOM_SIGN_POSITION_OPTION).some(option => option.value === mode)) {
            mode = 'top-right';
        }
        return mode;
    }

    function getSignPositionLabel(mode) {
        const option = SIGN_POSITION_OPTIONS.concat(RANDOM_SIGN_POSITION_OPTION).find(item => item.value === mode);
        return option ? option.label : '右上';
    }

    function setSignPositionMode(mode) {
        if (!SIGN_POSITION_OPTIONS.concat(RANDOM_SIGN_POSITION_OPTION).some(option => option.value === mode)) {
            return;
        }
        try { GM_setValue && GM_setValue(SIGN_POSITION_KEY, mode); } catch (e) {}
        localStorage.setItem(SIGN_POSITION_KEY, mode);
    }

    function getSignPlacementMode() {
        let mode = localStorage.getItem(SIGN_PLACEMENT_MODE_KEY);
        try {
            mode = (GM_getValue && GM_getValue(SIGN_PLACEMENT_MODE_KEY)) || mode;
        } catch (e) {}
        return Object.values(SIGN_PLACEMENT_MODES).includes(mode) ? mode : SIGN_PLACEMENT_MODES.FIXED;
    }

    function setSignPlacementMode(mode) {
        const normalized = Object.values(SIGN_PLACEMENT_MODES).includes(mode) ? mode : SIGN_PLACEMENT_MODES.FIXED;
        try { GM_setValue && GM_setValue(SIGN_PLACEMENT_MODE_KEY, normalized); } catch (e) {}
        localStorage.setItem(SIGN_PLACEMENT_MODE_KEY, normalized);
        return normalized;
    }

    function clampNumber(value, min, max) {
        return Math.min(Math.max(Number(value), min), max);
    }

    function calculateVisualAnchorRect(xRatio, yRatio) {
        const width = 0.24;
        const height = 0.18;
        const x = clampNumber(Number(xRatio) - width - 0.015, 0, 1 - width);
        const y = clampNumber(Number(yRatio) - height / 2, 0, 1 - height);
        return {
            x,
            y,
            width,
            height,
            targetOffsetX: Number(xRatio) - x,
            targetOffsetY: Number(yRatio) - y
        };
    }

    function normalizeVisualAnchor(visualAnchor) {
        if (!visualAnchor || typeof visualAnchor !== 'object') return null;
        const featureColumns = Math.round(Number(visualAnchor.featureColumns));
        const featureRows = Math.round(Number(visualAnchor.featureRows));
        const feature = Array.isArray(visualAnchor.feature) ? visualAnchor.feature : [];
        const rect = visualAnchor.rect || {};
        const numbers = [rect.x, rect.y, rect.width, rect.height, rect.targetOffsetX, rect.targetOffsetY].map(Number);
        if (
            featureColumns !== VISUAL_ANCHOR_FEATURE_COLUMNS ||
            featureRows !== VISUAL_ANCHOR_FEATURE_ROWS ||
            feature.length !== featureColumns * featureRows ||
            numbers.some(value => !Number.isFinite(value))
        ) return null;
        const [x, y, width, height, targetOffsetX, targetOffsetY] = numbers;
        if (x < 0 || y < 0 || width <= 0 || height <= 0 || x + width > 1 || y + height > 1) return null;
        if (targetOffsetX < 0 || targetOffsetY < 0 || targetOffsetX > 1 || targetOffsetY > 1) return null;
        const normalizedFeature = feature.map(value => Math.round(clampNumber(value, 0, 255)));
        const inkAverage = normalizedFeature.reduce((sum, value) => sum + value, 0) / normalizedFeature.length;
        if (inkAverage < 6) return null;
        return {
            version: 1,
            rect: { x, y, width, height, targetOffsetX, targetOffsetY },
            featureColumns,
            featureRows,
            feature: normalizedFeature
        };
    }

    function normalizePositionTemplate(template) {
        if (!template || typeof template !== 'object') return null;
        const xRatio = Number(template.xRatio);
        const yRatio = Number(template.yRatio);
        const pageAspectRatio = Number(template.pageAspectRatio);
        const visualAnchor = normalizeVisualAnchor(template.visualAnchor);
        if (!template.id || !template.name || !Number.isFinite(xRatio) || !Number.isFinite(yRatio) || !visualAnchor) return null;
        return {
            id: String(template.id),
            name: String(template.name).slice(0, 40),
            xRatio: Math.min(Math.max(xRatio, 0), 1),
            yRatio: Math.min(Math.max(yRatio, 0), 1),
            pageAspectRatio: Number.isFinite(pageAspectRatio) && pageAspectRatio > 0 ? pageAspectRatio : null,
            visualAnchor,
            createdAt: Number(template.createdAt) || Date.now()
        };
    }

    function getSignPositionTemplates() {
        let raw = null;
        try { raw = GM_getValue && GM_getValue(SIGN_POSITION_TEMPLATES_KEY); } catch (e) {}
        if (!Array.isArray(raw)) {
            try { raw = JSON.parse(localStorage.getItem(SIGN_POSITION_TEMPLATES_KEY) || '[]'); } catch (e) { raw = []; }
        }
        return (Array.isArray(raw) ? raw : []).map(normalizePositionTemplate).filter(Boolean);
    }

    function setSignPositionTemplates(templates) {
        const normalized = (Array.isArray(templates) ? templates : []).map(normalizePositionTemplate).filter(Boolean);
        try { GM_setValue && GM_setValue(SIGN_POSITION_TEMPLATES_KEY, normalized); } catch (e) {}
        localStorage.setItem(SIGN_POSITION_TEMPLATES_KEY, JSON.stringify(normalized));
        return normalized;
    }

    function getActiveSignPositionTemplateId() {
        let id = localStorage.getItem(ACTIVE_SIGN_TEMPLATE_KEY) || '';
        try { id = (GM_getValue && GM_getValue(ACTIVE_SIGN_TEMPLATE_KEY)) || id; } catch (e) {}
        return String(id || '');
    }

    function setActiveSignPositionTemplateId(id) {
        const value = String(id || '');
        try { GM_setValue && GM_setValue(ACTIVE_SIGN_TEMPLATE_KEY, value); } catch (e) {}
        localStorage.setItem(ACTIVE_SIGN_TEMPLATE_KEY, value);
    }

    function getActiveSignPositionTemplate() {
        const activeId = getActiveSignPositionTemplateId();
        return getSignPositionTemplates().find(template => template.id === activeId) || null;
    }

    function getSignPlacementLabel() {
        if (getSignPlacementMode() === SIGN_PLACEMENT_MODES.TEMPLATE) {
            const template = getActiveSignPositionTemplate();
            return template ? `位置模板：${template.name}` : '位置模板：未选择';
        }
        return `固定位置：${getSignPositionLabel(getSignPositionMode())}`;
    }

    function getSignaturePageBoxes() {
        return Array.from(document.querySelectorAll(`${SELECTORS.signaturePage} ${SELECTORS.signatureCanvasBox}`))
            .filter(box => box.querySelector(SELECTORS.signatureCanvas));
    }

    function getCanvasBoxAspectRatio(canvasBox) {
        if (!canvasBox) return null;
        const rect = canvasBox.getBoundingClientRect();
        return rect.width > 0 && rect.height > 0 ? rect.width / rect.height : null;
    }

    function readCanvasThumbnail(canvas, targetWidth = VISUAL_ANCHOR_THUMBNAIL_WIDTH) {
        if (!canvas || !canvas.width || !canvas.height) return null;
        const width = Math.max(1, Math.round(targetWidth));
        const height = Math.max(1, Math.round(width * canvas.height / canvas.width));
        const thumbnail = document.createElement('canvas');
        thumbnail.width = width;
        thumbnail.height = height;
        const context = thumbnail.getContext('2d', { willReadFrequently: true });
        if (!context) return null;
        try {
            context.drawImage(canvas, 0, 0, width, height);
            return { width, height, data: context.getImageData(0, 0, width, height).data };
        } catch (error) {
            console.warn('读取签章画布缩略图失败', error);
            return null;
        }
    }

    function getThumbnailInkValue(thumbnail, x, y) {
        const safeX = Math.max(0, Math.min(thumbnail.width - 1, Math.round(x)));
        const safeY = Math.max(0, Math.min(thumbnail.height - 1, Math.round(y)));
        const index = (safeY * thumbnail.width + safeX) * 4;
        const brightness = thumbnail.data[index] * 0.299 + thumbnail.data[index + 1] * 0.587 + thumbnail.data[index + 2] * 0.114;
        return Math.round(Math.max(0, 245 - brightness) / 245 * 255);
    }

    function sampleVisualAnchorFeature(thumbnail, x, y, width, height, columns, rows) {
        if (!thumbnail || width < columns || height < rows) return null;
        const feature = [];
        for (let row = 0; row < rows; row += 1) {
            for (let column = 0; column < columns; column += 1) {
                feature.push(getThumbnailInkValue(
                    thumbnail,
                    x + (column + 0.5) * width / columns,
                    y + (row + 0.5) * height / rows
                ));
            }
        }
        return feature;
    }

    function getVisualAnchorFeatureScore(expected, actual) {
        if (!Array.isArray(expected) || !Array.isArray(actual) || expected.length !== actual.length || !expected.length) return Infinity;
        let difference = 0;
        let weight = 0;
        for (let index = 0; index < expected.length; index += 1) {
            const expectedValue = expected[index];
            const actualValue = actual[index];
            const cellWeight = 0.2 + Math.max(expectedValue, actualValue) / 255;
            difference += Math.abs(expectedValue - actualValue) * cellWeight;
            weight += cellWeight;
        }
        return difference / (255 * weight);
    }

    function getVisualAnchorMatchDecision(bestScore, nextScore) {
        if (!Number.isFinite(bestScore) || bestScore > VISUAL_ANCHOR_MAX_SCORE) return { matched: false, reason: 'low-score' };
        if (Number.isFinite(nextScore) && nextScore - bestScore < VISUAL_ANCHOR_MIN_SCORE_GAP) return { matched: false, reason: 'ambiguous' };
        return { matched: true, reason: 'matched' };
    }

    function findVisualAnchorMatchesOnThumbnail(thumbnail, visualAnchor) {
        if (!thumbnail || !visualAnchor) return [];
        const { rect, featureColumns, featureRows, feature } = visualAnchor;
        const patchWidth = Math.round(rect.width * thumbnail.width);
        const patchHeight = Math.round(rect.height * thumbnail.height);
        if (patchWidth < featureColumns || patchHeight < featureRows) return [];
        const maxX = thumbnail.width - patchWidth;
        const maxY = thumbnail.height - patchHeight;
        const candidates = [];
        const consider = (x, y) => {
            const candidate = sampleVisualAnchorFeature(thumbnail, x, y, patchWidth, patchHeight, featureColumns, featureRows);
            const score = getVisualAnchorFeatureScore(feature, candidate);
            candidates.push({ x, y, patchWidth, patchHeight, score });
        };

        for (let y = 0; y <= maxY; y += VISUAL_ANCHOR_SCAN_STEP) {
            for (let x = 0; x <= maxX; x += VISUAL_ANCHOR_SCAN_STEP) consider(x, y);
        }
        if (!candidates.length) return [];
        candidates.sort((left, right) => left.score - right.score);
        const best = candidates[0];
        const refineMinX = Math.max(0, best.x - VISUAL_ANCHOR_SCAN_STEP);
        const refineMaxX = Math.min(maxX, best.x + VISUAL_ANCHOR_SCAN_STEP);
        const refineMinY = Math.max(0, best.y - VISUAL_ANCHOR_SCAN_STEP);
        const refineMaxY = Math.min(maxY, best.y + VISUAL_ANCHOR_SCAN_STEP);
        for (let y = refineMinY; y <= refineMaxY; y += 1) {
            for (let x = refineMinX; x <= refineMaxX; x += 1) {
                if (x === best.x && y === best.y) continue;
                consider(x, y);
            }
        }
        candidates.sort((left, right) => left.score - right.score);
        const refinedBest = candidates[0];
        const runnerUp = candidates.find(candidate => {
            return Math.abs(candidate.x - refinedBest.x) > patchWidth / 2 || Math.abs(candidate.y - refinedBest.y) > patchHeight / 2;
        });
        return [refinedBest, runnerUp].filter(Boolean);
    }

    function createVisualAnchorFromCanvas(canvas, xRatio, yRatio) {
        const thumbnail = readCanvasThumbnail(canvas);
        const rect = calculateVisualAnchorRect(xRatio, yRatio);
        if (!thumbnail) return null;
        const feature = sampleVisualAnchorFeature(
            thumbnail,
            Math.round(rect.x * thumbnail.width),
            Math.round(rect.y * thumbnail.height),
            Math.round(rect.width * thumbnail.width),
            Math.round(rect.height * thumbnail.height),
            VISUAL_ANCHOR_FEATURE_COLUMNS,
            VISUAL_ANCHOR_FEATURE_ROWS
        );
        return normalizeVisualAnchor({
            rect,
            featureColumns: VISUAL_ANCHOR_FEATURE_COLUMNS,
            featureRows: VISUAL_ANCHOR_FEATURE_ROWS,
            feature
        });
    }

    async function findVisualAnchorAcrossPages(pages, template) {
        const visualAnchor = template?.visualAnchor;
        if (!visualAnchor) return null;
        const matches = [];
        for (let index = 0; index < pages.length; index += 1) {
            const canvasBox = pages[index];
            const canvas = canvasBox.querySelector(SELECTORS.signatureCanvas);
            const aspectRatio = getCanvasBoxAspectRatio(canvasBox);
            if (!canvas || (template.pageAspectRatio && aspectRatio && Math.abs(aspectRatio - template.pageAspectRatio) / template.pageAspectRatio > 0.04)) continue;
            const thumbnail = readCanvasThumbnail(canvas);
            const pageMatches = findVisualAnchorMatchesOnThumbnail(thumbnail, visualAnchor);
            pageMatches.forEach(match => matches.push({ ...match, pageNumber: index + 1, canvasBox, canvas, thumbnail }));
            await new Promise(resolve => setTimeout(resolve, 0));
        }
        matches.sort((left, right) => left.score - right.score);
        const best = matches[0];
        const decision = getVisualAnchorMatchDecision(best?.score, matches[1]?.score);
        if (!decision.matched) return { matched: false, reason: decision.reason, best, next: matches[1] };
        const targetXRatio = best.x / best.thumbnail.width + visualAnchor.rect.targetOffsetX;
        const targetYRatio = best.y / best.thumbnail.height + visualAnchor.rect.targetOffsetY;
        if (targetXRatio < 0 || targetXRatio > 1 || targetYRatio < 0 || targetYRatio > 1) return { matched: false, reason: 'out-of-page', best, next: matches[1] };
        return { matched: true, ...best, targetXRatio, targetYRatio, next: matches[1] };
    }

    function removePositionTemplateReview() {
        document.querySelector('div[data-auto-sign-template-review]')?.remove();
    }

    function persistPositionTemplate(template) {
        const normalized = normalizePositionTemplate(template);
        if (!normalized) return null;
        const templates = getSignPositionTemplates().filter(item => {
            return item.id !== normalized.id && item.name !== normalized.name;
        });
        templates.push(normalized);
        setSignPositionTemplates(templates);
        setActiveSignPositionTemplateId(normalized.id);
        setSignPlacementMode(SIGN_PLACEMENT_MODES.TEMPLATE);
        return normalized;
    }

    function openPositionTemplateReview(template, options = {}) {
        ensureAutoSignStyles();
        const normalized = normalizePositionTemplate(template);
        if (!normalized) {
            setStatus('模板数据无效，请重新学习', 'error');
            return false;
        }
        removePositionTemplateReview();

        const review = document.createElement('div');
        review.setAttribute('data-auto-sign-template-review', 'true');
        review.setAttribute('data-theme', 'autosign');
        review.setAttribute('role', 'dialog');
        review.setAttribute('aria-label', options.learning ? '确认位置模板' : '修改模板名称');
        review.className = 'as-panel as-review-panel';

        const title = document.createElement('div');
        title.innerText = options.learning ? '确认位置模板' : '修改模板名称';
        title.className = 'as-panel-heading';

        const detected = document.createElement('div');
        if (options.learning && options.pageNumber && options.totalPages) {
            detected.innerText = `检测位置：第 ${options.pageNumber} / ${options.totalPages} 页`;
            detected.className = 'as-well as-mb-2 as-tabular';
        }

        const visualAnchorHint = document.createElement('div');
        if (options.learning) {
            visualAnchorHint.innerText = '已学习附近的表格画布特征。后续将自动寻找相同区域。';
            visualAnchorHint.className = 'as-well as-well--success as-mb-2';
        }

        const nameInput = document.createElement('input');
        nameInput.type = 'text';
        nameInput.maxLength = 40;
        nameInput.value = normalized.name;
        nameInput.placeholder = '模板名称';
        nameInput.className = 'as-input';

        const help = document.createElement('div');
        help.innerText = options.learning
            ? '页码会由表格锚点自动定位，无需设置从头或从末页数。'
            : '修改名称不会改变已经学习的表格锚点和页面内落点。';
        help.className = 'as-help';

        const actionRow = document.createElement('div');
        actionRow.className = 'as-grid-2 as-mt-3';
        const confirmButton = document.createElement('button');
        confirmButton.type = 'button';
        confirmButton.innerText = options.learning ? '确认保存' : '保存修改';
        confirmButton.className = 'as-btn as-btn--primary';
        confirmButton.onclick = () => {
            const name = nameInput.value.trim();
            if (!name) {
                setStatus('模板名称不能为空', 'error');
                return;
            }
            const saved = persistPositionTemplate({
                ...normalized,
                name
            });
            if (!saved) {
                setStatus('模板保存失败，请重试', 'error');
                return;
            }
            removePositionTemplateReview();
            if (options.learning) {
                positionTemplateLearningState = null;
                removePositionTemplateLearningControls();
            }
            setStatus(`已保存位置模板：${saved.name}（表格锚点）`, 'success');
        };

        const backButton = document.createElement('button');
        backButton.type = 'button';
        backButton.innerText = options.learning ? '返回调整' : '取消';
        backButton.className = 'as-btn as-btn--secondary';
        backButton.onclick = () => {
            removePositionTemplateReview();
            if (options.learning) {
                setStatus('可继续调整签名位置，完成后再次点击“保存位置”', 'running');
            }
        };
        actionRow.appendChild(confirmButton);
        actionRow.appendChild(backButton);

        review.appendChild(title);
        if (options.learning && options.pageNumber && options.totalPages) review.appendChild(detected);
        if (options.learning) review.appendChild(visualAnchorHint);
        review.appendChild(nameInput);
        review.appendChild(help);
        review.appendChild(actionRow);
        document.body.appendChild(review);
        nameInput.focus();
        nameInput.select();
        return true;
    }

    function removePositionTemplateLearningControls() {
        document.querySelector('div[data-auto-sign-learning-controls]')?.remove();
    }

    function cancelPositionTemplateLearning(message = '已取消位置学习') {
        positionTemplateLearningState = null;
        removePositionTemplateReview();
        removePositionTemplateLearningControls();
        setStatus(message, 'idle');
    }

    function saveLearnedPositionTemplate() {
        if (!positionTemplateLearningState) return false;
        const candidates = Array.from(document.querySelectorAll(SELECTORS.signatureOverlay)).filter(overlay => {
            return !positionTemplateLearningState.initialOverlays.has(overlay) && !overlay.querySelector('img.date-mark');
        });
        const overlay = candidates[candidates.length - 1];
        if (!overlay) {
            setStatus('未找到新放置的签名，请先手动落章并调整位置', 'error');
            return false;
        }

        const canvasBox = overlay.closest(SELECTORS.signatureCanvasBox);
        const pages = getSignaturePageBoxes();
        const pageIndex = pages.indexOf(canvasBox);
        if (!canvasBox || pageIndex < 0) {
            setStatus('无法识别签名所在页，请取消后重试', 'error');
            return false;
        }

        const boxRect = canvasBox.getBoundingClientRect();
        const overlayRect = overlay.getBoundingClientRect();
        if (boxRect.width <= 0 || boxRect.height <= 0 || overlayRect.width <= 0 || overlayRect.height <= 0) {
            setStatus('签名或页面尺寸无效，请确认页面已完全加载', 'error');
            return false;
        }

        const pageNumber = pageIndex + 1;
        const totalPages = pages.length;
        const existingTemplate = positionTemplateLearningState.editingTemplateId
            ? getSignPositionTemplates().find(item => item.id === positionTemplateLearningState.editingTemplateId)
            : null;
        const xRatio = (overlayRect.left + overlayRect.width / 2 - boxRect.left) / boxRect.width;
        const yRatio = (overlayRect.top + overlayRect.height / 2 - boxRect.top) / boxRect.height;
        const canvas = canvasBox.querySelector(SELECTORS.signatureCanvas);
        const visualAnchor = createVisualAnchorFromCanvas(canvas, xRatio, yRatio);
        if (!visualAnchor) {
            setStatus('无法读取页面画布特征，请刷新页面后重新学习', 'error');
            return false;
        }
        const template = normalizePositionTemplate({
            id: existingTemplate?.id || `template-${Date.now()}`,
            name: positionTemplateLearningState.name,
            xRatio,
            yRatio,
            pageAspectRatio: boxRect.width / boxRect.height,
            visualAnchor,
            createdAt: existingTemplate?.createdAt || Date.now()
        });
        if (!template) {
            setStatus('模板数据无效，请取消后重试', 'error');
            return false;
        }

        return openPositionTemplateReview(template, { learning: true, pageNumber, totalPages });
    }

    function createPositionTemplateLearningControls() {
        ensureAutoSignStyles();
        removePositionTemplateLearningControls();
        const controls = document.createElement('div');
        controls.setAttribute('data-auto-sign-learning-controls', 'true');
        controls.className = 'as-row';

        const saveButton = document.createElement('button');
        saveButton.type = 'button';
        saveButton.setAttribute('data-auto-sign-learning-save', 'true');
        saveButton.innerText = '保存位置';
        saveButton.className = 'as-btn as-btn--primary';
        saveButton.onclick = saveLearnedPositionTemplate;

        const cancelButton = document.createElement('button');
        cancelButton.type = 'button';
        cancelButton.setAttribute('data-auto-sign-learning-cancel', 'true');
        cancelButton.innerText = '取消学习';
        cancelButton.className = 'as-btn as-btn--secondary';
        cancelButton.onclick = () => cancelPositionTemplateLearning();

        controls.appendChild(saveButton);
        controls.appendChild(cancelButton);
        getControlToolbar().appendChild(controls);
    }

    function startPositionTemplateLearning(name, editingTemplateId = '') {
        const normalizedName = String(name || '').trim().slice(0, 40);
        if (getPageType() !== 'signature') {
            setStatus('请在电子签章页面打开目标文件后学习位置', 'error');
            return false;
        }
        if (isAutoSignRunningState()) {
            setStatus('请先停止运行，再学习签章位置', 'error');
            return false;
        }
        if (!normalizedName) {
            setStatus('请先填写模板名称', 'error');
            return false;
        }
        positionTemplateLearningState = {
            name: normalizedName,
            editingTemplateId: String(editingTemplateId || ''),
            initialOverlays: new Set(document.querySelectorAll(SELECTORS.signatureOverlay))
        };
        closeSettingsPanel();
        createPositionTemplateLearningControls();
        setStatus('学习中：请手动放置签名，调整后点击“保存位置”', 'running');
        return true;
    }

    // ==================== 勘察报告 AI 视觉定位（内网 V4.1 flash） ====================
    let activeSurveyModalResolver = null;

    function parseSurveyKeywordsInput(raw) {
        if (Array.isArray(raw)) {
            return Array.from(new Set(raw.map(item => String(item || '').trim()).filter(Boolean)));
        }
        return Array.from(new Set(
            String(raw || '')
                .split(/[,，;；\r\n]+/)
                .map(item => item.trim())
                .filter(Boolean)
        ));
    }

    function getSurveyReportKeywords() {
        let raw = null;
        try { raw = GM_getValue && GM_getValue(SURVEY_KEYWORDS_KEY); } catch (e) {}
        if (raw === undefined || raw === null || raw === '') {
            raw = localStorage.getItem(SURVEY_KEYWORDS_KEY);
        }
        if (typeof raw === 'string' && raw.trim().startsWith('[')) {
            try { raw = JSON.parse(raw); } catch (e) {}
        }
        const parsed = parseSurveyKeywordsInput(raw);
        return parsed.length ? parsed : Array.from(DEFAULT_SURVEY_KEYWORDS);
    }

    function setSurveyReportKeywords(raw) {
        const parsed = parseSurveyKeywordsInput(raw);
        const normalized = parsed.length ? parsed : Array.from(DEFAULT_SURVEY_KEYWORDS);
        try { GM_setValue && GM_setValue(SURVEY_KEYWORDS_KEY, normalized); } catch (e) {}
        localStorage.setItem(SURVEY_KEYWORDS_KEY, JSON.stringify(normalized));
        return normalized;
    }

    function getSurveyPromptRememberChoice() {
        let raw = null;
        try { raw = GM_getValue && GM_getValue(SURVEY_REMEMBER_CHOICE_KEY); } catch (e) {}
        if (raw === undefined || raw === null) {
            raw = localStorage.getItem(SURVEY_REMEMBER_CHOICE_KEY);
        }
        return raw === true || raw === 'true';
    }

    function setSurveyPromptRememberChoice(remember) {
        const normalized = Boolean(remember);
        try { GM_setValue && GM_setValue(SURVEY_REMEMBER_CHOICE_KEY, normalized); } catch (e) {}
        localStorage.setItem(SURVEY_REMEMBER_CHOICE_KEY, String(normalized));
        return normalized;
    }

    function getSurveyPromptDefaultChoice() {
        let raw = null;
        try { raw = GM_getValue && GM_getValue(SURVEY_PROMPT_CHOICE_KEY); } catch (e) {}
        if (!raw) {
            raw = localStorage.getItem(SURVEY_PROMPT_CHOICE_KEY);
        }
        if ([SURVEY_PROMPT_CHOICES.ASK, SURVEY_PROMPT_CHOICES.AI, SURVEY_PROMPT_CHOICES.MANUAL].includes(raw)) {
            return raw;
        }
        return SURVEY_PROMPT_CHOICES.ASK;
    }

    function setSurveyPromptDefaultChoice(choice) {
        const normalized = [SURVEY_PROMPT_CHOICES.ASK, SURVEY_PROMPT_CHOICES.AI, SURVEY_PROMPT_CHOICES.MANUAL].includes(choice)
            ? choice
            : SURVEY_PROMPT_CHOICES.ASK;
        try { GM_setValue && GM_setValue(SURVEY_PROMPT_CHOICE_KEY, normalized); } catch (e) {}
        localStorage.setItem(SURVEY_PROMPT_CHOICE_KEY, normalized);
        return normalized;
    }

    function isSurveyPromptSuppressedThisSession() {
        try {
            return sessionStorage.getItem(SURVEY_SUPPRESS_SESSION_KEY) === 'true';
        } catch (e) {
            return false;
        }
    }

    function setSurveyPromptSuppressedThisSession(suppressed) {
        try {
            if (suppressed) {
                sessionStorage.setItem(SURVEY_SUPPRESS_SESSION_KEY, 'true');
            } else {
                sessionStorage.removeItem(SURVEY_SUPPRESS_SESSION_KEY);
            }
        } catch (e) {}
    }

    function normalizeAiBaseUrl(baseUrl) {
        return String(baseUrl || '').trim().replace(/\/+$/, '');
    }

    function buildAiChatCompletionsUrl(baseUrl) {
        const normalized = normalizeAiBaseUrl(baseUrl);
        if (!normalized) return '';
        if (/\/chat\/completions$/i.test(normalized)) {
            return normalized;
        }
        return `${normalized}/chat/completions`;
    }

    function readDualStorageString(key, fallback = '') {
        let value = null;
        try { value = GM_getValue && GM_getValue(key); } catch (e) {}
        if (value === undefined || value === null) {
            value = localStorage.getItem(key);
        }
        if (value === undefined || value === null || value === '') {
            return fallback;
        }
        return String(value);
    }

    function writeDualStorageValue(key, value) {
        try { GM_setValue && GM_setValue(key, value); } catch (e) {}
        localStorage.setItem(key, typeof value === 'string' ? value : JSON.stringify(value));
    }

    function normalizeSigningRole(role) {
        const candidate = String(role || '').trim();
        return Object.prototype.hasOwnProperty.call(SIGNING_ROLE_PROFILES, candidate)
            ? candidate
            : DEFAULT_AI_VISION_SIGNING_ROLE;
    }

    function getSigningRoleProfile(role) {
        return SIGNING_ROLE_PROFILES[normalizeSigningRole(role)] || SIGNING_ROLE_PROFILES[DEFAULT_AI_VISION_SIGNING_ROLE];
    }

    function normalizeSlotTypePref(pref) {
        const candidate = String(pref || '').trim().toLowerCase();
        return ['auto', AI_VISION_SLOT_TYPES.SIGNATURE, AI_VISION_SLOT_TYPES.SEAL].includes(candidate)
            ? candidate
            : DEFAULT_AI_VISION_SLOT_TYPE_PREF;
    }

    function getSlotTypeLabel(slotType) {
        if (slotType === AI_VISION_SLOT_TYPES.SEAL) return '单位公章位 (seal)';
        if (slotType === AI_VISION_SLOT_TYPES.SIGNATURE) return '手写签名位 (signature)';
        return '未标明';
    }

    function normalizeCaptureQuality(quality) {
        const candidate = String(quality || '').trim().toLowerCase();
        return Object.prototype.hasOwnProperty.call(AI_VISION_CAPTURE_QUALITIES, candidate)
            ? candidate
            : DEFAULT_AI_VISION_CAPTURE_QUALITY;
    }

    function getCaptureQualityPreset(quality) {
        return AI_VISION_CAPTURE_QUALITIES[normalizeCaptureQuality(quality)] || AI_VISION_CAPTURE_QUALITIES.light;
    }

    function getAiVisionConfig() {
        const baseUrl = normalizeAiBaseUrl(readDualStorageString(AI_VISION_BASE_URL_KEY, ''));
        const model = readDualStorageString(AI_VISION_MODEL_KEY, DEFAULT_AI_VISION_MODEL).trim() || DEFAULT_AI_VISION_MODEL;
        let apiKey = '';
        try { apiKey = String(GM_getValue(AI_VISION_API_KEY_KEY, '') || '').trim(); } catch (e) {}
        try { localStorage.removeItem(AI_VISION_API_KEY_KEY); } catch (e) {}
        const signingRole = normalizeSigningRole(readDualStorageString(AI_VISION_SIGNING_ROLE_KEY, DEFAULT_AI_VISION_SIGNING_ROLE));
        const slotTypePref = normalizeSlotTypePref(readDualStorageString(AI_VISION_SLOT_TYPE_PREF_KEY, DEFAULT_AI_VISION_SLOT_TYPE_PREF));
        const captureQuality = normalizeCaptureQuality(readDualStorageString(AI_VISION_CAPTURE_QUALITY_KEY, DEFAULT_AI_VISION_CAPTURE_QUALITY));
        const stampHint = readDualStorageString(AI_VISION_STAMP_HINT_KEY, DEFAULT_AI_VISION_STAMP_HINT).trim();
        const rawMinConfidence = Number(readDualStorageString(AI_VISION_MIN_CONFIDENCE_KEY, String(DEFAULT_AI_VISION_MIN_CONFIDENCE)));
        const minConfidence = Number.isFinite(rawMinConfidence)
            ? Math.round(clampNumber(rawMinConfidence, 0.5, 0.98) * 100) / 100
            : DEFAULT_AI_VISION_MIN_CONFIDENCE;
        const rawTimeoutMs = Number(readDualStorageString(AI_VISION_TIMEOUT_MS_KEY, String(DEFAULT_AI_VISION_TIMEOUT_MS)));
        const timeoutMs = Number.isFinite(rawTimeoutMs)
            ? Math.round(clampNumber(rawTimeoutMs, 3000, 30000))
            : DEFAULT_AI_VISION_TIMEOUT_MS;
        return { baseUrl, model, apiKey, signingRole, slotTypePref, captureQuality, stampHint, minConfidence, timeoutMs };
    }

    function setAiVisionConfig(partial = {}) {
        const current = getAiVisionConfig();
        const next = {
            baseUrl: partial.baseUrl !== undefined ? normalizeAiBaseUrl(partial.baseUrl) : current.baseUrl,
            model: partial.model !== undefined ? (String(partial.model || '').trim() || DEFAULT_AI_VISION_MODEL) : current.model,
            apiKey: partial.apiKey !== undefined ? String(partial.apiKey || '').trim() : current.apiKey,
            signingRole: partial.signingRole !== undefined ? normalizeSigningRole(partial.signingRole) : current.signingRole,
            slotTypePref: partial.slotTypePref !== undefined ? normalizeSlotTypePref(partial.slotTypePref) : current.slotTypePref,
            captureQuality: partial.captureQuality !== undefined ? normalizeCaptureQuality(partial.captureQuality) : current.captureQuality,
            stampHint: partial.stampHint !== undefined ? String(partial.stampHint || '').trim() : current.stampHint,
            minConfidence: partial.minConfidence !== undefined
                ? Math.round(clampNumber(Number(partial.minConfidence) || DEFAULT_AI_VISION_MIN_CONFIDENCE, 0.5, 0.98) * 100) / 100
                : current.minConfidence,
            timeoutMs: partial.timeoutMs !== undefined
                ? Math.round(clampNumber(Number(partial.timeoutMs) || DEFAULT_AI_VISION_TIMEOUT_MS, 3000, 30000))
                : current.timeoutMs
        };
        writeDualStorageValue(AI_VISION_BASE_URL_KEY, next.baseUrl);
        writeDualStorageValue(AI_VISION_MODEL_KEY, next.model);
        try { GM_setValue(AI_VISION_API_KEY_KEY, next.apiKey); } catch (e) {}
        try { localStorage.removeItem(AI_VISION_API_KEY_KEY); } catch (e) {}
        writeDualStorageValue(AI_VISION_SIGNING_ROLE_KEY, next.signingRole);
        writeDualStorageValue(AI_VISION_SLOT_TYPE_PREF_KEY, next.slotTypePref);
        writeDualStorageValue(AI_VISION_CAPTURE_QUALITY_KEY, next.captureQuality);
        writeDualStorageValue(AI_VISION_STAMP_HINT_KEY, next.stampHint);
        writeDualStorageValue(AI_VISION_MIN_CONFIDENCE_KEY, String(next.minConfidence));
        writeDualStorageValue(AI_VISION_TIMEOUT_MS_KEY, String(next.timeoutMs));
        return next;
    }

    function computeAiConfigFingerprint(config) {
        const cfg = config || getAiVisionConfig();
        const raw = `${normalizeAiBaseUrl(cfg.baseUrl)}|${String(cfg.model || '').trim()}|${String(cfg.apiKey || '').trim()}`;
        let hash = 2166136261;
        for (let index = 0; index < raw.length; index += 1) {
            hash ^= raw.charCodeAt(index);
            hash = Math.imul(hash, 16777619);
        }
        return `cfg-${(hash >>> 0).toString(16).padStart(8, '0')}`;
    }

    function isPrivateIpv4Host(hostname) {
        const match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(hostname);
        if (!match) return false;
        const octets = match.slice(1).map(Number);
        if (octets.some(octet => octet < 0 || octet > 255)) return false;
        const [a, b] = octets;
        if (a === 127 || a === 10) return true;
        if (a === 192 && b === 168) return true;
        if (a === 172 && b >= 16 && b <= 31) return true;
        return false;
    }

    function isAllowedIntranetVisionUrl(rawUrl) {
        const trimmed = normalizeAiBaseUrl(rawUrl);
        if (!trimmed) {
            return { allowed: false, code: 'missing_base_url', reason: '未配置 Base URL，请先填写内网视觉模型地址' };
        }
        let parsed = null;
        try {
            parsed = new URL(trimmed);
        } catch (e) {
            return { allowed: false, code: 'invalid_url', reason: 'Base URL 格式无效，请填写以 http:// 或 https:// 开头的完整地址' };
        }
        if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
            return { allowed: false, code: 'invalid_protocol', reason: 'Base URL 仅支持 http:// 或 https:// 协议' };
        }
        if (parsed.username || parsed.password || parsed.search || parsed.hash) {
            return { allowed: false, code: 'invalid_url', reason: 'Base URL 不允许包含账号、密码、查询参数或片段，请将 API Key 填入独立密钥栏' };
        }
        const hostname = String(parsed.hostname || '').toLowerCase().replace(/^\[|\]$/g, '');
        if (!hostname) {
            return { allowed: false, code: 'invalid_host', reason: 'Base URL 缺少有效主机地址' };
        }
        const isPrivateIpv6 = hostname === '::1' || /^(?:f[cd][0-9a-f]{2}|fe[89ab][0-9a-f]):/.test(hostname);
        if (hostname === 'localhost' || isPrivateIpv6 || isPrivateIpv4Host(hostname)) {
            return { allowed: true, code: 'ok', reason: '允许本机/私有内网地址' };
        }
        return {
            allowed: false,
            code: 'public_url_blocked',
            reason: '安全拦截：仅允许 localhost 或内网 IP 地址；域名无法确认实际解析地址，请填写单位内网 IP'
        };
    }

    function matchSurveyReportKeywords(candidates, keywords) {
        const keywordList = parseSurveyKeywordsInput(keywords);
        const effectiveKeywords = (keywordList.length ? keywordList : Array.from(DEFAULT_SURVEY_KEYWORDS))
            .slice()
            .sort((left, right) => right.length - left.length);
        const normalizedCandidates = (Array.isArray(candidates) ? candidates : [])
            .map(item => {
                if (typeof item === 'string') {
                    return { source: 'unknown', text: item.trim() };
                }
                return {
                    source: String(item?.source || 'unknown'),
                    text: String(item?.text || '').trim()
                };
            })
            .filter(item => item.text.length > 0);
        const fileName = normalizedCandidates.find(item => item.source === 'file_item')?.text
            || normalizedCandidates[0]?.text
            || '未知文件';

        for (const candidate of normalizedCandidates) {
            const lowerText = candidate.text.toLowerCase();
            for (const keyword of effectiveKeywords) {
                if (lowerText.includes(keyword.toLowerCase())) {
                    return {
                        isSurveyReport: true,
                        matchedKeyword: keyword,
                        matchedSource: candidate.source,
                        matchedText: candidate.text,
                        fileName,
                        sources: normalizedCandidates
                    };
                }
            }
        }
        return {
            isSurveyReport: false,
            matchedKeyword: '',
            matchedSource: '',
            matchedText: '',
            fileName,
            sources: normalizedCandidates
        };
    }

    function collectCurrentDocumentNameSources() {
        const sources = [];
        const pushUnique = (source, text) => {
            const clean = String(text || '').replace(/\s+/g, ' ').trim();
            if (!clean) return;
            if (!sources.some(item => item.source === source && item.text === clean)) {
                sources.push({ source, text: clean });
            }
        };

        const processingFile = getCurrentProcessingFile();
        if (processingFile) {
            pushUnique('file_item', getFileItemName(processingFile));
        }

        const fileItems = Array.from(document.querySelectorAll(SELECTORS.fileListItem));
        const selectedFile = fileItems.find(file => isFileItemSelected(file));
        if (selectedFile) {
            pushUnique('file_item', getFileItemName(selectedFile));
        } else if (!processingFile) {
            const firstPending = fileItems.find(file => file.querySelector(SELECTORS.pendingStatus) && !isLocallySignedFile(file));
            if (firstPending) {
                pushUnique('file_item', getFileItemName(firstPending));
            }
        }

        const headingNodes = Array.from(document.querySelectorAll(SELECTORS.formMainTitle));
        headingNodes.forEach(node => {
            if (node.closest('[data-auto-sign-toolbar], [data-auto-sign-settings-panel], [data-auto-sign-survey-prompt], [data-auto-sign-ai-preview-panel], [data-auto-sign-ai-fallback-banner], [data-auto-sign-ledger-modal]')) {
                return;
            }
            if (isElementVisible(node)) {
                pushUnique('form_heading', node.textContent || '');
            }
        });

        pushUnique('document_title', document.title || '');
        return sources;
    }

    function detectSurveyReportDocument(keywordsOverride = null) {
        const keywords = keywordsOverride ? parseSurveyKeywordsInput(keywordsOverride) : getSurveyReportKeywords();
        const sources = collectCurrentDocumentNameSources();
        return matchSurveyReportKeywords(sources, keywords);
    }

    function getAiVisionCapabilityCache() {
        let raw = null;
        try { raw = GM_getValue && GM_getValue(AI_VISION_CAPABILITY_CACHE_KEY); } catch (e) {}
        if (!raw || typeof raw !== 'object') {
            try { raw = JSON.parse(localStorage.getItem(AI_VISION_CAPABILITY_CACHE_KEY) || 'null'); } catch (e) { raw = null; }
        }
        if (!raw || typeof raw !== 'object') return null;
        if (!Object.values(AI_VISION_CAPABILITY_STATUS).includes(raw.status)) return null;
        return {
            status: raw.status,
            reason: String(raw.reason || ''),
            checkedAt: Number(raw.checkedAt) || 0,
            configFingerprint: String(raw.configFingerprint || ''),
            model: String(raw.model || ''),
            latencyMs: Number.isFinite(Number(raw.latencyMs)) ? Number(raw.latencyMs) : null,
            sampleAnswer: String(raw.sampleAnswer || '')
        };
    }

    function setAiVisionCapabilityCache(entry) {
        if (!entry || typeof entry !== 'object') {
            try { GM_setValue && GM_setValue(AI_VISION_CAPABILITY_CACHE_KEY, null); } catch (e) {}
            localStorage.removeItem(AI_VISION_CAPABILITY_CACHE_KEY);
            return null;
        }
        const normalized = {
            status: Object.values(AI_VISION_CAPABILITY_STATUS).includes(entry.status)
                ? entry.status
                : AI_VISION_CAPABILITY_STATUS.UNCONFIGURED,
            reason: String(entry.reason || ''),
            checkedAt: Number(entry.checkedAt) || Date.now(),
            configFingerprint: String(entry.configFingerprint || ''),
            model: String(entry.model || ''),
            latencyMs: Number.isFinite(Number(entry.latencyMs)) ? Math.round(Number(entry.latencyMs)) : null,
            sampleAnswer: String(entry.sampleAnswer || '').slice(0, 200)
        };
        writeDualStorageValue(AI_VISION_CAPABILITY_CACHE_KEY, normalized);
        return normalized;
    }

    function getEffectiveAiVisionCapability(configOverride = null) {
        const config = configOverride || getAiVisionConfig();
        if (!config.baseUrl) {
            return {
                status: AI_VISION_CAPABILITY_STATUS.UNCONFIGURED,
                reason: '尚未配置内网 Base URL，请在设置页填写后点击「测试连接 / 检测视觉能力」',
                checkedAt: 0,
                model: config.model,
                latencyMs: null,
                sampleAnswer: '',
                stale: false
            };
        }
        const urlCheck = isAllowedIntranetVisionUrl(config.baseUrl);
        if (!urlCheck.allowed) {
            return {
                status: AI_VISION_CAPABILITY_STATUS.UNAVAILABLE,
                reason: urlCheck.reason,
                checkedAt: 0,
                model: config.model,
                latencyMs: null,
                sampleAnswer: '',
                stale: false
            };
        }
        const cache = getAiVisionCapabilityCache();
        const currentFingerprint = computeAiConfigFingerprint(config);
        if (!cache) {
            return {
                status: AI_VISION_CAPABILITY_STATUS.UNCONFIGURED,
                reason: '已填写内网配置，尚未检测视觉能力，请点击「测试连接 / 检测视觉能力」',
                checkedAt: 0,
                model: config.model,
                latencyMs: null,
                sampleAnswer: '',
                stale: false
            };
        }
        if (cache.configFingerprint !== currentFingerprint) {
            return {
                status: AI_VISION_CAPABILITY_STATUS.UNCONFIGURED,
                reason: '模型地址、模型名或 API Key 已变更，原检测缓存已失效，请重新检测视觉能力',
                checkedAt: cache.checkedAt,
                model: config.model,
                latencyMs: null,
                sampleAnswer: '',
                stale: true
            };
        }
        return { ...cache, stale: false };
    }

    function getCapabilityStatusDisplay(capability) {
        const cap = capability || getEffectiveAiVisionCapability();
        if (cap.status === AI_VISION_CAPABILITY_STATUS.AVAILABLE && !cap.stale) {
            return { state: 'available', wellClass: 'as-well as-well--success', label: '可用', bg: '#eefaf2', border: '#7ad99c', color: '#166534' };
        }
        if (cap.status === AI_VISION_CAPABILITY_STATUS.UNAVAILABLE) {
            return { state: 'unavailable', wellClass: 'as-well as-well--danger', label: '不可用', bg: '#fef2f2', border: '#e57373', color: '#991b1b' };
        }
        return { state: 'unconfigured', wellClass: 'as-well', label: '未配置', bg: '#f4f6fa', border: '#cbd5e1', color: '#334155' };
    }

    function createVisionProbeImageDataUrl() {
        const canvas = document.createElement('canvas');
        canvas.width = 240;
        canvas.height = 120;
        const ctx = canvas.getContext('2d');
        if (!ctx) return '';
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.strokeStyle = '#cbd5e1';
        ctx.lineWidth = 2;
        ctx.strokeRect(4, 4, canvas.width - 8, canvas.height - 8);
        // 左侧红色圆环印章图形
        ctx.strokeStyle = '#dc2626';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(54, 60, 28, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = '#dc2626';
        ctx.font = 'bold 22px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('章', 54, 61);
        // 右侧清晰验证码文本
        ctx.fillStyle = '#111827';
        ctx.font = 'bold 22px monospace';
        ctx.textAlign = 'left';
        ctx.fillText(AI_VISION_PROBE_CODE, 96, 52);
        ctx.fillStyle = '#16a34a';
        ctx.fillRect(96, 72, 24, 18);
        ctx.fillStyle = '#475569';
        ctx.font = '12px sans-serif';
        ctx.fillText('VISION PROBE', 128, 82);
        return canvas.toDataURL('image/png');
    }

    function extractJsonObjectFromText(rawText) {
        const text = String(rawText || '').trim();
        if (!text) return null;
        try {
            const direct = JSON.parse(text);
            if (direct && typeof direct === 'object') return direct;
        } catch (e) {}
        const fencedMatch = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
        if (fencedMatch && fencedMatch[1]) {
            try {
                const fenced = JSON.parse(fencedMatch[1].trim());
                if (fenced && typeof fenced === 'object') return fenced;
            } catch (e) {}
        }
        let depth = 0;
        let startIdx = -1;
        let inString = false;
        let escaped = false;
        for (let i = 0; i < text.length; i += 1) {
            const ch = text[i];
            if (inString) {
                if (escaped) {
                    escaped = false;
                } else if (ch === '\\') {
                    escaped = true;
                } else if (ch === '"') {
                    inString = false;
                }
                continue;
            }
            if (ch === '"') {
                inString = true;
            } else if (ch === '{') {
                if (depth === 0) startIdx = i;
                depth += 1;
            } else if (ch === '}') {
                depth -= 1;
                if (depth === 0 && startIdx !== -1) {
                    const candidate = text.slice(startIdx, i + 1);
                    try {
                        const parsed = JSON.parse(candidate);
                        if (parsed && typeof parsed === 'object') return parsed;
                    } catch (e) {}
                    startIdx = -1;
                }
            }
        }
        return null;
    }

    function evaluateVisionProbeResponse(rawContent) {
        const content = String(rawContent || '').trim();
        if (!content) {
            return { available: false, reason: '模型返回空内容，无法确认视觉能力', sampleAnswer: '' };
        }
        const refusalPattern = /(无法查看图片|不能查看图片|不支持图片|不支持图像|不支持多模态|cannot see (the )?image|unable to view image|text-only|don't have vision|do not support image)/i;
        if (refusalPattern.test(content)) {
            return { available: false, reason: '模型回复明确表示不支持图像识别（纯文本模型）', sampleAnswer: content.slice(0, 160) };
        }
        const parsed = extractJsonObjectFromText(content);
        const upperAll = content.toUpperCase();
        const codeField = String(parsed?.code || parsed?.text || parsed?.recognized_text || '').toUpperCase();
        const matchedCode = upperAll.includes(AI_VISION_PROBE_CODE)
            || codeField.includes(AI_VISION_PROBE_CODE)
            || ((upperAll.includes('SIGN') || codeField.includes('SIGN')) && (upperAll.includes('41') || codeField.includes('41')));
        const confirmedVisual = parsed?.vision_ok === true
            || parsed?.has_red_circle === true
            || /(红|圆|章|red|circle)/i.test(content);

        if (parsed?.vision_ok === false) {
            return {
                available: false,
                reason: `模型主动报告不具备视觉识别能力：${String(parsed?.reason || content).slice(0, 120)}`,
                sampleAnswer: content.slice(0, 160)
            };
        }
        if (matchedCode && confirmedVisual) {
            return {
                available: true,
                reason: `视觉能力可用：成功识别测试截图验证码（${AI_VISION_PROBE_CODE}）与红色印章图形`,
                sampleAnswer: content.slice(0, 160)
            };
        }
        if (matchedCode) {
            return {
                available: true,
                reason: `视觉能力可用：成功识别测试截图验证码（${AI_VISION_PROBE_CODE}）`,
                sampleAnswer: content.slice(0, 160)
            };
        }
        return {
            available: false,
            reason: '接口连通但未能识别测试截图中的验证码「SIGN-OK-41」，判定当前模型不具备可靠视觉能力',
            sampleAnswer: content.slice(0, 160)
        };
    }

    function extractAssistantMessageText(responsePayload) {
        const message = responsePayload?.choices?.[0]?.message;
        if (!message) return '';
        if (typeof message.content === 'string') return message.content;
        if (Array.isArray(message.content)) {
            return message.content
                .map(part => (typeof part === 'string' ? part : String(part?.text || '')))
                .join('\n');
        }
        return '';
    }

    let activeSurveyCancelContext = null;

    function nowPerfMs() {
        return (typeof performance !== 'undefined' && typeof performance.now === 'function') ? performance.now() : Date.now();
    }

    function sendAiVisionChatCompletion(config, messages, timeoutMs = DEFAULT_AI_VISION_TIMEOUT_MS, cancelContext = null) {
        const cfg = config || getAiVisionConfig();
        const urlCheck = isAllowedIntranetVisionUrl(cfg.baseUrl);
        if (!urlCheck.allowed) {
            return Promise.resolve({ ok: false, errorCode: urlCheck.code, reason: urlCheck.reason, status: 0, latencyMs: 0 });
        }
        if (cancelContext?.cancelled) {
            return Promise.resolve({ ok: false, cancelled: true, errorCode: 'cancelled', reason: '用户已取消本次 AI 定位', status: 0, latencyMs: 0 });
        }
        if (typeof GM_xmlhttpRequest === 'function' && (typeof GM_info === 'undefined'
            || GM_info.scriptHandler !== 'Tampermonkey' || !(Number.parseInt(GM_info.version, 10) >= 5))) {
            return Promise.resolve({ ok: false, errorCode: 'unsupported_script_manager', reason: '安全拦截：AI 视觉请求要求 Tampermonkey 5 或更新版本，以支持禁止重定向', status: 0, latencyMs: 0 });
        }
        const endpoint = buildAiChatCompletionsUrl(cfg.baseUrl);
        const headers = { 'Content-Type': 'application/json' };
        if (cfg.apiKey) {
            headers.Authorization = `Bearer ${cfg.apiKey}`;
        }
        const payload = JSON.stringify({
            model: cfg.model || DEFAULT_AI_VISION_MODEL,
            temperature: 0,
            max_tokens: 512,
            messages
        });
        const startedPerf = nowPerfMs();
        const getElapsed = () => Math.round((nowPerfMs() - startedPerf) * 100) / 100;

        const mapHttpFailure = status => {
            if (status === 401 || status === 403) {
                return { ok: false, errorCode: 'auth_failed', status, reason: `鉴权失败（HTTP ${status}），请检查 API Key 是否正确` };
            }
            if (status === 404) {
                return { ok: false, errorCode: 'not_found', status, reason: '接口地址或模型名不存在（HTTP 404），请核对 Base URL 与模型名' };
            }
            if (status === 400 || status === 422) {
                return { ok: false, errorCode: 'multimodal_unsupported', status, reason: `模型接口拒绝多模态请求（HTTP ${status}），可能不支持图像输入或参数不兼容` };
            }
            if (status >= 500) {
                return { ok: false, errorCode: 'server_error', status, reason: `内网模型服务异常（HTTP ${status}）` };
            }
            return { ok: false, errorCode: 'http_error', status, reason: `请求失败（HTTP ${status}）` };
        };

        return new Promise(resolve => {
            let settled = false;
            let abortRequest = () => {};
            let timer = null;
            const finish = res => {
                if (settled) return;
                settled = true;
                clearTimeout(timer);
                if (cancelContext && Array.isArray(cancelContext.abortFns)) {
                    const index = cancelContext.abortFns.indexOf(cancel);
                    if (index !== -1) cancelContext.abortFns.splice(index, 1);
                }
                resolve(res);
            };
            const cancel = () => {
                if (settled) return;
                finish({ ok: false, cancelled: true, errorCode: 'cancelled', status: 0, latencyMs: getElapsed(), reason: '用户已取消本次 AI 定位' });
                try { abortRequest(); } catch (e) {}
            };
            const timeout = () => {
                if (settled) return;
                finish({ ok: false, errorCode: 'timeout', status: 0, latencyMs: getElapsed(), reason: `单页视觉请求超时（超过 ${Math.round(timeoutMs / 1000)} 秒）` });
                try { abortRequest(); } catch (e) {}
            };
            const networkError = () => {
                if (cancelContext?.cancelled) {
                    cancel();
                    return;
                }
                finish({ ok: false, errorCode: 'network_error', status: 0, latencyMs: getElapsed(), reason: '无法连接到内网视觉模型服务（网络、跨域或重定向被拦截）' });
            };
            const handleResponse = (status, text, finalUrl) => {
                if (settled) return;
                if (cancelContext?.cancelled) {
                    cancel();
                    return;
                }
                if (finalUrl && new URL(finalUrl).href !== new URL(endpoint).href) {
                    finish({ ok: false, errorCode: 'redirect_blocked', status, latencyMs: getElapsed(), reason: '安全拦截：模型接口地址发生重定向，请填写最终内网接口地址' });
                    return;
                }
                if (status < 200 || status >= 300) {
                    finish({ ...mapHttpFailure(status), latencyMs: getElapsed() });
                    return;
                }
                try {
                    const data = JSON.parse(text || '{}');
                    const content = extractAssistantMessageText(data);
                    finish({
                        ok: true,
                        status,
                        latencyMs: getElapsed(),
                        content: cfg.apiKey ? content.split(cfg.apiKey).join('[已隐藏密钥]') : content
                    });
                } catch (parseError) {
                    finish({ ok: false, errorCode: 'invalid_json', status, latencyMs: getElapsed(), reason: '模型接口返回内容不是合法 JSON' });
                }
            };
            timer = setTimeout(timeout, timeoutMs);
            if (cancelContext && Array.isArray(cancelContext.abortFns)) {
                cancelContext.abortFns.push(cancel);
            }
            try {
                if (typeof GM_xmlhttpRequest === 'function') {
                    const reqHandle = GM_xmlhttpRequest({
                        method: 'POST',
                        url: endpoint,
                        headers,
                        data: payload,
                        redirect: 'error',
                        anonymous: true,
                        timeout: timeoutMs,
                        onload: response => {
                            try { handleResponse(response.status, response.responseText, response.finalUrl); } catch (error) { networkError(); }
                        },
                        ontimeout: timeout,
                        onabort: cancel,
                        onerror: networkError
                    });
                    abortRequest = () => { if (reqHandle && typeof reqHandle.abort === 'function') reqHandle.abort(); };
                    return;
                }
                const controller = typeof AbortController === 'function' ? new AbortController() : null;
                abortRequest = () => { if (controller) controller.abort(); };
                fetch(endpoint, {
                    method: 'POST',
                    headers,
                    body: payload,
                    credentials: 'omit',
                    redirect: 'error',
                    referrerPolicy: 'no-referrer',
                    signal: controller ? controller.signal : undefined
                })
                    .then(async response => {
                        if (settled) return;
                        handleResponse(response.status, await response.text(), response.url);
                    })
                    .catch(networkError);
            } catch (error) {
                networkError();
            }
        });
    }

    async function testAiVisionCapability(configOverride = null) {
        const config = configOverride ? { ...getAiVisionConfig(), ...configOverride } : getAiVisionConfig();
        const configFingerprint = computeAiConfigFingerprint(config);
        const urlCheck = isAllowedIntranetVisionUrl(config.baseUrl);
        if (!urlCheck.allowed) {
            const result = setAiVisionCapabilityCache({
                status: urlCheck.code === 'missing_base_url'
                    ? AI_VISION_CAPABILITY_STATUS.UNCONFIGURED
                    : AI_VISION_CAPABILITY_STATUS.UNAVAILABLE,
                reason: urlCheck.reason,
                checkedAt: Date.now(),
                configFingerprint,
                model: config.model,
                latencyMs: null,
                sampleAnswer: ''
            });
            addAutoSignEvent('ai_vision_capability_test', { status: result.status, code: urlCheck.code, model: config.model }, 'warn');
            return result;
        }

        const probeImageDataUrl = createVisionProbeImageDataUrl();
        if (!probeImageDataUrl) {
            const result = setAiVisionCapabilityCache({
                status: AI_VISION_CAPABILITY_STATUS.UNAVAILABLE,
                reason: '浏览器无法渲染视觉自检测试图（Canvas 不可用）',
                checkedAt: Date.now(),
                configFingerprint,
                model: config.model,
                latencyMs: null,
                sampleAnswer: ''
            });
            return result;
        }

        const messages = [
            {
                role: 'user',
                content: [
                    {
                        type: 'text',
                        text: `这是一张视觉能力自检截图。请识别图中的英文字母数字验证码以及左侧红色圆形图形，仅输出严格 JSON：{"vision_ok": true, "code": "识别出的验证码", "has_red_circle": true}`
                    },
                    {
                        type: 'image_url',
                        image_url: { url: probeImageDataUrl }
                    }
                ]
            }
        ];

        const response = await sendAiVisionChatCompletion(config, messages, Math.min(config.timeoutMs, 15000));
        if (!response.ok) {
            const result = setAiVisionCapabilityCache({
                status: AI_VISION_CAPABILITY_STATUS.UNAVAILABLE,
                reason: response.reason,
                checkedAt: Date.now(),
                configFingerprint,
                model: config.model,
                latencyMs: response.latencyMs,
                sampleAnswer: ''
            });
            addAutoSignEvent('ai_vision_capability_test', {
                status: result.status,
                errorCode: response.errorCode,
                model: config.model,
                latencyMs: response.latencyMs
            }, 'warn');
            return result;
        }

        const evaluation = evaluateVisionProbeResponse(response.content);
        const result = setAiVisionCapabilityCache({
            status: evaluation.available ? AI_VISION_CAPABILITY_STATUS.AVAILABLE : AI_VISION_CAPABILITY_STATUS.UNAVAILABLE,
            reason: evaluation.reason,
            checkedAt: Date.now(),
            configFingerprint,
            model: config.model,
            latencyMs: response.latencyMs,
            sampleAnswer: evaluation.sampleAnswer
        });
        addAutoSignEvent('ai_vision_capability_test', {
            status: result.status,
            model: config.model,
            latencyMs: response.latencyMs
        }, evaluation.available ? 'info' : 'warn');
        return result;
    }

    function canInvokeSurveyAiVision({ detection, userChoice, capability, config }) {
        if (!detection || !detection.isSurveyReport) {
            return { allowed: false, reasonCode: 'not_survey_report', reason: '当前文件未命中勘察报告关键词，维持原签章流程' };
        }
        if (userChoice !== SURVEY_PROMPT_CHOICES.AI) {
            return { allowed: false, reasonCode: 'user_not_selected_ai', reason: '用户未选择 AI 视觉定位' };
        }
        const effectiveConfig = config || getAiVisionConfig();
        const urlCheck = isAllowedIntranetVisionUrl(effectiveConfig.baseUrl);
        if (!urlCheck.allowed) {
            return { allowed: false, reasonCode: urlCheck.code, reason: urlCheck.reason };
        }
        const effectiveCapability = capability || getEffectiveAiVisionCapability(effectiveConfig);
        if (effectiveCapability.status !== AI_VISION_CAPABILITY_STATUS.AVAILABLE || effectiveCapability.stale) {
            return {
                allowed: false,
                reasonCode: 'vision_capability_unavailable',
                reason: effectiveCapability.reason || '视觉能力尚未确认可用，请先在设置页执行「测试连接 / 检测视觉能力」'
            };
        }
        return { allowed: true, reasonCode: 'allowed', reason: '满足勘察报告 AI 视觉定位三项前置条件' };
    }

    function getSurveyCandidatePages() {
        const boxes = getSignaturePageBoxes();
        if (!boxes.length) {
            const fallbackCanvas = document.querySelector(SELECTORS.signatureCanvas);
            if (!fallbackCanvas) return [];
            const fallbackBox = fallbackCanvas.closest(SELECTORS.signatureCanvasBox) || fallbackCanvas.parentElement || document.body;
            return [{ canvasBox: fallbackBox, canvas: fallbackCanvas, pageNumber: 1, totalPages: 1 }];
        }
        return boxes
            .map((canvasBox, index) => ({
                canvasBox,
                canvas: canvasBox.querySelector(SELECTORS.signatureCanvas),
                pageNumber: index + 1,
                totalPages: boxes.length
            }));
    }

    function buildSurveyPageScanOrder(pages, visiblePageNumber = 1) {
        if (!Array.isArray(pages) || !pages.length) return [];
        const sorted = pages.slice().sort((left, right) => left.pageNumber - right.pageNumber);
        return [
            ...sorted.filter(page => page.pageNumber >= visiblePageNumber),
            ...sorted.filter(page => page.pageNumber < visiblePageNumber)
        ];
    }

    function pickSurveyTargetPageBox() {
        const pages = getSurveyCandidatePages();
        if (!pages.length) return null;
        let bestPage = pages[0];
        let bestVisibleArea = -1;
        const viewportHeight = window.innerHeight || 900;
        pages.forEach(page => {
            const rect = page.canvasBox.getBoundingClientRect();
            const visibleTop = Math.max(0, rect.top);
            const visibleBottom = Math.min(viewportHeight, rect.bottom);
            const visibleHeight = Math.max(0, visibleBottom - visibleTop);
            const visibleArea = visibleHeight * Math.max(0, rect.width);
            if (visibleArea > bestVisibleArea) {
                bestVisibleArea = visibleArea;
                bestPage = page;
            }
        });
        return bestPage;
    }

    function captureFormRegionScreenshot(targetCanvas, targetCanvasBox, pageNumber = 1, totalPages = 1, options = {}) {
        const renderStart = nowPerfMs();
        if (!targetCanvas || !targetCanvas.width || !targetCanvas.height) {
            return { ok: false, reasonCode: 'missing_canvas', reason: '未找到可用的表单签章画布', tRenderMs: 0 };
        }
        const cssRect = targetCanvas.getBoundingClientRect();
        if (cssRect.width <= 0 || cssRect.height <= 0) {
            return { ok: false, reasonCode: 'hidden_canvas', reason: '签章画布当前不可见，无法截取区域图像', tRenderMs: 0 };
        }
        const dprX = targetCanvas.width / cssRect.width;
        const dprY = targetCanvas.height / cssRect.height;
        const effectiveDpr = Math.max(dprX, dprY, window.devicePixelRatio || 1);
        const preset = getCaptureQualityPreset(options.captureQuality || getAiVisionConfig().captureQuality);
        const maxSide = Number(options.maxSide) > 0 ? Number(options.maxSide) : preset.maxSide;
        const nativeMax = Math.max(targetCanvas.width, targetCanvas.height);
        const scale = preset.value === 'high' && nativeMax < maxSide
            ? (maxSide / nativeMax)
            : Math.min(1, maxSide / nativeMax);
        const outputWidth = Math.max(1, Math.round(targetCanvas.width * scale));
        const outputHeight = Math.max(1, Math.round(targetCanvas.height * scale));

        const offscreen = document.createElement('canvas');
        offscreen.width = outputWidth;
        offscreen.height = outputHeight;
        const ctx = offscreen.getContext('2d');
        if (!ctx) {
            return { ok: false, reasonCode: 'no_2d_context', reason: '浏览器无法初始化离屏绘图上下文' };
        }

        const existingOverlays = [];
        try {
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, outputWidth, outputHeight);
            ctx.imageSmoothingEnabled = true;
            ctx.imageSmoothingQuality = 'high';
            ctx.drawImage(targetCanvas, 0, 0, outputWidth, outputHeight);

            const overlayScope = targetCanvasBox || targetCanvas.parentElement || document;
            const overlays = Array.from(overlayScope.querySelectorAll(SELECTORS.signatureOverlay)).filter(el => {
                return isElementVisible(el) && !el.hasAttribute('data-auto-sign-ai-preview-overlay');
            });

            overlays.forEach(overlay => {
                const oRect = overlay.getBoundingClientRect();
                const leftRatio = (oRect.left - cssRect.left) / cssRect.width;
                const topRatio = (oRect.top - cssRect.top) / cssRect.height;
                const widthRatio = oRect.width / cssRect.width;
                const heightRatio = oRect.height / cssRect.height;
                if (widthRatio <= 0 || heightRatio <= 0) return;
                existingOverlays.push({
                    leftRatio,
                    topRatio,
                    widthRatio,
                    heightRatio,
                    centerX: leftRatio + widthRatio / 2,
                    centerY: topRatio + heightRatio / 2,
                    text: (overlay.textContent || '').trim().slice(0, 40)
                });

                const drawX = leftRatio * outputWidth;
                const drawY = topRatio * outputHeight;
                const drawW = widthRatio * outputWidth;
                const drawH = heightRatio * outputHeight;
                const img = overlay.querySelector('img');
                let drewImage = false;
                if (img && img.complete && img.naturalWidth > 0) {
                    try {
                        ctx.drawImage(img, drawX, drawY, drawW, drawH);
                        drewImage = true;
                    } catch (e) {}
                }
                if (!drewImage) {
                    const style = window.getComputedStyle(overlay);
                    const isCircular = String(style.borderRadius || '').includes('50%') || Math.abs(drawW - drawH) < 12;
                    ctx.save();
                    ctx.strokeStyle = '#dc2626';
                    ctx.lineWidth = Math.max(2, Math.round(outputWidth / 320));
                    ctx.fillStyle = 'rgba(220, 38, 38, 0.14)';
                    if (isCircular) {
                        const r = Math.min(drawW, drawH) / 2;
                        ctx.beginPath();
                        ctx.arc(drawX + drawW / 2, drawY + drawH / 2, Math.max(4, r), 0, Math.PI * 2);
                        ctx.fill();
                        ctx.stroke();
                    } else {
                        ctx.fillRect(drawX, drawY, drawW, drawH);
                        ctx.strokeRect(drawX, drawY, drawW, drawH);
                    }
                    ctx.restore();
                }
            });

            const dataUrl = offscreen.toDataURL('image/png');
            const tRenderMs = Math.round((nowPerfMs() - renderStart) * 100) / 100;
            const imageBytes = Math.round((dataUrl.length - 'data:image/png;base64,'.length) * 0.75);
            return {
                ok: true,
                dataUrl,
                imageWidth: outputWidth,
                imageHeight: outputHeight,
                imageBytes,
                tRenderMs,
                captureQuality: preset.value,
                maxSide,
                cssRect: { left: cssRect.left, top: cssRect.top, width: cssRect.width, height: cssRect.height },
                dpr: Math.round(effectiveDpr * 100) / 100,
                pageNumber,
                totalPages,
                existingOverlays
            };
        } catch (error) {
            return {
                ok: false,
                reasonCode: 'canvas_tainted',
                reason: `表单画布截图导出失败（可能受跨域限制）：${error?.message || 'SecurityError'}`,
                tRenderMs: Math.round((nowPerfMs() - renderStart) * 100) / 100
            };
        }
    }

    async function preRenderSurveyPageScreenshots(scanOrder, captureQuality, cancelContext = null) {
        const startedAt = nowPerfMs();
        const captures = await Promise.all(scanOrder.map(page => new Promise(resolve => {
            setTimeout(() => {
                if (cancelContext?.cancelled) {
                    resolve({ page, capture: { ok: false, reasonCode: 'cancelled', reason: '用户已取消本次 AI 定位' } });
                    return;
                }
                try {
                    const capture = captureFormRegionScreenshot(page.canvas, page.canvasBox, page.pageNumber, page.totalPages, { captureQuality });
                    resolve({ page, capture });
                } catch (error) {
                    resolve({ page, capture: { ok: false, reasonCode: 'capture_failed', reason: '页面截图失败，请使用手动或原位置模板' } });
                }
            }, 0);
        })));
        return {
            captures,
            totalPreRenderMs: Math.round((nowPerfMs() - startedAt) * 100) / 100
        };
    }

    function collectPageTextContext(detection, targetCanvasBox) {
        const config = getAiVisionConfig();
        const moduleEl = document.querySelector(SELECTORS.signatureModule);
        const moduleText = [
            moduleEl?.textContent,
            moduleEl?.getAttribute('title'),
            moduleEl?.querySelector('img')?.getAttribute('alt')
        ]
            .map(item => String(item || '').replace(/\s+/g, ' ').trim())
            .filter(Boolean)
            .join(' / ');

        const headingTexts = (detection?.sources || [])
            .map(item => `[${item.source}] ${item.text}`)
            .slice(0, 6);

        const nearbyTexts = [];
        const scope = targetCanvasBox?.parentElement || document.body;
        if (scope) {
            const textNodes = Array.from(scope.querySelectorAll('.form-meta, .sign-hint, .seal-info, [data-page-text-context], h1, h2, h3, caption, th, td, label'));
            for (const node of textNodes) {
                if (node.closest('[data-auto-sign-toolbar], [data-auto-sign-settings-panel], [data-auto-sign-survey-prompt], [data-auto-sign-ai-preview-panel], [data-auto-sign-ai-fallback-banner], [data-auto-sign-ledger-modal]')) {
                    continue;
                }
                const txt = String(node.textContent || '').replace(/\s+/g, ' ').trim();
                if (txt && txt.length <= 120 && !nearbyTexts.includes(txt)) {
                    nearbyTexts.push(txt);
                }
                if (nearbyTexts.join(' | ').length >= 360) break;
            }
        }

        return {
            fileName: detection?.fileName || '勘察报告',
            matchedKeyword: detection?.matchedKeyword || '',
            signingRole: config.signingRole || DEFAULT_AI_VISION_SIGNING_ROLE,
            slotTypePref: config.slotTypePref || DEFAULT_AI_VISION_SLOT_TYPE_PREF,
            stampName: moduleText || '当前电子签章/执业印章',
            stampSlotHint: config.stampHint || '',
            headings: headingTexts,
            pageSnippet: nearbyTexts.join(' | ').slice(0, 400)
        };
    }

    function buildSurveyVisionLocatePrompt(context, pageNumber = 1, totalPages = 1) {
        const roleProfile = getSigningRoleProfile(context.signingRole);
        const slotPrefDesc = context.slotTypePref === AI_VISION_SLOT_TYPES.SEAL
            ? '优先定位单位公章/执业印章位（type="seal"）'
            : context.slotTypePref === AI_VISION_SLOT_TYPES.SIGNATURE
                ? '优先定位个人手写签名位（type="signature"）'
                : '根据当前印章形态与表格栏位语义自动区分：个人签字栏输出 type="signature"，单位盖章/公章栏输出 type="seal"';
        const scaleNote = context.imageWidth && context.imageHeight
            ? `输入图像实际渲染分辨率（缩放基准）：${context.imageWidth} × ${context.imageHeight} 像素`
            : '输入图像已按原始纵横比高清晰度渲染';

        return [
            {
                role: 'system',
                content: [
                    '你是工程文档纯视觉版面定位专家。请直接观察渲染后的表单图像，理解表格框线、单元格边界、行列标签与对应空白区的视觉归属关系，绝不使用机械文字坐标偏移猜点。',
                    '核心判定标准是「当前签署角色的语义匹配 + 版面归属」，而非简单字符串命中：',
                    '1) 必须以传入的「当前签署角色」为前提，仅返回属于该角色的空白签署/盖章格中心坐标；若同一页同时存在甲方（建设单位/委托单位）与设计方/勘察方/监理方的签署栏，必须严格区分并只返回当前角色的那一处，绝不能误签在对方栏位。',
                    '2) 必须区分手写签名位（type="signature"，如「勘察设计人员」「设计人签字」「设计单位负责人」）与单位公章/盖章位（type="seal"，如「设计单位（盖章）」「设计单位章」）。',
                    '3) 需兼容多页勘察报告、跨页表格（本页可能只有封面或他方栏位，目标签字栏在下一页）、扫描件轻微倾斜或模糊、以及各类字段名变体。',
                    '4) 若当前页找不到与当前签署角色匹配的签署区，必须明确返回 status="not_found"，严禁退而求其次返回任意其他角色位置。',
                    '5) 若坐标无法落在表格有效空白单元格内、会压盖文字/关键字段、或目标格内已有印章/手写签字，必须如实标注（in_table_cell=false / occludes_key_field=true / existing_stamp_detected=true）并给出低置信度。',
                    '只输出严格 JSON，不要输出多余解释文本。'
                ].join('\n')
            },
            {
                role: 'user',
                content: [
                    {
                        type: 'text',
                        text: [
                            `【当前签署角色】：${roleProfile.role}`,
                            `【角色归属语义规则】：${roleProfile.guidance}`,
                            `【本角色常见语义变体参考】：${roleProfile.positiveExamples.join(' / ')}`,
                            `【严格排除的非本角色栏位】：${roleProfile.forbiddenKeywords.join(' / ')}`,
                            `【落章类型指引】：${slotPrefDesc}`,
                            `【文件名称】：${context.fileName}`,
                            `【当前页码】：第 ${pageNumber} / ${totalPages} 页${totalPages > 1 ? '（多页文档，表格可能跨页，本页若无当前角色签署区请直接返回 not_found）' : ''}`,
                            `【待盖章控件信息】：${context.stampName}`,
                            context.stampSlotHint ? `【用户补充栏位说明】：${context.stampSlotHint}` : '',
                            `【图像尺寸与坐标基准】：${scaleNote}`,
                            context.headings?.length ? `【表单标题参考】：${context.headings.join('；')}` : '',
                            context.pageSnippet ? `【页面上下文参考】：${context.pageSnippet}` : '',
                            '请直接基于图像版面结构返回严格 JSON：',
                            `找到匹配栏位时输出：{"status": "found", "role": "${roleProfile.role}", "type": "seal", "x": 0.72, "y": 0.64, "coord_space": "normalized_0_1", "scale_base": {"width": ${context.imageWidth || 1280}, "height": ${context.imageHeight || 1560}}, "target_slot": "命中的栏位标签", "basis": "例如：位于表格第3行右侧空白单元格中心，左侧标签为「设计单位（盖章）」，已排除同页建设单位/甲方栏位", "confidence": 0.93, "in_table_cell": true, "occludes_key_field": false, "existing_stamp_detected": false}`,
                            `本页未找到匹配「${roleProfile.role}」角色的签署区时输出：{"status": "not_found", "role": "${roleProfile.role}", "type": null, "target_slot": "", "basis": "说明本页实际包含哪些栏位以及为何无当前角色匹配区", "confidence": 0}`,
                            '坐标说明：推荐以整张输入图像左上角为 (0,0)、右下角为 (1,1) 的归一化相对坐标（coord_space="normalized_0_1"）；若输出像素坐标（coord_space="pixel"），必须填写准确的 scale_base（width/height）作为换算基准。'
                        ].filter(Boolean).join('\n')
                    },
                    {
                        type: 'image_url',
                        image_url: { url: context.imageDataUrl }
                    }
                ]
            }
        ];
    }

    function normalizeCoordinatePair(rawX, rawY, coordSpace, imageWidth, imageHeight, scaleBase = null) {
        const x = Number(rawX);
        const y = Number(rawY);
        if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
        const baseW = Number(scaleBase?.width || scaleBase?.w) > 0 ? Number(scaleBase.width || scaleBase.w) : Number(imageWidth);
        const baseH = Number(scaleBase?.height || scaleBase?.h) > 0 ? Number(scaleBase.height || scaleBase.h) : Number(imageHeight);
        const space = String(coordSpace || '').toLowerCase();
        if (space.includes('1000')) {
            return { xNorm: x / 1000, yNorm: y / 1000, resolvedSpace: 'normalized_0_1000', scaleBase: { width: 1000, height: 1000 } };
        }
        if (space.includes('pixel') || space.includes('px')) {
            if (!baseW || !baseH) return null;
            return { xNorm: x / baseW, yNorm: y / baseH, resolvedSpace: 'pixel', scaleBase: { width: baseW, height: baseH } };
        }
        if (x >= 0 && x <= 1 && y >= 0 && y <= 1) {
            return { xNorm: x, yNorm: y, resolvedSpace: 'normalized_0_1', scaleBase: { width: baseW || 1, height: baseH || 1 } };
        }
        if (x > 1 || y > 1) {
            if (x <= 100 && y <= 100 && space.includes('percent')) {
                return { xNorm: x / 100, yNorm: y / 100, resolvedSpace: 'percent_0_100', scaleBase: { width: 100, height: 100 } };
            }
            if (baseW && baseH && x <= baseW && y <= baseH && (scaleBase || x > 1000 || y > 1000)) {
                return { xNorm: x / baseW, yNorm: y / baseH, resolvedSpace: 'pixel', scaleBase: { width: baseW, height: baseH } };
            }
            if (x <= 1000 && y <= 1000) {
                return { xNorm: x / 1000, yNorm: y / 1000, resolvedSpace: 'normalized_0_1000', scaleBase: { width: 1000, height: 1000 } };
            }
            if (baseW && baseH && x <= baseW && y <= baseH) {
                return { xNorm: x / baseW, yNorm: y / baseH, resolvedSpace: 'pixel', scaleBase: { width: baseW, height: baseH } };
            }
        }
        return null;
    }

    function normalizeVisionSlotType(rawType, targetSlot = '') {
        const t = String(rawType || '').trim().toLowerCase();
        if (['seal', 'stamp', 'company_seal', '公章', '盖章', '印章'].includes(t)) {
            return AI_VISION_SLOT_TYPES.SEAL;
        }
        if (['signature', 'sign', 'handwriting', 'handwritten', '签名', '签字', '手写签名'].includes(t)) {
            return AI_VISION_SLOT_TYPES.SIGNATURE;
        }
        const slot = String(targetSlot || '');
        if (/(盖章|公章|单位章|执业章)/.test(slot) && !/(签字|签名|人员)/.test(slot)) {
            return AI_VISION_SLOT_TYPES.SEAL;
        }
        if (/(签字|签名|人员|设计人|负责人)/.test(slot)) {
            return AI_VISION_SLOT_TYPES.SIGNATURE;
        }
        return null;
    }

    function parseVisionLocateResponse(rawContent, imageWidth = 1000, imageHeight = 1400) {
        const obj = typeof rawContent === 'object' && rawContent !== null
            ? rawContent
            : extractJsonObjectFromText(rawContent);
        if (!obj || typeof obj !== 'object') {
            return { ok: false, errorCode: 'unparseable_response', reason: '模型返回内容无法解析为合法 JSON 定位结果' };
        }

        const rawStatus = String(obj.status || '').trim().toLowerCase();
        const isNotFound = rawStatus === 'not_found'
            || rawStatus === 'notfound'
            || rawStatus === 'none'
            || obj.found === false
            || obj.not_found === true;
        const basisText = String(obj.basis || obj.evidence || obj.reason || obj.explanation || '').trim();
        if (isNotFound) {
            return {
                ok: true,
                status: 'not_found',
                role: String(obj.role || '').trim(),
                slotType: null,
                xNorm: null,
                yNorm: null,
                resolvedSpace: null,
                scaleBase: { width: imageWidth, height: imageHeight },
                confidence: 0,
                basis: basisText || '当前页未找到与当前签署角色匹配的签署栏位',
                reason: basisText || '当前页未找到与当前签署角色匹配的签署栏位',
                targetSlot: String(obj.target_slot || obj.slot || '').trim(),
                inTableCell: false,
                occludesKeyField: false,
                existingStampDetected: false
            };
        }

        let rawX = obj.x ?? obj.center_x ?? obj.cx;
        let rawY = obj.y ?? obj.center_y ?? obj.cy;
        if ((rawX === undefined || rawY === undefined) && Array.isArray(obj.center) && obj.center.length >= 2) {
            [rawX, rawY] = obj.center;
        } else if ((rawX === undefined || rawY === undefined) && obj.center && typeof obj.center === 'object') {
            rawX = obj.center.x;
            rawY = obj.center.y;
        } else if ((rawX === undefined || rawY === undefined) && Array.isArray(obj.bbox) && obj.bbox.length >= 4) {
            rawX = (Number(obj.bbox[0]) + Number(obj.bbox[2])) / 2;
            rawY = (Number(obj.bbox[1]) + Number(obj.bbox[3])) / 2;
        }

        const declaredScaleBase = obj.scale_base || ((obj.image_width && obj.image_height)
            ? { width: obj.image_width, height: obj.image_height }
            : null);
        const normalized = normalizeCoordinatePair(rawX, rawY, obj.coord_space || obj.coordinate_space, imageWidth, imageHeight, declaredScaleBase);
        if (!normalized) {
            return { ok: false, errorCode: 'invalid_coordinates', reason: '模型未返回有效的落章中心点坐标' };
        }
        if (normalized.xNorm < 0.02 || normalized.xNorm > 0.98 || normalized.yNorm < 0.02 || normalized.yNorm > 0.98) {
            return { ok: false, errorCode: 'out_of_bounds', reason: `模型返回坐标超出安全页面范围（x=${normalized.xNorm.toFixed(3)}, y=${normalized.yNorm.toFixed(3)}）` };
        }

        let confidence = Number(obj.confidence ?? obj.score);
        if (!Number.isFinite(confidence) || confidence < 0 || confidence > 100) {
            return { ok: false, errorCode: 'missing_confidence', reason: '模型返回结果缺少有效的置信度字段（confidence）' };
        }
        if (confidence > 1 && confidence <= 100) {
            confidence = confidence / 100;
        }
        confidence = clampNumber(confidence, 0, 1);

        const targetSlot = String(obj.target_slot || obj.slot || '').trim();
        const slotType = normalizeVisionSlotType(obj.type || obj.slot_type || obj.sign_type, targetSlot);
        if (!slotType) {
            return { ok: false, errorCode: 'missing_slot_type', reason: '模型未明确签名或公章栏位类型，请人工确认' };
        }
        const inTableCell = obj.outside_table !== true && obj.in_table_cell === true;

        return {
            ok: true,
            status: 'found',
            role: String(obj.role || '').trim(),
            slotType,
            xNorm: Math.round(normalized.xNorm * 10000) / 10000,
            yNorm: Math.round(normalized.yNorm * 10000) / 10000,
            resolvedSpace: normalized.resolvedSpace,
            scaleBase: normalized.scaleBase,
            confidence: Math.round(confidence * 1000) / 1000,
            basis: basisText || '视觉模型已根据版面结构定位目标角色空白签署格',
            reason: basisText || '视觉模型已根据版面结构定位目标角色空白签署格',
            targetSlot,
            inTableCell,
            occludesKeyField: Boolean(obj.occludes_key_field ?? obj.occludes_text ?? obj.overlap_text),
            existingStampDetected: Boolean(obj.existing_stamp_detected ?? obj.has_existing_stamp ?? obj.already_signed)
        };
    }

    function convertNormalizedToPageCoords(xNorm, yNorm, cssRect) {
        const clampedX = clampNumber(xNorm, 0.02, 0.98);
        const clampedY = clampNumber(yNorm, 0.02, 0.98);
        return {
            clientX: cssRect.left + clampedX * cssRect.width,
            clientY: cssRect.top + clampedY * cssRect.height,
            offsetX: clampedX * cssRect.width,
            offsetY: clampedY * cssRect.height
        };
    }

    function inspectTargetRegionLocally(canvas, canvasBox, xNorm, yNorm, existingOverlays = null) {
        const stampHalfW = 0.055;
        const stampHalfH = 0.038;
        if (!existingOverlays) {
            const canvasRect = canvas.getBoundingClientRect();
            existingOverlays = Array.from((canvasBox || canvas.parentElement || document).querySelectorAll(SELECTORS.signatureOverlay))
                .filter(overlay => isElementVisible(overlay) && !overlay.hasAttribute('data-auto-sign-ai-preview-overlay'))
                .map(overlay => {
                    const rect = overlay.getBoundingClientRect();
                    return {
                        leftRatio: (rect.left - canvasRect.left) / canvasRect.width,
                        topRatio: (rect.top - canvasRect.top) / canvasRect.height,
                        widthRatio: rect.width / canvasRect.width,
                        heightRatio: rect.height / canvasRect.height
                    };
                });
        }
        const hitOverlay = (existingOverlays || []).find(overlay => {
            const overlapX = Math.min(xNorm + stampHalfW, overlay.leftRatio + overlay.widthRatio)
                - Math.max(xNorm - stampHalfW, overlay.leftRatio);
            const overlapY = Math.min(yNorm + stampHalfH, overlay.topRatio + overlay.heightRatio)
                - Math.max(yNorm - stampHalfH, overlay.topRatio);
            return overlapX > 0.01 && overlapY > 0.01;
        });
        if (hitOverlay) {
            return {
                safe: false,
                existingStampDetected: true,
                occludesKeyField: false,
                redPixelRatio: 0,
                textInkRatio: 0,
                reason: '本地复核发现目标位置已存在签章覆盖层，禁止重复落章'
            };
        }

        const thumbnail = readCanvasThumbnail(canvas, 480);
        if (!thumbnail) {
            return {
                safe: false,
                unavailable: true,
                existingStampDetected: false,
                occludesKeyField: false,
                redPixelRatio: 0,
                textInkRatio: 0,
                reason: '无法读取画布像素，不能确认目标区域安全，请人工定位'
            };
        }

        const startX = Math.max(0, Math.floor((xNorm - stampHalfW) * thumbnail.width));
        const endX = Math.min(thumbnail.width - 1, Math.ceil((xNorm + stampHalfW) * thumbnail.width));
        const startY = Math.max(0, Math.floor((yNorm - stampHalfH) * thumbnail.height));
        const endY = Math.min(thumbnail.height - 1, Math.ceil((yNorm + stampHalfH) * thumbnail.height));
        let totalPixels = 0;
        let redPixels = 0;
        let darkTextPixels = 0;

        for (let py = startY; py <= endY; py += 1) {
            for (let px = startX; px <= endX; px += 1) {
                const idx = (py * thumbnail.width + px) * 4;
                const r = thumbnail.data[idx];
                const g = thumbnail.data[idx + 1];
                const b = thumbnail.data[idx + 2];
                totalPixels += 1;
                const isRedSealPixel = r > 150 && (r - g) > 45 && (r - b) > 45;
                if (isRedSealPixel) {
                    redPixels += 1;
                } else {
                    const brightness = r * 0.299 + g * 0.587 + b * 0.114;
                    if (brightness < 145) {
                        darkTextPixels += 1;
                    }
                }
            }
        }

        const redPixelRatio = totalPixels > 0 ? redPixels / totalPixels : 0;
        const textInkRatio = totalPixels > 0 ? darkTextPixels / totalPixels : 0;
        if (redPixelRatio > 0.035) {
            return {
                safe: false,
                existingStampDetected: true,
                occludesKeyField: false,
                redPixelRatio: Math.round(redPixelRatio * 1000) / 1000,
                textInkRatio: Math.round(textInkRatio * 1000) / 1000,
                reason: `本地像素复核检测到目标区域已有红色印章（红像素占比 ${(redPixelRatio * 100).toFixed(1)}%），禁止重复落章`
            };
        }
        if (textInkRatio > 0.14) {
            return {
                safe: false,
                existingStampDetected: false,
                occludesKeyField: true,
                redPixelRatio: Math.round(redPixelRatio * 1000) / 1000,
                textInkRatio: Math.round(textInkRatio * 1000) / 1000,
                reason: `本地像素复核检测到目标区域文字墨迹过密（占比 ${(textInkRatio * 100).toFixed(1)}%），疑似遮挡关键字段`
            };
        }
        return {
            safe: true,
            existingStampDetected: false,
            occludesKeyField: false,
            redPixelRatio: Math.round(redPixelRatio * 1000) / 1000,
            textInkRatio: Math.round(textInkRatio * 1000) / 1000,
            reason: '本地像素与覆盖层预检通过（无已有印章、无明显压字）'
        };
    }

    function checkRoleSemanticMismatch(expectedRole, targetSlot = '') {
        const profile = getSigningRoleProfile(expectedRole);
        const slotText = String(targetSlot || '').trim();
        const roleText = profile.role === '勘察' ? slotText.replace(/勘察设计人员/g, '') : slotText;
        const hitForbidden = profile.forbiddenKeywords.find(kw => roleText.includes(kw));
        if (hitForbidden) {
            return {
                mismatched: true,
                reason: `角色归属冲突：当前签署角色为「${profile.role}」，但模型返回的栏位「${slotText}」属于非本角色（命中排除方「${hitForbidden}」），禁止落章`
            };
        }
        if (!profile.selfKeywords.some(kw => slotText.includes(kw))) {
            return { mismatched: true, reason: `模型未给出能确认属于「${profile.role}」的栏位标签，请人工定位` };
        }
        return { mismatched: false, reason: '' };
    }

    function evaluateSurveyVisionSafety(parsedResult, localCheck, minConfidence = DEFAULT_AI_VISION_MIN_CONFIDENCE, expectedRole = DEFAULT_AI_VISION_SIGNING_ROLE, slotTypePref = DEFAULT_AI_VISION_SLOT_TYPE_PREF) {
        if (!parsedResult || !parsedResult.ok) {
            return {
                safe: false,
                code: parsedResult?.errorCode || 'unparseable_response',
                reason: parsedResult?.reason || '模型返回结果不可解析'
            };
        }
        if (parsedResult.status === 'not_found') {
            return {
                safe: false,
                code: 'not_found',
                reason: `未找到匹配当前签署角色「${normalizeSigningRole(expectedRole)}」的签署栏位（not_found）：${parsedResult.basis || parsedResult.reason}`
            };
        }
        const roleCheck = checkRoleSemanticMismatch(expectedRole, parsedResult.targetSlot);
        if (parsedResult.role && parsedResult.role !== normalizeSigningRole(expectedRole)) {
            return { safe: false, code: 'role_mismatch', reason: '模型返回的签署角色与当前设置不一致，请人工定位' };
        }
        if (roleCheck.mismatched) {
            return {
                safe: false,
                code: 'role_mismatch',
                reason: roleCheck.reason
            };
        }
        if (parsedResult.inTableCell === false) {
            return {
                safe: false,
                code: 'outside_table',
                reason: `模型坐标位于表格有效签章单元格之外（${parsedResult.basis || parsedResult.reason}），禁止自动落章`
            };
        }
        if (slotTypePref !== 'auto' && parsedResult.slotType !== slotTypePref) {
            return { safe: false, code: 'slot_type_mismatch', reason: '模型返回的栏位类型与当前签名/公章设置不一致，请人工定位' };
        }
        if (parsedResult.existingStampDetected) {
            return {
                safe: false,
                code: 'existing_stamp_detected',
                reason: `模型检测到目标栏位已有印章或已签署（${parsedResult.basis || parsedResult.reason}），禁止自动落章`
            };
        }
        if (parsedResult.occludesKeyField) {
            return {
                safe: false,
                code: 'occludes_key_field',
                reason: `模型检测到落章位置可能遮挡文字或关键字段（${parsedResult.basis || parsedResult.reason}），禁止自动落章`
            };
        }
        if (parsedResult.confidence < minConfidence) {
            return {
                safe: false,
                code: 'low_confidence',
                reason: `模型置信度过低（${Math.round(parsedResult.confidence * 100)}% < 安全阈值 ${Math.round(minConfidence * 100)}%），宁停勿误`
            };
        }
        if (localCheck && !localCheck.safe) {
            return {
                safe: false,
                code: localCheck.unavailable ? 'local_check_unavailable' : (localCheck.existingStampDetected ? 'local_existing_stamp' : 'local_occludes_key_field'),
                reason: localCheck.reason
            };
        }
        return { safe: true, code: 'safe', reason: '安全校验通过' };
    }

    async function tryDeterministicAnchorFallback() {
        const template = getActiveSignPositionTemplate();
        if (!template || !template.visualAnchor) {
            return { available: false, reason: '未配置可用的表格视觉锚点模板' };
        }
        const pages = getSignaturePageBoxes();
        if (!pages.length) {
            return { available: false, reason: '未检测到可扫描的表单页面' };
        }
        const visualMatch = await findVisualAnchorAcrossPages(pages, template);
        if (!visualMatch?.matched) {
            return {
                available: false,
                reason: visualMatch?.reason === 'ambiguous'
                    ? `表格锚点模板“${template.name}”存在多个近似候选`
                    : `表格锚点模板“${template.name}”未能匹配当前页表格`
            };
        }
        return {
            available: true,
            template,
            match: visualMatch,
            pageNumber: visualMatch.pageNumber,
            totalPages: pages.length
        };
    }

    // ==================== 本地签章台账留痕 ====================
    function getSignAuditLedger() {
        let raw = null;
        try { raw = GM_getValue && GM_getValue(SIGN_AUDIT_LEDGER_KEY); } catch (e) {}
        if (!Array.isArray(raw)) {
            try { raw = JSON.parse(localStorage.getItem(SIGN_AUDIT_LEDGER_KEY) || '[]'); } catch (e) { raw = []; }
        }
        return Array.isArray(raw) ? raw : [];
    }

    function appendSignAuditLedger(entry = {}) {
        const list = getSignAuditLedger();
        const now = Date.now();
        const record = {
            id: `ledger-${now}-${Math.random().toString(36).slice(2, 7)}`,
            timestamp: new Date(now).toLocaleString(),
            createdAt: now,
            fileName: String(entry.fileName || '未知文件').slice(0, 160),
            documentCategory: String(entry.documentCategory || 'survey_report'),
            matchedKeyword: String(entry.matchedKeyword || ''),
            signingRole: normalizeSigningRole(entry.signingRole || getAiVisionConfig().signingRole),
            slotType: entry.slotType ? String(entry.slotType) : '',
            modelName: String(entry.modelName || getAiVisionConfig().model || DEFAULT_AI_VISION_MODEL),
            aiStatus: String(entry.aiStatus || 'fallback'),
            confidence: (entry.confidence !== null && entry.confidence !== undefined && entry.confidence !== '' && Number.isFinite(Number(entry.confidence)))
                ? Math.round(Number(entry.confidence) * 1000) / 1000
                : null,
            finalSource: String(entry.finalSource || LEDGER_FINAL_SOURCES.MANUAL),
            position: entry.position || null,
            basis: String(entry.basis || entry.reason || '').slice(0, 260),
            reason: String(entry.reason || entry.basis || '').slice(0, 260),
            fallbackReason: String(entry.fallbackReason || '').slice(0, 260),
            proofreadStatus: String(entry.proofreadStatus || 'not_run')
        };
        const updated = [record, ...list].slice(0, 500);
        writeDualStorageValue(SIGN_AUDIT_LEDGER_KEY, updated);
        addAutoSignEvent('sign_audit_ledger_record', {
            fileName: record.fileName,
            signingRole: record.signingRole,
            slotType: record.slotType,
            modelName: record.modelName,
            aiStatus: record.aiStatus,
            confidence: record.confidence,
            finalSource: record.finalSource,
            fallbackReason: record.fallbackReason
        }, record.aiStatus === 'success' ? 'info' : 'warn');
        return record;
    }

    function getSignAuditLedgerStats(recordsOverride = null) {
        const list = Array.isArray(recordsOverride) ? recordsOverride : getSignAuditLedger();
        const total = list.length;
        const aiSuccess = list.filter(item => item.aiStatus === 'success' && item.finalSource === LEDGER_FINAL_SOURCES.AI).length;
        const anchorFallback = list.filter(item => item.finalSource === LEDGER_FINAL_SOURCES.ANCHOR).length;
        const manualCount = list.filter(item => item.finalSource === LEDGER_FINAL_SOURCES.MANUAL).length;
        const aiFailedOrFallback = list.filter(item => item.aiStatus === 'failed' || item.aiStatus === 'fallback').length;
        const aiAdoptionRate = total > 0 ? Math.round((aiSuccess / total) * 100) : 0;
        return { total, aiSuccess, anchorFallback, manualCount, aiFailedOrFallback, aiAdoptionRate };
    }

    function exportSignAuditLedgerCsv() {
        try {
            const list = getSignAuditLedger();
            const escapeCsv = val => `"${String(val ?? '').replace(/"/g, '""')}"`;
            const header = ['时间', '文件名', '命中关键词', '签署角色', '栏位类型', '模型名', 'AI状态', '置信度', '最终位置来源', '页码', '归一化坐标', '落章校对', '识别依据/回退原因'];
            const rows = list.map(item => [
                item.timestamp,
                item.fileName,
                item.matchedKeyword,
                item.signingRole || '',
                item.slotType || '',
                item.modelName,
                item.aiStatus,
                item.confidence === null ? '' : `${Math.round(item.confidence * 100)}%`,
                item.finalSource,
                item.position?.pageNumber || '',
                item.position ? `${item.position.xRatio},${item.position.yRatio}` : '',
                item.proofreadStatus,
                item.fallbackReason || item.basis || item.reason
            ].map(escapeCsv).join(','));
            const csv = '\ufeff' + [header.map(escapeCsv).join(','), ...rows].join('\n');
            const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
            const url = URL.createObjectURL(blob);
            const link = document.createElement('a');
            const stamp = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14);
            link.href = url;
            link.download = `autosign-ledger-${stamp}.csv`;
            document.body.appendChild(link);
            link.click();
            link.remove();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
            setStatus(`签章台账已导出（共 ${list.length} 条）`, 'success');
        } catch (error) {
            console.error('导出签章台账失败:', error);
            setStatus('导出签章台账失败', 'error');
        }
    }

    function removeSurveyUiOverlays(cancelPending = false) {
        if (cancelPending && activeSurveyCancelContext && !activeSurveyCancelContext.cancelled) {
            activeSurveyCancelContext.cancelled = true;
            const aborters = activeSurveyCancelContext.abortFns.slice();
            activeSurveyCancelContext.abortFns.length = 0;
            aborters.forEach(fn => { try { fn(); } catch (e) {} });
        }
        if (cancelPending && typeof activeSurveyModalResolver === 'function') {
            const resolver = activeSurveyModalResolver;
            activeSurveyModalResolver = null;
            try { resolver({ cancelled: true }); } catch (e) {}
        }
        [
            'div[data-auto-sign-survey-prompt]',
            'div[data-auto-sign-ai-progress-panel]',
            'div[data-auto-sign-ai-preview-overlay]',
            'div[data-auto-sign-ai-preview-panel]',
            'div[data-auto-sign-ai-fallback-banner]',
            'div[data-auto-sign-proofread-warning]',
            'div[data-auto-sign-ledger-modal]'
        ].forEach(selector => {
            document.querySelectorAll(selector).forEach(el => el.remove());
        });
    }

    function openSignAuditLedgerModal() {
        ensureAutoSignStyles();
        document.querySelector('div[data-auto-sign-ledger-modal]')?.remove();
        const records = getSignAuditLedger();
        const stats = getSignAuditLedgerStats(records);

        const backdrop = document.createElement('div');
        backdrop.setAttribute('data-auto-sign-ledger-modal', 'true');
        backdrop.setAttribute('data-theme', 'autosign');
        backdrop.className = 'as-backdrop as-backdrop--ledger';

        const modal = document.createElement('div');
        modal.setAttribute('role', 'dialog');
        modal.setAttribute('aria-modal', 'true');
        modal.setAttribute('aria-label', '本地签章台账');
        modal.className = 'as-modal as-modal--ledger';

        const closeLedger = () => {
            document.removeEventListener('keydown', onLedgerEsc, true);
            backdrop.remove();
        };
        const onLedgerEsc = event => {
            if (event.key === 'Escape') closeLedger();
        };

        const header = document.createElement('div');
        header.className = 'as-ledger-header';
        const headerInfo = document.createElement('div');
        const heading = document.createElement('div');
        heading.className = 'as-panel-heading';
        heading.textContent = '本地签章台账（AI 定位留痕）';
        const statsRow = document.createElement('div');
        statsRow.className = 'as-ledger-stats';
        [
            `累计 ${stats.total} 条`,
            `AI 成功 ${stats.aiSuccess} 条`,
            `锚点回退 ${stats.anchorFallback} 条`,
            `手动 ${stats.manualCount} 条`,
            `AI 采纳率 ${stats.aiAdoptionRate}%`
        ].forEach(label => {
            const item = document.createElement('span');
            item.textContent = label;
            statsRow.appendChild(item);
        });
        headerInfo.appendChild(heading);
        headerInfo.appendChild(statsRow);

        const headerActions = document.createElement('div');
        headerActions.className = 'as-row';

        const exportBtn = document.createElement('button');
        exportBtn.type = 'button';
        exportBtn.innerText = '导出 CSV';
        exportBtn.className = 'as-btn as-btn--soft';
        exportBtn.onclick = exportSignAuditLedgerCsv;

        const closeBtn = document.createElement('button');
        closeBtn.type = 'button';
        closeBtn.innerText = '关闭';
        closeBtn.className = 'as-btn as-btn--secondary';
        closeBtn.onclick = closeLedger;

        headerActions.appendChild(exportBtn);
        headerActions.appendChild(closeBtn);
        header.appendChild(headerInfo);
        header.appendChild(headerActions);

        const body = document.createElement('div');
        body.className = 'as-ledger-body';

        if (!records.length) {
            const empty = document.createElement('div');
            empty.className = 'as-ledger-empty';
            empty.textContent = '暂无勘察报告 AI 签章台账记录';
            body.appendChild(empty);
        } else {
            const table = document.createElement('table');
            table.className = 'as-table';
            table.innerHTML = `
                <thead>
                    <tr>
                        <th>时间</th>
                        <th>文件名</th>
                        <th>角色 / 类型</th>
                        <th>模型名</th>
                        <th>置信度</th>
                        <th>最终来源</th>
                        <th>页码与依据/说明</th>
                    </tr>
                </thead>
                <tbody></tbody>
            `;
            const tbody = table.querySelector('tbody');
            records.slice(0, 100).forEach(item => {
                const tr = document.createElement('tr');
                const sourceClass = item.finalSource === LEDGER_FINAL_SOURCES.AI
                    ? 'as-source-tag as-source-tag--ai'
                    : item.finalSource === LEDGER_FINAL_SOURCES.ANCHOR
                        ? 'as-source-tag as-source-tag--anchor'
                        : 'as-source-tag as-source-tag--manual';
                const roleTypeText = `${item.signingRole || DEFAULT_AI_VISION_SIGNING_ROLE}${item.slotType ? ` / ${item.slotType}` : ''}`;
                const pagePrefix = item.position?.pageNumber ? `[第${item.position.pageNumber}页] ` : '';
                const cells = [
                    item.timestamp,
                    item.fileName,
                    roleTypeText,
                    item.modelName,
                    item.confidence === null ? '-' : `${Math.round(item.confidence * 100)}%`,
                    item.finalSource,
                    `${pagePrefix}${item.fallbackReason || item.basis || item.reason || item.aiStatus}`
                ];
                cells.forEach((cellVal, idx) => {
                    const td = document.createElement('td');
                    if (idx === 0 || idx === 4) {
                        td.className = 'as-table-num';
                    } else if (idx === 5) {
                        td.className = sourceClass;
                    }
                    td.textContent = String(cellVal || '');
                    tr.appendChild(td);
                });
                tbody.appendChild(tr);
            });
            body.appendChild(table);
        }

        modal.appendChild(header);
        modal.appendChild(body);
        backdrop.appendChild(modal);
        backdrop.onclick = event => {
            if (event.target === backdrop) closeLedger();
        };
        document.addEventListener('keydown', onLedgerEsc, true);
        document.body.appendChild(backdrop);
        closeBtn.focus();
    }

    function showSurveyReportPromptDialog(detection, capability) {
        ensureAutoSignStyles();
        removeSurveyUiOverlays(true);
        const capDisplay = getCapabilityStatusDisplay(capability);
        const currentRemember = getSurveyPromptRememberChoice();

        return new Promise(resolve => {
            activeSurveyModalResolver = resolve;

            const backdrop = document.createElement('div');
            backdrop.setAttribute('data-auto-sign-survey-prompt', 'true');
            backdrop.setAttribute('data-theme', 'autosign');
            backdrop.className = 'as-backdrop';

            const card = document.createElement('div');
            card.setAttribute('role', 'dialog');
            card.setAttribute('aria-modal', 'true');
            card.setAttribute('aria-label', '检测到疑似勘察报告');
            card.className = 'as-modal';

            const title = document.createElement('div');
            title.className = 'as-panel-heading';
            title.innerText = '检测到疑似勘察报告';

            const message = document.createElement('div');
            message.innerText = '检测到疑似勘察报告，是否调用 AI 视觉模型自动定位落章位置？';

            const metaBox = document.createElement('div');
            metaBox.className = 'as-well as-mt-3';

            const fileLine = document.createElement('div');
            fileLine.textContent = `当前文件：${detection.fileName}（命中关键词「${detection.matchedKeyword}」）`;
            const roleLine = document.createElement('div');
            roleLine.className = 'as-mt-2';
            roleLine.textContent = `当前签署角色：${getAiVisionConfig().signingRole}（仅匹配本角色对应签署栏，不误签他方栏位）`;
            const capLine = document.createElement('div');
            capLine.className = 'as-row as-row--wrap as-mt-2';
            const capPill = document.createElement('span');
            capPill.textContent = `视觉能力：${capDisplay.label}`;
            capPill.className = 'as-pill';
            capPill.setAttribute('data-cap-state', capDisplay.state);
            const capModel = document.createElement('span');
            capModel.textContent = capability?.model ? `模型：${capability.model}` : '';
            capLine.appendChild(capPill);
            capLine.appendChild(capModel);
            metaBox.appendChild(fileLine);
            metaBox.appendChild(roleLine);
            metaBox.appendChild(capLine);
            if (capability?.status !== AI_VISION_CAPABILITY_STATUS.AVAILABLE || capability?.stale) {
                const warnNote = document.createElement('div');
                warnNote.className = 'as-well as-well--danger as-mt-2';
                warnNote.textContent = `说明：${capability?.reason || '视觉能力尚未确认可用，如选 AI 定位将触发安全回退'}`;
                metaBox.appendChild(warnNote);
            }

            const rememberLabel = document.createElement('label');
            rememberLabel.className = 'as-checkbox-label as-mt-3';
            const rememberCheckbox = document.createElement('input');
            rememberCheckbox.type = 'checkbox';
            rememberCheckbox.checked = currentRemember;
            rememberCheckbox.className = 'as-checkbox';
            rememberCheckbox.setAttribute('data-auto-sign-survey-remember-checkbox', 'true');
            rememberLabel.appendChild(rememberCheckbox);
            rememberLabel.appendChild(document.createTextNode('记住我的选择（下次遇到勘察报告自动沿用，可在设置页修改）'));

            const actions = document.createElement('div');
            actions.className = 'as-grid-3 as-mt-3';

            const finish = choice => {
                activeSurveyModalResolver = null;
                backdrop.remove();
                resolve({ choice, rememberChoice: rememberCheckbox.checked });
            };

            const makeBtn = (text, choice, variantClass) => {
                const btn = document.createElement('button');
                btn.type = 'button';
                btn.setAttribute('data-auto-sign-survey-choice', choice);
                btn.innerText = text;
                btn.className = `as-btn ${variantClass}`;
                btn.onclick = () => finish(choice);
                return btn;
            };

            actions.appendChild(makeBtn('使用 AI 定位', SURVEY_PROMPT_CHOICES.AI, 'as-btn--primary'));
            actions.appendChild(makeBtn('手动定位', SURVEY_PROMPT_CHOICES.MANUAL, 'as-btn--secondary'));
            actions.appendChild(makeBtn('本次不再提示', SURVEY_PROMPT_CHOICES.DISMISS, 'as-btn--ghost'));

            card.appendChild(title);
            card.appendChild(message);
            card.appendChild(metaBox);
            card.appendChild(rememberLabel);
            card.appendChild(actions);
            backdrop.appendChild(card);
            document.body.appendChild(backdrop);
        });
    }

    function showAiStampPreviewOverlay(previewContext) {
        if (typeof ensureAutoSignStyles === 'function') ensureAutoSignStyles();
        removeSurveyUiOverlays(true);
        const {
            canvas,
            canvasBox,
            xNorm,
            yNorm,
            confidence,
            basis,
            reason,
            targetSlot,
            signingRole,
            slotType,
            scaleBase,
            modelName,
            pageNumber,
            totalPages,
            localCheck,
            sourceLabel
        } = previewContext;
        try { canvasBox.scrollIntoView({ behavior: 'instant', block: 'center', inline: 'center' }); } catch (e) {}

        let currentXNorm = clampNumber(xNorm, 0.02, 0.98);
        let currentYNorm = clampNumber(yNorm, 0.02, 0.98);
        const isSignatureSlot = slotType === AI_VISION_SLOT_TYPES.SIGNATURE;

        return new Promise(resolve => {
            activeSurveyModalResolver = resolve;

            const boxStyle = window.getComputedStyle(canvasBox);
            if (boxStyle.position === 'static') {
                canvasBox.style.position = 'relative';
            }

            const overlay = document.createElement('div');
            overlay.setAttribute('data-auto-sign-ai-preview-overlay', 'true');
            overlay.setAttribute('data-auto-sign-preview-slot-type', slotType || AI_VISION_SLOT_TYPES.SEAL);
            overlay.setAttribute('data-theme', 'autosign');
            overlay.className = isSignatureSlot
                ? 'as-stamp-overlay as-stamp-overlay--signature'
                : 'as-stamp-overlay as-stamp-overlay--seal';

            const innerRing = document.createElement('div');
            innerRing.className = 'as-stamp-inner';
            overlay.appendChild(innerRing);

            const crosshair = document.createElement('div');
            crosshair.className = 'as-stamp-crosshair';
            crosshair.setAttribute('aria-hidden', 'true');
            overlay.appendChild(crosshair);

            const badge = document.createElement('div');
            badge.className = 'as-stamp-badge';
            badge.textContent = isSignatureSlot
                ? `AI 预签名（${signingRole || DEFAULT_AI_VISION_SIGNING_ROLE}）`
                : `AI 预落章（${signingRole || DEFAULT_AI_VISION_SIGNING_ROLE}）`;
            overlay.appendChild(badge);

            const positionOverlay = () => {
                const canvasRect = canvas.getBoundingClientRect();
                const boxRect = canvasBox.getBoundingClientRect();
                const leftPx = (canvasRect.left - boxRect.left) + currentXNorm * canvasRect.width;
                const topPx = (canvasRect.top - boxRect.top) + currentYNorm * canvasRect.height;
                overlay.style.left = `${leftPx}px`;
                overlay.style.top = `${topPx}px`;
            };
            positionOverlay();
            canvasBox.appendChild(overlay);

            const panel = document.createElement('div');
            panel.setAttribute('data-auto-sign-ai-preview-panel', 'true');
            panel.setAttribute('data-theme', 'autosign');
            panel.className = 'as-panel as-float-panel';

            const panelTitle = document.createElement('div');
            panelTitle.className = 'as-panel-heading as-panel-heading--primary';
            panelTitle.innerText = sourceLabel || 'AI 视觉定位落章前预览（请确认）';

            const coordLine = document.createElement('div');
            coordLine.setAttribute('data-auto-sign-ai-preview-coords', 'true');
            coordLine.className = 'as-well as-tabular';
            const updateCoordSummary = () => {
                const confText = Number.isFinite(confidence) ? `${Math.round(confidence * 100)}%` : '-';
                const scaleText = scaleBase?.width && scaleBase?.height ? `（图像基准 ${scaleBase.width}×${scaleBase.height}）` : '';
                coordLine.innerText = [
                    `签署角色：${signingRole || DEFAULT_AI_VISION_SIGNING_ROLE} ｜ 栏位类型：${getSlotTypeLabel(slotType)}`,
                    `模型：${modelName || DEFAULT_AI_VISION_MODEL} ｜ 置信度：${confText} ｜ 第 ${pageNumber}/${totalPages} 页`,
                    `归一化中心坐标：(${currentXNorm.toFixed(3)}, ${currentYNorm.toFixed(3)})${scaleText}`,
                    targetSlot ? `目标栏位：${targetSlot}` : ''
                ].filter(Boolean).join('\n');
            };
            updateCoordSummary();

            const reasonBox = document.createElement('div');
            reasonBox.className = 'as-well as-well--info as-mt-2';
            reasonBox.innerText = `识别依据：${basis || reason || '模型已根据版面结构定位空白签署格'}`;

            const checkBox = document.createElement('div');
            checkBox.className = 'as-well as-well--success as-mt-2';
            checkBox.innerText = `${localCheck?.reason || '本地安全预检通过'}（可拖动半透明预览框微调位置）`;

            // 支持拖动半透明预览圈微调
            let dragging = false;
            const onMouseMove = event => {
                if (!dragging) return;
                const canvasRect = canvas.getBoundingClientRect();
                if (canvasRect.width <= 0 || canvasRect.height <= 0) return;
                currentXNorm = Math.round(clampNumber((event.clientX - canvasRect.left) / canvasRect.width, 0.03, 0.97) * 10000) / 10000;
                currentYNorm = Math.round(clampNumber((event.clientY - canvasRect.top) / canvasRect.height, 0.03, 0.97) * 10000) / 10000;
                positionOverlay();
                updateCoordSummary();
            };
            const onMouseUp = () => {
                dragging = false;
                document.removeEventListener('mousemove', onMouseMove);
                document.removeEventListener('mouseup', onMouseUp);
            };
            overlay.onmousedown = event => {
                event.preventDefault();
                dragging = true;
                document.addEventListener('mousemove', onMouseMove);
                document.addEventListener('mouseup', onMouseUp);
            };

            const cleanup = () => {
                document.removeEventListener('mousemove', onMouseMove);
                document.removeEventListener('mouseup', onMouseUp);
                overlay.remove();
                panel.remove();
                activeSurveyModalResolver = null;
            };
            activeSurveyModalResolver = result => { cleanup(); resolve(result); };

            const btnRow = document.createElement('div');
            btnRow.className = 'as-grid-preview-actions';

            const confirmBtn = document.createElement('button');
            confirmBtn.type = 'button';
            confirmBtn.setAttribute('data-auto-sign-ai-preview-confirm', 'true');
            confirmBtn.innerText = '确认落章';
            confirmBtn.className = 'as-btn as-btn--primary';
            confirmBtn.onclick = () => {
                cleanup();
                resolve({ confirmed: true, action: 'confirm', xNorm: currentXNorm, yNorm: currentYNorm });
            };

            const manualBtn = document.createElement('button');
            manualBtn.type = 'button';
            manualBtn.setAttribute('data-auto-sign-ai-preview-manual', 'true');
            manualBtn.innerText = '改为手动';
            manualBtn.className = 'as-btn as-btn--secondary';
            manualBtn.onclick = () => {
                cleanup();
                resolve({ confirmed: false, action: 'manual', xNorm: currentXNorm, yNorm: currentYNorm });
            };

            const cancelBtn = document.createElement('button');
            cancelBtn.type = 'button';
            cancelBtn.setAttribute('data-auto-sign-ai-preview-cancel', 'true');
            cancelBtn.innerText = '取消';
            cancelBtn.className = 'as-btn as-btn--danger';
            cancelBtn.onclick = () => {
                cleanup();
                resolve({ confirmed: false, action: 'cancel', xNorm: currentXNorm, yNorm: currentYNorm });
            };

            btnRow.appendChild(confirmBtn);
            btnRow.appendChild(manualBtn);
            btnRow.appendChild(cancelBtn);

            panel.appendChild(panelTitle);
            panel.appendChild(coordLine);
            panel.appendChild(reasonBox);
            panel.appendChild(checkBox);
            panel.appendChild(btnRow);
            document.body.appendChild(panel);
        });
    }

    function showSurveyFallbackPanel(fallbackInfo) {
        if (typeof ensureAutoSignStyles === 'function') ensureAutoSignStyles();
        removeSurveyUiOverlays(true);
        return new Promise(resolve => {
            activeSurveyModalResolver = resolve;

            const panel = document.createElement('div');
            panel.setAttribute('data-auto-sign-ai-fallback-banner', 'true');
            panel.setAttribute('data-auto-sign-fallback-code', String(fallbackInfo.code || 'fallback'));
            panel.setAttribute('data-theme', 'autosign');
            panel.className = 'as-panel as-float-panel as-float-panel--fallback';

            const title = document.createElement('div');
            title.className = 'as-panel-heading as-panel-heading--danger';
            title.innerText = 'AI 视觉定位已安全中止（未自动落章）';

            const reasonBox = document.createElement('div');
            reasonBox.setAttribute('data-auto-sign-fallback-reason', 'true');
            reasonBox.className = 'as-well as-well--danger';
            reasonBox.innerText = `回退原因：${fallbackInfo.reason}`;

            const detailBox = document.createElement('div');
            detailBox.className = 'as-well as-mt-2';
            detailBox.innerText = [
                `文件：${fallbackInfo.fileName || '未知文件'}`,
                `签署角色：${fallbackInfo.signingRole || DEFAULT_AI_VISION_SIGNING_ROLE} ｜ 模型：${fallbackInfo.modelName || DEFAULT_AI_VISION_MODEL}`,
                fallbackInfo.scannedSummary ? `多页扫描结果：${fallbackInfo.scannedSummary}` : '',
                fallbackInfo.anchorFallback?.available
                    ? `确定性兜底：表格锚点模板“${fallbackInfo.anchorFallback.template.name}”已匹配第 ${fallbackInfo.anchorFallback.pageNumber} 页，可切换预览确认`
                    : `确定性兜底：${fallbackInfo.anchorFallback?.reason || '无可用表格锚点模板'}，已交由人工手动定位`
            ].filter(Boolean).join('\n');

            const btnRow = document.createElement('div');
            btnRow.className = 'as-row as-row--wrap as-mt-3';

            const finish = action => {
                activeSurveyModalResolver = null;
                panel.remove();
                resolve({ action });
            };

            if (fallbackInfo.anchorFallback?.available) {
                const anchorBtn = document.createElement('button');
                anchorBtn.type = 'button';
                anchorBtn.setAttribute('data-auto-sign-fallback-use-anchor', 'true');
                anchorBtn.innerText = '使用表格锚点预览落章';
                anchorBtn.className = 'as-btn as-btn--primary as-btn--full';
                anchorBtn.onclick = () => finish('use_anchor');
                btnRow.appendChild(anchorBtn);
            }

            const manualBtn = document.createElement('button');
            manualBtn.type = 'button';
            manualBtn.setAttribute('data-auto-sign-fallback-manual', 'true');
            manualBtn.innerText = '切换为手动落章';
            manualBtn.className = 'as-btn as-btn--secondary as-flex-1';
            manualBtn.onclick = () => finish('manual');

            const settingsBtn = document.createElement('button');
            settingsBtn.type = 'button';
            settingsBtn.setAttribute('data-auto-sign-fallback-open-settings', 'true');
            settingsBtn.innerText = '检查 AI 设置';
            settingsBtn.className = 'as-btn as-btn--soft as-flex-1';
            settingsBtn.onclick = () => {
                finish('open_settings');
                if (!document.querySelector('div[data-auto-sign-settings-panel]')) {
                    toggleSettingsPanel();
                }
            };

            btnRow.appendChild(manualBtn);
            btnRow.appendChild(settingsBtn);

            panel.appendChild(title);
            panel.appendChild(reasonBox);
            panel.appendChild(detailBox);
            panel.appendChild(btnRow);
            document.body.appendChild(panel);
        });
    }

    async function runPostStampVisualProofreadHook(stampContext) {
        const { canvas, canvasBox, targetXNorm, targetYNorm, initialOverlays = new Set() } = stampContext;
        await new Promise(resolve => setTimeout(resolve, 250));
        const issues = [];
        const canvasRect = canvas.getBoundingClientRect();
        const scope = canvasBox || document;
        const currentOverlays = Array.from(scope.querySelectorAll(SELECTORS.signatureOverlay))
            .filter(el => isElementVisible(el) && !el.hasAttribute('data-auto-sign-ai-preview-overlay'));
        const placedOverlay = currentOverlays.find(el => !initialOverlays.has(el)) || null;
        let actualCenterNorm = { xNorm: targetXNorm, yNorm: targetYNorm };
        if (!placedOverlay) {
            issues.push('未检测到新落章覆盖层，不能确认本次落章成功，请人工检查');
        }

        if (placedOverlay && canvasRect.width > 0 && canvasRect.height > 0) {
            const oRect = placedOverlay.getBoundingClientRect();
            const marginX = canvasRect.width * 0.01;
            const marginY = canvasRect.height * 0.01;
            if (
                oRect.left < canvasRect.left + marginX ||
                oRect.right > canvasRect.right - marginX ||
                oRect.top < canvasRect.top + marginY ||
                oRect.bottom > canvasRect.bottom - marginY
            ) {
                issues.push('盖偏/越界：已落印章超出表单有效边距范围');
            }
            const actualX = (oRect.left + oRect.width / 2 - canvasRect.left) / canvasRect.width;
            const actualY = (oRect.top + oRect.height / 2 - canvasRect.top) / canvasRect.height;
            actualCenterNorm = { xNorm: actualX, yNorm: actualY };
            if (Math.hypot(actualX - targetXNorm, actualY - targetYNorm) > 0.08) {
                issues.push('盖偏：实际落章中心与预期预览位置偏差过大');
            }
            // 检查是否压盖其他既有印章覆盖层
            for (const existing of currentOverlays) {
                if (existing === placedOverlay) continue;
                const eRect = existing.getBoundingClientRect();
                const ox = Math.min(oRect.right, eRect.right) - Math.max(oRect.left, eRect.left);
                const oy = Math.min(oRect.bottom, eRect.bottom) - Math.max(oRect.top, eRect.top);
                if (ox > 8 && oy > 8) {
                    issues.push('重章冲突：落章与页面已有印章发生重叠');
                    break;
                }
            }
        }

        const localPixelCheck = inspectTargetRegionLocally(canvas, canvasBox, actualCenterNorm.xNorm, actualCenterNorm.yNorm, []);
        if (localPixelCheck.unavailable) {
            issues.push(localPixelCheck.reason);
        }
        if (localPixelCheck.occludesKeyField) {
            issues.push(`压字/遮关键字段：${localPixelCheck.reason}`);
        }
        if (localPixelCheck.existingStampDetected) {
            issues.push(`重章预警：${localPixelCheck.reason}`);
        }

        if (typeof window.__AUTOSIGN_POST_STAMP_PROOFREAD_HOOK__ === 'function') {
            try {
                const customResult = await window.__AUTOSIGN_POST_STAMP_PROOFREAD_HOOK__({
                    canvas,
                    canvasBox,
                    placedOverlay,
                    targetXNorm,
                    targetYNorm,
                    actualCenterNorm
                });
                if (customResult && customResult.passed === false) {
                    issues.push(String(customResult.reason || '自定义视觉校对钩子检测到落章异常'));
                }
            } catch (hookError) {
                console.warn('自定义视觉校对钩子异常:', hookError);
            }
        }

        addAutoSignEvent('post_stamp_visual_proofread', {
            passed: issues.length === 0,
            issues,
            actualCenterNorm
        }, issues.length === 0 ? 'info' : 'warn');

        return { passed: issues.length === 0, issues, placedOverlay, actualCenterNorm };
    }

    function showPostStampProofreadWarning(proofreadResult) {
        if (typeof ensureAutoSignStyles === 'function') ensureAutoSignStyles();
        document.querySelector('div[data-auto-sign-proofread-warning]')?.remove();
        return new Promise(resolve => {
            activeSurveyModalResolver = resolve;
            const panel = document.createElement('div');
            panel.setAttribute('data-auto-sign-proofread-warning', 'true');
            panel.setAttribute('data-theme', 'autosign');
            panel.className = 'as-panel as-float-panel as-float-panel--warning';

            const title = document.createElement('div');
            title.className = 'as-panel-heading as-panel-heading--warning';
            title.innerText = '落章后视觉校对预警（未提交确认签署）';

            const list = document.createElement('div');
            list.className = 'as-well as-well--warning';
            list.innerText = proofreadResult.issues.map((item, idx) => `${idx + 1}. ${item}`).join('\n');

            const row = document.createElement('div');
            row.className = 'as-grid-2 as-mt-3';

            const finish = proceed => {
                activeSurveyModalResolver = null;
                panel.remove();
                resolve({ proceed });
            };

            const pauseBtn = document.createElement('button');
            pauseBtn.type = 'button';
            pauseBtn.setAttribute('data-auto-sign-proofread-pause', 'true');
            pauseBtn.innerText = '暂停人工调整';
            pauseBtn.className = 'as-btn as-btn--warning';
            pauseBtn.onclick = () => finish(false);

            const continueBtn = document.createElement('button');
            continueBtn.type = 'button';
            continueBtn.setAttribute('data-auto-sign-proofread-continue', 'true');
            continueBtn.innerText = '确认无误继续签署';
            continueBtn.className = 'as-btn as-btn--secondary';
            continueBtn.onclick = () => finish(true);

            row.appendChild(pauseBtn);
            row.appendChild(continueBtn);
            panel.appendChild(title);
            panel.appendChild(list);
            panel.appendChild(row);
            document.body.appendChild(panel);
        });
    }

    function createSurveyProgressPanel(pages, config, onCancel) {
        if (typeof ensureAutoSignStyles === 'function') ensureAutoSignStyles();
        document.querySelector('div[data-auto-sign-ai-progress-panel]')?.remove();
        const startedAt = nowPerfMs();
        const total = pages.length;
        const pageStates = new Map();
        pages.forEach(p => pageStates.set(p.pageNumber, { status: 'pending', text: '等待中' }));

        const panel = document.createElement('div');
        panel.setAttribute('data-auto-sign-ai-progress-panel', 'true');
        panel.setAttribute('data-theme', 'autosign');
        panel.className = 'as-panel as-float-panel as-float-panel--progress';

        const header = document.createElement('div');
        header.className = 'as-row--between';
        const title = document.createElement('div');
        title.className = 'as-panel-heading as-panel-heading--primary';
        title.style.marginBottom = '0';
        title.innerText = `AI 视觉定位中（角色：${config.signingRole}）`;
        const elapsedEl = document.createElement('span');
        elapsedEl.setAttribute('data-auto-sign-ai-progress-elapsed', 'true');
        elapsedEl.className = 'as-elapsed';
        elapsedEl.innerText = '0.0s';
        header.appendChild(title);
        header.appendChild(elapsedEl);

        const summaryEl = document.createElement('div');
        summaryEl.setAttribute('data-auto-sign-ai-progress-summary', 'true');
        summaryEl.className = 'as-mt-2 as-tabular';
        summaryEl.style.fontWeight = '600';
        summaryEl.innerText = `准备并行预渲染 ${total} 页截图...`;

        const barTrack = document.createElement('div');
        barTrack.className = 'as-progress-track';
        barTrack.setAttribute('role', 'progressbar');
        barTrack.setAttribute('aria-valuemin', '0');
        barTrack.setAttribute('aria-valuemax', '100');
        barTrack.setAttribute('aria-valuenow', '5');
        const barFill = document.createElement('div');
        barFill.className = 'as-progress-fill';
        barFill.style.transform = 'scaleX(0.05)';
        barTrack.appendChild(barFill);

        const listEl = document.createElement('div');
        listEl.setAttribute('data-auto-sign-ai-progress-list', 'true');
        listEl.className = 'as-progress-list';

        const metaNote = document.createElement('div');
        metaNote.className = 'as-help as-tabular';
        const preset = getCaptureQualityPreset(config.captureQuality);
        metaNote.innerText = `档位：${preset.value === 'light' ? '轻量(≤1024px)' : '高清(≥1600px)'} ｜ 单页超时：${Math.round(config.timeoutMs / 1000)}s（超时不拖住后续页）`;

        const cancelBtn = document.createElement('button');
        cancelBtn.type = 'button';
        cancelBtn.setAttribute('data-auto-sign-ai-cancel-locate', 'true');
        cancelBtn.innerText = '取消本次 AI 定位';
        cancelBtn.className = 'as-btn as-btn--danger as-btn--full as-mt-3';
        cancelBtn.onclick = () => {
            cancelBtn.disabled = true;
            cancelBtn.innerText = '正在取消（保留已定位页预览）...';
            onCancel && onCancel();
        };

        panel.appendChild(header);
        panel.appendChild(summaryEl);
        panel.appendChild(barTrack);
        panel.appendChild(listEl);
        panel.appendChild(metaNote);
        panel.appendChild(cancelBtn);
        document.body.appendChild(panel);

        const renderList = () => {
            listEl.innerText = pages
                .map(p => {
                    const st = pageStates.get(p.pageNumber) || { text: '等待中' };
                    return `第 ${p.pageNumber}/${total} 页：${st.text}`;
                })
                .join('\n');
        };
        renderList();

        const elapsedTimer = setInterval(() => {
            elapsedEl.innerText = `${((nowPerfMs() - startedAt) / 1000).toFixed(1)}s`;
        }, 200);

        return {
            update(info = {}) {
                if (info.pageNumber && info.pageText) {
                    pageStates.set(info.pageNumber, { status: info.pageStatus || 'processing', text: info.pageText });
                }
                if (info.summaryText) {
                    summaryEl.innerText = info.summaryText;
                }
                if (Number.isFinite(info.completedCount)) {
                    const pct = Math.max(5, Math.min(100, Math.round((info.completedCount / Math.max(1, total)) * 100)));
                    barTrack.setAttribute('aria-valuenow', String(pct));
                    barFill.style.transform = `scaleX(${(pct / 100).toFixed(4)})`;
                }
                elapsedEl.innerText = `${((nowPerfMs() - startedAt) / 1000).toFixed(1)}s`;
                renderList();
            },
            close() {
                clearInterval(elapsedTimer);
                panel.remove();
            }
        };
    }

    function showMultiPageAiPreviewOverlay(multiContext) {
        removeSurveyUiOverlays(true);
        const {
            matchedPages,
            timedOutPages = [],
            cancelledPages = [],
            partialCancelled = false,
            unresolvedPages = [],
            signingRole,
            modelName,
            totalPages,
            sourceLabel
        } = multiContext;
        if (!Array.isArray(matchedPages) || !matchedPages.length) {
            return Promise.resolve({ confirmed: false, action: 'cancel', items: [] });
        }

        const previewMountStart = nowPerfMs();
        const itemsState = matchedPages.map(entry => ({
            page: entry.page,
            capture: entry.capture,
            parsed: entry.parsed,
            localCheck: entry.localCheck,
            tRenderMs: entry.tRenderMs,
            tVisionMs: entry.tVisionMs,
            tParseMs: entry.tParseMs,
            xNorm: clampNumber(entry.parsed.xNorm, 0.02, 0.98),
            yNorm: clampNumber(entry.parsed.yNorm, 0.02, 0.98),
            overlayEl: null,
            positionOverlay: null
        }));

        let activeItemIdx = 0;
        const firstBox = itemsState[0].page.canvasBox;
        try { firstBox.scrollIntoView({ behavior: 'instant', block: 'center', inline: 'center' }); } catch (e) {}

        return new Promise(resolve => {
            activeSurveyModalResolver = resolve;
            const dragCleanups = [];

            if (typeof ensureAutoSignStyles === 'function') ensureAutoSignStyles();
            const panel = document.createElement('div');
            panel.setAttribute('data-auto-sign-ai-preview-panel', 'true');
            panel.setAttribute('data-theme', 'autosign');
            panel.className = 'as-panel as-float-panel';

            const panelTitle = document.createElement('div');
            panelTitle.className = 'as-panel-heading as-panel-heading--primary';
            panelTitle.innerText = sourceLabel
                || (itemsState.length > 1
                    ? `AI 视觉定位落章前预览（已命中 ${itemsState.length} 页，请确认）`
                    : 'AI 视觉定位落章前预览（请确认）');

            const coordLine = document.createElement('div');
            coordLine.setAttribute('data-auto-sign-ai-preview-coords', 'true');
            coordLine.className = 'as-well as-tabular';

            const reasonBox = document.createElement('div');
            reasonBox.className = 'as-well as-well--info as-mt-2';

            const checkBox = document.createElement('div');
            checkBox.className = 'as-well as-well--success as-mt-2';

            const updateActiveSummary = () => {
                const item = itemsState[activeItemIdx];
                const { parsed, page, capture, localCheck } = item;
                const confText = Number.isFinite(parsed.confidence) ? `${Math.round(parsed.confidence * 100)}%` : '-';
                const scaleBase = parsed.scaleBase || { width: capture.imageWidth, height: capture.imageHeight };
                const scaleText = scaleBase?.width && scaleBase?.height ? `（图像基准 ${scaleBase.width}×${scaleBase.height}）` : '';
                coordLine.innerText = [
                    `签署角色：${signingRole || DEFAULT_AI_VISION_SIGNING_ROLE} ｜ 栏位类型：${getSlotTypeLabel(parsed.slotType)}`,
                    `模型：${modelName || DEFAULT_AI_VISION_MODEL} ｜ 置信度：${confText} ｜ 第 ${page.pageNumber}/${totalPages} 页`,
                    `归一化中心坐标：(${item.xNorm.toFixed(3)}, ${item.yNorm.toFixed(3)})${scaleText}`,
                    parsed.targetSlot ? `目标栏位：${parsed.targetSlot}` : ''
                ].filter(Boolean).join('\n');
                reasonBox.innerText = `识别依据：${parsed.basis || parsed.reason || '模型已根据版面结构定位空白签署格'}`;
                checkBox.innerText = `${localCheck?.reason || '本地安全预检通过'}（可拖动半透明预览框微调位置）`;
            };

            // Mount independent translucent preview overlay on EACH located page's own .canvasbox
            itemsState.forEach((item, idx) => {
                const { canvas, canvasBox, pageNumber } = item.page;
                const slotType = item.parsed.slotType || AI_VISION_SLOT_TYPES.SEAL;
                const isSignatureSlot = slotType === AI_VISION_SLOT_TYPES.SIGNATURE;
                const boxStyle = window.getComputedStyle(canvasBox);
                if (boxStyle.position === 'static') {
                    canvasBox.style.position = 'relative';
                }

                const overlay = document.createElement('div');
                overlay.setAttribute('data-auto-sign-ai-preview-overlay', 'true');
                overlay.setAttribute('data-auto-sign-preview-slot-type', slotType);
                overlay.setAttribute('data-auto-sign-preview-page', String(pageNumber));
                overlay.setAttribute('data-theme', 'autosign');
                overlay.className = isSignatureSlot
                    ? 'as-stamp-overlay as-stamp-overlay--signature'
                    : 'as-stamp-overlay as-stamp-overlay--seal';

                const innerRing = document.createElement('div');
                innerRing.className = 'as-stamp-inner';
                overlay.appendChild(innerRing);

                const crosshair = document.createElement('div');
                crosshair.className = 'as-stamp-crosshair';
                crosshair.setAttribute('aria-hidden', 'true');
                overlay.appendChild(crosshair);

                const badge = document.createElement('div');
                badge.className = 'as-stamp-badge';
                badge.textContent = isSignatureSlot
                    ? `AI 预签名 第${pageNumber}页（${signingRole}）`
                    : `AI 预落章 第${pageNumber}页（${signingRole}）`;
                overlay.appendChild(badge);

                const positionOverlay = () => {
                    const canvasRect = canvas.getBoundingClientRect();
                    const boxRect = canvasBox.getBoundingClientRect();
                    overlay.style.left = `${(canvasRect.left - boxRect.left) + item.xNorm * canvasRect.width}px`;
                    overlay.style.top = `${(canvasRect.top - boxRect.top) + item.yNorm * canvasRect.height}px`;
                };
                positionOverlay();
                canvasBox.appendChild(overlay);
                item.overlayEl = overlay;
                item.positionOverlay = positionOverlay;

                let dragging = false;
                const onMouseMove = event => {
                    if (!dragging) return;
                    const canvasRect = canvas.getBoundingClientRect();
                    if (canvasRect.width <= 0 || canvasRect.height <= 0) return;
                    item.xNorm = Math.round(clampNumber((event.clientX - canvasRect.left) / canvasRect.width, 0.03, 0.97) * 10000) / 10000;
                    item.yNorm = Math.round(clampNumber((event.clientY - canvasRect.top) / canvasRect.height, 0.03, 0.97) * 10000) / 10000;
                    positionOverlay();
                    if (activeItemIdx === idx) updateActiveSummary();
                };
                const onMouseUp = () => {
                    dragging = false;
                    document.removeEventListener('mousemove', onMouseMove);
                    document.removeEventListener('mouseup', onMouseUp);
                };
                overlay.onmousedown = event => {
                    event.preventDefault();
                    activeItemIdx = idx;
                    updateActiveSummary();
                    dragging = true;
                    document.addEventListener('mousemove', onMouseMove);
                    document.addEventListener('mouseup', onMouseUp);
                };
                dragCleanups.push(() => {
                    document.removeEventListener('mousemove', onMouseMove);
                    document.removeEventListener('mouseup', onMouseUp);
                    overlay.remove();
                });
            });

            panel.appendChild(panelTitle);

            // If multiple matched pages, add page-jump tabs
            if (itemsState.length > 1) {
                const chipRow = document.createElement('div');
                chipRow.setAttribute('data-auto-sign-ai-preview-page-tabs', 'true');
                chipRow.className = 'as-row as-row--wrap as-mb-2';
                itemsState.forEach((item, idx) => {
                    const chip = document.createElement('button');
                    chip.type = 'button';
                    chip.className = 'as-tab-chip';
                    chip.setAttribute('data-active', idx === 0 ? 'true' : 'false');
                    chip.setAttribute('aria-pressed', idx === 0 ? 'true' : 'false');
                    chip.innerText = `第${item.page.pageNumber}页 (${item.parsed.slotType} ${Math.round(item.parsed.confidence * 100)}%)`;
                    chip.onclick = () => {
                        activeItemIdx = idx;
                        Array.from(chipRow.children).forEach((btn, bIdx) => {
                            btn.setAttribute('data-active', bIdx === idx ? 'true' : 'false');
                            btn.setAttribute('aria-pressed', bIdx === idx ? 'true' : 'false');
                        });
                        try { item.page.canvasBox.scrollIntoView({ behavior: 'instant', block: 'center', inline: 'center' }); } catch (e) {}
                        item.positionOverlay && item.positionOverlay();
                        updateActiveSummary();
                    };
                    chipRow.appendChild(chip);
                });
                panel.appendChild(chipRow);
            }

            updateActiveSummary();
            panel.appendChild(coordLine);
            panel.appendChild(reasonBox);
            panel.appendChild(checkBox);

            // Timed-out or cancelled page explicit warnings (never auto-stamped)
            if (timedOutPages.length > 0 || (partialCancelled && cancelledPages.length > 0)) {
                const warnBox = document.createElement('div');
                warnBox.setAttribute('data-auto-sign-ai-preview-partial-warning', 'true');
                warnBox.className = 'as-well as-well--warning as-mt-2';
                const lines = [];
                timedOutPages.forEach(tp => {
                    lines.push(`注意：第 ${tp.pageNumber} 页超时，该页未定位，请用手动/原锚点（不影响已定位页）`);
                });
                if (partialCancelled && cancelledPages.length > 0) {
                    const nums = cancelledPages.map(cp => `第${cp.pageNumber}页`).join('、');
                    lines.push(`提示：已取消本次 AI 定位，已定位的 ${itemsState.length} 页保留预览；未定位页（${nums}）不落章`);
                }
                warnBox.innerText = lines.join('\n');
                panel.appendChild(warnBox);
            }

            const cleanup = () => {
                dragCleanups.forEach(fn => fn());
                panel.remove();
                activeSurveyModalResolver = null;
            };
            activeSurveyModalResolver = result => { cleanup(); resolve(result); };

            const btnRow = document.createElement('div');
            btnRow.className = 'as-grid-preview-actions';

            const confirmBtn = document.createElement('button');
            confirmBtn.type = 'button';
            confirmBtn.setAttribute('data-auto-sign-ai-preview-confirm', 'true');
            confirmBtn.innerText = itemsState.length > 1 ? `确认落章（${itemsState.length} 处）` : '确认落章';
            confirmBtn.className = 'as-btn as-btn--primary';
            confirmBtn.onclick = () => {
                const tConfirmClickAt = nowPerfMs();
                const confirmedItems = itemsState.map(item => ({
                    ...item,
                    xNorm: item.xNorm,
                    yNorm: item.yNorm
                }));
                cleanup();
                resolve({ confirmed: true, action: 'confirm', items: confirmedItems, tPreviewMountMs, tConfirmClickAt });
            };

            const manualBtn = document.createElement('button');
            manualBtn.type = 'button';
            manualBtn.setAttribute('data-auto-sign-ai-preview-manual', 'true');
            manualBtn.innerText = '改为手动';
            manualBtn.className = 'as-btn as-btn--secondary';
            manualBtn.onclick = () => {
                cleanup();
                resolve({ confirmed: false, action: 'manual', items: itemsState, tPreviewMountMs });
            };

            const cancelBtn = document.createElement('button');
            cancelBtn.type = 'button';
            cancelBtn.setAttribute('data-auto-sign-ai-preview-cancel', 'true');
            cancelBtn.innerText = '取消';
            cancelBtn.className = 'as-btn as-btn--danger';
            cancelBtn.onclick = () => {
                cleanup();
                resolve({ confirmed: false, action: 'cancel', items: itemsState, tPreviewMountMs });
            };

            btnRow.appendChild(confirmBtn);
            btnRow.appendChild(manualBtn);
            btnRow.appendChild(cancelBtn);
            panel.appendChild(btnRow);
            if (unresolvedPages.length > 0) {
                const pendingNote = document.createElement('div');
                pendingNote.className = 'as-well as-well--warning as-mt-2';
                pendingNote.innerText = `尚有未完成页面：${unresolvedPages.map(page => `第${page.pageNumber}页（${page.summary || page.status}）`).join('；')}。确认后仅放置已定位页，不自动提交文件；请手动补齐后签署。`;
                panel.appendChild(pendingNote);
            }
            document.body.appendChild(panel);
            const tPreviewMountMs = Math.round((nowPerfMs() - previewMountStart) * 100) / 100;
            panel.setAttribute('data-auto-sign-preview-mount-ms', String(tPreviewMountMs));
        });
    }

    async function locateSurveySlotAcrossPages(detection, config) {
        const locateStartPerf = nowPerfMs();
        const pages = getSurveyCandidatePages();
        if (!pages.length) {
            return { ok: false, code: 'missing_canvas', reason: '未找到可用的勘察报告签章画布区域', confidence: null, scannedPages: [] };
        }
        const visiblePage = pickSurveyTargetPageBox() || pages[0];
        const scanOrder = buildSurveyPageScanOrder(pages, visiblePage.pageNumber);
        const cancelContext = { cancelled: false, abortFns: [] };
        activeSurveyCancelContext = cancelContext;

        const progressPanel = createSurveyProgressPanel(scanOrder, config, () => {
            if (cancelContext.cancelled) return;
            cancelContext.cancelled = true;
            const aborters = cancelContext.abortFns.slice();
            cancelContext.abortFns.length = 0;
            aborters.forEach(fn => { try { fn(); } catch (e) {} });
        });
        cancelContext.abortFns.push(() => progressPanel.close());

        const scannedPages = [];
        const matchedPages = [];
        const timedOutPages = [];
        const cancelledPages = [];
        const perPageMetrics = [];
        let rejectedHazard = null;
        let completedCount = 0;

        try {
            // Step 1: 先并行预渲染全部 N 页截图（固定缩放基准，互不干扰坐标映射）
            setStatus(`正在预渲染 ${scanOrder.length} 页勘察报告截图...`, 'running');
            const { captures, totalPreRenderMs } = await preRenderSurveyPageScreenshots(scanOrder, config.captureQuality, cancelContext);

            for (const { page, capture } of captures) {
                if (capture.ok) {
                    progressPanel.update({
                        pageNumber: page.pageNumber,
                        pageStatus: 'ready',
                        pageText: `截图就绪（${capture.imageWidth}×${capture.imageHeight}，${capture.tRenderMs}ms）`,
                        completedCount
                    });
                }
            }

            // Step 2: 逐页串行送入内网视觉模型，每页独立超时回退且不拖住后续页
            for (let idx = 0; idx < captures.length; idx += 1) {
                const { page, capture } = captures[idx];
                if (cancelContext.cancelled || !isSurveyDocumentCurrent(detection)) {
                    cancelContext.cancelled = true;
                    cancelledPages.push({ pageNumber: page.pageNumber });
                    scannedPages.push({ pageNumber: page.pageNumber, status: 'cancelled_unlocated', summary: '已取消，未定位不落章' });
                    continue;
                }
                if (!capture.ok) {
                    completedCount += 1;
                    scannedPages.push({ pageNumber: page.pageNumber, status: capture.reasonCode, summary: capture.reason });
                    perPageMetrics.push({ pageNumber: page.pageNumber, status: capture.reasonCode, tRenderMs: capture.tRenderMs || 0, tVisionMs: 0, tParseMs: 0, imageBytes: 0 });
                    if (!rejectedHazard) {
                        rejectedHazard = { code: capture.reasonCode, reason: capture.reason, confidence: null, slotType: '' };
                    }
                    continue;
                }

                const stepSummary = `第 ${idx + 1}/${scanOrder.length} 页处理中（第 ${page.pageNumber} 页）· 已完成 ${completedCount}/${scanOrder.length} 页 · 已命中 ${matchedPages.length} 页`;
                setStatus(`AI 定位：第 ${idx + 1}/${scanOrder.length} 页（已完成 ${completedCount}/${scanOrder.length}）`, 'running');
                progressPanel.update({
                    pageNumber: page.pageNumber,
                    pageStatus: 'processing',
                    pageText: '视觉模型分析中...',
                    summaryText: stepSummary,
                    completedCount
                });

                const textContext = collectPageTextContext(detection, page.canvasBox);
                const messages = buildSurveyVisionLocatePrompt(
                    { ...textContext, imageDataUrl: capture.dataUrl, imageWidth: capture.imageWidth, imageHeight: capture.imageHeight },
                    page.pageNumber,
                    page.totalPages
                );
                const apiResp = await sendAiVisionChatCompletion(config, messages, config.timeoutMs, cancelContext);
                const tVisionMs = Number(apiResp.latencyMs) || 0;

                if (apiResp.cancelled || cancelContext.cancelled) {
                    cancelledPages.push({ pageNumber: page.pageNumber });
                    scannedPages.push({ pageNumber: page.pageNumber, status: 'cancelled_unlocated', summary: '已取消，未定位不落章' });
                    perPageMetrics.push({ pageNumber: page.pageNumber, status: 'cancelled', tRenderMs: capture.tRenderMs, tVisionMs, tParseMs: 0, imageBytes: capture.imageBytes, imageWidth: capture.imageWidth, imageHeight: capture.imageHeight });
                    progressPanel.update({
                        pageNumber: page.pageNumber,
                        pageStatus: 'cancelled',
                        pageText: '已取消（未定位不落章）',
                        completedCount
                    });
                    continue;
                }

                if (!apiResp.ok) {
                    // 单页超时立刻回退为「该页未定位，请用手动/原锚点」，绝不拖住后续页！
                    if (apiResp.errorCode === 'timeout') {
                        completedCount += 1;
                        const timeoutMsg = `超时（>${Math.round(config.timeoutMs / 1000)}s）：该页未定位，请用手动/原锚点`;
                        timedOutPages.push({ pageNumber: page.pageNumber, reason: timeoutMsg, tVisionMs });
                        scannedPages.push({ pageNumber: page.pageNumber, status: 'timeout', summary: timeoutMsg });
                        perPageMetrics.push({ pageNumber: page.pageNumber, status: 'timeout', tRenderMs: capture.tRenderMs, tVisionMs, tParseMs: 0, imageBytes: capture.imageBytes, imageWidth: capture.imageWidth, imageHeight: capture.imageHeight });
                        progressPanel.update({
                            pageNumber: page.pageNumber,
                            pageStatus: 'timeout',
                            pageText: timeoutMsg,
                            summaryText: `第 ${page.pageNumber} 页超时已跳过 · 已完成 ${completedCount}/${scanOrder.length} 页`,
                            completedCount
                        });
                        addAutoSignEvent('survey_vision_page_timeout', { pageNumber: page.pageNumber, timeoutMs: config.timeoutMs, tVisionMs }, 'warn');
                        continue;
                    }
                    // 鉴权失败 / 断网 / 非内网地址属于全局错误，直接中止并回退
                    progressPanel.close();
                    activeSurveyCancelContext = null;
                    return { ok: false, code: apiResp.errorCode, reason: apiResp.reason, confidence: null, scannedPages };
                }

                const parseStart = nowPerfMs();
                const parsed = parseVisionLocateResponse(apiResp.content, capture.imageWidth, capture.imageHeight);
                if (!parsed.ok) {
                    const tParseMs = Math.round((nowPerfMs() - parseStart) * 100) / 100;
                    completedCount += 1;
                    if (!rejectedHazard) {
                        rejectedHazard = { code: parsed.errorCode, reason: `第 ${page.pageNumber} 页：${parsed.reason}`, confidence: null, slotType: '' };
                    }
                    scannedPages.push({ pageNumber: page.pageNumber, status: 'invalid', summary: parsed.reason });
                    perPageMetrics.push({ pageNumber: page.pageNumber, status: 'invalid', tRenderMs: capture.tRenderMs, tVisionMs, tParseMs, imageBytes: capture.imageBytes, imageWidth: capture.imageWidth, imageHeight: capture.imageHeight });
                    progressPanel.update({ pageNumber: page.pageNumber, pageStatus: 'invalid', pageText: '返回不可解析（已回退）', completedCount });
                    continue;
                }

                if (parsed.status === 'not_found') {
                    const tParseMs = Math.round((nowPerfMs() - parseStart) * 100) / 100;
                    completedCount += 1;
                    scannedPages.push({ pageNumber: page.pageNumber, status: 'not_found', summary: parsed.basis });
                    perPageMetrics.push({ pageNumber: page.pageNumber, status: 'not_found', tRenderMs: capture.tRenderMs, tVisionMs, tParseMs, imageBytes: capture.imageBytes, imageWidth: capture.imageWidth, imageHeight: capture.imageHeight, confidence: 0 });
                    progressPanel.update({
                        pageNumber: page.pageNumber,
                        pageStatus: 'not_found',
                        pageText: `无「${config.signingRole}」栏位 (not_found，${Math.round(tVisionMs)}ms)`,
                        completedCount
                    });
                    addAutoSignEvent('survey_vision_page_not_found', { pageNumber: page.pageNumber, totalPages: page.totalPages, signingRole: config.signingRole, basis: parsed.basis }, 'info');
                    continue;
                }

                const localCheck = inspectTargetRegionLocally(page.canvas, page.canvasBox, parsed.xNorm, parsed.yNorm, capture.existingOverlays);
                const safety = evaluateSurveyVisionSafety(parsed, localCheck, config.minConfidence, config.signingRole, config.slotTypePref);
                const tParseMs = Math.round((nowPerfMs() - parseStart) * 100) / 100;
                completedCount += 1;

                if (safety.safe) {
                    matchedPages.push({ page, capture, parsed, localCheck, tRenderMs: capture.tRenderMs, tVisionMs, tParseMs });
                    scannedPages.push({ pageNumber: page.pageNumber, status: 'matched', summary: `${parsed.targetSlot} (${parsed.slotType}, ${Math.round(parsed.confidence * 100)}%)` });
                    perPageMetrics.push({ pageNumber: page.pageNumber, status: 'matched', tRenderMs: capture.tRenderMs, tVisionMs, tParseMs, imageBytes: capture.imageBytes, imageWidth: capture.imageWidth, imageHeight: capture.imageHeight, confidence: parsed.confidence, slotType: parsed.slotType });
                    progressPanel.update({
                        pageNumber: page.pageNumber,
                        pageStatus: 'matched',
                        pageText: `已命中 ${parsed.targetSlot}（${parsed.slotType}，${Math.round(parsed.confidence * 100)}%，${Math.round(tVisionMs)}ms）`,
                        completedCount
                    });
                    continue;
                }

                scannedPages.push({ pageNumber: page.pageNumber, status: safety.code, summary: safety.reason });
                perPageMetrics.push({ pageNumber: page.pageNumber, status: safety.code, tRenderMs: capture.tRenderMs, tVisionMs, tParseMs, imageBytes: capture.imageBytes, imageWidth: capture.imageWidth, imageHeight: capture.imageHeight, confidence: parsed.confidence });
                progressPanel.update({ pageNumber: page.pageNumber, pageStatus: safety.code, pageText: `已拦截回退（${safety.code}）`, completedCount });
                if (!rejectedHazard) {
                    rejectedHazard = {
                        code: safety.code,
                        reason: pages.length > 1 ? `第 ${page.pageNumber} 页：${safety.reason}` : safety.reason,
                        confidence: parsed.confidence,
                        slotType: parsed.slotType || ''
                    };
                }
            }

            const totalLocateWallMs = Math.round((nowPerfMs() - locateStartPerf) * 100) / 100;
            const perfMetrics = {
                fileName: detection.fileName,
                totalPages: pages.length,
                signingRole: config.signingRole,
                captureQuality: config.captureQuality,
                maxSide: getCaptureQualityPreset(config.captureQuality).maxSide,
                timeoutMs: config.timeoutMs,
                strategy: 'parallel_prerender_then_serial_vision',
                totalPreRenderMs,
                totalRenderMs: Math.round(perPageMetrics.reduce((s, p) => s + (p.tRenderMs || 0), 0) * 100) / 100,
                totalVisionMs: Math.round(perPageMetrics.reduce((s, p) => s + (p.tVisionMs || 0), 0) * 100) / 100,
                totalParseMs: Math.round(perPageMetrics.reduce((s, p) => s + (p.tParseMs || 0), 0) * 100) / 100,
                totalLocateWallMs,
                matchedCount: matchedPages.length,
                timedOutCount: timedOutPages.length,
                cancelledCount: cancelledPages.length,
                perPage: perPageMetrics
            };

            if (!isSurveyDocumentCurrent(detection)) {
                return { ok: false, cancelled: true, code: 'context_changed', reason: '签署已停止或文件页面已切换，已取消本次定位', scannedPages, perfMetrics };
            }

            if (matchedPages.length > 0) {
                return {
                    ok: true,
                    partialCancelled: cancelContext.cancelled,
                    matchedPages,
                    timedOutPages,
                    cancelledPages,
                    scannedPages,
                    perfMetrics
                };
            }

            if (cancelContext.cancelled) {
                return {
                    ok: false,
                    cancelled: true,
                    code: 'cancelled',
                    reason: '用户已取消本次 AI 定位（当前无已定位页，未落章）',
                    confidence: null,
                    scannedPages,
                    perfMetrics
                };
            }

            if (rejectedHazard) {
                return {
                    ok: false,
                    code: rejectedHazard.code,
                    reason: rejectedHazard.reason,
                    confidence: rejectedHazard.confidence,
                    slotType: rejectedHazard.slotType,
                    timedOutPages,
                    scannedPages,
                    perfMetrics
                };
            }

            if (timedOutPages.length > 0) {
                const nums = timedOutPages.map(t => `第${t.pageNumber}页`).join('、');
                return {
                    ok: false,
                    code: 'timeout',
                    reason: `${nums}视觉定位超时（>${Math.round(config.timeoutMs / 1000)}s），其余页未命中当前角色「${config.signingRole}」：请用手动/原锚点`,
                    confidence: null,
                    slotType: '',
                    timedOutPages,
                    scannedPages,
                    perfMetrics
                };
            }

            const pageNotes = scannedPages.map(item => `第${item.pageNumber}页(${item.status})`).join('、');
            return {
                ok: false,
                code: 'not_found',
                reason: `已扫描全部 ${pages.length} 页，均未找到匹配当前签署角色「${config.signingRole}」的签署栏位（not_found），已中止自动落章`,
                confidence: null,
                slotType: '',
                scannedSummary: pageNotes,
                scannedPages,
                perfMetrics
            };
        } catch (error) {
            return { ok: false, code: 'locate_exception', reason: '页面截图或定位分析异常，请使用手动或原位置模板', confidence: null, scannedPages };
        } finally {
            progressPanel.close();
            cancelContext.abortFns.length = 0;
            if (activeSurveyCancelContext === cancelContext) {
                activeSurveyCancelContext = null;
            }
        }
    }

    function isSurveyDocumentCurrent(detection) {
        if (!isRunning || manualStopped) return false;
        if (detection.pageUrl && detection.pageUrl !== window.location.href) return false;
        if (detection.signatureModule && (!detection.signatureModule.isConnected
            || document.querySelector(SELECTORS.signatureModule) !== detection.signatureModule)) return false;
        if (detection.fileElement) {
            if (getCurrentProcessingFile() !== detection.fileElement) return false;
            const selected = Array.from(document.querySelectorAll(SELECTORS.fileListItem))
                .filter(file => file.matches('.is-active, .active, .current, .selected') || file.getAttribute('aria-selected') === 'true');
            if (selected.length === 1 && selected[0] !== detection.fileElement) return false;
        }
        return detectSurveyReportDocument().fileName === detection.fileName;
    }

    function validateSurveyStampTarget(detection, canvas, canvasBox, xNorm, yNorm) {
        if (!isSurveyDocumentCurrent(detection) || !canvas?.isConnected || !canvasBox?.isConnected) {
            return { safe: false, reason: '签署已停止或文件页面已切换，已取消自动落章' };
        }
        const rect = canvas.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0 || !Number.isFinite(xNorm) || !Number.isFinite(yNorm)) {
            return { safe: false, reason: '目标签章画布不可用，已暂停等待人工处理' };
        }
        return inspectTargetRegionLocally(canvas, canvasBox, xNorm, yNorm);
    }

    async function handleSurveyReportSignProcess(signatureModuleNow, detection) {
        detection = { ...detection, pageUrl: window.location.href, fileElement: getCurrentProcessingFile(), signatureModule: signatureModuleNow };
        const config = getAiVisionConfig();
        const capability = getEffectiveAiVisionCapability(config);
        const rememberChoice = getSurveyPromptRememberChoice();
        const savedDefaultChoice = getSurveyPromptDefaultChoice();
        let userChoice = SURVEY_PROMPT_CHOICES.ASK;

        if (isSurveyPromptSuppressedThisSession()) {
            userChoice = SURVEY_PROMPT_CHOICES.DISMISS;
        } else if (rememberChoice && (savedDefaultChoice === SURVEY_PROMPT_CHOICES.AI || savedDefaultChoice === SURVEY_PROMPT_CHOICES.MANUAL)) {
            userChoice = savedDefaultChoice;
        } else {
            setStatus(`检测到疑似勘察报告（${detection.matchedKeyword}，角色：${config.signingRole}），等待确认定位方式...`, 'waiting');
            const promptResult = await showSurveyReportPromptDialog(detection, capability);
            if (!promptResult || promptResult.cancelled || !isSurveyDocumentCurrent(detection)) {
                return { handled: true, signed: false };
            }
            userChoice = promptResult.choice;
            if (promptResult.choice === SURVEY_PROMPT_CHOICES.DISMISS) {
                setSurveyPromptSuppressedThisSession(true);
            } else {
                setSurveyPromptRememberChoice(Boolean(promptResult.rememberChoice));
                setSurveyPromptDefaultChoice(promptResult.rememberChoice ? promptResult.choice : SURVEY_PROMPT_CHOICES.ASK);
            }
        }

        if (userChoice === SURVEY_PROMPT_CHOICES.DISMISS) {
            appendSignAuditLedger({
                fileName: detection.fileName,
                matchedKeyword: detection.matchedKeyword,
                signingRole: config.signingRole,
                modelName: config.model,
                aiStatus: 'skipped_by_user',
                confidence: null,
                finalSource: getSignPlacementMode() === SIGN_PLACEMENT_MODES.TEMPLATE ? LEDGER_FINAL_SOURCES.ANCHOR : LEDGER_FINAL_SOURCES.MANUAL,
                reason: '用户选择本次不再提示，转由原签章流程处理'
            });
            return { handled: false, signed: false };
        }

        if (userChoice === SURVEY_PROMPT_CHOICES.MANUAL) {
            appendSignAuditLedger({
                fileName: detection.fileName,
                matchedKeyword: detection.matchedKeyword,
                signingRole: config.signingRole,
                modelName: config.model,
                aiStatus: 'manual',
                confidence: null,
                finalSource: LEDGER_FINAL_SOURCES.MANUAL,
                reason: rememberChoice ? '按用户已记住策略交由手动定位' : '用户选择手动定位落章'
            });
            stopProcess(true);
            setStatus(`勘察报告“${detection.fileName}”已切换为手动定位，请手动落章后提交`, 'waiting');
            return { handled: true, signed: false };
        }

        const executeSafeFallback = async (code, reason, confidence = null, extra = {}) => {
            const anchorFallback = await tryDeterministicAnchorFallback();
            if (!isSurveyDocumentCurrent(detection)) return { handled: true, signed: false };
            setStatus(`AI 视觉定位回退：${reason}`, 'error');
            const decision = await showSurveyFallbackPanel({
                code,
                reason,
                fileName: detection.fileName,
                signingRole: config.signingRole,
                modelName: config.model,
                scannedSummary: extra.scannedSummary || '',
                anchorFallback
            });
            if (!isSurveyDocumentCurrent(detection)) return { handled: true, signed: false };

            if (decision?.action === 'use_anchor' && anchorFallback.available) {
                const { match, template, pageNumber, totalPages } = anchorFallback;
                const previewRes = await showAiStampPreviewOverlay({
                    canvas: match.canvas,
                    canvasBox: match.canvasBox,
                    xNorm: match.targetXRatio,
                    yNorm: match.targetYRatio,
                    confidence: null,
                    basis: `已从 AI 安全回退至表格锚点模板“${template.name}”（原因：${reason}）`,
                    reason: `已从 AI 安全回退至表格锚点模板“${template.name}”（原因：${reason}）`,
                    targetSlot: template.name,
                    signingRole: config.signingRole,
                    slotType: AI_VISION_SLOT_TYPES.SEAL,
                    modelName: `${config.model} → 表格锚点兜底`,
                    pageNumber,
                    totalPages,
                    localCheck: inspectTargetRegionLocally(match.canvas, match.canvasBox, match.targetXRatio, match.targetYRatio, []),
                    sourceLabel: '安全回退：表格锚点落章前预览（请确认）'
                });
                if (!previewRes?.confirmed) {
                    appendSignAuditLedger({
                        fileName: detection.fileName,
                        matchedKeyword: detection.matchedKeyword,
                        signingRole: config.signingRole,
                        slotType: extra.slotType || '',
                        modelName: config.model,
                        aiStatus: 'fallback',
                        confidence,
                        finalSource: LEDGER_FINAL_SOURCES.MANUAL,
                        fallbackReason: `${reason}；用户取消表格锚点预览并转为手动`
                    });
                    stopProcess(true);
                    setStatus('已取消回退落章，请手动定位', 'idle');
                    return { handled: true, signed: false };
                }
                return await executeConfirmedSurveyStamp({
                    signatureModuleNow,
                    detection,
                    config,
                    canvas: match.canvas,
                    canvasBox: match.canvasBox,
                    xNorm: previewRes.xNorm,
                    yNorm: previewRes.yNorm,
                    pageNumber,
                    confidence,
                    slotType: AI_VISION_SLOT_TYPES.SEAL,
                    aiStatus: 'fallback',
                    finalSource: LEDGER_FINAL_SOURCES.ANCHOR,
                    basis: `表格锚点模板“${template.name}”兜底落章`,
                    reason: `表格锚点模板“${template.name}”兜底落章`,
                    fallbackReason: reason
                });
            }

            appendSignAuditLedger({
                fileName: detection.fileName,
                matchedKeyword: detection.matchedKeyword,
                signingRole: config.signingRole,
                slotType: extra.slotType || '',
                modelName: config.model,
                aiStatus: 'fallback',
                confidence,
                finalSource: LEDGER_FINAL_SOURCES.MANUAL,
                fallbackReason: reason
            });
            stopProcess(true);
            setStatus(`AI 定位已回退至手动模式：${reason}`, 'waiting');
            return { handled: true, signed: false };
        };

        // 严格三条件门禁校验：①命中勘察报告 ②用户选AI ③视觉能力已确认可用
        const gate = canInvokeSurveyAiVision({ detection, userChoice, capability, config });
        if (!gate.allowed) {
            return await executeSafeFallback(gate.reasonCode, gate.reason, null);
        }

        const locateResult = await locateSurveySlotAcrossPages(detection, config);
        if (!isSurveyDocumentCurrent(detection)) return { handled: true, signed: false };
        if (locateResult.perfMetrics) {
            window.__AUTOSIGN_LAST_PERF_METRICS__ = locateResult.perfMetrics;
        }
        if (locateResult.cancelled) {
            appendSignAuditLedger({
                fileName: detection.fileName,
                matchedKeyword: detection.matchedKeyword,
                signingRole: config.signingRole,
                modelName: config.model,
                aiStatus: 'manual',
                confidence: null,
                finalSource: LEDGER_FINAL_SOURCES.MANUAL,
                fallbackReason: locateResult.reason || '用户已取消本次 AI 定位，未落章'
            });
            stopProcess(true);
            setStatus(locateResult.reason || '已取消本次 AI 定位（未落章）', 'idle');
            return { handled: true, signed: false };
        }
        if (!locateResult.ok) {
            const scannedSummary = locateResult.scannedSummary || (locateResult.scannedPages || [])
                .map(item => `第${item.pageNumber}页(${item.status})`)
                .join('、');
            return await executeSafeFallback(locateResult.code, locateResult.reason, locateResult.confidence ?? null, {
                slotType: locateResult.slotType || '',
                scannedSummary
            });
        }

        const { matchedPages, timedOutPages = [], cancelledPages = [], partialCancelled = false, perfMetrics } = locateResult;
        const unresolvedPages = (locateResult.scannedPages || []).filter(page => !['matched', 'not_found'].includes(page.status));
        const firstEntry = matchedPages[0];

        // 落章前半透明预览与人工确认（支持单页或多页独立预览，取消后已定位页仍保留预览）
        const previewStatusText = matchedPages.length > 1
            ? `AI 已定位 ${matchedPages.length} 页（角色：${config.signingRole}），请确认落章`
            : `AI 已定位第 ${firstEntry.page.pageNumber}/${firstEntry.page.totalPages} 页（${firstEntry.parsed.slotType} · ${Math.round(firstEntry.parsed.confidence * 100)}%），请确认落章`;
        setStatus(previewStatusText, 'waiting');

        const previewResult = await showMultiPageAiPreviewOverlay({
            matchedPages,
            timedOutPages,
            cancelledPages,
            partialCancelled,
            unresolvedPages,
            signingRole: config.signingRole,
            modelName: config.model,
            totalPages: firstEntry.page.totalPages
        });

        if (!isSurveyDocumentCurrent(detection)) return { handled: true, signed: false };
        if (perfMetrics) {
            perfMetrics.tPreviewMountMs = previewResult?.tPreviewMountMs || 0;
            perfMetrics.totalParseAndPreviewMs = Math.round((perfMetrics.totalParseMs + perfMetrics.tPreviewMountMs) * 100) / 100;
            perfMetrics.totalLocateToPreviewMs = Math.round((perfMetrics.totalLocateWallMs + perfMetrics.tPreviewMountMs) * 100) / 100;
            window.__AUTOSIGN_LAST_PERF_METRICS__ = perfMetrics;
        }

        if (!previewResult || !previewResult.confirmed) {
            appendSignAuditLedger({
                fileName: detection.fileName,
                matchedKeyword: detection.matchedKeyword,
                signingRole: config.signingRole,
                slotType: firstEntry.parsed.slotType,
                modelName: config.model,
                aiStatus: 'manual',
                confidence: firstEntry.parsed.confidence,
                finalSource: LEDGER_FINAL_SOURCES.MANUAL,
                position: { pageNumber: firstEntry.page.pageNumber, xRatio: firstEntry.parsed.xNorm, yRatio: firstEntry.parsed.yNorm },
                basis: firstEntry.parsed.basis,
                reason: firstEntry.parsed.reason,
                fallbackReason: previewResult?.action === 'manual' ? '用户在落章前预览阶段选择改为手动定位' : '用户在落章前预览阶段取消签署'
            });
            stopProcess(true);
            setStatus('已取消自动落章，请手动定位签章', 'idle');
            return { handled: true, signed: false };
        }

        return await executeConfirmedSurveyStamps({
            signatureModuleNow,
            detection,
            config,
            confirmedItems: previewResult.items,
            tConfirmClickAt: previewResult.tConfirmClickAt,
            perfMetrics,
            timedOutPages,
            cancelledPages,
            partialCancelled,
            unresolvedPages
        });
    }

    async function executeConfirmedSurveyStamps({
        signatureModuleNow,
        detection,
        config,
        confirmedItems,
        tConfirmClickAt,
        perfMetrics,
        timedOutPages = [],
        cancelledPages = [],
        partialCancelled = false,
        unresolvedPages = []
    }) {
        const confirmStart = Number.isFinite(tConfirmClickAt) ? tConfirmClickAt : nowPerfMs();
        const perStampMetrics = [];
        let overallProofreadStatus = 'passed';

        for (const item of confirmedItems) {
            const { canvas, canvasBox, pageNumber } = item.page;
            const singleStampStart = nowPerfMs();
            try { canvasBox.scrollIntoView({ behavior: 'instant', block: 'center', inline: 'center' }); } catch (e) {}
            const preflight = validateSurveyStampTarget(detection, canvas, canvasBox, item.xNorm, item.yNorm);
            if (!preflight.safe) {
                stopProcess(true);
                setStatus(preflight.reason, 'waiting');
                return { handled: true, signed: false };
            }
            const initialOverlays = new Set(document.querySelectorAll(SELECTORS.signatureOverlay));
            const liveRect = canvas.getBoundingClientRect();
            const coords = convertNormalizedToPageCoords(item.xNorm, item.yNorm, liveRect);
            setStatus(`正在第 ${pageNumber} 页执行落章操作...`, 'running');
            try { signatureModuleNow.click(); } catch (e) { try { signatureModuleNow.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })); } catch (e2) {} }
            simulateClick(canvas, coords.clientX, coords.clientY);
            const tStampPlacedMs = Math.round((nowPerfMs() - singleStampStart) * 100) / 100;
            perStampMetrics.push({ pageNumber, tStampPlacedMs });

            // 保留「落章后、确认签署前」视觉校对钩子（压字/盖偏/遮关键字段）
            setStatus(`正在对第 ${pageNumber} 页执行落章后视觉校对...`, 'running');
            const proofread = await runPostStampVisualProofreadHook({
                canvas,
                canvasBox,
                targetXNorm: item.xNorm,
                targetYNorm: item.yNorm,
                initialOverlays
            });
            if (!isSurveyDocumentCurrent(detection)) return { handled: true, signed: false };

            if (!proofread.passed) {
                overallProofreadStatus = 'warned';
                setStatus(`第 ${pageNumber} 页落章后视觉校对发现异常，已暂停等待人工确认`, 'waiting');
                const warningChoice = await showPostStampProofreadWarning(proofread);
                if (!isSurveyDocumentCurrent(detection)) return { handled: true, signed: false };
                if (!warningChoice?.proceed) {
                    appendSignAuditLedger({
                        fileName: detection.fileName,
                        matchedKeyword: detection.matchedKeyword,
                        signingRole: config.signingRole,
                        slotType: item.parsed.slotType || '',
                        modelName: config.model,
                        aiStatus: 'fallback',
                        confidence: item.parsed.confidence,
                        finalSource: LEDGER_FINAL_SOURCES.MANUAL,
                        position: { pageNumber, xRatio: item.xNorm, yRatio: item.yNorm },
                        basis: item.parsed.basis,
                        reason: item.parsed.reason,
                        fallbackReason: `第 ${pageNumber} 页落章后视觉校对拦截：${proofread.issues.join('；')}`,
                        proofreadStatus: 'warned'
                    });
                    stopProcess(true);
                    setStatus('已按视觉校对结果暂停签署，请人工调整落章位置', 'waiting');
                    return { handled: true, signed: false };
                }
            }
        }

        const totalConfirmToStampMs = Math.round((nowPerfMs() - confirmStart) * 100) / 100;

        if (unresolvedPages.length > 0) {
            confirmedItems.forEach(item => appendSignAuditLedger({
                fileName: detection.fileName,
                matchedKeyword: detection.matchedKeyword,
                signingRole: config.signingRole,
                modelName: config.model,
                aiStatus: 'pending_manual',
                finalSource: LEDGER_FINAL_SOURCES.AI,
                confidence: item.parsed.confidence,
                position: { pageNumber: item.page.pageNumber, xRatio: item.xNorm, yRatio: item.yNorm },
                fallbackReason: '已放置签章，其他页面待人工补齐，尚未提交签署'
            }));
            unresolvedPages.forEach(page => appendSignAuditLedger({
                fileName: detection.fileName,
                matchedKeyword: detection.matchedKeyword,
                signingRole: config.signingRole,
                modelName: config.model,
                aiStatus: 'fallback',
                finalSource: LEDGER_FINAL_SOURCES.MANUAL,
                position: { pageNumber: page.pageNumber, xRatio: null, yRatio: null },
                fallbackReason: page.summary || page.status
            }));
            stopProcess(true);
            setStatus(`已放置 ${confirmedItems.length} 页签章，仍有 ${unresolvedPages.length} 页未完成；未提交签署，请手动补齐后确认`, 'waiting');
            return { handled: true, signed: false };
        }

        if (!isSurveyDocumentCurrent(detection)) return { handled: true, signed: false };
        setStatus('正在查找确认签署按钮...', 'running');
        const confirmButton = await waitForClickableElementByText(SELECTORS.primaryButton, '确认签署', 10000);
        if (!isSurveyDocumentCurrent(detection)) return { handled: true, signed: false };
        if (!confirmButton) {
            setStatus('未找到确认签署按钮，请刷新页面后重试', 'error');
            return { handled: true, signed: false };
        }
        setStatus('正在提交当前文件签名...', 'running');
        confirmButton.click();

        setStatus('正在等待签名确认弹窗...', 'running');
        const confirmDialog = await waitForMessageBoxButtonByText(['确定', '确认'], 10000);
        if (!isSurveyDocumentCurrent(detection)) return { handled: true, signed: false };
        if (!confirmDialog) {
            setStatus('未找到确认弹窗按钮，请检查浏览器是否拦截弹窗', 'error');
            return { handled: true, signed: false };
        }
        setStatus('正在确认当前文件签名...', 'running');
        confirmDialog.click();

        const totalConfirmToSignedMs = Math.round((nowPerfMs() - confirmStart) * 100) / 100;
        if (perfMetrics) {
            perfMetrics.perStampMetrics = perStampMetrics;
            perfMetrics.totalConfirmToStampMs = totalConfirmToStampMs;
            perfMetrics.totalConfirmToSignedMs = totalConfirmToSignedMs;
            perfMetrics.totalEndToEndMs = Math.round(((perfMetrics.totalLocateToPreviewMs || 0) + totalConfirmToSignedMs) * 100) / 100;
            window.__AUTOSIGN_LAST_PERF_METRICS__ = perfMetrics;
            addAutoSignEvent('survey_vision_perf_metrics', {
                totalPages: perfMetrics.totalPages,
                captureQuality: perfMetrics.captureQuality,
                totalRenderMs: perfMetrics.totalRenderMs,
                totalVisionMs: perfMetrics.totalVisionMs,
                totalParseAndPreviewMs: perfMetrics.totalParseAndPreviewMs,
                totalConfirmToStampMs: perfMetrics.totalConfirmToStampMs,
                totalEndToEndMs: perfMetrics.totalEndToEndMs
            }, 'info');
        }

        confirmedItems.forEach(item => {
            appendSignAuditLedger({
                fileName: detection.fileName,
                matchedKeyword: detection.matchedKeyword,
                signingRole: config.signingRole,
                slotType: item.parsed.slotType || '',
                modelName: config.model,
                aiStatus: 'success',
                confidence: item.parsed.confidence,
                finalSource: LEDGER_FINAL_SOURCES.AI,
                position: { pageNumber: item.page.pageNumber, xRatio: item.xNorm, yRatio: item.yNorm },
                basis: item.parsed.basis,
                reason: item.parsed.reason,
                fallbackReason: partialCancelled ? '其余未定位页已按用户取消跳过' : '',
                proofreadStatus: overallProofreadStatus
            });
        });

        timedOutPages.forEach(tp => {
            appendSignAuditLedger({
                fileName: detection.fileName,
                matchedKeyword: detection.matchedKeyword,
                signingRole: config.signingRole,
                modelName: config.model,
                aiStatus: 'fallback',
                confidence: null,
                finalSource: LEDGER_FINAL_SOURCES.MANUAL,
                position: { pageNumber: tp.pageNumber, xRatio: null, yRatio: null },
                fallbackReason: `第 ${tp.pageNumber} 页${tp.reason}`
            });
        });

        setStatus('当前文件签名成功', 'success');
        markSelectedFileSignedLocally();
        return { handled: true, signed: true };
    }

    async function executeConfirmedSurveyStamp({
        signatureModuleNow,
        detection,
        config,
        canvas,
        canvasBox,
        xNorm,
        yNorm,
        pageNumber,
        confidence,
        slotType,
        aiStatus,
        finalSource,
        basis,
        reason,
        fallbackReason
    }) {
        try { canvasBox.scrollIntoView({ behavior: 'instant', block: 'center', inline: 'center' }); } catch (e) {}
        await new Promise(resolve => setTimeout(resolve, 100));
        const preflight = validateSurveyStampTarget(detection, canvas, canvasBox, xNorm, yNorm);
        if (!preflight.safe) {
            stopProcess(true);
            setStatus(preflight.reason, 'waiting');
            return { handled: true, signed: false };
        }
        const initialOverlays = new Set(document.querySelectorAll(SELECTORS.signatureOverlay));
        const liveRect = canvas.getBoundingClientRect();
        const coords = convertNormalizedToPageCoords(xNorm, yNorm, liveRect);
        setStatus('正在执行签名操作...', 'running');
        try { signatureModuleNow.click(); } catch (e) { try { signatureModuleNow.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })); } catch (e2) {} }
        simulateClick(canvas, coords.clientX, coords.clientY);

        // 保留「落章后、确认签署前」视觉校对钩子（压字/盖偏/遮关键字段）
        setStatus('正在执行落章后视觉校对（检查压字/盖偏/关键字段遮挡）...', 'running');
        const proofread = await runPostStampVisualProofreadHook({
            canvas,
            canvasBox,
            targetXNorm: xNorm,
            targetYNorm: yNorm,
            initialOverlays
        });
        if (!isSurveyDocumentCurrent(detection)) return { handled: true, signed: false };

        let proofreadStatus = 'passed';
        if (!proofread.passed) {
            proofreadStatus = 'warned';
            setStatus('落章后视觉校对发现异常，已暂停等待人工确认', 'waiting');
            const warningChoice = await showPostStampProofreadWarning(proofread);
            if (!isSurveyDocumentCurrent(detection)) return { handled: true, signed: false };
            if (!warningChoice?.proceed) {
                appendSignAuditLedger({
                    fileName: detection.fileName,
                    matchedKeyword: detection.matchedKeyword,
                    signingRole: config.signingRole,
                    slotType: slotType || '',
                    modelName: config.model,
                    aiStatus: 'fallback',
                    confidence,
                    finalSource: LEDGER_FINAL_SOURCES.MANUAL,
                    position: { pageNumber, xRatio: xNorm, yRatio: yNorm },
                    basis,
                    reason,
                    fallbackReason: `落章后视觉校对拦截：${proofread.issues.join('；')}`,
                    proofreadStatus
                });
                stopProcess(true);
                setStatus('已按视觉校对结果暂停签署，请人工调整落章位置', 'waiting');
                return { handled: true, signed: false };
            }
        }

        setStatus('正在查找确认签署按钮...', 'running');
        const confirmButton = await waitForClickableElementByText(SELECTORS.primaryButton, '确认签署', 10000);
        if (!isSurveyDocumentCurrent(detection)) return { handled: true, signed: false };
        if (!confirmButton) {
            setStatus('未找到确认签署按钮，请刷新页面后重试', 'error');
            return { handled: true, signed: false };
        }
        setStatus('正在提交当前文件签名...', 'running');
        confirmButton.click();

        setStatus('正在等待签名确认弹窗...', 'running');
        const confirmDialog = await waitForMessageBoxButtonByText(['确定', '确认'], 10000);
        if (!isSurveyDocumentCurrent(detection)) return { handled: true, signed: false };
        if (!confirmDialog) {
            setStatus('未找到确认弹窗按钮，请检查浏览器是否拦截弹窗', 'error');
            return { handled: true, signed: false };
        }
        setStatus('正在确认当前文件签名...', 'running');
        confirmDialog.click();

        appendSignAuditLedger({
            fileName: detection.fileName,
            matchedKeyword: detection.matchedKeyword,
            signingRole: config.signingRole,
            slotType: slotType || '',
            modelName: config.model,
            aiStatus,
            confidence,
            finalSource,
            position: { pageNumber, xRatio: xNorm, yRatio: yNorm },
            basis,
            reason,
            fallbackReason,
            proofreadStatus
        });
        setStatus('当前文件签名成功', 'success');
        markSelectedFileSignedLocally();
        return { handled: true, signed: true };
    }

    function getQueryIntervalSeconds() {
        let rawSeconds = localStorage.getItem(QUERY_INTERVAL_KEY);
        try {
            const gmValue = GM_getValue && GM_getValue(QUERY_INTERVAL_KEY);
            if (gmValue !== undefined && gmValue !== null && gmValue !== '') {
                rawSeconds = gmValue;
            }
        } catch (e) {}
        const seconds = rawSeconds === null || rawSeconds === undefined || rawSeconds === ''
            ? 3
            : Number(rawSeconds);
        return Math.min(Math.max(Math.round(seconds), 3), 15);
    }

    function setQueryIntervalSeconds(seconds) {
        const normalizedSeconds = Math.min(Math.max(Math.round(Number(seconds) || 3), 3), 15);
        try { GM_setValue && GM_setValue(QUERY_INTERVAL_KEY, normalizedSeconds); } catch (e) {}
        localStorage.setItem(QUERY_INTERVAL_KEY, String(normalizedSeconds));
        return normalizedSeconds;
    }

    function getQueryIntervalMs() {
        return getQueryIntervalSeconds() * 1000;
    }

    function normalizeNextFileTimeoutMinutes(minutes) {
        if (!Number.isFinite(minutes)) {
            minutes = 5;
        }
        return Math.min(Math.max(Math.round(minutes), 1), 10);
    }

    function getNextFileTimeoutMinutes() {
        let rawMinutes = localStorage.getItem(NEXT_FILE_TIMEOUT_KEY);
        try {
            const gmValue = GM_getValue && GM_getValue(NEXT_FILE_TIMEOUT_KEY);
            if (gmValue !== undefined && gmValue !== null && gmValue !== '') {
                rawMinutes = gmValue;
            }
        } catch (e) {}
        const minutes = rawMinutes === null || rawMinutes === undefined || rawMinutes === ''
            ? 5
            : Number(rawMinutes);
        return normalizeNextFileTimeoutMinutes(minutes);
    }

    function setNextFileTimeoutMinutes(minutes) {
        const normalizedMinutes = normalizeNextFileTimeoutMinutes(Number(minutes));
        try { GM_setValue && GM_setValue(NEXT_FILE_TIMEOUT_KEY, normalizedMinutes); } catch (e) {}
        localStorage.setItem(NEXT_FILE_TIMEOUT_KEY, String(normalizedMinutes));
        return normalizedMinutes;
    }

    function getNextFileTimeoutMs() {
        return getNextFileTimeoutMinutes() * 60 * 1000;
    }

    function normalizeAutoSignState(state) {
        return Object.values(AUTO_SIGN_STATES).includes(state) ? state : AUTO_SIGN_STATES.IDLE;
    }

    function getAutoSignState() {
        let gmState = null;
        try { gmState = GM_getValue && GM_getValue(AUTO_SIGN_STATE_KEY); } catch (e) {}
        if (Object.values(AUTO_SIGN_STATES).includes(gmState)) {
            return gmState;
        }

        const localRawState = localStorage.getItem(AUTO_SIGN_STATE_KEY);
        if (Object.values(AUTO_SIGN_STATES).includes(localRawState)) {
            return localRawState;
        }

        return AUTO_SIGN_STATES.IDLE;
    }

    function setAutoSignState(state, syncGmState = true) {
        const normalizedState = normalizeAutoSignState(state);
        const running = normalizedState === AUTO_SIGN_STATES.RUNNING;
        const stopped = normalizedState === AUTO_SIGN_STATES.STOPPED;

        if (syncGmState) {
            try { GM_setValue && GM_setValue(AUTO_SIGN_STATE_KEY, normalizedState); } catch (e) {}
            try { GM_setValue && GM_setValue('autoSignRunning', running); } catch (e) {}
            try { GM_setValue && GM_setValue(MANUAL_STOP_KEY, stopped); } catch (e) {}
        }
        localStorage.setItem(AUTO_SIGN_STATE_KEY, normalizedState);
        sessionStorage.setItem(AUTO_SIGN_STATE_KEY, normalizedState);
        localStorage.setItem('autoSignRunning', String(running));
        sessionStorage.setItem('autoSignRunning', String(running));
        manualStopped = stopped;
        return normalizedState;
    }

    function isAutoSignRunningState() {
        return getAutoSignState() === AUTO_SIGN_STATES.RUNNING;
    }

    function isAutoSignManuallyStoppedState() {
        return getAutoSignState() === AUTO_SIGN_STATES.STOPPED;
    }

    function createSettingsButton() {
        if (document.querySelector('button[data-auto-sign-settings]')) {
            return;
        }

        const settingsButton = document.createElement('button');
        settingsButton.type = 'button';
        settingsButton.setAttribute('data-auto-sign-settings', 'true');
        settingsButton.setAttribute('aria-expanded', 'false');
        settingsButton.innerHTML = '设置';
        settingsButton.className = 'as-btn as-btn--secondary';
        settingsButton.onclick = function() {
            toggleSettingsPanel();
        };

        const toolbar = getControlToolbar();
        toolbar.appendChild(settingsButton);
        updateSettingsButtonState(isAutoSignRunningState());
    }

    function applySettingButtonStyle(button, active = false) {
        button.className = 'as-btn as-btn--choice';
        button.setAttribute('data-active', active ? 'true' : 'false');
        button.setAttribute('aria-pressed', active ? 'true' : 'false');
    }

    function updateSignPositionButtons() {
        const currentMode = getSignPositionMode();
        document.querySelectorAll('button[data-auto-sign-position-option]').forEach(button => {
            applySettingButtonStyle(button, button.dataset.value === currentMode);
            button.disabled = isAutoSignRunningState();
        });
    }

    function updateSignPlacementControls() {
        const placementMode = getSignPlacementMode();
        document.querySelectorAll('button[data-auto-sign-placement-mode]').forEach(button => {
            applySettingButtonStyle(button, button.dataset.value === placementMode);
            button.disabled = isAutoSignRunningState();
        });
        const fixedContent = document.querySelector('div[data-auto-sign-fixed-position-content]');
        const templateContent = document.querySelector('div[data-auto-sign-template-position-content]');
        if (fixedContent) fixedContent.style.display = placementMode === SIGN_PLACEMENT_MODES.FIXED ? 'block' : 'none';
        if (templateContent) templateContent.style.display = placementMode === SIGN_PLACEMENT_MODES.TEMPLATE ? 'block' : 'none';
    }

    function setSettingsDisabledState(running) {
        const disabledHint = document.querySelector('div[data-auto-sign-settings-running-hint]');
        const queryIntervalDecrease = document.querySelector('button[data-auto-sign-query-interval-decrease]');
        const queryIntervalIncrease = document.querySelector('button[data-auto-sign-query-interval-increase]');
        const nextFileTimeoutDecrease = document.querySelector('button[data-auto-sign-next-file-timeout-decrease]');
        const nextFileTimeoutIncrease = document.querySelector('button[data-auto-sign-next-file-timeout-increase]');
        updateSignPositionButtons();
        updateSignPlacementControls();
        document.querySelectorAll('[data-auto-sign-template-control], [data-auto-sign-ai-control]').forEach(control => {
            control.disabled = running === true;
        });
        [queryIntervalDecrease, queryIntervalIncrease, nextFileTimeoutDecrease, nextFileTimeoutIncrease].forEach(btn => {
            if (btn) btn.disabled = running === true;
        });
        if (disabledHint) {
            disabledHint.style.display = running ? 'block' : 'none';
        }
    }

    function closeSettingsPanel() {
        const panel = document.querySelector('div[data-auto-sign-settings-panel]');
        if (panel) {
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
        if (!panel) return;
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

    function toggleSettingsPanel() {
        ensureAutoSignStyles();
        let panel = document.querySelector('div[data-auto-sign-settings-panel]');
        if (panel) {
            closeSettingsPanel();
            return;
        }

        const settingsButton = document.querySelector('button[data-auto-sign-settings]');
        if (settingsButton) {
            settingsButton.setAttribute('aria-expanded', 'true');
            settingsButton.setAttribute('data-open', 'true');
        }

        panel = document.createElement('div');
        panel.setAttribute('data-auto-sign-settings-panel', 'true');
        panel.setAttribute('data-theme', 'autosign');
        panel.setAttribute('role', 'dialog');
        panel.setAttribute('aria-label', '签章设置');
        panel.className = 'as-panel as-settings-panel';
        panel.style.maxHeight = 'calc(100vh - 70px)';
        panel.style.overflowY = 'auto';

        const panelHeader = document.createElement('div');
        panelHeader.className = 'as-settings-header';
        const panelTitle = document.createElement('div');
        panelTitle.className = 'as-settings-title';
        panelTitle.innerText = '签章设置';
        const panelCloseBtn = document.createElement('button');
        panelCloseBtn.type = 'button';
        panelCloseBtn.className = 'as-close-btn';
        panelCloseBtn.setAttribute('data-auto-sign-settings-close', 'true');
        panelCloseBtn.setAttribute('aria-label', '关闭设置面板');
        panelCloseBtn.innerText = '×';
        panelCloseBtn.onclick = closeSettingsPanel;
        panelHeader.appendChild(panelTitle);
        panelHeader.appendChild(panelCloseBtn);

        const positionSection = document.createElement('div');
        positionSection.className = 'as-section as-section--first';

        const placementLabel = document.createElement('div');
        placementLabel.innerText = '签章方式';
        placementLabel.className = 'as-section-title';

        const placementModeRow = document.createElement('div');
        placementModeRow.className = 'as-grid-2 as-mb-2';

        const createPlacementModeButton = (mode, text) => {
            const button = document.createElement('button');
            button.type = 'button';
            button.setAttribute('data-auto-sign-placement-mode', 'true');
            button.dataset.value = mode;
            button.innerText = text;
            button.onclick = () => {
                if (isAutoSignRunningState()) {
                    setStatus('运行中：停止后才能修改签章方式');
                    return;
                }
                setSignPlacementMode(mode);
                updateSignPlacementControls();
                setStatus(`已选择签章方式：${text}`, 'success');
            };
            placementModeRow.appendChild(button);
        };
        createPlacementModeButton(SIGN_PLACEMENT_MODES.FIXED, '固定位置');
        createPlacementModeButton(SIGN_PLACEMENT_MODES.TEMPLATE, '位置模板');

        const fixedPositionContent = document.createElement('div');
        fixedPositionContent.setAttribute('data-auto-sign-fixed-position-content', 'true');

        const label = document.createElement('div');
        label.innerText = '固定位置';
        label.className = 'as-field-label';

        const positionGrid = document.createElement('div');
        positionGrid.setAttribute('data-auto-sign-position-grid', 'true');
        positionGrid.className = 'as-grid-3';

        const createPositionButton = option => {
            const item = document.createElement('button');
            item.type = 'button';
            item.setAttribute('data-auto-sign-position-option', 'true');
            item.dataset.value = option.value;
            item.innerText = option.label;
            item.onclick = function() {
                if (isAutoSignRunningState()) {
                    setStatus('运行中：停止后才能修改签字位置');
                    return;
                }
                setSignPositionMode(option.value);
                updateSignPositionButtons();
                setStatus(`已选择签字位置：${option.label}`);
            };
            return item;
        };

        SIGN_POSITION_OPTIONS.forEach(option => {
            positionGrid.appendChild(createPositionButton(option));
        });

        const randomPositionButton = createPositionButton(RANDOM_SIGN_POSITION_OPTION);
        randomPositionButton.style.marginTop = '8px';
        randomPositionButton.style.width = '100%';

        fixedPositionContent.appendChild(label);
        fixedPositionContent.appendChild(positionGrid);
        fixedPositionContent.appendChild(randomPositionButton);

        const templatePositionContent = document.createElement('div');
        templatePositionContent.setAttribute('data-auto-sign-template-position-content', 'true');

        const templateSelectLabel = document.createElement('div');
        templateSelectLabel.innerText = '当前模板';
        templateSelectLabel.className = 'as-field-label';

        const templateSelect = document.createElement('select');
        templateSelect.setAttribute('data-auto-sign-template-control', 'true');
        templateSelect.setAttribute('data-auto-sign-template-select', 'true');
        templateSelect.className = 'as-select';
        const templates = getSignPositionTemplates();
        const activeTemplateId = getActiveSignPositionTemplateId();
        const emptyOption = document.createElement('option');
        emptyOption.value = '';
        emptyOption.innerText = templates.length ? '请选择位置模板' : '暂无模板，请先学习';
        templateSelect.appendChild(emptyOption);
        templates.forEach(template => {
            const option = document.createElement('option');
            option.value = template.id;
            option.innerText = template.name;
            option.selected = template.id === activeTemplateId;
            templateSelect.appendChild(option);
        });

        const templateSummary = document.createElement('div');
        templateSummary.setAttribute('data-auto-sign-template-summary', 'true');
        templateSummary.className = 'as-well as-mt-2';

        let editTemplateButton = null;
        let relearnTemplateButton = null;
        let deleteTemplateButton = null;
        const updateSelectedTemplateDetails = () => {
            const selected = getActiveSignPositionTemplate();
            templateSummary.innerText = selected
                ? `${selected.name}（表格锚点已学习）`
                : '选择模板后会在这里显示表格锚点状态';
            [editTemplateButton, relearnTemplateButton, deleteTemplateButton].filter(Boolean).forEach(button => {
                button.disabled = !selected || isAutoSignRunningState();
            });
        };
        templateSelect.onchange = () => {
            setActiveSignPositionTemplateId(templateSelect.value);
            if (templateSelect.value) {
                setSignPlacementMode(SIGN_PLACEMENT_MODES.TEMPLATE);
                const selected = getActiveSignPositionTemplate();
                setStatus(`已选择位置模板：${selected?.name || ''}（表格锚点）`, 'success');
            }
            updateSelectedTemplateDetails();
        };

        const templateNameInput = document.createElement('input');
        templateNameInput.setAttribute('data-auto-sign-template-control', 'true');
        templateNameInput.setAttribute('data-auto-sign-template-name', 'true');
        templateNameInput.type = 'text';
        templateNameInput.maxLength = 40;
        templateNameInput.placeholder = '新模板名称（请勿填写业务信息）';
        templateNameInput.className = 'as-input as-mt-2';

        const learnButton = document.createElement('button');
        learnButton.type = 'button';
        learnButton.setAttribute('data-auto-sign-template-control', 'true');
        learnButton.setAttribute('data-auto-sign-template-learn', 'true');
        learnButton.innerText = '开始学习';
        learnButton.className = 'as-btn as-btn--soft as-btn--full as-mt-2';
        learnButton.onclick = () => startPositionTemplateLearning(templateNameInput.value);

        const templateActionRow = document.createElement('div');
        templateActionRow.className = 'as-grid-2 as-mt-2';

        editTemplateButton = document.createElement('button');
        editTemplateButton.type = 'button';
        editTemplateButton.setAttribute('data-auto-sign-template-control', 'true');
        editTemplateButton.setAttribute('data-auto-sign-template-edit', 'true');
        editTemplateButton.innerText = '修改模板名称';
        editTemplateButton.className = 'as-btn as-btn--secondary';
        editTemplateButton.onclick = () => {
            const activeTemplate = getActiveSignPositionTemplate();
            if (!activeTemplate) {
                setStatus('请先选择要修改的位置模板', 'error');
                return;
            }
            closeSettingsPanel();
            openPositionTemplateReview(activeTemplate, { learning: false });
        };

        relearnTemplateButton = document.createElement('button');
        relearnTemplateButton.type = 'button';
        relearnTemplateButton.setAttribute('data-auto-sign-template-control', 'true');
        relearnTemplateButton.setAttribute('data-auto-sign-template-relearn', 'true');
        relearnTemplateButton.innerText = '重新学习位置';
        relearnTemplateButton.className = 'as-btn as-btn--soft';
        relearnTemplateButton.onclick = () => {
            const activeTemplate = getActiveSignPositionTemplate();
            if (!activeTemplate) {
                setStatus('请先选择要重新学习的位置模板', 'error');
                return;
            }
            startPositionTemplateLearning(activeTemplate.name, activeTemplate.id);
        };
        templateActionRow.appendChild(editTemplateButton);
        templateActionRow.appendChild(relearnTemplateButton);

        deleteTemplateButton = document.createElement('button');
        deleteTemplateButton.type = 'button';
        deleteTemplateButton.setAttribute('data-auto-sign-template-control', 'true');
        deleteTemplateButton.setAttribute('data-auto-sign-template-delete', 'true');
        deleteTemplateButton.innerText = '删除当前模板';
        deleteTemplateButton.className = 'as-btn as-btn--danger as-btn--full as-mt-2';
        deleteTemplateButton.onclick = () => {
            const activeTemplate = getActiveSignPositionTemplate();
            if (!activeTemplate) {
                setStatus('请先选择要删除的位置模板', 'error');
                return;
            }
            if (!window.confirm(`确定删除位置模板“${activeTemplate.name}”吗？`)) return;
            setSignPositionTemplates(getSignPositionTemplates().filter(item => item.id !== activeTemplate.id));
            setActiveSignPositionTemplateId('');
            setStatus(`已删除位置模板：${activeTemplate.name}`, 'success');
            closeSettingsPanel();
            toggleSettingsPanel();
        };

        const templateHelp = document.createElement('div');
        templateHelp.innerText = '在签名页开始学习后，手动放置签名并调整，再点工具栏“保存位置”。脚本会记录附近表格画布特征；匹配不可靠时会停止，不会猜测位置。签名大小沿用平台默认。';
        templateHelp.className = 'as-help';

        templatePositionContent.appendChild(templateSelectLabel);
        templatePositionContent.appendChild(templateSelect);
        templatePositionContent.appendChild(templateSummary);
        templatePositionContent.appendChild(templateNameInput);
        templatePositionContent.appendChild(learnButton);
        templatePositionContent.appendChild(templateActionRow);
        templatePositionContent.appendChild(deleteTemplateButton);
        templatePositionContent.appendChild(templateHelp);
        updateSelectedTemplateDetails();

        positionSection.appendChild(placementLabel);
        positionSection.appendChild(placementModeRow);
        positionSection.appendChild(fixedPositionContent);
        positionSection.appendChild(templatePositionContent);

        const querySection = document.createElement('div');
        querySection.className = 'as-section';

        const queryLabel = document.createElement('div');
        queryLabel.innerText = '查询间隔';
        queryLabel.className = 'as-section-title';

        const queryIntervalRow = document.createElement('div');
        queryIntervalRow.className = 'as-row';
        queryIntervalRow.style.justifyContent = 'center';

        const queryIntervalDecrease = document.createElement('button');
        queryIntervalDecrease.type = 'button';
        queryIntervalDecrease.setAttribute('data-auto-sign-query-interval-decrease', 'true');
        queryIntervalDecrease.setAttribute('aria-label', '减少查询间隔');
        queryIntervalDecrease.innerText = '-';
        queryIntervalDecrease.className = 'as-btn as-btn--stepper';

        const queryIntervalValue = document.createElement('span');
        queryIntervalValue.setAttribute('data-auto-sign-query-interval-value', 'true');
        queryIntervalValue.className = 'as-stepper-value';

        const queryIntervalIncrease = document.createElement('button');
        queryIntervalIncrease.type = 'button';
        queryIntervalIncrease.setAttribute('data-auto-sign-query-interval-increase', 'true');
        queryIntervalIncrease.setAttribute('aria-label', '增加查询间隔');
        queryIntervalIncrease.innerText = '+';
        queryIntervalIncrease.className = 'as-btn as-btn--stepper';

        const updateQueryIntervalValue = () => {
            queryIntervalValue.innerText = `${getQueryIntervalSeconds()} 秒`;
        };
        const changeQueryInterval = step => {
            if (isAutoSignRunningState()) {
                setStatus('运行中：停止后才能修改查询间隔');
                return;
            }
            const seconds = setQueryIntervalSeconds(getQueryIntervalSeconds() + step);
            queryIntervalValue.innerText = `${seconds} 秒`;
            setStatus(`已设置查询间隔：${seconds} 秒`);
        };
        queryIntervalDecrease.onclick = () => changeQueryInterval(-1);
        queryIntervalIncrease.onclick = () => changeQueryInterval(1);
        updateQueryIntervalValue();

        queryIntervalRow.appendChild(queryIntervalDecrease);
        queryIntervalRow.appendChild(queryIntervalValue);
        queryIntervalRow.appendChild(queryIntervalIncrease);

        const queryHelp = document.createElement('div');
        queryHelp.innerText = '后续批次点“查询”的间隔；网速慢可调大。';
        queryHelp.className = 'as-help';

        querySection.appendChild(queryLabel);
        querySection.appendChild(queryIntervalRow);
        querySection.appendChild(queryHelp);

        const timeoutSection = document.createElement('div');
        timeoutSection.className = 'as-section';

        const timeoutLabel = document.createElement('div');
        timeoutLabel.innerText = '文件加载超时';
        timeoutLabel.className = 'as-section-title';

        const timeoutRow = document.createElement('div');
        timeoutRow.className = 'as-row';
        timeoutRow.style.justifyContent = 'center';

        const timeoutDecrease = document.createElement('button');
        timeoutDecrease.type = 'button';
        timeoutDecrease.setAttribute('data-auto-sign-next-file-timeout-decrease', 'true');
        timeoutDecrease.setAttribute('aria-label', '减少文件加载超时');
        timeoutDecrease.innerText = '-';
        timeoutDecrease.className = 'as-btn as-btn--stepper';

        const timeoutValue = document.createElement('span');
        timeoutValue.setAttribute('data-auto-sign-next-file-timeout-value', 'true');
        timeoutValue.className = 'as-stepper-value';

        const timeoutIncrease = document.createElement('button');
        timeoutIncrease.type = 'button';
        timeoutIncrease.setAttribute('data-auto-sign-next-file-timeout-increase', 'true');
        timeoutIncrease.setAttribute('aria-label', '增加文件加载超时');
        timeoutIncrease.innerText = '+';
        timeoutIncrease.className = 'as-btn as-btn--stepper';

        const updateTimeoutValue = () => {
            timeoutValue.innerText = `${getNextFileTimeoutMinutes()} 分钟`;
        };
        const changeTimeout = step => {
            if (isAutoSignRunningState()) {
                setStatus('运行中：停止后才能修改文件加载超时');
                return;
            }
            const minutes = setNextFileTimeoutMinutes(getNextFileTimeoutMinutes() + step);
            timeoutValue.innerText = `${minutes} 分钟`;
            setStatus(`已设置文件加载超时：${minutes} 分钟`);
        };
        timeoutDecrease.onclick = () => changeTimeout(-1);
        timeoutIncrease.onclick = () => changeTimeout(1);
        updateTimeoutValue();

        timeoutRow.appendChild(timeoutDecrease);
        timeoutRow.appendChild(timeoutValue);
        timeoutRow.appendChild(timeoutIncrease);

        const timeoutHelp = document.createElement('div');
        timeoutHelp.innerText = '切换下一个文件后，等待画布和签名模块加载的最长时间；网速慢可调大。';
        timeoutHelp.className = 'as-help';

        timeoutSection.appendChild(timeoutLabel);
        timeoutSection.appendChild(timeoutRow);
        timeoutSection.appendChild(timeoutHelp);

        const disabledHint = document.createElement('div');
        disabledHint.setAttribute('data-auto-sign-settings-running-hint', 'true');
        disabledHint.innerText = '运行中请先停止再修改设置';
        disabledHint.className = 'as-well as-well--warning';
        disabledHint.style.margin = '12px 16px 16px';

        const feedbackSection = document.createElement('div');
        feedbackSection.className = 'as-section';

        const feedbackLabel = document.createElement('div');
        feedbackLabel.innerText = '问题反馈';
        feedbackLabel.className = 'as-section-title';

        const exportLogButton = document.createElement('button');
        exportLogButton.type = 'button';
        exportLogButton.setAttribute('data-auto-sign-export-log', 'true');
        exportLogButton.innerText = '导出日志';
        exportLogButton.className = 'as-btn as-btn--soft as-btn--full';
        exportLogButton.onclick = exportAutoSignLogs;

        const feedbackHelp = document.createElement('div');
        feedbackHelp.innerText = '遇到问题时导出给维护人员排查。';
        feedbackHelp.className = 'as-help';

        feedbackSection.appendChild(feedbackLabel);
        feedbackSection.appendChild(exportLogButton);
        feedbackSection.appendChild(feedbackHelp);

        // ==================== 勘察报告 AI 视觉定位设置区 ====================
        const aiConfig = getAiVisionConfig();
        const aiVisionSection = document.createElement('div');
        aiVisionSection.setAttribute('data-auto-sign-ai-section', 'true');
        aiVisionSection.className = 'as-section as-section--tinted';

        const aiTitleRow = document.createElement('div');
        aiTitleRow.className = 'as-section-header';

        const aiLabel = document.createElement('div');
        aiLabel.innerText = '勘察报告 AI 视觉定位（内网）';
        aiLabel.className = 'as-section-title';

        const aiStatusPill = document.createElement('span');
        aiStatusPill.setAttribute('data-auto-sign-ai-capability-pill', 'true');
        aiStatusPill.className = 'as-pill';
        aiTitleRow.appendChild(aiLabel);
        aiTitleRow.appendChild(aiStatusPill);

        const aiCapabilityBox = document.createElement('div');
        aiCapabilityBox.setAttribute('data-auto-sign-ai-capability-status', 'true');
        aiCapabilityBox.className = 'as-well as-mb-2';

        const makeFieldLabel = text => {
            const lbl = document.createElement('div');
            lbl.innerText = text;
            lbl.className = 'as-field-label';
            return lbl;
        };
        const styleInput = input => {
            input.className = 'as-input';
            return input;
        };

        const baseUrlInput = styleInput(document.createElement('input'));
        baseUrlInput.type = 'text';
        baseUrlInput.setAttribute('data-auto-sign-ai-control', 'true');
        baseUrlInput.setAttribute('data-auto-sign-ai-base-url', 'true');
        baseUrlInput.placeholder = '例如 http://10.x.x.x:8000/v1（仅限内网）';
        baseUrlInput.value = aiConfig.baseUrl;

        const modelInput = styleInput(document.createElement('input'));
        modelInput.type = 'text';
        modelInput.setAttribute('data-auto-sign-ai-control', 'true');
        modelInput.setAttribute('data-auto-sign-ai-model', 'true');
        modelInput.placeholder = DEFAULT_AI_VISION_MODEL;
        modelInput.value = aiConfig.model;

        const apiKeyRow = document.createElement('div');
        apiKeyRow.className = 'as-row';
        const apiKeyInput = styleInput(document.createElement('input'));
        apiKeyInput.type = 'password';
        apiKeyInput.setAttribute('data-auto-sign-ai-control', 'true');
        apiKeyInput.setAttribute('data-auto-sign-ai-api-key', 'true');
        apiKeyInput.placeholder = '内网 API Key（仅存于脚本管理器，不写入网页存储）';
        apiKeyInput.value = aiConfig.apiKey;
        apiKeyInput.className = 'as-input as-flex-1';

        const toggleKeyBtn = document.createElement('button');
        toggleKeyBtn.type = 'button';
        toggleKeyBtn.setAttribute('data-auto-sign-ai-control', 'true');
        toggleKeyBtn.innerText = '显示';
        toggleKeyBtn.className = 'as-btn as-btn--secondary as-btn--sm';
        toggleKeyBtn.onclick = () => {
            const isPwd = apiKeyInput.type === 'password';
            apiKeyInput.type = isPwd ? 'text' : 'password';
            toggleKeyBtn.innerText = isPwd ? '隐藏' : '显示';
        };
        apiKeyRow.appendChild(apiKeyInput);
        apiKeyRow.appendChild(toggleKeyBtn);

        const signingRoleSelect = document.createElement('select');
        signingRoleSelect.setAttribute('data-auto-sign-ai-control', 'true');
        signingRoleSelect.setAttribute('data-auto-sign-ai-signing-role', 'true');
        signingRoleSelect.className = 'as-select';
        SIGNING_ROLE_OPTIONS.forEach(opt => {
            const option = document.createElement('option');
            option.value = opt.value;
            option.innerText = opt.label;
            option.selected = opt.value === aiConfig.signingRole;
            signingRoleSelect.appendChild(option);
        });

        const slotTypePrefSelect = document.createElement('select');
        slotTypePrefSelect.setAttribute('data-auto-sign-ai-control', 'true');
        slotTypePrefSelect.setAttribute('data-auto-sign-ai-slot-type-pref', 'true');
        slotTypePrefSelect.className = 'as-select';
        [
            { value: 'auto', label: '自动区分（signature 签字位 / seal 公章位）' },
            { value: AI_VISION_SLOT_TYPES.SEAL, label: '优先单位公章位（seal）' },
            { value: AI_VISION_SLOT_TYPES.SIGNATURE, label: '优先手写签名位（signature）' }
        ].forEach(opt => {
            const option = document.createElement('option');
            option.value = opt.value;
            option.innerText = opt.label;
            option.selected = opt.value === aiConfig.slotTypePref;
            slotTypePrefSelect.appendChild(option);
        });

        const keywordsInput = styleInput(document.createElement('input'));
        keywordsInput.type = 'text';
        keywordsInput.setAttribute('data-auto-sign-ai-control', 'true');
        keywordsInput.setAttribute('data-auto-sign-survey-keywords', 'true');
        keywordsInput.placeholder = DEFAULT_SURVEY_KEYWORDS.join(',');
        keywordsInput.value = getSurveyReportKeywords().join(', ');

        const stampHintInput = styleInput(document.createElement('input'));
        stampHintInput.type = 'text';
        stampHintInput.setAttribute('data-auto-sign-ai-control', 'true');
        stampHintInput.setAttribute('data-auto-sign-ai-stamp-hint', 'true');
        stampHintInput.placeholder = '可选补充说明（留空则完全按当前签署角色语义自动判定）';
        stampHintInput.value = aiConfig.stampHint;

        const captureQualitySelect = document.createElement('select');
        captureQualitySelect.setAttribute('data-auto-sign-ai-control', 'true');
        captureQualitySelect.setAttribute('data-auto-sign-ai-capture-quality', 'true');
        captureQualitySelect.className = 'as-select';
        Object.values(AI_VISION_CAPTURE_QUALITIES).forEach(opt => {
            const option = document.createElement('option');
            option.value = opt.value;
            option.innerText = opt.label;
            option.selected = opt.value === aiConfig.captureQuality;
            captureQualitySelect.appendChild(option);
        });

        const perPageTimeoutRow = document.createElement('div');
        perPageTimeoutRow.className = 'as-row';
        const perPageTimeoutInput = styleInput(document.createElement('input'));
        perPageTimeoutInput.type = 'number';
        perPageTimeoutInput.min = '3';
        perPageTimeoutInput.max = '30';
        perPageTimeoutInput.step = '1';
        perPageTimeoutInput.setAttribute('data-auto-sign-ai-control', 'true');
        perPageTimeoutInput.setAttribute('data-auto-sign-ai-timeout-seconds', 'true');
        perPageTimeoutInput.value = String(Math.round(aiConfig.timeoutMs / 1000));
        perPageTimeoutInput.className = 'as-input as-input--narrow';
        const perPageTimeoutHint = document.createElement('span');
        perPageTimeoutHint.className = 'as-help';
        perPageTimeoutHint.style.marginTop = '0';
        perPageTimeoutHint.innerText = '秒/页（超时该页回退，不拖住后续页）';
        perPageTimeoutRow.appendChild(perPageTimeoutInput);
        perPageTimeoutRow.appendChild(perPageTimeoutHint);

        const minConfRow = document.createElement('div');
        minConfRow.className = 'as-row';
        const minConfInput = styleInput(document.createElement('input'));
        minConfInput.type = 'number';
        minConfInput.min = '0.5';
        minConfInput.max = '0.98';
        minConfInput.step = '0.05';
        minConfInput.setAttribute('data-auto-sign-ai-control', 'true');
        minConfInput.setAttribute('data-auto-sign-ai-min-confidence', 'true');
        minConfInput.value = String(aiConfig.minConfidence);
        minConfInput.className = 'as-input as-input--narrow';
        const minConfHint = document.createElement('span');
        minConfHint.className = 'as-help';
        minConfHint.style.marginTop = '0';
        minConfHint.innerText = '低于此置信度不落章并回退';
        minConfRow.appendChild(minConfInput);
        minConfRow.appendChild(minConfHint);

        const choiceSelect = document.createElement('select');
        choiceSelect.setAttribute('data-auto-sign-ai-control', 'true');
        choiceSelect.setAttribute('data-auto-sign-survey-choice-select', 'true');
        choiceSelect.className = 'as-select';
        [
            { value: SURVEY_PROMPT_CHOICES.ASK, label: '每次弹窗询问' },
            { value: SURVEY_PROMPT_CHOICES.AI, label: '记住默认：使用 AI 定位' },
            { value: SURVEY_PROMPT_CHOICES.MANUAL, label: '记住默认：手动定位' }
        ].forEach(opt => {
            const option = document.createElement('option');
            option.value = opt.value;
            option.innerText = opt.label;
            const remembered = getSurveyPromptRememberChoice();
            const defaultChoice = getSurveyPromptDefaultChoice();
            option.selected = remembered ? opt.value === defaultChoice : opt.value === SURVEY_PROMPT_CHOICES.ASK;
            choiceSelect.appendChild(option);
        });

        const rememberRow = document.createElement('div');
        rememberRow.className = 'as-row--between as-mt-2';
        const rememberLabel = document.createElement('label');
        rememberLabel.className = 'as-checkbox-label';
        const rememberToggle = document.createElement('input');
        rememberToggle.type = 'checkbox';
        rememberToggle.className = 'as-checkbox';
        rememberToggle.setAttribute('data-auto-sign-ai-control', 'true');
        rememberToggle.setAttribute('data-auto-sign-survey-remember', 'true');
        rememberToggle.checked = getSurveyPromptRememberChoice();
        rememberLabel.appendChild(rememberToggle);
        rememberLabel.appendChild(document.createTextNode('记住选择（rememberChoice）'));
        rememberRow.appendChild(rememberLabel);

        const resetSuppressBtn = document.createElement('button');
        resetSuppressBtn.type = 'button';
        resetSuppressBtn.setAttribute('data-auto-sign-ai-control', 'true');
        resetSuppressBtn.innerText = '恢复本次提示';
        resetSuppressBtn.className = 'as-btn as-btn--secondary as-btn--sm';
        resetSuppressBtn.style.display = isSurveyPromptSuppressedThisSession() ? 'inline-flex' : 'none';
        resetSuppressBtn.onclick = () => {
            setSurveyPromptSuppressedThisSession(false);
            resetSuppressBtn.style.display = 'none';
            setStatus('已恢复勘察报告弹窗提示', 'success');
        };
        rememberRow.appendChild(resetSuppressBtn);

        const renderCapabilityStatus = (capOverride = null) => {
            const cap = capOverride || getEffectiveAiVisionCapability();
            const display = getCapabilityStatusDisplay(cap);
            aiStatusPill.innerText = display.label;
            aiStatusPill.setAttribute('data-cap-state', display.state);
            aiCapabilityBox.className = `${display.wellClass} as-mb-2`;
            const timeLine = cap.checkedAt ? `检测时间：${new Date(cap.checkedAt).toLocaleString()}` : '';
            const latencyLine = Number.isFinite(cap.latencyMs) ? `耗时：${cap.latencyMs}ms` : '';
            const metaLine = [cap.model ? `模型：${cap.model}` : '', latencyLine, timeLine].filter(Boolean).join(' ｜ ');
            aiCapabilityBox.innerText = [
                `视觉能力状态：${display.label}`,
                cap.reason,
                metaLine
            ].filter(Boolean).join('\n');
        };

        const persistAiInputs = () => {
            const timeoutSec = Math.round(clampNumber(Number(perPageTimeoutInput.value) || Math.round(DEFAULT_AI_VISION_TIMEOUT_MS / 1000), 3, 30));
            perPageTimeoutInput.value = String(timeoutSec);
            setAiVisionConfig({
                baseUrl: baseUrlInput.value,
                model: modelInput.value,
                apiKey: apiKeyInput.value,
                signingRole: signingRoleSelect.value,
                slotTypePref: slotTypePrefSelect.value,
                captureQuality: captureQualitySelect.value,
                stampHint: stampHintInput.value,
                minConfidence: Number(minConfInput.value),
                timeoutMs: timeoutSec * 1000
            });
            setSurveyReportKeywords(keywordsInput.value);
            renderCapabilityStatus();
        };

        [baseUrlInput, modelInput, apiKeyInput, signingRoleSelect, slotTypePrefSelect, captureQualitySelect, stampHintInput, minConfInput, perPageTimeoutInput, keywordsInput].forEach(input => {
            input.onchange = persistAiInputs;
            input.onblur = persistAiInputs;
        });

        choiceSelect.onchange = () => {
            const val = choiceSelect.value;
            if (val === SURVEY_PROMPT_CHOICES.ASK) {
                setSurveyPromptRememberChoice(false);
                setSurveyPromptDefaultChoice(SURVEY_PROMPT_CHOICES.ASK);
                rememberToggle.checked = false;
            } else {
                setSurveyPromptRememberChoice(true);
                setSurveyPromptDefaultChoice(val);
                rememberToggle.checked = true;
            }
            setStatus('已更新勘察报告默认提示策略', 'success');
        };
        rememberToggle.onchange = () => {
            setSurveyPromptRememberChoice(rememberToggle.checked);
            if (!rememberToggle.checked) {
                setSurveyPromptDefaultChoice(SURVEY_PROMPT_CHOICES.ASK);
                choiceSelect.value = SURVEY_PROMPT_CHOICES.ASK;
            }
        };

        const testVisionButton = document.createElement('button');
        testVisionButton.type = 'button';
        testVisionButton.setAttribute('data-auto-sign-ai-control', 'true');
        testVisionButton.setAttribute('data-auto-sign-ai-test-vision', 'true');
        testVisionButton.innerText = '测试连接 / 检测视觉能力';
        testVisionButton.className = 'as-btn as-btn--primary as-btn--full as-mt-3';
        testVisionButton.onclick = async () => {
            if (isAutoSignRunningState()) {
                setStatus('运行中：停止后才能测试视觉能力', 'waiting');
                return;
            }
            persistAiInputs();
            testVisionButton.disabled = true;
            testVisionButton.innerText = '正在发送测试截图检测视觉能力...';
            setStatus('正在向内网模型发送多模态测试截图...', 'running');
            const result = await testAiVisionCapability();
            testVisionButton.disabled = false;
            testVisionButton.innerText = '测试连接 / 检测视觉能力';
            renderCapabilityStatus(result);
            if (result.status === AI_VISION_CAPABILITY_STATUS.AVAILABLE) {
                setStatus(`内网视觉能力可用（${result.model}，${result.latencyMs ?? 0}ms）`, 'success');
            } else {
                setStatus(`视觉能力检测未通过：${result.reason}`, 'error');
            }
        };

        const aiHelp = document.createElement('div');
        aiHelp.innerText = '仅对命中勘察关键词的文件生效，普通图纸/预算/设计文件不受影响；严格禁止向公网模型外发截图。';
        aiHelp.className = 'as-help';

        renderCapabilityStatus();

        aiVisionSection.appendChild(aiTitleRow);
        aiVisionSection.appendChild(aiCapabilityBox);
        aiVisionSection.appendChild(makeFieldLabel('当前签署角色（决定视觉模型找哪一方的签署区）'));
        aiVisionSection.appendChild(signingRoleSelect);
        aiVisionSection.appendChild(makeFieldLabel('落章位类型偏好（自动区分签名/公章）'));
        aiVisionSection.appendChild(slotTypePrefSelect);
        aiVisionSection.appendChild(makeFieldLabel('Base URL（内网 OpenAI 兼容接口）'));
        aiVisionSection.appendChild(baseUrlInput);
        aiVisionSection.appendChild(makeFieldLabel('模型名（默认 deepseek-v4.1-flash）'));
        aiVisionSection.appendChild(modelInput);
        aiVisionSection.appendChild(makeFieldLabel('API Key'));
        aiVisionSection.appendChild(apiKeyRow);
        aiVisionSection.appendChild(makeFieldLabel('勘察报告识别关键词（逗号分隔）'));
        aiVisionSection.appendChild(keywordsInput);
        aiVisionSection.appendChild(makeFieldLabel('补充栏位说明（可选）'));
        aiVisionSection.appendChild(stampHintInput);
        aiVisionSection.appendChild(makeFieldLabel('截图分辨率档位（耗时 vs 清晰度）'));
        aiVisionSection.appendChild(captureQualitySelect);
        aiVisionSection.appendChild(makeFieldLabel('单页视觉请求超时（默认 9 秒）'));
        aiVisionSection.appendChild(perPageTimeoutRow);
        aiVisionSection.appendChild(makeFieldLabel('最低置信度阈值'));
        aiVisionSection.appendChild(minConfRow);
        aiVisionSection.appendChild(makeFieldLabel('命中勘察报告默认行为'));
        aiVisionSection.appendChild(choiceSelect);
        aiVisionSection.appendChild(rememberRow);
        aiVisionSection.appendChild(testVisionButton);
        aiVisionSection.appendChild(aiHelp);

        // ==================== 本地签章台账留痕区 ====================
        const ledgerSection = document.createElement('div');
        ledgerSection.setAttribute('data-auto-sign-ledger-section', 'true');
        ledgerSection.className = 'as-section';

        const ledgerLabel = document.createElement('div');
        ledgerLabel.innerText = '本地签章台账（准确率统计）';
        ledgerLabel.className = 'as-section-title';

        const ledgerStats = getSignAuditLedgerStats();
        const ledgerSummary = document.createElement('div');
        ledgerSummary.setAttribute('data-auto-sign-ledger-summary', 'true');
        ledgerSummary.className = 'as-ledger-stats as-mb-2';
        [
            `累计 ${ledgerStats.total} 条`,
            `AI 成功 ${ledgerStats.aiSuccess}`,
            `回退/失败 ${ledgerStats.aiFailedOrFallback}`,
            `AI 采纳率 ${ledgerStats.aiAdoptionRate}%`
        ].forEach(text => {
            const chip = document.createElement('span');
            chip.textContent = text;
            ledgerSummary.appendChild(chip);
        });

        const ledgerActionRow = document.createElement('div');
        ledgerActionRow.className = 'as-grid-2';

        const viewLedgerBtn = document.createElement('button');
        viewLedgerBtn.type = 'button';
        viewLedgerBtn.setAttribute('data-auto-sign-ledger-view', 'true');
        viewLedgerBtn.innerText = '查看台账';
        viewLedgerBtn.className = 'as-btn as-btn--soft';
        viewLedgerBtn.onclick = openSignAuditLedgerModal;

        const exportLedgerBtn = document.createElement('button');
        exportLedgerBtn.type = 'button';
        exportLedgerBtn.setAttribute('data-auto-sign-ledger-export', 'true');
        exportLedgerBtn.innerText = '导出 CSV';
        exportLedgerBtn.className = 'as-btn as-btn--secondary';
        exportLedgerBtn.onclick = exportSignAuditLedgerCsv;

        ledgerActionRow.appendChild(viewLedgerBtn);
        ledgerActionRow.appendChild(exportLedgerBtn);
        ledgerSection.appendChild(ledgerLabel);
        ledgerSection.appendChild(ledgerSummary);
        ledgerSection.appendChild(ledgerActionRow);

        panel.appendChild(panelHeader);
        panel.appendChild(positionSection);
        panel.appendChild(aiVisionSection);
        panel.appendChild(querySection);
        panel.appendChild(timeoutSection);
        panel.appendChild(ledgerSection);
        panel.appendChild(feedbackSection);
        panel.appendChild(disabledHint);
        document.body.appendChild(panel);
        updateSignPositionButtons();
        setSettingsDisabledState(isAutoSignRunningState());
        setTimeout(() => {
            document.addEventListener('mousedown', handleSettingsOutsideClick, true);
            document.addEventListener('keydown', handleSettingsEscapeKey, true);
        }, 0);
    }

    function updateSettingsButtonState(running) {
        const settingsButton = document.querySelector('button[data-auto-sign-settings]');
        if (settingsButton) {
            settingsButton.setAttribute('data-running', running ? 'true' : 'false');
            settingsButton.title = running ? '运行中可查看设置或导出日志，停止后可修改配置' : '打开签章设置';
        }
        setSettingsDisabledState(running);
    }

    function addAutoSignLog(message, level = 'info') {
        try {
            const logs = JSON.parse(sessionStorage.getItem(AUTO_SIGN_LOG_KEY) || '[]');
            logs.push({
                time: new Date().toLocaleString(),
                level,
                message: String(message || '')
            });
            sessionStorage.setItem(AUTO_SIGN_LOG_KEY, JSON.stringify(logs.slice(-300)));
        } catch (e) {}
    }

    function getPageTypeForLog() {
        const currentUrl = window.location.href || '';
        if (currentUrl.includes('todoList')) return 'todoList';
        if (currentUrl.includes('librarySignature')) return 'librarySignature';
        if (currentUrl.includes('pageseal/signature')) return 'signature';
        return 'unknown';
    }

    function getSafeLogUrl() {
        const logUrlConfig = { redactedParams: ['ut', 'token', 'access_token', 'ticket'] };
        return String(window.location.href || '').replace(
            new RegExp(`([?&](?:${logUrlConfig.redactedParams.join('|')})=)[^&#]+`, 'gi'),
            '$1[已隐藏]'
        );
    }

    function getSafeLogDetail(detail) {
        try {
            return JSON.parse(JSON.stringify(detail || {}));
        } catch (e) {
            return { value: String(detail || '') };
        }
    }

    function addAutoSignEvent(event, detail = {}, level = 'info') {
        try {
            const logs = JSON.parse(sessionStorage.getItem(AUTO_SIGN_LOG_KEY) || '[]');
            logs.push({
                time: new Date().toLocaleString(),
                level,
                event: String(event || 'unknown_event'),
                detail: getSafeLogDetail(detail),
                context: {
                    pageType: getPageTypeForLog(),
                    url: getSafeLogUrl(),
                    state: getAutoSignState(),
                    isRunning,
                    processStarted,
                    manualStopped,
                    batchSubmitted: sessionStorage.getItem(BATCH_SUBMITTED_KEY) === 'true',
                    queryIntervalSeconds: getQueryIntervalSeconds(),
                    nextFileTimeoutMinutes: getNextFileTimeoutMinutes()
                }
            });
            sessionStorage.setItem(AUTO_SIGN_LOG_KEY, JSON.stringify(logs.slice(-300)));
        } catch (e) {}
    }

    function formatAutoSignLogItem(item) {
        if (!item) return '';
        if (item.event) {
            const detailText = item.detail && Object.keys(item.detail).length ? ` detail=${JSON.stringify(item.detail)}` : '';
            const contextText = item.context ? ` context=${JSON.stringify(item.context)}` : '';
            return `[${item.time}] [${item.level}] ${item.event}${detailText}${contextText}`;
        }
        return `[${item.time}] [${item.level}] ${item.message}`;
    }

    function getStatusStyle(type) {
        const styles = {
            idle: { background: '#f4f6fa', border: '#cbd5e1', color: '#334155', dot: '#5c6d84' },
            running: { background: '#eef5ff', border: '#8db9f2', color: '#124894', dot: '#1565c0' },
            waiting: { background: '#fff8eb', border: '#e9b963', color: '#8a4b00', dot: '#c26d00' },
            success: { background: '#eefaf2', border: '#7ad99c', color: '#166534', dot: '#15803d' },
            error: { background: '#fef2f2', border: '#e57373', color: '#991b1b', dot: '#c62828' }
        };
        return styles[type] || styles.running;
    }

    function exportAutoSignLogs() {
        try {
            const logs = JSON.parse(sessionStorage.getItem(AUTO_SIGN_LOG_KEY) || '[]');
            const aiCfg = getAiVisionConfig();
            const aiCap = getEffectiveAiVisionCapability(aiCfg);
            const ledgerStats = getSignAuditLedgerStats();
            const lines = [
                'Autosign 问题日志',
                `导出时间：${new Date().toLocaleString()}`,
                '脚本版本：1.1.10-beta',
                `当前页面：${getSafeLogUrl()}`,
                `页面类型：${getPageTypeForLog()}`,
                `浏览器：${navigator.userAgent}`,
                `运行状态：${getAutoSignState()}`,
                `签章位置：${getSignPlacementLabel()}`,
                `查询间隔：${getQueryIntervalSeconds()} 秒`,
                `文件加载超时：${getNextFileTimeoutMinutes()} 分钟`,
                `批次已提交标记：${hasSubmittedBatchOnce() ? '是' : '否'}`,
                `勘察AI视觉模型：${aiCfg.model}（角色：${aiCfg.signingRole}，档位：${aiCfg.captureQuality}，超时：${Math.round(aiCfg.timeoutMs / 1000)}s，状态：${getCapabilityStatusDisplay(aiCap).label}，地址已配置：${aiCfg.baseUrl ? '是' : '否'}，Key已配置：${aiCfg.apiKey ? '是' : '否'}）`,
                `本地签章台账：累计 ${ledgerStats.total} 条（AI成功 ${ledgerStats.aiSuccess} / 锚点 ${ledgerStats.anchorFallback} / 手动 ${ledgerStats.manualCount}）`,
                '',
                '最近日志：',
                ...(logs.length ? logs.filter(item => !item.event).map(formatAutoSignLogItem) : ['暂无日志']),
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

    function setStatus(text, type = 'running', shouldLog = true) {
        try {
            const badge = document.querySelector('span[data-auto-sign-status]') || statusBadge;
            const normalizedText = text || '';
            if (badge) {
                const textEl = badge.querySelector('span[data-auto-sign-status-text]');
                badge.setAttribute('data-auto-sign-status-type', type);
                badge.title = normalizedText;
                if (textEl) {
                    textEl.innerText = normalizedText;
                } else {
                    badge.innerText = normalizedText;
                }
            }
            if (shouldLog) {
                addAutoSignLog(normalizedText, type === 'error' ? 'error' : 'status');
            }
        } catch (e) {}
    }

    function calculateFixedSignPosition(rect, mode, marginX, marginY) {
        if (mode === 'top-left') {
            return { x: rect.left + marginX, y: rect.top + marginY };
        }
        if (mode === 'top-center') {
            return { x: rect.left + (rect.width * 0.5), y: rect.top + marginY };
        }
        if (mode === 'bottom-left') {
            return { x: rect.left + marginX, y: rect.bottom - marginY };
        }
        if (mode === 'bottom-center') {
            return { x: rect.left + (rect.width * 0.5), y: rect.bottom - marginY };
        }
        if (mode === 'bottom-right') {
            return { x: rect.right - marginX, y: rect.bottom - marginY };
        }
        if (mode === 'middle-left') {
            return { x: rect.left + marginX, y: rect.top + (rect.height * 0.5) };
        }
        if (mode === 'center') {
            return { x: rect.left + (rect.width * 0.5), y: rect.top + (rect.height * 0.5) };
        }
        if (mode === 'middle-right') {
            return { x: rect.right - marginX, y: rect.top + (rect.height * 0.5) };
        }
        return {
            x: rect.right - marginX,
            y: rect.top + marginY
        };
    }

    // 计算签名位置
    function calculateSignPosition(canvas) {
        const rect = canvas.getBoundingClientRect();
        let mode = getSignPositionMode();
        const marginX = rect.width * 0.05;
        const marginY = rect.height * 0.05;
        if (mode === 'random') {
            mode = RANDOM_SIGN_POSITION_MODES[Math.floor(Math.random() * RANDOM_SIGN_POSITION_MODES.length)];
            const randomSignPositionSelected = mode;
            addAutoSignEvent('random_sign_position', {
                selectedMode: randomSignPositionSelected,
                selectedLabel: getSignPositionLabel(randomSignPositionSelected)
            }, 'info');
        }
        return calculateFixedSignPosition(rect, mode, marginX, marginY);
    }

    // 模拟鼠标点击（不依赖 view; 依次派发 pointer/mouse 序列）
    function simulateClick(element, x, y) {
        const opts = { bubbles: true, cancelable: true, clientX: Math.round(x), clientY: Math.round(y) };
        try { element.dispatchEvent(new PointerEvent('pointerdown', { ...opts, pointerType: 'mouse' })); } catch (e) {}
        try { element.dispatchEvent(new MouseEvent('mousedown', opts)); } catch (e) {}
        try { element.dispatchEvent(new PointerEvent('pointerup', { ...opts, pointerType: 'mouse' })); } catch (e) {}
        try { element.dispatchEvent(new MouseEvent('mouseup', opts)); } catch (e) {}
        try { element.dispatchEvent(new MouseEvent('click', opts)); } catch (e) { try { element.click(); } catch (e2) {} }
    }

    // 等待元素加载的辅助函数
    async function waitForElement(selector, timeout = 10000, checkVisible = false) {
        console.log(`等待元素出现: ${selector}`);
        const startTime = Date.now();
        
        while (Date.now() - startTime < timeout) {
            const element = document.querySelector(selector);
            if (element) {
                if (!checkVisible) {
                    console.log(`找到元素: ${selector}`);
                    return element;
                }
                // 如果需要检查可见性
                const rect = element.getBoundingClientRect();
                const isVisible = rect.width > 0 && rect.height > 0;
                if (isVisible) {
                    console.log(`找到可见元素: ${selector}`);
                    return element;
                }
            }
            await new Promise(resolve => setTimeout(resolve, 100));
        }
        console.log(`等待超时: ${selector}`);
        return null;
    }

    // 判断元素是否可见
    function isElementVisible(element) {
        if (!element) return false;
        const style = window.getComputedStyle(element);
        if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') return false;
        const rect = element.getBoundingClientRect();
        return rect.width > 0 && rect.height > 0;
    }

    // 判断元素是否可点击（不可点击：disabled 或带有禁用类）
    function isElementClickable(element) {
        if (!element) return false;
        if (element.disabled) return false;
        const className = element.className || '';
        if (typeof className === 'string' && /is-disabled|disabled/.test(className)) return false;
        return isElementVisible(element);
    }

    // 通过文本等待目标元素（支持多个选择器）
    async function waitForElementByText(selectors, text, timeout = 10000) {
        const selectorList = Array.isArray(selectors) ? selectors : [selectors];
        const startTime = Date.now();
        while (Date.now() - startTime < timeout) {
            for (const selector of selectorList) {
                const nodes = Array.from(document.querySelectorAll(selector));
                const match = nodes.find(node => (node.textContent || '').trim().includes(text) && isElementVisible(node));
                if (match) return match;
            }
            await new Promise(r => setTimeout(r, 100));
        }
        return null;
    }

    async function waitForClickableElementByText(selectors, text, timeout = 10000) {
        const selectorList = Array.isArray(selectors) ? selectors : [selectors];
        const startTime = Date.now();
        while (Date.now() - startTime < timeout) {
            for (const selector of selectorList) {
                const nodes = Array.from(document.querySelectorAll(selector));
                const match = nodes.find(node => (node.textContent || '').trim().includes(text) && isElementClickable(node));
                if (match) return match;
            }
            await new Promise(r => setTimeout(r, 100));
        }
        return null;
    }

    function findClickableElementByText(container, selectors, text) {
        const selectorList = Array.isArray(selectors) ? selectors : [selectors];
        for (const selector of selectorList) {
            const nodes = Array.from((container || document).querySelectorAll(selector));
            const match = nodes.find(node => (node.textContent || '').trim().includes(text) && isElementClickable(node));
            if (match) return match;
        }
        return null;
    }

    async function waitForDialogButtonByText(dialogTitle, buttonText, timeout = 10000) {
        const startTime = Date.now();
        while (Date.now() - startTime < timeout) {
            const dialogs = Array.from(document.querySelectorAll(SELECTORS.batchDialog)).filter(dialog => {
                if (!isElementVisible(dialog)) return false;
                if (!dialogTitle) return true;
                const header = dialog.querySelector(SELECTORS.dialogHeader);
                return header && (header.textContent || '').includes(dialogTitle);
            });

            for (const dialog of dialogs) {
                const button = findClickableElementByText(dialog, [SELECTORS.dialogFooterButton, SELECTORS.elementButton], buttonText);
                if (button) return button;
            }

            await new Promise(r => setTimeout(r, 100));
        }
        return null;
    }

    async function waitForMessageBoxButtonByText(buttonTexts, timeout = 10000) {
        const textList = Array.isArray(buttonTexts) ? buttonTexts : [buttonTexts];
        const startTime = Date.now();
        while (Date.now() - startTime < timeout) {
            const boxes = Array.from(document.querySelectorAll('.el-message-box')).filter(isElementVisible);
            for (const box of boxes) {
                const buttons = Array.from(box.querySelectorAll('.el-message-box__btns .el-button, button.el-button'));
                const button = buttons.find(btn => {
                    const text = (btn.textContent || '').trim();
                    return textList.some(targetText => text.includes(targetText)) && isElementClickable(btn);
                });
                if (button) return button;
            }
            await new Promise(r => setTimeout(r, 100));
        }
        return null;
    }

    async function waitForStableProcessButton(timeout = 10000) {
        const selectors = ['button', '.el-button', 'a.el-button'];
        const startTime = Date.now();
        let lastButton = null;
        let stableSince = 0;

        while (Date.now() - startTime < timeout) {
            if (!isRunning || manualStopped) return null;
            if ((window.location.href || '').includes('librarySignature')) return null;

            await waitForLoadingGone(3000);
            const candidates = selectors.flatMap(selector => Array.from(document.querySelectorAll(selector)));
            const button = candidates.find(node => {
                const text = (node.textContent || '').trim();
                return text.includes('处理') && isElementClickable(node);
            });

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

            await new Promise(r => setTimeout(r, 100));
        }
        return null;
    }

    // 等待 URL 包含指定片段
    async function waitForUrlIncludes(fragment, timeout = 10000) {
        const startTime = Date.now();
        while (Date.now() - startTime < timeout) {
            if ((window.location.href || '').includes(fragment)) return true;
            await new Promise(r => setTimeout(r, 100));
        }
        return false;
    }

    // 无限等待：直到 selector 命中（可选需可见）或被停止
    async function waitForElementNoTimeout(selector, checkVisible = false) {
        while (true) {
            if (!isRunning || manualStopped) return null;
            const el = document.querySelector(selector);
            if (el) {
                if (!checkVisible) return el;
                const rect = el.getBoundingClientRect();
                if (rect.width > 0 && rect.height > 0) return el;
            }
            await new Promise(r => setTimeout(r, 100));
        }
    }

    function isEnabled(element) {
        if (!element) return false;
        if (element.disabled) return false;
        const className = element.className || '';
        return !(typeof className === 'string' && /is-disabled/.test(className));
    }

    // 同时等待多个选择器的可见元素全部就绪
    async function waitForAllVisible(selectors, timeout = 10000) {
        const list = Array.isArray(selectors) ? selectors : [selectors];
        const start = Date.now();
        while (Date.now() - start < timeout) {
            if (!isRunning || manualStopped) return false;
            let allReady = true;
            for (const sel of list) {
                const el = document.querySelector(sel);
                if (!el) { allReady = false; break; }
                const rect = el.getBoundingClientRect();
                if (rect.width <= 0 || rect.height <= 0) { allReady = false; break; }
            }
            if (allReady) return true;
            await new Promise(r => setTimeout(r, 100));
        }
        return false;
    }

    // 无限等待：直到所有选择器对应元素都可见或运行被停止
    async function waitForAllVisibleNoTimeout(selectors) {
        const list = Array.isArray(selectors) ? selectors : [selectors];
        while (true) {
            if (!isRunning || manualStopped) return false;
            let allReady = true;
            for (const sel of list) {
                const el = document.querySelector(sel);
                if (!el) { allReady = false; break; }
                const rect = el.getBoundingClientRect();
                if (rect.width <= 0 || rect.height <= 0) { allReady = false; break; }
            }
            if (allReady) return true;
            await new Promise(r => setTimeout(r, 100));
        }
    }

    // 可靠点击：滚动到视图、校验可点击、失败则派发 MouseEvent
    async function performReliableClick(element) {
        if (!element) return false;
        try {
            element.scrollIntoView({ behavior: 'instant', block: 'center', inline: 'center' });
            await new Promise(r => setTimeout(r, 50));
            // 尝试点击 element 或其可点击父级（label）
            let target = element;
            if (!isElementClickable(target)) {
                const clickableAncestor = element.closest('label, button, a, .el-checkbox, .el-button');
                if (clickableAncestor) target = clickableAncestor;
            }
            if (!isElementClickable(target)) {
                console.log('元素暂不可点击，尝试派发点击事件');
                try { target.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true })); } catch (e) {}
                try { target.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, cancelable: true })); } catch (e) {}
                try { return target.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })); } catch (e) { return false; }
            }
            target.click();
            return true;
        } catch (e) {
            console.log('直接点击失败，改用事件派发');
            try { element.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true })); } catch (e2) {}
            try { element.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, cancelable: true })); } catch (e3) {}
            try { return element.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })); } catch (e4) { return false; }
        }
    }

    // 等待加载遮罩消失（Element UI 的 .el-loading-mask）
    async function waitForLoadingGone(timeout = 15000) {
        const startTime = Date.now();
        const isAnyMaskVisible = () => Array.from(document.querySelectorAll(SELECTORS.loadingMask)).some(isElementVisible);
        while (Date.now() - startTime < timeout) {
            if (!isAnyMaskVisible()) return true;
            await new Promise(r => setTimeout(r, 100));
        }
        return false;
    }

    // 按对话框标题文本等待并返回对应对话框元素
    async function waitForDialogByHeaderText(text, timeout = 10000) {
        const startTime = Date.now();
        while (Date.now() - startTime < timeout) {
            const dialogs = Array.from(document.querySelectorAll(SELECTORS.batchDialog));
            const found = dialogs.find(dlg => {
                const header = dlg.querySelector(SELECTORS.dialogHeader);
                return header && (header.textContent || '').includes(text) && isElementVisible(dlg);
            });
            if (found) return found;
            await new Promise(r => setTimeout(r, 100));
        }
        return null;
    }

    function getVisibleBatchTotalElement(scope) {
        const root = scope || document;
        const totals = Array.from(root.querySelectorAll(SELECTORS.batchPaginationTotal));
        return totals.find(el => isElementVisible(el) && /共\s*\d+\s*条/.test(el.textContent || '')) || null;
    }

    function getBatchTotalCount(scope) {
        const totalEl = getVisibleBatchTotalElement(scope) || getVisibleBatchTotalElement(document);
        if (!totalEl) return null;
        const match = (totalEl.textContent || '').match(/共\s*(\d+)\s*条/);
        return match ? Number(match[1]) : null;
    }

    function getVisibleBatchRowCount(scope) {
        const root = scope || document;
        return Array.from(root.querySelectorAll(SELECTORS.batchBodyCheckboxInput))
            .filter(el => isElementVisible(el.closest('.el-checkbox') || el))
            .length;
    }

    function getCheckedBatchRowCount(scope) {
        const root = scope || document;
        return Array.from(root.querySelectorAll(SELECTORS.batchCheckedCheckboxInput))
            .filter(el => isElementVisible(el.closest('.el-checkbox') || el))
            .length;
    }

    async function waitForBatchTotalReady(dialog, timeout = 15000, zeroStableMs = 2000) {
        const start = Date.now();
        let zeroSince = null;

        while (Date.now() - start < timeout) {
            if (!isRunning || manualStopped) return null;

            await waitForLoadingGone(3000);
            const totalCount = getBatchTotalCount(dialog);
            const rowCount = getVisibleBatchRowCount(dialog);

            if (typeof totalCount === 'number' && totalCount > 0) {
                addAutoSignEvent('batch_total_ready', { totalCount, rowCount }, 'info');
                return totalCount;
            }
            if (rowCount > 0) {
                addAutoSignEvent('batch_total_ready_by_rows', { totalCount, rowCount }, 'info');
                return typeof totalCount === 'number' && totalCount > 0 ? totalCount : rowCount;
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

            await new Promise(r => setTimeout(r, 200));
        }

        return getBatchTotalCount(dialog);
    }

    function findBatchQueryButton(scope) {
        const roots = [scope, document].filter(Boolean);
        for (const root of roots) {
            const buttons = Array.from(root.querySelectorAll('button.el-button, button'));
            const button = buttons.find(btn => {
                const text = (btn.textContent || '').trim();
                return text.includes('查询') && isElementClickable(btn);
            });
            if (button) return button;
        }
        return null;
    }

    function hasSubmittedBatchOnce() {
        return sessionStorage.getItem(BATCH_SUBMITTED_KEY) === 'true';
    }

    function markBatchSubmitted(detail = {}) {
        sessionStorage.setItem(BATCH_SUBMITTED_KEY, 'true');
        addAutoSignEvent('batch_submit', detail, 'info');
    }

    function resetBatchSubmitted() {
        sessionStorage.removeItem(BATCH_SUBMITTED_KEY);
    }

    async function waitForBatchListReadyByTrend(dialog, interval = getQueryIntervalMs(), timeout = 60000) {
        const start = Date.now();
        let previousCount = null;
        let nonDecreasingCount = 0;

        while (Date.now() - start < timeout) {
            if (!isRunning || manualStopped) return false;

            const queryButton = findBatchQueryButton(dialog);
            if (queryButton) {
                setStatus('正在刷新待签章列表...');
                await performReliableClick(queryButton);
            } else {
                console.log('未找到查询按钮，使用当前列表数量进行稳定性判断');
            }

            const currentCount = await waitForBatchTotalReady(dialog);
            if (currentCount === null) {
                return false;
            }

            console.log('当前待签章数量:', currentCount);
            setStatus(`正在刷新待签章列表，当前待签 ${currentCount} 条`);
            addAutoSignEvent('batch_trend_count', {
                currentCount,
                previousCount,
                nonDecreasingCount,
                intervalMs: interval
            }, 'info');

            if (previousCount !== null) {
                if (currentCount < previousCount) {
                    console.log('待签章数量仍在减少，继续查询:', currentCount, '<', previousCount);
                    addAutoSignEvent('batch_trend_decreasing', {
                        currentCount,
                        previousCount,
                        intervalMs: interval
                    }, 'info');
                    previousCount = currentCount;
                    nonDecreasingCount = 0;
                    await new Promise(r => setTimeout(r, interval));
                    continue;
                }
                if (currentCount >= previousCount) {
                    nonDecreasingCount += 1;
                    console.log('待签章数量未下降:', currentCount, '>=', previousCount, `(${nonDecreasingCount}/2)`);
                    if (nonDecreasingCount >= 2) {
                        console.log('待签章数量连续两次未下降，可以继续:', currentCount);
                        addAutoSignEvent('batch_trend_ready', {
                            currentCount,
                            previousCount,
                            nonDecreasingCount,
                            intervalMs: interval
                        }, 'info');
                        return true;
                    }
                }
            }

            previousCount = currentCount;
            await new Promise(r => setTimeout(r, interval));
        }

        notifyAttention('待签章列表长时间仍在减少，请人工检查列表刷新状态。');
        return false;
    }

    // 点击表头选择列复选框以全选当前页
    async function selectAllCurrentPageInDialog() {
        try {
            // 等待遮罩消失，避免被 loading 覆盖导致不可点击
            await waitForLoadingGone(15000);
            // 兼容不同结构：优先在对话框作用域内查找表头选择列
            const headerInput = await waitForElement(
                SELECTORS.batchHeaderCheckboxInput,
                10000,
                true
            );
            if (!headerInput) return false;

            const headerLabel = headerInput.closest('.el-checkbox') || headerInput;
            const headerInner = headerLabel.querySelector('.el-checkbox__inner') || headerLabel;
            await performReliableClick(headerInner);

            // 最长 3s 轮询，等待表体行全部 is-checked
            const start = Date.now();
            while (Date.now() - start < 3000) {
                const bodyInputs = Array.from(document.querySelectorAll(`${SELECTORS.batchDialog} ${SELECTORS.batchBodyCheckboxInput}, ${SELECTORS.batchBodyCheckboxInput}`));
                if (bodyInputs.length > 0 && bodyInputs.every(i => i.classList.contains('is-checked'))) {
                    return true;
                }
                await new Promise(r => setTimeout(r, 100));
            }
            return false;
        } catch (e) {
            console.error('selectAllCurrentPageInDialog 出错:', e);
            return false;
        }
    }

    // 在容器内勾选所有复选框
    async function checkAllBoxesIn(container) {
        try {
            const scope = container || document;
            // 优先尝试表头“全选”（弹窗内表格）
            const headerCheck = scope.querySelector(SELECTORS.batchHeaderCheckbox);
            if (headerCheck) {
                const headerLabel = headerCheck.classList.contains('el-checkbox__input') ? (headerCheck.closest('.el-checkbox') || headerCheck) : headerCheck;
                const headerInput = headerLabel.querySelector('.el-checkbox__input') || headerCheck;
                if (!headerInput || !headerInput.classList.contains('is-checked') || headerInput.classList.contains('is-indeterminate')) {
                    await performReliableClick(headerLabel);
                    // 等待表体勾选状态同步
                    const startHeaderWait = Date.now();
                    while (Date.now() - startHeaderWait < 3000) {
                        const bodyInputs = Array.from(scope.querySelectorAll(SELECTORS.batchBodyCheckboxInput));
                        if (bodyInputs.length > 0 && bodyInputs.every(i => i.classList.contains('is-checked'))) {
                            return true;
                        }
                        await new Promise(r => setTimeout(r, 100));
                    }
                } else {
                    // 表头已经是选中状态，校验表体
                    const bodyInputs = Array.from(scope.querySelectorAll(SELECTORS.batchBodyCheckboxInput));
                    if (bodyInputs.length > 0 && bodyInputs.every(i => i.classList.contains('is-checked'))) {
                        return true;
                    }
                }
            }

            // 如果还有未勾选，遍历主体行
            let bodyUnchecked = Array.from(scope.querySelectorAll(SELECTORS.batchBodyUncheckedCheckboxInput));
            if (bodyUnchecked.length) {
                const body = scope.querySelector(SELECTORS.batchBodyWrapper);
                if (body && body.scrollHeight > body.clientHeight) {
                    body.scrollTop = 0;
                }
                const wrappers = scope.querySelectorAll(`${SELECTORS.batchBodyWrapper} .el-checkbox`);
                for (let wrapper of wrappers) {
                    const input = wrapper.querySelector('.el-checkbox__input');
                    if (input && !input.classList.contains('is-checked')) {
                        wrapper.scrollIntoView({ block: 'center' });
                        wrapper.click();
                        await new Promise(r => setTimeout(r, 100));
                    }
                }
            }

            // 二次确认（防异步渲染遗漏）：再次轮询直到全选或超时
            const start = Date.now();
            while (Date.now() - start < 3000) {
                const rest = scope.querySelectorAll(SELECTORS.batchBodyUncheckedCheckboxInput);
                if (rest.length === 0) break;
                for (let el of Array.from(rest)) {
                    const wrapper = el.closest('.el-checkbox');
                    if (wrapper) {
                        wrapper.scrollIntoView({ block: 'center' });
                        wrapper.click();
                        await new Promise(r => setTimeout(r, 80));
                    }
                }
            }

            const allChecked = Array.from(scope.querySelectorAll(SELECTORS.batchBodyCheckboxInput)).every(c => c.classList.contains('is-checked'));
            return allChecked || !!(scope.querySelector(SELECTORS.batchBodyWrapper)?.querySelectorAll('.el-checkbox__input').length);
        } catch (e) {
            console.error('checkAllBoxesIn 出错:', e);
            return false;
        }
    }

    // 选中所有复选框的函数
    async function checkAllBoxes() {
        try {
            console.log('开始选中所有复选框...');
            
            // 获取所有复选框的父元素
            const checkboxWrappers = document.querySelectorAll('.el-checkbox');
            console.log(`找到 ${checkboxWrappers.length} 个复选框`);

            for (let wrapper of checkboxWrappers) {
                // 获取实际的input元素
                const input = wrapper.querySelector('.el-checkbox__original');
                const label = wrapper.querySelector('.el-checkbox__input');
                
                if (input && !label.classList.contains('is-checked')) {
                    console.log('点击未选中的复选框');
                    wrapper.click(); // 点击整个wrapper而不是input
                    // 等待选中状态更新
                    await new Promise(resolve => setTimeout(resolve, 200));
                }
            }

            // 验证所有复选框是否都已选中
            const allChecked = Array.from(document.querySelectorAll('.el-checkbox__input'))
                .every(checkbox => checkbox.classList.contains('is-checked'));
            
            console.log('复选框全部选中状态:', allChecked);
            return allChecked;
        } catch (error) {
            console.error('选择复选框时出错:', error);
            return false;
        }
    }

    // 查找电子签章按钮的函数
    async function findSignButton() {
        console.log('开始查找电子签章按钮...');
        
        // 方法1：通过文本内容查找
        const buttons = Array.from(document.querySelectorAll('button'));
        const signButton = buttons.find(button => 
            button.textContent.trim().includes('电子签章')
        );
        
        if (signButton) {
            console.log('通过文本内容找到电子签章按钮');
            return signButton;
        }

        // 方法2：通过常见按钮类名查找
        const signButton2 = findClickableElementByText(document, SELECTORS.signEntryButton, '电子签章');
        if (signButton2) {
            console.log('通过类名和属性找到电子签章按钮');
            return signButton2;
        }

        // 方法3：通过span内容查找
        const spans = Array.from(document.querySelectorAll('button span'));
        const targetSpan = spans.find(span => 
            span.textContent.trim().includes('电子签章')
        );
        if (targetSpan) {
            console.log('通过span内容找到电子签章按钮');
            return targetSpan.closest('button');
        }

        console.log('未找到电子签章按钮');
        return null;
    }

    function resetSignEntryClickedFlags() {
        try {
            document.querySelectorAll('[data-auto-sign-entry-clicked]').forEach(element => {
                delete element.dataset.autoSignEntryClicked;
            });
        } catch (e) {}
    }

    async function waitForEntryFlowReady(timeout = ENTRY_FLOW_READY_TIMEOUT) {
        const start = Date.now();
        addAutoSignEvent('entry_flow_wait_start', { timeout }, 'info');

        while (Date.now() - start < timeout) {
            if (!isRunning || manualStopped) return false;

            await waitForLoadingGone(3000);
            const currentUrl = window.location.href || '';
            if (currentUrl.includes('librarySignature')) {
                addAutoSignEvent('entry_flow_ready', {
                    reason: 'library_signature_url',
                    elapsedMs: Date.now() - start
                }, 'info');
                return true;
            }

            const processButton = await waitForStableProcessButton(800);
            if (processButton) {
                addAutoSignEvent('entry_flow_ready', {
                    reason: 'process_button_ready',
                    elapsedMs: Date.now() - start
                }, 'info');
                return true;
            }

            await new Promise(r => setTimeout(r, 200));
        }

        addAutoSignEvent('entry_flow_timeout', { timeout }, 'error');
        return false;
    }

    // 初始化流程
    async function initializeProcess() {
        try {
            console.log('开始初始化流程...');
            setStatus('正在启动自动签章流程...');
            
            // 1. 首先等待并点击电子签章按钮
            console.log('第一步：查找电子签章按钮');
            setStatus('正在查找电子签章入口...');
            const signButton = await findSignButton();
            if (!signButton) {
                console.log('未找到电子签章按钮，按无电子签章待办处理并停止流程');
                addAutoSignEvent('todo_no_sign_entry', {
                    pageType: getPageTypeForLog()
                }, 'info');
                stopProcess(true);
                setStatus('没有电子签章待办，已停止', 'idle');
                return true;
            }

            // 2. 点击电子签章按钮
            console.log('点击电子签章按钮');
            setStatus('正在进入电子签章流程...');
            // 添加防止重复点击的标记
            if (signButton.dataset.autoSignEntryClicked) {
                console.log('电子签章按钮已经被点击过，跳过');
                addAutoSignEvent('sign_entry_click_skipped', {
                    reason: 'entry_button_already_clicked'
                }, 'warn');
            } else {
                signButton.dataset.autoSignEntryClicked = 'true';
                try {
                    signButton.click();
                    console.log('电子签章按钮点击成功');
                    addAutoSignEvent('sign_entry_click', {
                        method: 'native_click'
                    }, 'info');
                } catch (e) {
                    console.log('常规点击失败，尝试模拟点击事件');
                    const clickEvent = new MouseEvent('click', {
                        view: window,
                        bubbles: true,
                        cancelable: true
                    });
                    signButton.dispatchEvent(clickEvent);
                    addAutoSignEvent('sign_entry_click', {
                        method: 'dispatch_event'
                    }, 'info');
                }
            }

            const entryReady = await waitForEntryFlowReady(ENTRY_FLOW_READY_TIMEOUT);
            if (!entryReady) {
                notifyAttention('进入电子签章流程超过 2 分钟仍未出现处理按钮或批量签章页面，请检查页面加载状态或浏览器弹窗权限。');
                stopProcess(true);
                return false;
            }

            console.log('等待列表刷新完成...');
            setStatus('正在等待待办列表刷新...');
            await waitForLoadingGone(15000);

            // 3. 等待并点击处理按钮（持续等待直到出现为止）
            console.log('第二步：等待处理按钮出现...');
            setStatus('正在查找处理按钮...');
            let processButton = null;
            while (true) {
                if (!isRunning || manualStopped) {
                    console.log('已停止或手动停止，终止等待处理按钮');
                    return false;
                }
                // 若已跳转至批量签章页，停止等待
                if ((window.location.href || '').includes('librarySignature')) {
                    break;
                }
                processButton = await waitForStableProcessButton(3000);
                if (processButton) break;
                await new Promise(r => setTimeout(r, 500));
            }
            if (processButton) {
                console.log('点击处理按钮');
                setStatus('正在打开待处理签章任务...');
                await performReliableClick(processButton);
            }
            // 等待跳转到批量签章页或批量签章按钮出现
            setStatus('正在等待进入批量签章页面...');
            const jumpedToList = await waitForUrlIncludes('librarySignature', 15000);
            if (!jumpedToList) {
                await waitForElement(SELECTORS.batchSignIcon, 15000, true);
            }
            if (!(window.location.href || '').includes('librarySignature')) {
                console.log('尚未真正进入批量签章页面，等待页面跳转后由运行状态续接流程');
                setStatus('正在等待页面进入批量签章流程...');
                addAutoSignEvent('todo_wait_library_signature', {
                    url: window.location.href
                }, 'info');
                return true;
            }

            // 待办页只负责进入批量签章环境；批量弹窗、首次快速勾选、
            // 后续列表刷新稳定判断统一交给新版批量流程处理。
            console.log('已进入批量签章环境，交给统一批量流程处理');
            setStatus('已进入批量签章页面，准备打开批量签章窗口...');
            return await handleBatchSignaturePage();

        } catch (error) {
            console.error('初始化流程出错:', error);
            return false;
        }
    }

    // 修改签名操作页面的处理流程
    async function handleSignaturePage() {
        try {
            console.log('开始签名页面处理流程');
            setStatus('正在等待画布和签名模块加载...');

            while (isRunning && !manualStopped) {
                // 执行签名流程
                setStatus('正在执行签名操作...');
                let signedOk = false;
                for (let attempt = 1; attempt <= 2; attempt++) { // 失败可重签一次
                    const ok = await signProcess();
                    if (ok) {
                        signedOk = true;
                        setStatus('当前文件签名成功，准备处理下一个...');
                        break;
                    }
                    if (!isRunning || manualStopped) {
                        return;
                    }
                    console.log('签名失败，准备重试第', attempt, '次');
                    setStatus('签名失败，正在重试...');
                }

                if (!signedOk) {
                    console.log('签名重试后仍失败，回到列表状态检测');
                    setStatus('签名失败，正在检测待签列表状态...');
                    const ok = await runDetectionFlow();
                    if (!ok) {
                        notifyAttention('当前文件签名失败，且列表仍存在待签署文件。请人工检查页面状态或弹窗权限。');
                        setStatus('签名失败，请检查浏览器是否拦截弹窗或刷新页面后重试');
                        stopProcess(true);
                    }
                    return;
                }

                // 每个文件处理后（成功或跳过）统一等待 2s 再切换
                await new Promise(resolve => setTimeout(resolve, 2000));

                if (!isRunning || manualStopped) {
                    return;
                }

                // 切换到下一个文件（仅以签名流程返回成功为依据，不再依赖列表图标类）
                setStatus('正在切换下一个待签文件，等待画布和签名模块加载...');
                const hasNextFile = await clickNextFile();

                if (hasNextFile) {
                    continue;
                }
                if (hasNextFile === null) {
                    return;
                }

                console.log('所有文件已签名完成，处理完成弹窗');
                setStatus('没有检测到待签文件，正在处理完成确认...');
                // 处理完成弹窗
                const finalConfirmButton = await waitForMessageBoxButtonByText(['确定', '确认'], 2000);
                if (finalConfirmButton) {
                    console.log('点击最终确认按钮');
                    setStatus('正在确认本批次签章完成...');
                    finalConfirmButton.click();
                }
                // 如果没有出现最终弹窗，说明可能有文件被跳过，启动检测流程
                const finalBox = await waitForElement('.el-message-box', 2000, true);
                if (!finalBox) {
                    console.log('未检测到最终完成弹窗，启动检测流程');
                    setStatus('正在复查待签文件列表...');
                    const ok = await runDetectionFlow();
                    if (!ok) {
                        notifyAttention('签章检测遍历完成，仍未出现完成确认弹窗，请人工检查可能被跳过的文件');
                        setStatus('复查后仍有异常，请人工检查页面状态');
                        stopProcess(true);
                    }
                }
                return;
            }
            
        } catch (error) {
            console.error('签名页面处理出错:', error);
            setStatus('签名页面处理失败，请刷新页面后重试');
        }
    }

    function isFileItemSelected(file) {
        if (!file) return false;
        const targetFile = file;
        if (targetFile.matches('.is-active, .active, .current, .selected')) {
            return true;
        }
        const selectedEl = file.querySelector(
            '.el-radio__input.is-checked, .el-checkbox__input.is-checked, .el-icon-check, .el-icon-circle-check, .el-icon-success, .is-checked, [aria-checked="true"], [aria-selected="true"]'
        );
        return !!selectedEl;
    }

    function getFileItemName(file) {
        return file?.querySelector(SELECTORS.fileTitle)?.textContent?.trim() || '未知文件';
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
                fileName: getFileItemName(file)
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

    function markSelectedFileSignedLocally() {
        const selectedFile = getCurrentProcessingFile() || Array.from(document.querySelectorAll(SELECTORS.fileListItem)).find(file => isFileItemSelected(file));
        if (!selectedFile) {
            addAutoSignEvent('local_file_signed_missing_selected', {}, 'warn');
            return;
        }
        selectedFile.setAttribute(LOCAL_SIGNED_FILE_ATTR, 'true');
        addAutoSignEvent('local_file_signed', {
            fileName: getFileItemName(selectedFile)
        }, 'info');
        currentProcessingFile = null;
    }

    async function waitForNextFileReady(targetFile, previousCanvas = null, timeout = getNextFileTimeoutMs()) {
        const start = Date.now();
        let readySince = null;
        let lastSnapshotAt = 0;
        addAutoSignEvent('next_file_wait_start', {
            timeout,
            timeoutMinutes: getNextFileTimeoutMinutes()
        }, 'info');

        while (Date.now() - start < timeout) {
            if (!isRunning || manualStopped) return false;

            await waitForLoadingGone(3000);
            const canvas = document.querySelector(SELECTORS.signatureCanvas);
            const signatureModule = document.querySelector(SELECTORS.signatureModule);
            const canvasReady = !!canvas && isElementVisible(canvas);
            const signatureReady = !!signatureModule && isElementVisible(signatureModule);
            const canvasChangedOrStable = !previousCanvas || canvas !== previousCanvas || Date.now() - start >= 800;

            if (Date.now() - lastSnapshotAt >= 10000) {
                addAutoSignEvent('next_file_wait_snapshot', {
                    elapsedMs: Date.now() - start,
                    canvasReady,
                    signatureReady,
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
                        canvasChanged: !!previousCanvas && canvas !== previousCanvas
                    }, 'info');
                    return true;
                }
            } else {
                readySince = null;
            }

            await new Promise(r => setTimeout(r, 100));
        }

        addAutoSignEvent('next_file_timeout', {
            timeout,
            timeoutMinutes: getNextFileTimeoutMinutes()
        }, 'error');
        return false;
    }

    // 获取文件列表并点击第一个待签署的文件
    async function clickNextFile() {
        try {
            const fileList = document.querySelectorAll(SELECTORS.fileListItem);
            if (!fileList.length) {
                console.log('未找到文件列表');
                setStatus('未找到文件列表，请刷新页面后重试');
                return false;
            }

            // 查找第一个待签署的文件
            let targetFile = null;
            let targetFileName = '';
            
            for (let file of fileList) {
                const pendingStatus = file.querySelector(SELECTORS.pendingStatus);
                if (pendingStatus) {
                    if (isLocallySignedFile(file)) {
                        addAutoSignEvent('skip_locally_signed_file', {
                            fileName: getFileItemName(file)
                        }, 'warn');
                        continue;
                    }
                    targetFile = file;
                    targetFileName = getFileItemName(file);
                    break;
                }
            }

            if (targetFile) {
                console.log('找到第一个待签署文件:', targetFileName);
                setStatus(`正在处理待签文件：${targetFileName}`);
                const previousCanvas = document.querySelector(SELECTORS.signatureCanvas);
                setCurrentProcessingFile(targetFile, 'click_next_file');
                targetFile.querySelector(SELECTORS.fileTitle)?.click();
                console.log('切换到待签署文件，等待页面就绪...');
                setStatus('正在切换下一个待签文件，等待页面就绪...');
                const ready = await waitForNextFileReady(targetFile, previousCanvas);
                if (!ready) {
                    notifyAttention(`切换待签文件超过 ${getNextFileTimeoutMinutes()} 分钟仍未加载完成，请检查网络、页面加载状态或浏览器弹窗权限。`);
                    stopProcess(true);
                    return null;
                }
                return true;
            }

            console.log('没有更多待签署的文件');
            setStatus('没有检测到待签文件');
            return false;
        } catch (error) {
            console.error('切换文件时出错:', error);
            setStatus('切换待签文件失败，请刷新页面后重试');
            return null;
        }
    }

    // 统一检测流程：优先处理待签署文件，直到出现完成确认弹窗
    async function runDetectionFlow() {
        try {
            console.log('%c进入检测流程：优先处理待签署文件', 'color: purple; font-weight: bold');
            setStatus('正在复查待签文件列表...');
            const fileList = document.querySelectorAll(SELECTORS.fileListItem);
            
            // 首先过滤出待签署的文件
            const pendingFiles = [];
            for (let file of fileList) {
                if (file.querySelector(SELECTORS.pendingStatus)) {
                    if (isLocallySignedFile(file)) {
                        addAutoSignEvent('skip_locally_signed_file', {
                            fileName: getFileItemName(file),
                            source: 'detection_flow'
                        }, 'warn');
                        continue;
                    }
                    pendingFiles.push(file);
                }
            }
            
            // 先处理待签署文件
            if (pendingFiles.length > 0) {
                console.log(`检测到 ${pendingFiles.length} 个待签署文件，优先处理`);
                setStatus(`检测到 ${pendingFiles.length} 个待签文件，继续处理...`);
                for (let file of pendingFiles) {
                    const titleEl = file.querySelector(SELECTORS.fileTitle);
                    const name = titleEl?.textContent?.trim();
                    console.log('检测待签署文件:', name);
                    setStatus(`正在复查文件：${name}`);
                    const previousCanvas = document.querySelector(SELECTORS.signatureCanvas);
                    setCurrentProcessingFile(file, 'detection_flow');
                    titleEl?.click();
                    const ready = await waitForNextFileReady(file, previousCanvas);
                    if (!ready) {
                        console.log('检测流程：切换待签文件超时');
                        setStatus('切换待签文件超时，请检查页面加载状态');
                        return false;
                    }

                    // 文件是否待签以列表 pending 状态为准；控件缺失视为异常，不再推断为已签。
                    const canvas = await waitForElement(SELECTORS.signatureCanvas, 5000, true);
                    if (!canvas) {
                        console.log('检测流程：待签文件画布未出现，判定为异常');
                        setStatus('待签文件画布未出现，请刷新页面后重试');
                        return false;
                    }
                    const sig = document.querySelector(SELECTORS.signatureModule);
                    if (!sig || !isElementVisible(sig)) {
                        console.log('检测流程：待签文件签名模块未出现，判定为异常');
                        setStatus('待签文件签名模块未出现，请检查浏览器是否拦截弹窗');
                        return false;
                    }

                    // 可签则执行签名流程（含失败重试一次）
                    setStatus('正在执行签名操作...');
                    let ok = await signProcess();
                    if (!ok) {
                        console.log('检测流程：首签失败，重试一次');
                        setStatus('签名失败，正在重试...');
                        ok = await signProcess();
                    }

                    // 每次签名后检查是否弹出完成确认弹窗（如出现则视为整批结束）
                    // 检测流程：若出现完成确认弹窗则点击并结束
                    const finalBox = await waitForElement('.el-message-box', 3000, true);
                    if (finalBox) {
                        const finalBtn = await waitForMessageBoxButtonByText(['确定', '确认'], 3000);
                        if (finalBtn) {
                            setStatus('正在确认本批次签章完成...');
                            await performReliableClick(finalBtn);
                            const startClose = Date.now();
                            while (document.querySelector('.el-message-box')) {
                                if (Date.now() - startClose > 5000) break;
                                await new Promise(r => setTimeout(r, 100));
                            }
                        }
                        console.log('检测流程：出现完成确认弹窗，结束检测');
                        setStatus('本批次签章完成，继续检查下一批...');
                        return true;
                    }
                }
            }
            
            // 列表中没有 pending 状态时，认为没有待签文件，不再通过画布/签名模块反推已签状态。
            console.log('检测流程：列表中没有待签署文件');
            setStatus('没有检测到待签文件');
            return true;
        } catch (e) {
            console.error('检测流程出错:', e);
            return false;
        }
    }

    function notifyAttention(message) {
        addAutoSignLog(message, 'error');
        addAutoSignEvent('attention_required', { message }, 'error');
        try {
            alert(message);
        } catch (e) {}
        try {
            const originalTitle = document.title;
            let flash = true;
            const id = setInterval(() => {
                document.title = flash ? '【需要处理】' + originalTitle : originalTitle;
                flash = !flash;
            }, 600);
            // 30 秒后停止闪烁
            setTimeout(() => { clearInterval(id); document.title = originalTitle; }, 30000);
        } catch (e) {}
        try {
            if (window.Notification && Notification.permission === 'granted') {
                new Notification('签章需要人工介入', { body: message });
            } else if (window.Notification && Notification.permission !== 'denied') {
                Notification.requestPermission();
            }
        } catch (e) {}
    }

    async function getCurrentSignTarget() {
        if (getSignPlacementMode() === SIGN_PLACEMENT_MODES.FIXED) {
            const canvas = document.querySelector(SELECTORS.signatureCanvas);
            if (!canvas) return null;
            return { canvas, position: calculateSignPosition(canvas), template: null };
        }

        const template = getActiveSignPositionTemplate();
        if (!template) {
            notifyAttention('当前选择了位置模板模式，但尚未选择模板。请停止后在设置中选择模板。');
            stopProcess(true);
            return null;
        }

        const pages = getSignaturePageBoxes();
        if (!template.visualAnchor) {
            notifyAttention(`位置模板“${template.name}”缺少表格锚点，请重新学习后再运行。`);
            stopProcess(true);
            return null;
        }
        setStatus(`正在匹配模板“${template.name}”的表格位置...`);
        const visualMatch = await findVisualAnchorAcrossPages(pages, template);
        if (!visualMatch?.matched) {
            const reason = visualMatch?.reason === 'ambiguous'
                ? '找到多个相近的表格位置'
                : '没有找到足够相似的表格位置';
            notifyAttention(`位置模板“${template.name}”${reason}，已停止自动签章。请确认文件版式后重新学习模板。`);
            stopProcess(true);
            return null;
        }
        const pageNumber = visualMatch.pageNumber;
        const canvasBox = visualMatch.canvasBox;
        const canvas = visualMatch.canvas;
        const xRatio = visualMatch.targetXRatio;
        const yRatio = visualMatch.targetYRatio;
        const visualScore = visualMatch.score;
        setStatus(`已通过表格锚点定位第 ${pageNumber} / ${pages.length} 页`);

        if (!canvas) {
            notifyAttention(`位置模板“${template.name}”对应页面的画布未加载，请刷新后重试。`);
            stopProcess(true);
            return null;
        }

        const currentAspectRatio = getCanvasBoxAspectRatio(canvasBox);
        if (template.pageAspectRatio && currentAspectRatio) {
            const differenceRatio = Math.abs(currentAspectRatio - template.pageAspectRatio) / template.pageAspectRatio;
            if (differenceRatio > 0.04) {
                notifyAttention(`位置模板“${template.name}”页面比例与模板不一致，已停止自动落章。`);
                stopProcess(true);
                return null;
            }
        }

        try { canvasBox.scrollIntoView({ behavior: 'instant', block: 'center', inline: 'center' }); } catch (e) {}
        await new Promise(resolve => setTimeout(resolve, 300));
        const rect = canvas.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) {
            notifyAttention(`位置模板“${template.name}”的目标页不可见，请刷新后重试。`);
            stopProcess(true);
            return null;
        }

        const position = {
            x: rect.left + rect.width * xRatio,
            y: rect.top + rect.height * yRatio
        };
        addAutoSignEvent('template_sign_target', {
            templateName: template.name,
            pageNumber,
            totalPages: pages.length,
            xRatio,
            yRatio,
            targetSource: 'visual-anchor',
            visualScore
        }, 'info');
        return { canvas, position, template, pageNumber, totalPages: pages.length };
    }

    // 主要签署流程 - 移除 data-v 属性依赖
    async function signProcess() {
        try {
            console.log('开始签署流程...');
            setStatus('正在准备签署当前文件...');
            
            // 签名页只负责执行当前待签文件；是否待签以列表状态为准。
            console.log('等待画布和签名模块可见...');
            setStatus('正在等待画布和签名模块加载...');
            const pageReady = await waitForAllVisible([SELECTORS.signatureCanvas, SELECTORS.signatureModule], getNextFileTimeoutMs());
            if (!pageReady) {
                if (!isRunning || manualStopped) {
                    console.log('等待被中断（停止或手动停止）');
                    setStatus('签章流程已停止');
                    return false;
                }
                console.log('签章页面加载超时');
                notifyAttention(`签章页面超过 ${getNextFileTimeoutMinutes()} 分钟仍未加载完成，请检查网络、页面加载状态或浏览器弹窗权限。`);
                stopProcess(true);
                return false;
            }
            await new Promise(r => setTimeout(r, 500));
            
            let signatureModuleNow = document.querySelector(SELECTORS.signatureModule);
            if (!signatureModuleNow || !isElementVisible(signatureModuleNow)) {
                console.log('画布存在，但签名模块未出现，返回失败并交由列表状态判断');
                setStatus('签名模块未出现，请检查浏览器是否拦截弹窗');
                return false;
            }
            const surveyDetection = detectSurveyReportDocument();
            if (surveyDetection.isSurveyReport) {
                const surveyOutcome = await handleSurveyReportSignProcess(signatureModuleNow, surveyDetection);
                if (surveyOutcome && surveyOutcome.handled) {
                    return Boolean(surveyOutcome.signed);
                }
            }
            const signTarget = await getCurrentSignTarget();
            if (!signTarget) {
                return false;
            }
            // 优先真实点击；如被拦截，再用事件模拟
            setStatus('正在执行签名操作...');
            try { signatureModuleNow.click(); } catch (e) { try { signatureModuleNow.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })); } catch (e2) {} }
            simulateClick(signTarget.canvas, signTarget.position.x, signTarget.position.y);

            // 点击确认签署（签章成功的唯一依据：确认签署后出现确认弹窗）
            console.log('查找确认签署按钮...');
            setStatus('正在查找确认签署按钮...');
            const confirmButton = await waitForClickableElementByText(SELECTORS.primaryButton, '确认签署', 10000);
            if (confirmButton) {
                console.log('找到确认签署按钮，点击中...');
                setStatus('正在提交当前文件签名...');
                confirmButton.click();
                
                // 处理确认弹窗
                console.log('等待确认弹窗...');
                setStatus('正在等待签名确认弹窗...');
                const confirmDialog = await waitForMessageBoxButtonByText(['确定', '确认'], 10000);
                if (confirmDialog) {
                    console.log('找到弹窗确认按钮，点击中...');
                    setStatus('正在确认当前文件签名...');
                    confirmDialog.click();
                } else {
                    console.log('未找到弹窗确认按钮，视为本次签名失败（需重试当前文件）');
                    setStatus('未找到确认弹窗按钮，请检查浏览器是否拦截弹窗');
                    return false;
                }
            } else {
                console.log('未找到确认签署按钮，返回失败并交由列表状态判断');
                setStatus('未找到确认签署按钮，请刷新页面后重试');
                return false;
            }

            setStatus('当前文件签名成功');
            markSelectedFileSignedLocally();
            return true;
        } catch (error) {
            console.error('签署过程出错:', error);
            setStatus('签署过程失败，请刷新页面后重试');
            return false;
        }
    }

    // 检查当前页面类型
    function getPageType() {
        const currentUrl = window.location.href;
        console.log('当前页面URL:', currentUrl);
        
        if (currentUrl.includes('todoList')) {
            return 'todoList';
        } else if (currentUrl.includes('librarySignature')) {
            return 'librarySignature';
        } else if (currentUrl.includes('pageseal/signature')) {
            return 'signature';
        }
        return 'unknown';
    }

    function isSupportedAutoSignPage() {
        return getPageType() !== 'unknown';
    }

    function isCurrentPageVisible() {
        return document.visibilityState === 'visible';
    }

    function removeControlUi() {
        const toolbar = document.querySelector('div[data-auto-sign-toolbar]');
        const button = document.querySelector('button[data-auto-sign-control]');
        const settingsButton = document.querySelector('button[data-auto-sign-settings]');
        const settingsPanel = document.querySelector('div[data-auto-sign-settings-panel]');
        const badge = document.querySelector('span[data-auto-sign-status]');
        if (toolbar) toolbar.remove();
        if (button) button.remove();
        if (settingsButton) settingsButton.remove();
        if (settingsPanel) closeSettingsPanel();
        if (badge) badge.remove();
        removePositionTemplateReview();
        removeSurveyUiOverlays(true);
        statusBadge = null;
    }

    function syncControlVisibility() {
        if (getPageType() !== 'signature' && positionTemplateLearningState) {
            positionTemplateLearningState = null;
            removePositionTemplateLearningControls();
        }
        if (isSupportedAutoSignPage()) {
            createControlButton();
            return;
        }
        if (!isRunning && !processStarted) {
            removeControlUi();
        }
    }

    // 全局变量
    let isRunning = false;
    let processStarted = false;
    let controlButton = null;
    let manualStopped = false;
    let currentProcessingFile = null;
    let lastStopLogAt = 0;
    let lastStopLogManual = null;
    // 屏幕常亮 Wake Lock
    let screenWakeLock = null;
    // 自动关闭 Element 消息弹窗
    let messageBoxObserver = null;
    let messageBoxCloserTimer = null;

    async function acquireWakeLock() {
        try {
            if ('wakeLock' in navigator) {
                screenWakeLock = await navigator.wakeLock.request('screen');
                screenWakeLock.addEventListener('release', () => {
                    console.log('Wake Lock released');
                });
                console.log('Wake Lock acquired');
            } else {
                console.log('Wake Lock API not supported in this browser');
            }
        } catch (e) {
            console.warn('Wake Lock request failed:', e);
        }
    }

    async function releaseWakeLock() {
        try {
            if (screenWakeLock) {
                await screenWakeLock.release();
                screenWakeLock = null;
            }
        } catch (e) {
            console.warn('Wake Lock release failed:', e);
        }
    }

    function startAutoCloseMessageBox() {
        try {
            stopAutoCloseMessageBox();
            const tryClose = () => {
                const btn = document.querySelector('.el-message-box__btns .el-button--primary, .el-message-box .el-button--primary');
                if (btn && isElementVisible(btn)) {
                    btn.click();
                }
            };
            messageBoxObserver = new MutationObserver(() => tryClose());
            messageBoxObserver.observe(document.body, { childList: true, subtree: true });
            messageBoxCloserTimer = setInterval(tryClose, 300);
        } catch (e) {
            console.warn('startAutoCloseMessageBox failed:', e);
        }
    }

    function stopAutoCloseMessageBox() {
        try {
            if (messageBoxObserver) {
                messageBoxObserver.disconnect();
                messageBoxObserver = null;
            }
            if (messageBoxCloserTimer) {
                clearInterval(messageBoxCloserTimer);
                messageBoxCloserTimer = null;
            }
        } catch (e) {}
    }

    // 更新运行状态的函数
    function updateRunningState(running, syncGmRunning = true, stateOverride = null) {
        console.log('更新运行状态:', running);
        const targetState = stateOverride || (running ? AUTO_SIGN_STATES.RUNNING : AUTO_SIGN_STATES.IDLE);
        setAutoSignState(targetState, syncGmRunning);
        
        // 更新按钮文本与层级样式
        const button = document.querySelector('button[data-auto-sign-control]');
        if (button) {
            button.innerHTML = running ? '停止运行' : '运行';
            button.className = running ? 'as-btn as-btn--danger-solid' : 'as-btn as-btn--primary';
        }
        updateSettingsButtonState(running);
    }

    function runProcessHandler(handler, label) {
        Promise.resolve()
            .then(handler)
            .catch(error => {
                console.error(`${label}执行出错:`, error);
            })
            .finally(() => {
                processStarted = false;
            });
    }

    // 修改startProcess函数
    function startProcess() {
        if (positionTemplateLearningState) {
            setStatus('请先保存位置或取消学习，再开始运行', 'error');
            return;
        }
        if (manualStopped || isAutoSignManuallyStoppedState()) {
            console.log('检测到手动停止标记，禁止启动');
            return;
        }
        if (processStarted) {
            console.log('已有处理流程正在运行，忽略重复启动');
            return;
        }
        if (getSignPlacementMode() === SIGN_PLACEMENT_MODES.TEMPLATE && !getActiveSignPositionTemplate()) {
            setStatus('请先在设置中选择位置模板，再开始运行', 'error');
            return;
        }
        
        const wasAlreadyRunning = isAutoSignRunningState() || sessionStorage.getItem(AUTO_SIGN_STATE_KEY) === AUTO_SIGN_STATES.RUNNING;
        if (!wasAlreadyRunning) {
            resetBatchSubmitted();
            clearLocalSignedFileMarkers();
        }
        const selectedPosition = getSignPositionMode();
        console.log('本次运行签字位置:', getSignPositionLabel(selectedPosition), selectedPosition);
        console.log('启动处理流程');
        processStarted = true;
        isRunning = true;
        addAutoSignEvent('start_process', {
            signPosition: selectedPosition,
            signPositionLabel: getSignPositionLabel(selectedPosition),
            signPlacementMode: getSignPlacementMode(),
            signPlacementLabel: getSignPlacementLabel(),
            wasAlreadyRunning
        }, 'info');
        setAutoSignState(AUTO_SIGN_STATES.RUNNING);
        updateRunningState(true);
        // 保持屏幕常亮，避免熄屏中断
        acquireWakeLock();
        // 开启自动关闭完成确认弹窗
        startAutoCloseMessageBox();
        setStatus(`运行中：${getSignPlacementLabel()}`);
        
        // 检查是否是签名页面
        if (window.location.href.includes('pageseal/signature')) {
            console.log('在签名页面启动流程');
            runProcessHandler(handleSignaturePage, '签名页面流程');
            return;
        }

        // 其他页面的处理逻辑
        const pageType = getPageType();
        switch (pageType) {
            case 'todoList':
                runProcessHandler(initializeProcess, '待办页面初始化流程');
                return; // 添加这一行，避免继续执行
            case 'librarySignature':
                runProcessHandler(handleBatchSignaturePage, '批量签章页面流程');
                break;
            default:
                console.log('未知页面类型');
                processStarted = false;
                break;
        }
    }

    function shouldIgnoreRepeatedStop(manual) {
        const now = Date.now();
        return lastStopLogManual === manual && now - lastStopLogAt < 1000;
    }

    function markStopLogged(manual) {
        lastStopLogManual = manual;
        lastStopLogAt = Date.now();
    }

    // 修改stopProcess函数
    function stopProcess(manual = false) {
        console.log('停止处理流程', manual ? '(手动停止)' : '(自动停止)');
        const repeatedStop = shouldIgnoreRepeatedStop(manual);
        if (!repeatedStop) {
            addAutoSignEvent('stop_process', {
                manual,
                batchSubmitted: hasSubmittedBatchOnce()
            }, manual ? 'warn' : 'info');
            markStopLogged(manual);
        }
        processStarted = false;
        isRunning = false;
        releaseWakeLock();
        stopAutoCloseMessageBox();
        removeSurveyUiOverlays(true);
        resetSignEntryClickedFlags();
        setStatus('已停止', 'idle', !repeatedStop);
        
        if (manual) {
            resetBatchSubmitted();
            console.log('已标记为手动停止，将不会自动重启');
        }
        
        updateRunningState(false, true, manual ? AUTO_SIGN_STATES.STOPPED : AUTO_SIGN_STATES.IDLE);

        if (!manual) {
            addAutoSignEvent('auto_stop_without_reload', {
                pageType: getPageTypeForLog()
            }, 'info');
        }
    }

    // 批量签章页面的处理流程
    async function handleBatchSignaturePage() {
        try {
            // 仅重试一次：打开对话框 → 勾选 → 校验 → 确定（最多 2 次，否则提醒人工介入）
            for (let attempt = 1; attempt <= 2 && isRunning && !manualStopped; attempt++) {
                console.log(`%c开始处理批量签章页面（尝试 ${attempt}/2）`, 'color: blue; font-weight: bold');
                const batchSignLink = await waitForElement(SELECTORS.batchSignIcon, 15000, true);
                if (!batchSignLink) {
                    console.log('%c未找到批量签章按钮，1s 后重试', 'color: red');
                    await new Promise(r => setTimeout(r, 1000));
                    continue;
                }
                // 打开弹窗
                console.log('%c点击批量签章按钮', 'color: green');
                setStatus('正在打开批量签章窗口...');
                const linkElement = batchSignLink.closest('a') || batchSignLink.parentElement.closest('a');
                await performReliableClick(linkElement || batchSignLink);
                const dialog = await waitForDialogByHeaderText('批量签章', 15000);
                if (!dialog) {
                    console.log('%c未找到批量签章对话框，1s 后重试', 'color: red');
                    await new Promise(r => setTimeout(r, 1000));
                    continue;
                }

                await waitForLoadingGone(15000);
                if (hasSubmittedBatchOnce()) {
                    const stable = await waitForBatchListReadyByTrend(dialog);
                    if (!stable) {
                        stopProcess(true);
                        return false;
                    }
                }

                await waitForLoadingGone(15000);
                const totalCount = await waitForBatchTotalReady(dialog);
                if (totalCount === 0) {
                    console.log('批量签章弹窗显示没有待签章文件，停止流程');
                    setStatus('没有检测到待签文件');
                    const cancelBtn = dialog.querySelector(SELECTORS.dialogDefaultFooterButton) || Array.from(dialog.querySelectorAll('.el-button')).find(b => (b.textContent || '').includes('取消') || (b.textContent || '').includes('关闭'));
                    if (cancelBtn) await performReliableClick(cancelBtn);
                    stopProcess(true);
                    return true;
                }

                console.log('等待复选框加载...');
                setStatus('正在勾选待签章文件...');
                await waitForElement(SELECTORS.batchDialogBodyCheckbox, 15000, true);

                // 勾选逻辑：表头全选 → 回退逐一勾选 → 滚动补齐
                let okSelected = await selectAllCurrentPageInDialog();
                if (!okSelected) {
                    console.log('表头全选失败，回退逐一勾选');
                    okSelected = await checkAllBoxesIn(dialog);
                }
                if (!okSelected) {
                    // 滚动表体触发懒加载后再尝试一次
                    const body = dialog.querySelector(SELECTORS.batchBodyWrapper);
                    if (body) {
                        body.scrollTop = 0;
                        await new Promise(r => setTimeout(r, 150));
                        body.scrollTop = body.scrollHeight;
                        await new Promise(r => setTimeout(r, 150));
                    }
                    okSelected = await checkAllBoxesIn(dialog);
                }

                // 校验本页全选
                const bodyCheckboxes = dialog.querySelectorAll(SELECTORS.batchBodyCheckboxInput);
                const allCheckboxesChecked = Array.from(bodyCheckboxes).length > 0 && Array.from(bodyCheckboxes).every(cb => cb.classList.contains('is-checked'));
                if (!allCheckboxesChecked) {
                    console.log('还有复选框未选中，准备重试弹窗');
                    // 关闭弹窗后重试
                    const cancelBtn = dialog.querySelector(SELECTORS.dialogDefaultFooterButton) || Array.from(dialog.querySelectorAll('.el-button')).find(b => (b.textContent || '').includes('取消'));
                    if (cancelBtn) await performReliableClick(cancelBtn);
                    await new Promise(r => setTimeout(r, 300));
                    continue;
                }

                // 确定
                console.log('在对话框底部查找确定按钮...');
                const confirmButton = dialog.querySelector(SELECTORS.dialogPrimaryFooterButton);
                if (!confirmButton || /is-disabled/.test(confirmButton.className || '')) {
                    console.log('确定按钮不可用，重试弹窗');
                    const cancelBtn = dialog.querySelector(SELECTORS.dialogDefaultFooterButton) || Array.from(dialog.querySelectorAll('.el-button')).find(b => (b.textContent || '').includes('取消'));
                    if (cancelBtn) await performReliableClick(cancelBtn);
                    await new Promise(r => setTimeout(r, 300));
                    continue;
                }
                await waitForLoadingGone(8000);
                const selectedCount = getCheckedBatchRowCount(dialog);
                await performReliableClick(confirmButton);
                console.log('确定按钮点击成功');
                markBatchSubmitted({
                    totalCount,
                    selectedCount,
                    visibleRowCount: getVisibleBatchRowCount(dialog)
                });
                setStatus('正在提交本批次签章...');
                return true;
            }

            // 两次尝试仍失败，提醒用户人工介入并停止脚本
            notifyAttention('批量签章对话框勾选失败（已重试 1 次）。请人工检查对话框内容或页面状态。');
            stopProcess(true);
            return false;
        } catch (error) {
            console.error('批量签章页面处理出错:', error);
            return false;
        }
    }

    // 页面加载完成后的处理
    window.addEventListener('load', async () => {
        console.log('页面加载完成');
        console.log('当前URL:', window.location.href);
        
        // 仅在支持的页面显示控制按钮；脚本保持宽匹配以兼容前端路由。
        syncControlVisibility();

        let lastKnownUrl = window.location.href;
        setInterval(() => {
            const currentUrl = window.location.href;
            if (currentUrl !== lastKnownUrl) {
                lastKnownUrl = currentUrl;
                syncControlVisibility();
                if (isAutoSignRunningState() && !manualStopped && !processStarted && isCurrentPageVisible()) {
                    startProcess();
                }
            }
        }, 500);
        
        // 添加可见性变化监听（统一走首次入口逻辑）
        document.addEventListener('visibilitychange', () => {
            if (isCurrentPageVisible() && isAutoSignRunningState() && !manualStopped && !processStarted) {
                console.log('页面重新可见，检查页面类型并执行对应程序...');
                // 页面回到可见时尝试重新申请 Wake Lock
                acquireWakeLock();
                startProcess();
            }
        });

        // 监听 GM 值变化（跨子域同步，统一走首次入口逻辑）
        try {
            GM_addValueChangeListener && GM_addValueChangeListener(AUTO_SIGN_STATE_KEY, (name, oldVal, newVal) => {
                const nextState = normalizeAutoSignState(newVal);
                console.log('GM 主运行状态变化:', nextState);
                if (nextState === AUTO_SIGN_STATES.RUNNING) {
                    manualStopped = false;
                    updateRunningState(true, false, AUTO_SIGN_STATES.RUNNING);
                    if (isCurrentPageVisible() && !processStarted && !isRunning) {
                        resetBatchSubmitted();
                        startProcess();
                    } else {
                        setStatus('运行中：其他页面正在执行');
                    }
                    return;
                }
                if (nextState === AUTO_SIGN_STATES.STOPPED) {
                    stopProcess(true);
                    return;
                }
                if (isRunning || processStarted) {
                    processStarted = false;
                    isRunning = false;
                    releaseWakeLock();
                    stopAutoCloseMessageBox();
                    setStatus('已停止');
                    updateRunningState(false, false, nextState);
                }
            });
        } catch (e) {}

        // 检查是否需要自动启动
        const initialState = getAutoSignState();
        const shouldRun = initialState === AUTO_SIGN_STATES.RUNNING;
        const shouldManualStop = initialState === AUTO_SIGN_STATES.STOPPED;
        if (shouldManualStop) {
            manualStopped = true;
            updateRunningState(false, false, AUTO_SIGN_STATES.STOPPED);
        }
        if (shouldRun && !manualStopped && !shouldManualStop && isCurrentPageVisible()) {
            console.log('检测到自动运行状态，开始执行...');
            startProcess();
        } else if (shouldRun && !manualStopped && !shouldManualStop) {
            updateRunningState(true, false, AUTO_SIGN_STATES.RUNNING);
            setStatus('运行中：其他页面正在执行');
        }
    });
})(); 
