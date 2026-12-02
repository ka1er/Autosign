function matchesSimpleSelector(el, simple) {
    if (!el || el.nodeType !== 1) return false;
    let remaining = simple.trim();
    if (!remaining) return false;

    const negated = [];
    remaining = remaining.replace(/:not\(([^)]+)\)/g, (_m, inner) => {
        negated.push(inner.trim());
        return '';
    });

    const attrMatches = [];
    remaining = remaining.replace(/\[([^=\]]+)(?:="([^"]*)"|=([^\]]*))?\]/g, (_m, name, qVal, uVal) => {
        attrMatches.push({ name: name.trim(), value: qVal !== undefined ? qVal : uVal });
        return '';
    });

    const classMatches = [];
    remaining = remaining.replace(/\.([a-zA-Z0-9_-]+)/g, (_m, cls) => {
        classMatches.push(cls);
        return '';
    });

    const tag = remaining.trim().toUpperCase();
    if (tag && tag !== '*' && el.tagName !== tag) return false;

    const elClasses = String(el.className || '').split(/\s+/).filter(Boolean);
    for (const cls of classMatches) {
        if (!elClasses.includes(cls)) return false;
    }

    for (const attr of attrMatches) {
        if (!el.hasAttribute(attr.name)) return false;
        if (attr.value !== undefined && el.getAttribute(attr.name) !== attr.value) return false;
    }

    for (const neg of negated) {
        if (matchesSimpleSelector(el, neg)) return false;
    }

    return true;
}

function matchesSingleChain(el, selector) {
    const parts = selector.trim().split(/\s+/).filter(Boolean);
    if (!parts.length) return false;
    if (!matchesSimpleSelector(el, parts[parts.length - 1])) return false;

    let current = el.parentElement;
    for (let i = parts.length - 2; i >= 0; i--) {
        let matched = false;
        while (current) {
            if (matchesSimpleSelector(current, parts[i])) {
                matched = true;
                current = current.parentElement;
                break;
            }
            current = current.parentElement;
        }
        if (!matched) return false;
    }
    return true;
}

function matchesSelectorList(el, selectorList) {
    return String(selectorList || '')
        .split(',')
        .map(s => s.trim())
        .filter(Boolean)
        .some(part => matchesSingleChain(el, part));
}

function createFakeElement(tagName, ownerDocument) {
    const attrs = new Map();
    const listeners = new Map();
    let _textContent = '';

    const el = {
        nodeType: 1,
        tagName: String(tagName || 'div').toUpperCase(),
        ownerDocument,
        parentElement: null,
        children: [],
        style: {},
        disabled: false,
        type: '',
        title: '',
        scrollTop: 0,
        scrollHeight: 0,
        clientHeight: 0,
        _rect: { left: 0, top: 0, width: 100, height: 40, right: 100, bottom: 40 },
        _clicks: [],
        _events: [],
        onclick: null,
        dataset: new Proxy({}, {
            get(_target, prop) {
                const attrName = 'data-' + String(prop).replace(/[A-Z]/g, ch => '-' + ch.toLowerCase());
                return attrs.has(attrName) ? attrs.get(attrName) : undefined;
            },
            set(_target, prop, value) {
                const attrName = 'data-' + String(prop).replace(/[A-Z]/g, ch => '-' + ch.toLowerCase());
                attrs.set(attrName, String(value));
                return true;
            },
            deleteProperty(_target, prop) {
                const attrName = 'data-' + String(prop).replace(/[A-Z]/g, ch => '-' + ch.toLowerCase());
                attrs.delete(attrName);
                return true;
            }
        }),
        get className() {
            return attrs.get('class') || '';
        },
        set className(val) {
            attrs.set('class', String(val || ''));
        },
        classList: {
            contains(cls) {
                return String(el.className).split(/\s+/).filter(Boolean).includes(cls);
            },
            add(...classes) {
                const set = new Set(String(el.className).split(/\s+/).filter(Boolean));
                classes.forEach(c => set.add(c));
                el.className = Array.from(set).join(' ');
            },
            remove(...classes) {
                const set = new Set(String(el.className).split(/\s+/).filter(Boolean));
                classes.forEach(c => set.delete(c));
                el.className = Array.from(set).join(' ');
            }
        },
        get isConnected() {
            let cur = el;
            while (cur) {
                if (cur === ownerDocument.documentElement) return true;
                cur = cur.parentElement;
            }
            return false;
        },
        get textContent() {
            if (el.children.length === 0) return _textContent;
            return _textContent + el.children.map(c => c.textContent).join('');
        },
        set textContent(val) {
            el.children.forEach(c => { c.parentElement = null; });
            el.children = [];
            _textContent = String(val ?? '');
        },
        get innerText() {
            return el.textContent;
        },
        set innerText(val) {
            el.textContent = val;
        },
        setAttribute(name, value) {
            attrs.set(name, String(value));
        },
        getAttribute(name) {
            return attrs.has(name) ? attrs.get(name) : null;
        },
        hasAttribute(name) {
            return attrs.has(name);
        },
        removeAttribute(name) {
            attrs.delete(name);
        },
        appendChild(child) {
            if (child.parentElement) child.remove();
            child.parentElement = el;
            el.children.push(child);
            return child;
        },
        remove() {
            if (!el.parentElement) return;
            const idx = el.parentElement.children.indexOf(el);
            if (idx >= 0) el.parentElement.children.splice(idx, 1);
            el.parentElement = null;
        },
        contains(target) {
            let cur = target;
            while (cur) {
                if (cur === el) return true;
                cur = cur.parentElement;
            }
            return false;
        },
        matches(selector) {
            return matchesSelectorList(el, selector);
        },
        closest(selector) {
            let cur = el;
            while (cur) {
                if (matchesSelectorList(cur, selector)) return cur;
                cur = cur.parentElement;
            }
            return null;
        },
        querySelectorAll(selector) {
            const results = [];
            const walk = node => {
                for (const child of node.children) {
                    if (matchesSelectorList(child, selector)) results.push(child);
                    walk(child);
                }
            };
            walk(el);
            return results;
        },
        querySelector(selector) {
            return el.querySelectorAll(selector)[0] || null;
        },
        getBoundingClientRect() {
            return { ...el._rect };
        },
        scrollIntoView() {},
        addEventListener(type, fn) {
            if (!listeners.has(type)) listeners.set(type, new Set());
            listeners.get(type).add(fn);
        },
        removeEventListener(type, fn) {
            listeners.get(type)?.delete(fn);
        },
        dispatchEvent(event) {
            el._events.push(event);
            const set = listeners.get(event.type);
            if (set) {
                for (const fn of Array.from(set)) fn(event);
            }
            return true;
        },
        click() {
            if (el.disabled) return;
            el._clicks.push(Date.now());
            if (typeof el.onclick === 'function') {
                el.onclick({ target: el, preventDefault() {}, stopPropagation() {} });
            }
            el.dispatchEvent({ type: 'click', target: el });
        }
    };

    return el;
}

module.exports = {
    createFakeElement
};
