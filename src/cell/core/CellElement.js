import { trace } from "@nopeer";
import { BasicCellElement } from './BasicCellElement.js';
import {NINE_TABLE} from "@";

const exprCache = new Map();

export class CellElement extends HTMLElement {
	#host;
	#sheet;
	#tr;
	#cell;
	#attr;
	#colIdx = null;

	constructor() {
		super();
	}

	get defaultValue() {

		const raw = this.cell.dataset.defaultValue;
		if (raw === undefined) return "";

		// 수식(expr)이 필요한 경우 확장 가능
		return raw;
	}
	get #updateRowState() {
		return !(this.#cell.getAttribute("update-row-state") === "false");
	}

	get host() { return this.#host; }
	get sheet() { return this.#sheet; }
	get cell() { return this.#cell; }
	get tr() { return this.#tr; }
	get attr() { return this.#attr; }

	get colIdx() {

		if (this.#colIdx === null) {
			this.#colIdx = this.#host.fields.indexOf(this.cell.dataset.bind) ?? -1;
		}
		return this.#colIdx;
	}

	connectedCallback() {

		//super.connectedCallback();

		this.#host = this.getRootNode().host;

		this.#cell = this.closest("th,td");
		this.#tr = this.#cell.closest("tr");
		this.#sheet = this.#tr.closest("nine-table-sheet");

		this.#cell.classList.add(this.tagName);

		this.#attr = {};
		for (let i = 0; i < this.#cell.attributes.length; i++) {
			const name = this.#cell.attributes[i].name;
			if (!["text-align","class","cell-type","data-bind","data-expr","data-col","tabindex"].includes(name)) {
				this.#attr[name] = this.#cell.attributes[i].value;
				//this.setAttribute(name, this.#cell.attributes[i].value);
			}
		}

		if (!this.#cell) return;


		const root = this.shadowRoot || this;

		root.querySelectorAll("button, ng-expand-button").forEach(button => {
			button.addEventListener("click", () => {
				let fn = this.getAttribute("onbuttonclick") || this.getAttribute("onButtonClick") || this.#cell?.getAttribute("onbuttonclick") || this.#cell?.getAttribute("onButtonClick");

				const rowData = this.data; // Proxy Lazy 접근
				const curRow = parseInt(this.#cell.dataset.row, 10);

				if (fn && this.#host) {
					fn = fn.replace("()", "");
					const match = fn.match(/^(\w+)\s*\(/);
					const methodName = match?.[1] || fn;

					if (typeof this.#host[methodName] === 'function') {
						this.#host[methodName].call(this.#host, rowData, curRow, this.#cell);
					} else if (typeof this.#host.exprFunction === 'function') {
						this.#host.exprFunction(fn).call(this, rowData, curRow);
					}
				}
				/**
				this.#host?.dispatchEvent(new CustomEvent(ninegrid.EVENT.BUTTON_CLICK, {
					detail: { target: this.#cell, data: rowData, currow: curRow },
					bubbles: true,
					composed: true
				})); */
			});
		});

		const renderer = root.querySelector(".renderer");
		if (renderer && this.getAttribute("link") === "true") {
			renderer.classList.add("link");

			renderer.addEventListener("click", () => {
				let fn = this.getAttribute("onlinkclick") || this.getAttribute("onLinkClick");

				const rowData = this.data;
				const curRow = parseInt(this.#cell.dataset.row, 10);

				if (fn && this.#host) {
					fn = fn.replace("()", "");
					const match = fn.match(/^(\w+)\s*\(/);
					const methodName = match?.[1] || fn;

					if (typeof this.#host[methodName] === 'function') {
						this.#host[methodName].call(this.#host, rowData, curRow, this.#cell);
					} else if (typeof this.#host.exprFunction === 'function') {
						this.#host.exprFunction(fn).call(this, rowData, curRow);
					}
				}

				this.#host?.dispatchEvent(new CustomEvent(ninegrid.EVENT.LINK_CLICK, {
					detail: { target: this.#cell, data: rowData, currow: curRow },
					bubbles: true,
					composed: true
				}));
			});
		}
	}

	get data() {

		const rawRecord = this.#tr?.data;
		if (!rawRecord) return null;
		if (!rawRecord.v) return rawRecord;

		const host = this.#host;

		return new Proxy(rawRecord, {
			get(target, prop) {
				if (prop === '__ng') return target.__ng;
				if (prop === 'v') return target.v;

				const idx = host?.fields?.indexOf?.(prop) ?? -1;
				return idx >= 0 ? target.v[idx] : target[prop];
			}
		});
	}

	#resolveValue(val) {
		if (val === undefined || val === null) return this.defaultValue;
		if (typeof val === "string" && val.trim() === "") return this.defaultValue;
		return val;
	}

	get value() {
		if (!this.#cell || !this.#tr?.data) return "";

		const valueExpr = this.#cell.dataset.valueExpr;
		if (valueExpr) {
			return this.#resolveValue(
				this.#host.exprEngine.evaluate(valueExpr, this.#tr.data, 0, this.#tr.getAttribute("group-by"))
			);
		}

		const bindKey = this.#cell.dataset?.bind;
		if (!bindKey) return "";

		const rawRecord = this.#tr.data;
		/**
		if (rawRecord.v && Array.isArray(rawRecord.v)) {
			const val = this.colIdx >= 0 ? rawRecord.v[this.colIdx] : undefined;
			return this.#resolveValue(val);
		} */

		return this.#resolveValue(rawRecord[bindKey]);
	}

	set value(v) {

		if (!this.#cell || !this.#host?.data) return;

		const rowId = parseInt(this.#tr.dataset.row, 10);
		const index = parseInt(this.#tr.dataset.index, 10);
		const col = parseInt(this.#cell.dataset.col, 10);
		const bindKey = this.#cell.dataset.bind;

		//if (isNaN(rowId) || !bindKey) return;
		if (isNaN(rowId)) return;

		const oldValue = this.value;

		if (oldValue === v) return;

		if (this.colIdx >= 0) {
			this.#host.data.setValue(rowId, bindKey, v, this.#updateRowState);
		}

		this.#host.dispatchEvent(
			new CustomEvent(NINE_TABLE.EVENT.CELL_CHANGED, {
				bubbles: true,
				composed: true,
				detail: {
					target: this.#cell,
					host: this.#host,
					index: index,
					col: col,
					rowId: rowId,
					bind: bindKey,
					oldValue: oldValue,
					newValue: v,
					value: v,
					data: this.host.data.toJson(this.tr.data),
				}
			})
		);
	}

	get row() {
		return parseInt(this.#cell?.dataset?.row, 10);
	}
	get index() {
		return parseInt(this.#cell?.dataset?.index, 10);
	}

	isValid() {

		return this.#cell.classList.contains("invalid") ? false : true;
	}

	isInvalid() {

		return !this.isValid();
	}

	getDisplayText = (defaultValue = this.defaultValue) => {

		/**
		if (!this.#cell || (!this.#cell.closest("thead") && !this.#cell.closest("tbody") && !this.#cell.closest("thead.foot") && !this.#cell.closest("tfoot"))) {
			return defaultValue;
		} */

		if (!this.#cell) return defaultValue;

		const expr = this.#cell.dataset.expr;
		const bindKey = this.#cell.dataset.bind;
		const row = parseInt(this.#cell.dataset.row, 10);

		if (expr) {
			try {
				return this.#host.exprEngine.evaluate(expr, this.#tr.data, row, this.#tr.getAttribute("group-by"));
			} catch (e) {
				return defaultValue;
			}
		}

		if (bindKey) {
			if (this.#tr.getAttribute("group-by")) {
				return this.#tr.data[0].v[this.colIdx];
			} else {
				const val = this.value;
				return val !== null && val !== undefined ? val : defaultValue;
			}
		}

		return defaultValue;
	};

	onRefresh = () => {}
	onRenderer = () => {}

	rerenderer = () => {

		this.onRenderer();
	};

	refresh() {
//console.log("r1", this.tr.dataset.index, this.cell.dataset.bind, this.cell.dataset.col);
		if (!this.#cell || !this.#tr) return;

		const hasDynamicSpan = Boolean(this.#attr["rowspan-expr"] || this.#attr["colspan-expr"]);
		if (this.#cell.style.display === "none" && !this.#cell.hasAttribute("suppress") && !hasDynamicSpan) {
			return;
		}

		const val = this.value;

		this.#cell.classList.remove("invalid");

		["color","background","background-color","visible","enable","validator"].forEach(v => {

			const expr = this.#attr[v];
			if (expr) {
				const result = this.#host.exprEngine.evaluate(expr, this.#tr.data, parseInt(this.tr.dataset.index, 10), this.#tr.getAttribute("group-by"));

				if (v === "validator") {
					if (!result) {
						this.#cell.classList.add("invalid");
					}
				} else if (v === "visible") {
					if (this.cover) {
						this.cover.style["display"] = result ? "" : "none";
					}
					else {
						this.style["display"] = result ? "" : "none";
					}

					if (!!result) {
						this.#cell.removeAttribute("disabled");
					} else {
						this.#cell.setAttribute("disabled", "true");
					}
				} else if (v === "enable") {
					this.querySelectorAll("input, button, textarea, select").forEach($el => {
						$el.disabled = !result;
					});

					if (!!result) {
						this.#cell.removeAttribute("disabled");
					} else {
						this.#cell.setAttribute("disabled", "true");
					}
				} else {
					this.#cell.style[v] = result;
				}
			}
		});


		//requestAnimationFrame(() => {
			if (hasDynamicSpan) {
				this.#resetDynamicSpan();
			} else {
				this.#resetSuppress();
			}
		//});

		this.onRefresh(val);

		return val;
	}


	#getRecordFieldValue(record, field) {
		if (!record || !field) return undefined;
		if (Array.isArray(record.v)) {
			const idx = field === this.#cell?.dataset?.bind
				? this.colIdx
				: (this.#host?.fields?.indexOf?.(field) ?? -1);
			return idx >= 0 ? record.v[idx] : record[field];
		}
		return record[field];
	}

	#isSameSuppressAsPrev(targetTr, targetRow, suppress, arrSuppress, matrixRow) {
		const rowIndex = Number.isInteger(targetRow) ? targetRow : parseInt(targetRow, 10);
		const prevRow = rowIndex - 1;
		const currData = targetTr?.data;
		const prevData = prevRow >= 0 ? this.#sheet?.view?.getArray?.(prevRow) : null;

		if (Number.isNaN(rowIndex) || prevRow < 0 || !currData || !prevData) {
			return false;
		}

		if (!Array.isArray(arrSuppress) || arrSuppress.length === 0) {
			return false;
		}

		for (const v of arrSuppress) {
			const level = typeof v === "number" ? v : parseInt(v, 10);
			if (Number.isNaN(level)) continue;
			if (level > suppress) break;

			const suppressCell =
				targetTr.querySelector(`[suppress="${level}"]`) ||
				(matrixRow !== undefined && matrixRow !== null
					? this.#sheet?.querySelector?.(`tbody tr[data-matrix-row="${matrixRow}"] [suppress="${level}"]`)
					: null);

			if (!suppressCell) continue;

			const expr = suppressCell.dataset?.expr;
			const bind = suppressCell.dataset?.bind;
			if (!expr && !bind) continue;

			const currValue = expr
				? this.getExprValue(expr, currData, rowIndex)
				: this.#getRecordFieldValue(currData, bind);
			const prevValue = expr
				? this.getExprValue(expr, prevData, prevRow)
				: this.#getRecordFieldValue(prevData, bind);

			const normCurr = currValue ?? "";
			const normPrev = prevValue ?? "";

			if (normCurr !== normPrev) {
				return false;
			}
		}

		return true;
	}

	#resetDynamicSpan = () => {
		const cell = this.#cell;
		const tr = this.#tr;
		const host = this.#host;
		const sheet = this.#sheet;
		if (!cell || !tr || !host) return;

		const rowIndex = parseInt(tr.dataset.index, 10);
		const groupBy = tr.getAttribute("group-by");

		// 가상 스크롤 행 재사용 시 이전 병합/숨김 상태 초기화
		cell.rowSpan = 1;
		cell.colSpan = 1;
		cell.style.display = "";
		cell.classList.remove("hidden", "span-hidden");

		const rowExpr = this.#attr["rowspan-expr"];
		const colExpr = this.#attr["colspan-expr"];

		const rowVal = rowExpr ? Number(host.exprEngine.evaluate(rowExpr, tr.data, rowIndex, groupBy)) : 1;
		const colVal = colExpr ? Number(host.exprEngine.evaluate(colExpr, tr.data, rowIndex, groupBy)) : 1;

		const rowSpan = Number.isFinite(rowVal) ? rowVal : 1;
		const colSpan = Number.isFinite(colVal) ? colVal : 1;

		// 둘 중 하나라도 0 이하면 덮이는 셀 -> td 자체를 숨김
		if (rowSpan <= 0 || colSpan <= 0) {
			cell.classList.add("hidden", "span-hidden");
			cell.style.display = "none";
			sheet?.selection?.refresh?.();
			return;
		}

		if (rowSpan > 1) cell.rowSpan = rowSpan;
		if (colSpan > 1) cell.colSpan = colSpan;

		sheet?.selection?.refresh?.();
	};
	resetSuppress() {

		this.#resetSuppress();
	}

	#resetSuppress = () => {
		const cell = this.#cell;
		const tr = this.#tr;
		const host = this.#host;
		const sheet = this.#sheet;

		if (!cell || !tr || !host || !sheet) return;

		const suppressAttr = cell.getAttribute('suppress');
		const suppress = suppressAttr ? parseInt(suppressAttr, 10) : NaN;
		if (Number.isNaN(suppress)) return;

		const tbody = tr.closest('tbody');
		if (!tbody) return;

		// 가상 스크롤 행 재사용 시 이전 rowspan / 숨김 상태 초기화
		cell.rowSpan = 1;
		cell.style.display = '';
		cell.classList.remove('suppress', 'hidden', 'last-suppress', 'last-none-suppress');

		const arrSuppress = [];
		for (const el of tr.querySelectorAll('th, td')) {
			const otherAttr = el.getAttribute('suppress');
			if (otherAttr && el.dataset.row !== undefined) {
				const otherSuppress = parseInt(otherAttr, 10);
				if (!Number.isNaN(otherSuppress) && otherSuppress <= suppress) {
					arrSuppress.push(otherSuppress);
				}
			}
		}
		arrSuppress.sort((a, b) => a - b);

		const currRow = parseInt(this.tr.dataset.index, 10);
		const matrixRow = tr.dataset.matrixRow;
		const colKey = cell.dataset.col;

		// true = 병합 시작 셀(표시), false = 위 셀에 병합되는 셀(숨김)
		const isFirstInRenderedTbody = parseInt(tr.sectionRowIndex / sheet.template.length, 10) === 0;
		const bSuppress = isFirstInRenderedTbody || !this.#isSameSuppressAsPrev(tr, currRow, suppress, arrSuppress, matrixRow);
		//let d = this.cell.dataset.direction;


		if (!bSuppress) {

			if (sheet.navigation.currentCell === cell) {
				let targetCell = null;

				let prevTr = tr.previousElementSibling;

				//trace.log(d);

				while (prevTr) {
					const candidate = prevTr.querySelector(`[data-col="${colKey}"]`);
					if (candidate && candidate.style.display !== 'none' && !candidate.classList.contains('hidden')) {
						targetCell = candidate;
						break;
					}

					prevTr = prevTr.previousElementSibling;
				}

				//trace.log(d);

				if (targetCell) {
					sheet.navigation.currentCell = targetCell;
					const targetMatrixRow = targetCell.closest('tr')?.dataset.matrixRow;
					if (targetMatrixRow !== undefined) {
						sheet.selection.setRange(targetMatrixRow, colKey, targetMatrixRow, colKey);
					}
				}
			}


			cell.classList.add('suppress');
			cell.classList.add('hidden');
			//cell.style.display = 'none';

			sheet.selection.refresh();

			return;
		}

		let spanCount = 1;
		let nextTr = tr.nextElementSibling;
		let nextRow = currRow + 1;

		//trace.log(this.cell);

		while (nextTr && nextTr.style.display !== 'none' && !nextTr.hasAttribute('group-by')) {
			const nextCell = nextTr.querySelector(`[data-col="${colKey}"]`);
			if (!nextCell) break;

			if (!this.#isSameSuppressAsPrev(nextTr, nextRow, suppress, arrSuppress, nextTr.dataset.matrixRow)) {
				break;
			}

			spanCount++;
			nextTr = nextTr.nextElementSibling;
			nextRow++;
		}

		if (spanCount > 1) {
			cell.rowSpan = spanCount;
		}

		sheet.selection.refresh();
	};


	getExprValue(expr, data, index) {

		if (!this.#host || !this.#host.exprEngine || expr === undefined || expr === null || expr === "") return expr;

		return this.#host.exprEngine.evaluate(expr, data, index, this.#tr.getAttribute("group-by"));
	}

	getGroupExprValue = (expr, groupRecord, row, cell) => {
		if (!expr) return "";

		try {
			row = parseInt(row, 10);
			const cleanExpr = expr.replace("()", "").trim();

			if (this.#host && typeof this.#host[cleanExpr] === 'function') {
				return this.#host[cleanExpr].call(this, groupRecord, row, cell);
			}

			const match = cleanExpr.match(/^(\w+)\s*\(\s*([\w\-]*)\s*\)/);
			if (match) {
				const indices = groupRecord[GROUP_IDX.CHILDREN];
				const allRecords = this.#host?.data?.getArray ? this.#host.data.getArray() : [];
				const childRecords = indices ? indices.map(idx => allRecords[idx]).filter(Boolean) : [];

				const [, funcName, field] = match;
				const host = this.#host;

				switch (funcName.toLowerCase()) {
					case 'count':
						return childRecords.length;

					case 'sum': {
						const colIdx = host?.fields?.indexOf?.(field) ?? -1;
						return childRecords.reduce((acc, record) => {
							const val = colIdx >= 0 ? record.v?.[colIdx] : record[field];
							return acc + (Number(val) || 0);
						}, 0);
					}

					case 'avg': {
						if (childRecords.length === 0) return 0;
						const colIdx = host?.fields?.indexOf?.(field) ?? -1;
						const sum = childRecords.reduce((acc, record) => {
							const val = colIdx >= 0 ? record.v?.[colIdx] : record[field];
							return acc + (Number(val) || 0);
						}, 0);
						return sum / childRecords.length;
					}
				}
			}

			// 3. 호스트의 exprFunction 활용
			if (this.#host && typeof this.#host.exprFunction === 'function') {
				return this.#host.exprFunction(expr).call(this, groupRecord, row, this.#host.data);
			}

			if (expr.includes("data.") || expr.includes("childRecords") || expr.includes("groupRecord")) {
				let evalFn = exprCache.get("grp_" + expr);
				if (!evalFn) {
					evalFn = new Function('groupRecord', 'row', 'cell', 'host', `
                   const indices = groupRecord[3]; // GROUP_IDX.CHILDREN = 3
                   const allRecords = host?.data?.getArray ? host.data.getArray() : [];
                   
                   let childRecords = [];
                   if (Array.isArray(indices)) {
                      childRecords = indices.map(idx => {
                         if (typeof idx === 'number') {
                            return allRecords[idx];
                         } else {
                            return allRecords.find(r => r?.__ng?.rowid === idx || r?.m?._?.[0] === idx);
                         }
                      }).filter(Boolean);
                   }
                   
                   if (childRecords.length === 0 && host?.grouping?.getChildrenRecords && groupRecord[0]) {
                      childRecords = host.grouping.getChildrenRecords(groupRecord[0]);
                   }

                   const data = childRecords;
                   return ${expr};
                `);
					exprCache.set("grp_" + expr, evalFn);
				}
				return evalFn(groupRecord, row, cell, this.#host);
			}

			return expr;
		} catch (e) {
			console.error("Group expr evaluation error:", expr, e);
			return expr;
		}
	};
}

export class TheadCellElement extends CellElement {

	get host() { return super.host; }
	get sheet() { return super.sheet; }
	get cell() { return super.cell; }
	get tr() { return super.tr; }
	get attr() { return super.attr; }

	getExprValue(expr, data, row) {
		return super.getExprValue(expr, data, row);
	}

	constructor() {
		super();
	}

	connectedCallback() {
		super.connectedCallback();
	}

	refresh() {
		return super.refresh();
	}

	getExprValue = (expr, data, row, cell) => {
		return super.getExprValue(expr, data, row, cell);
	}

	isValid = () => {
		return super.isValid();
	}

	isInvalid = () => {
		return super.isInvalid();
	}
}

export class EditableCellElement extends CellElement {

	#isEditing = false;
	#cover;

	get trigger() {
		return (
			this.cell?.getAttribute("edit-trigger") ||
			this.cell?.closest("table")?.getAttribute("edit-trigger") ||
			"always"
		).toLowerCase();
	}
	get cover() { return this.#cover; }

	get host() { return super.host; }
	get sheet() { return super.sheet; }
	get cell() { return super.cell; }
	get tr() { return super.tr; }
	get attr() { return super.attr; }

	constructor() {
		super();
	}

	connectedCallback() {
		super.connectedCallback();
		this.#initEditTrigger();
	}

	#initEditTrigger = () => {

		const mode = this.trigger;

		if (["CELL-CHECKBOX","CELL-BUTTON","CELL-RADIO"].includes(this.tagName.toUpperCase())) {
			this.#isEditing = true;
			return;
		}

		this.cell.addEventListener("keydown", (e) => {
			if (this.cell.getAttribute("disabled") === "true") return;

			if (e.code === "Enter") {
				e.preventDefault();
				e.stopPropagation();

				if (["INPUT"].includes(e.target.tagName.toUpperCase())) {
					//e.preventDefault();
					this.cell.focus();

					if (this.trigger === "always") {
						this.onExitEdit();
					} else {
						this.exitEdit(true);
					}
				} else {
					if (this.trigger === "always") {
						this.onEnterEdit();
					} else {
						if (this.#isEditing) {
							this.onEnterEdit();
						} else {
							this.enterEdit();
						}
					}
				}
			} else if (e.code === "Space") {
				if (!["INPUT", "TEXTAREA"].includes(e.target.tagName.toUpperCase())) {
					e.preventDefault();
				}

				if (this.trigger === "always") {
					this.onEnterEdit();
				} else {
					if (this.#isEditing) {
						this.onEnterEdit();
					} else {
						this.enterEdit();
					}
				}
			} else if (e.code === "Escape") {

				e.preventDefault();

				if (["INPUT", "TEXTAREA"].includes(e.target.tagName.toUpperCase())) {
					e.target.value = this.value;
				}

				this.cell.focus();

				if (this.trigger === "always") {
					this.onExitEdit();
				} else {
					this.exitEdit(true);
				}
			}
		});


		if (mode === "always") {
			this.#isEditing = true;
			return;
		}

		this.style.display = "none";

		this.#createCover();

		this.cell.addEventListener(mode, (e) => {
			if (this.cell.getAttribute("disabled") === "true") return;
			this.enterEdit();
		});


		/**
		this.cell.addEventListener("focusout", (e) => {
			if (!this.#isEditing) return;

			if (e.relatedTarget && this.cell.contains(e.relatedTarget)) return;

			if (this.sheet.navigation.currentCell === this.cell) return;

			this.exitEdit();
		}); */
		this.cell.addEventListener("focusout", (e) => {
			if (!this.#isEditing) return;

			if (e.relatedTarget && this.cell.contains(e.relatedTarget)) return;

			this.exitEdit();
		});
	}



	#createCover() {
		if (!this.cell || this.#cover) return;

		this.#cover = this.cell.querySelector(".cell-edit-cover");
		if (!this.#cover) {
			const cover = document.createElement("div");
			cover.className = "cell-edit-cover";
			this.cell.appendChild(cover);
			this.#cover = cover;
		}
	}

	enterEdit() {

		if (this.#isEditing || this.trigger === "always") return;

		this.#isEditing = true;

		if (this.#cover) this.#cover.style.display = "none";
		this.style.display = "";

		this.onEnterEdit();
	}

	exitEdit(cancel = false) {
		if (!this.#isEditing || this.trigger === "always") return;

		this.#isEditing = false;

		this.onExitEdit?.(cancel);

		if (this.#cover) {
			this.#cover.style.display = "";
			this.style.display = "none";
		}
	}

	#resetEditState() {
		if (this.trigger !== "always") {
			this.#isEditing = false;

			if (this.#cover) {
				this.#cover.style.display = "";
				this.style.display = "none";
			}
		}
	}

	onEnterEdit() {}
	onExitEdit(cancel) {}

	refresh() {
//console.log("r2", this.tr.dataset.index, this.cell.dataset.bind, this.cell.dataset.col)
		this.#resetEditState();

		const v = super.refresh();

		if (this.#cover) {
			const expr = this.cell.dataset.expr;
			const isHtml = this.cell.getAttribute("html") === "true";
			const rawValue = expr
				? this.host.exprEngine?.evaluate(expr, this.tr.data, this.tr.dataset.index, this.tr.getAttribute("group-by"))//this.getExprValue(expr, this.tr.data, this.tr.dataset.row)
				: this.displayText;
			const nextValue = rawValue ?? "";

			//console.log(expr, rawValue, nextValue, this.displayText);

			this.#cover.classList.toggle("is-html", isHtml);

			if (isHtml) {
				this.#cover.innerHTML = nextValue;
			} else {
				this.#cover.textContent = nextValue;
			}
		}

		return v;
	}

	getExprValue(expr, data, row) {
		return super.getExprValue(expr, data, row);
	}
	getExprValue = (expr, data, row, cell) => {
		return super.getExprValue(expr, data, row, cell);
	}

	isValid = () => {
		return super.isValid();
	}

	isInvalid = () => {
		return super.isInvalid();
	}
}