import { trace } from "@nopeer";
import { TableCompiler } from "@/layout/core/TableCompiler.js";

export const COLLAPSED_WIDTH = 16;

export class PreCompiler {

    static initializeTable(host, tbl) {

        PreCompiler.#ensureColgroup(tbl);
        PreCompiler.#ensureThead(tbl);
        PreCompiler.#ensureSectionTbodys(tbl);

        PreCompiler.#ensureRowIndicator(tbl, host);

        PreCompiler.#normalizeColAttributes(tbl);

        TableCompiler.resetColIndex(tbl, tbl.querySelectorAll('thead tr'));
        TableCompiler.resetColIndex(tbl, tbl.querySelectorAll('tbody.body tr[group-by]'));
        TableCompiler.resetColIndex(tbl, tbl.querySelectorAll('tbody.body tr:not([group-by])'));
        TableCompiler.resetColIndex(tbl, tbl.querySelectorAll('tfoot tr'));

        PreCompiler.createColIndicator(tbl);

        PreCompiler.#normalizeCollapsibleAttributes(tbl);

        PreCompiler.#generateCell(host, tbl);

        PreCompiler.#initColExpanders(tbl);

        PreCompiler.#initFilterButtons(host, tbl);

        PreCompiler.#applyInitialCellWidths(tbl);

        return tbl;
    }

