export const GROUP_IDX = {
    ID: 0,
    DEPTH: 1,
    NAME: 2,
    CHILDREN: 3,
};

export class GroupingManager {
    #sheet;
    #host;

    #groupColumns = [];
    #groupMap = new Map();
    #collapsedMap = new Map();
    #isApplying = false;

    constructor(sheet) {
        this.#sheet = sheet;
        this.#host = sheet.getRootNode().host;
    }

    get columns() {
        return this.#groupColumns;
    }

    get groupMap() {
        return this.#groupMap;
    }

    setGroupMap(map) {
        this.#groupMap = map;
    }

    get collapsedMap() {
        return this.#collapsedMap;
    }

    /**
     * 특정 깊이 또는 여러 깊이의 접힘 상태 변경.
     *
     * 기존에는 깊이마다 그룹 트리를 다시 생성했지만,
     * 이제 한 번 생성한 트리를 순회한다.
     *
     * @param {number} targetDepth
     * @param {boolean} collapse
     * @param {boolean} includeParents
     */
    #setDepthCollapse(
        targetDepth,
        collapse,
        includeParents = false
    ) {
        const groupColumns = this.#groupColumns;

        if (!groupColumns || groupColumns.length === 0) {
            return;
        }

        const validRaw = this.#sheet.view.getValidRecords
            ? this.#sheet.view.getValidRecords()
            : this.#host.data.getRawRecords();

        const validRecords = validRaw.filter(
            record => record && !record.__ng?.deleted
        );

        const nestedTree = Grouping.buildNestedMap(
            validRecords,
            groupColumns,
            this.#host.fields.get()
        );

        const maxDepth = groupColumns.length - 1;

        const walk = (node, depth, parentId) => {
            if (!(node instanceof Map)) return;

            let counter = 0;

            for (const [, child] of node) {
                const groupId = parentId
                    ? `${parentId}_${counter++}`
                    : `g_${counter++}`;

                const shouldUpdate =
                    targetDepth === null ||
                    targetDepth === undefined ||
                    (includeParents
                        ? depth <= targetDepth
                        : depth === targetDepth);

                if (shouldUpdate) {
                    this.#collapsedMap.set(
                        groupId,
                        collapse
                    );
                }

                if (
                    depth < maxDepth &&
                    child instanceof Map
                ) {
                    walk(
                        child,
                        depth + 1,
                        groupId
                    );
                }
            }
        };

        walk(nestedTree, 0, "");
    }

    /**
     * 그룹 펼치기
     */
    expand = (depth) => {
        if (!this.#sheet.isGroupBy) return;

        if (depth === null || depth === undefined) {
            this.#collapsedMap.clear();
        } else {
            // 선택한 깊이와 상위 그룹까지 펼치기
            this.#setDepthCollapse(
                depth,
                false,
                true
            );
        }

        this.#sheet.invalidate();
    };

    /**
     * 그룹 접기
     */
    collapse(depth) {
        if (!this.#sheet.isGroupBy) return;

        if (depth === null || depth === undefined) {
            // 전체 깊이 한 번에 처리
            this.#setDepthCollapse(
                null,
                true
            );
        } else {
            this.#setDepthCollapse(
                depth,
                true
            );
        }

        this.#sheet.invalidate();
    }

    /**
     * 개별 그룹 접기/펼치기
     */
    toggleGroup(groupId) {
        const currentState =
            this.#collapsedMap.get(groupId) === true;

        this.#collapsedMap.set(
            groupId,
            !currentState
        );

        this.#sheet.invalidate();
    }

    isCollapsed(groupId) {
        return this.#collapsedMap.get(groupId) === true;
    }

    /**
     * 그룹 컬럼 초기화
     */
    initialize = () => {
        const groupColumns = [];

        const sourceTable = this.#sheet.sourceTable;

        if (sourceTable) {
            sourceTable
                .querySelectorAll("tbody tr[group-by]")
                .forEach(($tr) => {
                    groupColumns.push(
                        $tr.getAttribute("group-by")
                    );
                });
        }

        this.#groupColumns = groupColumns;
    };

    apply() {
        if (this.#isApplying) return;

        this.#isApplying = true;

        try {
            this.initialize();
        } finally {
            this.#isApplying = false;
        }

        this.#sheet.scrollToY(0);
        this.#sheet.view.refresh();
    }

    clear() {
        this.#groupColumns = [];
        this.#groupMap.clear();
        this.#collapsedMap.clear();

        this.#isApplying = false;

        this.#sheet.scrollToY(0);
        this.#sheet.view.refresh();
    }

    /**
     * 그룹에 포함된 rowId 배열
     */
    getChildrenRowIds(groupId) {
        return this.#groupMap.get(groupId) || [];
    }

    /**
     * 그룹에 포함된 레코드 배열
     *
     * 기존 API 유지
     */
    getChildrenRecords(groupId) {
        const rowIds = this.getChildrenRowIds(groupId);
        const dataManager = this.#host.data;

        return rowIds
            .map(rowid => dataManager.getArray(rowid))
            .filter(Boolean);
    }
}

