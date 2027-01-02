import { trace } from "@nopeer";

export const TREE_IDX = {
	ID: 0,
	DEPTH: 1,
	NAME: 2,
	CHILDREN: 3,
};

export class TreeManager {
	#sheet;
	#host;
	#collapsedMap = new Map();   // nodeId -> boolean
	#checkedSet = new Set();     // 시트별 체크된 nodeId 집합
	#treeCache = null;           // { signature, sourceRef, version, maps, branchIdsByDepth }
	#validRecordsCache = null;   // { sourceRef, length, version, records }
	#checkVersion = 0;
	#checkStateCache = new Map();
	#allCollapsed = false;
	#depthCollapsedMap = new Map();
	#allCheckStateCache = null;

	constructor(sheet) {
		this.#sheet = sheet;
		this.#host = this.#sheet.getRootNode().host;
	}

	#invalidateCheckState() {
		this.#checkVersion++;
		this.#checkStateCache.clear();
		this.#allCheckStateCache = null;
	}

	#normalizeId(nodeId) {
		return nodeId === undefined || nodeId === null ? "" : String(nodeId);
	}

	#getDataVersion() {
		return this.#sheet?.view?.version ?? null;
	}

	#getSourceRecords() {
		return (
			this.#sheet?.view?.getTreeSourceRecords?.() ??
			this.#host?.data?.getArray?.() ??
			[]
		);
	}

	#getTreeConfig() {
		const $cell = this.#sheet?.source?.table?.querySelector("tbody [cell-type='tree']");
		return {
			idField: $cell?.getAttribute("key-name") || "id",
			parentIdField: $cell?.getAttribute("parent-key-name") || "parentId",
			scopeKey: this.#sheet?.id || this.#sheet?.dataset?.sheetId || this.#sheet?.getAttribute?.("name") || "default"
		};
	}

	#getValidRecords() {
		const sourceArr = this.#getSourceRecords();

		if (!Array.isArray(sourceArr) || sourceArr.length === 0) {
			this.#validRecordsCache = null;
			return [];
		}

		const version = this.#getDataVersion();
		const cache = this.#validRecordsCache;
		if (
			cache &&
			cache.sourceRef === sourceArr &&
			cache.length === sourceArr.length &&
			cache.version === version
		) {
			return cache.records;
		}

		const records = sourceArr.filter(o => !o?.__ng?.deleted);
		this.#validRecordsCache = {
			sourceRef: sourceArr,
			length: sourceArr.length,
			version,
			records
		};
		return records;
	}

	clearTreeCache() {
		this.#treeCache = null;
		this.#validRecordsCache = null;

		this.#invalidateCheckState();
	}

	#indexTreeData(roots, map, scopeKey) {
		const byId = new Map();
		const childrenByParent = new Map();
		const parentById = new Map();
		const branchIdsByDepth = new Map(); // depth -> nodeId[]

		for (const [nodeId, node] of map.entries()) {
			byId.set(nodeId, node.record);
			if (node.__parentId) {
				parentById.set(nodeId, node.__parentId);
				let kids = childrenByParent.get(node.__parentId);
				if (!kids) {
					kids = [];
					childrenByParent.set(node.__parentId, kids);
				}
				kids.push(nodeId);
			}
		}

		const walkDepth = (nodes, depth) => {
			if (!Array.isArray(nodes)) return;

			for (let i = 0; i < nodes.length; i++) {
				const node = nodes[i];

				node.__depth = depth;

				if (node.children?.length > 0) {
					const nodeId = this.#normalizeId(
						Tree.getNodeId(node.record, scopeKey)
					);

					let ids = branchIdsByDepth.get(depth);

					if (!ids) {
						ids = [];
						branchIdsByDepth.set(depth, ids);
					}

					ids.push(nodeId);

					walkDepth(node.children, depth + 1);
				}
			}
		};
		walkDepth(roots, 0);

		return {
			maps: { roots, byId, childrenByParent, parentById, scopeKey },
			branchIdsByDepth
		};
	}

	// SheetView.refresh() -> Tree.apply() 결과를 그대로 주입해 buildTree() 중복 호출을 제거
	setTreeCacheFromApply(treeData, {
		idField = "id",
		parentIdField = "parentId",
		scopeKey = "default",
		sourceRef = null,
		validLength = 0
	} = {}) {
		if (!treeData?.roots || !treeData?.map) return;

		const sourceArr = sourceRef ?? this.#getSourceRecords();
		const version = this.#getDataVersion();
		const signature = `${scopeKey}|${idField}|${parentIdField}|${validLength}|${sourceArr.length}|${version ?? ""}`;

		const { maps, branchIdsByDepth } = this.#indexTreeData(treeData.roots, treeData.map, scopeKey);
		this.#treeCache = {
			signature,
			sourceRef: sourceArr,
			version,
			maps,
			nodeMap: treeData.map,
			branchIdsByDepth
		};
	}

	#buildCache(idField = "id", parentIdField = "parentId") {
		const sourceArr = this.#getSourceRecords();
		const { scopeKey } = this.#getTreeConfig();
		const version = this.#getDataVersion();

		// apply 주입 캐시가 있으면 validRaw 재계산 없이 바로 히트
		if (
			this.#treeCache &&
			this.#treeCache.sourceRef === sourceArr &&
			this.#treeCache.version === version &&
			this.#treeCache.maps?.scopeKey === scopeKey &&
			this.#treeCache.signature.startsWith(`${scopeKey}|${idField}|${parentIdField}|`)
		) {
			return this.#treeCache;
		}

		const validRaw = this.#getValidRecords();
		const columns = this.#host?.fields?.get?.() || [];
		const signature = `${scopeKey}|${idField}|${parentIdField}|${validRaw.length}|${sourceArr.length}|${version ?? ""}`;

		if (
			this.#treeCache &&
			this.#treeCache.signature === signature &&
			this.#treeCache.sourceRef === sourceArr &&
			this.#treeCache.version === version
		) {
			return this.#treeCache;
		}

		const { roots, map } = Tree.buildTree(
			validRaw,
			idField,
			parentIdField,
			columns,
			scopeKey
		);

		const { maps, branchIdsByDepth } =
			this.#indexTreeData(roots, map, scopeKey);

		this.#treeCache = {
			signature,
			sourceRef: sourceArr,
			version,
			maps,
			nodeMap: map,
			branchIdsByDepth
		};
		return this.#treeCache;
	}
	#refreshTreeVisibility() {
		const sheet = this.#sheet;
		const view = sheet.view;

		if (!view) {
			sheet.invalidate();
			return;
		}

		const t0 = performance.now();

		view.refreshTreeVisibility();

		const t1 = performance.now();

		sheet.rowManager?.refreshTreeVisibility?.();

		const t2 = performance.now();

		console.log("[Tree Visibility]", {
			sheetId: sheet.id || sheet.dataset?.sheetId || sheet.index,
			flattenMs: +(t1 - t0).toFixed(2),
			renderMs: +(t2 - t1).toFixed(2),
			totalMs: +(t2 - t0).toFixed(2),
			visibleCount: view.count()
		});
	}

	toggleNode(nodeId) {
		const key = this.#normalizeId(nodeId);

		if (!key) return;

		const collapsed = !this.isCollapsed(key);

		this.#collapsedMap.set(key, collapsed);

		this.#sheet.view.toggleTreeNodeVisibility(
			key,
			collapsed
		);

		//this.#sheet.rowManager.refresh(true);
		this.#sheet.rowManager.refreshTreeVisibility();
	}

	isCollapsed(nodeId) {
		const key = this.#normalizeId(nodeId);

		// 1. 개별 노드 설정 우선
		if (this.#collapsedMap.has(key)) {
			return this.#collapsedMap.get(key) === true;
		}

		// 2. 깊이별 기본 상태
		const node = this.#treeCache?.nodeMap?.get(key);

		if (node) {
			const depth = node.__depth;

			if (this.#depthCollapsedMap.has(depth)) {
				return this.#depthCollapsedMap.get(depth);
			}
		}

		// 3. 전체 기본 상태
		return this.#allCollapsed;
	}

	expandAll() {
		this.#allCollapsed = false;

		this.#collapsedMap.clear();
		this.#depthCollapsedMap.clear();

		this.#refreshTreeVisibility();
	}

	collapseAll() {
		this.#allCollapsed = true;

		this.#collapsedMap.clear();
		this.#depthCollapsedMap.clear();

		this.#sheet.view.collapseAllTreeVisibility();
		this.#sheet.rowManager?.refreshTreeVisibility?.();
	}

	get collapsedMap() {
		return this.#collapsedMap;
	}

	#setDepthCollapse(targetDepth, collapse) {
		const { idField, parentIdField } = this.#getTreeConfig();
		const { branchIdsByDepth } = this.#buildCache(idField, parentIdField);
		const ids = branchIdsByDepth.get(targetDepth);
		if (!ids?.length) return;

		for (let i = 0; i < ids.length; i++) {
			this.#collapsedMap.set(ids[i], collapse);
		}
	}

	expand(depth) {
		if (depth === null || depth === undefined) {
			this.expandAll();
			return;
		}

		this.#depthCollapsedMap.set(depth, false);

		this.#refreshTreeVisibility();
	}


	collapse(depth) {
		if (depth === null || depth === undefined) {
			this.collapseAll();
			return;
		}

		this.#depthCollapsedMap.set(depth, true);

		this.#refreshTreeVisibility();
	}

	isDepthCollapsed(targetDepth) {
		if (this.#depthCollapsedMap.has(targetDepth)) {
			return this.#depthCollapsedMap.get(targetDepth);
		}

		return this.#allCollapsed;
	}

	// --- 체크 상태 (시트별 독립, 가상화 안전) ---
	isChecked(nodeId) {
		const key = this.#normalizeId(nodeId);
		return key ? this.#checkedSet.has(key) : false;
	}

	setChecked(nodeId, checked) {
		const key = this.#normalizeId(nodeId);

		if (!key) return;

		const previous = this.#checkedSet.has(key);

		if (previous === checked) {
			return;
		}

		if (checked) {
			this.#checkedSet.add(key);
		} else {
			this.#checkedSet.delete(key);
		}

		this.#invalidateCheckState();
	}


	setCheckedMany(nodeIds, checked) {
		if (!Array.isArray(nodeIds)) return;

		let changed = false;

		for (let i = 0; i < nodeIds.length; i++) {
			const key = this.#normalizeId(nodeIds[i]);

			if (!key) continue;

			const previous = this.#checkedSet.has(key);

			if (previous === checked) continue;

			if (checked) {
				this.#checkedSet.add(key);
			} else {
				this.#checkedSet.delete(key);
			}

			changed = true;
		}

		if (changed) {
			this.#invalidateCheckState();
		}
	}

	clearChecked() {
		if (this.#checkedSet.size === 0) return;

		this.#checkedSet.clear();
		this.#invalidateCheckState();
	}


	getCheckedIds() {
		return Array.from(this.#checkedSet);
	}

	getCheckedState(nodeIds) {
		if (!Array.isArray(nodeIds) || nodeIds.length === 0) {
			return { checked: false, indeterminate: false };
		}

		let total = 0;
		let checkedCount = 0;

		for (let i = 0; i < nodeIds.length; i++) {
			const key = this.#normalizeId(nodeIds[i]);
			if (!key) continue;
			total++;
			if (this.#checkedSet.has(key)) checkedCount++;
		}

		if (total === 0 || checkedCount === 0) {
			return { checked: false, indeterminate: false };
		}
		if (checkedCount === total) {
			return { checked: true, indeterminate: false };
		}
		return { checked: false, indeterminate: true };
	}

	getTreeMaps(idField = "id", parentIdField = "parentId") {
		return this.#buildCache(idField, parentIdField).maps;
	}

	#getDescendantIdsWithMaps(rootKey, childrenByParent) {
		const directKids = childrenByParent.get(rootKey);
		if (!directKids?.length) return [];

		const result = [];
		const stack = directKids.slice();
		const visited = new Set([rootKey]);

		while (stack.length > 0) {
			const curr = stack.pop();
			if (visited.has(curr)) continue;
			visited.add(curr);
			result.push(curr);

			const kids = childrenByParent.get(curr);
			if (kids?.length) {
				for (let i = 0; i < kids.length; i++) stack.push(kids[i]);
			}
		}

		return result;
	}

	#syncAncestorsWithMaps(startKey, childrenByParent, parentById) {
		let currParentId = parentById.get(startKey);
		const visited = new Set();
		const updated = [];

		while (currParentId && !visited.has(currParentId)) {
			visited.add(currParentId);
			const childIds = childrenByParent.get(currParentId) || [];
			const { checked } = this.getCheckedState(childIds);
			this.setChecked(currParentId, checked);
			updated.push({ nodeId: currParentId, checked });
			currParentId = parentById.get(currParentId);
		}

		return updated;
	}

	getScopeKey() {
		return this.#getTreeConfig().scopeKey;
	}

	getCachedRoots() {
		return this.#treeCache?.maps?.roots ?? null;
	}

	getCachedNode(nodeId) {
		const key = this.#normalizeId(nodeId);

		if (!key) return null;

		const cache = this.#treeCache;

		if (!cache) return null;

		const roots = cache.maps?.roots;

		if (!roots) return null;

		// 기존 캐시에 node map을 함께 보관하도록
		// setTreeCacheFromApply()에서 수정하는 것이 좋음.
		return cache.nodeMap?.get(key) ?? null;
	}

	getDescendantNodeIds(rootNodeId, idField = "id", parentIdField = "parentId") {
		const rootKey = this.#normalizeId(rootNodeId);
		if (!rootKey) return [];
		const { childrenByParent } = this.getTreeMaps(idField, parentIdField);
		return this.#getDescendantIdsWithMaps(rootKey, childrenByParent);
	}

	syncAncestorsCheckState(startNodeId, idField = "id", parentIdField = "parentId") {
		const startKey = this.#normalizeId(startNodeId);
		if (!startKey) return [];
		const { childrenByParent, parentById } = this.getTreeMaps(idField, parentIdField);
		return this.#syncAncestorsWithMaps(startKey, childrenByParent, parentById);
	}

	getAllNodeIds(idField = "id", parentIdField = "parentId") {
		const { byId } = this.getTreeMaps(idField, parentIdField);
		return Array.from(byId.keys());
	}

	getAllCheckState(idField = "id", parentIdField = "parentId") {
		const cache = this.#buildCache(idField, parentIdField);

		const cached = this.#allCheckStateCache;

		if (
			cached &&
			cached.checkVersion === this.#checkVersion &&
			cached.treeCache === cache
		) {
			return cached.state;
		}

		const { byId } = cache.maps;
		const total = byId.size;

		let checkedCount = 0;

		for (const nodeId of byId.keys()) {
			if (this.#checkedSet.has(nodeId)) {
				checkedCount++;
			}
		}

		const state = {
			checked: total > 0 && checkedCount === total,
			indeterminate: checkedCount > 0 && checkedCount < total
		};

		this.#allCheckStateCache = {
			checkVersion: this.#checkVersion,
			treeCache: cache,
			state
		};

		return state;
	}


	selectAll(checked = true, {
		idField = "id",
		parentIdField = "parentId",
		syncToData = false,
		checkBind = "CHK",
		trueValue = true,
		falseValue = false,
		hasExplicitBoolValues = false,
		updateRowState = true
	} = {}) {

		const t0 = performance.now();

		const { byId } = this.getTreeMaps(
			idField,
			parentIdField
		);

		const t1 = performance.now();

		// 체크 상태 갱신
		if (checked) {
			for (const nodeId of byId.keys()) {
				this.#checkedSet.add(nodeId);
			}
		} else {
			this.#checkedSet.clear();
		}

		const t2 = performance.now();

		this.#invalidateCheckState();

		const t3 = performance.now();

		// 데이터 동기화가 필요할 때만 records 배열 생성
		if (syncToData) {
			const records = Array.from(byId.values());

			this.#syncRecordsToData(records, checked, {
				syncToData,
				checkBind,
				trueValue,
				falseValue,
				hasExplicitBoolValues:
					hasExplicitBoolValues ||
					(trueValue !== true || falseValue !== false),
				updateRowState
			});
		}

		const t4 = performance.now();

		// 화면에 존재하는 체크박스만 갱신
		this.#sheet?.querySelectorAll?.("cell-tree")
			?.forEach(el => el.setCheckboxState?.(checked));

		this.#sheet?.querySelectorAll?.("cell-tree-thead")
			?.forEach(el => el.setCheckboxState?.(checked));

		const t5 = performance.now();

		const checkedIds = this.getCheckedIds();

		this.#sheet?.dispatchEvent?.(
			new CustomEvent("tree-check-all", {
				bubbles: true,
				composed: true,
				detail: {
					checked,
					count: checked ? byId.size : 0,
					checkedIds
				}
			})
		);

		const t6 = performance.now();

		console.table({
			cache: +(t1 - t0).toFixed(2),
			checkedSet: +(t2 - t1).toFixed(2),
			invalidate: +(t3 - t2).toFixed(2),
			syncData: +(t4 - t3).toFixed(2),
			syncDOM: +(t5 - t4).toFixed(2),
			event: +(t6 - t5).toFixed(2),
			total: +(t6 - t0).toFixed(2)
		});
	}

	#resolveRowId(record, fallbackIdx = -1) {
		const raw = record?.meta?.rowId ?? record?.m?._?.[0] ?? record?.__ng?.rowid;
		if (raw !== undefined && raw !== null) {
			const id = Number(raw);
			if (!Number.isNaN(id)) return id;
		}
		return fallbackIdx >= 0 ? fallbackIdx : NaN;
	}

	#toStoredValue(checked, trueValue = true, falseValue = false, hasExplicitBool = false) {
		if (!hasExplicitBool) return Boolean(checked);
		return checked ? trueValue : falseValue;
	}

	#syncRecordsToData(recordsOrPairs, checked, opts = {}) {
		const {
			syncToData = false,
			checkBind = "CHK",
			trueValue = true,
			falseValue = false,
			hasExplicitBoolValues = false,
			updateRowState = true
		} = opts;

		if (!syncToData || !this.#host?.data?.setValue) return;

		for (let i = 0; i < recordsOrPairs.length; i++) {
			const item = recordsOrPairs[i];
			const record = Array.isArray(item) ? item[0] : item;
			const itemChecked = Array.isArray(item) ? item[1] : checked;
			if (!record) continue;

			const rowId = this.#resolveRowId(record, -1);
			if (Number.isNaN(rowId)) continue;

			const nextVal = this.#toStoredValue(itemChecked, trueValue, falseValue, hasExplicitBoolValues);
			this.#host.data.setValue(rowId, checkBind, nextVal, updateRowState);
		}

		this.#sheet?.renderScheduler?.invalidateDataCache?.();
	}

	getNodeCheckState(nodeId, {
		isGroup = false,
		hasChildren = false,
		leafNodeIds = [],
		idField = "id",
		parentIdField = "parentId"
	} = {}) {

		if (isGroup) {
			return this.getCheckedState(leafNodeIds);
		}

		const key = this.#normalizeId(nodeId);

		if (!this.#sheet?.isTree || !hasChildren) {
			return {
				checked: this.isChecked(key),
				indeterminate: false
			};
		}

		const cacheKey = `${idField}|${parentIdField}|${key}`;

		const cached = this.#checkStateCache.get(cacheKey);

		if (cached?.version === this.#checkVersion) {
			return cached.state;
		}

		const descIds = this.getDescendantNodeIds(
			key,
			idField,
			parentIdField
		);

		const state = descIds.length
			? this.getCheckedState(descIds)
			: {
				checked: this.isChecked(key),
				indeterminate: false
			};

		this.#checkStateCache.set(cacheKey, {
			version: this.#checkVersion,
			state
		});

		return state;
	}

	toggleCheck(nodeId, checked, opts = {}) {
		const {
			idField = "id",
			parentIdField = "parentId",
			record = null,
			syncToData = false,
			checkBind = "CHK",
			trueValue = true,
			falseValue = false,
			hasExplicitBoolValues = false,
			updateRowState = true
		} = opts;

		const key = this.#normalizeId(nodeId);
		const oldValue = this.isChecked(key);

		this.setChecked(key, checked);

		const syncPairs = [];
		if (record) syncPairs.push([record, checked]);

		let affectedCount = key ? 1 : 0;

		if (this.#sheet?.isTree && key) {
			const { byId, childrenByParent, parentById } = this.getTreeMaps(idField, parentIdField);
			const descIds = this.#getDescendantIdsWithMaps(key, childrenByParent);
			this.setCheckedMany(descIds, checked);
			affectedCount += descIds.length;

			for (let i = 0; i < descIds.length; i++) {
				const descRec = byId.get(descIds[i]);
				if (descRec) syncPairs.push([descRec, checked]);
			}

			const updatedAncestors = this.#syncAncestorsWithMaps(key, childrenByParent, parentById);
			for (let i = 0; i < updatedAncestors.length; i++) {
				const anc = updatedAncestors[i];
				const ancRec = byId.get(anc.nodeId);
				if (ancRec) syncPairs.push([ancRec, anc.checked]);
			}
		}

		this.#syncRecordsToData(syncPairs, checked, {
			syncToData,
			checkBind,
			trueValue,
			falseValue,
			hasExplicitBoolValues,
			updateRowState
		});

		return {
			oldValue,
			newValue: this.#toStoredValue(checked, trueValue, falseValue, hasExplicitBoolValues),
			affectedCount,
			checkedIds: this.getCheckedIds()
		};
	}

	toggleGroupCheck(leafNodeIds, leafRecords, checked, opts = {}) {
		const ids = Array.isArray(leafNodeIds) ? leafNodeIds : [];
		this.setCheckedMany(ids, checked);

		this.#syncRecordsToData(leafRecords || [], checked, opts);

		return {
			oldValue: null,
			newValue: this.#toStoredValue(
				checked,
				opts.trueValue,
				opts.falseValue,
				opts.hasExplicitBoolValues
			),
			affectedCount: ids.length,
			checkedIds: this.getCheckedIds()
		};
	}
}

