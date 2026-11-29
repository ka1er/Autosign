const assert = require('assert');
const fs = require('fs');
const http = require('http');
const path = require('path');
const vm = require('vm');

const source = fs.readFileSync(path.join(__dirname, '..', 'autoSign.js'), 'utf8');

function section(start, end) {
  const startIndex = source.indexOf(start);
  const endIndex = source.indexOf(end, startIndex);
  assert(startIndex !== -1 && endIndex > startIndex, `missing source section: ${start}`);
  return source.slice(startIndex, endIndex);
}

function createRuntime(overrides = {}) {
  const nodes = [];
  const listeners = new Map();
  const intervals = new Set();
  const timers = new Set();
  const gmStore = new Map();
  const pageStore = new Map();
  const actions = [];
  const ledger = [];
  let intervalId = 0;
  const rect = { left: 0, top: 0, right: 600, bottom: 800, width: 600, height: 800 };
  const matches = (node, selector) => {
    const attribute = /\[([^=\]]+)(?:=[^\]]*)?\]/.exec(selector);
    return node.selector === selector || (attribute && node.attributes.has(attribute[1]));
  };
  function createNode(tagName) {
    const node = {
      tagName, style: {}, attributes: new Map(), children: [], isConnected: false,
      setAttribute(name, value) { this.attributes.set(name, value); },
      getAttribute(name) { return this.attributes.get(name); },
      hasAttribute(name) { return this.attributes.has(name); },
      appendChild(child) { child.parentElement = this; child.isConnected = this.isConnected; this.children.push(child); return child; },
      remove() { this.isConnected = false; this.children.forEach(child => child.remove()); },
      getBoundingClientRect() { return rect; },
      scrollIntoView() {},
      querySelectorAll(selector) { return this.children.flatMap(child => [child, ...child.querySelectorAll(selector)]).filter(child => child.isConnected && matches(child, selector)); },
      querySelector(selector) { return this.querySelectorAll(selector)[0] || null; }
    };
    nodes.push(node);
    return node;
  }
  const body = createNode('body');
  body.isConnected = true;
  const document = {
    body,
    createElement: createNode,
    querySelectorAll: selector => nodes.filter(node => node.isConnected && matches(node, selector)),
    querySelector(selector) { return this.querySelectorAll(selector)[0] || null; },
    addEventListener(type, callback) { if (!listeners.has(type)) listeners.set(type, new Set()); listeners.get(type).add(callback); },
    removeEventListener(type, callback) { listeners.get(type)?.delete(callback); }
  };
  const selectors = { signatureModule: '.signature-module', signatureCanvas: '.signature-canvas', signatureOverlay: '.signature-overlay', signatureCanvasBox: '.canvasbox', fileListItem: '.file-item', primaryButton: 'button' };
  const module = body.appendChild(createNode('button'));
  module.selector = selectors.signatureModule;
  module.click = () => actions.push('module');
  const canvasBox = body.appendChild(createNode('div'));
  canvasBox.selector = selectors.signatureCanvasBox;
  const canvas = canvasBox.appendChild(createNode('canvas'));
  canvas.selector = selectors.signatureCanvas;
  const page = { canvas, canvasBox, pageNumber: 1, totalPages: 2 };
  const config = { baseUrl: 'http://127.0.0.1:8000/v1', model: 'test-vision', apiKey: 'synthetic-test-key', signingRole: '设计', slotTypePref: 'auto', captureQuality: 'light', timeoutMs: 20, minConfidence: 0.75 };
  const detection = { isSurveyReport: true, fileName: '测试勘察报告', matchedKeyword: '勘察' };
  const parsed = { ok: true, status: 'found', role: '设计', slotType: 'seal', xNorm: 0.5, yNorm: 0.5, confidence: 0.95, targetSlot: '设计单位盖章', inTableCell: true, basis: '测试签章格' };
  const item = { page, parsed, xNorm: 0.5, yNorm: 0.5, capture: { imageWidth: 600, imageHeight: 800 } };
  const sandbox = {
    console, URL, AbortController, fetch, performance, document, queueMicrotask,
    window: { location: { href: 'https://pms.invalid/pageseal/signature' }, getComputedStyle: node => ({ position: 'static', ...node.style }) },
    SELECTORS: selectors,
    isRunning: true,
    manualStopped: false,
    activeSurveyModalResolver: null,
    GM_info: { scriptHandler: 'Tampermonkey', version: '5.4.6226' },
    GM_getValue: (key, fallback) => gmStore.has(key) ? gmStore.get(key) : fallback,
    GM_setValue: (key, value) => gmStore.set(key, value),
    localStorage: { getItem: key => pageStore.get(key) ?? null, setItem: (key, value) => pageStore.set(key, value), removeItem: key => pageStore.delete(key) },
    sessionStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    setTimeout(callback, delay) {
      const timer = setTimeout(() => { timers.delete(timer); callback(); }, delay);
      timers.add(timer);
      return timer;
    },
    clearTimeout(timer) { timers.delete(timer); clearTimeout(timer); },
    setInterval() { const timer = ++intervalId; intervals.add(timer); return timer; },
    clearInterval: timer => intervals.delete(timer),
    getCurrentProcessingFile: () => null,
    isFileItemSelected: node => Boolean(node.selected),
    detectSurveyReportDocument: () => detection,
    isElementVisible: node => node.isConnected,
    getSurveyCandidatePages: () => [page],
    pickSurveyTargetPageBox: () => page,
    captureFormRegionScreenshot: () => ({ ok: true, dataUrl: 'data:image/png;base64,AAA', imageWidth: 600, imageHeight: 800, imageBytes: 3, tRenderMs: 1, existingOverlays: [] }),
    readCanvasThumbnail: () => ({ width: 2, height: 2, data: new Uint8ClampedArray(16).fill(255) }),
    collectPageTextContext: () => ({ signingRole: '设计' }),
    buildSurveyVisionLocatePrompt: () => [],
    addAutoSignEvent() {},
    setStatus: message => actions.push(message),
    appendSignAuditLedger: record => ledger.push(record),
    stopProcess: () => { sandbox.isRunning = false; actions.push('stop'); sandbox.removeSurveyUiOverlays(true); },
    simulateClick: () => actions.push('stamp'),
    waitForClickableElementByText: async () => ({ click: () => actions.push('confirm') }),
    waitForMessageBoxButtonByText: async () => ({ click: () => actions.push('dialog') }),
    markSelectedFileSignedLocally: () => actions.push('signed'),
    showPostStampProofreadWarning: async () => ({ proceed: false })
  };
  vm.createContext(sandbox);
  vm.runInContext([
    section('const SURVEY_KEYWORDS_KEY', 'const AUTO_SIGN_STATES'),
    section('function clampNumber(', 'function normalizeVisualAnchor('),
    section('function parseSurveyKeywordsInput(', 'function collectCurrentDocumentNameSources('),
    section('function extractJsonObjectFromText(', 'async function testAiVisionCapability('),
    section('function buildSurveyPageScanOrder(', 'function pickSurveyTargetPageBox('),
    section('async function preRenderSurveyPageScreenshots(', 'function collectPageTextContext('),
    section('function buildSurveyVisionLocatePrompt(', 'function inspectTargetRegionLocally('),
    section('function inspectTargetRegionLocally(', 'async function tryDeterministicAnchorFallback('),
    section('function removeSurveyUiOverlays(', 'function openSignAuditLedgerModal('),
    section('function showAiStampPreviewOverlay(', 'function showSurveyFallbackPanel('),
    section('async function runPostStampVisualProofreadHook(', 'function showPostStampProofreadWarning('),
    section('function createSurveyProgressPanel(', 'async function locateSurveySlotAcrossPages('),
    section('async function locateSurveySlotAcrossPages(', 'async function handleSurveyReportSignProcess('),
    section('async function executeConfirmedSurveyStamps(', 'function getQueryIntervalSeconds(')
  ].join('\n'), sandbox);
  Object.assign(sandbox, overrides);
  return { sandbox, config, detection, page, parsed, item, module, gmStore, pageStore, actions, ledger, listeners, intervals, timers };
}

