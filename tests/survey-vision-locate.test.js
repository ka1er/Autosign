const assert = require('assert');
const fs = require('fs');
const path = require('path');

const source = fs.readFileSync(path.join(__dirname, '..', 'autoSign.js'), 'utf8');

// 1. Metadata & centralized selectors
assert(source.includes('// @grant        GM_xmlhttpRequest'), 'userscript header should grant GM_xmlhttpRequest for intranet vision API calls');
assert(source.includes('// @connect      127.0.0.1'), 'userscript header should allow local 127.0.0.1');
assert(source.includes('// @connect      localhost'), 'userscript header should allow localhost');
assert(source.includes('formMainTitle:'), 'form main title selector should be centralized in SELECTORS');

// 2. Key configuration defaults, role options & UI copy checks
assert(source.includes("const DEFAULT_AI_VISION_MODEL = 'deepseek-v4.1-flash';"), 'default model should be deepseek-v4.1-flash');
assert(source.includes("const DEFAULT_AI_VISION_SIGNING_ROLE = '设计';"), 'default signing role should be 设计');
assert(source.includes('const DEFAULT_AI_VISION_TIMEOUT_MS = 9000;'), 'default per-page vision timeout should be 9 seconds (within 8-10s target)');
assert(source.includes("const DEFAULT_AI_VISION_CAPTURE_QUALITY = 'light';"), 'default capture quality should be explicit');
assert(source.includes('maxSide: 1024') && source.includes('maxSide: 1600'), 'light (<=1024px) and high (>=1600px) capture quality presets should both exist');
assert(source.includes('data-auto-sign-ai-capture-quality'), 'settings UI should expose capture quality selector');
assert(source.includes('data-auto-sign-ai-timeout-seconds'), 'settings UI should expose per-page timeout setting');
assert(source.includes('data-auto-sign-ai-progress-panel'), 'live multi-page progress panel should exist');
assert(source.includes('取消本次 AI 定位'), 'progress panel should expose cancel button');
assert(source.includes('该页未定位，请用手动/原锚点'), 'per-page timeout should explicitly guide fallback without blocking remaining pages');
assert(source.includes('window.__AUTOSIGN_LAST_PERF_METRICS__'), 'real performance timing metrics should be recorded');
assert(source.includes('async function preRenderSurveyPageScreenshots('), 'parallel pre-render helper should exist');
assert(source.includes("value: '甲方'"), 'signing role options should include 甲方');
assert(source.includes("value: '设计'"), 'signing role options should include 设计');
assert(source.includes("value: '勘察'"), 'signing role options should include 勘察');
assert(source.includes("value: '监理'"), 'signing role options should include 监理');
assert(source.includes('data-auto-sign-ai-signing-role'), 'settings UI should expose signing role selector');
assert(source.includes('检测到疑似勘察报告，是否调用 AI 视觉模型自动定位落章位置？'), 'survey prompt message should match product copy');
assert(source.includes("'使用 AI 定位'"), 'survey prompt should offer AI locate button');
assert(source.includes("'手动定位'"), 'survey prompt should offer manual locate button');
assert(source.includes("'本次不再提示'"), 'survey prompt should offer dismiss button');
assert(source.includes('rememberChoice'), 'rememberChoice setting should be supported');
assert(source.includes('测试连接 / 检测视觉能力'), 'settings should expose vision capability test button');
assert(source.includes('data-auto-sign-ai-preview-overlay'), 'pre-stamp translucent preview overlay should exist');
assert(source.includes('async function runPostStampVisualProofreadHook('), 'post-stamp pre-confirm visual proofread hook should be preserved');
assert(source.includes('window.__AUTOSIGN_POST_STAMP_PROOFREAD_HOOK__'), 'extensible post-stamp visual proofread hook should be supported');
assert(source.includes('async function locateSurveySlotAcrossPages('), 'multi-page cross-page vision locator should exist');
assert(source.includes("const SIGN_AUDIT_LEDGER_KEY = 'autoSignAuditLedger';"), 'local audit ledger storage key should exist');

