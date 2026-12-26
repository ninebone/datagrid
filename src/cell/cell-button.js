import { CellElement } from "./core/CellElement.js";
import { NINE_TABLE } from "@/core/constants.js";

export class CellButton extends CellElement {
	#target;

	constructor() {
		super();
	}

	connectedCallback() {
		super.connectedCallback();

		this.#init();
	}

	disconnectedCallback() {
		this.#target?.removeEventListener("click", this.#cellButtonClick);
		this.cell?.removeEventListener("keydown", this.#boundKeydown);
	}

	refresh = () => {
		const rawValue = super.refresh ? super.refresh() : this.value;
		if (!this.#target) return;

		const hasBinding =
			this.cell?.hasAttribute("data-expr") ||
			this.cell?.hasAttribute("data-bind");

		const contentAttr = this.getAttribute("content");
		const displayValue = hasBinding
			? (this.getDisplayText(rawValue) ?? contentAttr ?? "")
			: (contentAttr ?? this.getDisplayText(rawValue) ?? "...");

		const isHtml = this.cell?.getAttribute("html") === "true";
		if (isHtml) {
			this.#target.innerHTML = displayValue;
		} else {
			this.#target.textContent = displayValue;
		}
	};



	#init = () => {
		this.#renderer();
		this.#initEvent();
	};

	#renderer = () => {
		const buttonText = this.getAttribute("content") ?? "...";
		const isHtml = this.cell?.getAttribute("html") === "true";

		this.innerHTML = `<button class="button" type="button"></button>`;
		this.#target = this.querySelector("button");

		if (isHtml) {
			this.#target.innerHTML = buttonText;
		} else {
			this.#target.textContent = buttonText;
		}
	};

	#cellButtonClick = (e) => {
		e.stopPropagation();
		if (this.cell?.getAttribute("disabled") === "true") return;

		const rowid = parseInt(this.cell.dataset.row, 10);
		const bindKey = this.cell.dataset.bind || this.dataset.bind || "";

		const customEvent = new CustomEvent(NINE_TABLE.EVENT.CELL_BUTTON_CLICK, {
			bubbles: true,
			composed: true,
			detail: {
				originalEvent: e,
				cell: this.cell,
				row: rowid,
				col: parseInt(this.cell.dataset.col, 10),
				bind: bindKey,
				data: this.host.data.toJson(this.tr.data),		//this.host.data.get(rowid),	//this.tr.data
				value: this.value,
			},
		});

		this.dispatchEvent(customEvent);
	};

	#boundKeydown = (e) => {
		if (this.cell?.getAttribute("disabled") === "true") return;

		if (e.code === "Enter" || e.code === "Space") {
			e.preventDefault();
			e.stopPropagation();
			this.#target.click();
		}
	};

	#initEvent = () => {
		this.#target.addEventListener("click", this.#cellButtonClick);
		this.cell.addEventListener("keydown", this.#boundKeydown);
	};
}

if (!customElements.get("cell-button")) {
	customElements.define("cell-button", CellButton);
}