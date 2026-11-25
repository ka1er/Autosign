const assert = require('assert');
const fs = require('fs');
const path = require('path');

const source = fs.readFileSync(path.join(__dirname, '..', 'autoSign.js'), 'utf8');

// 1. Metadata & centralized selectors
assert(source.includes('// @grant        GM_xmlhttpRequest'), 'userscript header should grant GM_xmlhttpRequest for intranet vision API calls');
assert(source.includes('// @connect      127.0.0.1'), 'userscript header should allow local 127.0.0.1');
assert(source.includes('// @connect      localhost'), 'userscript header should allow localhost');
assert(source.includes("formMainTitle:"), 'form main title selector should be centralized in SELECTORS');

// 2. Key configuration defaults and UI copy checks
assert(source.includes("const DEFAULT_AI_VISION_MODEL = 'deepseek-v4.1-flash';"), 'default model should be deepseek-v4.1-flash');
assert(source.includes('检测到疑似勘察报告，是否调用 AI 视觉模型自动定位落章位置？'), 'survey prompt message should match product copy');
assert(source.includes("'使用 AI 定位'"), 'survey prompt should offer AI locate button');
assert(source.includes("'手动定位'"), 'survey prompt should offer manual locate button');
assert(source.includes("'本次不再提示'"), 'survey prompt should offer dismiss button');
assert(source.includes('rememberChoice'), 'rememberChoice setting should be supported');
assert(source.includes('测试连接 / 检测视觉能力'), 'settings should expose vision capability test button');
assert(source.includes('data-auto-sign-ai-preview-overlay'), 'pre-stamp translucent preview overlay should exist');
assert(source.includes('async function runPostStampVisualProofreadHook('), 'post-stamp pre-confirm visual proofread hook should be preserved');
assert(source.includes('window.__AUTOSIGN_POST_STAMP_PROOFREAD_HOOK__'), 'extensible post-stamp visual proofread hook should be supported');
assert(source.includes("const SIGN_AUDIT_LEDGER_KEY = 'autoSignAuditLedger';"), 'local audit ledger storage key should exist');

// Extract pure helper functions from autoSign.js for executable unit tests
const helperBlockStart = source.indexOf('function clampNumber(');
const helperBlockEnd = source.indexOf('function normalizeVisualAnchor(', helperBlockStart);
const surveyHelpersStart = source.indexOf('function parseSurveyKeywordsInput(');
const surveyHelpersEnd = source.indexOf('function collectCurrentDocumentNameSources(', surveyHelpersStart);
const jsonEvalStart = source.indexOf('function extractJsonObjectFromText(');
const jsonEvalEnd = source.indexOf('function sendAiVisionChatCompletion(', jsonEvalStart);
const gateStart = source.indexOf('function canInvokeSurveyAiVision(');
const gateEnd = source.indexOf('function pickSurveyTargetPageBox(', gateStart);
const parseStart = source.indexOf('function normalizeCoordinatePair(');
const parseEnd = source.indexOf('function inspectTargetRegionLocally(', parseStart);
const safetyStart = source.indexOf('function evaluateSurveyVisionSafety(');
const safetyEnd = source.indexOf('async function tryDeterministicAnchorFallback(', safetyStart);
const statsStart = source.indexOf('function getSignAuditLedgerStats(');
const statsEnd = source.indexOf('function exportSignAuditLedgerCsv(', statsStart);

assert(
  helperBlockStart !== -1 &&
    helperBlockEnd !== -1 &&
    surveyHelpersStart !== -1 &&
    surveyHelpersEnd !== -1 &&
    jsonEvalStart !== -1 &&
    jsonEvalEnd !== -1 &&
    gateStart !== -1 &&
    gateEnd !== -1 &&
    parseStart !== -1 &&
    parseEnd !== -1 &&
    safetyStart !== -1 &&
    safetyEnd !== -1 &&
    statsStart !== -1 &&
    statsEnd !== -1,
  'all pure survey vision helper sections should be readable from autoSign.js'
);