// Extract pure helper functions from autoSign.js for executable unit tests
const constStart = source.indexOf('const AI_VISION_CAPTURE_QUALITIES = Object.freeze(');
const constEnd = source.indexOf('const AI_VISION_CAPABILITY_STATUS = Object.freeze(', constStart);
const helperBlockStart = source.indexOf('function clampNumber(');
const helperBlockEnd = source.indexOf('function normalizeVisualAnchor(', helperBlockStart);
const surveyHelpersStart = source.indexOf('function parseSurveyKeywordsInput(');
const surveyHelpersEnd = source.indexOf('function collectCurrentDocumentNameSources(', surveyHelpersStart);
const jsonEvalStart = source.indexOf('function extractJsonObjectFromText(');
const jsonEvalEnd = source.indexOf('function sendAiVisionChatCompletion(', jsonEvalStart);
const gateStart = source.indexOf('function canInvokeSurveyAiVision(');
const gateEnd = source.indexOf('function getSurveyCandidatePages(', gateStart);
const scanOrderStart = source.indexOf('function buildSurveyPageScanOrder(');
const scanOrderEnd = source.indexOf('function pickSurveyTargetPageBox(', scanOrderStart);
const promptStart = source.indexOf('function buildSurveyVisionLocatePrompt(');
const promptEnd = source.indexOf('function inspectTargetRegionLocally(', promptStart);
const safetyStart = source.indexOf('function checkRoleSemanticMismatch(');
const safetyEnd = source.indexOf('async function tryDeterministicAnchorFallback(', safetyStart);
const statsStart = source.indexOf('function getSignAuditLedgerStats(');
const statsEnd = source.indexOf('function exportSignAuditLedgerCsv(', statsStart);

assert(
  constStart !== -1 &&
    constEnd !== -1 &&
    helperBlockStart !== -1 &&
    helperBlockEnd !== -1 &&
    surveyHelpersStart !== -1 &&
    surveyHelpersEnd !== -1 &&
    jsonEvalStart !== -1 &&
    jsonEvalEnd !== -1 &&
    gateStart !== -1 &&
    gateEnd !== -1 &&
    scanOrderStart !== -1 &&
    scanOrderEnd !== -1 &&
    promptStart !== -1 &&
    promptEnd !== -1 &&
    safetyStart !== -1 &&
    safetyEnd !== -1 &&
    statsStart !== -1 &&
    statsEnd !== -1,
  'all pure survey vision helper sections should be readable from autoSign.js'
);

