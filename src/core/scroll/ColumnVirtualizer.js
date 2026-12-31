export class ColumnVirtualizer {

    #sheet;

    #buffer = 2;

    #columns = [];
    #offsets = new Float64Array(0);

    #totalWidth = 0;

    #lastRange = null;

    constructor(sheet, buffer = 2) {
        this.#sheet = sheet;
        this.#buffer = Math.max(0, Math.floor(Number(buffer) || 0));
    }

    get columns() {
        return this.#columns;
    }

    get totalWidth() {
        return this.#totalWidth;
    }

    get columnCount() {
        return this.#columns.length;
    }

    get lastRange() {
        return this.#lastRange;
    }

    /**
     * 전체 컬럼 정보 초기화
     *
     * sourceTable의 colgroup을 기준으로 생성한다.
     * left/right fixed 컬럼은 제외한다.
     */
    initialize = () => {

        const table = this.#sheet.sourceTable;

        if (!table) return;

        const cols = Array.from(
            table.querySelectorAll('colgroup col')
        );

        this.#columns = [];

        cols.forEach((col, index) => {

            const fixed = col.getAttribute('fixed');

            if (fixed === 'left' || fixed === 'right') {
                return;
            }

            const dataCol = Number(col.dataset.col);

            const width =
                parseFloat(col.getAttribute('width')) ||
                parseFloat(col.style.width) ||
                100;

            this.#columns.push({
                index: Number.isInteger(dataCol) && dataCol >= 0
                    ? dataCol
                    : index,
                width,
                col
            });
        });

        this.#rebuildOffsets();
    };

    /**
     * 누적 컬럼 너비 계산
     */
    #rebuildOffsets = () => {

        const columns = this.#columns;

        const offsets = new Float64Array(
            columns.length + 1
        );

        for (let i = 0; i < columns.length; i++) {
            offsets[i + 1] =
                offsets[i] + columns[i].width;
        }

        this.#offsets = offsets;

        this.#totalWidth =
            offsets[columns.length] || 0;

        this.#lastRange = null;
    };

    /**
     * 픽셀 위치에 해당하는 컬럼 인덱스 검색
     *
     * 이진 탐색 O(log N)
     */
    #findColumnIndex = (position) => {

        const offsets = this.#offsets;
        const count = this.#columns.length;

        if (count === 0) return -1;

        let low = 0;
        let high = count - 1;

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

    /**
     * 현재 가로 스크롤 위치에 따른 가시 컬럼 계산
     *
     * @param {number} scrollLeft
     * @param {number} viewportWidth
     */
    getRange = (scrollLeft, viewportWidth) => {

        const count = this.#columns.length;

        if (count === 0) {
            return {
                start: -1,
                end: -1,
                startIndex: -1,
                endIndex: -1,
                leftWidth: 0,
                rightWidth: 0,
                visibleWidth: 0,
                totalWidth: 0,
                columns: []
            };
        }

        const totalWidth = this.#totalWidth;

        const safeScrollLeft = Number.isFinite(scrollLeft)
            ? Math.max(0, Math.min(scrollLeft, totalWidth))
            : 0;

        const safeViewportWidth = Number.isFinite(viewportWidth)
            ? Math.max(0, viewportWidth)
            : 0;

        const viewRight = Math.min(
            totalWidth,
            safeScrollLeft + safeViewportWidth
        );

        const startIndex = Math.max(
            0,
            this.#findColumnIndex(safeScrollLeft) - this.#buffer
        );

        const endIndex = Math.min(
            count - 1,
            this.#findColumnIndex(
                Math.max(safeScrollLeft, viewRight - 0.001)
            ) + this.#buffer
        );

        const leftWidth = this.#offsets[startIndex];

        const rightWidth =
            totalWidth - this.#offsets[endIndex + 1];

        const visibleWidth =
            this.#offsets[endIndex + 1] -
            this.#offsets[startIndex];

        const visibleColumns =
            this.#columns.slice(startIndex, endIndex + 1);

        const range = {
            // 논리 컬럼 인덱스 (data-col)
            start: visibleColumns[0].index,
            end: visibleColumns[visibleColumns.length - 1].index,

            // 가상화 대상 컬럼 배열의 위치
            startIndex,
            endIndex,

            // Spacer 너비
            leftWidth,
            rightWidth,

            // 실제 렌더링 컬럼 너비 합계
            visibleWidth,

            totalWidth,

            // 렌더링할 컬럼 정보
            columns: visibleColumns
        };

        this.#lastRange = range;

        return range;
    };

    /**
     * 현재 Sheet의 가로 스크롤 위치로 계산
     */
    getCurrentRange = () => {

        const viewport = this.#sheet.querySelector(
            '.ng-sheet-body .ng-container-body'
        );

        if (!viewport || viewport.clientWidth <= 0) return null;

        return this.getRange(
            viewport.scrollLeft,
            viewport.clientWidth
        );
    };

    /**
     * 특정 논리 컬럼의 정보 조회
     */
    getColumn = (dataCol) => {
        return this.#columns.find(
            col => col.index === dataCol
        ) || null;
    };

    /**
     * 특정 논리 컬럼(data-col)의 body 내 픽셀 위치/너비 반환
     */
    getColumnMetrics = (dataCol) => {
        const idx = this.#columns.findIndex(col => col.index === dataCol);
        if (idx === -1) return null;

        const left = this.#offsets[idx];
        const width = this.#columns[idx].width;
        return {
            index: dataCol,
            arrayIndex: idx,
            left,
            right: left + width,
            width
        };
    };
    /**
     * 컬럼 너비 변경 시 재계산
     */
    invalidate = () => {
        this.initialize();
    };

    destroy = () => {

        this.#columns = [];
        this.#offsets = new Float64Array(0);

        this.#totalWidth = 0;
        this.#lastRange = null;
    };
}