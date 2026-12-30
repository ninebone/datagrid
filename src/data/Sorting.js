// ui/data/Sorting.js (또는 정렬 관련 소스)
import { trace } from "@nopeer";

export class Sorting {
	#sheet;
	#host;

	#columns = [];

	constructor(sheet) {
		this.#sheet = sheet;
		this.#host = sheet.getRootNode().host;

		setTimeout(() => {
			this.#initEvents();
		}, 300);
	}

	#initEvents() {

		this.#sheet.querySelectorAll("thead").forEach($el => {

			$el.addEventListener('dblclick', (e) => {

				const $cell = e.target.closest('th, td');
				if (!$cell || $cell.classList.contains('resizable-edge')) return;

				if (["INPUT","CELL-CHECKBOX"].includes(e.target.tagName)) return;

				if (e.offsetX <= 2 || e.offsetX >= $cell.offsetWidth - 2) return;

				this.#host.loading = true;
				setTimeout(() => {
					try {
						this.#handleSort(e, $cell);
					} finally {
						this.#host.loading = false;
					}
				});
			});
		});
	}

	#handleSort(e, $cell) {
		const colIndex = $cell.dataset.col;
		const tr = $cell.closest('tr');
		const subRowIndex = tr ? tr.dataset.subrow || String(tr.sectionRowIndex) : '0';

		let colName = null;
		let exprVal = null;

		const $tbodyTrs = Array.from(this.#sheet.source.table.querySelectorAll('tbody tr:not([group-by])'));

		if ($tbodyTrs.length > 0) {
			let $targetTr = $tbodyTrs.find(t => String(t.sectionRowIndex) === subRowIndex || t.dataset.subrow === subRowIndex);

			if (!$targetTr) {
				$targetTr = $tbodyTrs[0];
			}

			const $td = $targetTr.querySelector(`[data-col="${colIndex}"]`);
			if ($td) {
				if ($td.dataset.bind) {
					colName = $td.dataset.bind;
				}

				const colType = this.#host.data.getColumnType ? this.#host.data.getColumnType(colName) : 'string';

				if (colType !== "number" && $td.dataset.expr) {
					exprVal = $td.dataset.expr;
				}
			}
		}

		if (!colName && !exprVal) return;

		const isAsc = $cell.classList.contains('asc');
		const isDesc = $cell.classList.contains('desc');

		if (!e.ctrlKey && !e.shiftKey) {
			this.#columns = [];
		}

		const existingColIndex = this.#columns.findIndex(
			m => (m.colIndex === colIndex && m.subRowIndex === subRowIndex) || m.colName === colName
		);

		const ruleData = {
			colIndex,
			subRowIndex,
			colname: colName || exprVal,
			colName: colName || exprVal,
			expr: exprVal, // 💡 expr 규칙 보관
			asc: true,
			"expr-func": exprVal ? (record, idx) => this.#host.exprEngine(exprVal, record, idx) : null
		};

		if (!isAsc && !isDesc) {
			if (existingColIndex >= 0) {
				this.#columns[existingColIndex].asc = true;
			} else {
				this.#columns.push({ ...ruleData, asc: true });
			}
		} else if (isAsc) {
			if (existingColIndex >= 0) {
				this.#columns[existingColIndex].asc = false;
			} else {
				this.#columns.push({ ...ruleData, asc: false });
			}
		} else {
			this.#columns = this.#columns.filter(
				m => !((m.colIndex === colIndex && m.subRowIndex === subRowIndex) || m.colName === colName)
			);
		}

		this.#applySorting($cell);
	}

	#applySorting($cell, invalidate = true) {
		//requestAnimationFrame(() => {

			const t0 = performance.now();
			this.#sheet.view.setSorting(this.#columns);
			const t1 = performance.now();

			this.#syncHeaderUI();
			this.#sheet.grouping.expand();
			const t2 = performance.now();

			/**
			console.log('[Sorting]', {
				rules: this.#columns.map(c => `${c.colName}:${c.asc ? 'asc' : 'desc'}:expr=${!!c.expr}`),
				setSorting: +(t1 - t0).toFixed(1) + 'ms',
				uiAndGroup: +(t2 - t1).toFixed(1) + 'ms',
				invalidate
			}); */

			if (invalidate) {
				requestAnimationFrame(() => {
					this.#sheet.invalidate();
				});
			}
		//});

		if (!$cell) return;

		requestAnimationFrame(() => {
			const cells = this.#sheet.querySelectorAll('tbody.body th, tbody.body td');

			cells.forEach($td => {
				$td.classList.remove('sorting-anim-asc', 'sorting-anim-desc', 'sorting-anim-none');
				if ($cell.classList.contains('asc')) {
					$td.classList.add('sorting-anim-asc');
				} else if ($cell.classList.contains('desc')) {
					$td.classList.add('sorting-anim-desc');
				} else {
					$td.classList.add('sorting-anim-none');
				}
			});

			requestAnimationFrame(() => {
				cells.forEach($td => {
					$td.classList.remove('sorting-anim-asc', 'sorting-anim-desc', 'sorting-anim-none');
				});
			});
		});
	}

	#syncHeaderUI() {
		this.#sheet.querySelectorAll('thead th, thead td').forEach(el => {
			el.classList.remove('asc', 'desc');
		});

		if (this.#columns.length === 0) {
			return;
		}

		this.#columns.forEach(colRule => {
			const { colIndex, subRowIndex, asc } = colRule;

			if (colIndex !== undefined) {
				let selector = `thead [data-col="${colIndex}"]`;
				if (subRowIndex !== undefined) {
					selector = `thead tr[data-subrow="${subRowIndex}"] [data-col="${colIndex}"]`;
				}

				const targetHeaderCells = this.#sheet.querySelectorAll(selector);
				targetHeaderCells.forEach($cell => {
					$cell.classList.add(asc ? 'asc' : 'desc');
				});
			}
		});
	}

	// 기존 #resolveColumnMeta 헬퍼 (헤더 더블클릭과 apply() 공용)
	#findColumnMeta = (colName, useExpr = true) => {
		const table = this.#sheet.source?.table;
		if (!table || !colName) return {};

		const $tbodyTrs = Array.from(table.querySelectorAll('tbody tr:not([group-by])'));
		for (const tr of $tbodyTrs) {
			const $td =
				tr.querySelector(`[data-bind="${colName}"]`) ||
				tr.querySelector(`[data-expr="${colName}"]`);
			if (!$td) continue;

			const colIndex = $td.dataset.col;
			const subRowIndex = tr.dataset.subrow || String(tr.sectionRowIndex);
			const exprVal = useExpr && $td.dataset.expr ? $td.dataset.expr : null;

			return { colIndex, subRowIndex, exprVal };
		}

		return { colIndex: undefined, subRowIndex: undefined, exprVal: null };
	}

	#normalizeDir(dir) {
		if (dir === true || dir === 'asc' || dir === 'ASC') return true;
		if (dir === false || dir === 'desc' || dir === 'DESC') return false;
		return null; // null / undefined / '' -> 해제
	}

	/**
	 * 외부 호출용 정렬 API
	 * - apply('AGE', 'desc')
	 * - apply('AGE', true)
	 * - apply('AGE', null) // 해당 컬럼 정렬 해제
	 * - apply([{ col: 'STATUS', dir: 'asc' }, { col: 'AGE', dir: 'desc' }])
	 */
	apply = (arg1, arg2 = 'asc', options = {}) => {
		const { append = false, useExpr = true, invalidate = true } = options;

		// 빈 값이면 복원
		if (!Array.isArray(arg1) && !arg1) {
			this.restore();
			return;
		}

		// 입력을 정렬 룰 배열로 정규화
		const incomingRules = Array.isArray(arg1)
			? arg1
				.filter(Boolean)
				.map(item => {
					const colName = item.col || item.colName || item.colname || item.field;
					if (!colName) return null;
					const asc = this.#normalizeDir(item.dir ?? item.asc ?? 'asc');
					if (asc === null) return null;
					return {
						colName,
						asc,
						useExpr: item.useExpr ?? useExpr
					};
				})
				.filter(Boolean)
			: (() => {
				const asc = this.#normalizeDir(arg2);
				return [{ colName: arg1, asc, useExpr }];
			})();

		// 단일 해제(dir/asc가 null) 처리
		if (!Array.isArray(arg1) && incomingRules[0]?.asc === null) {
			this.#columns = this.#columns.filter(m => m.colName !== arg1);
			this.#applySorting(null, invalidate);
			return;
		}

		const nextRules = incomingRules.map(({ colName, asc, useExpr: ruleUseExpr }) => {
			const { colIndex, subRowIndex, exprVal } = this.#findColumnMeta(colName, ruleUseExpr);
			return {
				colIndex,
				subRowIndex,
				colname: colName,
				colName,
				expr: exprVal,
				asc,
				'expr-func': exprVal ? (record, idx) => this.#host.exprEngine(exprVal, record, idx) : null
			};
		});

		if (Array.isArray(arg1) || !append) {
			this.#columns = nextRules;
		} else {
			for (const rule of nextRules) {
				const existingIdx = this.#columns.findIndex(m => m.colName === rule.colName);
				if (existingIdx >= 0) this.#columns[existingIdx] = rule;
				else this.#columns.push(rule);
			}
		}

		this.#applySorting(null, invalidate);
	};

	clear = () => {
		this.restore();
	};

	restore() {
		this.#columns = [];
		if (this.#sheet.view) {
			this.#sheet.view.resetSorting();
		}

		this.#syncHeaderUI();
		this.#sheet.rowManager?.refresh(true);
	}
}