import { trace } from "@nopeer";

export class CellNavigation {
	#sheet;
	#host;

	#currentCell = null;
	#currentTr = null;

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

		if (!cell || this.#isHiddenCell(cell)) {
			//trace.log(cell);
		}

		this.#currentCell = cell;
		cell.focus({ preventScroll: true });

		this.#currentTr = cell.closest("tr");
		const matrixRow = parseInt(this.#currentTr.dataset.matrixRow, 10);

		this.#sheet.selection.setFocus(matrixRow, this.#currentCell.dataset.col);
	}


	#moveCellH = (e, cell) => {

		if (!cell) return;

		switch (e.code) {
			case "Tab":
				if (e.shiftKey) {
					if (!this.#isCellLeftVisible(cell)) {
						cell.scrollIntoView({ inline: 'nearest', block: 'nearest' });
					}
				} else {
					if (!this.#isCellRightVisible(cell)) {
						cell.scrollIntoView({ inline: 'nearest', block: 'nearest' });
					}
				}
				break;
			case "ArrowRight":
				if (!this.#isCellRightVisible(cell) || !this.#isCellLeftVisible(cell)) {
					cell.scrollIntoView({ inline: 'nearest', block: 'nearest' });
				}
				break;
			case "ArrowLeft":
				if (!this.#isCellLeftVisible(cell)) {
					cell.scrollIntoView({ inline: 'nearest', block: 'nearest' });
				}
				break;
		}