export class Grouping {

    static apply(
		rawRecords,
		groupColumns = [],
		fields = [],
		collapsedMap = new Map()
	) {
		if (!groupColumns || groupColumns.length === 0) {
			return {
				headers: [],
				renderItems: [],
				groupMap: new Map()
			};
		}

		const t0 = performance.now();

		const validRaw = rawRecords.filter(
			record => record && !record.__ng?.deleted
		);

		const t1 = performance.now();

		const groupMap = new Map();

		// 그룹 트리 + rowId 캐시 동시 생성
		const { nestedTree, rowIdCache } =
			Grouping.#buildNestedMapWithRowIds(
				validRaw,
				groupColumns,
				fields
			);

		const t2 = performance.now();

		const flatResult = [];
		const renderItems = [];

		Grouping.#flattenTree(
			nestedTree,
			0,
			groupColumns,
			flatResult,
			renderItems,
			groupMap,
			"",
			collapsedMap,
			rowIdCache
		);

		const t3 = performance.now();

        /**
		console.table({
			filter: (t1 - t0).toFixed(2) + " ms",
			buildTreeWithRowIds: (t2 - t1).toFixed(2) + " ms",
			flattenTree: (t3 - t2).toFixed(2) + " ms",
			total: (t3 - t0).toFixed(2) + " ms",
			records: validRaw.length,
			groups: groupMap.size,
			renderItems: renderItems.length
		}); */

		return {
			headers: flatResult,
			renderItems,
			groupMap
		};
	}

    /**
     * 그룹 트리 -> 화면 표시 목록
     */
    static #flattenTree(
        mapOrArray,
        depth,
        groupColumns,
        resultArr,
        renderItems,
        groupMap,
        parentId,
        collapsedMap,
        rowIdCache
    ) {
        let counter = 0;

        const isLastLevel =
            depth === groupColumns.length - 1;

        for (const [groupKey, child] of mapOrArray) {
            const groupId = parentId
                ? `${parentId}_${counter++}`
                : `g_${counter++}`;

            const isCollapsed =
                collapsedMap.get(groupId) === true;

            const rowIds =
                rowIdCache.get(child) || [];

            groupMap.set(groupId, rowIds);

            const groupRecord = [];

            groupRecord[GROUP_IDX.ID] = groupId;
            groupRecord[GROUP_IDX.DEPTH] = depth;
            groupRecord[GROUP_IDX.NAME] = groupKey;
            groupRecord[GROUP_IDX.CHILDREN] = rowIds;

            resultArr.push(groupRecord);

            renderItems.push({
                type: "group",
                record: groupRecord,
                groupId,
                collapsed: isCollapsed
            });

            // 접힌 그룹은 하위 항목을 표시하지 않음
            if (isCollapsed) continue;

            if (
                !isLastLevel &&
                child instanceof Map
            ) {
                Grouping.#flattenTree(
                    child,
                    depth + 1,
                    groupColumns,
                    resultArr,
                    renderItems,
                    groupMap,
                    groupId,
                    collapsedMap,
                    rowIdCache
                );
            } else if (Array.isArray(child)) {
                // 마지막 그룹은 이미 record[]
                for (let i = 0; i < child.length; i++) {
                    const record = child[i];

                    resultArr.push(record);

                    renderItems.push({
                        type: "data",
                        record,
                        groupId
                    });
                }
            }
        }
    }

    /**
     * 그룹 트리 생성 (외부 호출용)
     */
    static buildNestedMap(
        records,
        groupColumns,
        fields
    ) {
        return Grouping.#buildNestedMap(
            records,
            groupColumns,
            fields
        );
    }

    /**
     * 중간 레코드 배열 없이 그룹 트리 생성
     */
    static #buildNestedMap(
        records,
        groupColumns,
        fields
    ) {
        const depthCount = groupColumns.length;

        const rootMap = new Map();

        if (!depthCount || !records?.length) {
            return rootMap;
        }

        const colIndices = new Array(depthCount);

        for (let d = 0; d < depthCount; d++) {
            colIndices[d] = fields.indexOf(
                groupColumns[d]
            );
        }

        for (let i = 0; i < records.length; i++) {
            const record = records[i];

            if (!record) continue;

            let currentMap = rootMap;

            for (let d = 0; d < depthCount; d++) {
                const colIdx = colIndices[d];

                const key = colIdx >= 0
                    ? record.v[colIdx]
                    : "(Unknown)";

                const isLastDepth =
                    d === depthCount - 1;

                if (isLastDepth) {
                    let bucket = currentMap.get(key);

                    if (bucket === undefined) {
                        bucket = [];
                        currentMap.set(key, bucket);
                    }

                    bucket.push(record);
                } else {
                    let nextMap = currentMap.get(key);

                    if (nextMap === undefined) {
                        nextMap = new Map();
                        currentMap.set(key, nextMap);
                    }

                    currentMap = nextMap;
                }
            }
        }

        return rootMap;
    }

    /**
     * 그룹 노드별 rowId 캐시 생성
     *
     * WeakMap:
     * Map | record[] -> rowId[]
     */
    static #buildRowIdCache(nestedTree) {
        const cache = new WeakMap();

        const walk = (node) => {
            // 마지막 그룹
            if (Array.isArray(node)) {
                const rowIds = new Array(node.length);

                for (let i = 0; i < node.length; i++) {
                    const record = node[i];

                    rowIds[i] =
                        record.__ng?.rowid ??
                        record.m?._?.[0];
                }

                cache.set(node, rowIds);

                return rowIds;
            }

            // 중간 그룹
            if (node instanceof Map) {
                const rowIds = [];

                for (const child of node.values()) {
                    const childIds = walk(child);

                    for (
                        let i = 0;
                        i < childIds.length;
                        i++
                    ) {
                        rowIds.push(childIds[i]);
                    }
                }

                cache.set(node, rowIds);

                return rowIds;
            }

            return [];
        };

        walk(nestedTree);

        return cache;
    }

	static #buildNestedMapWithRowIds(
		records,
		groupColumns,
		fields
	) {
		const depthCount = groupColumns.length;

		const rootMap = new Map();
		const rowIdCache = new WeakMap();

		if (!depthCount || !records?.length) {
			return {
				nestedTree: rootMap,
				rowIdCache
			};
		}

		const colIndices = new Array(depthCount);

		for (let d = 0; d < depthCount; d++) {
			colIndices[d] = fields.indexOf(groupColumns[d]);
		}

		for (let i = 0; i < records.length; i++) {
			const record = records[i];

			if (!record) continue;

			const rowId =
				record.__ng?.rowid ??
				record.m?._?.[0];

			let currentMap = rootMap;

			for (let d = 0; d < depthCount; d++) {
				const colIdx = colIndices[d];

				const key = colIdx >= 0
					? record.v[colIdx]
					: "(Unknown)";

				const isLastDepth =
					d === depthCount - 1;

				let child = currentMap.get(key);

				if (child === undefined) {
					child = isLastDepth
						? []
						: new Map();

					currentMap.set(key, child);

					rowIdCache.set(child, []);
				}

				// 현재 그룹의 rowId 저장
				rowIdCache.get(child).push(rowId);

				if (isLastDepth) {
					child.push(record);
				} else {
					currentMap = child;
				}
			}
		}

		return {
			nestedTree: rootMap,
			rowIdCache
		};
	}
}