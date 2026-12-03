const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { createFakeElement } = require('./fake-dom');

const AUTO_SIGN_SOURCE = fs.readFileSync(path.join(__dirname, '..', '..', 'autoSign.js'), 'utf8');
const AUTO_SIGN_VERSION = (AUTO_SIGN_SOURCE.match(/\/\/ @version\s+(\S+)/) || [])[1] || 'unknown';

function createRuntime(options = {}) {
    const gmStore = new Map(Object.entries(options.initialGm || {}));
    const gmListeners = new Map();
    const sessionMap = new Map(Object.entries(options.initialSession || {}));
    const docListeners = new Map();
    const winListeners = new Map();
    const alerts = [];
    const createdBlobs = [];
    const activeIntervals = new Set();
    const activeTimeouts = new Set();
    const soundEvents = [];
    let wakeLockRequests = 0;
    let wakeLockReleases = 0;

    const document = {
        readyState: options.readyState || 'complete',
        visibilityState: options.visibilityState || 'visible',
        title: options.title || 'PMS 签章系统',
        documentElement: null,
        head: null,
        body: null,
        createElement(tag) {
            return createFakeElement(tag, document);
        },
        querySelector(selector) {
            return document.documentElement.querySelector(selector);
        },
        querySelectorAll(selector) {
            return document.documentElement.querySelectorAll(selector);
        },
        addEventListener(type, fn, capture = false) {
            const key = `${type}:${Boolean(capture)}`;
            if (!docListeners.has(key)) docListeners.set(key, new Set());
            docListeners.get(key).add(fn);
        },
        removeEventListener(type, fn, capture = false) {
            const key = `${type}:${Boolean(capture)}`;
            docListeners.get(key)?.delete(fn);
        },
        dispatchEvent(type, eventObj, capture = false) {
            const key = `${type}:${Boolean(capture)}`;
            const set = docListeners.get(key);
            if (set) {
                for (const fn of Array.from(set)) fn(eventObj);
            }
        }
    };

    document.documentElement = createFakeElement('html', document);
    document.head = createFakeElement('head', document);
    document.body = createFakeElement('body', document);
    document.documentElement.appendChild(document.head);
    document.documentElement.appendChild(document.body);

    const window = {
        location: { href: options.url || 'https://cpms.hq.cmcc/pageseal/signature?id=1' },
        innerWidth: options.innerWidth || 1280,
        innerHeight: options.innerHeight || 800,
        AudioContext: options.audioContextImpl === null
            ? undefined
            : (options.audioContextImpl || class FakeAudioContext {
                constructor() {
                    this.currentTime = 0;
                    this.state = options.initialAudioState || 'running';
                    this.destination = {};
                    this._freqs = [];
                    soundEvents.push({ closed: false, resumed: false, freqs: this._freqs });
                    this._record = soundEvents[soundEvents.length - 1];
                }
                resume() {
                    this._record.resumed = true;
                    this.state = 'running';
                    return Promise.resolve();
                }
                createOscillator() {
                    const rec = this._record;
                    if (options.throwOnOscillator) throw new Error('AudioContext oscillator failed');
                    return {
                        type: 'sine',
                        frequency: { setValueAtTime: freq => rec.freqs.push(freq) },
                        connect() {},
                        start() {},
                        stop() {}
                    };
                }
                createGain() {
                    return {
                        gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} },
                        connect() {}
                    };
                }
                close() {
                    this._record.closed = true;
                    return Promise.resolve();
                }
            }),
        addEventListener(type, fn) {
            if (!winListeners.has(type)) winListeners.set(type, new Set());
            winListeners.get(type).add(fn);
        },
        removeEventListener(type, fn) {
            winListeners.get(type)?.delete(fn);
        },
        dispatchEvent(type, eventObj = {}) {
            const set = winListeners.get(type);
            if (set) {
                for (const fn of Array.from(set)) fn(eventObj);
            }
        },
        getComputedStyle(node) {
            return { display: 'block', visibility: 'visible', opacity: '1', ...(node.style || {}) };
        }
    };

    const sessionStorage = {
        getItem(key) {
            if (options.throwOnSessionStorage) throw new Error('SecurityError');
            return sessionMap.has(key) ? sessionMap.get(key) : null;
        },
        setItem(key, val) {
            if (options.throwOnSessionStorage) throw new Error('QuotaExceededError');
            sessionMap.set(key, String(val));
        },
        removeItem(key) {
            if (options.throwOnSessionStorage) throw new Error('SecurityError');
            sessionMap.delete(key);
        }
    };

    function emitGmChange(key, oldVal, newVal, remote) {
        const list = gmListeners.get(key) || [];
        list.forEach(cb => cb(key, oldVal, newVal, remote));
    }

    const gmSetHistory = [];

    class SandboxURL extends URL {
        static createObjectURL(blob) {
            createdBlobs.push(blob);
            return `blob:mock-${createdBlobs.length}`;
        }
        static revokeObjectURL() {}
    }

    const sandbox = {
        console: { log() {}, warn() {}, error() {} },
        window,
        document,
        sessionStorage,
        navigator: {
            userAgent: 'TestAgent/1.0',
            wakeLock: {
                async request() {
                    wakeLockRequests += 1;
                    return {
                        addEventListener() {},
                        async release() {
                            wakeLockReleases += 1;
                        }
                    };
                }
            }
        },
        URL: SandboxURL,
        URLSearchParams,
        Blob: class FakeBlob {
            constructor(parts, opts) {
                this.parts = parts;
                this.textContent = parts.join('');
                this.type = opts?.type || '';
            }
        },
        MouseEvent: class FakeMouseEvent {
            constructor(type, opts = {}) {
                this.type = type;
                Object.assign(this, opts);
            }
        },
        PointerEvent: class FakePointerEvent {
            constructor(type, opts = {}) {
                this.type = type;
                Object.assign(this, opts);
            }
        },
        alert(msg) {
            alerts.push(String(msg));
        },
        setTimeout(fn, ms) {
            const id = setTimeout(() => {
                activeTimeouts.delete(id);
                fn();
            }, ms);
            activeTimeouts.add(id);
            return id;
        },
        clearTimeout(id) {
            activeTimeouts.delete(id);
            clearTimeout(id);
        },
        setInterval(fn, ms) {
            const id = setInterval(fn, ms);
            activeIntervals.add(id);
            return id;
        },
        clearInterval(id) {
            activeIntervals.delete(id);
            clearInterval(id);
        },
        GM_info: { script: { version: options.scriptVersion || AUTO_SIGN_VERSION } },
        GM_getValue(key, fallback) {
            return gmStore.has(key) ? gmStore.get(key) : fallback;
        },
        GM_setValue(key, value) {
            const oldVal = gmStore.get(key);
            gmStore.set(key, value);
            gmSetHistory.push({ key, value });
            emitGmChange(key, oldVal, value, false);
        },
        GM_addValueChangeListener(key, cb) {
            if (!gmListeners.has(key)) gmListeners.set(key, []);
            gmListeners.get(key).push(cb);
        },
        module: { exports: {} }
    };

    vm.runInNewContext(AUTO_SIGN_SOURCE, sandbox, { filename: 'autoSign.js' });

    function cleanup() {
        for (const id of activeIntervals) clearInterval(id);
        activeIntervals.clear();
        for (const id of activeTimeouts) clearTimeout(id);
        activeTimeouts.clear();
    }

    return {
        api: sandbox.module.exports,
        window,
        document,
        gmStore,
        gmSetHistory,
        sessionMap,
        docListeners,
        winListeners,
        alerts,
        createdBlobs,
        soundEvents,
        emitRemoteGmChange(key, newVal) {
            const oldVal = gmStore.get(key);
            gmStore.set(key, newVal);
            emitGmChange(key, oldVal, newVal, true);
        },
        getWakeLockStats: () => ({ wakeLockRequests, wakeLockReleases }),
        getDocListenerCount(type, capture = true) {
            return docListeners.get(`${type}:${Boolean(capture)}`)?.size || 0;
        },
        cleanup
    };
}

module.exports = {
    AUTO_SIGN_SOURCE,
    createRuntime
};