const helpers = new Function(
  'DEFAULT_SURVEY_KEYWORDS',
  'DEFAULT_AI_VISION_MODEL',
  'DEFAULT_AI_VISION_SIGNING_ROLE',
  'DEFAULT_AI_VISION_SLOT_TYPE_PREF',
  'DEFAULT_AI_VISION_MIN_CONFIDENCE',
  'DEFAULT_AI_VISION_TIMEOUT_MS',
  'DEFAULT_AI_VISION_CAPTURE_QUALITY',
  'DEFAULT_AI_VISION_STAMP_HINT',
  'AI_VISION_PROBE_CODE',
  'AI_VISION_CAPABILITY_STATUS',
  'SURVEY_PROMPT_CHOICES',
  'LEDGER_FINAL_SOURCES',
  'SURVEY_KEYWORDS_KEY',
  'SURVEY_PROMPT_CHOICE_KEY',
  'SURVEY_REMEMBER_CHOICE_KEY',
  'SURVEY_SUPPRESS_SESSION_KEY',
  'AI_VISION_BASE_URL_KEY',
  'AI_VISION_MODEL_KEY',
  'AI_VISION_API_KEY_KEY',
  'AI_VISION_SIGNING_ROLE_KEY',
  'AI_VISION_SLOT_TYPE_PREF_KEY',
  'AI_VISION_CAPTURE_QUALITY_KEY',
  'AI_VISION_STAMP_HINT_KEY',
  'AI_VISION_MIN_CONFIDENCE_KEY',
  'AI_VISION_TIMEOUT_MS_KEY',
  'GM_getValue',
  'GM_setValue',
  'localStorage',
  'sessionStorage',
  `
  ${source.slice(constStart, constEnd)}
  ${source.slice(helperBlockStart, helperBlockEnd)}
  ${source.slice(surveyHelpersStart, surveyHelpersEnd)}
  ${source.slice(jsonEvalStart, jsonEvalEnd)}
  ${source.slice(gateStart, gateEnd)}
  ${source.slice(scanOrderStart, scanOrderEnd)}
  ${source.slice(promptStart, promptEnd)}
  ${source.slice(safetyStart, safetyEnd)}
  ${source.slice(statsStart, statsEnd)}
  return {
    parseSurveyKeywordsInput,
    matchSurveyReportKeywords,
    isAllowedIntranetVisionUrl,
    computeAiConfigFingerprint,
    buildAiChatCompletionsUrl,
    getSigningRoleProfile,
    extractJsonObjectFromText,
    evaluateVisionProbeResponse,
    canInvokeSurveyAiVision,
    buildSurveyPageScanOrder,
    buildSurveyVisionLocatePrompt,
    parseVisionLocateResponse,
    convertNormalizedToPageCoords,
    checkRoleSemanticMismatch,
    evaluateSurveyVisionSafety,
    getSignAuditLedgerStats
  };
  `
)(
  ['勘察报告', '岩土工程勘察', '工程勘察', '勘察'],
  'deepseek-v4.1-flash',
  '设计',
  'auto',
  0.75,
  9000,
  'light',
  '',
  'SIGN-OK-41',
  { AVAILABLE: 'available', UNAVAILABLE: 'unavailable', UNCONFIGURED: 'unconfigured' },
  { ASK: 'ask', AI: 'ai', MANUAL: 'manual', DISMISS: 'dismiss' },
  { AI: 'AI', ANCHOR: '锚点', MANUAL: '手动' },
  'autoSignSurveyKeywords',
  'autoSignSurveyPromptChoice',
  'autoSignSurveyRememberChoice',
  'autoSignSurveySuppressPromptSession',
  'autoSignAiVisionBaseUrl',
  'autoSignAiVisionModel',
  'autoSignAiVisionApiKey',
  'autoSignAiVisionSigningRole',
  'autoSignAiVisionSlotTypePref',
  'autoSignAiVisionCaptureQuality',
  'autoSignAiVisionStampHint',
  'autoSignAiVisionMinConfidence',
  'autoSignAiVisionTimeoutMs',
  null,
  null,
  { getItem: () => null, setItem: () => {} },
  { getItem: () => null, setItem: () => {}, removeItem: () => {} }
);

// 3. Requirement 1: Local survey keyword matching & non-survey isolation
assert.deepStrictEqual(
  helpers.parseSurveyKeywordsInput('勘察报告，岩土工程勘察; 工程勘察\n勘察报告'),
  ['勘察报告', '岩土工程勘察', '工程勘察'],
  'keywords parser should split Chinese/English separators and deduplicate'
);

const hitSurveyFile = helpers.matchSurveyReportKeywords(
  [{ source: 'file_item', text: 'XX站点岩土工程勘察报告（终版）.pdf' }],
  ['勘察报告', '岩土工程勘察', '勘察']
);
assert.strictEqual(hitSurveyFile.isSurveyReport, true, 'survey report filename should match');
assert.strictEqual(hitSurveyFile.matchedKeyword, '岩土工程勘察', 'longest matching keyword should take precedence');

