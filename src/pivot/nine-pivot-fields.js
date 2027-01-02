import { NINE_TABLE } from '@/core/constants.js';
import { HeaderTreeBuilder } from '@/core/HeaderTreeBuilder.js';

const ZONE_META = {
  filters: { label: '필터', short: 'F' },
  cols: { label: '열', short: 'C' },
  rows: { label: '행', short: 'R' },
  values: { label: '값', short: 'Σ' }
};

export class NinePivotFields extends HTMLElement {
  #fields = [];
  #zonesByKey = new Map();
  #query = '';
  #typeFilter = 'all';
  #useTree = false;
  #lastFilterSignature = '';
  #lastRowsSignature = '';
  #table = null;
  #ready = false;
  #initializing = false;
  #applyingData = false;
  #scheduled = false;
  #disposed = false;
  #eventsBound = false;
  #loadBoundEl = null;
  #onLoadHandler = null;
  #onCellChangedHandler = null;
  #retryTimer = null;
  #loopCount = 0;

  constructor() {
    super();
    this.attachShadow({ mode: 'open' });
  }

  connectedCallback() {
    this.#disposed = false;
    this.#loopCount = 0;

    if (!this.shadowRoot.childElementCount) {
      this.#render();
    }
    if (!this.#eventsBound) {
      this.#bindEvents();
      this.#eventsBound = true;
    }
    if (this.#fields.length > 0 || this.closest('.drawer.is-open')) {
      this.#scheduleApply();
    }
  }

