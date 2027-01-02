import { NINE_TABLE } from '@/core/constants.js';
import { trace } from "@nopeer";

export class NineTableFilterPanel extends HTMLElement {
	#sheet;
	#host;
	#nineTable;
	#view;
	#button;
	#grd;
	currentCol = null;

	connectedCallback() {
		this.#init();
		this.#grd = this.querySelector("nine-table-simple");

		document.addEventListener("mousedown", this.#closeHandler);
	}

	#init = () => {
		// 1. 고정 뼈대(검색창, 테이블 컨테이너, 푸터)는 최초 1회만 렌더링
		this.#renderer();

		this.#sheet = this.closest("nine-table-sheet");
		this.#host = this.getRootNode().host;

		this.#initEvents();
	}

	#initEvents = () => {
		const searchBox = this.querySelector(".search-box");
		searchBox.addEventListener("focusin", (e) => e.stopPropagation());
		searchBox.addEventListener("input", this.#onInput);

		this.querySelector("#chkSelectAll").addEventListener("change", this.#onSelectAll);
		this.querySelector("#btnOk").addEventListener("click", this.#onOk);

		this.#sheet.addEventListener("keydown", this.#onKeydown);


	}

	#onClick = (e) => {

		const $cell = e.target.closest("th,td");
		const index = parseInt($cell?.dataset.index, 10);

		const v = this.#view.row.get(index, "CHK");

		this.#view.row.setValue(index, "CHK", v === "Y" ? "N" : "Y");
		this.#view.invalidate();
	}

	#onKeydown = (e) => {
		switch (e.code) {
			case "Escape":
				this.close();
				break;

		}
	}