const hitHeading = helpers.matchSurveyReportKeywords(
  [
    { source: 'file_item', text: '附件03-成果签字页.pdf' },
    { source: 'form_heading', text: '通信基站岩土工程勘察报告签署页' }
  ],
  ['勘察报告', '岩土工程勘察', '勘察']
);
assert.strictEqual(hitHeading.isSurveyReport, true, 'form main heading should trigger survey match');
assert.strictEqual(hitHeading.matchedSource, 'form_heading', 'matched source should identify form_heading');

// Requirement 8: Ordinary files (drawings, budgets, design docs) MUST NOT match
for (const normalName of ['XX变电站施工图纸_A1.pdf', '2026年一阶段工程预算书.pdf', '光缆新建初步设计说明书.pdf']) {
  const res = helpers.matchSurveyReportKeywords([{ source: 'file_item', text: normalName }], ['勘察报告', '岩土工程勘察', '勘察']);
  assert.strictEqual(res.isSurveyReport, false, `normal file "${normalName}" must not trigger survey AI flow`);
}

// 4. Requirement 3: Intranet URL guard, endpoint normalization, fingerprint & probe evaluation
for (const okUrl of [
  'http://127.0.0.1:8000/v1',
  'http://localhost:11434/v1',
  'http://10.128.8.20:8000/v1',
  'http://172.16.20.5:8000/v1',
  'http://192.168.1.99:8000/v1',
  'http://[::1]:8000/v1',
  'https://[fd12:3456::1]:8000/v1',
  'http://[fe80::1]:8000/v1',
  'HTTP://LOCALHOST:8000/v1'
]) {
  assert.strictEqual(helpers.isAllowedIntranetVisionUrl(okUrl).allowed, true, `intranet URL should be allowed: ${okUrl}`);
}

for (const badUrl of [
  'https://api.openai.com/v1',
  'https://api.deepseek.com/v1',
  'https://dashscope.aliyuncs.com/compatible-mode/v1',
  'https://generativelanguage.googleapis.com/v1beta',
  'https://public-proxy.example.org/v1',
  'https://ai.chinamobile.com/v1',
  'https://v41.hq.cmcc/v1',
  'https://model.internal/v1',
  'http://model/v1',
  'http://[2606:4700:4700::1111]/v1',
  'http://[::ffff:8.8.8.8]/v1',
  'http://0.0.0.0/v1',
  'http://100.64.0.1/v1',
  'http://169.254.169.254/v1',
  'http://localhost.evil.example/v1',
  'https://ai.chinamobile.com.evil.example/v1',
  'http://127.0.0.1@public.example/v1',
  'http://user:password@127.0.0.1/v1',
  'http://127.0.0.1:65536/v1',
  'http://127.0.0.1/v1?token=example',
  'http://127.0.0.1/v1#fragment',
  'http://[febf::1].example/v1'
]) {
  assert.strictEqual(helpers.isAllowedIntranetVisionUrl(badUrl).allowed, false, `public URL must be blocked: ${badUrl}`);
}

assert.strictEqual(
  helpers.buildAiChatCompletionsUrl('http://10.10.1.5:8000/v1/'),
  'http://10.10.1.5:8000/v1/chat/completions',
  'chat completions endpoint should normalize trailing slash'
);

const fp1 = helpers.computeAiConfigFingerprint({ baseUrl: 'http://10.0.0.1:8000/v1', model: 'deepseek-v4.1-flash', apiKey: 'k1' });
const fp2 = helpers.computeAiConfigFingerprint({ baseUrl: 'http://10.0.0.1:8000/v1', model: 'deepseek-v4.1-flash', apiKey: 'k2' });
assert.notStrictEqual(fp1, fp2, 'changing API key must invalidate cached capability fingerprint');
assert(!fp1.includes('k1'), 'fingerprint must never contain raw API key');

assert.strictEqual(
  helpers.evaluateVisionProbeResponse('```json\n{"vision_ok": true, "code": "SIGN-OK-41", "has_red_circle": true}\n```').available,
  true,
  'valid vision probe JSON recognizing code and red circle should pass'
);
assert.strictEqual(
  helpers.evaluateVisionProbeResponse('抱歉，我是一个纯文本模型，无法查看图片。').available,
  false,
  'text-only refusal must be marked unavailable'
);

