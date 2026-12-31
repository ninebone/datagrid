import { trace } from "@nopeer";

export const COLLAPSED_WIDTH = 16;

export class TableCompiler {

    static compile($srcTable) {

        const $table = $srcTable.cloneNode(true);

        TableCompiler.resetColIndex($table, $table.querySelectorAll('thead tr'));
        TableCompiler.resetColIndex($table, $table.querySelectorAll('tbody.body tr[group-by]'));
        TableCompiler.resetColIndex($table, $table.querySelectorAll('tbody.body tr:not([group-by])'));
        TableCompiler.resetColIndex($table, $table.querySelectorAll('tfoot tr'));

        TableCompiler.#syncColAttributes($table);

        return $table;
    }

    static recompile($table) {


        TableCompiler.resetColIndex($table, $table.querySelectorAll('thead tr'));
        TableCompiler.resetColIndex($table, $table.querySelectorAll('tbody.body tr[group-by]'));
        TableCompiler.resetColIndex($table, $table.querySelectorAll('tbody.body tr:not([group-by])'));
        TableCompiler.resetColIndex($table, $table.querySelectorAll('tfoot tr'));

        TableCompiler.#syncColAttributes($table);

        return $table;
    }

    static #syncColAttributes($table) {

        $table.querySelectorAll('colgroup col').forEach(($col, i) => {
            $col.setAttribute('data-col', i);
            const fixed = $col.getAttribute('fixed');

            $table.querySelectorAll(`[data-col="${i}"]`).forEach($el => {
                fixed ? $el.setAttribute('fixed', fixed) : $el.removeAttribute('fixed');
            });
        });
    }

    static resetColIndex($table, trs) {

        const cols = $table.querySelectorAll('colgroup col');
        const grid = Array.from({ length: trs.length }, () => Array(cols.length).fill(null));

        trs.forEach(($tr, index) => {

            $tr.dataset.subrow = index;

            let colIndex = 0;

            $tr.querySelectorAll('th, td').forEach($cell => {

                while (colIndex < cols.length && grid[index][colIndex] !== null) {
                    colIndex++;
                }

                $cell.dataset.col = colIndex;

                const rowSpan = $cell.rowSpan || 1;
                const colSpan = $cell.colSpan || 1;

                for (let r = 0; r < rowSpan; r++) {
                    for (let c = 0; c < colSpan; c++) {
                        if (index + r < trs.length && colIndex + c < cols.length) {
                            grid[index + r][colIndex + c] = $cell;
                        }
                    }
                }

                colIndex += colSpan;
            });
        });
    }

    static buildCellMatrix($table, trs) {

        const colCount =
            $table.querySelectorAll('colgroup col').length;

        const rows = Array.from(trs);

        const matrix = Array.from(
            { length: rows.length },
            () => Array(colCount).fill(null)
        );

        const cells = [];

        rows.forEach(($tr, rowIndex) => {

            // 반드시 현재 TR의 직계 셀만 탐색
            const rowCells = $tr.querySelectorAll(
                ':scope > th, :scope > td'
            );

            rowCells.forEach($cell => {

                const col = Number($cell.dataset.col);

                if (!Number.isInteger(col) || col < 0) {
                    throw new Error(
                        `Invalid data-col: ${$cell.dataset.col}`
                    );
                }

                const colSpan = $cell.colSpan || 1;
                const rowSpan = $cell.rowSpan || 1;

                const meta = {
                    row: rowIndex,
                    subrow: Number($tr.dataset.subrow),
                    col,
                    colSpan,
                    rowSpan,
                    endCol: col + colSpan - 1,
                    endRow: rowIndex + rowSpan - 1,
                    cell: $cell
                };

                cells.push(meta);

                for (let r = rowIndex; r < rowIndex + rowSpan; r++) {

                    if (r >= rows.length) {
                        throw new Error(
                            `rowspan exceeds template rows: ${rowSpan}`
                        );
                    }

                    for (let c = col; c < col + colSpan; c++) {

                        if (c >= colCount) {
                            throw new Error(
                                `colspan exceeds column count: ${colSpan}`
                            );
                        }

                        if (matrix[r][c] !== null) {
                            throw new Error(
                                `Cell overlap at row=${r}, col=${c}`
                            );
                        }

                        matrix[r][c] = meta;
                    }
                }
            });
        });

        return {
            matrix,
            cells,
            rowCount: rows.length,
            colCount
        };
    }
}