	#renderer = () => {
		this.innerHTML = `
            <input type="text" name="_text" class="search-box" placeholder="Search...">
            <div class="table-container"></div>
            <div class="footer-section">
                <div class="footer-btns">
                    <label><input type="checkbox" id="chkSelectAll" checked> Select All</label>
                    <div class="btn-group">
                        <button id="btnOk">Apply</button>
                    </div>
                </div>
            </div>
        `;
	}

	#updateTableStructure() {
		const targetCols = this.#button.columns;
		const container = this.querySelector(".table-container");

		//trace.log(this.#host.isGroupBy, targetCols);

		if (targetCols.length <= 1) {
			container.innerHTML = `
				<nine-table-simple class="filter-list" theme="simple" native-scrolling="true">
					<table auto-fit-col="true">
						<colgroup>
							<col width="32" fixed="left" />
							<col width="180" />
							<col width="0" fixed="right"/>
						</colgroup>
						<tbody>
							<tr>
								<td cell-type="checkbox" data-bind="CHK"></td>
								<td data-bind="DATA2" html="true"></td>
								<td data-bind="DATA"></td>
							</tr>
						</tbody>
					</table>
				</nine-table-simple>
		   `;
		} else {
			container.innerHTML = `
				<nine-table-simple class="filter-list" theme="simple" native-scrolling="true">
					<table auto-fit-col="true">
						<colgroup>
							<col width="32" fixed="left" />
							<col width="180" />
							<col width="0" fixed="right"/>
						</colgroup>
						<tbody>
							<tr group-by="colnm">
								<td cell-type="checkbox" data-bind="CHK"></td>
								<td data-bind="colnm" cell-type="tree"></td>
							</tr>
							<tr>
								<td cell-type="checkbox" data-bind="CHK"></td>
								<td data-bind="DATA2" cell-type="tree" html="true"></td>
								<td data-bind="DATA"></td>
							</tr>
						</tbody>
					</table>
				</nine-table-simple>
		   `;
		}

		this.#nineTable = container.querySelector("nine-table-simple");
		setTimeout(() => {
			this.#view = this.#nineTable?.shadowRoot?.querySelector("nine-table-sheet");
			this.#view.addEventListener("click", this.#onClick);
		});

	}

	open(filterBtn) {
		this.#button = filterBtn;

		const cell = filterBtn.closest("th, td");
		this.currentCol = cell?.dataset.col;

		const cellRect = cell.getBoundingClientRect();
		const sheetRect = this.#sheet.getBoundingClientRect();

		const panelWidth = this.offsetWidth || 240;
		let left = (cellRect.right - sheetRect.left) - panelWidth;
		let top = cellRect.bottom - sheetRect.top;

		if (left < 0) {
			left = Math.max(0, cellRect.left - sheetRect.left);
		}

		this.style.left = `${left}px`;
		this.style.top = `${top}px`;

		const searchBox = this.querySelector(".search-box");
		searchBox.value = "";

		//this.#drawNineTable();


		this.#updateTableStructure();

		this.classList.add("loading");

		setTimeout(() => {
			try {
				this.classList.add("active");

				this.#loadVirtualFilterItems();

				searchBox.focus({ preventScroll: true });
			} catch (error) {
				trace.log(error);
			} finally {
				this.classList.remove("loading");
			}
		});
	}

	#closeHandler = (e) => {
		const path = e.composedPath ? e.composedPath() : [];
		if (path.includes(this) || (this.#button && path.includes(this.#button))) {
			return;
		}
		this.close();
	};

	close() {
		this.currentCol = null;
		this.classList.remove("active");
		this.#button = null;
	}

	#loadVirtualFilterItems() {
		const hostData = this.#host.data;
		const allRecords = hostData.getArray();
		const fields = this.#host.fields;
		const exprEngine = this.#host.exprEngine;
		const targetCols = this.#button?.columns || [];
		const activeFilters = this.#sheet.filtering?.filters || {};
		const isGrouped = targetCols.length >= 2;

		const isExprKey = (key) =>
			typeof key === "string" &&
			(key.includes("data.") || key.includes("host.") || key.includes("provider."));

		// 1. 현재 컬럼(들)의 필터 키 목록 추출
		const currentFilterKeys = new Set(
			targetCols.map(col => col.expr || col.bind).filter(Boolean)
		);

		// 2. 자기 자신(현재 컬럼)을 제외한 다른 컬럼들의 활성 필터 조건만 추출
		const otherFilters = Object.entries(activeFilters).filter(
			([key]) => !currentFilterKeys.has(key)
		);

		// 3. 다른 필터 조건 파싱
		const filterRules = otherFilters.map(([targetKey, allowedValues]) => {
			const isExpr = isExprKey(targetKey);
			return {
				targetKey,
				isExpr,
				fieldIdx: !isExpr ? fields.indexOf(targetKey) : -1,
				allowedSet: new Set(allowedValues)
			};
		});

		const needsFilterJson = !!exprEngine && filterRules.some(r => r.isExpr);

		// 4. 다른 필터 조건이 적용된 레코드만 선별
		const filteredRecords = [];
		for (let i = 0; i < allRecords.length; i++) {
			const record = allRecords[i];
			if (!record) continue;

			let isPass = true;
			if (filterRules.length > 0) {
				const jsonRecord = needsFilterJson ? hostData.toJson(record) : null;

				for (let j = 0; j < filterRules.length; j++) {
					const { targetKey, isExpr, fieldIdx, allowedSet } = filterRules[j];
					let val;

					if (isExpr) {
						val = exprEngine.evaluate(targetKey, jsonRecord, i);
					} else if (fieldIdx >= 0 && record.v) {
						val = record.v[fieldIdx];
					}

					if (!allowedSet.has(val)) {
						isPass = false;
						break;
					}
				}
			}

			if (isPass) {
				filteredRecords.push(record);
			}
		}

		let ds = [];
		const colInfo = targetCols[0] || {};
		const bindKey = colInfo.bind;
		const exprKey = colInfo.expr;
		const filterKey = bindKey || exprKey;
		const activeSelectedSet = new Set(activeFilters[filterKey] || []);

		const formatEmpty = (v) =>
			v === "" || v === null || v === undefined
				? '<span class="empty-value">(empty)</span>'
				: v;

		if (!isGrouped) {
			const uniqueMap = new Map();
			const fieldIdx = bindKey ? fields.indexOf(bindKey) : -1;
			const bindIsExpr = isExprKey(bindKey);

			let lookupMap = null;
			if (colInfo.dataSource && exprEngine) {
				const lookupDs = exprEngine.evaluate(colInfo.dataSource);
				if (Array.isArray(lookupDs)) {
					lookupMap = new Map(
						lookupDs.map(item => [String(item[colInfo.keyName]), item[colInfo.valueName]])
					);
				}
			}

			const needsItemJson = !!exprEngine && (!!exprKey || bindIsExpr);

			for (let i = 0; i < filteredRecords.length; i++) {
				const record = filteredRecords[i];
				if (!record) continue;

				const jsonRecord = needsItemJson ? hostData.toJson(record) : null;

				let rawVal;
				if (bindIsExpr && exprEngine) {
					rawVal = exprEngine.evaluate(bindKey, jsonRecord, i);
				} else if (fieldIdx >= 0 && record.v) {
					rawVal = record.v[fieldIdx];
				}

				let displayVal = rawVal;
				if (exprKey && exprEngine) {
					displayVal = exprEngine.evaluate(exprKey, jsonRecord, i);
				} else if (lookupMap && rawVal !== undefined && rawVal !== null) {
					const mapped = lookupMap.get(String(rawVal));
					if (mapped !== undefined) {
						displayVal = mapped;
					}
				}

				if (displayVal !== undefined && displayVal !== null && !uniqueMap.has(displayVal)) {
					uniqueMap.set(displayVal, { v: rawVal, v2: displayVal });
				}
			}

			const uniqueList = [...uniqueMap.values()];
			uniqueList.sort((a, b) => {
				const valA = a.v2;
				const valB = b.v2;
				if (valA === valB) return 0;

				const isEmptyA = valA === undefined || valA === null || valA === "";
				const isEmptyB = valB === undefined || valB === null || valB === "";

				if (isEmptyA && isEmptyB) return 0;
				if (isEmptyA) return -1;
				if (isEmptyB) return 1;

				const numA = Number(valA);
				const numB = Number(valB);
				if (!Number.isNaN(numA) && !Number.isNaN(numB)) return numA - numB;
				return String(valA).localeCompare(String(valB));
			});

			ds = uniqueList.map(o => ({
				DATA: o.v,
				DATA2: formatEmpty(o.v2),
				colnm: filterKey,
				CHK:
					activeSelectedSet.size === 0 || activeSelectedSet.has(o.v ?? o.v2)
						? "Y"
						: "N"
			}));
		} else {
			for (let c = 0; c < targetCols.length; c++) {
				const col = targetCols[c];
				const bindKey = col.bind;
				const exprKey = col.expr;
				const filterKey = bindKey || exprKey;
				const colSelectedSet = new Set(activeFilters[filterKey] || []);
				const fieldIdx = bindKey ? fields.indexOf(bindKey) : -1;
				const bindIsExpr = isExprKey(bindKey);
				const needsItemJson = !!exprEngine && (!!exprKey || bindIsExpr);

				const uniqueMap = new Map();
				for (let i = 0; i < filteredRecords.length; i++) {
					const record = filteredRecords[i];
					if (!record) continue;

					const jsonRecord = needsItemJson ? hostData.toJson(record) : null;

					let rawVal;
					if (bindIsExpr && exprEngine) {
						rawVal = exprEngine.evaluate(bindKey, jsonRecord, i);
					} else if (fieldIdx >= 0 && record.v) {
						rawVal = record.v[fieldIdx];
					} else if (exprKey && exprEngine) {
						rawVal = exprEngine.evaluate(exprKey, jsonRecord, i);
					}

					const displayVal = exprKey && exprEngine
						? exprEngine.evaluate(exprKey, jsonRecord, i)
						: rawVal;

					if (displayVal !== undefined && displayVal !== null && !uniqueMap.has(displayVal)) {
						uniqueMap.set(displayVal, {
							raw: rawVal,
							display: formatEmpty(displayVal)
						});
					}
				}

				uniqueMap.forEach((valObj) => {
					ds.push({
						DATA2: valObj.display,
						DATA: valObj.raw,
						colnm: filterKey,
						CHK:
							colSelectedSet.size === 0 || colSelectedSet.has(valObj.raw)
								? "Y"
								: "N"
					});
				});
			}
		}

		this.#nineTable.data.set(ds);

		const selectAllChk = this.querySelector("#chkSelectAll");
		if (selectAllChk) {
			selectAllChk.checked = ds.length > 0 && ds.every(item => item.CHK === "Y");
		}
	};

	#onOk = () => {
		this.#host.loading = true;

		const filterRecords = this.#view.view.getArray();
		const targetCols = this.#button?.columns || [];
		const isGrouped = targetCols.length >= 2;

		const checkedRecords = filterRecords.filter(record => {
			const chk = record.v[this.#nineTable.fields.indexOf("CHK")];
			return (chk === "Y" || chk === true);
		});

		const filterParams = { ...(this.#sheet.filtering?.filters || {}) };

		if (!isGrouped) {
			const colInfo = targetCols[0];
			if (colInfo) {
				const filterKey = colInfo.expr || colInfo.bind;
				const fieldIdx = colInfo.expr ? this.#nineTable.fields.indexOf("DATA2") : this.#nineTable.fields.indexOf("DATA");
				const selectedVals = checkedRecords.map(r => r.v[fieldIdx]);

				if (selectedVals.length > 0) {
					filterParams[filterKey] = selectedVals;
				} else {
					delete filterParams[filterKey];
				}
			}
		} else {
			const colnmIdx = this.#nineTable.fields.indexOf("colnm");
			const dataIdx = this.#nineTable.fields.indexOf("DATA");

			targetCols.forEach((colInfo) => {
				const filterKey = colInfo.expr || colInfo.bind;
				const selectedVals = checkedRecords
					.filter(r => r.v[colnmIdx] === filterKey)
					.map(r => r.v[dataIdx]);

				if (selectedVals.length > 0) {
					filterParams[filterKey] = [...new Set(selectedVals)];
				} else {
					delete filterParams[filterKey];
				}
			});
		}

		const totalCount = this.#nineTable.data.count();

		setTimeout(() => {
			try {
				if (totalCount === checkedRecords.length) {
					targetCols.forEach(colInfo => {
						const filterKey = colInfo.expr || colInfo.bind;
						if (filterKey) this.#sheet.filtering.clear(filterKey);
					});
				} else {
					this.#sheet.filtering.set(filterParams);
				}

				this.#sheet.querySelectorAll("nine-table-filter-button").forEach(btn => {
					btn.updateFilteredState();
				});

				this.#sheet.invalidate();
				this.close();
			} finally {
				this.#host.loading = false;
			}
		});
	};



	#onInput = (e) => {
		const query = e.target.value.trim();

		/**
		if (query) {
			trace.log(this.#button.columns[0]);
			this.#view.filtering.apply(this.#button.columns[0], query, false);
		}
		else {
			this.#view.filtering.clear(this.#button.columns[0]);
		}
		return; */

		if (!query) {
			this.#view.filtering.clear();
		} else {

			const rawRecords = this.#nineTable.data.getArray();
			const targetCols = this.#button.columns;
			const isGrouped = targetCols.length >= 2;

			const matchedValues = [];
			rawRecords.forEach(record => {
				if (!isGrouped) {
					const data2Idx = this.#nineTable.fields.indexOf("DATA2");
					const val = data2Idx >= 0 && record.v ? record.v[data2Idx] : "";

					if (String(val).toLowerCase().includes(query.toLowerCase())) {
						matchedValues.push(val);
					}

				} else {
					targetCols.forEach(col => {
						const idx = this.#nineTable.fields.indexOf(col.bind);
						const val = idx >= 0 && record.v ? record.v[idx] : "";
						if (String(val).toLowerCase().includes(query.toLowerCase())) {
							matchedValues.push(val);
						}
					});
				}
			});


			const filterField = isGrouped ? (targetCols[0].bind || 'COL_0') : "DATA2";
			this.#view.filtering.set({
				[filterField]: [...new Set(matchedValues)]
			});
		}
	};

	#onSelectAll = (e) => {
		const isChecked = e.target.checked;
		const rawRecords = this.#nineTable?.data?.getArray() || [];
		const chkIdx = this.#nineTable.fields.indexOf("CHK");

		if (chkIdx >= 0) {
			rawRecords.forEach(record => {
				record.v[chkIdx] = isChecked ? "Y" : "N";
			});
		}
		this.#nineTable.refresh();
	};

	#onCancel = () => {
		this.close();
	};
}