// 5. Role-aware pure-vision prompt & multi-page scan order
const promptMsgs = helpers.buildSurveyVisionLocatePrompt({
  fileName: '某5G核心机房岩土工程勘察报告.pdf',
  signingRole: '设计',
  slotTypePref: 'auto',
  stampName: '设计单位电子公章',
  imageWidth: 1280,
  imageHeight: 1560,
  imageDataUrl: 'data:image/png;base64,AAA'
}, 1, 2);
const systemPromptText = promptMsgs[0].content;
const userPromptText = promptMsgs[1].content[0].text;
assert(systemPromptText.includes('纯视觉版面定位') && systemPromptText.includes('type="signature"') && systemPromptText.includes('type="seal"'), 'system prompt should enforce pure vision layout understanding and signature/seal distinction');
assert(systemPromptText.includes('not_found'), 'system prompt should instruct explicit not_found when no role match exists');
assert(userPromptText.includes('【当前签署角色】：设计'), 'user prompt must explicitly pass signing role');
assert(userPromptText.includes('勘察设计人员') && userPromptText.includes('建设单位') && userPromptText.includes('甲方'), 'design role prompt must include positive design variants and forbidden owner/client slots');
assert(userPromptText.includes('1280 × 1560'), 'user prompt must include rendered image scale baseline');
assert(userPromptText.includes('第 1 / 2 页') && userPromptText.includes('跨页'), 'multi-page prompt should explain cross-page scanning');

assert.deepStrictEqual(
  helpers.buildSurveyPageScanOrder([{ pageNumber: 1 }, { pageNumber: 2 }, { pageNumber: 3 }], 2).map(p => p.pageNumber),
  [2, 3, 1],
  'multi-page scan order should prioritize current and following pages for cross-page tables'
);
assert.deepStrictEqual(
  helpers.buildSurveyPageScanOrder([{ pageNumber: 1 }, { pageNumber: 3 }, { pageNumber: 5 }], 3).map(p => p.pageNumber),
  [3, 5, 1],
  'canvas pages with unloaded gaps must not be omitted'
);

// 6. Strict 3-condition gate
const validGateInput = {
  detection: { isSurveyReport: true },
  userChoice: 'ai',
  capability: { status: 'available', stale: false },
  config: { baseUrl: 'http://10.10.1.5:8000/v1', model: 'deepseek-v4.1-flash' }
};
assert.strictEqual(helpers.canInvokeSurveyAiVision(validGateInput).allowed, true);
assert.strictEqual(helpers.canInvokeSurveyAiVision({ ...validGateInput, detection: { isSurveyReport: false } }).allowed, false);
assert.strictEqual(helpers.canInvokeSurveyAiVision({ ...validGateInput, userChoice: 'manual' }).allowed, false);
assert.strictEqual(helpers.canInvokeSurveyAiVision({ ...validGateInput, capability: { status: 'unavailable', stale: false } }).allowed, false);
assert.strictEqual(helpers.canInvokeSurveyAiVision({ ...validGateInput, capability: { status: 'available', stale: true } }).allowed, false);
assert.strictEqual(helpers.canInvokeSurveyAiVision({ ...validGateInput, config: { baseUrl: 'https://api.deepseek.com/v1' } }).allowed, false);

