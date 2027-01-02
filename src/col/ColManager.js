import { TableCompiler } from '@/layout/core/TableCompiler.js';
import { PreCompiler } from '@/layout/core/PreCompiler.js';

export class ColManager {

    #sheet;
    #host;

    constructor(sheet) {
        this.#sheet = sheet;
        this.#host = sheet.getRootNode?.()?.host;
    }

    getColumns = (options = {}) => {
        const includeRows = Boolean(options.includeRows);
        const includeSubrows = options.includeSubrows !== false;
        const includeIndicator = Boolean(options.includeIndicator);
        const tbl = this.#sheet?.sourceTable;
        if (!tbl) return [];

        const bodyRows = Array.from(tbl.querySelectorAll('tbody.body tr:not([group-by])'));
        const targetRows = bodyRows.length
            ? bodyRows
            : Array.from(tbl.querySelectorAll('tbody:not(.head):not(.foot) tr:not([group-by])'));

        const subrowCount = targetRows.length;
        if (!subrowCount) return [];

        const colEls = Array.from(tbl.querySelectorAll('colgroup col'));
        const { matrix = [], colCount = 0 } = TableCompiler.buildCellMatrix(tbl, targetRows) || {};
        const totalCols = Math.max(colEls.length, colCount || 0);
        if (!totalCols) return [];

        const normalizeFixed = (el) => {
            const val = el?.getAttribute('fixed');
            return val === 'left' || val === 'right' ? val : 'body';
        };

        const cols = Array.from({ length: totalCols }, (_, colIndex) => {
            const col = {
                col: colIndex,
                bind: null,
                expr: null,
                'cell-type': null,
                fixed: normalizeFixed(colEls[colIndex]),
                subrowCount
            };
            if (includeSubrows) col.subrows = [];
            if (includeRows) col.rows = [];
            return col;
        });

        const indicatorCols = new Set();

        matrix.forEach((rowMeta, rowIndex) => {
            if (!Array.isArray(rowMeta)) return;

            rowMeta.forEach((meta, colIndex) => {
                if (!meta || !cols[colIndex]) return;

                const cell = meta.cell;
                if (!cell) return;

                if (cell.classList.contains('row-indicator')) {
                    indicatorCols.add(colIndex);
                    return;
                }

                const exprEl = cell.hasAttribute('data-expr')
                    ? cell
                    : cell.querySelector('[data-expr]');
                const bindEl = cell.hasAttribute('data-bind')
                    ? cell
                    : cell.querySelector('[data-bind]');

                const bind =
                    cell.getAttribute('data-bind') ||
                    cell.getAttribute('data-field') ||
                    bindEl?.getAttribute('data-bind') ||
                    null;
                const expr = exprEl?.getAttribute('data-expr') ?? null;
                const cellType = cell.getAttribute('cell-type') || (expr ? 'expr' : null);

                const target = cols[colIndex];
                if (rowIndex === 0) {
                    if (bind) target.bind = bind;
                    if (expr) target.expr = expr;
                    if (cellType) target['cell-type'] = cellType;
                } else {
                    if (!target.bind && bind) target.bind = bind;
                    if (!target.expr && expr) target.expr = expr;
                    if (!target['cell-type'] && cellType) target['cell-type'] = cellType;
                }

                if (meta.row === rowIndex && meta.col === colIndex) {
                    const entry = {
                        row: rowIndex,
                        bind,
                        expr,
                        'cell-type': cellType,
                        colSpan: meta.colSpan || 1,
                        rowSpan: meta.rowSpan || 1
                    };
                    if (includeSubrows) target.subrows.push(entry);
                    if (includeRows) target.rows.push({ rowIndex, bind, expr, 'cell-type': cellType });
                }
            });
        });

        return cols.filter((c) => {
            if (!includeIndicator && indicatorCols.has(c.col)) return false;
            const hasSubrowMeta =
                Array.isArray(c.subrows) &&
                c.subrows.some((r) => r.bind || r.expr || r['cell-type']);
            return Boolean(c.bind || c.expr || c['cell-type'] || hasSubrowMeta);
        });
    };

