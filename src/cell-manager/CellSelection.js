import { trace } from "@nopeer";

export class CellSelection {
	#sheet;
	#host;
	#range = { startRow: -1, startCol: -1, endRow: -1, endCol: -1 };
	#suppressColsCache = null;

	// 이전에 selected 클래스가 붙은 요소만 추적하여 O(선택된 셀 수)로 해제
	#selectedEls = new Set();
	#focusTr = null;
	#focusTd = null;

	constructor(sheet) {
		this.#sheet = sheet;
		this.#host = sheet.getRootNode().host;

		this.#initEvents();
	}

	get range() {
		return this.#range;
	}

	#getContainers() {
		return [
			this.#sheet.elements?.left?.tbody?.body,
			this.#sheet.elements?.body?.tbody?.body,
			this.#sheet.elements?.right?.tbody?.body
		].filter(Boolean);
	}

	#getMatrixRow(tr) {
		if (!tr) return { dataRow: -1, matrixRow: -1 };
		const dataRow = parseInt(tr.dataset.index, 10);
		if (isNaN(dataRow)) return { dataRow: -1, matrixRow: -1 };
		const matrixRow = parseInt(tr.dataset.matrixRow, 10);
		return { dataRow, matrixRow: isNaN(matrixRow) ? -1 : matrixRow };
	}

	// col[data-col] display 상태를 1회만 읽어 Set으로 반환 (16,000회 querySelector -> 1회)
	#getVisibleColSet() {
		const visibleCols = new Set();
		const cols = this.#sheet.querySelectorAll('colgroup col[data-col]');
		for (let i = 0; i < cols.length; i++) {
			const colEl = cols[i];
			if (colEl.style.display !== 'none') {
				const col = parseInt(colEl.dataset.col, 10);
				if (!isNaN(col)) visibleCols.add(col);
			}
		}
		return visibleCols;
	}

	#getSuppressCols() {
		if (this.#suppressColsCache) return this.#suppressColsCache;

		const templateLen = this.#sheet.template?.length || 1;
		const cols = [];
		const seen = new Set();

		const cells = this.#sheet.querySelectorAll('tbody tr td[suppress], tbody tr th[suppress]');
		for (let i = 0; i < cells.length; i++) {
			const cell = cells[i];
			const col = parseInt(cell.dataset.col, 10);
			const level = parseInt(cell.getAttribute('suppress'), 10);
			const tr = cell.closest('tr');
			if (!tr || tr.hasAttribute('group-by')) continue;

			const absMatrixRow = parseInt(tr.dataset.matrixRow ?? 0, 10);
			if (isNaN(col) || isNaN(level) || isNaN(absMatrixRow)) continue;

			const subRow = absMatrixRow % templateLen;
			const key = `${col}:${subRow}`;

			if (!seen.has(key)) {
				seen.add(key);
				cols.push({
					col,
					level,
					bind: cell.dataset.bind,
					expr: cell.dataset.expr,
					subRow
				});
			}
		}

		cols.sort((a, b) => a.level - b.level);
		this.#suppressColsCache = cols;
		return cols;
	}

	#expandSuppressRange(r1, r2, c1, c2) {
		const view = this.#sheet.view;
		const host = this.#host;
		if (!view || !host) return { r1, r2 };

		const suppressCols = this.#getSuppressCols();
		if (suppressCols.length === 0) return { r1, r2 };

		const viewRecords = view.getArray() || [];
		const totalDataCount = viewRecords.length;
		if (totalDataCount === 0) return { r1, r2 };

		const templateLen = this.#sheet.template?.length || 1;
		const isWrappedItem = this.#sheet.isGroupBy || this.#sheet.isTree;


		const getDataRecord = (dataRow) => {
			const item = viewRecords[dataRow];
			if (!item) return null;
			if (isWrappedItem) {
				if (item.type === 'group') return null;
				return item.record || null;
			}
			return item;
		};

		const getVal = (record, dataRow, colInfo) => {
			if (!record) return undefined;
			if (colInfo.expr) {
				return host.exprEngine?.evaluate(colInfo.expr, record, dataRow, null);
			}
			if (Array.isArray(record.v)) {
				const idx = this.#host.fields.indexOf(colInfo.bind);
				return idx >= 0 ? record.v[idx] : record[colInfo.bind];
			}
			return record[colInfo.bind];
		};

		const isSameGroup = (rowA, rowB, targetLevel, targetSubRow) => {
			const recA = getDataRecord(rowA);
			const recB = getDataRecord(rowB);
			if (!recA || !recB) return false;

			for (let i = 0; i < suppressCols.length; i++) {
				const s = suppressCols[i];
				if (s.subRow !== targetSubRow) continue;
				if (s.level > targetLevel) break;
				if (getVal(recA, rowA, s) != getVal(recB, rowB, s)) return false;
			}
			return true;
		};

		let nextR1 = r1;
		let nextR2 = r2;

		for (let i = 0; i < suppressCols.length; i++) {
			const s = suppressCols[i];
			if (s.col < c1 || s.col > c2) continue;

			const firstDataRow = Math.floor(nextR1 / templateLen);
			const lastDataRow = Math.floor(nextR2 / templateLen);

			let hitsSubRow = false;
			for (let d = firstDataRow; d <= lastDataRow; d++) {
				const targetRow = (d * templateLen) + s.subRow;
				if (targetRow >= nextR1 && targetRow <= nextR2) {
					hitsSubRow = true;
					break;
				}
			}
			if (!hitsSubRow) continue;

			let startDataRow = firstDataRow;
			let endDataRow = lastDataRow;

			while (startDataRow > 0 && isSameGroup(startDataRow, startDataRow - 1, s.level, s.subRow)) {
				startDataRow--;
			}

			while (endDataRow < totalDataCount - 1 && isSameGroup(endDataRow, endDataRow + 1, s.level, s.subRow)) {
				endDataRow++;
			}

			nextR1 = Math.min(nextR1, (startDataRow * templateLen) + s.subRow);
			nextR2 = Math.max(nextR2, (endDataRow * templateLen) + s.subRow);
		}

		return { r1: nextR1, r2: nextR2 };
	}

	setFocus(matrixRow, col) {
		if (this.#focusTr) {
			this.#focusTr.classList.remove("selected-start");
			this.#focusTr = null;
		}
		if (this.#focusTd) {
			this.#focusTd.classList.remove("selected-start");
			this.#focusTd = null;
		}

		const $td = this.#sheet.querySelector(`.ng-sheet-body-content tr[data-matrix-row="${matrixRow}"] td[data-col="${col}"]`);
		if (!$td) return;

		const $tr = $td.closest('tr');
		$td.classList.add("selected-start");
		$tr?.classList.add("selected-start");

		this.#focusTd = $td;
		this.#focusTr = $tr;
	}

	setRange(startRow, startCol, endRow, endCol) {
		let r1 = Math.min(startRow, endRow);
		let r2 = Math.max(startRow, endRow);
		let c1 = Math.min(startCol, endCol);
		let c2 = Math.max(startCol, endCol);

		if (this.#host.tagName === "NINE-TABLE-SIMPLE") {
			c1 = 1;
			c2 = 10;
		}

		const tbodies = this.#getContainers();
		const visibleCols = this.#getVisibleColSet();

		// 보이는 행 목록을 한 번만 수집
		const rowEntries = [];
		for (let b = 0; b < tbodies.length; b++) {
			const trs = tbodies[b].trs || tbodies[b].rows;
			for (let i = 0; i < trs.length; i++) {
				const tr = trs[i];
				if (tr.classList.contains("hidden")) continue;
				const matrixRow = parseInt(tr.dataset.matrixRow, 10);
				if (isNaN(matrixRow) || matrixRow < 0) continue;
				rowEntries.push({ tr, matrixRow });
			}
		}

		let expanded = true;
		let loopCount = 0;

		while (expanded && loopCount < 5) {
			expanded = false;
			loopCount++;

			const { r1: supR1, r2: supR2 } = this.#expandSuppressRange(r1, r2, c1, c2);
			if (supR1 !== r1 || supR2 !== r2) {
				r1 = supR1;
				r2 = supR2;
				expanded = true;
			}

			for (let r = 0; r < rowEntries.length; r++) {
				const { tr, matrixRow } = rowEntries[r];
				// 행 범위보다 훨씬 아래에 있는 행은 건너뜀 (단, rowSpan이 위쪽에서 내려올 수 있으므로 matrixRow > r2만 스킵)
				if (matrixRow > r2) continue;

				const cells = tr.cells;
				for (let c = 0; c < cells.length; c++) {
					const cell = cells[c];
					if (cell.style.display === 'none') continue;

					const col = parseInt(cell.dataset.col, 10);
					if (isNaN(col)) continue;
					if (visibleCols.size > 0 && !visibleCols.has(col)) continue;

					const rowSpan = cell.hasAttribute('suppress') ? 1 : (cell.rowSpan || 1);
					const colSpan = cell.colSpan || 1;

					const cellEndRow = matrixRow + rowSpan - 1;
					if (cellEndRow < r1) continue;

					const cellEndCol = col + colSpan - 1;
					if (cellEndCol < c1 || col > c2) continue;

					const nsR = Math.min(r1, matrixRow);
					const neR = Math.max(r2, cellEndRow);
					const nsC = Math.min(c1, col);
					const neC = Math.max(c2, cellEndCol);

					if (nsR !== r1 || neR !== r2 || nsC !== c1 || neC !== c2) {
						r1 = nsR; r2 = neR; c1 = nsC; c2 = neC;
						expanded = true;
					}
				}
			}
		}

		const sanitize = (val) => (!Number.isFinite(val) ? -1 : val);

		this.#range = {
			startRow: sanitize(r1),
			startCol: sanitize(c1),
			endRow: sanitize(r2),
			endCol: sanitize(c2)
		};

		this.render();
	}

	#clearSelectedClasses() {
		if (this.#selectedEls.size === 0) return;
		for (const el of this.#selectedEls) {
			el.classList.remove('selected', 'selected-top', 'selected-bottom', 'selected-left', 'selected-right');
		}
		this.#selectedEls.clear();
	}

	clear = () => {
		this.#range = { startRow: -1, startCol: -1, endRow: -1, endCol: -1 };
		this.#suppressColsCache = null;
		this.#clearSelectedClasses();
	};

	get minRow() {
		return this.#range.startRow;
	};
	get maxRow() {
		return this.#range.endRow;
	};
	get minCol() {
		return this.#range.startCol;
	};
	get maxCol() {
		return this.#range.endCol;
	};

	refresh = () => {
		this.render();
	}

	render = () => {
		const { startRow, startCol, endRow, endCol } = this.#range;

		this.#clearSelectedClasses();

		if (startRow < 0 || startCol < 0) return;

		const tbodies = this.#getContainers();

		for (let b = 0; b < tbodies.length; b++) {
			const trs = tbodies[b].trs || tbodies[b].rows;

			for (let r = 0; r < trs.length; r++) {
				const tr = trs[r];
				if (tr.classList.contains("hidden")) continue;

				const matrixRow = parseInt(tr.dataset.matrixRow, 10);
				if (isNaN(matrixRow) || matrixRow < 0) continue;
				if (matrixRow > endRow) continue;

				if (matrixRow >= startRow && matrixRow <= endRow) {
					tr.classList.add('selected');
					this.#selectedEls.add(tr);
				}

				const cells = tr.cells;
				for (let c = 0; c < cells.length; c++) {
					const cell = cells[c];
					if (cell.style.display === 'none') continue;

					const col = parseInt(cell.dataset.col, 10);
					if (isNaN(col)) continue;

					const rowSpan = cell.rowSpan || 1;
					const cellEndRow = matrixRow + rowSpan - 1;
					if (cellEndRow < startRow) continue;

					const colSpan = cell.colSpan || 1;
					const cellEndCol = col + colSpan - 1;
					if (cellEndCol < startCol || col > endCol) continue;

					cell.classList.add('selected');
					if (matrixRow <= startRow) cell.classList.add('selected-top');
					if (cellEndRow >= endRow) cell.classList.add('selected-bottom');
					if (col <= startCol) cell.classList.add('selected-left');
					if (cellEndCol >= endCol) cell.classList.add('selected-right');

					this.#selectedEls.add(cell);
				}
			}
		}
	}

	#lastMatrixRow;
	#lastCol;
	#startRow;
	#startCol;

	#getCellFromPoint = (clientX, clientY) => {
		const root = this.#sheet.getRootNode();
		if (root && typeof root.elementsFromPoint === 'function') {
			const elements = root.elementsFromPoint(clientX, clientY);
			for (let i = 0; i < elements.length; i++) {
				const c = elements[i].closest('td, th');
				if (c && this.#sheet.contains(c) && c.dataset.row !== undefined) {
					return c;
				}
			}
		}
		return null;
	};

	#onMouseMove = (moveEvent) => {
		const targetCell = this.#getCellFromPoint(moveEvent.clientX, moveEvent.clientY);
		if (!targetCell) return;
		if (targetCell.dataset.row === undefined || targetCell.dataset.col === undefined) return;

		const targetTr = targetCell.closest('tr');
		const { matrixRow: endRow } = this.#getMatrixRow(targetTr);
		const endCol = parseInt(targetCell.dataset.col, 10);

		if (endRow < 0) return;
		if (this.#lastMatrixRow === endRow && this.#lastCol === endCol) return;

		this.#lastMatrixRow = endRow;
		this.#lastCol = endCol;

		this.setRange(this.#startRow, this.#startCol, endRow, endCol);
	};

	#onMouseUp = () => {
		document.removeEventListener('mousemove', this.#onMouseMove);
		this.#sheet.style.userSelect = '';
		this.#sheet.style.webkitUserSelect = '';
	};

	#initEvents() {
		const mainZone = this.#sheet.querySelector('.ng-sheet-body');
		if (!mainZone) {
			return;
		}

		document.addEventListener('mouseup', this.#onMouseUp);

		mainZone.addEventListener('mousedown', (e) => {
			if (e.button !== 0) return;

			const cell = e.target.closest('td, th');
			if (!cell) return;
			if (cell.dataset.row === undefined || cell.dataset.col === undefined) return;

			this.#sheet.style.userSelect = 'none';
			this.#sheet.style.webkitUserSelect = 'none';

			const tr = cell.closest('tr');
			const { matrixRow: startRow } = this.#getMatrixRow(tr);
			const startCol = parseInt(cell.dataset.col, 10);

			this.#startRow = startRow;
			this.#startCol = startCol;

			if (startRow < 0) {
				this.#sheet.style.userSelect = '';
				this.#sheet.style.webkitUserSelect = '';
				return;
			}

			this.setFocus(startRow, startCol);
			this.setRange(startRow, startCol, startRow, startCol);

			this.#lastMatrixRow = startRow;
			this.#lastCol = startCol;

			document.addEventListener('mousemove', this.#onMouseMove);
		});
	}
}