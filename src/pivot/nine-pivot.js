import { trace } from "@nopeer";
import '@/pivot/nine-pivot-fields.js';
import '@/pivot/nine-pivot-zones.js';
import '@/pivot/nine-pivot-options.js';

class NinePivot extends HTMLElement {
  #open = false;
  #mounted = false;
  #sourceSheet = null;
  #headerTree = [];
  #lastFieldsSig = '';
  #config = {
    sourceSheetId: null,
    filters: [],
    rows: [],
    cols: [],
    values: [],
    options: {
      showRowGrandTotal: true,
      showColGrandTotal: true,
      showSubtotals: false,
      emptyValue: '0',
      autoApply: false
    }
  };

  #onKeyDown = (e) => {
    if (e.key === 'Escape' && this.#open) this.close();
  };

  static get observedAttributes() {
    return ['open', 'source-sheet-id'];
  }

  connectedCallback() {
    this.#config.sourceSheetId = this.getAttribute('source-sheet-id') ?? null;
    this.#open = this.hasAttribute('open') && this.getAttribute('open') !== 'false';
    window.addEventListener('keydown', this.#onKeyDown);

    if (this.#open) {
      this.#ensureMounted();
      this.#syncState();
    }
  }

  disconnectedCallback() {
    window.removeEventListener('keydown', this.#onKeyDown);
  }

  attributeChangedCallback(name, _oldVal, newVal) {
    if (name === 'open') {
      const nextOpen = newVal !== null && newVal !== 'false';
      this.#open = nextOpen;
      if (nextOpen) {
        this.#ensureMounted();
      }
      this.#syncState();
    }
    if (name === 'source-sheet-id') {
      this.#config.sourceSheetId = newVal ?? null;
    }
  }

  get isOpen() { return this.#open; }
  get headerTree() { return this.#headerTree; }
  get config() { return structuredClone(this.#config); }

  #ensureMounted() {
    if (this.#mounted) return;
    this.#mounted = true;
    this.#render();
    this.#bindEvents();
  }

  setFields(fields = [], opts = {}) {
    this.querySelector('nine-pivot-fields')?.setFields(fields, opts);
  }

  #resolveSheet(sheet = null) {
    const hostSheet = this.getRootNode()?.host?.sheet?.() ?? null;
    return sheet || hostSheet || this.#sourceSheet || null;
  }

  refreshFields(sheet = null) {
    this.#ensureMounted();

    const target = this.#resolveSheet(sheet);
    const fieldsEl = this.querySelector('nine-pivot-fields');
    if (!fieldsEl) return [];

    if (!target) {
      trace.log('[NinePivot] 현재 시트를 찾을 수 없습니다.');
      this.#headerTree = [];
      this.#lastFieldsSig = '';
      fieldsEl.setFields([], { useTree: false });
      return [];
    }

    this.#sourceSheet = target;
    this.#config.sourceSheetId =
      target.getAttribute?.('data-sheet-id') ||
      target.id ||
      this.#config.sourceSheetId;

    const { flat, tree, useTree } = fieldsEl.refreshFields(target);
    const sig = JSON.stringify([
      useTree,
      ...flat.map((f) => [f.id, f.parentId, f.key, f.label, f.type])
    ]);
    if (sig === this.#lastFieldsSig && this.#headerTree.length > 0) {
      return flat;
    }

    this.#lastFieldsSig = sig;
    this.#headerTree = tree;
    return flat;
  }

  open(sheet = null) {
    this.#ensureMounted();

    if (!this.#open) {
      this.#open = true;
      this.setAttribute('open', '');
      this.#dispatchToggle();
    }
    this.#syncState();
    this.refreshFields(sheet);
  }

  close() {
    if (!this.#open) return;
    this.#open = false;
    this.removeAttribute('open');
    this.#syncState();
    this.#dispatchToggle();
  }

  toggle(force, sheet = null) {
    if (typeof force === 'boolean') {
      force ? this.open(sheet) : this.close();
      return;
    }
    this.#open ? this.close() : this.open(sheet);
  }

  #syncState() {
    const drawer = this.querySelector('.drawer');
    if (!drawer) return;
    drawer.classList.toggle('is-open', this.#open);
    drawer.setAttribute('aria-hidden', String(!this.#open));
  }

  #dispatchToggle() {
    this.dispatchEvent(new CustomEvent('pivot-toggle', {
      bubbles: true,
      detail: { open: this.#open }
    }));
  }

  #render() {
    this.innerHTML = `
      <aside class="drawer" aria-hidden="true">
        <div class="header">
          <span>피벗 옵션</span>
          <div class="actions">
            <button type="button" class="refresh-fields-btn" title="현재 시트 헤더 다시 읽기">필드 새로고침</button>
            <button type="button" class="close-btn">닫기</button>
          </div>
        </div>
        <div class="body">
          <nine-pivot-fields></nine-pivot-fields>
          <nine-splitter></nine-splitter>
          <nine-pivot-zones></nine-pivot-zones>
          <nine-splitter></nine-splitter>
          <nine-pivot-options></nine-pivot-options>
        </div>
        <div class="footer">
          <button type="button" class="create-btn">신규 피벗 시트 만들기</button>
        </div>
      </aside>
    `;
  }

  #bindEvents() {
    this.querySelector('.refresh-fields-btn')?.addEventListener('click', () => {
      this.refreshFields();
    });

    this.querySelector('.close-btn')?.addEventListener('click', () => this.close());

    this.addEventListener('pivot-zones-change', (e) => {
      Object.assign(this.#config, e.detail);
      this.querySelector('nine-pivot-fields')?.syncFromZones?.(this.#config);
      if (this.#config.options.autoApply) this.#emitCreate();
    });

    this.addEventListener('pivot-field-toggle', (e) => {
      const { key, label, type, checked } = e.detail || {};
      if (!key) return;
      const zonesEl = this.querySelector('nine-pivot-zones');
      if (typeof zonesEl?.toggleField === 'function') {
        zonesEl.toggleField({ key, label, type }, checked);
      }
    });

    this.addEventListener('pivot-field-assign', (e) => {
      const { key, label, type, zone, assigned } = e.detail || {};
      if (!key || !zone) return;
      const zonesEl = this.querySelector('nine-pivot-zones');
      if (typeof zonesEl?.assignField === 'function') {
        zonesEl.assignField({ key, label, type }, zone, assigned);
      }
    });

    this.addEventListener('pivot-options-change', (e) => {
      this.#config.options = { ...this.#config.options, ...e.detail };
    });

    this.querySelector('.create-btn')?.addEventListener('click', () => this.#emitCreate());
  }

  #emitCreate() {
    this.dispatchEvent(new CustomEvent('pivot-create-sheet', {
      bubbles: true,
      detail: this.config
    }));
  }
}

if (!customElements.get('nine-pivot')) {
  customElements.define('nine-pivot', NinePivot);
}