export class NineTableFilterButton extends HTMLElement {
	#sheet;
	#columns = null;

	connectedCallback() {
		this.#sheet = this.closest("nine-table-sheet") || this.getRootNode().host;
		this.removeEventListener("click", this.#onClick);
		this.addEventListener("click", this.#onClick);
	}

	get columns() {
		if (this.#columns) return this.#columns;

		const cell = this.closest("th, td");
		const sourceTable = this.#sheet.source.table;

		const cols = [];
		const seen = new Set();

		if (sourceTable && cell) {
			const startCol = parseInt(cell.dataset.col || 0, 10);
			const colSpan = parseInt(cell.getAttribute('colspan') || cell.colSpan || 1, 10);
			const endCol = startCol + colSpan - 1;

			const rowIdx = parseInt(cell.closest('tr').dataset.subrow, 10) - 1;

			const tbodyTrs = Array.from(sourceTable.querySelectorAll('tbody tr')).filter(tr => !tr.hasAttribute('group-by'));

			for (let cIdx = startCol; cIdx <= endCol; cIdx++) {
				let targetCell = null;

				for (const tr of tbodyTrs) {

					const sRowIdx = tr.sectionRowIndex;
					const found = tr.querySelector(`[data-col="${cIdx}"]`);

					if (found) {
						if (sRowIdx === rowIdx || (sRowIdx === -1 && tbodyTrs.indexOf(tr) === rowIdx)) {
							targetCell = found;
							break;
						}

						if (!targetCell) {
							targetCell = found;
						}
					}
				}

				if (targetCell) {
					const bindKey = targetCell.dataset.bind;
					const exprKey = targetCell.dataset.expr;

					/**
					const dataSource = targetCell.getAttribute("data-source");
					if (dataSource && !exprKey) {
						this.#sheet.getRootNode().host.exprEngine.evaluate(dataSource);
						trace.log(targetCell);
					} */


					if (bindKey || exprKey) {
						const uniqueKey = `${bindKey || ''}_${exprKey || ''}`;
						if (!seen.has(uniqueKey)) {
							seen.add(uniqueKey);
							cols.push({
								bind: bindKey,
								expr: exprKey,
								col: cIdx,
								row: rowIdx,
								dataSource: targetCell.getAttribute("data-source"),
								keyName: targetCell.getAttribute("key-name"),
								valueName: targetCell.getAttribute("value-name"),
							});
						}
					}
				}
			}
		}

		//trace.log(cols)
		// 단일 컬럼 기준 처리 (필요에 따라 복수 컬럼 확장 가능)
		this.#columns = cols.length > 0 ? [cols[0]] : [];
		return this.#columns;
	}

	updateFilteredState = () => {
		const activeFilters = this.#sheet.filtering?.filters || {};
		const isFiltered = this.columns.some(colInfo => {
			const key = colInfo.expr || colInfo.bind;
			return key && activeFilters[key] && activeFilters[key].length > 0;
		});
		this.classList.toggle('filtered', isFiltered);
	};

	#onClick = (e) => {

		e.preventDefault();
		e.stopPropagation();

		const panel = this.#sheet.querySelector("nine-table-filter-panel");
		const cell = this.closest("th, td");
		const col = cell.dataset.col;

		if (panel && panel.currentCol === col && panel.classList.contains('active')) {
			panel.close();
		} else if (panel) {
			panel.open(this);
		}
	};
}

export class Filtering {
	#sheet;
	#host;
	#isFiltering = false;
	#filterPanel = null;
	#filters = {};
	#exprPredicate;

	constructor(sheet) {
		this.#sheet = sheet;
		this.#host = this.#sheet.getRootNode().host;
		this.#init();
	}

	get filters() {
		return this.#filters;
	};

	#init = () => {
		this.#initFilterPanel();
	}

	#initFilterPanel = () => {
		if (this.#host.tagName.toLowerCase() === "nine-table-simple") {
			return;
		}

		let panel = this.#sheet.querySelector("nine-table-filter-panel");
		if (!panel) {
			panel = document.createElement("nine-table-filter-panel");
			this.#sheet.appendChild(panel);
		}
		this.#filterPanel = panel;
	}

