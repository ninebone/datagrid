export class NineTableSummary extends HTMLElement {
	#sheet = null;

	constructor() {
		super();
	}

	connectedCallback() {

	}

	disconnectedCallback() {

	}

	set html(value) {
		this.innerHTML = value ?? '';
	}

	get html() {
		return this.innerHTML;
	}
}

if (!customElements.get('nine-table-summary')) {
	customElements.define('nine-table-summary', NineTableSummary);
}