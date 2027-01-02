export class ColumnPoolRenderer {

    #sheet;
    #virtualizer;

    #range = null;

    constructor(sheet) {
        this.#sheet = sheet;
        this.#virtualizer = sheet.columnVirtualizer;
    }

    get range() {
        return this.#range;
    }

    /**
     * 현재 가시 컬럼 기준으로 가상 colgroup 생성
     *
     * 기존 DOM은 변경하지 않는다.
     */
    createColgroup = (range = null) => {

        range ??= this.#virtualizer.getCurrentRange();

        if (!range) return null;

        this.#range = range;

        const colgroup = document.createElement('colgroup');

        // 왼쪽 Spacer
        if (range.leftWidth > 0) {
            colgroup.appendChild(
                this.#createSpacer(
                    'left',
                    range.leftWidth
                )
            );
        }

        // 실제 표시할 컬럼
        for (const column of range.columns) {

            const col = column.col.cloneNode(true);

            this.#setWidth(col, column.width);

            colgroup.appendChild(col);
        }

        // 오른쪽 Spacer
        if (range.rightWidth > 0) {
            colgroup.appendChild(
                this.#createSpacer(
                    'right',
                    range.rightWidth
                )
            );
        }

        return colgroup;
    };

    /**
     * Spacer 컬럼 생성
     */
    #createSpacer = (type, width) => {

        const col = document.createElement('col');

        col.className = `ng-col-spacer ng-col-spacer-${type}`;

        col.dataset.spacer = type;

        this.#setWidth(col, width);

        return col;
    };

    /**
     * 컬럼 너비 설정
     */
    #setWidth = (col, width) => {

        const value = `${width}px`;

        col.setAttribute('width', width);
        col.style.width = col.style.minWidth = col.style.maxWidth = value;

        //console.log(col, col.style.width);
    };

    /**
     * 가상 colgroup의 너비 검증
     */
    validate = (colgroup, range = this.#range) => {

        if (!colgroup || !range) return false;

        let total = 0;

        colgroup.querySelectorAll('col').forEach(col => {
            total += parseFloat(col.getAttribute('width')) || 0;
        });

        return Math.abs(total - range.totalWidth) < 0.001;
    };

    /**
     * 현재 가시 범위 다시 계산
     */
    refresh = () => {

        const range = this.#virtualizer.getCurrentRange();

        if (!range) return null;

        this.#range = range;

        return this.createColgroup(range);
    };

    /**
     * 가시 컬럼에 해당하는 셀 추출
     *
     * @param {Object} cellMatrix
     * @param {Object|null} range
     * @returns {Array}
     */
    getVisibleCells = (cellMatrix, range = null) => {

        range ??= this.#range
            ?? this.#virtualizer.getCurrentRange();

        if (!cellMatrix || !range) return [];

        const { matrix, cells } = cellMatrix;

        if (!matrix?.length || !cells?.length) return [];

        // 실제 가상화 대상 논리 컬럼
        const visibleCols = new Set(
            range.columns.map(col => col.index)
        );

        if (visibleCols.size === 0) return [];

        const visibleCells = [];
        const visited = new Set();

        // Matrix의 행 순서를 유지
        for (let rowIndex = 0; rowIndex < matrix.length; rowIndex++) {

            const row = matrix[rowIndex];

            for (const colIndex of visibleCols) {

                const meta = row[colIndex];

                if (!meta) continue;

                // rowspan / colspan으로 중복 참조되는 셀 제거
                if (visited.has(meta)) continue;

                // fixed 셀 제외
                const fixed = meta.cell.getAttribute('fixed');

                if (fixed === 'left' || fixed === 'right') {
                    continue;
                }

                visited.add(meta);

                visibleCells.push(meta);
            }
        }

        // 원본 DOM 순서 유지
        visibleCells.sort((a, b) => {
            return a.row - b.row || a.col - b.col;
        });

        return visibleCells;
    };

    /**
     * Cell Matrix를 기준으로 가상 TR 생성
     *
     * - range.columns 기준으로 렌더링
     * - fixed 컬럼 제외
     * - rowspan / colspan 지원
     * - 다중 TR 템플릿 지원
     * - Spacer는 colgroup과 동일한 슬롯 사용
     *
     * @param {Object} cellMatrix
     * @param {Object|null} range
     * @returns {HTMLTableRowElement[]}
     */
    createVirtualRows = (cellMatrix, range = null) => {

        range ??= this.#range
            ?? this.#virtualizer.getCurrentRange();

        if (!cellMatrix || !range) return [];

        const { matrix, cells, rowCount } = cellMatrix;

        if (!matrix?.length || !cells?.length) return [];

        const visibleColumns = range.columns;

        if (!visibleColumns?.length) return [];

        const hasLeftSpacer = range.leftWidth > 0;
        const hasRightSpacer = range.rightWidth > 0;

        /**
         * 논리 컬럼 인덱스 → 가상 슬롯 인덱스
         *
         * 예:
         * range.columns = [2,3,4]
         *
         * virtual slots:
         * 0 → col 2
         * 1 → col 3
         * 2 → col 4
         * 3 → right spacer
         */
        const columnSlotMap = new Map();

        let slotIndex = hasLeftSpacer ? 1 : 0;

        for (const column of visibleColumns) {
            columnSlotMap.set(column.index, slotIndex++);
        }

        const rightSpacerSlot = hasRightSpacer
            ? slotIndex
            : -1;

        const totalSlots =
            visibleColumns.length +
            (hasLeftSpacer ? 1 : 0) +
            (hasRightSpacer ? 1 : 0);

        /**
         * 원본 TR 복제
         */
        const virtualRows = [];

        for (let rowIndex = 0; rowIndex < rowCount; rowIndex++) {

            const originalRow = matrix[rowIndex]
                .find(meta => meta?.row === rowIndex)
                ?.cell.closest('tr');

            if (originalRow) {
                virtualRows.push(originalRow.cloneNode(false));
            } else {
                const tr = document.createElement('tr');
                tr.dataset.subrow = rowIndex;
                virtualRows.push(tr);
            }
        }

        /**
         * 각 가상 슬롯의 점유 상태
         *
         * rowspan / colspan 중복 배치 방지
         */
        const slotMatrix = Array.from(
            { length: rowCount },
            () => Array(totalSlots).fill(null)
        );

        /**
         * 실제 가시 셀 배치
         */
        const visibleCells = this.getVisibleCells(
            cellMatrix,
            range
        );

        for (const meta of visibleCells) {

            const occupiedSlots = [];

            for (let col = meta.col; col <= meta.endCol; col++) {

                const slot = columnSlotMap.get(col);

                if (slot !== undefined) {
                    occupiedSlots.push(slot);
                }
            }

            if (!occupiedSlots.length) continue;

            const startSlot = Math.min(...occupiedSlots);
            const endSlot = Math.max(...occupiedSlots);

            const colSpan = endSlot - startSlot + 1;

            const clonedCell = meta.cell.cloneNode(true);

            // 원본 논리 컬럼 번호 유지
            clonedCell.dataset.col = meta.col;

            clonedCell.colSpan = colSpan;
            clonedCell.rowSpan = meta.rowSpan;

            virtualRows[meta.row].appendChild(clonedCell);

            for (
                let r = meta.row;
                r < Math.min(rowCount, meta.row + meta.rowSpan);
                r++
            ) {
                for (let s = startSlot; s <= endSlot; s++) {

                    if (slotMatrix[r][s] !== null) {
                        console.warn(
                            '[ColumnPoolRenderer] Cell overlap',
                            { row: r, slot: s, meta }
                        );
                    }

                    slotMatrix[r][s] = meta;
                }
            }
        }

        /**
         * Spacer 셀 생성
         */
        const createSpacer = (type) => {

            const cell = document.createElement('td');

            cell.className =
                `ng-cell-spacer ng-cell-spacer-${type}`;

            cell.dataset.spacer = type;

            cell.colSpan = 1;
            cell.rowSpan = 1;

            return cell;
        };

        /**
         * Spacer 슬롯 채우기
         */
        for (let rowIndex = 0; rowIndex < rowCount; rowIndex++) {

            const tr = virtualRows[rowIndex];

            if (hasLeftSpacer) {

                const slot = 0;

                if (slotMatrix[rowIndex][slot] === null) {

                    const spacer = createSpacer('left');

                    tr.insertBefore(
                        spacer,
                        tr.firstChild
                    );

                    slotMatrix[rowIndex][slot] = spacer;
                }
            }

            if (hasRightSpacer) {

                const slot = rightSpacerSlot;

                if (slotMatrix[rowIndex][slot] === null) {

                    const spacer = createSpacer('right');

                    tr.appendChild(spacer);

                    slotMatrix[rowIndex][slot] = spacer;
                }
            }
        }

        return virtualRows;
    };

    /**
     * 가상 TR의 컬럼 슬롯 점유 검증
     *
     * @param {HTMLTableRowElement[]} virtualRows
     * @param {Object|null} range
     * @returns {Object}
     */
    validateVirtualRows = (virtualRows, range = null) => {

        range ??= this.#range
            ?? this.#virtualizer.getCurrentRange();

        const errors = [];

        if (!range) {
            return {
                valid: false,
                errors: ['Range is not available'],
                matrix: []
            };
        }

        const expectedSlots =
            range.columns.length +
            (range.leftWidth > 0 ? 1 : 0) +
            (range.rightWidth > 0 ? 1 : 0);

        const rowCount = virtualRows?.length || 0;

        if (rowCount === 0 || expectedSlots === 0) {
            return {
                valid: false,
                expectedSlots,
                errors: ['No rows or columns'],
                matrix: []
            };
        }

        /**
         * 슬롯 점유 Matrix
         *
         * null = 비어 있음
         * HTMLElement = 해당 셀이 점유
         */
        const matrix = Array.from(
            { length: rowCount },
            () => Array(expectedSlots).fill(null)
        );

        for (let rowIndex = 0; rowIndex < rowCount; rowIndex++) {

            const tr = virtualRows[rowIndex];

            const cells = Array.from(tr.children).filter(
                el => el.matches('th, td')
            );

            let colIndex = 0;

            for (const cell of cells) {

                // 이전 rowspan이 점유한 슬롯 건너뛰기
                while (
                    colIndex < expectedSlots &&
                    matrix[rowIndex][colIndex] !== null
                ) {
                    colIndex++;
                }

                const colSpan = cell.colSpan || 1;
                const rowSpan = cell.rowSpan || 1;

                const endCol = colIndex + colSpan;
                const endRow = rowIndex + rowSpan;

                // 컬럼 범위 초과
                if (endCol > expectedSlots) {
                    errors.push(
                        `Column overflow: row=${rowIndex}, col=${colIndex}, colspan=${colSpan}`
                    );
                    continue;
                }

                // 행 범위 초과
                if (endRow > rowCount) {
                    errors.push(
                        `Row overflow: row=${rowIndex}, rowspan=${rowSpan}`
                    );
                    continue;
                }

                // 슬롯 중복 점유 확인
                for (let r = rowIndex; r < endRow; r++) {

                    for (let c = colIndex; c < endCol; c++) {

                        if (matrix[r][c] !== null) {
                            errors.push(
                                `Cell overlap: row=${r}, col=${c}`
                            );
                        } else {
                            matrix[r][c] = cell;
                        }
                    }
                }

                colIndex += colSpan;
            }
        }

        /**
         * 모든 슬롯이 채워졌는지 확인
         */
        for (let r = 0; r < rowCount; r++) {

            for (let c = 0; c < expectedSlots; c++) {

                if (matrix[r][c] === null) {
                    errors.push(
                        `Empty slot: row=${r}, col=${c}`
                    );
                }
            }
        }

        return {
            valid: errors.length === 0,
            expectedSlots,
            rowCount,
            errors,
            matrix
        };
    };

    /**
     * .ng-container-body table들의 colgroup을 range 기준으로 교체
     */
    applyColgroup = (range = null) => {
        range ??= this.#range ?? this.#virtualizer.getCurrentRange();
        if (!range) return null;

        this.#range = range;

        const tables = this.#sheet.querySelectorAll(
            '.ng-sheet-body .ng-container-body table'
        );

        tables.forEach((table) => {
            const nextColgroup = this.createColgroup(range);
            if (!nextColgroup) return;

            const prevColgroup = table.querySelector('colgroup');
            if (prevColgroup) {
                prevColgroup.replaceWith(nextColgroup);
            } else {
                table.prepend(nextColgroup);
            }
        });

        return range;
    };

    /**
     * body 풀 행(tbody.body tr)과 그룹 헤더(thead.foot tr)의 셀을 range 기준으로 교체
     * - 기존 $tr의 데이터/바인딩 메타데이터는 유지하고 셀(td/th)만 갈아 끼움
     */
    applyVirtualRowsToPool = (range = null) => {
        range ??= this.#range ?? this.#virtualizer.getCurrentRange();
        const cellMatrix = this.#sheet.source?.cellMatrix;
        if (!range || !cellMatrix?.body) return false;

        this.#range = range;

        const bodyContainer = this.#sheet.querySelector(
            '.ng-sheet-body .ng-container-body'
        );
        const targetTbody = bodyContainer?.querySelector('tbody.body');
        if (!targetTbody) return false;

        const bodyTemplates = this.createVirtualRows(cellMatrix.body, range);
        if (!bodyTemplates.length) return false;

        const groupMatrix = cellMatrix.group;
        const groupTemplates = groupMatrix?.cells?.length
            ? this.createVirtualRows(groupMatrix, range)
            : [];

        const poolTrs = targetTbody.trs || Array.from(targetTbody.querySelectorAll('tr'));

        let bodyCursor = 0;
        let groupCursor = 0;

        // 1. tbody.body 풀 행 셀 교체 (group-by / 일반 행 분리)
        poolTrs.forEach(($tr) => {
            const isGroupRow = $tr.hasAttribute('group-by');
            const subrow = Number($tr.dataset.subrow);
            let tmpl = null;

            if (isGroupRow && groupTemplates.length > 0) {
                tmpl =
                    Number.isInteger(subrow) && subrow >= 0 && subrow < groupTemplates.length
                        ? groupTemplates[subrow]
                        : groupTemplates[groupCursor % groupTemplates.length];
                groupCursor++;
            } else {
                tmpl =
                    Number.isInteger(subrow) && subrow >= 0 && subrow < bodyTemplates.length
                        ? bodyTemplates[subrow]
                        : bodyTemplates[bodyCursor % bodyTemplates.length];
                bodyCursor++;
            }

            if (!tmpl) return;

            //const nextCells = Array.from(tmpl.children).map((cell) => cell.cloneNode(true));
            //$tr.replaceChildren(...nextCells);
            this.#patchRowCells($tr, tmpl);
        });

        // 2. thead.foot 그룹 행 셀 교체
        const groupThead = bodyContainer.querySelector('thead.foot');
        if (groupThead && groupTemplates.length > 0) {
            const groupTrs = Array.from(groupThead.querySelectorAll('tr'));

            groupTrs.forEach(($tr, idx) => {
                const tmpl = groupTemplates[idx % groupTemplates.length];
                if (!tmpl) return;

                //const nextCells = Array.from(tmpl.children).map((cell) => cell.cloneNode(true));
                //$tr.replaceChildren(...nextCells);
                this.#patchRowCells($tr, tmpl);
            });
        }

        return true;
    };

    #patchRowCells = ($tr, tmpl) => {
        const nextTemplates = Array.from(tmpl.children);

        // 기존 일반 셀(data-col 기준)과 스페이서 맵핑
        const existingByCol = new Map();
        let existingLeftSpacer = null;
        let existingRightSpacer = null;

        for (const el of Array.from($tr.children)) {
            const spacer = el.dataset.spacer;
            if (spacer === 'left') existingLeftSpacer = el;
            else if (spacer === 'right') existingRightSpacer = el;
            else if (el.dataset.col !== undefined) {
                existingByCol.set(el.dataset.col, el);
            }
        }

        const fragment = document.createDocumentFragment();

        for (const tmplCell of nextTemplates) {
            const spacer = tmplCell.dataset.spacer;

            if (spacer === 'left') {
                fragment.appendChild(existingLeftSpacer || tmplCell.cloneNode(true));
                continue;
            }
            if (spacer === 'right') {
                fragment.appendChild(existingRightSpacer || tmplCell.cloneNode(true));
                continue;
            }

            const colKey = tmplCell.dataset.col;
            const reused = colKey !== undefined ? existingByCol.get(colKey) : null;

            if (reused) {
                // colSpan/rowSpan이 달라진 경우(group-by 등)만 동기화
                if (reused.colSpan !== tmplCell.colSpan) reused.colSpan = tmplCell.colSpan;
                if (reused.rowSpan !== tmplCell.rowSpan) reused.rowSpan = tmplCell.rowSpan;
                fragment.appendChild(reused);
            } else {
                fragment.appendChild(tmplCell.cloneNode(true));
            }
        }

        $tr.replaceChildren(fragment);
    };

    applyHeaderFooterVirtualRows = (range = null) => {
        range ??= this.#range ?? this.#virtualizer.getCurrentRange();
        const cellMatrix = this.#sheet.source?.cellMatrix;
        if (!range || !cellMatrix) return false;

        const bodyContainer = this.#sheet.querySelector(
            '.ng-sheet-body .ng-container-body'
        );
        if (!bodyContainer) return false;

        const sections = [
            { selector: 'thead:not(.foot)', matrix: cellMatrix.thead },
            { selector: 'tbody.head', matrix: cellMatrix.bodyHead },
            { selector: 'tfoot', matrix: cellMatrix.tfoot },
        ];

        for (const { selector, matrix } of sections) {
            if (!matrix?.cells?.length) continue;

            const container = bodyContainer.querySelector(selector);
            if (!container) continue;

            const virtualRows = this.createVirtualRows(matrix, range);
            if (!virtualRows.length) continue;

            container.replaceChildren(...virtualRows);
        }

        return true;
    };

    destroy = () => {
        this.#range = null;
    };
}