	isFiltering() {
		return this.#isFiltering;
	}

	// clear
	clear = (colnm, options = {}) => {
		const { invalidate = true } = options;

		if (colnm) {
			delete this.#filters[colnm];
		} else {
			this.#filters = {};
			this.#exprPredicate = null;
		}

		this.#isFiltering = Object.keys(this.#filters).length > 0 || !!this.#exprPredicate;
		this.#sheet.toggleAttribute("filtering", this.#isFiltering);
		this.#applyFiltering(invalidate);

		this.#sheet.querySelectorAll("nine-table-filter-button").forEach(btn => {
			btn.updateFilteredState();
		});
	};

	// set
	set = (oFilter, options = {}) => {
		const { invalidate = true } = options;

		const jsonFilter = Array.isArray(oFilter)
			? Object.fromEntries(Object.keys(oFilter[0]).map(k => [k, [...new Set(oFilter.map(item => item[k]))]]))
			: oFilter;

		this.#filters = jsonFilter || {};
		this.#isFiltering = Object.keys(this.#filters).length > 0 || !!this.#exprPredicate;
		this.#sheet.toggleAttribute("filtering", this.#isFiltering);

		this.#applyFiltering(invalidate);
	};

	// apply
	apply = (arg1, arg2, caseSensitive = false, options = {}) => {
		const { invalidate = true } = options;
		const rawRecords = this.#host.data.getArray();
		const exprEngine = this.#host.exprEngine;

		// 1. 필드명 없이 조건식 문자열을 통째로 넘긴 경우
		if (
			typeof arg1 === 'string' &&
			arg2 === undefined &&
			(arg1.includes('>') || arg1.includes('<') || arg1.includes('==') || arg1.includes('===') || arg1.includes('&&') || arg1.includes('||') || arg1.includes('data.'))
		) {
			this.#exprPredicate = arg1;

			this.#isFiltering = Object.keys(this.#filters).length > 0 || !!this.#exprPredicate;
			this.#sheet.toggleAttribute("filtering", this.#isFiltering);
			this.#applyFiltering(invalidate);

			this.#sheet.querySelectorAll("nine-table-filter-button").forEach(btn => {
				btn.updateFilteredState();
			});
			return;
		}

		// 2. 객체 형태로 여러 필터 조건을 한 번에 넘긴 경우
		if (typeof arg1 === 'object' && arg1 !== null) {
			const newFilters = {};

			Object.entries(arg1).forEach(([fKey, qVal]) => {
				const fieldIdx = this.#host.fields.indexOf(fKey);
				const isExpr = fKey && (fKey.includes("data.") || fKey.includes("host.") || fKey.includes("provider."));
				const matchedValues = [];

				rawRecords.forEach((record, index) => {
					if (!record) return;
					let val = undefined;

					if (isExpr && exprEngine) {
						val = exprEngine.evaluate(fKey, record, index);
					} else if (fieldIdx >= 0 && record.v) {
						val = record.v[fieldIdx];
					} else if (fKey) {
						val = record[fKey];
					}

					if (val !== undefined && val !== null) {
						const strVal = String(val).trim();
						const isMatch = caseSensitive
							? strVal.includes(String(qVal).trim())
							: strVal.toLowerCase().includes(String(qVal).trim().toLowerCase());

						if (isMatch) {
							matchedValues.push(val);
						}
					}
				});

				newFilters[fKey] = [...new Set(matchedValues)];
			});

			this.set({
				...(this.#filters || {}),
				...newFilters
			}, { invalidate });
			return;
		}

		// 3. 기존 방식: 단일 fieldKey와 query를 넘긴 경우
		const fieldKey = arg1;
		const query = arg2;
		if (!fieldKey) return;

		const trimmedQuery = String(query || "").trim();
		const fieldIdx = this.#host.fields.indexOf(fieldKey);
		const isExpr = fieldKey && (fieldKey.includes("data.") || fieldKey.includes("host.") || fieldKey.includes("provider."));
		const matchedValues = [];

		rawRecords.forEach((record, index) => {
			if (!record) return;
			let val = undefined;

			if (isExpr && exprEngine) {
				val = exprEngine.evaluate(fieldKey, record, index);
			} else if (fieldIdx >= 0 && record.v) {
				val = record.v[fieldIdx];
			} else if (fieldKey) {
				val = record[fieldKey];
			}

			if (val !== undefined && val !== null) {
				const strVal = String(val).trim();
				const isMatch = caseSensitive
					? strVal.includes(trimmedQuery)
					: strVal.toLowerCase().includes(trimmedQuery.toLowerCase());

				if (isMatch) {
					matchedValues.push(val);
				}
			}
		});

		this.#filters = {
			...this.#filters,
			[fieldKey]: [...new Set(matchedValues)]
		};

		this.#isFiltering = Object.keys(this.#filters).length > 0 || !!this.#exprPredicate;
		this.#sheet.toggleAttribute("filtering", this.#isFiltering);
		this.#applyFiltering(invalidate);

		this.#sheet.querySelectorAll("nine-table-filter-button").forEach(btn => {
			btn.updateFilteredState();
		});
	};

	#applyFiltering(invalidate = true) {
		const hostData = this.#host.data;
		const rawRecords = hostData.getArray();
		const fields = this.#host.fields;
		const exprEngine = this.#host.exprEngine;
		const sheetIndex = this.#sheet.index;
		const filterMetaIdx = NINE_TABLE.META.INDEX.FILTER;

		const hasFilters = Object.keys(this.#filters).length > 0 || !!this.#exprPredicate;

		if (!hasFilters) {
			for (let i = 0; i < rawRecords.length; i++) {
				const meta = rawRecords[i]?.m?._;
				if (meta?.[filterMetaIdx]) {
					meta[filterMetaIdx][sheetIndex] = true;
				}
			}
			if (invalidate) {
				this.#sheet.invalidate();
			}
			return;
		}

		const filterRules = Object.entries(this.#filters).map(([targetKey, allowedValues]) => {
			const isExpr =
				targetKey.includes("data.") ||
				targetKey.includes("host.") ||
				targetKey.includes("provider.");

			return {
				targetKey,
				isExpr,
				fieldIdx: !isExpr ? fields.indexOf(targetKey) : -1,
				allowedSet: new Set(allowedValues)
			};
		});

		const needsJson =
			!!exprEngine &&
			(!!this.#exprPredicate || filterRules.some(r => r.isExpr));

		for (let recordIdx = 0; recordIdx < rawRecords.length; recordIdx++) {
			const record = rawRecords[recordIdx];
			if (!record?.m?._) continue;

			const meta = record.m._;
			if (!meta[filterMetaIdx]) {
				meta[filterMetaIdx] = [];
			}

			const jsonRecord = needsJson ? hostData.toJson(record) : null;
			let isPass = true;

			if (this.#exprPredicate && exprEngine) {
				try {
					isPass = !!exprEngine.evaluate(this.#exprPredicate, jsonRecord, recordIdx);
				} catch (e) {
					isPass = false;
				}
			}

			if (isPass && filterRules.length > 0) {
				for (let i = 0; i < filterRules.length; i++) {
					const { targetKey, isExpr, fieldIdx, allowedSet } = filterRules[i];
					let val;

					if (isExpr) {
						val = exprEngine.evaluate(targetKey, jsonRecord, recordIdx);
					} else if (fieldIdx >= 0 && record.v) {
						val = record.v[fieldIdx];
					}

					if (!allowedSet.has(val)) {
						isPass = false;
						break;
					}
				}
			}

			meta[filterMetaIdx][sheetIndex] = isPass;
		}

		this.#sheet.selection.clear();
		if (invalidate) {
			this.#sheet.invalidate();
		}
	}
}

if (!customElements.get('nine-table-filter-panel')) {
	customElements.define("nine-table-filter-panel", NineTableFilterPanel);
}

if (!customElements.get('nine-table-filter-button')) {
	customElements.define("nine-table-filter-button", NineTableFilterButton);
}