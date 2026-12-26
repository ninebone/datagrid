import { trace } from "@nopeer";
import { NINE_TABLE } from "@/core/constants.js";
import { Grouping } from "@/data/Grouping.js";
import { Tree } from "@/data/Tree.js";

export class SheetView {
	#sheet;
	#host;
	#sortingColumns = [];
	#filterRules = [];
	#viewIndexes = [];
	#treeMaxDepth;

	#cachedVisibleRecords = null;

	constructor(sheet) {
		this.#sheet = sheet;
		this.#host = sheet.getRootNode().host;

		this.refresh();
	}


	get treeMaxDepth() { return this.#treeMaxDepth;}

	getArray = (at, colnm) => {

		if (!this.#cachedVisibleRecords) {
			const records = this.#host.data.getArray();
			this.#cachedVisibleRecords = this.#viewIndexes.map(idx => records[idx]);
		}

		const visibleRecords = this.#cachedVisibleRecords;

		if (at === undefined || at === null) {
			return this.#host.data.enhanceArray(visibleRecords);
		}

		if (at < 0 || at >= visibleRecords.length) return null;

		const targetRecord = visibleRecords[at];
		if (colnm != null) {
			const fields = this.#host.fields.get();
			const idx = fields.indexOf(colnm);
			return (idx >= 0 && targetRecord.v) ? targetRecord.v[idx] : null;
		}

		return targetRecord;
	};

	count = () => {
		if (!this.#cachedVisibleRecords) {
			const records = this.#host.data.getArray();
			this.#cachedVisibleRecords = this.#viewIndexes.map(idx => records[idx]);
		}

		return this.#cachedVisibleRecords.length;
	}

	get = (at, colnm) => {
		const visibleRecords = this.getArray();
		const fields = this.#host.fields.get();

		if (at === undefined || at === null) {
			return visibleRecords.map(record => this.#convSingle(record, fields));
		}

		if (at < 0 || at >= visibleRecords.length) return null;

		const targetRecord = visibleRecords[at];
		if (!targetRecord) return null;

		if (colnm != null) {
			const idx = fields.indexOf(colnm);
			return (idx >= 0 && targetRecord.v) ? targetRecord.v[idx] : null;
		}

		return this.#convSingle(targetRecord, fields);
	};

	#convSingle = (o, fields) => {
		if (!o) return null;
		const t = {};
		fields.forEach((colnm, i) => {
			t[colnm] = o.v ? o.v[i] : o[colnm];
		});
		if (o.m) t.m = o.m;
		if (o._) t._ = o._;
		return t;
	};

	refresh = () => {

		this.#cachedVisibleRecords = null;

		const rawRecords = this.#host.data.getArray();
		let indices = [];
		rawRecords.forEach((record, i) => {
			if (!record) return;
			const filterSlot = record.m?._?.[NINE_TABLE.META.INDEX.FILTER];
			if (filterSlot && filterSlot[this.#sheet.index] === false) return;
			indices.push(i);
		});

		if (this.#sortingColumns.length > 0) {
			indices = this.#applySorting(indices, rawRecords);
		}

		this.#viewIndexes = indices;
		const validRecords = indices.map(idx => rawRecords[idx]);

		if (this.#sheet.isGroupBy) {
			const groupingManager = this.#sheet.grouping;
			const groupColumns = groupingManager?.columns || [];
			// 각 시트별 그룹핑 매니저에 관리되는 collapsedMap을 전달하여 접힌 상태 유지
			const collapsedMap = groupingManager.collapsedMap || new Map();
			const groupResult = Grouping.apply(validRecords, groupColumns, this.#host.fields.get(), collapsedMap);

			this.#cachedVisibleRecords = groupResult.renderItems; // 최종 렌더링 아이템 (접힌 항목 자동 제외됨)

			groupingManager.setGroupMap(groupResult.groupMap); // 자식 매핑 공유
		}
		else if (this.#sheet.isTree) {

			const treeManager = this.#sheet.treeManager;
			const $cell = this.#sheet.source.table.querySelector("tbody [cell-type='tree']");

			// 태그 속성명 유연하게 대처 (id-field 혹은 key-name)
			const idField = $cell?.getAttribute("key-name");
			const parentIdField = $cell?.getAttribute("parent-key-name");
			const collapsedMap = treeManager?.collapsedMap || new Map();

			const treeResult = Tree.apply(validRecords, collapsedMap, idField, parentIdField, this.#host.fields.get());

			this.#treeMaxDepth = treeResult.maxDepth;

			// 플랫하게 펼쳐진 렌더링 아이템 할당 (접힌 노드의 자식들은 자동으로 제외됨)
			this.#cachedVisibleRecords = treeResult.renderItems;
		}
		else {
			this.#cachedVisibleRecords = validRecords;
		}

		//trace.log(this.#cachedVisibleRecords);
	}

	setSorting = (columns) => {
		this.#sortingColumns = columns || [];
		this.refresh();
	};

	getSorting = () => {
		return this.#sortingColumns;
	};

	resetSorting = () => {
		this.#sortingColumns = [];
		this.refresh();
	};


	#applySorting = (indices, validRecords) => {

		const fields = this.#host.fields.get();

		const rulesWithIdx = this.#sortingColumns.map(rule => ({
			...rule,
			colIndex: fields.indexOf(rule.colname || rule.colName)
		}));

		return indices.sort((idxA, idxB) => {
			const a = validRecords[idxA];
			const b = validRecords[idxB];

			for (const rule of rulesWithIdx) {
				const isAsc = rule.asc;
				const expr = rule.expr; // 💡 등록된 expr 수식
				let valA, valB;

				if (expr) {
					valA = this.#host.exprEngine.evaluate(expr, a, idxA);
					valB = this.#host.exprEngine.evaluate(expr, b, idxB);
				} else {
					if (rule.colIndex >= 0 && a.v && b.v) {
						valA = a.v[rule.colIndex];
						valB = b.v[rule.colIndex];
					}
				}

				const isEmptyA = (valA === null || valA === undefined || valA === '');
				const isEmptyB = (valB === null || valB === undefined || valB === '');

				if (isEmptyA && isEmptyB) continue;
				if (isEmptyA) return 1;
				if (isEmptyB) return -1;

				if (valA !== valB) {
					let diff = 0;

					if (typeof valA === 'number' && typeof valB === 'number') {
						diff = valA - valB;
					} else {
						const strA = String(valA);
						const strB = String(valB);
						diff = strA > strB ? 1 : (strA < strB ? -1 : 0);
					}

					if (diff !== 0) {
						return isAsc ? diff : -diff;
					}
				}
			}

			return idxA - idxB;
		});
	};
}