export class Tree {
	static #scopedNodeIds = new WeakMap();

	static flatten(
		roots,
		collapsedMap,
		scopeKey = "default",
		isCollapsed = null
	) {
		const result = [];

		Tree.#flattenTree(
			roots,
			collapsedMap,
			0,
			result,
			scopeKey,
			isCollapsed
		);

		return result;
	}

	static flattenChildren(
		node,
		collapsedMap,
		scopeKey = "default",
		isCollapsed = null
	) {
		if (!node?.children?.length) return [];

		return Tree.#flattenTree(
			node.children,
			collapsedMap,
			(node.__depth ?? 0) + 1,
			[],
			scopeKey,
			isCollapsed
		);
	}

	static getNodeId(record, scopeKey = "default") {
		if (!record || typeof record !== "object") return "";
		const perRecord = Tree.#scopedNodeIds.get(record);
		return perRecord?.get(scopeKey) ?? record.__nodeId ?? record.id ?? "";
	}

	static #setNodeId(record, scopeKey, nodeId) {
		if (!record || typeof record !== "object") return;
		let perRecord = Tree.#scopedNodeIds.get(record);
		if (!perRecord) {
			perRecord = new Map();
			Tree.#scopedNodeIds.set(record, perRecord);
		}
		perRecord.set(scopeKey, nodeId);
	}

	static apply(
		rawRecords,
		collapsedMap = new Map(),
		idField,
		parentIdField,
		columns,
		scopeKey = "default",
		isCollapsed = null
	) {
		if (!rawRecords || rawRecords.length === 0) {
			return { headers: [], renderItems: [], maxDepth: 0, roots: [], map: new Map(), validLength: 0 };
		}

		const validRaw = rawRecords.filter(o => !o?.__ng?.deleted);
		const treeData = Tree.buildTree(validRaw, idField, parentIdField, columns, scopeKey);
		const roots = treeData.roots;
		const maxDepth = Tree.#calcMaxDepth(roots, 0);
		const renderItems = [];

		Tree.#flattenTree(
			roots,
			collapsedMap,
			0,
			renderItems,
			scopeKey,
			isCollapsed
		);

		return {
			headers: [],
			renderItems,
			maxDepth,
			roots: treeData.roots,
			map: treeData.map,
			validLength: validRaw.length
		};
	}

	static buildTree(records, idField, parentIdField, columns = [], scopeKey = "default") {
		const map = new Map();
		const roots = [];

		const idIdx = typeof idField === "number" ? idField : columns.indexOf(idField);
		const parentIdIdx = typeof parentIdField === "number" ? parentIdField : columns.indexOf(parentIdField);

		for (let i = 0; i < records.length; i++) {
			const record = records[i];
			if (!record) continue;

			let id = (idIdx >= 0 && record.v)
				? record.v[idIdx]
				: (record[idField] ?? record.id);

			if (id === undefined || id === null || id === "") {
				id = `__empty_id_${i}`;
			}

			const nodeId = String(id);
			Tree.#setNodeId(record, scopeKey, nodeId);
			map.set(nodeId, { record, children: [], __depth: 0 });
		}

		for (let i = 0; i < records.length; i++) {
			const record = records[i];
			if (!record) continue;

			const nodeId = Tree.getNodeId(record, scopeKey);
			const node = map.get(nodeId);
			if (!node) continue;

			const parentId = (parentIdIdx >= 0 && record.v)
				? record.v[parentIdIdx]
				: (record[parentIdField] ?? record.parentId);

			if (parentId !== null && parentId !== undefined && parentId !== "") {
				const parentKey = String(parentId);
				const parent = map.get(parentKey);
				if (parent) {
					parent.children.push(node);
					node.__parentId = parentKey;
				} else {
					roots.push(node);
				}
			} else {
				roots.push(node);
			}
		}

		return { roots, map };
	}

	static #calcMaxDepth(nodes, currentDepth = 0) {
		if (!Array.isArray(nodes) || nodes.length === 0) return currentDepth;

		let max = currentDepth;
		for (let i = 0; i < nodes.length; i++) {
			const node = nodes[i];
			if (node.children?.length > 0) {
				const childMax = Tree.#calcMaxDepth(node.children, currentDepth + 1);
				if (childMax > max) max = childMax;
			}
		}
		return max;
	}

	static #flattenTree(
		nodes,
		collapsedMap,
		depth = 0,
		result = [],
		scopeKey = "default",
		isCollapsed = null
	) {
		if (!Array.isArray(nodes) || nodes.length === 0) {
			return result;
		}

		const stack = [];

		for (let i = nodes.length - 1; i >= 0; i--) {
			stack.push({
				node: nodes[i],
				depth
			});
		}

		while (stack.length > 0) {
			const current = stack.pop();

			const node = current.node;
			const nodeDepth = current.depth;

			node.__depth = nodeDepth;

			const hasChildren = node.children?.length > 0;

			node.__hasChildren = hasChildren;

			const nodeId = String(
				Tree.getNodeId(node.record, scopeKey) ||
				node.record.id ||
				""
			);

			const collapsed = isCollapsed
				? isCollapsed(nodeId)
				: collapsedMap.get(nodeId) === true;

			node.__collapsed = collapsed;

			result.push({
				type: "tree-node",
				record: node.record,
				nodeId,
				depth: nodeDepth,
				hasChildren,
				collapsed
			});

			if (!collapsed && hasChildren) {
				const children = node.children;

				for (let i = children.length - 1; i >= 0; i--) {
					stack.push({
						node: children[i],
						depth: nodeDepth + 1
					});
				}
			}
		}

		return result;
	}
}