import { TheadCellElement } from "./core/CellElement.js";
import { trace } from "@nopeer";

class CellCheckboxThead extends TheadCellElement {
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

    #initEvent = () => {
        this.#target.addEventListener("change", (e) => {
            super.sheet.querySelector(`tbody.body [data-col="${super.cell.dataset.col}"] cell-checkbox`)?.selectAll(e.target.checked);
            this.#updateState();
        });
    };

    #renderer = () => {
        const originalContent = this.cell.getAttribute("content") || "";

        this.innerHTML = `
            <label><input type="checkbox" name="_checkbox" /><span>${originalContent}</span></label>
        `;
    };

    #matchesValue = (val, target) => {
        if (val === target) return true;
        if (val === null || val === undefined || target === null || target === undefined) return false;
        if (typeof val === "boolean") {
            const s = String(target).toLowerCase();
            return val ? (s === "true" || s === "1") : (s === "false" || s === "0");
        }
        return String(val) === String(target);
    };

   #updateState = () => {
        const $sourceCell = this.sheet.source.table.querySelector(`tbody.body [data-col="${this.cell.dataset.col}"]`);
        const $bodyCell = this.sheet.querySelector(`tbody.body [data-col="${this.cell.dataset.col}"]`);
        if (!$sourceCell || !$bodyCell || !$bodyCell.dataset.bind) return;

        const $bodyCheckbox = $bodyCell.querySelector(`cell-checkbox`);
        if (!$bodyCheckbox) return;

        const data = this.sheet.view.getArray();
        if (!data || data.length === 0) {
            this.#target.checked = false;
            this.#target.indeterminate = false;
            return;
        }

        const visibleExpr = $sourceCell.getAttribute("visible");
        const enableExpr = $sourceCell.getAttribute("enable");

        const fieldIdx = this.host.fields.indexOf($bodyCell.dataset.bind);
        if (fieldIdx < 0) return;

        const trueValue = $bodyCheckbox.trueValue;
        const matcher = typeof $bodyCheckbox.matchesValue === "function"
            ? (item) => $bodyCheckbox.matchesValue(item, trueValue)
            : (item) => this.#matchesValue(item, trueValue);

        const hasExpr = Boolean(visibleExpr || enableExpr);
        let totalCount = 0;
        let checkedCount = 0;

        for (let i = 0; i < data.length; i++) {
            const row = data[i];

            if (hasExpr) {
                if (enableExpr && !this.host.exprEngine.evaluate(enableExpr, row, i)) continue;
                if (visibleExpr && !this.host.exprEngine.evaluate(visibleExpr, row, i)) continue;
            }

            const rowValues = row?.v || row?.record?.v;
            const val = rowValues ? rowValues[fieldIdx] : undefined;

            totalCount++;
            if (matcher(val)) {
                checkedCount++;
            }

            // 체크됨과 미체크가 모두 존재하면 indeterminate 확정 -> 조기 종료
            if (checkedCount > 0 && checkedCount < totalCount) {
                this.#target.checked = false;
                this.#target.indeterminate = true;
                return;
            }
        }

        if (totalCount === 0) {
            this.#target.checked = false;
            this.#target.indeterminate = false;
            return;
        }

        this.#target.checked = checkedCount === totalCount;
        this.#target.indeterminate = false;
    };

    refresh = () => {
        this.#updateState();
    };
}

if (!customElements.get('cell-checkbox-thead')) {
    customElements.define("cell-checkbox-thead", CellCheckboxThead);
}