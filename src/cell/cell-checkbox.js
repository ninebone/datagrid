import { EditableCellElement } from "./core/CellElement.js";
import {trace} from "@nopeer";

class CellCheckbox extends EditableCellElement {
    #target;
    #label;

    constructor() {
        super();
    }

    connectedCallback() {
        super.connectedCallback();

        this.#renderer();

        this.#target = this.querySelector("input");
        this.#label = this.querySelector("span");

        this.#initEvent();
    }

    get dataSource() {
        return [
            { value: this.trueValue, text: this.#trueText },
            { value: this.falseValue, text: this.#falseText }
        ];
    }

    #initEvent = () => {

        this.#target.addEventListener("change", (event) => {
            if (!this.closest("tbody")) return;

            if (this.#isRadio) {
                this.selectAll(false);
                this.value = this.#typedValue(true);
            }
            else {
                this.value = this.#typedValue(event.target.checked);
            }

            this.sheet.rowManager.refresh(true);
        });

        this.cell.addEventListener("keydown", e => {

            if (this.cell.hasAttribute("readonly") || this.cell.classList.contains("readonly")) return;
            if (this.cell.getAttribute("disabled") === "true") return;
            if (this.style.display === "none") return;

            if (e.code === "Space") {
                e.preventDefault();

                this.value = this.#typedValue(!this.#target.checked);

                this.sheet.rowManager.refresh(true);
            }
        });
    };

    #renderer = () => {

        const trueValue = this.trueValue;//this.cell.getAttribute("true-value") || false;
        //const selectedBorderColor = this.getAttribute("selected-border-color") || "dimgray";

        const originalContent = this.cell.getAttribute("content") || "";
        const childHtml = this.#isRadio ? `<input type="radio" name="_radio" value="${trueValue}" />` : `<label><input type="checkbox" name="_checkbox" /><span>${originalContent}</span></label>`;

        this.innerHTML = `
            ${childHtml}
        `;
    }

    #matchesValue = (val, target) => {
        if (val === target) return true;
        if (val === null || val === undefined || target === null || target === undefined) return false;
        if (typeof val === "boolean") {
            const s = String(target).toLowerCase();
            return val ? (s === "true" || s === "1") : (s === "false" || s === "0");
        }
        return String(val) === String(target);
    }

    #typedValue = (checked) => {
        const raw = checked ? this.trueValue : this.falseValue;
        if (typeof this.value === "number") {
            const num = Number(raw);
            return Number.isNaN(num) ? raw : num;
        }
        return raw;
    };

    refresh = () => {
        const val = super.refresh();

        const isTrue = this.#matchesValue(val, this.trueValue);
        const isFalse = this.#matchesValue(val, this.falseValue);

        this.#target.checked = isTrue;

        if (this.isValid()) {
            this.#validate(val, isTrue, isFalse);
        }

        const displayText = isTrue
            ? this.#trueText
            : (isFalse ? this.#falseText : val);

        if (this.#label) {
            this.#label.textContent = displayText ?? "";
        }
    };

    #validate = (val, isTrue = this.#matchesValue(val, this.trueValue), isFalse = this.#matchesValue(val, this.falseValue)) => {

        this.cell.classList.remove("invalid");

        if (val !== "" && val !== null && val !== undefined) {
            if (!isTrue && !isFalse) {
                this.cell.classList.add("invalid");
            }
        }
    };

    selectAll = (v) => {
        const data = this.sheet.view.getArray();
        const colIndex = this.host.fields.indexOf(this.cell.dataset.bind);

        if (colIndex < 0) return;

        const raw = v ? this.trueValue : this.falseValue;
        const num = Number(raw);

        for (let i = 0; i < data.length; i++) {
            if (this.#enable && super.getExprValue(this.#enable, data[i], i, this.cell) === false) continue;
            if (this.#readonly && super.getExprValue(this.#readonly, data[i], i, this.cell) === true) continue;
            if (this.#visible && super.getExprValue(this.#visible, data[i], i, this.cell) === false) continue;

            // tree
            const arr = data[i].v || data[i].record.v;
            arr[colIndex] = (typeof arr[colIndex] === "number" && !Number.isNaN(num)) ? num : raw;
        }

        super.sheet.invalidate();
    };

    get trueValue() {
        return this.cell.getAttribute("true-value") || "Y";
    }
    get falseValue() {
        return this.cell.getAttribute("false-value")|| "N";
    }
    get #trueText() {
        return this.cell.getAttribute("true-text") || "";
    }
    get #falseText() {
        return this.cell.getAttribute("false-text") || "";
    }
    get #isRadio() {
        return this.cell.getAttribute("is-radio") || false;
    }
    get #enable() {
        return this.cell.getAttribute("enable") || false;
    }
    get #readonly() {
        return this.cell.getAttribute("readonly") || false;
    }
    get #visible() {
        return this.cell.getAttribute("visible") || false;
    }
}

if (!customElements.get('cell-checkbox')) {
    customElements.define("cell-checkbox", CellCheckbox);
}