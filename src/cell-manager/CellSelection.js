import { trace } from "@nopeer";

export class CellSelection {
	#sheet;
	#host;
	#range = { startRow: -1, startCol: -1, endRow: -1, endCol: -1 };
	#suppressColsCache = null;

	constructor(sheet) {
		this.#sheet = sheet;
		this.#host = sheet.getRootNode().host;

		this.#initEvents();
	}

	get range() {
		return this.#range;
	}

	#getMatrixRow(tr) {
		if (!tr) return { dataRow: -1, subRowIndex: -1, matrixRow: -1 };

		const dataRow = parseInt(tr.dataset.index, 10);
		if (isNaN(dataRow)) return { dataRow: -1, subRowIndex: -1, matrixRow: -1 };

		const tbody = tr.closest('tbody');
		const trs = Array.from(tbody.querySelectorAll('tr'));

		const sameGroupTrs = trs.filter(t => parseInt(t.dataset.index, 10) === dataRow);
		const subRowIndex = sameGroupTrs.indexOf(tr);

		const matrixRow = parseInt(tr.dataset.matrixRow, 10);

		return { dataRow, subRowIndex, matrixRow };
	}

	#getSuppressCols() {
		if (this.#suppressColsCache) return this.#suppressColsCache;

		const templateLen = this.#sheet.template?.length || 1;
		const cols = [];

		this.#sheet.querySelectorAll('tbody tr td[suppress], tbody tr th[suppress]').forEach(cell => {
			const col = parseInt(cell.dataset.col, 10);
			const level = parseInt(cell.getAttribute('suppress'), 10);
			const tr = cell.closest('tr');
			if (!tr || tr.hasAttribute('group-by')) return;

			const absMatrixRow = parseInt(tr.dataset.matrixRow ?? 0, 10);
			if (isNaN(col) || isNaN(level) || isNaN(absMatrixRow)) return;

			const subRow = absMatrixRow % templateLen;

			if (!cols.some(s => s.col === col && s.subRow === subRow)) {
				cols.push({
					col,
					level,
					bind: cell.dataset.bind,
					expr: cell.dataset.expr,
					subRow
				});
			}
		});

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
				if (item.type === 'group') return null; // 그룹 행 경계에서는 병합 중단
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
				const idx = host.fields?.get?.()?.indexOf(colInfo.bind) ?? -1;
				return idx >= 0 ? record.v[idx] : record[colInfo.bind];
			}
			return record[colInfo.bind];
		};

		const isSameGroup = (rowA, rowB, targetLevel, targetSubRow) => {
			const recA = getDataRecord(rowA);
			const recB = getDataRecord(rowB);
			if (!recA || !recB) return false;

			for (const s of suppressCols) {
				if (s.subRow !== targetSubRow) continue;
				if (s.level > targetLevel) break;
				if (getVal(recA, rowA, s) != getVal(recB, rowB, s)) return false;
			}
			return true;
		};

		let nextR1 = r1;
		let nextR2 = r2;

		for (const s of suppressCols) {
			if (s.col < c1 || s.col > c2) continue;

			const firstDataRow = Math.floor(nextR1 / templateLen);
			const lastDataRow = Math.floor(nextR2 / templateLen);

			// 선택된 행 범위(nextR1 ~ nextR2) 안에 이 suppress 셀의 subRow가 실제로 포함되는지 확인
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

			// 위로 확장 (가상 스크롤 밖 데이터까지 탐색)
			while (startDataRow > 0 && isSameGroup(startDataRow, startDataRow - 1, s.level, s.subRow)) {
				startDataRow--;
			}

			// 아래로 확장 (가상 스크롤 밖 데이터까지 탐색)
			while (endDataRow < totalDataCount - 1 && isSameGroup(endDataRow, endDataRow + 1, s.level, s.subRow)) {
				endDataRow++;
			}

			nextR1 = Math.min(nextR1, (startDataRow * templateLen) + s.subRow);
			nextR2 = Math.max(nextR2, (endDataRow * templateLen) + s.subRow);
		}

		return { r1: nextR1, r2: nextR2 };
	}

	setFocus(matrixRow, col) {
		this.#sheet.querySelectorAll(`tr.selected-start`).forEach($tr => {
			$tr.classList.remove("selected-start");
			$tr.querySelectorAll(`td.selected-start`).forEach($td => {
				$td.classList.remove("selected-start");
			});
		});

		const $td = this.#sheet.querySelector(`.ng-sheet-body-content tr[data-matrix-row="${matrixRow}"] td[data-col="${col}"]`);
		if (!$td) return;

		$td.classList.add("selected-start");
		$td.closest('tr')?.classList.add("selected-start");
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

		const containers = this.#sheet.querySelectorAll('.ng-container-left, .ng-container-body, .ng-container-right');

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

			containers.forEach(container => {
				const visibleTrs = Array.from(container.querySelectorAll('tbody tr')).filter(tr => {
					return tr.style.display !== 'none';
				});

				visibleTrs.forEach(tr => {
					const { matrixRow } = this.#getMatrixRow(tr);
					if (matrixRow < 0) return;

					tr.querySelectorAll('td, th').forEach(cell => {
						if (cell.style.display === 'none') return;

						const col = parseInt(cell.dataset.col, 10);
						if (isNaN(col)) return;

						const colEl = this.#sheet.querySelector(`col[data-col="${col}"]`);
						if (colEl && colEl.style.display !== 'none') {
							const rowSpan = cell.hasAttribute('suppress') ? 1 : parseInt(cell.rowSpan || 1, 10);
							const colSpan = parseInt(cell.colSpan || 1, 10);

							const cellEndRow = matrixRow + rowSpan - 1;
							const cellEndCol = col + colSpan - 1;

							const isIntersecting = cellEndRow >= r1 && matrixRow <= r2 && cellEndCol >= c1 && col <= c2;

							if (isIntersecting) {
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
					});
				});
			});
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

	clear = () => {
		this.#range = { startRow: -1, startCol: -1, endRow: -1, endCol: -1 };
		this.#suppressColsCache = null;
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

		const containers = this.#sheet.querySelectorAll(
			'.ng-container-left, .ng-container-body, .ng-container-right'
		);

		containers.forEach(container => {
			container.querySelectorAll('.selected, .selected-top, .selected-bottom, .selected-left, .selected-right, .selected-start').forEach(el => {
				el.classList.remove('selected', 'selected-top', 'selected-bottom', 'selected-left', 'selected-right', 'selected-start');
			});

			container.querySelectorAll('tr.selected-start').forEach(tr => {
				tr.classList.remove('selected-start');
			});
		});

		if (startRow < 0 || startCol < 0) return;

		containers.forEach((container) => {
			const visibleTrs = Array.from(container.querySelectorAll('tbody tr')).filter(tr => {
				return tr.style.display !== 'none';
			});

			visibleTrs.forEach(tr => {
				const { matrixRow } = this.#getMatrixRow(tr);
				if (matrixRow < 0) return;

				if (matrixRow >= startRow && matrixRow <= endRow) {
					container.querySelectorAll(`tbody tr[data-index="${tr.dataset.index}"]`).forEach(tr => {
						tr.classList.add('selected');
					});
				}

				tr.querySelectorAll('td, th').forEach(cell => {
					if (cell.style.display === 'none') return;

					const col = parseInt(cell.dataset.col, 10);
					if (isNaN(col)) return;

					const rowSpan = parseInt(cell.rowSpan || 1, 10);
					const colSpan = parseInt(cell.colSpan || 1, 10);

					const cellEndRow = matrixRow + rowSpan - 1;
					const cellEndCol = col + colSpan - 1;

					const isSelected = cellEndRow >= startRow && matrixRow <= endRow && cellEndCol >= startCol && col <= endCol;
					if (!isSelected) return;

					cell.classList.add('selected');

					if (matrixRow <= startRow) cell.classList.add('selected-top');
					if (cellEndRow >= endRow) cell.classList.add('selected-bottom');
					if (col <= startCol) cell.classList.add('selected-left');
					if (cellEndCol >= endCol) cell.classList.add('selected-right');
				});
			});
		});
	}

	#lastMatrixRow;
	#lastCol;
	#startRow;
	#startCol;

	#getCellFromPoint = (clientX, clientY) => {
		const root = this.#sheet.getRootNode();
		if (root && typeof root.elementsFromPoint === 'function') {
			const elements = root.elementsFromPoint(clientX, clientY);
			for (const el of elements) {
				const c = el.closest('td, th');
				if (c && this.#sheet.contains(c) && c.dataset.row !== undefined) {
					return c;
				}
			}
		}

		const allCells = this.#sheet.querySelectorAll('.ng-sheet-body-content tbody tr td, .ng-sheet-body-content tbody tr:not(.nodata) th');
		for (const c of allCells) {
			const rect = c.getBoundingClientRect();
			if (
				clientX >= rect.left &&
				clientX <= rect.right &&
				clientY >= rect.top &&
				clientY <= rect.bottom
			) {
				return c;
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