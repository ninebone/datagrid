import { trace } from "@nopeer";
import { CellElement } from "./core/CellElement.js";

class CellRenderer extends CellElement {
	#target;

	constructor() {
		super();
	}

	connectedCallback() {
		super.connectedCallback();

		this.#renderer();
	}

	#isHtml() {
		return this.cell?.getAttribute("html") === "true";
	}

	/**
	refresh = () => {

		const v = super.refresh();

		if (!this.#target) return;

		const text = this.getDisplayText();
		const isHtml = this.#isHtml();

		this.#target.classList.toggle("is-html", isHtml);
		if (isHtml) {
			this.#target.innerHTML = text;
		} else {
			this.#target.textContent = text;
		}
	}; */

	onRefresh = (v) => {
		const text = this.getDisplayText();
		const isHtml = this.#isHtml();

		this.#target.classList.toggle("is-html", isHtml);
		if (isHtml) {
			this.#target.innerHTML = text;
		} else {
			this.#target.textContent = text;
		}
	};

	#renderer = () => {
		const isHtml = this.#isHtml();
		this.innerHTML = `<span class="wrapper${isHtml ? ' is-html' : ''}"></span>`;

		this.#target = this.querySelector('span.wrapper');
		if (this.#target) {
			if (isHtml) this.#target.innerHTML = this.#content;
			else this.#target.textContent = this.#content;
		}
	};

	get #content() {
		return this.getAttribute("content") || "";
	}
}

if (!customElements.get("cell-renderer")) {
	customElements.define("cell-renderer", CellRenderer);
}