import { CellElement } from "./core/CellElement.js";
import { GROUP_IDX } from "@/data/Grouping.js";
import { NINE_TABLE } from "@/core/constants.js";
import { trace } from "@nopeer";

export class CellTree extends CellElement {

	#iconElement;
	#checkboxElement;
	#textElement;

	#isCheckable = false;
	#syncToData = false;
	#checkBind = "CHK";
	#trueValue = true;
	#falseValue = false;
	#hasExplicitBoolValues = false;
	#treeKeyBind = "id";
	#treeParentKeyBind = "parentId";

	constructor() {
		super();
	}

	connectedCallback() {
		super.connectedCallback();
		this.#init();
	}

	setCheckboxState(checked) {
		if (!this.#isCheckable || !this.#checkboxElement) {
			return;
		}

		this.#checkboxElement.checked = checked;
		this.#checkboxElement.indeterminate = false;
	}

	#init = () => {
		this.#parseCheckConfig();
		this.#renderer();
		this.#initEvent();
	};

	#isHiddenTr($tr) {
		return !$tr || $tr.style.display === "none" || $tr.classList.contains("hidden");
	}

	#parseCheckConfig() {
		const cell = this.cell;
		this.#isCheckable = cell?.getAttribute("checkable") === "true";
		this.#syncToData = cell?.getAttribute("check-sync") === "data";
		this.#checkBind = cell?.getAttribute("check-bind") || "CHK";

		const hasTrue = cell?.hasAttribute("true-value");
		const hasFalse = cell?.hasAttribute("false-value");
		this.#hasExplicitBoolValues = Boolean(hasTrue || hasFalse);

		this.#trueValue = this.#hasExplicitBoolValues ? (cell.getAttribute("true-value") ?? "Y") : true;
		this.#falseValue = this.#hasExplicitBoolValues ? (cell.getAttribute("false-value") ?? "N") : false;

		this.#treeKeyBind = cell?.getAttribute("key-name") || "id";
		this.#treeParentKeyBind = cell?.getAttribute("parent-key-name") || "parentId";
	}

	#getGroupLeafInfo(groupRecord) {
		const indices = groupRecord?.[GROUP_IDX.CHILDREN];
		if (!Array.isArray(indices) || indices.length === 0) {
			return { leafNodeIds: [], leafRecords: [] };
		}

		const records = this.host?.data?.getArray?.() || [];
		const keyIdx = this.host?.fields?.indexOf?.(this.#treeKeyBind) ?? -1;
		const leafNodeIds = [];
		const leafRecords = [];

		for (const idx of indices) {
			const rec = records[idx];
			if (!rec) continue;
			const rawId = keyIdx >= 0 && Array.isArray(rec.v) ? rec.v[keyIdx] : rec[this.#treeKeyBind];
			const id = rec.__nodeId ?? rawId ?? idx;
			leafNodeIds.push(String(id));
			leafRecords.push(rec);
		}

		return { leafNodeIds, leafRecords };
	}

	#checkOptions(updateRowState) {
		return {
			idField: this.#treeKeyBind,
			parentIdField: this.#treeParentKeyBind,
			syncToData: this.#syncToData,
			checkBind: this.#checkBind,
			trueValue: this.#trueValue,
			falseValue: this.#falseValue,
			hasExplicitBoolValues: this.#hasExplicitBoolValues,
			updateRowState
		};
	}

	#updateCheckboxState(record) {
		if (!this.#isCheckable || !this.#checkboxElement || !this.sheet?.treeManager) return;

		const isGroup = Boolean(this.sheet.isGroupBy) && this.tr.hasAttribute("group-by");
		const { leafNodeIds } = isGroup ? this.#getGroupLeafInfo(record) : { leafNodeIds: [] };
		const nodeId = this.tr.dataset.nodeId || String(this.tr.dataset.row ?? "");

		const { checked, indeterminate } = this.sheet.treeManager.getNodeCheckState(nodeId, {
			isGroup,
			hasChildren: this.#checkHasChildren(record),
			leafNodeIds,
			idField: this.#treeKeyBind,
			parentIdField: this.#treeParentKeyBind
		});

		this.#checkboxElement.checked = checked;
		this.#checkboxElement.indeterminate = indeterminate;
	}

	#syncSheetCheckboxes() {
		if (!this.sheet) return;
		this.sheet.querySelectorAll("cell-tree").forEach(el => el.syncCheckbox?.());
		this.sheet.querySelectorAll("cell-tree-thead").forEach(el => el.syncCheckState?.());
	}

	syncCheckbox() {
		if (!this.#isCheckable || !this.#checkboxElement || this.#isHiddenTr(this.tr)) return;
		const isGroup = Boolean(this.sheet?.isGroupBy) && this.tr.hasAttribute("group-by");
		const record = isGroup ? this.tr._rawGroup?.groupRecord : this.data;
		if (!isGroup && !record) return;
		this.#updateCheckboxState(record);
	}

	#handleCheckboxChange = (e) => {
		e.stopPropagation();
		const treeManager = this.sheet?.treeManager;
		if (!this.#isCheckable || !treeManager) return;

		const checked = this.#checkboxElement.checked;
		const isGroup = Boolean(this.sheet.isGroupBy) && this.tr.hasAttribute("group-by");
		const updateRowState = this.cell?.getAttribute("update-row-state") !== "false";
		const opts = this.#checkOptions(updateRowState);

		this.#checkboxElement.indeterminate = false;

		let result;
		if (isGroup) {
			const groupRecord = this.tr._rawGroup?.groupRecord;
			const { leafNodeIds, leafRecords } = this.#getGroupLeafInfo(groupRecord);
			result = treeManager.toggleGroupCheck(leafNodeIds, leafRecords, checked, opts);
		} else {
			const nodeId = this.tr.dataset.nodeId || String(this.tr.dataset.row ?? "");
			result = treeManager.toggleCheck(nodeId, checked, { ...opts, record: this.data });
		}

		this.host?.dispatchEvent?.(
			new CustomEvent(NINE_TABLE.EVENT.CELL_CHANGED, {
				bubbles: true,
				composed: true,
				detail: {
					target: this.cell,
					host: this.host,
					index: parseInt(this.tr.dataset.index, 10),
					col: parseInt(this.cell.dataset.col, 10),
					rowId: this.data?.meta?.rowId ?? this.data?.m?._?.[NINE_TABLE.META.INDEX.ROWID],
					bind: this.#checkBind,
					oldValue: result.oldValue,
					newValue: result.newValue,
					value: result.newValue,
					checked,
					isGroupRow: isGroup,
					affectedCount: result.affectedCount,
					checkedIds: result.checkedIds,
					data: isGroup ? this.tr._rawGroup?.groupRecord : this.host?.data?.toJson?.(this.tr.data)
				}
			})
		);

		this.#syncSheetCheckboxes();
	};

	refresh() {
		if (this.#isHiddenTr(this.tr)) return;

		const isGroupBy = Boolean(this.sheet?.isGroupBy);
		const record = isGroupBy ? this.tr._rawGroup?.groupRecord : this.data;
		if (!isGroupBy && !record) return;

		const level = isGroupBy
			? (this.tr.dataset.groupId
				? this.tr.dataset.groupId.split("_").length - 2
				: (this.sheet.grouping?.columns?.length ?? 0))
			: (parseInt(this.tr.dataset.depth, 10) || 0);

		this.style.setProperty("--tree-level", level);

		const displayText = this.getDisplayText();
		if (this.cell.getAttribute("html") === "true") {
			this.#textElement.innerHTML = displayText;
		} else {
			this.#textElement.textContent = displayText;
		}

		this.#updateTreeState(record);
		this.#updateCheckboxState(record);
	}

	#updateTreeState(record) {
		if (!this.#checkHasChildren(record)) {
			this.#iconElement.className = "icon node";
			return;
		}

		const id = this.tr.dataset.groupId || this.tr.dataset.nodeId;
		const collapseState = this.sheet.isGroupBy
			? (this.sheet?.grouping?.isCollapsed?.(id) ?? false)
			: (this.sheet.isTree && this.sheet?.treeManager && this.tr.dataset.nodeId
				? this.sheet.treeManager.isCollapsed(id)
				: false);

		this.#iconElement.className = "icon";
		this.#iconElement.classList.remove("expand-on", "expand-off", "expand-mix");

		if (collapseState === true) this.#iconElement.classList.add("expand-off");
		else if (collapseState === false) this.#iconElement.classList.add("expand-on");
		else this.#iconElement.classList.add("expand-mix");
	}

	#checkHasChildren(record) {
		if (this.sheet.isGroupBy) {
			const children = this.tr._rawGroup?.groupRecord?.[GROUP_IDX.CHILDREN];
			return Array.isArray(children) ? children.length > 0 : Array.isArray(record) && record.length > 0;
		}
		return Boolean(this.sheet.isTree && this.tr.dataset.hasChildren === "true");
	}

	#renderer = () => {
		const checkboxHtml = this.#isCheckable
			? `<input type="checkbox" class="tree-checkbox" tabindex="-1" />`
			: "";

		this.innerHTML = `
			<div class="item">
				<div class="icon"></div>
				${checkboxHtml}
				<span class="tree-text"></span>
			</div>
		`;

		this.#iconElement = this.querySelector(".icon");
		this.#checkboxElement = this.querySelector(".tree-checkbox");
		this.#textElement = this.querySelector(".tree-text");
	};

	#initEvent = () => {
		if (this.#checkboxElement) {
			this.#checkboxElement.addEventListener("click", (e) => e.stopPropagation());
			this.#checkboxElement.addEventListener("change", this.#handleCheckboxChange);
		}

		this.#iconElement.addEventListener("click", (e) => {
			e.stopPropagation();
			const id = this.tr.dataset.groupId || this.tr.dataset.nodeId;
			if (!id) return;

			const treeManager = this.sheet?.treeManager;
			if (treeManager && this.tr.dataset.nodeId) {
				treeManager.toggleNode(id);
			} else {
				this.sheet?.grouping?.toggleGroup?.(id);
			}
		});
	};
}

if (!customElements.get("cell-tree")) {
	customElements.define("cell-tree", CellTree);
}