// 7. Robust JSON parsing: found / not_found / signature vs seal / pixel+scale_base / outside_table
const pSeal = helpers.parseVisionLocateResponse('```json\n{"status": "found", "role": "设计", "type": "seal", "x": 0.68, "y": 0.585, "coord_space": "normalized_0_1", "scale_base": {"width": 1280, "height": 1560}, "target_slot": "设计单位（盖章）", "basis": "位于跨页签署表第3行，标签为设计单位（盖章）", "confidence": 0.94, "in_table_cell": true, "occludes_key_field": false, "existing_stamp_detected": false}\n```', 1280, 1560);
assert.strictEqual(pSeal.ok, true);
assert.strictEqual(pSeal.status, 'found');
assert.strictEqual(pSeal.slotType, 'seal');
assert.strictEqual(pSeal.xNorm, 0.68);
assert.strictEqual(pSeal.yNorm, 0.585);
assert.strictEqual(pSeal.confidence, 0.94);

const pSig = helpers.parseVisionLocateResponse('{"status": "found", "role": "设计", "type": "signature", "x": 870.4, "y": 780, "coord_space": "pixel", "scale_base": {"width": 1280, "height": 1560}, "target_slot": "勘察设计人员", "basis": "位于第2行右侧空白签字格中心", "confidence": 91, "in_table_cell": true}', 1280, 1560);
assert.strictEqual(pSig.ok, true);
assert.strictEqual(pSig.slotType, 'signature');
assert.strictEqual(pSig.resolvedSpace, 'pixel');
assert.strictEqual(pSig.xNorm, 0.68);
assert.strictEqual(pSig.yNorm, 0.5);
assert.strictEqual(pSig.confidence, 0.91);

const pNotFound = helpers.parseVisionLocateResponse('{"status": "not_found", "role": "设计", "type": null, "basis": "本页仅包含建设单位/甲方签章栏，无设计方签署区", "confidence": 0}', 1280, 1560);
assert.strictEqual(pNotFound.ok, true);
assert.strictEqual(pNotFound.status, 'not_found');
assert.strictEqual(pNotFound.slotType, null);

const pBbox = helpers.parseVisionLocateResponse('{"status": "found", "bbox": [0.64, 0.60, 0.84, 0.76], "target_slot": "设计人签字", "confidence": 0.88, "basis": "bbox 中心换算"}', 1000, 1400);
assert.strictEqual(pBbox.ok, true);
assert.strictEqual(pBbox.slotType, 'signature', 'should infer signature type from 设计人签字');
assert.strictEqual(pBbox.xNorm, 0.74);
assert.strictEqual(pBbox.yNorm, 0.68);

const pBadJson = helpers.parseVisionLocateResponse('无法识别，不是JSON', 1000, 1400);
assert.strictEqual(pBadJson.ok, false);
assert.strictEqual(pBadJson.errorCode, 'unparseable_response');

const pageCoords = helpers.convertNormalizedToPageCoords(0.68, 0.585, { left: 100, top: 60, width: 640, height: 780 });
assert(Math.abs(pageCoords.clientX - (100 + 0.68 * 640)) < 0.01);
assert(Math.abs(pageCoords.clientY - (60 + 0.585 * 780)) < 0.01);

