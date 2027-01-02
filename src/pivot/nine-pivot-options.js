export class NinePivotOptions extends HTMLElement {
  #options = {
    showRowGrandTotal: true,
    showColGrandTotal: true,
    showSubtotals: false,
    emptyValue: '0',
    autoApply: false
  };
  #rendered = false;

  connectedCallback() {
    if (!this.#rendered) {
      this.#render();
      this.#bindEvents();
      this.#rendered = true;
    }
    this.#syncInputs();
  }

  get options() {
    return { ...this.#options };
  }

  setOptions(next = {}) {
    this.#options = { ...this.#options, ...next };
    this.#syncInputs();
  }

  #render() {
    this.innerHTML = `
      <section class="pivot-section pivot-options">
        <div class="section-title">옵션</div>
        <label><input type="checkbox" data-opt="showRowGrandTotal" /> 행 총합 표시</label>
        <label><input type="checkbox" data-opt="showColGrandTotal" /> 열 총합 표시</label>
        <label><input type="checkbox" data-opt="showSubtotals" /> 소계 표시</label>
        <label><input type="checkbox" data-opt="autoApply" /> 변경 시 자동 반영</label>
        <label class="empty-value-row">
          <span>빈 값 표시</span>
          <select data-opt="emptyValue">
            <option value="0">0</option>
            <option value="">공백</option>
          </select>
        </label>
      </section>
    `;
  }

  #syncInputs() {
    this.querySelectorAll('[data-opt]').forEach((el) => {
      const key = el.dataset.opt;
      if (el.type === 'checkbox') el.checked = Boolean(this.#options[key]);
      else el.value = this.#options[key] ?? '';
    });
  }

  #bindEvents() {
    this.addEventListener('change', (e) => {
      const el = e.target.closest('[data-opt]');
      if (!el) return;
      const key = el.dataset.opt;

      this.#options[key] = el.type === 'checkbox' ? el.checked : el.value;
      this.dispatchEvent(
        new CustomEvent('pivot-options-change', {
          bubbles: true,
          detail: { [key]: this.#options[key] }
        })
      );
    });
  }
}

if (!customElements.get('nine-pivot-options')) {
  customElements.define('nine-pivot-options', NinePivotOptions);
}