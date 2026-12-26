import { CellElement } from "./core/CellElement.js";
import { NINE_TABLE } from "@/core/constants.js";

const isSafeHref = (href) => {
	if (!href) return false;
	const trimmed = String(href).trim();
	return !/^\s*javascript:/i.test(trimmed);
};

export class CellLink extends CellElement {
	#target;
	#boundCell;

	constructor() {
		super();
	}

	connectedCallback() {
		super.connectedCallback();
		this.#init();
	}

	disconnectedCallback() {
		this.#target?.removeEventListener("click", this.#onLinkClick);
		this.#boundCell?.removeEventListener("keydown", this.#boundKeydown);
		this.#boundCell = null;
	}

	#resolveHref = () => {
		const raw = this.getAttribute("href") || this.cell?.getAttribute("href") || "";
		return isSafeHref(raw) ? raw : "";
	};

	#syncDisabledState = () => {
		if (!this.#target) return;
		const disabled = this.cell?.getAttribute("disabled") === "true";
		const href = this.#resolveHref();

		this.#target.setAttribute("aria-disabled", String(disabled));
		if (disabled) {
			this.#target.removeAttribute("href");
			this.#target.tabIndex = -1;
		} else {
			if (href) this.#target.setAttribute("href", href);
			else this.#target.removeAttribute("href");
			this.#target.removeAttribute("tabindex");
		}
	};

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

		this.#syncDisabledState();
	};

	#init = () => {
		this.#renderer();
		this.#initEvent();
		this.#syncDisabledState();
	};

	#renderer = () => {
		const linkText = this.getAttribute("content") ?? "...";
		const isHtml = this.cell?.getAttribute("html") === "true";
		const href = this.#resolveHref();
		const targetAttr = this.getAttribute("target") || this.cell?.getAttribute("target");
		const relAttr = targetAttr === "_blank" ? ' rel="noopener noreferrer"' : "";

		this.innerHTML = `<a class="link"${href ? ` href="${href}"` : ""}${targetAttr ? ` target="${targetAttr}"` : ""}${relAttr}></a>`;
		this.#target = this.querySelector("a");

		if (isHtml) {
			this.#target.innerHTML = linkText;
		} else {
			this.#target.textContent = linkText;
		}
	};

	#onLinkClick = (e) => {
		e.stopPropagation();

		if (this.cell?.getAttribute("disabled") === "true") {
			e.preventDefault();
			return;
		}

		const href = this.#resolveHref();
		if (!href) {
			e.preventDefault();
		}

		const rowid = parseInt(this.cell.dataset.row, 10);
		const bindKey = this.cell.dataset.bind || this.dataset.bind || "";

		const customEvent = new CustomEvent(NINE_TABLE.EVENT.CELL_LINK_CLICK, {
			bubbles: true,
			composed: true,
			cancelable: true,
			detail: {
				originalEvent: e,
				cell: this.cell,
				row: rowid,
				col: parseInt(this.cell.dataset.col, 10),
				bind: bindKey,
				href,
				data: this.host.data.toJson(this.tr.data),
				value: this.value,
			},
		});

		const notCanceled = this.dispatchEvent(customEvent);
		if (!notCanceled) {
			e.preventDefault();
		}
	};

	#boundKeydown = (e) => {
		if (this.cell?.getAttribute("disabled") === "true") return;

		if (e.code === "Enter" || e.code === "Space") {
			e.preventDefault();
			e.stopPropagation();
			this.#target?.click();
		}
	};

	#initEvent = () => {
		this.#boundCell = this.cell;
		this.#target?.addEventListener("click", this.#onLinkClick);
		this.#boundCell?.addEventListener("keydown", this.#boundKeydown);
	};
}

if (!customElements.get("cell-link")) {
	customElements.define("cell-link", CellLink);
}