// 8. Safety evaluation: role mismatch / not_found / outside_table / low confidence / occlusion / existing stamp
assert.strictEqual(helpers.evaluateSurveyVisionSafety(pSeal, { safe: true }, 0.75, '设计').safe, true);
assert.strictEqual(helpers.evaluateSurveyVisionSafety(pSig, { safe: true }, 0.75, '设计').safe, true, '勘察设计人员 semantically belongs to 设计');
assert.strictEqual(helpers.evaluateSurveyVisionSafety(pNotFound, { safe: true }, 0.75, '设计').code, 'not_found', 'not_found must halt and never sign arbitrarily');
assert.strictEqual(
  helpers.evaluateSurveyVisionSafety({ ...pSeal, targetSlot: '建设单位（甲方公司）盖章' }, { safe: true }, 0.75, '设计').code,
  'role_mismatch',
  'design role must defensively reject 甲方/建设单位 slot'
);
assert.strictEqual(
  helpers.evaluateSurveyVisionSafety({ ...pSeal, inTableCell: false }, { safe: true }, 0.75, '设计').code,
  'outside_table',
  'coordinate outside table cell must trigger fallback'
);
assert.strictEqual(helpers.evaluateSurveyVisionSafety({ ...pSeal, confidence: 0.42 }, { safe: true }, 0.75, '设计').code, 'low_confidence');
assert.strictEqual(helpers.evaluateSurveyVisionSafety({ ...pSeal, occludesKeyField: true }, { safe: true }, 0.75, '设计').code, 'occludes_key_field');
assert.strictEqual(helpers.evaluateSurveyVisionSafety({ ...pSeal, existingStampDetected: true }, { safe: true }, 0.75, '设计').code, 'existing_stamp_detected');
assert.strictEqual(helpers.evaluateSurveyVisionSafety(pSeal, { safe: false, existingStampDetected: true, reason: '本地红章' }, 0.75, '设计').code, 'local_existing_stamp');
for (const targetSlot of ['设计单位 / 建设单位盖章', '勘察单位盖章', '', '负责人']) {
  assert.strictEqual(helpers.evaluateSurveyVisionSafety({ ...pSeal, targetSlot }, { safe: true }, 0.75, '设计').code, 'role_mismatch');
}
assert.strictEqual(helpers.evaluateSurveyVisionSafety({ ...pSeal, role: '甲方' }, { safe: true }, 0.75, '设计').code, 'role_mismatch');
assert.strictEqual(helpers.evaluateSurveyVisionSafety(pSig, { safe: true }, 0.75, '设计', 'seal').code, 'slot_type_mismatch');
assert.strictEqual(helpers.evaluateSurveyVisionSafety(pSeal, { safe: false, unavailable: true, reason: '画布不可读' }, 0.75, '设计').code, 'local_check_unavailable');
assert.strictEqual(helpers.checkRoleSemanticMismatch('勘察', '勘察设计人员').mismatched, false);
assert.strictEqual(helpers.checkRoleSemanticMismatch('勘察', '勘察设计人员 / 设计单位').mismatched, true);
assert.strictEqual(helpers.parseVisionLocateResponse({ ...JSON.parse('{"x": 0.5, "y": 0.5, "target_slot": "设计单位盖章"}'), confidence: 101 }).ok, false);
assert.strictEqual(helpers.parseVisionLocateResponse({ x: 0.5, y: 0.5, target_slot: '设计单位盖章', confidence: 0.9 }).inTableCell, false);

// 9. Audit ledger & zero API key leak
const stats = helpers.getSignAuditLedgerStats([
  { aiStatus: 'success', finalSource: 'AI' },
  { aiStatus: 'success', finalSource: 'AI' },
  { aiStatus: 'fallback', finalSource: '锚点' },
  { aiStatus: 'fallback', finalSource: '手动' }
]);
assert.strictEqual(stats.total, 4);
assert.strictEqual(stats.aiAdoptionRate, 50);

const exportLogStart = source.indexOf('function exportAutoSignLogs()');
const exportLogEnd = source.indexOf('function setStatus(', exportLogStart);
const exportLogBody = source.slice(exportLogStart, exportLogEnd);
assert(!exportLogBody.includes('${aiCfg.apiKey}') && exportLogBody.includes("aiCfg.apiKey ? '是' : '否'"), 'exported logs must only indicate whether API Key is set and never output raw API Key');
assert(source.includes("entry.confidence !== null && entry.confidence !== undefined && entry.confidence !== ''"), 'null confidence must not be coerced into 0 in audit ledger');

// 10. Non-survey files stay on original signProcess path
const signStart = source.indexOf('async function signProcess()');
const signEnd = source.indexOf('// 检查当前页面类型', signStart);
const signBody = source.slice(signStart, signEnd);
assert(signBody.includes('const surveyDetection = detectSurveyReportDocument();'));
assert(signBody.includes('if (surveyDetection.isSurveyReport)'));
assert(signBody.includes('const signTarget = await getCurrentSignTarget();'));

console.log('survey-vision-locate.test.js PASSED');