async function run() {
  const storage = createRuntime();
  const storageKey = vm.runInContext('AI_VISION_API_KEY_KEY', storage.sandbox);
  storage.gmStore.set(storageKey, 'manager-only-test-key');
  storage.pageStore.set(storageKey, 'old-page-test-key');
  assert.strictEqual(storage.sandbox.getAiVisionConfig().apiKey, 'manager-only-test-key');
  assert.strictEqual(storage.pageStore.has(storageKey), false);
  storage.sandbox.setAiVisionConfig({ apiKey: 'new-manager-test-key' });
  assert.strictEqual(storage.gmStore.get(storageKey), 'new-manager-test-key');
  assert.strictEqual(storage.pageStore.has(storageKey), false);

  let requestCount = 0;
  let requestOptions;
  const transport = createRuntime({ GM_xmlhttpRequest: options => {
    requestCount += 1;
    requestOptions = options;
    queueMicrotask(() => options.onload({ status: 401, responseText: JSON.stringify({ error: { message: 'synthetic-test-key' } }) }));
    return { abort() {} };
  } });
  const cancelContext = { cancelled: false, abortFns: [] };
  const authFailure = await transport.sandbox.sendAiVisionChatCompletion(transport.config, [], 100, cancelContext);
  assert.strictEqual(authFailure.errorCode, 'auth_failed');
  assert(!JSON.stringify(authFailure).includes(transport.config.apiKey));
  assert.strictEqual(requestOptions.redirect, 'error');
  assert.strictEqual(requestOptions.anonymous, true);
  assert.strictEqual(cancelContext.abortFns.length, 0);
  assert.strictEqual(transport.timers.size, 0);
  transport.sandbox.GM_xmlhttpRequest = options => {
    queueMicrotask(() => options.onload({ status: 200, responseText: JSON.stringify({ choices: [{ message: { content: `测试回复 ${transport.config.apiKey}` } }] }) }));
    return { abort() {} };
  };
  const echoed = await transport.sandbox.sendAiVisionChatCompletion(transport.config, []);
  assert.strictEqual(echoed.ok, true);
  assert(!JSON.stringify(echoed).includes(transport.config.apiKey));
  transport.sandbox.GM_xmlhttpRequest = () => { throw new Error(`测试异常 ${transport.config.apiKey}`); };
  const thrown = await transport.sandbox.sendAiVisionChatCompletion(transport.config, []);
  assert.strictEqual(thrown.ok, false);
  assert(!JSON.stringify(thrown).includes(transport.config.apiKey));
  await transport.sandbox.sendAiVisionChatCompletion({ ...transport.config, baseUrl: 'http://[2606:4700::1111]/v1' }, []);
  assert.strictEqual(requestCount, 1);
  transport.sandbox.GM_info.version = '4.18.0';
  assert.strictEqual((await transport.sandbox.sendAiVisionChatCompletion(transport.config, [])).errorCode, 'unsupported_script_manager');
  assert.strictEqual(requestCount, 1);

  let abortCount = 0;
  const hungGm = createRuntime({ GM_xmlhttpRequest: options => ({ abort() { abortCount += 1; options.onabort(); } }) });
  const timeoutContext = { cancelled: false, abortFns: [] };
  assert.strictEqual((await hungGm.sandbox.sendAiVisionChatCompletion(hungGm.config, [], 10, timeoutContext)).errorCode, 'timeout');
  assert.strictEqual(abortCount, 1);
  assert.strictEqual(timeoutContext.abortFns.length, 0);
  assert.strictEqual(hungGm.timers.size, 0);
  const cancelledContext = { cancelled: false, abortFns: [] };
  const cancelledRequest = hungGm.sandbox.sendAiVisionChatCompletion(hungGm.config, [], 100, cancelledContext);
  cancelledContext.cancelled = true;
  cancelledContext.abortFns[0]();
  assert.strictEqual((await cancelledRequest).cancelled, true);
  assert.strictEqual(hungGm.timers.size, 0);

  const slowBody = createRuntime({ AbortController: undefined, fetch: async (_url, options) => {
    assert.strictEqual(options.redirect, 'error');
    assert.strictEqual(options.credentials, 'omit');
    return { status: 200, text: () => new Promise(() => {}) };
  } });
  assert.strictEqual((await slowBody.sandbox.sendAiVisionChatCompletion(slowBody.config, [], 10)).errorCode, 'timeout');
  assert.strictEqual(slowBody.timers.size, 0);

  let redirectHits = 0;
  const destination = http.createServer((_request, response) => { redirectHits += 1; response.end('{}'); });
  const redirector = http.createServer((_request, response) => {
    response.writeHead(307, { Location: `http://127.0.0.1:${destination.address().port}/outside` });
    response.end();
  });
  await new Promise(resolve => destination.listen(0, '127.0.0.1', resolve));
  await new Promise(resolve => redirector.listen(0, '127.0.0.1', resolve));
  try {
    const runtime = createRuntime();
    const result = await runtime.sandbox.sendAiVisionChatCompletion({ ...runtime.config, baseUrl: `http://127.0.0.1:${redirector.address().port}/v1` }, [], 1000);
    assert.strictEqual(result.ok, false);
    assert.strictEqual(redirectHits, 0, '307 must not resend the screenshot to another endpoint');
  } finally {
    await Promise.all([new Promise(resolve => redirector.close(resolve)), new Promise(resolve => destination.close(resolve))]);
  }

  const captureFailure = createRuntime({ captureFormRegionScreenshot: () => { throw new Error('synthetic canvas failure'); } });
  const candidatePages = new Function('getSignaturePageBoxes', 'SELECTORS', `${section('function getSurveyCandidatePages(', 'function buildSurveyPageScanOrder(')}; return getSurveyCandidatePages();`)(
    () => [{ querySelector: () => null }, { querySelector: () => captureFailure.page.canvas }],
    captureFailure.sandbox.SELECTORS
  );
  assert.strictEqual(candidatePages.length, 2, 'unrendered pages must require manual handling instead of silently disappearing');
  assert.strictEqual(candidatePages[0].canvas, null);
  assert.strictEqual(candidatePages[1].pageNumber, 2);
  const captures = await captureFailure.sandbox.preRenderSurveyPageScreenshots([captureFailure.page], 'light');
  assert.strictEqual(captures.captures[0].capture.reasonCode, 'capture_failed');
  assert.strictEqual(captureFailure.timers.size, 0);
  let cancelledCaptures = 0;
  captureFailure.sandbox.captureFormRegionScreenshot = () => { cancelledCaptures += 1; };
  await captureFailure.sandbox.preRenderSurveyPageScreenshots([captureFailure.page], 'light', { cancelled: true });
  assert.strictEqual(cancelledCaptures, 0);
  const unreadable = createRuntime({ readCanvasThumbnail: () => null });
  assert.strictEqual(unreadable.sandbox.inspectTargetRegionLocally(unreadable.page.canvas, unreadable.page.canvasBox, 0.5, 0.5).safe, false);

  for (const multi of [false, true]) {
    const preview = createRuntime();
    const pending = multi
      ? preview.sandbox.showMultiPageAiPreviewOverlay({ matchedPages: [preview.item], signingRole: '设计', totalPages: 2 })
      : preview.sandbox.showAiStampPreviewOverlay({ canvas: preview.page.canvas, canvasBox: preview.page.canvasBox, xNorm: 0.5, yNorm: 0.5 });
    preview.sandbox.document.querySelector('[data-auto-sign-ai-preview-overlay]').onmousedown({ preventDefault() {} });
    assert.strictEqual(preview.listeners.get('mousemove').size, 1);
    preview.sandbox.removeSurveyUiOverlays(true);
    assert.strictEqual((await pending).cancelled, true);
    assert.strictEqual(preview.listeners.get('mousemove').size, 0);
    assert.strictEqual(preview.listeners.get('mouseup').size, 0);
  }

  let pageCalls = 0;
  const scan = createRuntime();
  const laterPage = { ...scan.page, pageNumber: 3, totalPages: 3 };
  scan.sandbox.getSurveyCandidatePages = () => [scan.page, laterPage];
  scan.sandbox.sendAiVisionChatCompletion = async () => {
    pageCalls += 1;
    return pageCalls === 1 ? { ok: false, errorCode: 'timeout', latencyMs: 20 } : { ok: true, content: JSON.stringify({ status: 'found', role: '设计', type: 'seal', x: 0.5, y: 0.5, confidence: 0.95, target_slot: '设计单位盖章', in_table_cell: true }) };
  };
  const scanResult = await scan.sandbox.locateSurveySlotAcrossPages(scan.detection, scan.config);
  assert.strictEqual(pageCalls, 2);
  assert.strictEqual(scanResult.ok, true);
  assert.strictEqual(scanResult.timedOutPages[0].pageNumber, 1);
  assert.strictEqual(scanResult.matchedPages[0].page.pageNumber, 3);
  assert.strictEqual(scan.intervals.size, 0);
  assert.strictEqual(vm.runInContext('activeSurveyCancelContext', scan.sandbox), null);

  const partialCancel = createRuntime();
  partialCancel.sandbox.getSurveyCandidatePages = () => [partialCancel.page, { ...partialCancel.page, pageNumber: 2 }, { ...partialCancel.page, pageNumber: 3 }];
  let partialCalls = 0;
  partialCancel.sandbox.sendAiVisionChatCompletion = async (_config, _messages, _timeout, context) => {
    partialCalls += 1;
    if (partialCalls === 1) return { ok: true, content: JSON.stringify({ status: 'found', role: '设计', type: 'seal', x: 0.5, y: 0.5, confidence: 0.95, target_slot: '设计单位盖章', in_table_cell: true }) };
    context.cancelled = true;
    context.abortFns.slice().forEach(abort => abort());
    return { ok: false, cancelled: true };
  };
  const partialResult = await partialCancel.sandbox.locateSurveySlotAcrossPages(partialCancel.detection, partialCancel.config);
  assert.strictEqual(partialResult.partialCancelled, true);
  assert.strictEqual(partialResult.matchedPages.length, 1);
  assert.strictEqual(partialResult.cancelledPages.length, 2);
  assert.strictEqual(partialCancel.intervals.size, 0);

  const analysisFailure = createRuntime({ collectPageTextContext: () => { throw new Error('测试页面已卸载'); } });
  const analysisResult = await analysisFailure.sandbox.locateSurveySlotAcrossPages(analysisFailure.detection, analysisFailure.config);
  assert.strictEqual(analysisResult.code, 'locate_exception');
  assert.strictEqual(analysisFailure.intervals.size, 0);

  const stopped = createRuntime();
  stopped.sandbox.sendAiVisionChatCompletion = async () => {
    stopped.sandbox.isRunning = false;
    return { ok: true, content: JSON.stringify({ status: 'not_found' }) };
  };
  assert.strictEqual((await stopped.sandbox.locateSurveySlotAcrossPages(stopped.detection, stopped.config)).cancelled, true);
  assert.strictEqual(stopped.intervals.size, 0);

  const proofread = createRuntime();
  assert.strictEqual((await proofread.sandbox.runPostStampVisualProofreadHook({ canvas: proofread.page.canvas, canvasBox: proofread.page.canvasBox, targetXNorm: 0.5, targetYNorm: 0.5 })).passed, false);

  for (const unresolvedPages of [[], [{ pageNumber: 2, status: 'timeout', summary: '测试超时' }]]) {
    const stamping = createRuntime({ runPostStampVisualProofreadHook: async () => ({ passed: true }) });
    const result = await stamping.sandbox.executeConfirmedSurveyStamps({ signatureModuleNow: stamping.module, detection: stamping.detection, config: stamping.config, confirmedItems: [stamping.item], unresolvedPages });
    assert(stamping.actions.includes('stamp'));
    assert.strictEqual(result.signed, unresolvedPages.length === 0);
    assert.strictEqual(stamping.actions.includes('confirm'), unresolvedPages.length === 0);
    assert.strictEqual(stamping.actions.includes('signed'), unresolvedPages.length === 0);
    if (unresolvedPages.length) assert(stamping.ledger.every(record => record.aiStatus !== 'success'));
  }

  const disconnected = createRuntime({ runPostStampVisualProofreadHook: async () => ({ passed: true }) });
  disconnected.page.canvas.isConnected = false;
  assert.strictEqual((await disconnected.sandbox.executeConfirmedSurveyStamps({ signatureModuleNow: disconnected.module, detection: disconnected.detection, config: disconnected.config, confirmedItems: [disconnected.item] })).signed, false);
  assert(!disconnected.actions.includes('stamp'));
  assert(!disconnected.actions.includes('confirm'));

  const stoppedAfterStamp = createRuntime();
  stoppedAfterStamp.sandbox.runPostStampVisualProofreadHook = async () => { stoppedAfterStamp.sandbox.isRunning = false; return { passed: true }; };
  await stoppedAfterStamp.sandbox.executeConfirmedSurveyStamps({ signatureModuleNow: stoppedAfterStamp.module, detection: stoppedAfterStamp.detection, config: stoppedAfterStamp.config, confirmedItems: [stoppedAfterStamp.item] });
  assert(!stoppedAfterStamp.actions.includes('confirm'));

  const rememberHandler = section('rememberToggle.onchange = () => {', 'const testVisionButton =');
  assert(!rememberHandler.includes('SURVEY_PROMPT_CHOICES.AI'), 'remember checkbox must not silently choose AI');
  console.log('survey-vision-runtime.test.js PASSED');
}

run().catch(error => { console.error(error); process.exitCode = 1; });
