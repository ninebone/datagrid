import { trace } from "@nopeer";
import { EditableCellElement } from "./core/CellElement.js";

class CellInputText extends EditableCellElement
{
	#target;

	constructor() {
		super();
	}

	connectedCallback() {
		super.connectedCallback();

		this.#renderer();

		this.#target = this.querySelector("input");

		this.#initEvent();
	}

	get displayText() {
		return this.#target.value;
	}

	onEnterEdit() {
		void this.#target.offsetWidth;
		this.#target.focus();
	}

	onExitEdit() {
		const val = this.#target.value;
		if (this.value !== val) {
			this.value = val;
		}
	}

	onRefresh = (v) => {
		this.#target.value = v ?? "";
	};

	#initEvent = () => {
		this.#target.addEventListener("input", (e) => {
			if (this.#maxbyte) {
				const maxByteNum = Number(this.#maxbyte);
				const currentBytes = nine.getByteLength(e.target.value);

				if (currentBytes > maxByteNum) {
					e.target.value = nine.cut(e.target.value, maxByteNum);
				}
			}
		});
	};

	#renderer = () => {
		const placeholder = this.cell.getAttribute("placeholder") ?? "";
		const placeholderAttr = placeholder ? `placeholder=" "` : "";
		const labelHtml = placeholder ? `<label for="_text">${placeholder}</label>` : "";

		this.innerHTML = `
			<input type="text" name="_text" ${placeholderAttr} ondragstart="return false;">
			${labelHtml}
		`;
	};

	get #maxbyte() {
		return this.cell.getAttribute("maxbyte") || this.cell.getAttribute("max-byte");
	}
}

if (!customElements.get('cell-input')) {
	customElements.define("cell-input", CellInputText);
}