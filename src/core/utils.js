const elementDebounceState = new WeakMap();

export function addDebounceEventListener(
    el,
    dblClickEvent,
    dblClickFn,
    pointerEvent,
    pointerFn,
    debounceTime = 300
) {
    if (!elementDebounceState.has(el)) {
        elementDebounceState.set(el, { timer: null, cancelFn: null, onPointerUp: null });
    }
    const state = elementDebounceState.get(el);

    const clearPointerUp = () => {
        if (state.onPointerUp) {
            window.removeEventListener('pointerup', state.onPointerUp);
            state.onPointerUp = null;
        }
    };

    const clearTimer = () => {
        if (state.timer) {
            clearTimeout(state.timer);
            state.timer = null;
        }
        clearPointerUp();
    };

    const onPointer = (e) => {
        e.actualTarget = e.target;
        clearTimer();

        const onPointerUp = () => {
            clearTimer();
        };
        state.onPointerUp = onPointerUp;
        window.addEventListener('pointerup', onPointerUp, { once: true });

        state.timer = setTimeout(() => {
            state.timer = null;
            state.onPointerUp = null;
            state.cancelFn = pointerFn.call(el, e);
        }, debounceTime);
    };

    const onDblClick = (e) => {
        clearTimer();
        if (state.cancelFn) {
            state.cancelFn();
            state.cancelFn = null;
        }
        dblClickFn.call(el, e);
    };

    el.addEventListener(pointerEvent, onPointer);
    el.addEventListener(dblClickEvent, onDblClick);

    return () => {
        clearTimer();
        el.removeEventListener(pointerEvent, onPointer);
        el.removeEventListener(dblClickEvent, onDblClick);
        elementDebounceState.delete(el);
    };
}

let measureCanvas = null;
let stripDiv = null;

function stripHtml(html) {
    if (!html.includes('<')) return html;
    if (!stripDiv) {
        stripDiv = document.createElement('div');
    }
    stripDiv.innerHTML = html;
    return stripDiv.textContent || stripDiv.innerText || '';
}

function getMeasureContext(font) {
    if (!measureCanvas && document.body) {
        measureCanvas = document.createElement('canvas');
        measureCanvas.id = '_nine_measure_canvas_';
        measureCanvas.style.cssText = 'position: absolute; visibility: hidden; pointer-events: none; left: -9999px;';
        document.body.appendChild(measureCanvas);
    }
    const ctx = measureCanvas?.getContext('2d');
    if (ctx) {
        ctx.font = font;
    }
    return ctx;
}

export function measureTextSize(_text, _font = '12px sans-serif') {
    if (typeof _text === 'number') _text = String(_text);
    if (!_text) return { width: null, height: null };

    const ctx = getMeasureContext(_font);
    if (!ctx) return { width: null, height: null };

    const normalized = String(_text).replace(/\r\n?/g, '\n');
    const lines = normalized.split('\n');

    let w = 0;
    let h = 0;

    for (const line of lines) {
        const cleanText = stripHtml(line);
        const metrics = ctx.measureText(cleanText);

        w = Math.max(w, metrics.width);

        const ascent = metrics.fontBoundingBoxAscent || 10;
        const descent = metrics.fontBoundingBoxDescent || 3;
        h += ascent + descent;
    }

    return {
        width: w,
        height: h
    };
}
