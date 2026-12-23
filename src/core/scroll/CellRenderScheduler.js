import { GROUP_IDX } from "@/data/Grouping.js";

export class CellRenderScheduler {
    #sheet;
    #host;
    #generation = 0;
    #scrollEndTimer = null;

    constructor(sheet) {
        this.#sheet = sheet;
        this.#host = sheet.getRootNode().host;
    }

    nextGeneration() {
        return ++this.#generation;
    }

    scheduleIdleSync(delay = 150) {
        clearTimeout(this.#scrollEndTimer);
        this.#scrollEndTimer = setTimeout(() => {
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

        for (let b = 0; b < bodies.length; b++) {
            const trs = bodies[b]?.trs;
            if (!trs) continue;

            for (let i = 0; i < trs.length; i++) {
                const $tr = trs[i];
                if ($tr.style.display === 'none' || !$tr.data) continue;
                this.refreshTr($tr);
            }
        }
    }

    refreshTr($tr) {
        const cells = $tr.cells;
        const index = $tr.dataset.index;
        const row = $tr.dataset.row;

        for (let i = 0; i < cells.length; i++) {
            const $cell = cells[i];
            $cell.dataset.index = index;
            $cell.dataset.row = row;
            this.#getCellCustomComp($cell)?.refresh?.();
        }
    }

    bindRow($tr, record, rowid, dataIndex, generation, isAsync = true) {
        const matrixRow = (dataIndex * this.#sheet.template.length) + (parseInt($tr.dataset.subrow, 10) || 0);

        $tr.dataset.index = dataIndex;
        $tr.dataset.row = rowid;
        $tr.dataset.matrixRow = matrixRow;
        $tr.data = record;

        if (!isAsync) {
            if (generation === this.#generation) {
                this.refreshTr($tr);
            }
            return;
        }

        setTimeout(() => {
            if (generation === this.#generation) {
                this.refreshTr($tr);
            }
        }, 0);
    }

    bindTreeRow($tr, treeNodeItem, rowid, dataIndex, generation = 0, isAsync = true) {
        const subRowIndex = parseInt($tr.dataset.subrow, 10) || 0;
        const matrixRow = (dataIndex * this.#sheet.template.length) + subRowIndex;

        $tr.dataset.index = dataIndex;
        $tr.dataset.row = rowid;
        $tr.dataset.matrixRow = matrixRow;

        // 트리 노드 메타 정보 및 실제 레코드 연결
        $tr.data = treeNodeItem.record;
        $tr.dataset.nodeId = treeNodeItem.nodeId;
        $tr.dataset.depth = treeNodeItem.depth;
        $tr.dataset.hasChildren = treeNodeItem.hasChildren;

        if (!isAsync) {
            this.refreshTr($tr);
            return;
        }

        setTimeout(() => {
            if (generation === this.#generation) {
                this.refreshTr($tr);
            }
        }, 0);
    }

    bindGroupRow($tr, allRecords, groupRecord, virtualIndex, generation = 0, isAsync = true) {
        const subRowIndex = parseInt($tr.dataset.subrow, 10) || 0;
        const matrixRow = (virtualIndex * this.#sheet.template.length) + subRowIndex;

        const indices = groupRecord[GROUP_IDX.CHILDREN];
        const childrenRecords = indices ? indices.map(idx => allRecords[idx]).filter(Boolean) : [];

        $tr.dataset.virtualIndex = virtualIndex;
        $tr.dataset.index = virtualIndex;
        $tr.dataset.row = '';
        $tr.dataset.matrixRow = matrixRow;
        $tr.data = childrenRecords;
        $tr.dataset.groupId = groupRecord[GROUP_IDX.ID];

        const updateCells = () => {
            const cells = $tr.cells;
            for (let i = 0; i < cells.length; i++) {
                const $cell = cells[i];
                $cell.dataset.index = virtualIndex;
                $cell.dataset.row = virtualIndex;
                this.#getCellCustomComp($cell)?.refresh?.();
            }
        };

        if (!isAsync) {
            updateCells();
            return;
        }

        setTimeout(() => {
            if (generation === this.#generation) {
                updateCells();
            }
        }, 0);
    }

    destroy() {
        clearTimeout(this.#scrollEndTimer);
        this.#scrollEndTimer = null;
    }

    #getCellCustomComp($cell) {
        if ($cell._customComp !== undefined) {
            return $cell._customComp;
        }

        let found = null;
        const children = $cell.children;
        for (let i = 0; i < children.length; i++) {
            const $el = children[i];
            if ($el.tagName.toLowerCase().startsWith('cell-') && typeof $el.refresh === 'function') {
                found = $el;
                break;
            }
        }

        $cell._customComp = found;
        return found;
    }
}