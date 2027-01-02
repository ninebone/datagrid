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
	#version = 0; // 필터/정렬/데이터 갱신 시마다 증가

	#cachedVisibleRecords = null;
	#cachedTreeSourceRecords = null;

	constructor(sheet) {
		this.#sheet = sheet;
		this.#host = sheet.getRootNode().host;

		this.refresh();
	}


	get treeMaxDepth() { return this.#treeMaxDepth;}
	get version() { return this.#version; }

	getTreeSourceRecords = () => {
		if (this.#cachedTreeSourceRecords) {
			return this.#cachedTreeSourceRecords;
		}

		const rawRecords = this.#host.data.getArray();
		const indices = this.#viewIndexes;

		const records = new Array(indices.length);

		for (let i = 0; i < indices.length; i++) {
			records[i] = rawRecords[indices[i]];
		}

		this.#cachedTreeSourceRecords = records;

		return records;
	};
	getArray = (at, colnm) => {

		if (!this.#cachedVisibleRecords) {
			const records = this.#host.data.getArray();

			this.#cachedVisibleRecords =
				this.#viewIndexes.map(idx => records[idx]);
		}

		const visibleRecords = this.#cachedVisibleRecords;

		if (at === undefined || at === null) {
			return visibleRecords;
		}

		if (at < 0 || at >= visibleRecords.length) {
			return null;
		}

		const record = visibleRecords[at];

		if (colnm != null) {
			const idx = this.#host.fields.indexOf(colnm);

			return idx >= 0
				? record?.v?.[idx] ?? null
				: null;
		}

		return record;
	};

	// 현재
	count_BAK = () => {
		if (!this.#cachedVisibleRecords) {
			const records = this.#host.data.getArray();
			this.#cachedVisibleRecords = this.#viewIndexes.map(idx => records[idx]);
		}
		return this.#cachedVisibleRecords.length;
	}

	// 수정 (복제 없이 O(1)로 길이만 반환)
	count = () => {
		if (this.#cachedVisibleRecords) {
			return this.#cachedVisibleRecords.length;
		}
		return this.#viewIndexes.length;
	}

	get = (at, colnm) => {
		const visibleRecords = this.getArray();

		if (at === undefined || at === null) {
			return visibleRecords.map(record => this.#convSingle(record));
		}

		if (at < 0 || at >= visibleRecords.length) return null;

		const targetRecord = visibleRecords[at];
		if (!targetRecord) return null;

		if (colnm != null) {
			const idx = this.#host.fields.indexOf(colnm);
			return (idx >= 0 && targetRecord.v) ? targetRecord.v[idx] : null;
		}

		return this.#convSingle(targetRecord);
	};

	#convSingle = (o) => {
		const fields = this.#host.fields.get();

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
		this.#version++;
		this.#cachedVisibleRecords = null;
		this.#cachedTreeSourceRecords = null;

		const rawRecords = this.#host.data.getArray();
		const len = rawRecords.length;
		const sheetIdx = this.#sheet.index;
		const filterMetaIdx = NINE_TABLE.META.INDEX.FILTER;

		const buf = new Array(len);
		let count = 0;

		for (let i = 0; i < len; i++) {
			const record = rawRecords[i];
			if (!record) continue;
			const filterSlot = record.m._[filterMetaIdx];
			if (filterSlot && filterSlot[sheetIdx] === false) continue;
			buf[count++] = i;
		}
		buf.length = count;
		let indices = buf;

		if (this.#sortingColumns.length > 0) {
			indices = this.#applySorting(indices, rawRecords);
		}

		this.#viewIndexes = indices;

		if (this.#sheet.isGroupBy) {
			const validRecords = new Array(count);
			for (let i = 0; i < count; i++) validRecords[i] = rawRecords[indices[i]];

			const groupingManager = this.#sheet.grouping;
			const groupColumns = groupingManager?.columns || [];
			const collapsedMap = groupingManager.collapsedMap || new Map();
			const groupResult = Grouping.apply(validRecords, groupColumns, this.#host.fields.get(), collapsedMap);

			this.#cachedVisibleRecords = groupResult.renderItems;
			groupingManager.setGroupMap(groupResult.groupMap);
		}
		else if (this.#sheet.isTree) {

			const validRecords = new Array(count);

			for (let i = 0; i < count; i++) {
				validRecords[i] = rawRecords[indices[i]];
			}

			// 시트별 Tree 원본 데이터
			this.#cachedTreeSourceRecords = validRecords;

			const treeManager = this.#sheet.treeManager;

			const $cell = this.#sheet.source.table.querySelector(
				"tbody [cell-type='tree']"
			);

			const idField =
				$cell?.getAttribute("key-name") || "id";

			const parentIdField =
				$cell?.getAttribute("parent-key-name") || "parentId";

			const scopeKey =
				this.#sheet.id ||
				this.#sheet.dataset?.sheetId ||
				this.#sheet.getAttribute?.("name") ||
				"default";

			const collapsedMap =
				treeManager?.collapsedMap || new Map();

			const treeResult = Tree.apply(
				validRecords,
				collapsedMap,
				idField,
				parentIdField,
				this.#host.fields.get(),
				scopeKey,
				treeManager
					? nodeId => treeManager.isCollapsed(nodeId)
					: null
			);

			treeManager?.setTreeCacheFromApply?.(treeResult, {
				idField,
				parentIdField,
				scopeKey,
				sourceRef: validRecords,
				validLength: treeResult.validLength
			});

			this.#treeMaxDepth = treeResult.maxDepth;
			this.#cachedVisibleRecords = treeResult.renderItems;
		}
		else {
			this.#cachedVisibleRecords = null;
		}
	}
	collapseAllTreeVisibility = () => {
		const treeManager = this.#sheet.treeManager;
		const roots = treeManager.getCachedRoots();

		if (!roots) {
			this.refresh();
			return;
		}

		const scopeKey = treeManager.getScopeKey();

		const items = new Array(roots.length);

		for (let i = 0; i < roots.length; i++) {
			const node = roots[i];

			items[i] = {
				type: "tree-node",
				record: node.record,
				nodeId: Tree.getNodeId(node.record, scopeKey),
				depth: 0,
				hasChildren: node.children.length > 0,
				collapsed: node.children.length > 0
			};
		}

		this.#cachedVisibleRecords = items;
	};

	refreshTreeVisibility = () => {
		const treeManager = this.#sheet.treeManager;
		const roots = treeManager?.getCachedRoots();

		if (!roots) {
			this.refresh();
			return;
		}

		this.#cachedVisibleRecords = Tree.flatten(
			roots,
			treeManager.collapsedMap,
			treeManager.getScopeKey(),
			(nodeId) => treeManager.isCollapsed(nodeId)
		);
	};

	toggleTreeNodeVisibility = (nodeId, collapsed) => {

		const treeManager = this.#sheet.treeManager;

		const node = treeManager?.getCachedNode(nodeId);

		if (!node || !this.#cachedVisibleRecords) {
			this.refreshTreeVisibility();
			return;
		}

		const items = this.#cachedVisibleRecords;

		const index = items.findIndex(
			item => item.nodeId === nodeId
		);

		// 화면에 표시되지 않는 노드
		if (index < 0) {
			return;
		}

		const currentItem = items[index];

		const depth = currentItem.depth;

		let end = index + 1;

		while (
			end < items.length &&
			items[end].depth > depth
		) {
			end++;
		}

		if (collapsed) {

			// 하위 노드 제거
			const removeCount = end - index - 1;

			if (removeCount > 0) {
				items.splice(index + 1, removeCount);
			}

		} else {

			// 하위 노드 생성
			const children = Tree.flattenChildren(
				node,
				treeManager.collapsedMap,
				treeManager.getScopeKey(),
				(nodeId) => treeManager.isCollapsed(nodeId)
			);

			if (children.length > 0) {

				// 대량 spread 방지
				const nextItems = new Array(
					items.length + children.length
				);

				let pos = 0;

				// 기존 앞부분
				for (let i = 0; i <= index; i++) {
					nextItems[pos++] = items[i];
				}

				// 펼쳐진 자식
				for (let i = 0; i < children.length; i++) {
					nextItems[pos++] = children[i];
				}

				// 기존 뒷부분
				for (let i = index + 1; i < items.length; i++) {
					nextItems[pos++] = items[i];
				}

				this.#cachedVisibleRecords = nextItems;
			}
		}

		const visibleRecords = this.#cachedVisibleRecords;

		visibleRecords[index] = {
			...currentItem,
			collapsed
		};
	};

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
		const len = indices.length;
		if (len <= 1 || this.#sortingColumns.length === 0) return indices;

		const rules = this.#sortingColumns.map(rule => ({
			colIndex: this.#host.fields.indexOf(rule.colname || rule.colName),
			dir: rule.asc ? 1 : -1,
			expr: rule.expr
		}));

		const hasExpr = rules.some(r => r.expr);
		const ruleCount = rules.length;

		// 1) expr 없는 일반 정렬 고속 경로 (키 사전 추출)
		if (!hasExpr) {
			const keysList = new Array(ruleCount);
			const dirs = new Int8Array(ruleCount);

			for (let r = 0; r < ruleCount; r++) {
				const colIdx = rules[r].colIndex;
				dirs[r] = rules[r].dir;

				if (colIdx < 0) {
					keysList[r] = null;
					continue;
				}

				// 샘플로 숫자 컬럼 여부 판단 (첫 non-empty 값 기준)
				let isNum = false;
				for (let i = 0; i < len; i++) {
					const v = validRecords[indices[i]]?.v?.[colIdx];
					if (v !== null && v !== undefined && v !== '') {
						isNum = typeof v === 'number';
						break;
					}
				}

				if (isNum) {
					// 숫자 컬럼: Float64Array에 직접 저장 (비어있으면 NaN)
					const arr = new Float64Array(len);
					for (let i = 0; i < len; i++) {
						const v = validRecords[indices[i]]?.v?.[colIdx];
						arr[i] = (v === null || v === undefined || v === '') ? NaN : Number(v);
					}
					keysList[r] = { type: 'num', arr };
				} else {
					// 문자열 컬럼: 고유 문자열을 0..K 숫자 코드로 변환 후 Int32Array에 저장
					const strMap = new Map();
					const rawArr = new Array(len);
					for (let i = 0; i < len; i++) {
						const v = validRecords[indices[i]]?.v?.[colIdx];
						if (v === null || v === undefined || v === '') {
							rawArr[i] = '';
						} else {
							const s = String(v);
							rawArr[i] = s;
							if (!strMap.has(s)) strMap.set(s, 0);
						}
					}

					// 고유 문자열만 한 번 정렬해서 순위 코드 부여
					const sortedUniq = Array.from(strMap.keys()).sort();
					for (let k = 0; k < sortedUniq.length; k++) {
						strMap.set(sortedUniq[k], k + 1); // 0은 empty 예약
					}

					const codes = new Int32Array(len);
					for (let i = 0; i < len; i++) {
						const s = rawArr[i];
						codes[i] = s === '' ? 0 : strMap.get(s);
					}
					keysList[r] = { type: 'code', arr: codes };
				}
			}

			// indices 자체가 아니라 0..len-1 포지션만 정렬
			const order = new Int32Array(len);
			for (let i = 0; i < len; i++) order[i] = i;

			order.sort((pA, pB) => {
				for (let r = 0; r < ruleCount; r++) {
					const k = keysList[r];
					if (!k) continue;

					const a = k.arr[pA];
					const b = k.arr[pB];

					if (k.type === 'num') {
						const emptyA = a !== a; // NaN 체크
						const emptyB = b !== b;
						if (emptyA && emptyB) continue;
						if (emptyA) return 1;
						if (emptyB) return -1;
						if (a !== b) return a < b ? -dirs[r] : dirs[r];
					} else {
						if (a === b) continue;
						if (a === 0) return 1;
						if (b === 0) return -1;
						return a < b ? -dirs[r] : dirs[r];
					}
				}
				return pA - pB;
			});

			const sortedIndices = new Array(len);
			for (let i = 0; i < len; i++) {
				sortedIndices[i] = indices[order[i]];
			}
			return sortedIndices;
		}

		// 2) expr 포함 정렬 경로 (기존 로직 유지)
		return indices.sort((idxA, idxB) => {
			const a = validRecords[idxA];
			const b = validRecords[idxB];

			for (let i = 0; i < ruleCount; i++) {
				const rule = rules[i];
				let valA, valB;

				if (rule.expr) {
					valA = this.#host.exprEngine.evaluate(rule.expr, a, idxA);
					valB = this.#host.exprEngine.evaluate(rule.expr, b, idxB);
				} else if (rule.colIndex >= 0 && a.v && b.v) {
					valA = a.v[rule.colIndex];
					valB = b.v[rule.colIndex];
				}

				const isEmptyA = valA === null || valA === undefined || valA === '';
				const isEmptyB = valB === null || valB === undefined || valB === '';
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
					if (diff !== 0) return rule.dir * diff;
				}
			}
			return idxA - idxB;
		});
	};
}