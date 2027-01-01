export class SourceStore {
    #originals = new Map(); // sheetId -> HTMLTableElement (PreCompiler 이전 최초 원본)
    #working = new Map();   // sheetId -> HTMLTableElement (현재 작업용 원본)

    capture(sheetId, tableEl) {
        const clone = tableEl.cloneNode(true);
        this.#originals.set(sheetId, clone);
        this.#working.set(sheetId, clone.cloneNode(true));
    }

    getWorkingClone(sheetId) {
        const el = this.#working.get(sheetId);
        return el ? el.cloneNode(true) : null;
    }

    commit(sheetId, nextTableEl) {
        this.#working.set(sheetId, nextTableEl.cloneNode(true));
    }

    reset(sheetId) {
        const orig = this.#originals.get(sheetId);
        if (!orig) return null;
        const fresh = orig.cloneNode(true);
        this.#working.set(sheetId, fresh.cloneNode(true));
        return fresh;
    }

    clear() {
        this.#originals.clear();
        this.#working.clear();
    }
}