const helpers = new Function(
  'DEFAULT_SURVEY_KEYWORDS',
  'DEFAULT_AI_VISION_MODEL',
  'DEFAULT_AI_VISION_MIN_CONFIDENCE',
  'DEFAULT_AI_VISION_TIMEOUT_MS',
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
  'AI_VISION_STAMP_HINT_KEY',
  'AI_VISION_MIN_CONFIDENCE_KEY',
  'AI_VISION_TIMEOUT_MS_KEY',
  'GM_getValue',
  'GM_setValue',
  'localStorage',
  'sessionStorage',
  `
  ${source.slice(helperBlockStart, helperBlockEnd)}
  ${source.slice(surveyHelpersStart, surveyHelpersEnd)}
  ${source.slice(jsonEvalStart, jsonEvalEnd)}
  ${source.slice(gateStart, gateEnd)}
  ${source.slice(parseStart, parseEnd)}
  ${source.slice(safetyStart, safetyEnd)}
  ${source.slice(statsStart, statsEnd)}
  return {
    parseSurveyKeywordsInput,
    matchSurveyReportKeywords,
    isAllowedIntranetVisionUrl,
    computeAiConfigFingerprint,
    buildAiChatCompletionsUrl,
    extractJsonObjectFromText,
    evaluateVisionProbeResponse,
    canInvokeSurveyAiVision,
    parseVisionLocateResponse,
    convertNormalizedToPageCoords,
    evaluateSurveyVisionSafety,
    getSignAuditLedgerStats
  };
  `
)(
  ['勘察报告', '岩土工程勘察', '工程勘察', '勘察'],
  'deepseek-v4.1-flash',
  0.75,
  20000,
  '勘察项目负责人签字/盖章栏',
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
    { source: 'form_heading', text: '通信基站建设工程勘察成果报告签署页' }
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
  'https://v41.hq.cmcc/v1',
  'https://ai.chinamobile.com/v1'
]) {
  assert.strictEqual(helpers.isAllowedIntranetVisionUrl(okUrl).allowed, true, `intranet URL should be allowed: ${okUrl}`);
}

