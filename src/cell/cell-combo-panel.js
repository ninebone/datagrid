import { trace } from "@nopeer";
import { NINE_TABLE } from "@";

export class CellComboPanel extends HTMLElement {
	#EXPAND_ROW_COUNT = 10;

	#parent;
	#grd;
	#sheet;


	constructor() {
		super();
	}

	connectedCallback() {
		this.#renderer();

		this.#grd = this.querySelector("nine-table-simple");
		setTimeout(() => {
			this.#sheet = this.#grd.shadowRoot.querySelector("nine-table-sheet");
			this.#initEvents();
		});
	}

	#initData = (formattedData) => {

		if (!this.#grd || !this.#parent.dataSource || this.#parent.dataSource.length === 0) return;

		const activeColumnCount = this.#parent.items.length || 1;

		this.#sheet.source.table?.querySelectorAll('colgroup col, tbody td').forEach(($el, idx) => {
			const col = parseInt($el.dataset.col, 10);
			if (col >= 2) {
				$el.style.display = (col - 2 >= activeColumnCount) ? 'none' : '';
			}
		});

		this.#sheet.querySelectorAll('table colgroup col').forEach(($el, idx) => {
			const col = parseInt($el.dataset.col, 10);
			if (col >= 2) {
				$el.style.display = (col - 2 >= activeColumnCount) ? 'none' : '';
			}
		});


		this.#grd.addEventListener(NINE_TABLE.EVENT.ROW_ADDED, () => {

			if (formattedData.length > this.#EXPAND_ROW_COUNT) {
				this.classList.add("expand");
			} else {
				this.classList.remove("expand");
			}
			this.classList.add("active");
			this.style.opacity = "";

			requestAnimationFrame(() => {
				this.#applyComboColWidths();

				// 기존 multi / single 선택 로직은 그대로 유지
				if (this.#parent.multi) {
					const rawVal = this.#parent.value;
					const selectedKeys = (rawVal !== null && rawVal !== undefined && rawVal !== "")
						? String(rawVal).split(this.#parent.separator).map(s => s.trim())
						: [];
					const kIndex = this.#grd.fields.indexOf("k");
					const chkIndex = this.#grd.fields.indexOf("CHK");

					this.#grd.data.getArray().forEach(record => {
						record.v[chkIndex] = selectedKeys.includes(String(record.v[kIndex])) ? "Y" : "N";
					});

					const index = this.#sheet.view.getArray().findIndex((record) => {
						return selectedKeys.length > 0 && String(record.v[kIndex]) === selectedKeys[0];
					});

					this.#selectRow(index);
				} else {
					const rawVal = this.#parent.value;
					const currentValue = (rawVal !== null && rawVal !== undefined) ? String(rawVal) : "";
					const kIndex = this.#grd.fields.indexOf("k");
					const index = this.#sheet.view.getArray().findIndex((record) => {
						return String(record.v[kIndex]) === currentValue;
					});

					this.#selectRow(index);
				}
			});
		}, { once: true });

		this.#grd.data.set(formattedData);
	};

	#isPanelBelow = ($btn) => {
		const $sheet = $btn.closest(".ng-sheet-body");

		const btnRect = $btn.getBoundingClientRect();
		const sheetRect = $sheet.getBoundingClientRect();
		const spaceBelow = sheetRect.bottom - btnRect.bottom;
		const spaceAbove = btnRect.top - sheetRect.top;

		return spaceBelow >= spaceAbove;
	};

	#applyComboColWidths = () => {
		const sheet = this.#sheet;
		if (!sheet) return;

		const bodyContainer = sheet.querySelector('.ng-container-body');
		const table = bodyContainer?.querySelector('table');
		const containerWidth = bodyContainer?.clientWidth || 0;
		if (!table || containerWidth <= 0) return;

		const visibleCols = Array.from(
			sheet.querySelectorAll('.ng-container-body colgroup col')
		).filter(($el) => {
			if ($el.style.display === 'none') return false;
			if ($el.classList.contains('ng-col-spacer')) return false;
			if ($el.dataset.spacer || $el.getAttribute('data-col-spacer') === 'true') return false;
			return true;
		});

		if (visibleCols.length === 0) return;

		const equalWidth = Math.floor(containerWidth / visibleCols.length);
		const remainder = containerWidth - equalWidth * visibleCols.length;

		table.style.tableLayout = 'fixed';
		table.style.width = `${containerWidth}px`;
		table.style.minWidth = `${containerWidth}px`;

		visibleCols.forEach(($el, i) => {
			const w = i === visibleCols.length - 1 ? equalWidth + remainder : equalWidth;
			const colIdx = Number($el.dataset.col);

			if (Number.isFinite(colIdx) && typeof sheet.col?.setWidth === 'function') {
				sheet.col.setWidth(colIdx, w);
			}

			$el.style.width = `${w}px`;
			$el.style.minWidth = `${w}px`;
			$el.style.maxWidth = `${w}px`;
			$el.setAttribute('width', String(w));
		});
	};

	#calculatePanelHeight = ($btn, isDropDown, rows) => {
		const $sheet = $btn.closest(".ng-sheet-body");

		const btnRect = $btn.getBoundingClientRect();
		const sheetRect = $sheet.getBoundingClientRect();

		const $search = this.querySelector(".search-input");
		const $footer = this.querySelector(".footer");

		const searchInputHeight =
			rows > this.#EXPAND_ROW_COUNT
				? ($search?.offsetHeight || parseFloat(getComputedStyle(this).getPropertyValue("--search-height")) || 0)
				: 0;

		const footerHeight =
			this.#parent?.multi
				? ($footer?.offsetHeight || parseFloat(getComputedStyle(this).getPropertyValue("--footer-height")) || 0)
				: 0;

		const h1 = (isDropDown ? (sheetRect.bottom - btnRect.bottom) : (btnRect.top - sheetRect.top)) - 5;
		const h2 = (rows * this.#sheet.template.height) + searchInputHeight + footerHeight + 2;

		return Math.min(h1, h2) + 1;
	};

	#calculatePanelLeft = ($btn) => {

		const $cell = $btn.closest("th,td");
		const $sheet = $cell.closest(".ng-sheet-body");


		const cellRect = $cell.getBoundingClientRect();
		const sheetRect = $sheet.getBoundingClientRect();

		let left = cellRect.left - sheetRect.left;

		const panelWidth = this.offsetWidth;
		if (left + panelWidth > sheetRect.width) {
			left = Math.max(0, sheetRect.width - panelWidth - 2);
		}

		if (left < 0) {
			left = 5;
		}

		return left;
	};

	open = (parent) => {
		this.#parent = parent;

		this.classList.add("active");
		this.style.opacity = "0";

		let items = this.#parent.items;
		if (items.length === 0) {
			items.push(this.#parent.valueName);
		}

		const formattedData = this.#parent.dataSource?.map(item => {
			const row = {
				CHK: "N",
				k: this.#parent.keyName && item[this.#parent.keyName] !== undefined ? item[this.#parent.keyName] : (item[0] !== undefined ? item[0] : "")
			};

			items.forEach((key, idx) => {
				row[`tmp${idx + 1}`] = item[key] !== undefined ? item[key] : (item[idx] !== undefined ? item[idx] : "");
			});
			return row;
		});

		setTimeout(() => {

			if (!this.#grd || !this.#parent.dataSource) return;

			this.querySelector(".search-input").value = "";
			this.querySelector("#chkAll").checked = true;

			const sheet = parent.closest(".ng-sheet-body");
			const btnRect = parent.getBoundingClientRect();
			const sheetRect = sheet.getBoundingClientRect();

			const isDropDown = this.#isPanelBelow(parent);
			const h = this.#calculatePanelHeight(parent, isDropDown, formattedData.length);
			const l = this.#calculatePanelLeft(parent);
			const gap = 2;
			const t = isDropDown
				? (btnRect.bottom - sheetRect.top) + gap
				: (btnRect.top - sheetRect.top - h) - gap;

			this.style.height = `${h}px`;
			this.style.left = `${l}px`;
			this.style.top = `${t}px`;
			//this.style.opacity = "";

			if (this.#parent.multi) {
				this.classList.add("multi");
				this.#grd.classList.add("multi");
			} else {
				this.classList.remove("multi");
				this.#grd.classList.remove("multi");
			}

			this.#initData(formattedData);
		}, 100);
	}

	close = () => {
		this.classList.remove("active");
		if (this.#parent && this.#parent.cell) {
			this.#parent.cell.focus({ preventScroll: true });
		}
	}


	#checkRow = (index) => {

		if (this.#grd.classList.contains("multi") && index >= 0) {
			const v = this.#sheet.row.get(index, "CHK");

			this.#sheet.row.setValue(index, "CHK", v === "Y" ? "N" : "Y");
			this.#sheet.invalidate();
		}
	};

	#onClick = (e) => {
		const $cell = e.target.closest("th,td");
		if (this.#grd.classList.contains("multi")) {
			const index = parseInt($cell?.dataset.index, 10);
			this.#checkRow(index);
		}
		else {
			const col = parseInt($cell?.dataset.col, 10);

			if (col >= 2) {
				this.#returnRow();
			}
		}
	}

	#onKeydown_input = (e) => {
		switch (e.code) {
			case "Enter":
			case "ArrowDown":
				const index = this.#grd.row.at();
				if (index < 0) {
					this.#selectRow(0)
				} else {
					this.#selectRow(index)
				}
				break;
			case "Tab":
				this.#selectRow(this.#grd.row.at());
				break;
		}
	};

	#onKeydown = (e) => {
		switch (e.code) {
			case "Escape":
				this.close();
				break;
			case "Enter":
				if (this.classList.contains("multi")) {
					this.#onOk();
				} else {
					this.#returnRow();
				}
				break;
			case "Tab":
				if (this.classList.contains("expand")) {
					e.preventDefault();
					this.querySelector("input[type='text']").focus({ preventScroll: true });
				}
				break;
			case "ArrowDown":
				if (this.#grd.row.at() < 0) {
					this.#selectRow(0)
				}
				break;
			case "Space":
				e.preventDefault();
				if (["TH","TD"].includes(e.target.tagName)) {
					this.#checkRow(this.#grd.row.at());
				}

				break;
		}
	}

	#onOk = () => {

		const kIndex = this.#grd.fields.indexOf("k");
		const chkIndex = this.#grd.fields.indexOf("CHK");

		const arr = [];
		this.#sheet.view.getArray().forEach(o => {
			if (o.v[chkIndex] === "Y") {
				arr.push(o.v[kIndex]);
			}
		});

		this.#parent.value = arr.join(this.#parent.separator);

		this.#parent.sheet.rowManager.refresh(true);
		this.close();
	}

	#returnRow = () => {
		const index = this.#grd.row.at();

		if (index >= 0) {
			const record = this.#sheet.view.get(index);

			this.#parent.value = record.k;
			this.#parent.sheet.rowManager.refresh(true);
			this.close();
		}
	}



	#selectRow = (index) => {
		if (index !== -1) {
			this.#sheet.row.focus(index, () => {
				setTimeout(() => {
					const cell = this.#sheet.querySelector(`tr[data-index="${index}"] td[data-col="2"]`);
					this.#sheet.navigation.currentCell = cell;
					cell.focus({ preventScroll: true });
					this.#sheet.invalidate();
				});
			});
		} else {
			this.#sheet.row.focus(-1, () => {
			});

			setTimeout(() => {
				this.#sheet.selection.clear();

				this.#sheet.navigation.currentCell = this.#sheet.querySelector(`tr[data-index="0"] td[data-col="2"]`);
				this.#sheet.focus({ preventScroll: true });
				this.#sheet.invalidate();
			});
		}
	}

	#onSelectAll = (e) => {

		const chkIdx = this.#grd.fields.indexOf("CHK");

		this.#grd.data.getArray().forEach(record => {
			record.v[chkIdx] = e.target.checked ? "Y" : "N";
		});

		this.#sheet.invalidate();
	};


	#onInput = (e) => {
		const query = e.target.value.toLowerCase().trim();

		if (!query) {
			this.#sheet.filtering.clear();
		} else {
			const rawRecords = this.#grd.data.getArray();
			const colnm = "tmp1";
			const data2Idx = this.#grd.fields.indexOf(colnm);

			let matchedValues = [];
			rawRecords.forEach(record => {
				const val = data2Idx >= 0 && record.v ? record.v[data2Idx] : "";
				const textVal = String(val).replace(/<[^>]*>?/gm, '').toLowerCase();

				if (textVal.includes(query)) {
					matchedValues.push(val);
				}
			});

			this.#sheet.filtering.set({
				[colnm]: [...new Set(matchedValues)]
			});
		}
	}

	get targetCell() {
		return this.#parent;
	}

	#initEvents = () => {
		this.querySelector(".search-input").addEventListener("input", this.#onInput);
		this.querySelector(".search-input").addEventListener("keydown", this.#onKeydown_input);
		this.querySelector("#btnOk").addEventListener("click", this.#onOk);
		this.querySelector("#chkAll").addEventListener("change", this.#onSelectAll);

		this.#sheet.addEventListener("keydown", this.#onKeydown);
		this.#sheet.addEventListener("click", this.#onClick);

		document.addEventListener("mousedown", (e) => {

			const path = e.composedPath ? e.composedPath() : [];

			if (path.includes(this)) {
				return;
			}
			this.close();
		});
	}

	#renderer = () => {
		this.innerHTML = `
            <input type="text" name="_text" class="search-input" placeholder="Search..." />
            
            <nine-table-simple class="combo-list" theme="simple" native-scrolling="true">
                <table auto-fit-col="false">
                    <colgroup>
                        <col width="30" fixed="left" />
                        <col width="100" />
                        <col width="100" />
                        <col width="100" />
                        <col width="100" />
                        <col width="100" />
                        <col width="100" />
                        <col width="100" />
                        <col width="100" />
                        <col width="100" />
                        <col width="100" />
                        <col width="0" />
                    </colgroup>
                    <tbody>
                        <tr>
                            <td cell-type="checkbox" data-bind="CHK"></td>
                            <td data-bind="tmp1" html="true" />
                            <td data-bind="tmp2" html="true" />
                            <td data-bind="tmp3" html="true" />
                            <td data-bind="tmp4" html="true" />
                            <td data-bind="tmp5" html="true" />
                            <td data-bind="tmp6" html="true" />
                            <td data-bind="tmp7" html="true" />
                            <td data-bind="tmp8" html="true" />
                            <td data-bind="tmp9" html="true" />
                            <td data-bind="tmp10" html="true" />
                            <td data-bind="k" />
                        </tr>
                    </tbody>
                </table>
            </nine-table-simple>
            
            <div class="footer">
                <label for="chkAll"><input id="chkAll" type="checkbox" name="_checkbox" checked><span>Select All</span></label>
                <button id="btnOk">OK</button>
            </div>
        `;
	};
}

if (!customElements.get('cell-combo-panel')) {
	customElements.define("cell-combo-panel", CellComboPanel);
}