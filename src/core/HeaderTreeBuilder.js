export class HeaderTreeBuilder {
  /**
   * 기존 호환용: 평면 헤더 목록 반환
   * @param {import('@/layout/nine-table-sheet.js').NineTableSheet} sheet
   * @param {Object} [options]
   * @param {number} [options.subrow=0]
   */
  static build(sheet, options = {}) {
    return HeaderTreeBuilder.buildWithTree(sheet, options).flat;
  }

  /**
   * 평면 목록(flat), 중첩 트리 JSON(tree), 유효 헤더 행 수(headerRowCount)를 함께 반환
   * @param {import('@/layout/nine-table-sheet.js').NineTableSheet} sheet
   * @param {Object} [options]
   * @param {number} [options.subrow=0]
   * @returns {{ flat: Array<Object>, tree: Array<Object>, headerRowCount: number }}
   */
  static buildWithTree(sheet, { subrow = 0 } = {}) {
    const tbl = sheet?.source?.table;
    const theadMatrix = sheet?.source?.cellMatrix?.thead;
    const bodyMatrix = sheet?.source?.cellMatrix?.body;
    if (!tbl || !theadMatrix) return { flat: [], tree: [], headerRowCount: 0 };

    const renderedLabelByCol = HeaderTreeBuilder.#collectRenderedLabels(sheet);
    const bodyMetaMap = HeaderTreeBuilder.#buildBodyMetaMap(bodyMatrix, subrow);

    const theadRows = Array.from(tbl.querySelectorAll('thead tr'));
    const validRowIndexes = theadRows
      .map((tr, i) => (tr.classList.contains('col-indicator-rowgroup') ? -1 : i))
      .filter((i) => i >= 0);

    const headerRowCount = validRowIndexes.length;
    const isMultiRow = headerRowCount > 1;

    const flat = [];
    const parentByCol = [];
    let seq = 0;

    for (const r of validRowIndexes) {
      const rowCells = theadMatrix.cells
        .filter((m) => m.row === r)
        .sort((a, b) => a.col - b.col);

      for (const meta of rowCells) {
        const th = meta.cell;
        if (!th || th.classList.contains('row-indicator')) continue;

        const id = `hdr_${seq++}`;
        const parentId = isMultiRow ? (parentByCol[meta.col]?.id ?? '') : '';
        const label = HeaderTreeBuilder.#resolveLabel(th, meta.col, renderedLabelByCol);

        if (label) {
          const { bind, expr, type } = HeaderTreeBuilder.#resolveBinding(
            bodyMetaMap,
            meta.col,
            th
          );

          flat.push({
            id,
            parentId,
            label,
            key: bind || id,
            col: meta.col,
            colSpan: meta.colSpan,
            rowSpan: meta.rowSpan,
            bind,
            expr,
            type
          });
        }

        if (isMultiRow) {
          for (let c = meta.col; c <= meta.endCol; c++) {
            parentByCol[c] = { id };
          }
        }
      }
    }

    const tree = HeaderTreeBuilder.toTree(flat);
    return { flat, tree, headerRowCount };
  }

  /**
   * flat 노드 배열을 중첩 트리 JSON(children 포함)으로 변환
   * @param {Array<Object>} flatNodes
   * @returns {Array<Object>}
   */
  static toTree(flatNodes = []) {
    const map = new Map();
    const roots = [];

    for (const node of flatNodes) {
      map.set(node.id, { ...node, children: [] });
    }

    for (const node of flatNodes) {
      const current = map.get(node.id);
      if (node.parentId && map.has(node.parentId)) {
        map.get(node.parentId).children.push(current);
      } else {
        roots.push(current);
      }
    }

    return roots;
  }

  static #collectRenderedLabels(sheet) {
    const map = new Map();
    if (typeof sheet?.querySelectorAll !== 'function') return map;

    sheet
      .querySelectorAll('thead tr:not(.col-indicator-rowgroup) th[data-col]')
      .forEach((th) => {
        const col = Number(th.dataset.col);
        if (!Number.isInteger(col) || col < 0 || map.has(col)) return;

        const text = HeaderTreeBuilder.#extractCleanText(th);
        if (text) map.set(col, text);
      });

    return map;
  }

  static #extractCleanText(el) {
    if (!el) return '';
    const clone = el.cloneNode(true);
    clone
      .querySelectorAll('nine-table-filter-button, nine-table-col-expand')
      .forEach((n) => n.remove());
    return (clone.textContent || '').replace(/\s+/g, ' ').trim();
  }

  static #resolveLabel(th, col, renderedLabelByCol) {
    const theadEl = th.querySelector('[content]');
    const contentAttr = (theadEl?.getAttribute('content') || '').trim();
    const directText = HeaderTreeBuilder.#extractCleanText(th);

    if (directText) return directText;
    if (contentAttr && !contentAttr.includes('{{') && !contentAttr.includes('${')) {
      return contentAttr;
    }
    return renderedLabelByCol.get(col) || contentAttr || '';
  }

  static #buildBodyMetaMap(bodyMatrix, targetSubrow) {
    const byCol = new Map();
    const cells = bodyMatrix?.cells ?? [];

    for (const meta of cells) {
      const existing = byCol.get(meta.col);
      if (!existing) {
        byCol.set(meta.col, meta);
        continue;
      }
      if (existing.subrow !== targetSubrow && meta.subrow === targetSubrow) {
        byCol.set(meta.col, meta);
      }
    }
    return byCol;
  }

  static #resolveBinding(bodyMetaMap, col, th) {
    const td = bodyMetaMap.get(col)?.cell ?? null;
    const bindEl = td?.querySelector('[data-bind]') ?? td;
    const exprEl = td?.querySelector('[data-expr]') ?? td;
    const typeEl = td?.querySelector('[type]') ?? td;

    const bind =
      bindEl?.getAttribute('data-bind') ||
      th.querySelector('[data-bind]')?.getAttribute('data-bind') ||
      '';
    const expr = exprEl?.getAttribute('data-expr') || '';
    const type = typeEl?.getAttribute('type') || 'string';

    return { bind, expr, type };
  }
}