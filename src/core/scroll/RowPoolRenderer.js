export class RowPoolRenderer {

    #BUFFER_ROW_COUNT = 3;

    #sheet;
    #cachedRowCount = 0;
    #firstTr = null;

    constructor(sheet) {
        this.#sheet = sheet;
    }

    get bufferRowCount() { return this.#BUFFER_ROW_COUNT; }

    get cachedRowCount() {
        return this.#cachedRowCount;
    }

    get firstTr() {
        return this.#firstTr;
    }

    updateRowCount = () => {
        const innerHeight = this.#sheet.viewport.innerHeight;
        const baseHeight = this.#sheet.template.height;
        const groupHeight = this.#sheet.template.group?.height || 0;

        if (innerHeight > 0 && baseHeight > 0) {
            const effectiveDataHeight =
                baseHeight - groupHeight > 0
                    ? baseHeight - groupHeight
                    : baseHeight;

            const visibleRows = Math.ceil(innerHeight / effectiveDataHeight);

            let dynamicBuffer = this.#BUFFER_ROW_COUNT;
            if (this.#sheet.isGroupBy && groupHeight > 0) {
                const groupRows =
                    Math.ceil(innerHeight / groupHeight) +
                    this.#BUFFER_ROW_COUNT;
                dynamicBuffer += (this.#sheet.viewport.group?.length || 0) * groupRows;
            }

            this.#cachedRowCount = visibleRows + dynamicBuffer;
        }
    };

    renderAll = () => {
        ['.ng-container-body', '.ng-container-left', '.ng-container-right'].forEach((selector) => {
            const container = this.#sheet.querySelector(`.ng-sheet-body ${selector}`);
            if (container && container.querySelector('tbody')) {
                this.#renderRows(container);
            }
        });

        this.syncRowHeights();
    };

    #renderRows = (container) => {
        let targetFixedType = null;
        if (container.classList.contains('ng-container-left')) targetFixedType = 'left';
        else if (container.classList.contains('ng-container-right')) targetFixedType = 'right';

        const isBody = targetFixedType === null;
        const targetTbody = container.querySelector('tbody.body');
        if (!targetTbody) return;

        let templateTrs = [];
        let groupTemplateTrs = [];

        if (isBody && this.#sheet.columnPoolRenderer && this.#sheet.source?.cellMatrix?.body) {
            const renderer = this.#sheet.columnPoolRenderer;
            const range = renderer.range ?? this.#sheet.columnVirtualizer?.getCurrentRange();

            if (range) {
                const bodyTemplates = renderer.createVirtualRows(
                    this.#sheet.source.cellMatrix.body,
                    range
                );

                const groupMatrix = this.#sheet.source.cellMatrix.group;
                if (groupMatrix?.cells?.length) {
                    groupTemplateTrs = renderer.createVirtualRows(groupMatrix, range);
                    groupTemplateTrs.forEach((tr) => {
                        if (!tr.hasAttribute('group-by')) {
                            tr.setAttribute('group-by', '');
                        }
                    });
                }

                // sourceTable의 tbody.body tr 순서를 그대로 유지하며 body/group 템플릿 합치기
                const sourceTrs = Array.from(
                    this.#sheet.sourceTable.querySelectorAll('tbody.body tr')
                );
                let bodyIdx = 0;
                let groupIdx = 0;

                templateTrs = sourceTrs.map((srcTr) => {
                    if (srcTr.hasAttribute('group-by')) {
                        const gTr = groupTemplateTrs[groupIdx++];
                        if (gTr) {
                            gTr.setAttribute('group-by', srcTr.getAttribute('group-by') || '');
                            return gTr;
                        }
                    }
                    return bodyTemplates[bodyIdx++];
                }).filter(Boolean);
            }
        }

        // fallback (fixed 영역 또는 cellMatrix 미준비 시 기존 로직)
        if (templateTrs.length === 0) {
            templateTrs = Array.from(this.#sheet.sourceTable.querySelectorAll('tbody.body tr')).map((tr) => {
                const clonedTr = tr.cloneNode(true);

                if (targetFixedType === 'left') {
                    clonedTr.querySelectorAll('th,td').forEach(($cell) => {
                        if ($cell.getAttribute('fixed') !== 'left') $cell.remove();
                    });
                } else if (targetFixedType === 'right') {
                    clonedTr.querySelectorAll('th,td').forEach(($cell) => {
                        if ($cell.getAttribute('fixed') !== 'right') $cell.remove();
                    });
                } else {
                    clonedTr.querySelectorAll('[fixed=left], [fixed=right]').forEach(($cell) => {
                        $cell.remove();
                    });
                }

                return clonedTr;
            });
        }

        if (templateTrs.length === 0) return;

        targetTbody.querySelectorAll('tr').forEach((tr) => tr.remove());

        const fragment = document.createDocumentFragment();
        for (let i = 0; i < this.#cachedRowCount; i++) {
            templateTrs.forEach((tmpl) => fragment.appendChild(tmpl.cloneNode(true)));
        }
        targetTbody.appendChild(fragment);

        const sourceGroupTrs = groupTemplateTrs.length
            ? groupTemplateTrs
            : templateTrs.filter((tmpl) => tmpl.hasAttribute('group-by'));

        const fragment2 = document.createDocumentFragment();
        const totalGroupingCount = sourceGroupTrs.length;

        sourceGroupTrs.forEach((tmpl, trIndex) => {
            const $clonedTr = tmpl.cloneNode(true);
            $clonedTr.style.position = 'relative';
            $clonedTr.style.zIndex = (totalGroupingCount - trIndex) * 10;
            fragment2.appendChild($clonedTr);
        });

        const thead = container.querySelector('thead.foot');
        if (thead) {
            thead.querySelectorAll('tr').forEach((tr) => tr.remove());
            thead.appendChild(fragment2);
        }

        if (isBody) {
            this.#firstTr = targetTbody.querySelector('tr');
        }

        targetTbody.trs = Array.from(container.querySelectorAll('tbody.body tr'));
    };

    syncRowHeights = () => {
        const leftTable = this.#sheet.querySelector('.ng-sheet-body .ng-container-left table');
        const bodyTable = this.#sheet.querySelector('.ng-sheet-body .ng-container-body table');
        const rightTable = this.#sheet.querySelector('.ng-sheet-body .ng-container-right table');

        if (!bodyTable) return;

        const leftRows = leftTable ? Array.from(leftTable.querySelectorAll('tbody tr')) : [];
        const bodyRows = Array.from(bodyTable.querySelectorAll('tbody tr'));
        const rightRows = rightTable ? Array.from(rightTable.querySelectorAll('tbody tr')) : [];

        const maxRows = Math.max(leftRows.length, bodyRows.length, rightRows.length);

        for (let i = 0; i < maxRows; i++) {
            const heights = [
                leftRows[i]?.getBoundingClientRect().height || 0,
                bodyRows[i]?.getBoundingClientRect().height || 0,
                rightRows[i]?.getBoundingClientRect().height || 0,
            ];
            const maxHeight = Math.max(...heights);

            if (maxHeight > 0) {
                if (leftRows[i]) leftRows[i].style.height = `${maxHeight}px`;
                if (bodyRows[i]) bodyRows[i].style.height = `${maxHeight}px`;
                if (rightRows[i]) rightRows[i].style.height = `${maxHeight}px`;
            }
        }
    };

    refreshFixed = () => {
        this.#sheet.querySelectorAll('thead tr, tfoot tr').forEach(($tr) => {
            Array.from($tr.cells).forEach(($cell) => {
                const customComp = Array.from($cell.children).find(
                    ($el) => $el.tagName.toLowerCase().startsWith('cell-') || typeof $el.refresh === 'function'
                );
                customComp?.refresh?.();
            });
        });
    };

    hideAllRows = () => {
        [
            this.#sheet.elements.left?.tbody?.body,
            this.#sheet.elements.body?.tbody?.body,
            this.#sheet.elements.right?.tbody?.body,
        ].forEach(($tbody) => {
            if (!$tbody || !$tbody.trs) return;
            $tbody.trs.forEach(($tr) => {
                $tr.classList.add('hidden');
                $tr.dataset.matrixRow = null;
                $tr.dataset.row = null;
                $tr.dataset.index = null;
                $tr._hasBoundData = false;
                $tr._rawGroup = null;

                if ($tr.__dynamicClasses?.length) {
                    $tr.classList.remove(...$tr.__dynamicClasses);
                    $tr.__dynamicClasses = null;
                }
            });
        });
    };
}