    /**
     * 동적 컬럼 삽입용 템플릿 정규화 (다중 컬럼 지원)
     * 반환 형태:
     * {
     *   binds: string[],
     *   cols: Array<{ width: number|null, fixed: string|null }>,
     *   sections: {
     *     thead: HTMLElement[],
     *     tbody: HTMLElement[],
     *     group: HTMLElement[],
     *     tfoot: HTMLElement[]
     *   }
     * }
     */
    static prepareColumnTemplate(host, tbl, template) {

        if (!template) {
            return {
                binds: [],
                cols: [],
                sections: {
                    thead: [],
                    tbody: [],
                    group: [],
                    tfoot: []
                }
            };
        }

        if (template instanceof Element) {
            return PreCompiler.#prepareFromElement(host, template);
        }

        if (typeof template === 'string') {
            const trimmed = template.trim();
            const hasSections = /<(colgroup|thead|tbody|tfoot)\b/i.test(trimmed);

            if (hasSections) {
                const wrapper = document.createElement('table');
                wrapper.innerHTML = PreCompiler.#normalizeTemplateHtml(trimmed);

                const colEls = Array.from(wrapper.querySelectorAll('colgroup col'));
                const theadRows = PreCompiler.#extractSectionRows(wrapper, 'thead');
                const tbodyRows = PreCompiler.#extractSectionRows(wrapper, 'tbody');
                const tfootRows = PreCompiler.#extractSectionRows(wrapper, 'tfoot');

                const tbodyCells = tbodyRows[0] || [];
                const tfootCells = tfootRows[0] || [];
                const count = Math.max(colEls.length, tbodyCells.length, tfootCells.length);

                const cols = [];
                const binds = [];

                for (let i = 0; i < count; i++) {
                    const colEl = colEls[i];
                    const tdCell = tbodyCells[i];
                    const tfCell = tfootCells[i];

                    const width = colEl?.getAttribute('width') ? parseInt(colEl.getAttribute('width'), 10) : null;
                    const fixed = colEl?.getAttribute('fixed') || null;
                    cols.push({ width, fixed });

                    const bind =
                        tdCell?.getAttribute('data-bind') ||
                        tfCell?.getAttribute('data-bind') ||
                        null;
                    binds.push(bind);
                }

                // tbody 모든 행 셀 래핑
                tbodyRows.forEach(row => {
                    row.forEach(tdCell => {
                        const cellType = tdCell.getAttribute('cell-type') || 'renderer';
                        if (cellType === 'input-number' && !tdCell.getAttribute('text-align')) {
                            tdCell.setAttribute('text-align', 'right');
                        }
                        PreCompiler.#wrapBodyCell(host, tdCell, {
                            bind: tdCell.getAttribute('data-bind') || null,
                            expr: tdCell.getAttribute('data-expr'),
                            type: tdCell.getAttribute('type'),
                            cellType,
                            content: tdCell.innerHTML
                        });
                    });
                });

                // thead 모든 행 셀 래핑
                theadRows.forEach(row => {
                    row.forEach(thCell => {
                        PreCompiler.#wrapTheadCell(thCell, {
                            bind: thCell.getAttribute('data-bind') || null,
                            cellType: thCell.getAttribute('cell-type') || 'renderer',
                            content: thCell.textContent
                        });
                    });
                });

                // tfoot 모든 행 셀 래핑
                tfootRows.forEach(row => {
                    row.forEach(tfCell => {
                        const footExpr = tfCell.getAttribute('data-expr');
                        const footBind = tfCell.getAttribute('data-bind') || null;
                        const tagName = `cell-${tfCell.getAttribute('cell-type') || 'renderer'}-thead`;
                        const attrs = [];
                        if (footBind) attrs.push(`data-bind="${footBind}"`);
                        if (footExpr) attrs.push(`data-expr="${footExpr}"`);
                        tfCell.innerHTML = `<${tagName} ${attrs.join(' ')} content="${tfCell.innerHTML}"></${tagName}>`;
                    });
                });

                const groupCells = tbodyCells.map(cell => cell.cloneNode(true));

                return {
                    binds,
                    cols,
                    sections: {
                        thead: theadRows[theadRows.length - 1] || [],
                        theadRows,
                        tbody: tbodyCells,
                        tbodyRows,
                        group: groupCells,
                        tfoot: tfootCells,
                        tfootRows
                    }
                };
            }

            // 섹션 태그가 없는 단순 <td>...</td><td>...</td> 문자열
            const container = document.createElement('table');
            container.innerHTML = trimmed.startsWith('<tr')
                ? `<tbody>${trimmed}</tbody>`
                : `<tbody><tr>${trimmed}</tr></tbody>`;

            const cells = Array.from(container.querySelectorAll('th, td'));
            const cols = [];
            const binds = [];
            const thead = [];
            const tbody = [];
            const group = [];
            const tfoot = [];

            cells.forEach(cell => {
                const prepared = PreCompiler.#prepareFromElement(host, cell);
                cols.push(...prepared.cols);
                binds.push(...prepared.binds);
                thead.push(...prepared.sections.thead);
                tbody.push(...prepared.sections.tbody);
                group.push(...prepared.sections.group);
                tfoot.push(...prepared.sections.tfoot);
            });

            return {
                binds,
                cols,
                sections: { thead, tbody, group, tfoot }
            };
        }

        // 객체 스펙
        const spec = template;
        const bind = spec.bind ?? spec.dataBind ?? null;
        const width = spec.width ?? null;
        const fixed = spec.fixed ?? null;

        const thead = document.createElement('th');
        thead.textContent = spec.label ?? bind ?? '';
        if (spec.headerColSpan > 1) thead.setAttribute('colspan', String(spec.headerColSpan));
        if (spec.headerRowSpan > 1) thead.setAttribute('rowspan', String(spec.headerRowSpan));
        if (spec.filtering !== undefined) thead.setAttribute('filtering', String(Boolean(spec.filtering)));
        PreCompiler.#wrapTheadCell(thead, {
            bind,
            cellType: spec.headerCellType || 'renderer',
            content: spec.headerContent ?? (spec.label ?? bind ?? '')
        });

        const tbody = document.createElement('td');
        if (bind) tbody.setAttribute('data-bind', bind);
        if (spec.expr) tbody.setAttribute('data-expr', spec.expr);
        if (spec.align) tbody.setAttribute('text-align', spec.align);
        if (spec.cellType) tbody.setAttribute('cell-type', spec.cellType);
        if (spec.html) tbody.setAttribute('html', 'true');
        PreCompiler.#wrapBodyCell(host, tbody, {
            bind,
            expr: spec.expr ?? null,
            type: spec.type ?? null,
            cellType: spec.cellType || 'renderer',
            content: spec.content ?? ''
        });

        const group = document.createElement('td');
        if (spec.groupBind) group.setAttribute('data-bind', spec.groupBind);
        if (spec.groupExpr) group.setAttribute('data-expr', spec.groupExpr);
        if (spec.align) group.setAttribute('text-align', spec.align);
        if (spec.groupHtml || spec.html) group.setAttribute('html', 'true');
        PreCompiler.#wrapBodyCell(host, group, {
            bind: spec.groupBind ?? null,
            expr: spec.groupExpr ?? null,
            type: spec.type ?? null,
            cellType: spec.groupCellType || spec.cellType || 'renderer',
            content: spec.groupContent ?? ''
        });

        const tfoot = document.createElement('td');
        if (spec.footExpr) tfoot.setAttribute('data-expr', spec.footExpr);
        if (spec.align) tfoot.setAttribute('text-align', spec.align);
        PreCompiler.#wrapTheadCell(tfoot, {
            bind: null,
            cellType: spec.footCellType || 'renderer',
            content: spec.footContent ?? ''
        });

        return {
            binds: [bind],
            cols: [{ width, fixed }],
            sections: {
                thead: [thead],
                tbody: [tbody],
                group: [group],
                tfoot: [tfoot]
            }
        };
    }

    static #prepareFromElement(host, el) {
        const clone = el.cloneNode(true);
        const bind = clone.getAttribute('data-bind') || clone.querySelector('[data-bind]')?.getAttribute('data-bind') || null;
        const width = clone.getAttribute('width') ? parseInt(clone.getAttribute('width'), 10) : null;
        const fixed = clone.getAttribute('fixed') || null;

        const thead = document.createElement('th');
        thead.textContent = clone.getAttribute('label') || bind || clone.textContent || '';
        PreCompiler.#wrapTheadCell(thead, {
            bind,
            cellType: 'renderer',
            content: thead.textContent
        });

        if (clone.tagName !== 'TD') {
            const td = document.createElement('td');
            Array.from(clone.attributes).forEach(attr => td.setAttribute(attr.name, attr.value));
            td.innerHTML = clone.innerHTML;
            PreCompiler.#wrapBodyCell(host, td, {
                bind,
                expr: td.getAttribute('data-expr'),
                type: td.getAttribute('type'),
                cellType: td.getAttribute('cell-type') || 'renderer',
                content: td.innerHTML
            });
            return {
                binds: [bind],
                cols: [{ width, fixed }],
                sections: {
                    thead: [thead],
                    tbody: [td],
                    group: [td.cloneNode(true)],
                    tfoot: [thead.cloneNode(true)]
                }
            };
        }

        PreCompiler.#wrapBodyCell(host, clone, {
            bind,
            expr: clone.getAttribute('data-expr'),
            type: clone.getAttribute('type'),
            cellType: clone.getAttribute('cell-type') || 'renderer',
            content: clone.innerHTML
        });

        return {
            binds: [bind],
            cols: [{ width, fixed }],
            sections: {
                thead: [thead],
                tbody: [clone],
                group: [clone.cloneNode(true)],
                tfoot: [thead.cloneNode(true)]
            }
        };
    }

    static #wrapBodyCell(host, $cell, { bind, expr, type, cellType, content }) {
        const tagName = `cell-${cellType}`;
        const attrs = [];
        if (bind) attrs.push(`data-bind="${bind}"`);
        if (expr) attrs.push(`data-expr="${expr}"`);
        if (type) attrs.push(`type="${type}"`);

        $cell.innerHTML = `<${tagName} ${attrs.join(' ')} content="${content ?? ''}"></${tagName}>`;
        $cell.setAttribute('tabindex', '0');
    }

    static #wrapTheadCell($cell, { bind, cellType, content }) {
        const tagName = `cell-${cellType}-thead`;
        const attrs = [];
        if (bind) attrs.push(`data-bind="${bind}"`);
        $cell.innerHTML = `<${tagName} ${attrs.join(' ')} content="${content ?? ''}"></${tagName}>`;
    }

    static createColIndicator(tbl) {
        const thead = tbl.querySelector('thead');
        if (!thead || thead.querySelector('.col-indicator-rowgroup')) return;

        const tdTmpl = `<th data-col="@col" class="col-indicator" scope="col"></th>`;

        const tr = thead.insertRow(0);
        tr.setAttribute('role', 'row');
        tr.classList.add('col-indicator-rowgroup');
        tr.classList.add('collapse');

        const firstRow = tbl.querySelector('tbody tr');
        if (!firstRow) return;

        let cnt = 0;
        firstRow.querySelectorAll('th, td').forEach(td => {
            if (!td.classList.contains('dummy')) {
                const colSpan = td.colSpan || 1;
                for (let i = 0; i < colSpan; i++) {
                    const html = tdTmpl.replace('@col', cnt).replace('@text', PreCompiler.#numToExcelCol(cnt++));
                    tr.insertAdjacentHTML('beforeend', html);
                }
            }
        });

        const cols = Array.from(tbl.querySelectorAll('colgroup col'));
        tr.querySelectorAll('.col-indicator').forEach((el, i) => {
            const col = cols[i];
            if (!col) return;
            const background = col.getAttribute('background');
            if (background) {
                el.style.background = background;
                col.removeAttribute('background');
            }
        });
    }

    static #numToExcelCol(num) {
        let text = '';
        for (let n = num; n >= 0; n = Math.floor(n / 26) - 1) {
            text = String.fromCharCode(65 + (n % 26)) + text;
        }
        return text;
    }

    static #ensureSectionTbodys(tbl) {
        let tbody = tbl.querySelector('tbody:not(.head):not(.foot)');
        if (!tbody) return;

        tbody.classList.add('body');

        if (!tbl.querySelector('tbody.head')) {
            const headTbody = document.createElement('tbody');
            headTbody.classList.add('head');
            tbody.before(headTbody);
        }

        if (!tbl.querySelector('tbody.foot')) {
            const footTbody = document.createElement('tbody');
            footTbody.classList.add('foot');
            tbody.after(footTbody);
        }
    }

    static #ensureColgroup(tbl) {
        let colgroup = tbl.querySelector('colgroup');
        if (!colgroup) {
            colgroup = document.createElement('colgroup');
            tbl.prepend(colgroup);
        }

        if (colgroup.querySelectorAll('col').length === 0) {
            const refRow = tbl.querySelector('tbody tr') || tbl.querySelector('thead tr:not(.col-indicator-rowgroup)');
            let colCount = 1;
            if (refRow) {
                colCount = Array.from(refRow.querySelectorAll('th, td')).reduce((sum, cell) => {
                    return sum + (parseInt(cell.getAttribute('colspan') || cell.colSpan, 10) || 1);
                }, 0);
            }
            colCount = Math.max(colCount, 1);

            for (let i = 0; i < colCount; i++) {
                const col = document.createElement('col');
                colgroup.appendChild(col);
            }
        }
    }

    static #normalizeColAttributes(tbl) {
        const cols = Array.from(tbl.querySelectorAll('colgroup col'));
        if (cols.length === 0) return;

        const containerWidth = tbl.clientWidth || 0;
        const defaultWidth = Math.max(Math.floor(containerWidth / cols.length), 100);

        cols.forEach((col, i) => {
            if (!col.hasAttribute('data-col')) {
                col.setAttribute('data-col', i);
            }

            const width = col.getAttribute('width') || parseInt(col.style.width, 10) || defaultWidth;
            col.setAttribute('width', width);

            const widthVal = String(width).includes('px') ? width : `${width}px`;
            col.style.width = col.style.minWidth = col.style.maxWidth = widthVal;
        });
    }

    static #ensureThead(tbl) {
        let thead = tbl.querySelector('thead:not(.foot)');
        if (!thead) {
            thead = document.createElement('thead');
        }

        const colgroup = tbl.querySelector('colgroup');
        if (colgroup) {
            colgroup.after(thead);
        } else {
            tbl.prepend(thead);
        }

        let theadFoot = tbl.querySelector('thead.foot');
        if (!theadFoot) {
            theadFoot = document.createElement('thead');
            theadFoot.classList.add('foot');
            thead.after(theadFoot);
        }
    }

    static #normalizeCollapsibleAttributes(tbl) {
        const headers = tbl.querySelectorAll('thead th, thead td');
        headers.forEach(cell => {
            const isCollapsed = cell.getAttribute('collapsed') === 'true';
            if (isCollapsed && cell.getAttribute('collapsible') !== 'true') {
                cell.setAttribute('collapsible', 'true');
            }
        });
    }

    static #generateCell(host, $tbl) {
        const targetAttributes = ['data-bind', 'data-expr', 'type'];
        let autoIdCounter = 0;

        $tbl.querySelectorAll('tbody th, tbody td').forEach($cell => {
            const cellType = $cell.getAttribute('cell-type') || "renderer";
            const tagName = `cell-${cellType}`;

            if (cellType === 'input-number') {
                const attr = $cell.getAttribute("text-align");
                if (!attr) {
                    $cell.setAttribute("text-align", "right");
                }
            }

            const $datalist =$cell.querySelector("datalist");
            if ($datalist) {
                const l = [];
                $datalist.querySelectorAll('option').forEach($option => {
                    l.push({
                        k: $option.getAttribute("k"),
                        v: $option.getAttribute("v"),
                        value: $option.getAttribute("value"),
                    });
                });

                const uniqueFuncName = `__ds_${Date.now()}_${++autoIdCounter}`;
                if (host) {
                    host[uniqueFuncName] = () => l;
                }

                $cell.setAttribute("data-source", `host.${uniqueFuncName}()`);
                $datalist.remove();
            }

            const originalContent = $cell.innerHTML;
            const innerAttrs = targetAttributes
                .filter(attr => $cell.hasAttribute(attr))
                .map(attr => `${attr}="${$cell.getAttribute(attr)}"`);

            $cell.innerHTML = `<${tagName} ${innerAttrs.join(' ')} content="${originalContent}"></${tagName}>`;
            $cell.setAttribute('tabindex', '0');
        });

        $tbl.querySelectorAll('thead th, thead td, tfoot th, tfoot td').forEach($cell => {
            const cellType = $cell.getAttribute('cell-type') || "renderer";
            const tagName = `cell-${cellType}-thead`;

            const originalContent = $cell.innerHTML;
            const innerAttrs = targetAttributes
                .filter(attr => $cell.hasAttribute(attr))
                .map(attr => `${attr}="${$cell.getAttribute(attr)}"`);

            $cell.innerHTML = `<${tagName} ${innerAttrs.join(' ')} content="${originalContent}"></${tagName}>`;
        });
    }

    static #initFilterButtons(host, tbl) {
        const hostFilter = host?.getAttribute('filtering') === 'true';
        const tableFilter = tbl.getAttribute('filtering') === 'true';

        tbl.querySelectorAll('thead tr:not(.col-indicator-rowgroup) th, thead tr:not(.col-indicator-rowgroup) td').forEach(cell => {
            const finalFiltering = cell.getAttribute('filtering') === 'true' || tableFilter || hostFilter;
            cell.setAttribute('filtering', finalFiltering ? 'true' : 'false');

            if (finalFiltering && !cell.querySelector('nine-table-filter-button')) {
                cell.appendChild(document.createElement('nine-table-filter-button'));
            }
        });
    }

    static #initColExpanders(tbl) {
        tbl.querySelectorAll('thead th, thead td').forEach(cell => {
            const isCollapsible = cell.getAttribute('collapsible') === 'true' || cell.getAttribute('expandable') === 'true';
            if (!isCollapsible) return;

            const colIndex = parseInt(cell.dataset.col, 10);
            const colSpan = cell.colSpan || 1;
            const col = tbl.querySelector(`colgroup col[data-col="${colIndex}"]`);

            const currentWidth = col ? (parseInt(col.getAttribute('width'), 10) || 100) : 100;

            if (!cell.dataset.expandWidth || parseInt(cell.dataset.expandWidth, 10) <= COLLAPSED_WIDTH) {
                cell.dataset.expandWidth = String(currentWidth > COLLAPSED_WIDTH ? currentWidth : 100);
            }

            let expandBtn = cell.querySelector('nine-table-col-expand');
            if (!expandBtn) {
                expandBtn = document.createElement('nine-table-col-expand');
                cell.insertBefore(expandBtn, cell.firstChild);
            }

            const isCollapsed = cell.getAttribute('collapsed') === 'true';

            if (isCollapsed) {
                expandBtn.classList.add('collapsed');
                expandBtn.classList.remove('expand');
                expandBtn.setAttribute('collapsed', 'true');

                const targetWidth = Math.max(10, Math.floor(COLLAPSED_WIDTH / colSpan));
                if (!isNaN(colIndex)) {
                    for (let i = 0; i < colSpan; i++) {
                        const targetCol = tbl.querySelector(`colgroup col[data-col="${colIndex + i}"]`);
                        if (targetCol) {
                            targetCol.setAttribute('width', targetWidth);
                        }
                    }
                }
            } else {
                expandBtn.classList.remove('collapsed');
                expandBtn.classList.add('expand');
                expandBtn.setAttribute('collapsed', 'false');
            }
        });
    }

    static #ensureRowIndicator(tbl, host) {
        const w = tbl.getAttribute("row-indicator") === 'true' ? 48 : 4;
        const colgroup = tbl.querySelector('colgroup');

        if (colgroup && !colgroup.querySelector('.row-indicator-col')) {
            const col = document.createElement('col');
            col.className = 'row-indicator-col';
            col.setAttribute('fixed', 'left');
            col.setAttribute('width', w);
            col.style.width = col.style.minWidth = col.style.maxWidth = `${w}px`;
            colgroup.prepend(col);
        }

        tbl.querySelectorAll('thead, tbody, tfoot').forEach(section => {
            const rows = Array.from(section.querySelectorAll('tr'));
            if (rows.length === 0) return;

            const groups = [];
            let currentGroup = null;

            rows.forEach(tr => {
                if (tr.classList.contains('col-indicator-rowgroup')) return;

                if (tr.getAttribute('group-by')) {
                    groups.push({ isGrouping: true, rows: [tr] });
                    currentGroup = null;
                } else {
                    if (!currentGroup || currentGroup.isGrouping !== false) {
                        currentGroup = { isGrouping: false, rows: [tr] };
                        groups.push(currentGroup);
                    } else {
                        currentGroup.rows.push(tr);
                    }
                }
            });

            groups.forEach(group => {
                const groupRows = group.rows;
                if (groupRows.length === 0) return;

                const firstTr = groupRows[0];
                if (firstTr.querySelector(':scope > th.row-indicator')) return;

                const indicatorCell = document.createElement('th');
                indicatorCell.className = 'row-indicator';
                indicatorCell.setAttribute('cell-type', 'row-indicator');

                if (!group.isGrouping && groupRows.length > 1) {
                    indicatorCell.rowSpan = groupRows.length;
                }

                firstTr.insertBefore(indicatorCell, firstTr.firstElementChild);
            });
        });
    }

    static #applyInitialCellWidths(tbl) {
        tbl.querySelectorAll('th[data-col], td[data-col]').forEach(cell => {
            const startColIdx = parseInt(cell.getAttribute('data-col'), 10);
            if (isNaN(startColIdx)) return;

            const colSpan = parseInt(cell.getAttribute('colspan') || cell.colSpan, 10) || 1;
            let totalWidth = 0;

            for (let i = 0; i < colSpan; i++) {
                const targetIdx = startColIdx + i;
                const col = tbl.querySelector(`colgroup col[data-col="${targetIdx}"]`);
                if (col) {
                    totalWidth += parseInt(col.getAttribute('width'), 10) || 100;
                }
            }
        });
    }

    static #normalizeTemplateHtml(trimmed) {
        let html = trimmed;
        // <col ...></colgroup> 처럼 여는 colgroup 태그가 빠진 경우 보정
        if (/<col\b[^>]*>\s*<\/colgroup>/i.test(html) && !/<colgroup\b/i.test(html)) {
            html = `<colgroup>${html}`;
        }
        return html;
    }
    static #extractSectionRows(wrapper, sectionTag) {
        const trs = Array.from(wrapper.querySelectorAll(`${sectionTag} tr`));
        if (trs.length > 0) {
            return trs.map(tr =>
                Array.from(tr.querySelectorAll('th, td')).map(el => el.cloneNode(true))
            );
        }
        const flat = Array.from(wrapper.querySelectorAll(`${sectionTag} th, ${sectionTag} td`))
            .map(el => el.cloneNode(true));
        return flat.length > 0 ? [flat] : [];
    }
}