import { trace } from "@nopeer";
import { NINE_TABLE } from "@/core/constants.js";
import { GROUP_IDX } from "@/data/Grouping.js";

import { VirtualScrollCalculator } from "@/core/scroll/VirtualScrollCalculator.js";
import { CellRenderScheduler } from "@/core/scroll/CellRenderScheduler.js";
import { RowPoolRenderer } from "@/core/scroll/RowPoolRenderer.js";

export class RowManager {

    #host;
    #sheet;
    #bodyViewport = null;

    #sheetHeight = 0;
    #sheetWidth = 0;

    #chchedAllRecords;

    #resizeObserver = null;

    #isProgrammaticScroll = false;

    #isHandlingScroll = false;
    #scrollQueue = [];

    #cellScheduler;
    #rowPool;

    #scrollPerfSamples = [];
    #debugPrinted = false;
    #perfCount = 0;

    // 그룹바이 캐시
    #groupedPrefixSum = null;
    #groupedPrefixSumItemsRef = null;
    #groupedPrefixSumLen = -1;
    #lastGroupedStartIndex = -1;
    #lastGroupedScrollHolderHeight = null;
    #lastGroupedTransform = null;

    // 트리 캐시
    #cachedTreeFixedHeight = null;
    #lastTreeScrollHolderHeight = null;
    #lastTreeTransform = null;

    constructor(sheet) {
        this.#host = sheet.getRootNode().host;
        this.#sheet = sheet;

        this.#cellScheduler = new CellRenderScheduler(sheet);
        this.#rowPool = new RowPoolRenderer(sheet);

        this.#initResizeObserver();
    }

    get cellScheduler() { return this.#cellScheduler; }
    get rowPool() { return this.#rowPool; }

    #getBodyViewport = () => {
        if (!this.#bodyViewport || !this.#bodyViewport.isConnected) {
            this.#bodyViewport = this.#sheet.querySelector('.ng-sheet-body');
        }
        return this.#bodyViewport;
    };

    #invalidateLayoutCaches = () => {
        this.#groupedPrefixSum = null;
        this.#groupedPrefixSumItemsRef = null;
        this.#groupedPrefixSumLen = -1;
        this.#lastGroupedStartIndex = -1;
        this.#cachedTreeFixedHeight = null;
    };

    #ensureGroupedPrefixSum = (allRenderItems, force = false) => {
        const len = allRenderItems.length;

        if (
            !force &&
            this.#groupedPrefixSum &&
            this.#groupedPrefixSumItemsRef === allRenderItems &&
            this.#groupedPrefixSumLen === len
        ) {
            return this.#groupedPrefixSum;
        }

        const baseHeight = this.#sheet.template.height || 0;
        const groupHeight = this.#sheet.template.group?.height || 0;
        const dataRowsHeight =
            baseHeight - groupHeight > 0
                ? baseHeight - groupHeight
                : baseHeight;
        const heightsByDepth = this.#sheet.template.heights;

        const prefixSum = new Float64Array(len + 1);

        for (let i = 0; i < len; i++) {
            const item = allRenderItems[i];
            let h = dataRowsHeight;

            if (item.type === 'group') {
                const depth = item.record?.[GROUP_IDX.DEPTH] ?? 0;
                h = heightsByDepth?.[depth] ?? groupHeight ?? baseHeight;
            }

            prefixSum[i + 1] = prefixSum[i] + h;
        }

        this.#groupedPrefixSum = prefixSum;
        this.#groupedPrefixSumItemsRef = allRenderItems;
        this.#groupedPrefixSumLen = len;