for (const badUrl of [
  'https://api.openai.com/v1',
  'https://api.deepseek.com/v1',
  'https://dashscope.aliyuncs.com/compatible-mode/v1',
  'https://generativelanguage.googleapis.com/v1beta',
  'https://public-proxy.example.org/v1'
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
assert.strictEqual(
  helpers.evaluateVisionProbeResponse('{"vision_ok": true, "code": "WRONG-99"}').available,
  false,
  'wrong recognized code must be marked unavailable'
);

// 5. Requirement 4: Strict 3-condition gate
const validGateInput = {
  detection: { isSurveyReport: true },
  userChoice: 'ai',
  capability: { status: 'available', stale: false },
  config: { baseUrl: 'http://10.10.1.5:8000/v1', model: 'deepseek-v4.1-flash' }
};
assert.strictEqual(helpers.canInvokeSurveyAiVision(validGateInput).allowed, true, 'all 3 conditions satisfied should allow AI call');
assert.strictEqual(helpers.canInvokeSurveyAiVision({ ...validGateInput, detection: { isSurveyReport: false } }).allowed, false, 'non-survey must block AI call');
assert.strictEqual(helpers.canInvokeSurveyAiVision({ ...validGateInput, userChoice: 'manual' }).allowed, false, 'manual choice must block AI call');
assert.strictEqual(helpers.canInvokeSurveyAiVision({ ...validGateInput, capability: { status: 'unavailable', stale: false } }).allowed, false, 'unavailable vision capability must block AI call');
assert.strictEqual(helpers.canInvokeSurveyAiVision({ ...validGateInput, capability: { status: 'available', stale: true } }).allowed, false, 'stale capability cache must block AI call');
assert.strictEqual(helpers.canInvokeSurveyAiVision({ ...validGateInput, config: { baseUrl: 'https://api.deepseek.com/v1' } }).allowed, false, 'public URL must block AI call');

// 6. Requirement 4: Robust JSON parsing & normalized-to-page coordinate conversion
const p1 = helpers.parseVisionLocateResponse('说明如下：\n```json\n{"x": 0.74, "y": 0.68, "coord_space": "normalized_0_1", "confidence": 0.93, "reason": "空白签章格中心", "occludes_key_field": false, "existing_stamp_detected": false}\n```', 1000, 1400);
assert.strictEqual(p1.ok, true);
assert.strictEqual(p1.xNorm, 0.74);
assert.strictEqual(p1.yNorm, 0.68);
assert.strictEqual(p1.confidence, 0.93);

const p1000 = helpers.parseVisionLocateResponse('{"center": [740, 680], "coord_space": "normalized_0_1000", "confidence": 91, "reason": "0-1000 归一化坐标"}', 1000, 1400);
assert.strictEqual(p1000.ok, true);
assert.strictEqual(p1000.xNorm, 0.74);
assert.strictEqual(p1000.yNorm, 0.68);
assert.strictEqual(p1000.confidence, 0.91);

const pBbox = helpers.parseVisionLocateResponse('{"bbox": [0.64, 0.60, 0.84, 0.76], "confidence": 0.88, "reason": "bbox 中心换算"}', 1000, 1400);
assert.strictEqual(pBbox.ok, true);
assert.strictEqual(pBbox.xNorm, 0.74);
assert.strictEqual(pBbox.yNorm, 0.68);

const pBadJson = helpers.parseVisionLocateResponse('无法识别，不是JSON', 1000, 1400);
assert.strictEqual(pBadJson.ok, false);
assert.strictEqual(pBadJson.errorCode, 'unparseable_response');

const pOutOfBounds = helpers.parseVisionLocateResponse('{"x": 1.35, "y": 0.5, "coord_space": "normalized_0_1", "confidence": 0.9}', 1000, 1400);
assert.strictEqual(pOutOfBounds.ok, false);

const pageCoords = helpers.convertNormalizedToPageCoords(0.75, 0.5, { left: 120, top: 80, width: 800, height: 1000 });
assert.strictEqual(pageCoords.clientX, 720);
assert.strictEqual(pageCoords.clientY, 580);

// 7. Requirement 5: Safety evaluation (low confidence / occlusion / existing stamp)
assert.strictEqual(helpers.evaluateSurveyVisionSafety(p1, { safe: true }, 0.75).safe, true, 'high confidence clean location should be safe');
assert.strictEqual(helpers.evaluateSurveyVisionSafety({ ...p1, confidence: 0.42 }, { safe: true }, 0.75).code, 'low_confidence', 'low confidence must trigger fallback');
assert.strictEqual(helpers.evaluateSurveyVisionSafety({ ...p1, occludesKeyField: true }, { safe: true }, 0.75).code, 'occludes_key_field', 'occluding key field must trigger fallback');
assert.strictEqual(helpers.evaluateSurveyVisionSafety({ ...p1, existingStampDetected: true }, { safe: true }, 0.75).code, 'existing_stamp_detected', 'existing stamp must trigger fallback');
assert.strictEqual(helpers.evaluateSurveyVisionSafety(p1, { safe: false, existingStampDetected: true, reason: '本地检测到红章' }, 0.75).code, 'local_existing_stamp', 'local pixel check must block existing red stamp');

// 8. Requirement 7: Sign audit ledger stats & no API Key leakage in logs
const stats = helpers.getSignAuditLedgerStats([
  { aiStatus: 'success', finalSource: 'AI' },
  { aiStatus: 'success', finalSource: 'AI' },
  { aiStatus: 'fallback', finalSource: '锚点' },
  { aiStatus: 'fallback', finalSource: '手动' }
]);
assert.strictEqual(stats.total, 4);
assert.strictEqual(stats.aiSuccess, 2);
assert.strictEqual(stats.anchorFallback, 1);
assert.strictEqual(stats.manualCount, 1);
assert.strictEqual(stats.aiAdoptionRate, 50);

const exportLogStart = source.indexOf('function exportAutoSignLogs()');
const exportLogEnd = source.indexOf('function setStatus(', exportLogStart);
const exportLogBody = source.slice(exportLogStart, exportLogEnd);
assert(!exportLogBody.includes('${aiCfg.apiKey}') && exportLogBody.includes("aiCfg.apiKey ? '是' : '否'"), 'exported logs must only indicate whether API Key is set and never output raw API Key');
assert(source.includes("entry.confidence !== null && entry.confidence !== undefined && entry.confidence !== ''"), 'null confidence must not be coerced into 0 in audit ledger');

// 9. Requirement 8: Non-survey files stay on original signProcess path
const signStart = source.indexOf('async function signProcess()');
const signEnd = source.indexOf('// 检查当前页面类型', signStart);
const signBody = source.slice(signStart, signEnd);
assert(signBody.includes('const surveyDetection = detectSurveyReportDocument();'), 'signProcess should perform local survey detection');
assert(signBody.includes('if (surveyDetection.isSurveyReport)'), 'survey AI flow must only run when survey keyword matches');
assert(signBody.includes('const signTarget = await getCurrentSignTarget();'), 'ordinary files must continue using original getCurrentSignTarget flow');

console.log('survey-vision-locate.test.js PASSED');
