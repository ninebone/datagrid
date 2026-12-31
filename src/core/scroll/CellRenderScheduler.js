import { GROUP_IDX } from "@/data/Grouping.js";

export class CellRenderScheduler {

    #sheet;
    #host;
    #debug;

    #generation = 0;
    #scrollEndTimer = null;

    #cachedColWidths = null;
    #cachedColOffsets = null;
    #lastHorizontalRange = null;
    #hViewport = null;

    #pendingRows = new Map();
    #renderFrame = null;
    #columnPerf = null;

    // 동일 레코드 스크롤 재바인딩 시 toJson 반복 변환 방지용 캐시
    #jsonCache = new WeakMap();

    #groupJsonTime = 0;
    #groupJsonCalls = 0;

    constructor(sheet, debug = false) {
        this.#sheet = sheet;
        this.#host = sheet.getRootNode().host;
        this.#debug = debug;

        if (debug) this.#initPerf();
    }

    get debug() {
        return this.#debug;
    }

    set debug(enabled) {
        this.#debug = Boolean(enabled);

        if (this.#debug && !this.#columnPerf) {
            this.#initPerf();
        }
    }

    #initPerf() {
        this.#columnPerf = {
            widths: { calls: 0, cacheHits: 0, total: 0, max: 0 },
            offsets: { calls: 0, cacheHits: 0, total: 0, max: 0 },
            range: { calls: 0, total: 0, max: 0 },
            refreshLeft: { calls: 0, cells: 0, total: 0, max: 0 },
            refreshBody: { calls: 0, cells: 0, total: 0, max: 0 },
            refreshRight: { calls: 0, cells: 0, total: 0, max: 0 }
        };
    }

    #recordColumnPerf(name, elapsed, cacheHit = false, cells = 0) {
        if (!this.#debug || !this.#columnPerf) return;

        const p = this.#columnPerf[name];
        if (!p) return;

        p.calls++;
        p.total += elapsed;
        p.max = Math.max(p.max, elapsed);

        if (cacheHit && 'cacheHits' in p) p.cacheHits++;
        if ('cells' in p) p.cells += cells;
    }

    printColumnPerformance = () => {
        if (!this.#debug || !this.#columnPerf) return;

        const result = {};

        for (const [name, p] of Object.entries(this.#columnPerf)) {
            result[name] = {
                calls: p.calls,
                cacheHits: p.cacheHits ?? '-',
                cells: p.cells ?? '-',
                totalMs: +p.total.toFixed(3),
                avgMs: p.calls ? +(p.total / p.calls).toFixed(4) : 0,
                maxMs: +p.max.toFixed(3)
            };
        }

        //console.table(result);

        for (const p of Object.values(this.#columnPerf)) {
            p.calls = 0;
            p.total = 0;
            p.max = 0;

            if ('cacheHits' in p) p.cacheHits = 0;
            if ('cells' in p) p.cells = 0;
        }
    };

    nextGeneration() {
        return ++this.#generation;
    }

    invalidateColWidths = () => {
        this.#cachedColWidths = null;
        this.#cachedColOffsets = null;
        this.#lastHorizontalRange = null;
    };

    invalidateDataCache = () => {
        this.#jsonCache = new WeakMap();
    };

    #toCachedJson(record) {
        if (!record || typeof record !== 'object') {
            return this.#host.data.toJson(record, true);
        }

        let cached = this.#jsonCache.get(record);
        if (cached === undefined) {
            cached = this.#host.data.toJson(record, true);
            this.#jsonCache.set(record, cached);
        }
        return cached;
    }

    #clearDynamicRowClass($tr) {
        const prev = $tr.__dynamicClasses;
        if (prev?.length) {
            $tr.classList.remove(...prev);
            $tr.__dynamicClasses = null;
        }
    }

    #applyRowClassExpr($tr, { isGroup = false, groupItems = null } = {}) {
        this.#clearDynamicRowClass($tr);

        const expr = $tr.getAttribute('class-expr');
        if (!expr || !$tr.data) return;

        const target = isGroup ? (groupItems ?? $tr.data) : $tr.data;

        const result = this.#host.exprEngine.evaluate(expr, target, $tr.dataset.index, isGroup);
        if (!result || result === expr) return;

        const classes = (Array.isArray(result) ? result : String(result).split(/\s+/))
            .map(s => String(s).trim())
            .filter(Boolean);

        if (classes.length) {
            $tr.classList.add(...classes);
            $tr.__dynamicClasses = classes;
        }
    }

    #scheduleRow($tr, isBodySection, range = null, section = null) {
        this.#pendingRows.set($tr, {
            isBodySection,
            range,
            section
        });

        if (this.#renderFrame !== null) return;

        this.#renderFrame = requestAnimationFrame(() => {
            this.#renderFrame = null;

            const pending = this.#pendingRows;
            this.#pendingRows = new Map();

            for (const [$tr, options] of pending) {
                if (!$tr.isConnected) continue;
                if ($tr.classList.contains('hidden')) continue;

                this.refreshTr(
                    $tr,
                    options.isBodySection,
                    options.range,
                    options.section
                );
            }
        });
    }

    #getBodyColWidths = () => {
        const t0 = this.#debug ? performance.now() : 0;

        if (this.#cachedColWidths) {
            if (this.#debug) {
                this.#recordColumnPerf(
                    'widths',
                    performance.now() - t0,
                    true
                );
            }

            return this.#cachedColWidths;
        }

        const bodyTable = this.#sheet.querySelector(
            '.ng-sheet-body .ng-container-body table'
        );

        if (!bodyTable) return null;

        const cols = bodyTable.querySelectorAll('colgroup col');

        if (cols.length > 0) {
            const widths = new Array(cols.length);

            for (let i = 0; i < cols.length; i++) {
                const col = cols[i];

                widths[i] =
                    parseFloat(col.style.width) ||
                    parseFloat(col.getAttribute('width')) ||
                    col.offsetWidth ||
                    100;
            }

            this.#cachedColWidths = widths;

            if (this.#debug) {
                this.#recordColumnPerf(
                    'widths',
                    performance.now() - t0
                );
            }

            return widths;
        }

        const firstTr =
            this.#sheet.elements.body?.tbody?.body?.trs?.[0];

        if (!firstTr?.cells?.length) return null;

        const widths = new Array(firstTr.cells.length);

        for (let i = 0; i < firstTr.cells.length; i++) {
            widths[i] = firstTr.cells[i].offsetWidth || 100;
        }

        this.#cachedColWidths = widths;

        if (this.#debug) {
            this.#recordColumnPerf(
                'widths',
                performance.now() - t0
            );
        }

        return widths;
    };

    #getColOffsets = () => {
        const t0 = this.#debug ? performance.now() : 0;

        if (this.#cachedColOffsets) {
            if (this.#debug) {
                this.#recordColumnPerf(
                    'offsets',
                    performance.now() - t0,
                    true
                );
            }

            return this.#cachedColOffsets;
        }

        const widths = this.#getBodyColWidths();
        if (!widths) return null;

        const offsets = new Float64Array(widths.length + 1);

        for (let i = 0; i < widths.length; i++) {
            offsets[i + 1] = offsets[i] + widths[i];
        }

        this.#cachedColOffsets = offsets;

        if (this.#debug) {
            this.#recordColumnPerf(
                'offsets',
                performance.now() - t0
            );
        }

        return offsets;
    };

    #findColumnIndex = (offsets, position) => {
        let low = 0;
        let high = offsets.length - 2;

        while (low < high) {
            const mid = (low + high) >>> 1;

            if (offsets[mid + 1] <= position) {
                low = mid + 1;
            } else {
                high = mid;
            }
        }

        return low;
    };

    getVisibleColRange = (bufferCols = 2) => {
        const t0 = this.#debug ? performance.now() : 0;

        const viewport = this.#hViewport ||
            (this.#hViewport = this.#sheet.querySelector('.ng-container-body'));

        const offsets = this.#getColOffsets();

        if (!viewport || !offsets || offsets.length <= 1) {
            return null;
        }

        const scrollLeft = viewport.scrollLeft;
        const viewRight = scrollLeft + viewport.clientWidth;
        const totalCols = offsets.length - 1;

        const start = Math.max(
            0,
            this.#findColumnIndex(offsets, scrollLeft) - bufferCols
        );

        const end = Math.min(
            totalCols - 1,
            this.#findColumnIndex(offsets, viewRight) + bufferCols
        );

        if (this.#debug) {
            this.#recordColumnPerf(
                'range',
                performance.now() - t0
            );
        }

        return { start, end };
    };

    scheduleIdleSync(delay = 150) {
        clearTimeout(this.#scrollEndTimer);

        this.#scrollEndTimer = setTimeout(() => {
            this.#scrollEndTimer = null;
            this.syncAllVisibleCells();
        }, delay);
    }

    syncAllVisibleCells() {
        ++this.#generation;

        const bodies = [
            this.#sheet.elements.left?.tbody?.body,
            this.#sheet.elements.body?.tbody?.body,
            this.#sheet.elements.right?.tbody?.body
        ];

        const sections = [
            'refreshLeft',
            'refreshBody',
            'refreshRight'
        ];

        const bodyRange = this.getVisibleColRange();

        for (let b = 0; b < bodies.length; b++) {
            const trs = bodies[b]?.trs;
            if (!trs) continue;

            const isBodySection = b === 1;
            const range = isBodySection ? bodyRange : null;

            for (const tr of trs) {
                if (tr.classList.contains('hidden') || !tr._hasBoundData) {
                    continue;
                }

                this.refreshTr(
                    tr,
                    isBodySection,
                    range,
                    sections[b]
                );
            }
        }
    }

    refreshHorizontal = (force = false) => {
        const trs = this.#sheet.elements.body?.tbody?.body?.trs;
        if (!trs) return;

        const range =
            this.#sheet.columnPoolRenderer?.range ??
            this.#sheet.columnVirtualizer?.getCurrentRange() ??
            this.getVisibleColRange();
        if (!range) return;

        const start = range.start ?? range.startIndex;
        const end = range.end ?? range.endIndex;
        const prev = this.#lastHorizontalRange;

        if (!force && prev && prev.start === start && prev.end === end) {
            return;
        }

        this.#lastHorizontalRange = { start, end };

        for (const tr of trs) {
            if (tr.classList.contains('hidden') || !tr._hasBoundData) {
                continue;
            }
            this.refreshTr(tr, true, range, 'refreshBody');
        }
    };

    refreshTr = (
        $tr,
        isBodySection = false,
        precomputedRange = null,
        section = null
    ) => {
        const t0 = this.#debug ? performance.now() : 0;

        const cells = $tr.cells;
        if (!cells || cells.length === 0) return;

        const index = $tr.dataset.index;
        const row = $tr.dataset.row;

        const isVirtualizedBody =
            isBodySection && Boolean(this.#sheet.columnPoolRenderer?.range);

        let start = 0;
        let end = cells.length - 1;

        if (isBodySection && !isVirtualizedBody) {
            const range = precomputedRange || this.getVisibleColRange();
            if (!range) return;

            start = Math.min(cells.length - 1, Math.max(0, range.start));
            end = Math.min(cells.length - 1, Math.max(start, range.end));
        }

        let refreshedCount = 0;

        for (let i = start; i <= end; i++) {
            const cell = cells[i];
            if (!cell || cell.dataset.spacer) continue;

            cell.dataset.index = index;
            cell.dataset.row = row;

            // 교체된 셀의 이전 캐시 무효화 후 재조회
            //cell._customComp = undefined;
            this.#getCellCustomComp(cell)?.refresh?.();
            refreshedCount++;
        }

        if (this.#debug) {
            const perfSection = section ||
                (isBodySection
                    ? 'refreshBody'
                    : ($tr.parentElement?.closest?.('.ng-container-right')
                        ? 'refreshRight'
                        : 'refreshLeft'));

            this.#recordColumnPerf(perfSection, performance.now() - t0, false, refreshedCount);
        }
    };

    bindRow(
        $tr,
        record,
        rowid,
        dataIndex,
        generation,
        isAsync = false,
        precomputedRange = null,
        section = null
    ) {
        const matrixRow =
            dataIndex * this.#sheet.template.length +
            (parseInt($tr.dataset.subrow, 10) || 0);

        const isBodySection =
            section === 'refreshBody' ||
            precomputedRange !== null;

        $tr.dataset.index = dataIndex;
        $tr.dataset.row = rowid;
        $tr.dataset.matrixRow = matrixRow;
        $tr._hasBoundData = true;
        $tr._rawGroup = null;
        $tr.data = this.#toCachedJson(record);

        this.#applyRowClassExpr($tr);

        if (generation !== this.#generation) return;

        if (!isAsync) {
            this.refreshTr(
                $tr,
                isBodySection,
                precomputedRange,
                section
            );
            return;
        }

        this.#scheduleRow(
            $tr,
            isBodySection,
            precomputedRange,
            section
        );
    }

    bindTreeRow(
        $tr,
        treeNodeItem,
        rowid,
        dataIndex,
        generation = 0,
        isAsync = false,
        precomputedRange = null,
        section = null
    ) {
        const subRowIndex =
            parseInt($tr.dataset.subrow, 10) || 0;

        const matrixRow =
            dataIndex * this.#sheet.template.length + subRowIndex;

        const isBodySection =
            section === 'refreshBody' ||
            precomputedRange !== null;

        $tr.dataset.index = dataIndex;
        $tr.dataset.row = rowid;
        $tr.dataset.matrixRow = matrixRow;
        $tr._hasBoundData = true;
        $tr._rawGroup = null;
        $tr.data = this.#toCachedJson(treeNodeItem.record);

        $tr.dataset.nodeId = treeNodeItem.nodeId;
        $tr.dataset.depth = treeNodeItem.depth;
        $tr.dataset.hasChildren = treeNodeItem.hasChildren;

        this.#applyRowClassExpr($tr, treeNodeItem);

        if (generation !== this.#generation) return;

        if (!isAsync) {
            this.refreshTr(
                $tr,
                isBodySection,
                precomputedRange,
                section
            );
            return;
        }

        this.#scheduleRow(
            $tr,
            isBodySection,
            precomputedRange,
            section
        );
    }

    bindGroupRow(
        $tr,
        allRecords,
        groupRecord,
        virtualIndex,
        generation = 0,
        isAsync = false,
        precomputedRange = null,
        section = null
    ) {
        //console.log($tr, groupRecord);
        const subRowIndex =
            parseInt($tr.dataset.subrow, 10) || 0;

        const matrixRow =
            virtualIndex * this.#sheet.template.length + subRowIndex;

        const isBodySection =
            section === 'refreshBody' ||
            precomputedRange !== null;

        $tr.dataset.virtualIndex = virtualIndex;
        $tr.dataset.index = virtualIndex;
        $tr.dataset.row = '';
        $tr.dataset.matrixRow = matrixRow;
        $tr.dataset.groupId = groupRecord?.[GROUP_IDX.ID];
        $tr._hasBoundData = true;

        // 자식 레코드 전체 map/filter/toJson을 스크롤 시점에 즉시 수행하지 않고
        // 실제 $tr.data에 접근할 때만 1회 변환(Lazy Getter)
        if (!$tr._hasLazyGroupDataProp) {
            $tr._hasLazyGroupDataProp = true;
            Object.defineProperty($tr, 'data', {
                configurable: true,
                enumerable: true,
                get: () => {
                    if ($tr._rawGroup) {
                        /**
                        if ($tr._groupJson === undefined) {
                            const t0 = performance.now();

                            const { allRecords: recs, groupRecord: gRec } =
                                $tr._rawGroup;

                            const indices = gRec?.[GROUP_IDX.CHILDREN];

                            const childrenRecords = indices && recs
                                ? indices.map(idx => recs[idx]).filter(Boolean)
                                : [];

                            const t1 = performance.now();

                            $tr._groupJson =
                                this.#host.data.toJson(childrenRecords, true);

                            const t2 = performance.now();

                            this.#groupJsonTime += t2 - t0;
                            this.#groupJsonCalls++;

                            console.log({
                                groupJsonCalls: this.#groupJsonCalls,
                                collectMs: (t1 - t0).toFixed(2),
                                toJsonMs: (t2 - t1).toFixed(2),
                                totalMs: this.#groupJsonTime.toFixed(2),
                                children: childrenRecords.length
                            });
                        } */
                        return $tr._groupJson;
                    }
                    return $tr._normalData;
                },
                set: (val) => {
                    $tr._rawGroup = null;
                    $tr._groupJson = undefined;
                    $tr._normalData = val;
                }
            });
        }

        $tr._normalData = null;
        $tr._groupJson = undefined;
        $tr._rawGroup = { allRecords, groupRecord };

        if ($tr.hasAttribute('class-expr')) {
            this.#applyRowClassExpr($tr, { isGroup: true, groupItems: groupRecord });
        } else {
            this.#clearDynamicRowClass($tr);
        }

        if (generation !== this.#generation) return;

        if (!isAsync) {
            this.refreshTr(
                $tr,
                isBodySection,
                precomputedRange,
                section
            );
            return;
        }

        this.#scheduleRow(
            $tr,
            isBodySection,
            precomputedRange,
            section
        );
    }

    #getCellCustomComp($cell) {
        if ($cell._customComp !== undefined) {
            return $cell._customComp;
        }

        let found = null;
        const children = $cell.children;

        for (let i = 0; i < children.length; i++) {
            const el = children[i];

            if (
                el.tagName.toLowerCase().startsWith('cell-') &&
                typeof el.refresh === 'function'
            ) {
                found = el;
                break;
            }
        }

        $cell._customComp = found;
        return found;
    }

    destroy() {
        clearTimeout(this.#scrollEndTimer);
        this.#scrollEndTimer = null;

        this.#cachedColWidths = null;
        this.#cachedColOffsets = null;
        this.#lastHorizontalRange = null;
        this.#hViewport = null;
        this.#jsonCache = new WeakMap();

        if (this.#renderFrame !== null) {
            cancelAnimationFrame(this.#renderFrame);
            this.#renderFrame = null;
        }

        this.#pendingRows.clear();
    }
}