        return prefixSum;
    };

    // =========================================================
    // Column Width Cache
    // =========================================================

    invalidateColWidths = () => {
        this.#cellScheduler.invalidateColWidths();
    };

    // =========================================================
    // Scroll Queue
    // =========================================================

    #enqueueScroll = (scrollTop, force = false) => {
        this.#scrollQueue = [{ scrollTop, force }];

        if (this.#isHandlingScroll) {
            return;
        }

        this.#drainScrollQueue();
    };

    #drainScrollQueue = () => {
        if (this.#isHandlingScroll) return;

        this.#isHandlingScroll = true;

        try {
            while (this.#scrollQueue.length > 0) {
                const latest = this.#scrollQueue.pop();

                this.#scrollQueue.length = 0;

                this.#handleScroll(
                    latest.scrollTop,
                    latest.force
                );
            }
        } finally {
            this.#isHandlingScroll = false;
        }
    };

    getRowHeight() {
        return this.#sheet.template.height;
    }

    // =========================================================
    // Refresh
    // =========================================================

    refresh = (force = false) => {
        if (!this.#sheet.classList.contains('active')) {
            return;
        }

        const bodyViewport = this.#getBodyViewport();
        if (!bodyViewport) return;

        if (force) {
            this.#cellScheduler.invalidateColWidths();
            this.#cellScheduler.invalidateDataCache();
            this.#invalidateLayoutCaches();
        }

        const rowHeight = this.#sheet.template.height;

        if (!rowHeight || rowHeight <= 0) {
            return;
        }

        this.#chchedAllRecords = this.#host.data.getArray();

        this.#enqueueScroll(
            bodyViewport.scrollTop,
            force
        );

        this.#rowPool.refreshFixed();

        this.#sheet
            .querySelector('nine-table-vscrollbar')
            ?.refresh();
    };

    // =========================================================
    // Normal Virtual Scroll
    // =========================================================

    #handleScroll = (scrollTop, force = false) => {

        const perf = {};
        const totalStart = performance.now();

        const measure = (name, fn) => {
            const start = performance.now();

            try {
                return fn();
            } finally {
                perf[name] = performance.now() - start;
            }
        };

        const finish = (status = 'rendered') => {
            perf.total = performance.now() - totalStart;

            this.#scrollPerfSamples.push({
                status,
                ...perf
            });

            if (this.#scrollPerfSamples.length < 20) {
                return;
            }

            const samples = this.#scrollPerfSamples;
            this.#scrollPerfSamples = [];

            const keys = [
                'data',
                'layout',
                'calculate',
                'transform',
                'columnRange',
                'bindLeft',
                'bindBody',
                'bindRight',
                'selection',
                'idle',
                'total'
            ];

            const result = {};

            for (const key of keys) {
                const values = samples
                    .map(sample => sample[key])
                    .filter(Number.isFinite);

                if (!values.length) continue;

                const sum = values.reduce(
                    (a, b) => a + b,
                    0
                );

                result[key] = {
                    avg: +(sum / values.length).toFixed(3),
                    max: +Math.max(...values).toFixed(3),
                    min: +Math.min(...values).toFixed(3),
                    count: values.length
                };
            }

            // console.table(result);
        };

        // -----------------------------------------------------
        // 1. Row Height
        // -----------------------------------------------------

        const rowHeight = this.#sheet.template.height;

        if (!rowHeight || rowHeight <= 0) {
            finish('invalid-height');
            return;
        }

        if (this.#sheet.isGroupBy) {
            this.#handleGroupedScroll(scrollTop, force);
            finish('grouped');
            return;
        }

        if (this.#sheet.isTree) {
            this.#handleTreeScroll(scrollTop, force);
            finish('tree');
            return;
        }

        // -----------------------------------------------------
        // 2. Data
        // -----------------------------------------------------

        const viewRecords = measure('data', () => {
            return this.#sheet.view.getArray() || [];
        });

        const totalCount = viewRecords.length;

        if (totalCount === 0) {
            this.#sheet.elements.scrollHolder.style.height = '0px';
            this.#rowPool.hideAllRows();

            finish('empty');
            return;
        }

        // -----------------------------------------------------
        // 3. Layout
        // -----------------------------------------------------

        const { fixedHeight, viewHeight } = measure(
            'layout',
            () => ({
                fixedHeight: this.#sheet.template.fixedHeight,
                viewHeight: this.#sheet.elements.viewport.offsetHeight
            })
        );

        // -----------------------------------------------------
        // 4. Virtual Scroll Calculation
        // -----------------------------------------------------

        const {
            virtualHeight,
            startIndex,
            offsetY
        } = measure('calculate', () => {

            const rawTotalHeight = Math.max(
                totalCount * rowHeight -
                (viewHeight - fixedHeight - rowHeight) -
                rowHeight,
                0
            );

            return VirtualScrollCalculator.calcFixedMetrics({
                totalCount,
                rowHeight,
                rawTotalHeight,
                scrollTop
            });
        });

        // -----------------------------------------------------
        // 5. Transform
        // -----------------------------------------------------

        measure('transform', () => {

            this.#sheet.elements.scrollHolder.style.height =
                `${virtualHeight}px`;

            const transform =
                `translate3d(0px, -${offsetY}px, 0px)`;

            const { left, body, right } = this.#sheet.elements;

            if (left?.tbody?.body) {
                left.tbody.body.style.transform = transform;
            }

            if (body?.tbody?.body) {
                body.tbody.body.style.transform = transform;
            }

            if (right?.tbody?.body) {
                right.tbody.body.style.transform = transform;
            }
        });

        // -----------------------------------------------------
        // 6. Current Start Index
        // -----------------------------------------------------

        const firstTr = this.#rowPool.firstTr;

        const currentStartIndex =
            firstTr &&
            firstTr.dataset.index !== undefined &&
            firstTr.dataset.index !== 'null'
                ? parseInt(firstTr.dataset.index, 10)
                : -1;

        if (!force && currentStartIndex === startIndex) {
            finish('same-index');
            return;
        }

        // -----------------------------------------------------
        // 7. Column Range
        // -----------------------------------------------------

        const currentGen =
            this.#cellScheduler.nextGeneration();

        const visibleColRange = measure(
            'columnRange',
            () => this.#cellScheduler.getVisibleColRange()
        );

        // -----------------------------------------------------
        // 8. Row Binding
        // -----------------------------------------------------
        const bodies = [
            this.#sheet.elements.left?.tbody?.body,
            this.#sheet.elements.body?.tbody?.body,
            this.#sheet.elements.right?.tbody?.body
        ];

        const sectionNames = [
            'bindLeft',
            'bindBody',
            'bindRight'
        ];

        bodies.forEach(($tbody, tbodyIdx) => {

            if (!$tbody?.trs) return;

            const isBodySection = tbodyIdx === 1;

            measure(sectionNames[tbodyIdx], () => {

                const trs = $tbody.trs;
                const templateLength =
                    this.#sheet.template.length || 1;

                for (let index = 0; index < trs.length; index++) {

                    const $tr = trs[index];

                    const dataIndex =
                        startIndex +
                        Math.floor(index / templateLength);

                    if (dataIndex >= totalCount) {
                        $tr.classList.add('hidden');

                        $tr.dataset.matrixRow = null;
                        $tr.dataset.row = null;
                        $tr.dataset.index = null;
                        $tr._hasBoundData = false;
                        $tr.data = null;

                        continue;
                    }

                    const record = viewRecords[dataIndex];

                    if (!record) {
                        $tr.classList.add('hidden');
                        $tr._hasBoundData = false;
                        $tr.data = null;
                        continue;
                    }

                    const rowid =
                        record.m._[NINE_TABLE.META.INDEX.ROWID];

                    $tr.classList.remove('hidden');

                    this.#cellScheduler.bindRow(
                        $tr,
                        record,
                        rowid,
                        dataIndex,
                        currentGen,
                        false,
                        isBodySection ? visibleColRange : null
                    );
                }
            });
        });

        // -----------------------------------------------------
        // 9. Selection
        // -----------------------------------------------------

        measure('selection', () => {
            this.#sheet.selection.refresh();
        });

        // -----------------------------------------------------
        // 10. Idle
        // -----------------------------------------------------

        measure('idle', () => {
            this.#cellScheduler.scheduleIdleSync();
        });

        // -----------------------------------------------------
        // 11. Performance
        // -----------------------------------------------------

        if (++this.#perfCount >= 20) {
            this.#perfCount = 0;
            this.#cellScheduler.printColumnPerformance();
        }

        finish();
    };

    // =========================================================
    // Group Helpers
    // =========================================================

    #getPreviousSiblingGroupId = (groupId) => {
        if (!groupId) return null;

        const parts = groupId.split('_');
        const lastIdx = parts.length - 1;
        const lastVal = parseInt(parts[lastIdx], 10);

        if (lastVal > 0) {
            const siblingParts = [...parts];
            siblingParts[lastIdx] = lastVal - 1;

            return siblingParts.join('_');
        }

        return null;
    };

    #getRootAncestorGroupId = (groupId) => {
        if (!groupId) return null;

        const parts = groupId.split('_');

        if (parts.length > 2) {
            return parts.slice(0, 2).join('_');
        }

        return groupId;
    };

    #getAllAncestorGroupIds = (groupId) => {
        if (!groupId) return [];

        const parts = groupId.split('_');
        const ancestors = [];

        for (let i = 2; i < parts.length; i++) {
            ancestors.push(
                parts.slice(0, i).join('_')
            );
        }

        return ancestors;
    };

    #getLastDescendantGroupIds = (groupId, allRenderItems) => {
        if (!groupId || !allRenderItems) return [];

        const descendantIds = [];
        let currentId = groupId;

        while (true) {
            const prefix = currentId + '_';
            const currentDepth = currentId.split('_').length;

            const children = allRenderItems.filter(item => {
                if (!item.groupId || item.type !== 'group') {
                    return false;
                }

                if (!item.groupId.startsWith(prefix)) {
                    return false;
                }

                return item.groupId.split('_').length ===
                    currentDepth + 1;
            });

            if (children.length === 0) break;

            children.sort((a, b) => {
                const partsA = a.groupId.split('_');
                const partsB = b.groupId.split('_');

                return (
                    parseInt(partsB.at(-1), 10) -
                    parseInt(partsA.at(-1), 10)
                );
            });

            const youngestChildId = children[0].groupId;

            descendantIds.push(youngestChildId);
            currentId = youngestChildId;
        }

        return descendantIds;
    };

    #getParentGroupIds = (renderedItems, allRenderItems) => {
        const headerGroupIds = [];

        const firstItem = renderedItems[0];

        if (!firstItem?.groupId) {
            return headerGroupIds;
        }

        const parts = firstItem.groupId.split('_');

        if (firstItem.type === 'data') {

            for (let i = 1; i < parts.length; i++) {
                headerGroupIds.push(
                    parts.slice(0, i + 1).join('_')
                );
            }

        } else {

            const siblingGroupId =
                this.#getPreviousSiblingGroupId(firstItem.groupId);

            if (siblingGroupId) {

                headerGroupIds.push(
                    ...this.#getAllAncestorGroupIds(siblingGroupId)
                );

                headerGroupIds.push(siblingGroupId);

                headerGroupIds.push(
                    ...this.#getLastDescendantGroupIds(
                        siblingGroupId,
                        allRenderItems
                    )
                );

            } else {

                headerGroupIds.push(
                    ...this.#getAllAncestorGroupIds(firstItem.groupId)
                );
            }
        }

        headerGroupIds.sort(
            (a, b) => a.length - b.length || a.localeCompare(b)
        );

        return headerGroupIds;
    };

    #isShouldHoldHeader = (renderedItems) => {
        return false;
    };

    #findScrollTargetTrs = (renderedItems, allRenderItems) => {

        const activeFooterTrs = Array.from(
            this.#sheet.querySelectorAll(
                '.ng-container-body thead.foot tr'
            )
        ).filter(tr =>
            !tr.classList.contains('hidden') &&
            tr.dataset.groupId
        );

        if (!activeFooterTrs.length) return [];

        const visibleTrs = Array.from(
            this.#sheet.querySelectorAll(
                '.ng-container-body tbody.body tr'
            )
        );

        const firstRealTr = visibleTrs.find(
            tr => !tr.classList.contains('hidden')
        );

        if (!firstRealTr) return [];

        const theadFoot = this.#sheet.querySelector(
            '.ng-container-body thead.foot'
        );

        if (!theadFoot) return [];

        const distance = Math.max(
            0,
            theadFoot.getBoundingClientRect().bottom -
            firstRealTr.getBoundingClientRect().top
        );

        if (distance === 0) return [];

        const targets = [];

        for (const tr of activeFooterTrs) {
            const groupId = tr.dataset.groupId;

            const headerItem = allRenderItems.find(
                item => item.groupId === groupId
            );

            if (!headerItem) continue;

            const headerDepth =
                headerItem.record[GROUP_IDX.DEPTH];

            const firstItem = renderedItems[0];
            if (!firstItem) continue;

            const firstItemDepth =
                firstItem.type === 'group'
                    ? firstItem.record[GROUP_IDX.DEPTH]
                    : headerDepth;

            if (headerDepth >= firstItemDepth) {
                targets.push({
                    tr,
                    depth: headerDepth,
                    distance
                });
            }
        }

        return targets;
    };

    #adjustHeaderGroup = (renderedItems, allRenderItems) => {

        const firstItem = renderedItems[0];

        const activeFooterTrs = Array.from(
            this.#sheet.querySelectorAll(
                '.ng-container-body thead.foot tr'
            )
        ).filter(tr =>
            !tr.classList.contains('hidden') &&
            tr.dataset.groupId
        );

        const lastFooterTr =
            activeFooterTrs[activeFooterTrs.length - 1];

        const lastHeaderGroupId =
            lastFooterTr?.dataset.groupId;

        const lastHeaderItem = lastHeaderGroupId
            ? allRenderItems.find(
                item => item.groupId === lastHeaderGroupId
            )
            : null;

        const headerTrs = this.#sheet.querySelectorAll(
            'thead.foot tr'
        );

        headerTrs.forEach(tr => {
            tr.style.transform = '';
        });

        if (!lastHeaderItem || !firstItem) return;

        const lastHeaderDepth =
            lastHeaderItem.record[GROUP_IDX.DEPTH];

        const firstItemDepth =
            firstItem.type === 'group'
                ? firstItem.record[GROUP_IDX.DEPTH]
                : lastHeaderDepth;

        if (lastHeaderDepth < firstItemDepth) return;

        const visibleTrs = Array.from(
            this.#sheet.querySelectorAll(
                '.ng-container-body tbody.body tr'
            )
        );

        const firstRealTr = visibleTrs.find(
            tr => !tr.classList.contains('hidden')
        );

        if (!firstRealTr) return;

        const theadFoot = this.#sheet.querySelector(
            '.ng-container-body thead.foot'
        );

        if (!theadFoot) return;

        const distance = Math.max(
            0,
            theadFoot.getBoundingClientRect().bottom -
            firstRealTr.getBoundingClientRect().top
        );

        headerTrs.forEach(tr => {
            if (tr.sectionRowIndex === lastHeaderDepth) {
                tr.style.transform =
                    `translateY(-${distance}px)`;
            }
        });
    };

    // =========================================================
    // Grouped Scroll (Prefix Sum + Binary Search + Early Return)
    // =========================================================

    #handleGroupedScroll = (scrollTop, force = false) => {

        const allRenderItems =
            this.#sheet.view.getArray() || [];

        const totalVirtualCount = allRenderItems.length;

        if (totalVirtualCount === 0) {
            this.#sheet.elements.scrollHolder.style.height = '0px';
            this.#lastGroupedScrollHolderHeight = '0px';
            this.#lastGroupedStartIndex = -1;

            this.#rowPool.hideAllRows();
            return;
        }

        const templateLength =
            this.#sheet.template.length || 1;

        const prefixSum = this.#ensureGroupedPrefixSum(allRenderItems, force);

        const viewHeight =
            this.#sheet.viewport?.height ||
            this.#sheetHeight ||
            this.#getBodyViewport()?.offsetHeight ||
            0;

        const fixedHeight =
            this.#sheet.viewport?.fixedHeight || 0;

        const {
            virtualHeight,
            startIndex,
            offsetY
        } = VirtualScrollCalculator.calcVariableMetricsByPrefixSum({
            prefixSum,
            viewHeight,
            fixedHeight,
            scrollTop
        });

        const nextHeightStr = `${virtualHeight}px`;

        if (this.#lastGroupedScrollHolderHeight !== nextHeightStr) {
            this.#sheet.elements.scrollHolder.style.height =
                nextHeightStr;

            this.#lastGroupedScrollHolderHeight = nextHeightStr;
        }

        const nextTransform =
            `translate3d(0px, -${offsetY}px, 0px)`;

        if (this.#lastGroupedTransform !== nextTransform) {
            const { left, body, right } = this.#sheet.elements;

            if (left?.tbody?.body) {
                left.tbody.body.style.transform = nextTransform;
            }

            if (body?.tbody?.body) {
                body.tbody.body.style.transform = nextTransform;
            }

            if (right?.tbody?.body) {
                right.tbody.body.style.transform = nextTransform;
            }

            this.#lastGroupedTransform = nextTransform;
        }

        // 미세 스크롤로 startIndex가 변하지 않았다면 바인딩 전체 스킵
        if (!force && this.#lastGroupedStartIndex === startIndex) {
            return;
        }

        this.#lastGroupedStartIndex = startIndex;

        const currentGen =
            this.#cellScheduler.nextGeneration();

        const visibleColRange =
            this.#cellScheduler.getVisibleColRange();

        const bodies = [
            this.#sheet.elements.left?.tbody?.body,
            this.#sheet.elements.body?.tbody?.body,
            this.#sheet.elements.right?.tbody?.body
        ];

        for (let b = 0; b < bodies.length; b++) {
            const tbody = bodies[b];

            if (!tbody?.trs) continue;

            const range =
                b === 1 ? visibleColRange : null;

            const trs = tbody.trs;

            for (let i = 0; i < trs.length; i += templateLength) {

                const itemIndex =
                    Math.floor(i / templateLength);

                const dataIndex = startIndex + itemIndex;
                const item = dataIndex < totalVirtualCount
                    ? allRenderItems[dataIndex]
                    : null;

                const chunkEnd = Math.min(
                    trs.length,
                    i + templateLength
                );

                if (!item) {
                    for (let k = i; k < chunkEnd; k++) {
                        const tr = trs[k];

                        tr.classList.add('hidden');
                        tr.dataset.matrixRow = null;
                        tr.dataset.row = null;
                        tr.dataset.index = null;
                        tr._hasBoundData = false;
                        tr._rawGroup = null;
                        tr.data = null;
                    }

                    continue;
                }

                const isGroup = item.type === 'group';

                const groupDepth = isGroup
                    ? item.record?.[GROUP_IDX.DEPTH] ?? 0
                    : -1;

                const rowid = !isGroup
                    ? item.record?.m?._?.[
                        NINE_TABLE.META.INDEX.ROWID
                    ] ?? ''
                    : '';

                for (
                    let subIdx = 0;
                    subIdx < chunkEnd - i;
                    subIdx++
                ) {
                    const tr = trs[i + subIdx];

                    const isTrGroup =
                        tr.hasAttribute('group-by');

                    tr.dataset.virtualIndex = dataIndex;
                    tr.dataset.row = isGroup ? '' : dataIndex;

                    if (isGroup) {
                        if (isTrGroup && subIdx === groupDepth) {
                            tr.classList.remove('hidden');

                            this.#cellScheduler.bindGroupRow(
                                tr,
                                this.#chchedAllRecords,
                                item.record,
                                dataIndex,
                                currentGen,
                                false,
                                range
                            );
                        } else {
                            tr.classList.add('hidden');

                            tr.dataset.matrixRow = null;
                            tr.dataset.row = null;
                            tr.dataset.index = null;
                            tr._hasBoundData = false;
                            tr._rawGroup = null;
                            tr.data = null;
                        }
                    } else {
                        if (!isTrGroup) {
                            tr.classList.remove('hidden');

                            this.#cellScheduler.bindRow(
                                tr,
                                item.record,
                                rowid,
                                dataIndex,
                                currentGen,
                                false,
                                range
                            );
                        } else {
                            tr.classList.add('hidden');

                            tr.dataset.matrixRow = null;
                            tr.dataset.row = null;
                            tr.dataset.index = null;
                            tr._hasBoundData = false;
                            tr._rawGroup = null;
                            tr.data = null;
                        }
                    }
                }
            }
        }

        this.#sheet.selection.refresh();
        this.#cellScheduler.scheduleIdleSync();
    };

    // =========================================================
    // Tree Scroll (Cached Layout Metrics)
    // =========================================================

    #handleTreeScroll = (scrollTop, force = false) => {

        const allRenderItems =
            this.#sheet.view.getArray() || [];

        const totalCount = allRenderItems.length;

        if (totalCount === 0) {
            this.#sheet.elements.scrollHolder.style.height = '0px';
            this.#lastTreeScrollHolderHeight = '0px';

            this.#rowPool.hideAllRows();
            return;
        }

        const rowHeight = this.#sheet.template.height;
        if (!rowHeight || rowHeight <= 0) return;

        const bodyViewport = this.#getBodyViewport();
        if (!bodyViewport) return;

        // 강제 리플로우(offsetHeight) 제거: 캐싱된 fixedHeight / viewHeight 사용
        if (force || this.#cachedTreeFixedHeight === null) {
            this.#cachedTreeFixedHeight =
                this.#sheet.template.fixedHeight ??
                ((this.#sheet.elements.body.thead?.offsetHeight || 0) +
                 (this.#sheet.elements.body.tfoot?.offsetHeight || 0) +
                 (this.#sheet.elements.body.tbody.head?.offsetHeight || 0));
        }

        const fixedHeight = this.#cachedTreeFixedHeight;
        const viewHeight =
            this.#sheet.elements.viewport?.offsetHeight ||
            this.#sheetHeight ||
            0;

        const rawTotalHeight = Math.max(
            totalCount * rowHeight -
            (viewHeight - fixedHeight - rowHeight) -
            rowHeight,
            0
        );

        const {
            virtualHeight,
            startIndex,
            offsetY
        } = VirtualScrollCalculator.calcFixedMetrics({
            totalCount,
            rowHeight,
            rawTotalHeight,
            scrollTop
        });

        const nextHeightStr = `${virtualHeight}px`;

        if (this.#lastTreeScrollHolderHeight !== nextHeightStr) {
            this.#sheet.elements.scrollHolder.style.height =
                nextHeightStr;

            this.#lastTreeScrollHolderHeight = nextHeightStr;
        }

        const nextTransform =
            `translate3d(0px, -${offsetY}px, 0px)`;

        if (this.#lastTreeTransform !== nextTransform) {
            const { left, body, right } = this.#sheet.elements;

            if (left?.tbody?.body) {
                left.tbody.body.style.transform = nextTransform;
            }

            if (body?.tbody?.body) {
                body.tbody.body.style.transform = nextTransform;
            }

            if (right?.tbody?.body) {
                right.tbody.body.style.transform = nextTransform;
            }

            this.#lastTreeTransform = nextTransform;
        }

        const firstTr = this.#rowPool.firstTr;

        const currentStartIndex =
            firstTr &&
            firstTr.dataset.index !== undefined &&
            firstTr.dataset.index !== 'null'
                ? parseInt(firstTr.dataset.index, 10)
                : -1;

        if (!force && currentStartIndex === startIndex) {
            return;
        }

        const templateLength =
            this.#sheet.template.length || 1;

        const currentGen =
            this.#cellScheduler.nextGeneration();

        const visibleColRange =
            this.#cellScheduler.getVisibleColRange();

        const bodies = [
            this.#sheet.elements.left?.tbody?.body,
            this.#sheet.elements.body?.tbody?.body,
            this.#sheet.elements.right?.tbody?.body
        ];

        for (let b = 0; b < bodies.length; b++) {
            const tbody = bodies[b];

            if (!tbody?.trs) continue;

            const range =
                b === 1 ? visibleColRange : null;

            const trs = tbody.trs;

            for (let i = 0; i < trs.length; i++) {
                const tr = trs[i];

                const itemIndex =
                    Math.floor(i / templateLength);

                const dataIndex = startIndex + itemIndex;
                const item = dataIndex < totalCount
                    ? allRenderItems[dataIndex]
                    : null;

                if (!item) {
                    tr.classList.add('hidden');

                    tr.dataset.matrixRow = null;
                    tr.dataset.row = null;
                    tr.dataset.index = null;
                    tr._hasBoundData = false;
                    tr._rawGroup = null;
                    tr.data = null;

                    continue;
                }

                tr.classList.remove('hidden');

                const rowid =
                    item.record?.m?._?.[
                        NINE_TABLE.META.INDEX.ROWID
                    ] ?? '';

                this.#cellScheduler.bindTreeRow(
                    tr,
                    item,
                    rowid,
                    dataIndex,
                    currentGen,
                    false,
                    range
                );
            }
        }

        this.#sheet.selection.refresh();
        this.#cellScheduler.scheduleIdleSync();
    };
    refreshTreeVisibility = () => {
        if (!this.#sheet.isTree) return;

        const viewport = this.#getBodyViewport();
        if (!viewport) return;

        this.#chchedAllRecords = this.#host.data.getArray();

        this.#enqueueScroll(
            viewport.scrollTop,
            true
        );
    };

    // =========================================================
    // Scroll To Index
    // =========================================================

    scrollToIndex = (index) => {

        const bodyViewport = this.#getBodyViewport();

        const viewRecords =
            this.#sheet.view.getArray() || [];

        const totalCount = viewRecords.length;

        if (!bodyViewport || totalCount === 0) return;

        const clampedIndex = Math.max(
            0,
            Math.min(index, totalCount - 1)
        );

        const maxScrollTop = Math.max(
            0,
            bodyViewport.scrollHeight - bodyViewport.clientHeight
        );

        let targetScrollTop = 0;

        if (this.#sheet.isGroupBy) {
            const prefixSum = this.#ensureGroupedPrefixSum(viewRecords, false);
            const rawOffset = prefixSum[clampedIndex];

            const viewHeight =
                this.#sheet.viewport?.height ||
                this.#sheetHeight ||
                bodyViewport.offsetHeight ||
                0;

            const fixedHeight =
                this.#sheet.viewport?.fixedHeight || 0;

            const { virtualHeight, rawTotalHeight } =
                VirtualScrollCalculator.calcVariableMetricsByPrefixSum({
                    prefixSum,
                    viewHeight,
                    fixedHeight,
                    scrollTop: 0
                });

            targetScrollTop = rawTotalHeight > 0
                ? (rawOffset / rawTotalHeight) * virtualHeight
                : 0;

        } else {

            const rowHeight = this.#sheet.template.height;
            if (!rowHeight || rowHeight <= 0) return;

            const fixedHeight =
                this.#cachedTreeFixedHeight ??
                this.#sheet.template.fixedHeight ??
                ((this.#sheet.elements.body.thead?.offsetHeight || 0) +
                 (this.#sheet.elements.body.tfoot?.offsetHeight || 0) +
                 (this.#sheet.elements.body.tbody.head?.offsetHeight || 0));

            const viewHeight =
                this.#sheetHeight ||
                bodyViewport.offsetHeight ||
                0;

            const rawTotalHeight = Math.max(
                totalCount * rowHeight -
                (viewHeight - fixedHeight - rowHeight) -
                rowHeight,
                0
            );

            const { virtualHeight } =
                VirtualScrollCalculator.calcFixedMetrics({
                    totalCount,
                    rowHeight,
                    rawTotalHeight,
                    scrollTop: 0
                });

            const rawOffset =
                clampedIndex * rowHeight;

            targetScrollTop = rawTotalHeight > 0
                ? (rawOffset / rawTotalHeight) * virtualHeight
                : 0;
        }

        targetScrollTop = Math.max(
            0,
            Math.min(targetScrollTop, maxScrollTop)
        );

        this.#isProgrammaticScroll = true;

        bodyViewport.scrollTop = targetScrollTop;

        this.#enqueueScroll(targetScrollTop, true);

        this.#sheet
            .querySelector('nine-table-vscrollbar')
            ?.refresh();

        requestAnimationFrame(() => {
            this.#isProgrammaticScroll = false;
        });
    };

    // =========================================================
    // Initialize
    // =========================================================

    initialize = () => {

        const bodyViewport = this.#getBodyViewport();

        if (bodyViewport) {

            this.#sheetWidth = bodyViewport.clientWidth;
            this.#sheetHeight = bodyViewport.clientHeight;

            this.#rowPool.updateRowCount();
            this.#rowPool.renderAll();

            this.#cellScheduler.invalidateColWidths();
            this.#invalidateLayoutCaches();

            this.#enqueueScroll(
                bodyViewport.scrollTop,
                true
            );

            bodyViewport.addEventListener(
                'scroll',
                () => {

                    this.#sheet
                        .querySelector('cell-combo-panel.active')
                        ?.classList.remove('active');

                    if (this.#isProgrammaticScroll) {
                        return;
                    }

                    const rowHeight =
                        this.#sheet.template.height || 0;

                    const totalCount =
                        this.#sheet.view.count();

                    const rawTotalVirtualHeight =
                        totalCount * rowHeight;

                    if (
                        rawTotalVirtualHeight <=
                        bodyViewport.clientHeight
                    ) {
                        return;
                    }

                    this.#enqueueScroll(
                        bodyViewport.scrollTop
                    );

                    this.#sheet
                        .querySelector('nine-table-vscrollbar')
                        ?.refresh();

                },
                { passive: true }
            );
        }

        /*
        const hViewport =
            this.#sheet.querySelector('.ng-container-body');

        if (hViewport) {

            let lastScrollLeft = hViewport.scrollLeft;

            hViewport.addEventListener(
                'scroll',
                () => {

                    if (
                        hViewport.scrollLeft === lastScrollLeft
                    ) {
                        return;
                    }

                    lastScrollLeft = hViewport.scrollLeft;

                    this.#cellScheduler.refreshHorizontal();

                },
                { passive: true }
            );
        } */
    };

    // =========================================================
    // Destroy
    // =========================================================

    destroy = () => {

        this.#cellScheduler.destroy();

        this.#scrollQueue.length = 0;
        this.#invalidateLayoutCaches();
        this.#bodyViewport = null;

        if (this.#resizeObserver) {
            this.#resizeObserver.disconnect();
            this.#resizeObserver = null;
        }
    };

    // =========================================================
    // Resize Observer
    // =========================================================

    #initResizeObserver = () => {

        if (
            !this.#sheet ||
            !(this.#sheet instanceof HTMLElement)
        ) {
            return;
        }

        this.#resizeObserver = new ResizeObserver((entries) => {

            for (const entry of entries) {

                const sheetEl = entry.target;

                if (!sheetEl.classList.contains('active')) {
                    continue;
                }

                const height = entry.contentRect.height;
                const width = entry.contentRect.width;

                if (width > 0 && this.#sheetWidth !== width) {
                    this.#sheetWidth = width;

                    if (this.#sheet.isAutoFitCol) {
                        this.#sheet.autoFit(true);
                    } else {
                        this.#sheet.refreshLayout?.();
                    }

                    requestAnimationFrame(() => {
                        this.invalidateColWidths();
                        this.#sheet.columnVirtualizer?.invalidate?.();
                        this.#sheet.syncHorizontalVirtualization?.(true);
                    });
                }

                if (height > 0 && this.#sheetHeight !== height) {

                    this.#sheetHeight = height;

                    this.#rowPool.updateRowCount();

                    if (
                        this.#sheet.template.height !== null &&
                        this.#sheet.template.height > 0
                    ) {
                        this.#rowPool.renderAll();

                        this.invalidateColWidths();
                        this.#invalidateLayoutCaches();

                        this.refresh(true);
                    }
                }
            }
        });

        this.#resizeObserver.observe(this.#sheet);
    };
}