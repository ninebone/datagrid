const ZONES = [
  { key: 'filters', label: '필터' },
  { key: 'cols', label: '열' },
  { key: 'rows', label: '행' },
  { key: 'values', label: '값' }
];

export class NinePivotZones extends HTMLElement {
  #state = {
    filters: [],
    cols: [],
    rows: [],
    values: []
  };

  constructor() {
    super();
    this.attachShadow({ mode: 'open' });
  }

  connectedCallback() {
    if (!this.shadowRoot.childElementCount) {
      this.#render();
      this.#bindEvents();
    }
    this.#renderZones();
  }

  get state() {
    return structuredClone(this.#state);
  }

  toggleField(field, checked) {
    if (!field?.key) return;

    if (!checked) {
      for (const z of ZONES) {
        this.#state[z.key] = this.#state[z.key].filter((item) => item.key !== field.key);
      }
      this.#emitChange();
      return;
    }

    const exists = ZONES.some((z) => this.#state[z.key].some((item) => item.key === field.key));
    if (exists) return;

    const targetZone = field.type === 'number' ? 'values' : 'rows';
    this.#state[targetZone].push({
      key: field.key,
      label: field.label ?? field.key,
      type: field.type ?? 'string'
    });
    this.#emitChange();
  }

  assignField(field, zone, assigned = true) {
    if (!field?.key || !this.#state[zone]) return;

    const list = this.#state[zone];
    const idx = list.findIndex((item) => item.key === field.key);

    if (assigned && idx === -1) {
      list.push({
        key: field.key,
        label: field.label ?? field.key,
        type: field.type ?? 'string'
      });
    } else if (!assigned && idx >= 0) {
      list.splice(idx, 1);
    }

    this.#emitChange();
  }

  #emitChange() {
    this.#renderZones();
    this.dispatchEvent(
      new CustomEvent('pivot-zones-change', {
        bubbles: true,
        composed: true,
        detail: structuredClone(this.#state)
      })
    );
  }

  #render() {
    this.shadowRoot.innerHTML = `
      <style>
        :host { display: block; font: 12px/1.4 system-ui, sans-serif; }
        .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
        .zone { border: 1px dashed #cbd5e1; border-radius: 6px; padding: 6px; min-height: 76px; background: #f8fafc; }
        .zone.is-over { border-color: #4f80e1; background: #e8eefc; }
        .title { font-weight: 600; font-size: 11px; color: #475569; margin-bottom: 4px; }
        .items { display: flex; flex-direction: column; gap: 4px; }
        .chip { display: flex; align-items: center; justify-content: space-between; gap: 6px; padding: 3px 6px; border-radius: 4px; background: #fff; border: 1px solid #e2e8f0; cursor: grab; }
        .remove { border: 0; background: transparent; cursor: pointer; color: #64748b; padding: 0 2px; }
        .remove:hover { color: #dc2626; }
      </style>
      <div class="grid">
        ${ZONES.map(
          (z) => `
          <div class="zone" data-zone="${z.key}">
            <div class="title">${z.label}</div>
            <div class="items" data-items="${z.key}"></div>
          </div>`
        ).join('')}
      </div>
    `;
  }

  #renderZones() {
    for (const z of ZONES) {
      const container = this.shadowRoot?.querySelector(`[data-items="${z.key}"]`);
      if (!container) continue;

      container.innerHTML = this.#state[z.key]
        .map(
          (item) => `
          <div class="chip" draggable="true" data-zone="${z.key}" data-key="${this.#esc(item.key)}" data-label="${this.#esc(item.label)}" data-type="${this.#esc(item.type)}">
            <span>${this.#esc(item.label)}</span>
            <button type="button" class="remove" data-remove="${z.key}" data-key="${this.#esc(item.key)}" aria-label="제거">×</button>
          </div>`
        )
        .join('');
    }
  }

  #bindEvents() {
    const root = this.shadowRoot;

    root.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-remove]');
      if (!btn) return;
      const zone = btn.dataset.remove;
      const key = btn.dataset.key;
      this.#state[zone] = this.#state[zone].filter((item) => item.key !== key);
      this.#emitChange();
    });

    root.addEventListener('dragstart', (e) => {
      const chip = e.target.closest('.chip');
      if (!chip || !e.dataTransfer) return;

      e.dataTransfer.setData(
        'application/x-nine-pivot-field',
        JSON.stringify({
          source: chip.dataset.zone,
          key: chip.dataset.key,
          label: chip.dataset.label,
          type: chip.dataset.type
        })
      );
      e.dataTransfer.effectAllowed = 'move';
    });

    root.querySelectorAll('.zone').forEach((zoneEl) => {
      zoneEl.addEventListener('dragover', (e) => {
        e.preventDefault();
        zoneEl.classList.add('is-over');
      });

      zoneEl.addEventListener('dragleave', () => {
        zoneEl.classList.remove('is-over');
      });

      zoneEl.addEventListener('drop', (e) => {
        e.preventDefault();
        zoneEl.classList.remove('is-over');

        const raw = e.dataTransfer?.getData('application/x-nine-pivot-field');
        if (!raw) return;

        const payload = JSON.parse(raw);
        const targetZone = zoneEl.dataset.zone;
        if (!payload?.key || !this.#state[targetZone]) return;

        if (payload.source && payload.source !== 'fields' && this.#state[payload.source]) {
          this.#state[payload.source] = this.#state[payload.source].filter(
            (item) => item.key !== payload.key
          );
        }

        if (!this.#state[targetZone].some((item) => item.key === payload.key)) {
          this.#state[targetZone].push({
            key: payload.key,
            label: payload.label ?? payload.key,
            type: payload.type ?? 'string'
          });
        }

        this.#emitChange();
      });
    });
  }

  #esc(v) {
    return String(v ?? '')
      .replaceAll('&', '&amp;')
      .replaceAll('"', '&quot;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;');
  }
}

if (!customElements.get('nine-pivot-zones')) {
  customElements.define('nine-pivot-zones', NinePivotZones);
}