		this.currentCell = cell;
		this.#sheet.selection.setRange(this.#currentTr.dataset.matrixRow, cell.dataset.col, this.#currentTr.dataset.matrixRow, cell.dataset.col);
	};

	#moveCellV = (e, cell) => {

		const isUp = e.code === "ArrowUp" || (e.code === "Enter" && e.shiftKey);

		// 1. 만약 다음 이동할 셀이 이미 DOM에 존재한다면
		if (cell) {
			let isVisible = false;
			if (isUp) {
				if (this.#isCellAboveVisible(cell)) isVisible = true;
			}
			else {
				if (this.#isCellBelowVisible(cell)) isVisible = true;
			}

			/**
			switch (e.code) {
				case "Enter":
				case "ArrowDown":
					if (this.#isCellBelowVisible(cell)) isVisible = true;
					break;
				case "ArrowUp":
					if (this.#isCellAboveVisible(cell)) isVisible = true;
					break;
			} */

			if (isVisible) {
				this.currentCell = cell;
				this.#sheet.selection.setRange(this.#currentTr.dataset.matrixRow, cell.dataset.col, this.#currentTr.dataset.matrixRow, cell.dataset.col);
				return;
			}
		}

		const bodyViewport = this.#sheet.querySelector('.ng-sheet-body');
		if (!bodyViewport) return;

		const targetCell = cell || this.#currentCell;
		if (!targetCell) return;

		const viewportRect = bodyViewport.getBoundingClientRect();
		const cellRect = targetCell.getBoundingClientRect();
		const theadHeight = bodyViewport.querySelector('thead')?.offsetHeight || 0;


		let delta = 0;
		let targetMatrixRow;

		const curRow = parseInt(this.#currentTr.dataset.matrixRow, 10);
		const curSpan = parseInt(this.#currentCell.rowSpan, 10) || 1;

		const $currentTd = this.currentCell.closest('td');

		if ($currentTd?.hasAttribute('suppress')) {
			const rows = this.#sheet.view.getArray();
			const curIdx = parseInt(this.#currentTr.dataset.index, 10);
			const curSuppress = parseInt($currentTd.getAttribute('suppress'), 10);
			const templateLen = this.#sheet.template?.length || 1;
			const curSubRow = curRow % templateLen;
			const fields = this.#host?.fields?.get?.();

			const suppressCols = [];
			this.#sheet.querySelectorAll(`tbody tr[data-matrix-row="${curRow}"] td[suppress], tbody tr[data-matrix-row="${curRow}"] th[suppress]`).forEach(el => {
				const lvl = parseInt(el.getAttribute('suppress'), 10);
				if (!Number.isNaN(lvl) && lvl <= curSuppress) {
					const b = el.dataset.bind;
					const expr = el.dataset.expr;
					const fIdx = Array.isArray(fields) ? fields.indexOf(b) : -1;
					suppressCols.push({ lvl, bind: b, expr, fIdx });
				}
			});
			suppressCols.sort((a, b) => a.lvl - b.lvl);

			const isSameGroup = (idxA, idxB) => {
				const recA = rows[idxA];
				const recB = rows[idxB];
				if (!recA || !recB || suppressCols.length === 0) return false;

				for (const s of suppressCols) {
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
			const tfootHeight = this.#sheet.querySelector('.ng-container-body tfoot')?.offsetHeight || 0;
			const visibleHeight = bodyViewport.clientHeight - theadHeight - tfootHeight;

			let groupEndIdx = nextIdx;
			if (rows.length && suppressCols.length > 0) {
				while (groupEndIdx + 1 < rows.length && isSameGroup(nextIdx, groupEndIdx + 1)) {
					groupEndIdx++;
				}
			}

			//trace.log(curIdx, nextIdx, groupEndIdx);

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

			//trace.log(curIdx, nextIdx, groupEndIdx, targetMatrixRow);
		} else {
			if (isUp) {
				delta = (cellRect.bottom + cellRect.height) - (viewportRect.bottom);
			} else {
				delta = (cellRect.top - cellRect.height) - (viewportRect.top + theadHeight);
			}

			targetMatrixRow = parseInt(this.currentCell.closest("tr").dataset.matrixRow, 10);
		}

		//const targetMatrixRow = cell ? parseInt(cell.closest("tr")?.dataset.matrixRow, 10) : parseInt(this.#currentTr.dataset.matrixRow, 10);
		const targetCol = cell ? parseInt(cell.dataset.col, 10) : parseInt(this.#currentCell.dataset.col, 10);


		if (delta !== 0) {
			bodyViewport.scrollTop += delta;
		}

		setTimeout(() => {
			const $nextCell = this.#sheet.querySelector(`tbody.body tr[data-matrix-row="${targetMatrixRow}"] td[data-col="${targetCol}"]`);

			if ($nextCell) {
				//trace.log($nextCell);
				//$nextCell.dataset.direction = isUp ? 'up' : 'down';

				this.currentCell = $nextCell;
				this.#sheet.selection.setRange(targetMatrixRow, $nextCell.dataset.col, targetMatrixRow, $nextCell.dataset.col);
			}
		}, $currentTd?.hasAttribute('suppress') ? 50 : 0);
	}

	moveCell = (e) => {

		if (e.target.tagName === "INPUT") {
			if (["text"].includes(e.target.type)) {
				if (["ArrowLeft","ArrowRight","Home","End"].includes(e.code)) {
					return;
				}
			}

			if (["date","datetime-local","time","week","month"].includes(e.target.type)) {
				return;
			}
		}

		if (!this.#currentCell || !this.#currentTr) {
			trace.log(this.#currentCell, this.#currentTr)
			return;
		}

		let nextCell;
		switch (e.code) {
			case "Tab":
				nextCell = e.shiftKey ? this.#getPreviousCell() : this.#getNextCell();
				break;
			case "ArrowRight":
				nextCell = this.#getNextCell();
				break;
			case "ArrowLeft":
				nextCell = this.#getPreviousCell();
				break;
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

		e.preventDefault();

		if (["ArrowLeft","ArrowRight","Tab"].includes(e.code)) {
			this.#moveCellH(e, nextCell);
		}
		else if (["Enter","ArrowUp","ArrowDown"].includes(e.code)) {
			this.#moveCellV(e, nextCell);
		}
	}

	#getNextCell = () => {
		const col = parseInt(this.#currentCell.dataset.col, 10);
		const colSpan = parseInt(this.#currentCell.colSpan, 10) || 1;
		const dataIndex = parseInt(this.#currentTr.dataset.index, 10);
		const matrixRow = parseInt(this.#currentTr.dataset.matrixRow, 10);

		const nextCol = col + colSpan;

		let nextCell = this.#sheet.querySelector(`tbody tr[data-matrix-row="${matrixRow}"] td[data-col="${nextCol}"]`);
		if (!nextCell) {
			nextCell = this.#sheet.querySelector(`tbody tr[data-index="${dataIndex}"] td[data-col="${nextCol}"]`);
		}

		return nextCell;
	}

	#getPreviousCell = () => {

		const col = parseInt(this.#currentCell.dataset.col, 10);
		const dataIndex = parseInt(this.#currentTr.dataset.index, 10);
		const matrixRow = parseInt(this.#currentTr.dataset.matrixRow, 10);

		let nextCell;
		for (let i = col - 1; i >= 0; i--) {
			nextCell = this.#sheet.querySelector(`tbody tr[data-matrix-row="${matrixRow}"] td[data-col="${i}"]`);
			if (!nextCell) {
				nextCell = this.#sheet.querySelector(`tbody tr[data-index="${dataIndex}"] td[data-col="${i}"]`);
			}

			if (nextCell) break;
		}

		return nextCell;
	}

	#isHiddenCell = (cell) => {
		return !cell || cell.style.display === 'none' || cell.classList.contains('hidden');
	}

	#findCell = (matrixRow, col, direction = null, maxSteps = 100) => {
		if (direction) {
			const viewItems = this.#sheet.view.getArray() || [];
			const curVirtualIdx = parseInt(this.#currentTr?.dataset.virtualIndex, 10);
			const isUp = direction === 'up';

			// 1. 전체 가상 데이터 기준 마지막/첫 행이면 무조건 정지
			if (!Number.isNaN(curVirtualIdx)) {
				if (!isUp && curVirtualIdx >= viewItems.length - 1) return null;
				if (isUp && curVirtualIdx <= 0) return null;
			}

			const visibleTrs = Array.from(
				this.#sheet.querySelectorAll('.ng-container-body tbody.body tr')
			).filter(tr => tr.style.display !== 'none' && tr.dataset.matrixRow && tr.dataset.matrixRow !== 'null');

			const curMatrixRow = parseInt(this.#currentTr.dataset.matrixRow, 10);
			const curIdx = visibleTrs.findIndex(tr => parseInt(tr.dataset.matrixRow, 10) === curMatrixRow);
			if (curIdx === -1) return null;

			const step = isUp ? -1 : 1;

			// 2. DOM 풀 끝단인데 뷰포트 스크롤도 바닥/천장이면 정지
			const bodyViewport = this.#sheet.querySelector('.ng-sheet-body');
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
		let targetCell = $tr.querySelector(`td[data-col="${col}"]`);
		if (!targetCell) {
			$tr.querySelectorAll('td').forEach($cell => {
				const cellCol = parseInt($cell.dataset.col, 10);
				const colSpan = parseInt($cell.colSpan, 10) || 1;
				if (col >= cellCol && col < cellCol + colSpan) {
					targetCell = $cell;
				}
			});
		}

		if (!targetCell && !Number.isNaN(dataIndex)) {
			targetCell = this.#sheet.querySelector(`tbody tr[data-index="${dataIndex}"] td[data-col="${col}"]`);
			if (!targetCell) {
				this.#sheet.querySelectorAll(`tbody tr[data-index="${dataIndex}"] td`).forEach($cell => {
					const cellCol = parseInt($cell.dataset.col, 10);
					const colSpan = parseInt($cell.colSpan, 10) || 1;
					if (col >= cellCol && col < cellCol + colSpan) {
						targetCell = $cell;
					}
				});
			}
		}

		return targetCell;
	}

	#getUpCell = () => {
		const col = parseInt(this.#currentCell.dataset.col, 10);
		const matrixRow = parseInt(this.#currentTr.dataset.matrixRow, 10);

		return this.#findCell(matrixRow - 1, col, "up");
	}

	#getDownCell = () => {
		const col = parseInt(this.#currentCell.dataset.col, 10);
		const matrixRow = parseInt(this.#currentTr.dataset.matrixRow, 10);
		const rowSpan = parseInt(this.#currentCell.rowSpan, 10) || 1;

		return this.#findCell(matrixRow + rowSpan, col, "down");
	}

	// 1. 위쪽 잘림 체크 (기준: bodyViewport)
	#isCellAboveVisible = (cell) => {
		const bodyViewport = this.#sheet.querySelector('.ng-sheet-body');
		if (!bodyViewport || !cell) return true;

		const cellRect = cell.getBoundingClientRect();
		const viewportRect = bodyViewport.getBoundingClientRect();
		const theadHeight = bodyViewport.querySelector('thead')?.offsetHeight || 0;

		return cellRect.top >= (viewportRect.top + theadHeight);
	}

	#isCellBelowVisible = (cell) => {
		const bodyViewport = this.#sheet.querySelector('.ng-sheet-body');
		if (!bodyViewport || !cell) return true;

		const cellRect = cell.getBoundingClientRect();
		const viewportRect = bodyViewport.getBoundingClientRect();
		const tfootHeight = this.#sheet.querySelector('.ng-container-body tfoot')?.offsetHeight || 0;
		return cellRect.bottom <= (viewportRect.bottom - tfootHeight);
	}

	#isCellLeftVisible = (cell) => {
		const bodyViewport2 = this.#sheet.querySelector('.ng-container-body'); // 또는 좌우 스크롤을 담당하는 뷰포트
		if (!bodyViewport2 || !cell) return true;

		const cellRect = cell.getBoundingClientRect();
		const viewportRect = bodyViewport2.getBoundingClientRect();

		return cellRect.left >= viewportRect.left;
	}

	#isCellRightVisible = (cell) => {
		const bodyViewport2 = this.#sheet.querySelector('.ng-container-body');
		if (!bodyViewport2 || !cell) return true;

		const cellRect = cell.getBoundingClientRect();
		const viewportRect = bodyViewport2.getBoundingClientRect();

		return cellRect.right <= viewportRect.right;
	}

	#isCellVisible = (cell) => {
		return this.#isCellAboveVisible(cell) &&
			this.#isCellBelowVisible(cell) &&
			this.#isCellLeftVisible(cell) &&
			this.#isCellRightVisible(cell);
	}

	#getVisibleRowCount = () => {
		const bodyViewport = this.#sheet.querySelector('.ng-sheet-body');
		const viewportHeight = bodyViewport.clientHeight - (bodyViewport.querySelector('thead')?.offsetHeight || 0);
		const rowHeight = this.#sheet.rowManager.getRowHeight();

		// 뷰포트 높이에 들어오는 행 개수 계산 (소수점 버림)
		return Math.max(1, Math.floor(viewportHeight / rowHeight));
	}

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

			//trace.log(cell);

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
				} else if (["Space"].includes(e.code)) {
					if (!["INPUT", "TEXTAREA"].includes(e.target.tagName.toUpperCase())) {
						e.preventDefault();
					}
				}
			}
		});
	}
}