    insertColumns(dataBind, template, options = {}) {
        const tbl = this.#sheet.sourceTable;
        const after = options.after ?? true;

        // 1. template PreCompile (다중 컬럼 배열 반환)
        const prepared = PreCompiler.prepareColumnTemplate(this.#host, tbl, template);
        if (!prepared.cols.length && !prepared.sections.tbody.length && !prepared.sections.thead.length) {
            return false;
        }

        // 2. 병합 준비 및 세로 경계(seam) 검증
        const snapshots = this.#buildSectionSnapshots(tbl);
        const baseCol = this.#resolveColByBind(tbl, dataBind);
        const insertCol = this.#computeInsertCol(tbl, baseCol, after);

        this.#assertSeamBoundary(snapshots, insertCol);

        // 원본 table DOM 수정 (colgroup + 각 섹션 셀)
        this.#insertColgroup(tbl, insertCol, baseCol, after, prepared.cols);
        this.#insertSectionCells(insertCol, prepared, snapshots);

        // 3. recompile + 시트 갱신
        this.#refresh(tbl);
        return true;
    }

    removeColumns(targets) {
        const list = (Array.isArray(targets) ? targets : [targets])
            .filter(v => v !== null && v !== undefined && !(typeof v === 'string' && !v.trim()));

        if (!list.length) return false;

        const tbl = this.#sheet.sourceTable;
        const colEls = tbl.querySelectorAll('colgroup col');

        // bind가 여러 개일 때 querySelectorAll 반복을 피하기 위해 1회만 매핑
        const bindMap = this.#buildBindColMap(tbl);

        const delCols = [...new Set(list.map(target => this.#resolveColTarget(tbl, target, colEls.length, bindMap)))]
            .filter(idx => Number.isInteger(idx) && idx >= 0)
            .sort((a, b) => b - a);

        if (!delCols.length) return false;

        // 1. 스냅샷은 삭제 전 딱 1번만 생성
        const snapshots = this.#buildSectionSnapshots(tbl);
        const delColSet = new Set(delCols);

        // 2. 섹션별로 DOM 1회 순회하며 셀 삭제 및 colSpan 차감
        for (const { matrix } of snapshots) {
            // 같은 셀이 여러 delCol에 걸쳐 있을 수 있으므로 제거할 개수만 집계
            const spanReduceMap = new Map();

            for (const delCol of delCols) {
                for (let rowIndex = 0; rowIndex < matrix.length; rowIndex++) {
                    const meta = matrix[rowIndex][delCol];
                    if (!meta || meta.cell.classList.contains('row-indicator')) continue;

                    // rowSpan으로 여러 행에 걸친 같은 셀을 중복 카운트하지 않도록
                    // 해당 셀이 시작하는 rowIndex(meta.row)에서만 집계
                    if (meta.row !== rowIndex) continue;

                    spanReduceMap.set(meta.cell, (spanReduceMap.get(meta.cell) || 0) + 1);
                }
            }

            // 실제 DOM 수정은 셀당 딱 1번만 수행
            for (const [cell, reduceCount] of spanReduceMap) {
                const currentSpan = cell.colSpan || 1;
                const nextSpan = currentSpan - reduceCount;

                if (nextSpan <= 0) {
                    cell.remove();
                } else {
                    cell.colSpan = nextSpan;
                }
            }
        }

        // 3. colgroup의 col 제거
        for (const delCol of delCols) {
            if (!colEls[delCol]) {
                throw new Error(`[ColManager] 삭제할 col 인덱스를 찾을 수 없습니다: ${delCol}`);
            }
            colEls[delCol].remove();
        }

        // ColManager.js - removeColumns() 내부
        /**
        const dirtyTypes = new Set();

        for (const delCol of delCols) {
            const colEl = colEls[delCol];
            if (!colEl) {
                throw new Error(`[ColManager] 삭제할 col 인덱스를 찾을 수 없습니다: ${delCol}`);
            }
            const fixed = colEl.getAttribute('fixed');
            dirtyTypes.add(fixed === 'left' ? 'left' : fixed === 'right' ? 'right' : 'body');
            colEl.remove();
        } */

        this.#refresh(tbl);

        return true;
    }

    #buildBindColMap(tbl) {
        const map = new Map();
        const elements = tbl.querySelectorAll('tbody.body [data-bind], thead [data-bind]');
        for (const el of elements) {
            const bind = el.getAttribute('data-bind');
            if (!bind || map.has(bind)) continue;
            const cell = el.closest('td, th');
            if (cell) map.set(bind, Number(cell.dataset.col));
        }
        return map;
    }

    insertAfter(dataBind, template) {
        return this.insertColumns(dataBind, template, { after: true });
    }

    insertBefore(dataBind, template) {
        return this.insertColumns(dataBind, template, { after: false });
    }

    #resolveColTarget(tbl, target, colCount) {
        if (typeof target === 'object' && target !== null) {
            if (Number.isInteger(target.col)) {
                return this.#assertValidColIndex(target.col, colCount);
            }
            if (typeof target.bind === 'string' && target.bind.trim()) {
                return this.#resolveColByBind(tbl, target.bind.trim());
            }
            throw new Error(`[ColManager] 유효하지 않은 컬럼 삭제 대상입니다: ${JSON.stringify(target)}`);
        }

        if (typeof target === 'number' && Number.isInteger(target)) {
            return this.#assertValidColIndex(target, colCount);
        }

        if (typeof target === 'string') {
            const trimmed = target.trim();
            if (/^\d+$/.test(trimmed)) {
                return this.#assertValidColIndex(Number(trimmed), colCount);
            }
            return this.#resolveColByBind(tbl, trimmed);
        }

        throw new Error(`[ColManager] 유효하지 않은 컬럼 삭제 대상입니다: ${String(target)}`);
    }

    #assertValidColIndex(colIndex, colCount) {
        if (!Number.isInteger(colIndex) || colIndex < 0 || colIndex >= colCount) {
            throw new Error(`[ColManager] col 인덱스 범위를 벗어났습니다: ${colIndex} (0 ~ ${colCount - 1})`);
        }
        return colIndex;
    }

    #sectionDefs() {
        return [
            { key: 'thead', selector: 'thead:not(.foot) tr:not(.col-indicator-rowgroup)', tag: 'th' },
            { key: 'bodyHead', selector: 'tbody.head tr', tag: 'td' },
            { key: 'tbody', selector: 'tbody.body tr:not([group-by])', tag: 'td' },
            { key: 'group', selector: 'tbody.body tr[group-by]', tag: 'td' },
            { key: 'bodyFoot', selector: 'tbody.foot tr', tag: 'td' },
            { key: 'tfoot', selector: 'tfoot tr', tag: 'td' }
        ];
    }