  disconnectedCallback() {
    this.#disposed = true;
    this.#scheduled = false;
    if (this.#retryTimer !== null) {
      clearTimeout(this.#retryTimer);
      this.#retryTimer = null;
    }
    this.#unbindTableEvents();
  }

  refreshFields(sheet) {
    if (!sheet) {
      this.setFields([], { useTree: false });
      return { flat: [], tree: [], useTree: false };
    }

    const { flat, tree, headerRowCount } = HeaderTreeBuilder.buildWithTree(sheet);
    const useTree = (headerRowCount ?? 0) > 1;
    const normalizedFlat = useTree
      ? flat
      : flat.map((f) => ({ ...f, parentId: '' }));

    this.setFields(normalizedFlat, { useTree });
    return {
      flat: normalizedFlat,
      tree: useTree ? tree : [],
      useTree
    };
  }

  setFields(fields = [], { useTree = false } = {}) {
    const nextUseTree = Boolean(useTree);
    const modeChanged = this.#useTree !== nextUseTree;
    this.#useTree = nextUseTree;

    this.#fields = fields.map((f, idx) =>
      typeof f === 'string'
        ? {
            id: `hdr_${idx}`,
            parentId: '',
            key: f,
            label: f,
            type: 'string',
            bind: f,
            expr: '',
            col: idx,
            CHK: this.#zonesByKey.get(f)?.size ? 'Y' : 'N'
          }
        : {
            id: f.id ?? `hdr_${idx}`,
            parentId: this.#useTree ? (f.parentId ?? '') : '',
            key: f.key ?? f.bind ?? f.id ?? `hdr_${idx}`,
            label: f.label ?? f.key ?? '',
            type: f.type ?? 'string',
            bind: f.bind ?? '',
            expr: f.expr ?? '',
            col: f.col ?? idx,
            CHK: this.#zonesByKey.get(f.key ?? f.bind ?? f.id)?.size ? 'Y' : 'N'
          }
    );

    if (modeChanged && this.shadowRoot.childElementCount) {
      this.#unbindTableEvents();
      if (this.#retryTimer !== null) {
        clearTimeout(this.#retryTimer);
        this.#retryTimer = null;
      }
      this.#ready = false;
      this.#initializing = false;
      this.#lastRowsSignature = '';
      this.#render();
      this.#eventsBound = false;
    }

    this.#scheduleApply();
  }

  syncFromZones(zones = {}) {
    const next = new Map();
    for (const zone of Object.keys(ZONE_META)) {
      for (const item of zones[zone] ?? []) {
        if (!next.has(item.key)) next.set(item.key, new Set());
        next.get(item.key).add(zone);
      }
    }
    this.#zonesByKey = next;

    if (this.#fields.length > 0) {
      this.#fields = this.#fields.map((f) => ({
        ...f,
        CHK: next.get(f.key)?.size ? 'Y' : 'N'
      }));
      this.#scheduleApply();
    }
  }

  #scheduleApply() {
    if (this.#disposed || this.#scheduled) return;
    this.#scheduled = true;

    requestAnimationFrame(() => {
      this.#scheduled = false;
      if (this.#disposed) return;

      if (!this.shadowRoot.childElementCount) {
        this.#render();
      }
      if (!this.#eventsBound) {
        this.#bindEvents();
        this.#eventsBound = true;
      }

      if (!this.#ready) {
        this.#initTable();
      } else {
        this.#applyData();
      }
    });
  }

  #getActiveSheet() {
    return typeof this.#table?.sheet === 'function' ? this.#table.sheet() : null;
  }

  #render() {
    const fieldTh = this.#useTree
      ? `<th cell-type="tree">필드</th>`
      : `<th>필드</th>`;

    const fieldTd = this.#useTree
      ? `<td cell-type="tree" data-bind="label" key-name="id" parent-key-name="parentId"></td>`
      : `<td data-bind="label"></td>`;

    this.shadowRoot.innerHTML = `
      <style>
        :host { display: block; font: 12px/1.4 system-ui, sans-serif; color: var(--nt-text, #1f2937); }
        .wrap { display: flex; flex-direction: column; gap: 8px; }
        .head { display: flex; align-items: center; justify-content: space-between; font-weight: 600; }
        .toolbar { display: flex; gap: 6px; }
        .search { flex: 1; min-width: 0; padding: 5px 8px; border: 1px solid #cbd5e1; border-radius: 6px; }
        .type-filter { padding: 5px 6px; border: 1px solid #cbd5e1; border-radius: 6px; background: #fff; }
        .grid-wrap { height: 260px; border: 1px solid #e2e8f0; border-radius: 6px; overflow: hidden; }
        nine-table { display: block; width: 100%; height: 100%; }
      </style>
      <div class="wrap">
        <div class="head">
          <span>필드</span>
          <span class="count" data-role="count">0</span>
        </div>
        <div class="toolbar">
          <input class="search" type="search" placeholder="필드 검색" />
          <select class="type-filter" aria-label="타입 필터">
            <option value="all">전체</option>
            <option value="string">문자</option>
            <option value="number">숫자</option>
            <option value="date">날짜</option>
          </select>
        </div>
        <div class="grid-wrap">
          <nine-table class="fields-grid" theme="simple" native-scrolling="true">
            <table auto-fit-col="true">
              <colgroup>
                <col width="32" fixed="left" />
                <col width="180" />
                <col width="56" fixed="right" />
              </colgroup>
              <thead>
                <tr>
                  <th cell-type="checkbox"></th>
                  ${fieldTh}
                  <th>영역</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td cell-type="checkbox" data-bind="CHK" true-value="Y" false-value="N"></td>
                  ${fieldTd}
                  <td data-bind="zoneText" text-align="center"></td>
                </tr>
              </tbody>
            </table>
          </nine-table>
        </div>
      </div>
    `;

    this.#table = this.shadowRoot.querySelector('.fields-grid');
  }

  #unbindTableEvents() {
    const el = this.#loadBoundEl;
    if (!el) return;
    if (this.#onLoadHandler) {
      el.removeEventListener(NINE_TABLE.EVENT.LOAD, this.#onLoadHandler);
    }
    if (this.#onCellChangedHandler) {
      el.removeEventListener(NINE_TABLE.EVENT.CELL_CHANGED, this.#onCellChangedHandler);
    }
    this.#loadBoundEl = null;
    this.#onLoadHandler = null;
    this.#onCellChangedHandler = null;
  }

  #initTable() {
    const el = this.#table;
    if (!el || this.#ready || this.#initializing || this.#disposed) return;
    this.#initializing = true;

    const setup = () => {
      if (this.#disposed) return false;
      if (!el.fields?.add || !el.data) return false;
      el.fields.add(['id', 'parentId', 'key', 'label', 'type', 'bind', 'expr', 'col', 'CHK', 'zoneText']);
      this.#ready = true;
      this.#initializing = false;
      if (this.#retryTimer !== null) {
        clearTimeout(this.#retryTimer);
        this.#retryTimer = null;
      }
      this.#applyData();
      return true;
    };

    this.#unbindTableEvents();
    this.#loadBoundEl = el;

    this.#onLoadHandler = () => {
      setup();
    };
    this.#onCellChangedHandler = (e) => {
      if (this.#applyingData || this.#disposed) return;
      const detail = e.detail || {};
      if (detail.bind !== 'CHK') return;

      const row = detail.data;
      if (!row?.key) return;

      const checked = detail.value === 'Y' || detail.value === true;
      this.dispatchEvent(
        new CustomEvent('pivot-field-toggle', {
          bubbles: true,
          composed: true,
          detail: {
            key: row.key,
            label: row.label,
            type: row.type || 'string',
            checked
          }
        })
      );
    };

    el.addEventListener(NINE_TABLE.EVENT.LOAD, this.#onLoadHandler, { once: true });
    el.addEventListener(NINE_TABLE.EVENT.CELL_CHANGED, this.#onCellChangedHandler);

    if (setup()) return;

    let attempts = 0;
    const retry = () => {
      if (this.#disposed || this.#ready || attempts++ >= 20) {
        this.#initializing = false;
        this.#retryTimer = null;
        return;
      }
      if (!setup()) {
        this.#retryTimer = setTimeout(retry, 100);
      }
    };
    this.#retryTimer = setTimeout(retry, 100);
  }

  #applyData() {
    const el = this.#table;
    if (!el?.data || !this.#ready || this.#applyingData || this.#disposed) return;

    if (++this.#loopCount > 40) {
      console.error('[NinePivotFields] render loop guard tripped', new Error().stack);
      return;
    }

    this.#applyingData = true;
    try {
      const rows = this.#fields.map((f) => {
        const zones = [...(this.#zonesByKey.get(f.key) ?? [])];
        return {
          ...f,
          CHK: zones.length > 0 ? 'Y' : 'N',
          zoneText: zones.map((z) => ZONE_META[z]?.short ?? z).join(',')
        };
      });

      const countEl = this.shadowRoot?.querySelector('[data-role="count"]');
      if (countEl) countEl.textContent = `${rows.length}`;

      const sig = JSON.stringify([
        this.#useTree,
        ...rows.map((r) => [r.id, r.parentId, r.key, r.label, r.type, r.CHK, r.zoneText])
      ]);
      if (sig !== this.#lastRowsSignature) {
        this.#lastRowsSignature = sig;
        if (typeof el.data.set === 'function') {
          el.data.set(rows);
        }
      }

      this.#applyFilter(this.#query.trim().toLowerCase());
    } finally {
      this.#applyingData = false;
      queueMicrotask(() => {
        this.#loopCount = Math.max(0, this.#loopCount - 1);
      });
    }
  }

  #applyFilter(query, { force = false } = {}) {
    const filtering = this.#getActiveSheet()?.filtering;
    if (!filtering) return;

    const cond = {};
    if (query) cond.label = query;
    if (this.#typeFilter !== 'all') cond.type = this.#typeFilter;

    const signature = JSON.stringify(cond);
    if (!force && signature === this.#lastFilterSignature) return;
    this.#lastFilterSignature = signature;

    if (Object.keys(cond).length > 0) {
      filtering.apply(cond);
    } else if (filtering.isFiltering?.()) {
      filtering.clear();
    }
  }

  #bindEvents() {
    const root = this.shadowRoot;

    root.querySelector('.search')?.addEventListener('input', (e) => {
      this.#query = e.target.value;
      this.#applyFilter(this.#query.trim().toLowerCase(), { force: true });
    });

    root.querySelector('.type-filter')?.addEventListener('change', (e) => {
      this.#typeFilter = e.target.value;
      this.#applyFilter(this.#query.trim().toLowerCase(), { force: true });
    });

    root.addEventListener('dragstart', (e) => {
      const tr = e.target.closest('tbody.body tr');
      if (!tr || !e.dataTransfer) return;

      const raw = tr.data;
      if (!raw) return;

      const row = this.#table?.data?.toJson ? this.#table.data.toJson(raw) : raw;
      if (!row?.key) return;

      e.dataTransfer.setData(
        'application/x-nine-pivot-field',
        JSON.stringify({
          source: 'fields',
          key: row.key,
          label: row.label,
          type: row.type || 'string'
        })
      );
      e.dataTransfer.effectAllowed = 'copyMove';
    });
  }
}

if (!customElements.get('nine-pivot-fields')) {
  customElements.define('nine-pivot-fields', NinePivotFields);
}