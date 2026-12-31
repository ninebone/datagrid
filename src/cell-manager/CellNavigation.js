import { trace } from "@nopeer";

export class CellNavigation {
	#sheet;
	#host;

	#currentCell = null;
	#currentTr = null;

	#isMovingV = false;

	constructor(sheet) {
		this.#sheet = sheet;
		this.#host = sheet.getRootNode().host;

		this.#initEvents();
	}

	get currentCell() {
		return this.#currentCell;
	}

	set currentCell(cell) {
		if (!cell) return;

		if (this.#isHiddenCell(cell)) {
			//trace.log(cell);
		}

		this.#currentCell = cell;
		cell.focus({ preventScroll: true });

		this.#currentTr = cell.closest("tr");
		const matrixRow = parseInt(this.#currentTr.dataset.matrixRow, 10);

		this.#sheet.selection.setFocus(matrixRow, this.#currentCell.dataset.col);
	}

	#getBodyViewport() {
		return this.#sheet.querySelector('.ng-sheet-body');
	}

	#getHViewport() {
		return this.#sheet.querySelector('.ng-container-body');
	}

	#getBodyTrs() {
		const cached = this.#sheet.elements?.body?.tbody?.body?.trs;
		if (cached && cached.length > 0) {
			return cached;
		}
		return this.#sheet.querySelectorAll('.ng-container-body tbody.body tr');
	}

	// CellNavigation.js 내부 헬퍼 추가
	#getOrderedVisibleCols = () => {
		const table = this.#sheet.sourceTable;
		if (!table) return [];

		const left = [];
		const body = [];
		const right = [];

		const cols = table.querySelectorAll('colgroup col');
		for (let i = 0; i < cols.length; i++) {
			const col = cols[i];
			if (col.style.display === 'none' || col.hidden) continue;

			const dataCol = parseInt(col.dataset.col, 10);
			const index = Number.isInteger(dataCol) && dataCol >= 0 ? dataCol : i;
			const fixed = col.getAttribute('fixed');

			if (fixed === 'left') left.push({ index, fixed: 'left' });
			else if (fixed === 'right') right.push({ index, fixed: 'right' });
			else body.push({ index, fixed: null });
		}

		return [...left, ...body, ...right];
	};

	#ensureColumnVisible = (targetCol) => {
		const virtualizer = this.#sheet.columnVirtualizer;
		const hViewport = this.#getHViewport();
		if (!virtualizer || !hViewport) return;

		const metrics = virtualizer.getColumnMetrics(targetCol);
		// fixed(left/right) 컬럼이면 스크롤 건드리지 않음
		if (!metrics) return;

		const viewLeft = hViewport.scrollLeft;
		const viewRight = viewLeft + hViewport.clientWidth;

		let nextScrollLeft = viewLeft;

		if (metrics.left < viewLeft) {
			nextScrollLeft = metrics.left;
		} else if (metrics.right > viewRight) {
			nextScrollLeft = metrics.right - hViewport.clientWidth;
		}

		if (nextScrollLeft !== viewLeft) {
			hViewport.scrollLeft = Math.max(0, nextScrollLeft);
			// rAF/scroll 이벤트 기다리지 않고 즉시 동기화
			this.#sheet.syncHorizontalVirtualization?.();
		}
	};

	#queryCellByMatrixRowAndCol = (matrixRow, col, dataIndex, targetFixed = null) => {
		const roots =
			targetFixed === 'left'
				? [this.#sheet.querySelector('.ng-container-left'), this.#sheet]
				: targetFixed === 'right'
					? [this.#sheet.querySelector('.ng-container-right'), this.#sheet]
					: [this.#sheet];

		for (const root of roots) {
			if (!root) continue;

			// 1. 정확 일치
			let cell = root.querySelector(
				`tbody tr[data-matrix-row="${matrixRow}"] td[data-col="${col}"]`
			);
			if (cell) return cell;

			// 2. group-by 등 colSpan 병합 셀 대응 (예: col 0, colSpan="2"가 col 1도 커버)
			const rowCells = root.querySelectorAll(
				`tbody tr[data-matrix-row="${matrixRow}"] td[data-col]`
			);
			for (const td of rowCells) {
				const c = parseInt(td.dataset.col, 10);
				const span = parseInt(td.colSpan, 10) || 1;
				if (!Number.isNaN(c) && col >= c && col < c + span) {
					return td;
				}
			}

			// 3. 같은 data-index 폴백
			if (!Number.isNaN(dataIndex)) {
				cell = root.querySelector(
					`tbody tr[data-index="${dataIndex}"] td[data-col="${col}"]`
				);
				if (cell) return cell;
			}
		}

		return null;
	};

	#moveCellHByDirection = (e, direction) => {
		const curCol = parseInt(this.#currentCell.dataset.col, 10);
		const colSpan = parseInt(this.#currentCell.colSpan, 10) || 1;
		const matrixRow = parseInt(this.#currentTr.dataset.matrixRow, 10);
		const dataIndex = parseInt(this.#currentTr.dataset.index, 10);

		const orderedCols = this.#getOrderedVisibleCols();
		if (orderedCols.length === 0) return;

		// #moveCellHByDirection 내부
		let targetCol = null;
		let targetFixed = null;

		if (direction === 'right') {
			const minNextCol = curCol + colSpan;
			const found = orderedCols.find(c => c.index >= minNextCol);
			if (found) {
				targetCol = found.index;
				targetFixed = found.fixed;
			}
		} else {
			for (let i = orderedCols.length - 1; i >= 0; i--) {
				if (orderedCols[i].index < curCol) {
					targetCol = orderedCols[i].index;
					targetFixed = orderedCols[i].fixed;
					break;
				}
			}
		}
		if (targetCol === null) return;

		this.#ensureColumnVisible(targetCol);
		const nextCell = this.#queryCellByMatrixRowAndCol(matrixRow, targetCol, dataIndex, targetFixed);
		if (!nextCell) return;

		// 3. 포커스 및 선택 영역 적용
		this.currentCell = nextCell;
		const nextMatrixRow = parseInt(this.#currentTr.dataset.matrixRow, 10);
		this.#sheet.selection.setRange(nextMatrixRow, targetCol, nextMatrixRow, targetCol);
	};


	#moveCellV = (e, cell) => {
		if (this.#isMovingV) return;

		const isUp = e.code === "ArrowUp" || (e.code === "Enter" && e.shiftKey);
		const bodyViewport = this.#getBodyViewport();
		if (!bodyViewport || !this.#currentCell || !this.#currentTr) return;

		const curRow = parseInt(this.#currentTr.dataset.matrixRow, 10);
		if (Number.isNaN(curRow)) return;

		const curVirtualIdx = parseInt(this.#currentTr.dataset.virtualIndex, 10);
		const targetVirtualIdx = Number.isNaN(curVirtualIdx)
			? null
			: (isUp ? curVirtualIdx - 1 : curVirtualIdx + 1);

		const targetCol = cell
			? parseInt(cell.dataset.col, 10)
			: parseInt(this.#currentCell.dataset.col, 10);

		const theadHeight = bodyViewport.querySelector('thead')?.offsetHeight || 0;
		const tfootHeight = this.#sheet.querySelector('.ng-container-body tfoot')?.offsetHeight || 0;

		// 1. 대상 셀이 이미 DOM에 있고 화면 안에 보이면 즉시 이동
		if (cell) {
			const cellRect = cell.getBoundingClientRect();
			const viewportRect = bodyViewport.getBoundingClientRect();

			const isVisible = isUp
				? cellRect.top >= (viewportRect.top + theadHeight)
				: cellRect.bottom <= (viewportRect.bottom - tfootHeight);

			if (isVisible) {
				this.currentCell = cell;
				const nextMatrixRow = parseInt(this.#currentTr.dataset.matrixRow, 10);
				if (!Number.isNaN(nextMatrixRow)) {
					this.#sheet.selection.setRange(
						nextMatrixRow,
						cell.dataset.col,
						nextMatrixRow,
						cell.dataset.col
					);
				}
				return;
			}
		}

		// 2. 스크롤이 필요한 경우 delta 및 targetMatrixRow 계산
		const anchorCell = cell || this.#currentCell;
		const viewportRect = bodyViewport.getBoundingClientRect();
		const cellRect = anchorCell.getBoundingClientRect();

		let delta = 0;
		let targetMatrixRow;

		const $currentTd = this.#currentCell.closest('td');

		if ($currentTd?.hasAttribute('suppress')) {
			const rows = this.#sheet.view.getArray() || [];
			const curIdx = parseInt(this.#currentTr.dataset.index, 10);
			const curSuppress = parseInt($currentTd.getAttribute('suppress'), 10);
			const templateLen = this.#sheet.template?.length || 1;
			const curSubRow = curRow % templateLen;

			const suppressCols = [];
			const trCells = this.#currentTr.cells;
			for (let i = 0; i < trCells.length; i++) {
				const el = trCells[i];
				if (!el.hasAttribute('suppress')) continue;
				const lvl = parseInt(el.getAttribute('suppress'), 10);
				if (!Number.isNaN(lvl) && lvl <= curSuppress) {
					const b = el.dataset.bind;
					const expr = el.dataset.expr;
					const fIdx = this.#host.fields?.indexOf(b) ?? -1;
					suppressCols.push({ lvl, bind: b, expr, fIdx });
				}
			}
			suppressCols.sort((a, b) => a.lvl - b.lvl);

			const isSameGroup = (idxA, idxB) => {
				const recA = rows[idxA];
				const recB = rows[idxB];
				if (!recA || !recB || suppressCols.length === 0) return false;

				for (let i = 0; i < suppressCols.length; i++) {
					const s = suppressCols[i];
					let valA, valB;
					if (s.expr && this.#host.exprEngine) {
						valA = this.#host.exprEngine.evaluate(s.expr, recA, idxA, null);
						valB = this.#host.exprEngine.evaluate(s.expr, recB, idxB, null);
					} else if (Array.isArray(recA.v) && s.fIdx >= 0) {
						valA = recA.v[s.fIdx];
						valB = recB.v[s.fIdx];
					} else {
						valA = recA[s.bind] ?? recA.record?.[s.bind];
						valB = recB[s.bind] ?? recB.record?.[s.bind];
					}
					if (valA != valB) return false;
				}
				return true;
			};

			let nextIdx = isUp ? curIdx - 1 : curIdx + 1;
			if (rows.length && suppressCols.length > 0) {
				if (!isUp) {
					nextIdx = curIdx + 1;
					while (nextIdx < rows.length && isSameGroup(curIdx, nextIdx)) nextIdx++;
				} else {
					nextIdx = curIdx - 1;
					if (nextIdx >= 0) {
						while (nextIdx > 0 && isSameGroup(nextIdx, nextIdx - 1)) nextIdx--;
					}
				}
			}

			if (nextIdx < 0 || nextIdx >= rows.length) return;

			const rowHeight = this.#sheet.rowManager?.getRowHeight?.() || this.#sheet.template?.height || 0;
			const visibleHeight = bodyViewport.clientHeight - theadHeight - tfootHeight;

			let groupEndIdx = nextIdx;
			if (rows.length && suppressCols.length > 0) {
				while (groupEndIdx + 1 < rows.length && isSameGroup(nextIdx, groupEndIdx + 1)) {
					groupEndIdx++;
				}
			}

			const groupHeight = (groupEndIdx - nextIdx + 1) * rowHeight;
			const targetTopPos = nextIdx * rowHeight;
			const targetBottomPos = (groupEndIdx + 1) * rowHeight;

			if (!isUp) {
				delta = targetTopPos - bodyViewport.scrollTop;
			} else if (groupHeight >= visibleHeight) {
				delta = targetTopPos - bodyViewport.scrollTop;
			} else {
				delta = (targetBottomPos - visibleHeight) - bodyViewport.scrollTop;
			}

			targetMatrixRow = (nextIdx * templateLen) + curSubRow;
		} else {
			if (isUp) {
				delta = (cellRect.bottom + cellRect.height) - viewportRect.bottom;
			} else {
				delta = (cellRect.top - cellRect.height) - (viewportRect.top + theadHeight);
			}

			const nextTr = cell?.closest('tr');
			const parsedNextMatrixRow = nextTr ? parseInt(nextTr.dataset.matrixRow, 10) : NaN;
			targetMatrixRow = !Number.isNaN(parsedNextMatrixRow) ? parsedNextMatrixRow : curRow;
		}

		if (Number.isNaN(targetCol)) return;

		this.#isMovingV = true;

		if (delta !== 0) {
			const maxScrollTop = Math.max(0, bodyViewport.scrollHeight - bodyViewport.clientHeight);
			const nextScrollTop = Math.min(maxScrollTop, Math.max(0, bodyViewport.scrollTop + delta));
			bodyViewport.scrollTop = nextScrollTop;
		}

		const waitMs = $currentTd?.hasAttribute('suppress') ? 50 : 16;

		setTimeout(() => {
			requestAnimationFrame(() => {
				try {
					let $nextCell = null;

					// 1순위: group-by / 일반 행 모두 통일되는 virtualIndex 기준 조회
					if (targetVirtualIdx !== null) {
						const $targetTr = this.#sheet.querySelector(
							`tbody tr[data-virtual-index="${targetVirtualIdx}"]`
						);
						if ($targetTr && !$targetTr.classList.contains('hidden')) {
							const trMatrixRow = parseInt($targetTr.dataset.matrixRow, 10);
							if (!Number.isNaN(trMatrixRow)) {
								$nextCell = this.#getCellInRow($targetTr, trMatrixRow, targetVirtualIdx, targetCol);
							}
						}
					}

					// 2순위: matrixRow + colSpan 대응 폴백
					if (!$nextCell && !Number.isNaN(targetMatrixRow)) {
						$nextCell = this.#queryCellByMatrixRowAndCol(
							targetMatrixRow,
							targetCol,
							targetVirtualIdx ?? NaN,
							null
						);
					}

					if ($nextCell) {
						const nextTr = $nextCell.closest('tr');
						const nextMatrixRow = parseInt(nextTr?.dataset.matrixRow, 10);
						if (Number.isNaN(nextMatrixRow)) return;

						this.currentCell = $nextCell;
						this.#sheet.selection.setRange(
							nextMatrixRow,
							$nextCell.dataset.col,
							nextMatrixRow,
							$nextCell.dataset.col
						);
					}
				} finally {
					this.#isMovingV = false;
				}
			});
		}, waitMs);
	};

	moveCell = (e) => {
		if (e.target.tagName === "INPUT") {
			if (e.target.type === "text") {
				if (["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.code)) {
					return;
				}
			}

			if (["date", "datetime-local", "time", "week", "month"].includes(e.target.type)) {
				return;
			}
		}

		if (!this.#currentCell || !this.#currentTr) {
			trace.log(this.#currentCell, this.#currentTr);
			return;
		}

		// 가로 이동: 가상화 대응 논리 컬럼 이동 분기
		if (["ArrowLeft", "ArrowRight", "Tab"].includes(e.code)) {
			e.preventDefault();

			const direction =
				e.code === "ArrowLeft" || (e.code === "Tab" && e.shiftKey)
					? "left"
					: "right";

			this.#moveCellHByDirection(e, direction);
			return;
		}

		// 세로 이동
		if (["Enter", "ArrowUp", "ArrowDown"].includes(e.code)) {
			e.preventDefault();

			// 스크롤 중 DOM 풀이 재사용된 틈의 중복 진입 차단
			if (this.#isMovingV) return;

			let nextCell;
			switch (e.code) {
				case "Enter":
					nextCell = e.shiftKey ? this.#getUpCell() : this.#getDownCell();
					break;
				case "ArrowDown":
					nextCell = this.#getDownCell();
					break;
				case "ArrowUp":
					nextCell = this.#getUpCell();
					break;
			}

			this.#moveCellV(e, nextCell);
		}
	};

	#isHiddenCell = (cell) => {
		return !cell || cell.style.display === 'none' || cell.classList.contains('hidden');
	};

	#findCell = (matrixRow, col, direction = null, maxSteps = 100) => {
		if (direction) {
			const viewItems = this.#sheet.view.getArray() || [];
			const curVirtualIdx = parseInt(this.#currentTr?.dataset.virtualIndex, 10);
			const isUp = direction === 'up';

			if (!Number.isNaN(curVirtualIdx)) {
				if (!isUp && curVirtualIdx >= viewItems.length - 1) return null;
				if (isUp && curVirtualIdx <= 0) return null;
			}

			const allTrs = this.#getBodyTrs();
			const visibleTrs = [];
			for (let i = 0; i < allTrs.length; i++) {
				const tr = allTrs[i];
				if (!tr.classList.contains("hidden") && tr.dataset.matrixRow && tr.dataset.matrixRow !== 'null') {
					visibleTrs.push(tr);
				}
			}

			// 핵심: DOM 풀 순서가 아닌 실제 논리 행(virtualIndex -> matrixRow) 순으로 정렬
			visibleTrs.sort((a, b) => {
				const va = parseInt(a.dataset.virtualIndex, 10);
				const vb = parseInt(b.dataset.virtualIndex, 10);
				if (!Number.isNaN(va) && !Number.isNaN(vb) && va !== vb) {
					return va - vb;
				}
				return parseInt(a.dataset.matrixRow, 10) - parseInt(b.dataset.matrixRow, 10);
			});

			const curMatrixRow = parseInt(this.#currentTr.dataset.matrixRow, 10);
			let curIdx = -1;
			for (let i = 0; i < visibleTrs.length; i++) {
				if (parseInt(visibleTrs[i].dataset.matrixRow, 10) === curMatrixRow) {
					curIdx = i;
					break;
				}
			}
			if (curIdx === -1) return null;

			const step = isUp ? -1 : 1;

			const bodyViewport = this.#getBodyViewport();
			if (bodyViewport) {
				const maxScrollTop = Math.max(0, bodyViewport.scrollHeight - bodyViewport.clientHeight);
				if (!isUp && curIdx === visibleTrs.length - 1 && bodyViewport.scrollTop >= maxScrollTop - 1) {
					return null;
				}
				if (isUp && curIdx === 0 && bodyViewport.scrollTop <= 0) {
					return null;
				}
			}

			for (let i = curIdx + step; i >= 0 && i < visibleTrs.length; i += step) {
				const $tr = visibleTrs[i];
				const row = parseInt($tr.dataset.matrixRow, 10);
				const targetCell = this.#getCellInRow($tr, row, parseInt($tr.dataset.index, 10), col);

				if (targetCell && !this.#isHiddenCell(targetCell)) {
					return targetCell;
				}
			}
			return null;
		}

		if (matrixRow < 0) return null;
		const $tr = this.#sheet.querySelector(`tbody tr[data-matrix-row="${matrixRow}"]`);
		if (!$tr) return null;

		return this.#getCellInRow($tr, matrixRow, parseInt($tr.dataset.index, 10), col);
	};

	#getCellInRow = ($tr, row, dataIndex, col) => {
		// 1. $tr.cells 1회 순회로 정확 일치 & colSpan 범위 일치 동시에 판별 (조기 종료)
		const cells = $tr.cells;
		for (let i = 0; i < cells.length; i++) {
			const $cell = cells[i];
			if ($cell.tagName !== 'TD') continue;
			const cellCol = parseInt($cell.dataset.col, 10);
			if (cellCol === col) return $cell;

			const colSpan = $cell.colSpan || 1;
			if (colSpan > 1 && col >= cellCol && col < cellCol + colSpan) {
				return $cell;
			}
		}

		// 2. 멀티 로우(같은 data-index의 다른 tr) 폴백
		if (!Number.isNaN(dataIndex)) {
			const sameIndexTrs = this.#sheet.querySelectorAll(`tbody tr[data-index="${dataIndex}"]`);
			for (let t = 0; t < sameIndexTrs.length; t++) {
				const otherTr = sameIndexTrs[t];
				if (otherTr === $tr) continue;

				const otherCells = otherTr.cells;
				for (let i = 0; i < otherCells.length; i++) {
					const $cell = otherCells[i];
					if ($cell.tagName !== 'TD') continue;
					const cellCol = parseInt($cell.dataset.col, 10);
					if (cellCol === col) return $cell;

					const colSpan = $cell.colSpan || 1;
					if (colSpan > 1 && col >= cellCol && col < cellCol + colSpan) {
						return $cell;
					}
				}
			}
		}

		return null;
	};

	#getUpCell = () => {
		const col = parseInt(this.#currentCell.dataset.col, 10);
		const matrixRow = parseInt(this.#currentTr.dataset.matrixRow, 10);

		return this.#findCell(matrixRow - 1, col, "up");
	};

	#getDownCell = () => {
		const col = parseInt(this.#currentCell.dataset.col, 10);
		const matrixRow = parseInt(this.#currentTr.dataset.matrixRow, 10);
		const rowSpan = parseInt(this.#currentCell.rowSpan, 10) || 1;

		return this.#findCell(matrixRow + rowSpan, col, "down");
	};


	#initEvents() {
		this.#sheet.addEventListener('mousedown', (e) => {
			if (e.button !== 0) return;
			const cell = e.target.closest('td, th');
			if (!cell) return;
			if (cell.dataset.index === undefined || cell.dataset.col === undefined) return;

			if (cell.querySelector("cell-row-indicator")) {
				this.#sheet.row.focus(cell.dataset.index);
			} else {
				this.currentCell = cell;
			}
		});

		this.#sheet.addEventListener('keydown', (e) => {
			const cell = e.target.closest('td,th');

			if (!cell || !this.#sheet.contains(cell)) {
				trace.log(cell);
				return;
			}

			if (this.#host.tagName === 'NINE-TABLE-SIMPLE') {
				if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.code)) {
					this.moveCell(e);
				}
			} else {
				if (["Enter", "Tab", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.code)) {
					this.moveCell(e);
				} else if (e.code === "Space") {
					if (!["INPUT", "TEXTAREA"].includes(e.target.tagName.toUpperCase())) {
						e.preventDefault();
					}
				}
			}
		});
	}
}