    #buildSectionSnapshots(tbl) {
        const snapshots = [];

        for (const def of this.#sectionDefs()) {
            const trs = Array.from(tbl.querySelectorAll(def.selector));
            if (!trs.length) continue;

            const matrixInfo = TableCompiler.buildCellMatrix(tbl, trs);
            snapshots.push({ ...def, trs, ...matrixInfo });
        }

        return snapshots;
    }

    #assertSeamBoundary(snapshots, insertCol) {
        for (const { key, matrix } of snapshots) {
            for (let rowIndex = 0; rowIndex < matrix.length; rowIndex++) {
                const rowMeta = matrix[rowIndex];
                const leftMeta = rowMeta[insertCol - 1];
                const rightMeta = rowMeta[insertCol];

                if (
                    leftMeta &&
                    rightMeta &&
                    leftMeta.cell === rightMeta.cell &&
                    !leftMeta.cell.classList.contains('row-indicator')
                ) {
                    throw new Error(
                        `[ColManager] 세로 경계 불일치: ${key} 행 ${rowIndex}의 colSpan이 경계(${insertCol})를 가로지릅니다.`
                    );
                }
            }
        }
    }

    #resolveColByBind(tbl, dataBind) {
        const elements = tbl.querySelectorAll('tbody.body [data-bind], thead [data-bind]');

        for (const el of elements) {
            if (el.getAttribute('data-bind') !== dataBind) continue;
            return Number(el.closest('td, th').dataset.col);
        }

        throw new Error(`[ColManager] data-bind="${dataBind}" 컬럼을 찾을 수 없습니다.`);
    }

    #computeInsertCol(tbl, baseCol, after) {
        const trs = tbl.querySelectorAll('tbody.body tr:not([group-by])');
        const { matrix } = TableCompiler.buildCellMatrix(tbl, trs);

        for (const row of matrix) {
            const meta = row[baseCol];
            if (!meta || meta.cell.classList.contains('row-indicator')) continue;

            return after ? meta.endCol + 1 : meta.col;
        }

        return after ? baseCol + 1 : baseCol;
    }

    #resolveFixed(cols, insertCol, baseCol, after) {
        const prevFixed = cols[insertCol - 1]?.getAttribute('fixed') || null;
        const nextFixed = cols[insertCol]?.getAttribute('fixed') || null;

        // 두 left 컬럼 사이나 두 right 컬럼 사이에 끼워 넣는 경우에만 고정 영역 유지
        if (prevFixed === 'left' && nextFixed === 'left') return 'left';
        if (prevFixed === 'right' && nextFixed === 'right') return 'right';

        // left 경계 바로 뒤(after: true)이면서 뒤쪽에 다른 left 컬럼이 없으면 body(null)
        if (after) return nextFixed === 'right' ? null : nextFixed;

        return prevFixed === 'left' ? null : prevFixed;
    }

    #insertColgroup(tbl, insertCol, baseCol, after, colsSpec) {
        const colgroup = tbl.querySelector('colgroup');
        const existingCols = Array.from(colgroup.querySelectorAll('col'));
        const fallbackWidth = parseInt(existingCols[baseCol]?.getAttribute('width'), 10) || 120;
        const ref = existingCols[insertCol] || null;

        // 루프 밖에서 1회만 계산 (400번 querySelectorAll 방지 + 삽입 중 nextFixed 오염 방지)
        const defaultFixed = this.#resolveFixed(existingCols, insertCol, baseCol, after);
        const frag = document.createDocumentFragment();

        colsSpec.forEach((spec) => {
            const width = spec.width ?? fallbackWidth;
            const fixed = spec.fixed ?? defaultFixed;

            const col = document.createElement('col');
            col.setAttribute('width', width);
            col.style.width = col.style.minWidth = col.style.maxWidth = `${width}px`;
            if (fixed) col.setAttribute('fixed', fixed);
//console.log(col, width);
            frag.appendChild(col);
        });

        if (ref) ref.before(frag);
        else colgroup.appendChild(frag);
    }

    #resolveSectionSources(key, sections) {
        switch (key) {
            case 'thead':
                return sections.thead;
            case 'tbody':
                return sections.tbody;
            case 'group':
                return sections.group.length ? sections.group : sections.tbody;
            case 'bodyHead':
            case 'bodyFoot':
            case 'tfoot':
                return sections.tfoot;
            default:
                return sections.tbody;
        }
    }

    #createFallbackCell(key, tag, bind) {
        const cell = document.createElement(tag);
        if (bind) cell.setAttribute('data-bind', bind);

        const isHeader = key === 'thead' || key === 'tfoot';
        const renderer = document.createElement(isHeader ? 'cell-renderer-thead' : 'cell-renderer');
        if (bind) renderer.setAttribute('data-bind', bind);
        renderer.setAttribute('content', '');
        cell.appendChild(renderer);

        if (!isHeader) cell.setAttribute('tabindex', '0');
        return cell;
    }

    #insertSectionCells(insertCol, prepared, snapshots) {
        const count = Math.max(
            prepared.cols.length,
            prepared.sections.tbody.length,
            prepared.sections.tfoot.length
        );

        for (const { key, tag, trs, matrix } of snapshots) {
            const sectionRows = prepared.sections[`${key}Rows`] || null;
            const sources = this.#resolveSectionSources(key, prepared.sections);
            // 이전 tr에서 rowspan으로 내려온 셀이 insertCol 위치를 이미 덮고 있는지 추적
            const activeRowSpans = new Map();

            trs.forEach((tr, rowIndex) => {
                const nextMeta = matrix[rowIndex]
                    .slice(insertCol)
                    .find(meta =>
                        meta &&
                        meta.cell.parentElement === tr &&
                        !meta.cell.classList.contains('row-indicator')
                    );

                const anchor = nextMeta?.cell || null;

                // 템플릿에 해당 rowIndex가 정의되어 있으면 행 단위 그대로 삽입
                if (sectionRows && sectionRows[rowIndex]) {
                    sectionRows[rowIndex].forEach(sourceCell => {
                        const cell = sourceCell.cloneNode(true);
                        const rowSpan = parseInt(cell.getAttribute('rowspan') || cell.rowSpan, 10) || 1;
                        const colSpan = parseInt(cell.getAttribute('colspan') || cell.colSpan, 10) || 1;

                        if (anchor) anchor.before(cell);
                        else tr.appendChild(cell);

                        if (rowSpan > 1) {
                            for (let r = 1; r < rowSpan; r++) {
                                const targetRow = rowIndex + r;
                                const spans = activeRowSpans.get(targetRow) || 0;
                                activeRowSpans.set(targetRow, spans + colSpan);
                            }
                        }
                    });
                    return;
                }

                // 이전 행의 rowspan이 이 행의 삽입 구간을 이미 채웠으면 중복 삽입 스킵
                const coveredCols = activeRowSpans.get(rowIndex) || 0;
                const remaining = Math.max(0, count - coveredCols);
                if (remaining === 0) return;

                for (let i = 0; i < remaining; i++) {
                    const cell = sources[i]
                        ? sources[i].cloneNode(true)
                        : this.#createFallbackCell(key, tag, prepared.binds[i]);

                    if (anchor) anchor.before(cell);
                    else tr.appendChild(cell);
                }
            });
        }
    }

    #removeSectionCells(delCol, snapshots) {
        for (const { trs, matrix } of snapshots) {
            const touched = new Set();

            trs.forEach((tr, rowIndex) => {
                const meta = matrix[rowIndex][delCol];
                if (!meta || touched.has(meta.cell) || meta.cell.classList.contains('row-indicator')) return;

                touched.add(meta.cell);

                if (meta.colSpan > 1) {
                    meta.cell.colSpan = meta.colSpan - 1;
                } else {
                    meta.cell.remove();
                }
            });
        }
    }

    #refresh(tbl, dirtyTypes) {
        tbl.querySelector('.col-indicator-rowgroup')?.remove();
        PreCompiler.createColIndicator(tbl);
        this.#sheet.recompileAndRefresh(dirtyTypes);
    }
}