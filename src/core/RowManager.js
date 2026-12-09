import { trace } from "@nopeer";
import { NINE_TABLE } from "@/core/constants.js";
import { GROUP_IDX } from "@/data/Grouping.js";
import { VirtualScrollCalculator } from "@/core/scroll/VirtualScrollCalculator.js";
import { CellRenderScheduler } from "@/core/scroll/CellRenderScheduler.js";
import { RowPoolRenderer } from "@/core/scroll/RowPoolRenderer.js";

export class RowManager {

    #host;
    #sheet;

    #chchedAllRecords;

    #resizeObserver = null;
    #sheetHeight = 0;

    #isProgrammaticScroll = false;

    #isHandlingScroll = false;
    #scrollQueue = [];

    #cellScheduler;
    #rowPool;

    constructor(sheet) {
        this.#host = sheet.getRootNode().host;
        this.#sheet = sheet;

        this.#cellScheduler = new CellRenderScheduler(sheet);
        this.#rowPool = new RowPoolRenderer(sheet);

        this.#initResizeObserver();
    }

    #enqueueScroll = (scrollTop, force = false) => {
        // 1번 처리 중 들어온 중간 요청(2, 3)은 버리고 가장 최신(4)만 큐에 남김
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
                this.#handleScroll(latest.scrollTop, latest.force);
            }
        } finally {
            this.#isHandlingScroll = false;
        }
    };



    getRowHeight() {
        return this.#sheet.template.height;
    }

    refresh = (force = false) => {
        if (!this.#sheet.classList.contains('active')) return;

        const bodyViewport = this.#sheet.querySelector('.ng-sheet-body');
        if (!bodyViewport) return;

        const wasInvalidHeight = !this.#sheet.template.height || this.#sheet.template.height <= 0;

        if (wasInvalidHeight) {
            this.#rowPool.updateRowCount();
            if (this.#sheet.template.height && this.#sheet.template.height > 0) {
                this.#rowPool.renderAll();
            }
        }

        this.#chchedAllRecords = this.#host.data.getArray();

        this.#enqueueScroll(bodyViewport.scrollTop, force);
        this.#rowPool.refreshFixed();

        this.#sheet.querySelector('nine-table-vscrollbar')?.refresh();
    };

    #handleScroll = (scrollTop, force = false) => {

        const rowHeight = this.#sheet.template.height;
        if (!rowHeight || rowHeight <= 0) return;

        if (this.#sheet.isGroupBy) {
            this.#handleGroupedScroll(scrollTop, force);
            return;
        }

        if (this.#sheet.isTree) {
            this.#handleTreeScroll(scrollTop, force);
            return;
        }

        const viewRecords = this.#sheet.view.getArray();
        const totalCount = viewRecords.length;

        if (totalCount === 0) {
            this.#sheet.elements.scrollHolder.style.height = '0px';
            this.#rowPool.hideAllRows();
            return;
        }

        const fixedHeight = (this.#sheet.elements.body.thead?.offsetHeight || 0) +
            (this.#sheet.elements.body.tfoot?.offsetHeight || 0) +
            this.#sheet.elements.body.tbody.head.offsetHeight;

        const viewHeight = this.#sheet.querySelector('.ng-sheet-body').offsetHeight || 0;
        const rawTotalHeight = Math.max(totalCount * rowHeight - (viewHeight - fixedHeight - rowHeight) - rowHeight, 0);

        const { virtualHeight, startIndex, offsetY } = VirtualScrollCalculator.calcFixedMetrics({
            totalCount,
            rowHeight,
            rawTotalHeight,
            scrollTop
        });

        this.#sheet.elements.scrollHolder.style.height = `${virtualHeight}px`;

        this.#sheet.elements.left.tbody.body.style.transform =
            this.#sheet.elements.body.tbody.body.style.transform =
                this.#sheet.elements.right.tbody.body.style.transform = `translate3d(0px, -${offsetY}px, 0px)`;

        const firstTr = this.#rowPool.firstTr;
        const currentStartIndex = firstTr && firstTr.dataset.index !== undefined && firstTr.dataset.index !== 'null'
            ? parseInt(firstTr.dataset.index, 10)
            : -1;

        if (!force && currentStartIndex === startIndex) {
            return;
        }

        //trace.log("handleScroll", totalCount, scrollTop, force, currentStartIndex, startIndex);


        const currentGen = this.#cellScheduler.nextGeneration();

        [
            this.#sheet.elements.left.tbody.body,
            this.#sheet.elements.body.tbody.body,
            this.#sheet.elements.right.tbody.body
        ].forEach(($tbody, tbodyIdx) => {
            if (!$tbody) return;

            //const rows = $tbody.querySelectorAll('tbody.body tr');

            $tbody.trs.forEach(($tr, index) => {
                const dataIndex = startIndex + Math.floor(index / this.#sheet.template.length);

                if (dataIndex >= totalCount) {
                    $tr.style.display = 'none';
                    $tr.dataset.matrixRow = null;
                    $tr.dataset.row = null;
                    $tr.dataset.index = null;
                    return;
                }

                const record = viewRecords[dataIndex];//this.#sheet.view.getArray(dataIndex);

                if (!record) {
                    $tr.style.display = 'none';
                    return;
                }

                const rowid = record.m._[NINE_TABLE.META.INDEX.ROWID];

                $tr.style.display = '';

                this.#cellScheduler.bindRow($tr, record, rowid, dataIndex, currentGen, true);
            });
        });

        //this.#sheet.selection.refresh();

        this.#cellScheduler.scheduleIdleSync();
    };

    #getPreviousSiblingGroupId = (groupId) => {
        if (!groupId) return null;

        const parts = groupId.split('_'); // 예: ['g', '0', '1', '2']
        const lastIdx = parts.length - 1;
        const lastVal = parseInt(parts[lastIdx], 10);

        // 마지막 순번이 0보다 커야 바로 윗형제가 존재함
        if (lastVal > 0) {
            let siblingParts = [...parts];
            siblingParts[lastIdx] = lastVal - 1;
            return siblingParts.join('_');
        }

        return null; // 바로 윗형제가 없는 경우 (예: 'g_0', 'g_0_0' 등)
    };

    #getRootAncestorGroupId = (groupId) => {
        if (!groupId) return null;

        const parts = groupId.split('_'); // 예: ['g', '0', '1', '2']

        // 최소한 'g'와 최상위 번호(예: ['g', '0'])가 있어야 함
        if (parts.length > 2) {
            return parts.slice(0, 2).join('_'); // 항상 ['g', '0'] 형태인 최상위 조상 반환
        }

        return groupId; // 이미 최상위이거나 형식이 다른 경우
    };

    #getAllAncestorGroupIds = (groupId) => {
        if (!groupId) return [];

        const parts = groupId.split('_'); // 예: ['g', '0', '1', '2']
        let ancestors = [];

        // 'g'를 제외하고 최상위부터 바로 직전 부모까지 조상 ID들을 순서대로 수집
        // 예: 'g_0_1_2' -> ['g_0', 'g_0_1']
        for (let i = 2; i < parts.length; i++) {
            ancestors.push(parts.slice(0, i).join('_'));
        }

        return ancestors;
    };

    #getLastDescendantGroupIds = (groupId, allRenderItems) => {
        if (!groupId || !allRenderItems) return [];

        let descendantIds = [];
        let currentId = groupId;

        while (true) {
            const prefix = currentId + '_';
            const currentDepth = currentId.split('_').length;

            // 1. 현재 뎁스보다 딱 1단계 깊은 직속 자식들만 색출
            const children = allRenderItems.filter(item => {
                if (!item.groupId || item.type !== 'group') return false;
                if (!item.groupId.startsWith(prefix)) return false;
                return item.groupId.split('_').length === currentDepth + 1;
            });

            // 2. 더 이상 자식이 없으면 탐색 종료
            if (children.length === 0) {
                break;
            }

            // 3. 자식들 중 번호가 가장 큰 녀석(막내) 선택
            children.sort((a, b) => {
                const partsA = a.groupId.split('_');
                const partsB = b.groupId.split('_');
                const valA = parseInt(partsA[partsA.length - 1], 10);
                const valB = parseInt(partsB[partsB.length - 1], 10);
                return valB - valA;
            });

            const youngestChildId = children[0].groupId;

            // 4. 찾은 막내를 배열에 추가
            descendantIds.push(youngestChildId);

            // 5. 그 막내를 기준으로 다음 단계(자식의 자식) 탐색 진행
            currentId = youngestChildId;
        }

        return descendantIds; // 막내들의 체인 배열 리턴
    };


    #getParentGroupIds = (renderedItems, allRenderItems) => {
        let headerGroupIds = [];

        const firstItem = renderedItems[0];
        if (!firstItem || !firstItem.groupId) return headerGroupIds;

        const parts = firstItem.groupId.split('_'); // 예: ["g", "1"] 또는 ["g", "0", "1"]

        if (firstItem.type === 'data') {
            // 1. 데이터 행인 경우: 조상 그룹 ID들만 순서대로 모두 수집
            for (let i = 1; i < parts.length; i++) {
                headerGroupIds.push(parts.slice(0, i + 1).join('_'));
            }
        } else {
            // 2. 그룹인 경우:
            // A. 나의 직속 부모/조상들 수집 (말단 본인 제외)
            if (parts.length > 2) {
                for (let i = 1; i < parts.length - 1; i++) {
                    //headerGroupIds.push(parts.slice(0, i + 1).join('_'));
                }
            }

            const rootGroupId = this.#getRootAncestorGroupId(firstItem.groupId);
            //const siblingGroupId = this.#getPreviousSiblingGroupId(rootGroupId);
            const siblingGroupId = this.#getPreviousSiblingGroupId(firstItem.groupId);
trace.log(firstItem.groupId, siblingGroupId);
            if (siblingGroupId) {
                // 1. 조상 배열들을 1차원으로 펼쳐서 추가
                headerGroupIds.push(...this.#getAllAncestorGroupIds(siblingGroupId));

                //trace.log(siblingGroupId, this.#getLastDescendantGroupIds(siblingGroupId, allRenderItems));
                // 2. 바로 윗형제 본인 추가
                headerGroupIds.push(siblingGroupId);
                // 3. 윗형제의 막내 후손 추가 (allRenderItems 인자 전달 필요 여부 확인)
                //const lastDescendant = this.#getLastDescendantGroupIds(siblingGroupId, allRenderItems);
                //trace.log(siblingGroupId, lastDescendant);
                headerGroupIds.push(...this.#getLastDescendantGroupIds(siblingGroupId, allRenderItems));

            }
            else {
                headerGroupIds.push(...this.#getAllAncestorGroupIds(firstItem.groupId));
            }

        }

        // ❌ [범인 색출 완료] renderedItems(본문 항목들)를 헤드로 긁어모으던 3번 루프는 완전히 삭제했습니다!
        // 헤드는 오직 위에서 계산된 조상과 윗형제 체인만 가지면 충분합니다.

        // 3. 짧은 조상부터 깊은 자식 순으로 정렬
        headerGroupIds.sort((a, b) => a.length - b.length || a.localeCompare(b));

        return headerGroupIds;
    };

    #isShouldHoldHeader = (renderedItems) => {

        return false;

        const $activeFooterTrs = Array.from(this.#sheet.querySelectorAll('thead.foot tr'))
            .filter(tr => tr.style.display !== 'none' && tr.dataset.groupId);

        const lastFooterTr = $activeFooterTrs[$activeFooterTrs.length - 1];
        const lastHeaderGroupId = lastFooterTr?.dataset.groupId;
        const lastHeaderDepth = lastHeaderGroupId ? lastHeaderGroupId.split("_").length - 2 : -1;

        const firstItem = renderedItems[0];
        const isFirstItemGroup = firstItem.type === 'group';
        const firstItemDepth = isFirstItemGroup && firstItem.groupId
            ? firstItem.groupId.split("_").length - 2
            : -1;

        // 유지 조건: 데이터 행이거나, 헤더 마지막 뎁스가 첫 행 뎁스보다 크거나 같을 때 홀드
        const shouldHoldHeader = !isFirstItemGroup || (lastHeaderDepth >= firstItemDepth);

        return shouldHoldHeader;
    };

    #findScrollTargetTrs = (renderedItems, allRenderItems) => {
        // 1. 헤드에 현재 살아있는(display: none이 아닌) 모든 footer tr 추출
        const $activeFooterTrs = Array.from(this.#sheet.querySelectorAll('.ng-container-body thead.foot tr'))
            .filter(tr => tr.style.display !== 'none' && tr.dataset.groupId);

        if ($activeFooterTrs.length === 0) return [];

        // 2. 바디에서 현재 화면에 보이는 첫 번째 실물 tr 찾기
        const $visibleTrs = Array.from(this.#sheet.querySelectorAll('.ng-container-body tbody.body tr'));
        const $firstRealTr = $visibleTrs.find(tr => tr.style.display !== 'none');

        if (!$firstRealTr) return [];

        // 3. 스크롤 위치 및 바디 첫 행과의 충돌 거리 계산
        const $theadFoot = this.#sheet.querySelector('.ng-container-body thead.foot');
        const footRect = $theadFoot.getBoundingClientRect();
        const trRect = $firstRealTr.getBoundingClientRect();
        const distance = Math.max(0, footRect.bottom - trRect.top);

        if (distance === 0) return []; // 충돌하지 않으면 움직일 필요 없음

        // 4. 어떤 tr들을 밀어 올려야 할지 타겟팅
        // (예: 현재 헤드에 쌓여 있는 tr들 중 바디 첫 행의 뎁스와 맞물리거나 밀어내야 하는 대상 필터링)
        const targets = [];

        for (const $tr of $activeFooterTrs) {
            const groupId = $tr.dataset.groupId;
            const headerItem = allRenderItems.find(item => item.groupId === groupId);
            if (!headerItem) continue;

            const headerDepth = headerItem.record[GROUP_IDX.DEPTH];
            const firstItem = renderedItems[0];
            const firstItemDepth = firstItem.type === 'group'
                ? firstItem.record[GROUP_IDX.DEPTH]
                : headerDepth;

            // 밀어 올려야 하는 조건식 판별
            if (headerDepth >= firstItemDepth) {
                targets.push({
                    tr: $tr,
                    depth: headerDepth,
                    distance: distance
                });

                //trace.log($tr);
            }
        }

        return targets;
    };

    #adjustHeaderGroup = (renderedItems, allRenderItems) => {
        const firstItem = renderedItems[0];

        const trs = this.#findScrollTargetTrs(renderedItems, allRenderItems);

        const $activeFooterTrs = Array.from(this.#sheet.querySelectorAll('.ng-container-body thead.foot tr'))
            .filter(tr => tr.style.display !== 'none' && tr.dataset.groupId);

        const lastFooterTr = $activeFooterTrs[$activeFooterTrs.length - 1];
        const lastHeaderGroupId = lastFooterTr?.dataset.groupId;
        const lastHeaderItem = lastHeaderGroupId ? allRenderItems.find(item => item.groupId === lastHeaderGroupId) : null;

        // 초기화: 모든 헤더의 transform 제거
        this.#sheet.querySelectorAll('thead.foot tr').forEach(($tr) => {
            $tr.style.transform = ``;
        });

        if (lastHeaderItem && firstItem) {
            const lastHeaderDepth = lastHeaderItem.record[GROUP_IDX.DEPTH];
            const firstItemDepth = firstItem.type === 'group'
                ? firstItem.record[GROUP_IDX.DEPTH]
                : lastHeaderDepth;

            const $visibleTrs = Array.from(this.#sheet.querySelectorAll('.ng-container-body tbody.body tr'));
            const $firstRealTr = $visibleTrs.find(tr => tr.style.display !== 'none');

            if ($firstRealTr) {
                const targetSectionRowIndex = lastHeaderDepth;

                // 헤더 뎁스가 바디 첫 번째 뎁스보다 크거나 같고 가문이 다를 때 밀어 올림
                if (lastHeaderDepth >= firstItemDepth) {
                    const trRect = $firstRealTr.getBoundingClientRect();
                    const $theadFoot = this.#sheet.querySelector('.ng-container-body thead.foot');
                    const distance = Math.max(0, $theadFoot.getBoundingClientRect().bottom - trRect.top);
                    //trace.log(distance)
                    this.#sheet.querySelectorAll('thead.foot tr').forEach(($tr) => {
                        if ($tr.sectionRowIndex === targetSectionRowIndex) {
                            $tr.style.transform = `translateY(-${distance}px)`;
                        }
                    });
                }
            }
        }
    };

    #handleGroupedScroll = (scrollTop, force = false) => {

        //trace.log(scrollTop);
        const allRenderItems = this.#sheet.view.getArray() || [];
        const totalVirtualCount = allRenderItems.length;
        if (totalVirtualCount === 0) {
            this.#sheet.elements.scrollHolder.style.height = '0px';
            return;
        }



        const findItemByGroupId = (allRenderItems, targetGroupId) => {
            return allRenderItems.find(item => item.groupId === targetGroupId && item.type === 'group');
        };

        const bodyViewport = this.#sheet.querySelector('.ng-sheet-body');
        const bodyContent = this.#sheet.querySelector('.ng-sheet-body .ng-sheet-body-content');
        const templateLength = this.#sheet.template.length;

        const getItemHeight = (item) => {
            if (item.type === 'group') {
                const depth = item.record[GROUP_IDX.DEPTH];
                return this.#sheet.template.heights[depth];
            } else {
                const dataRowsHeight = this.#sheet.template.height - this.#sheet.template.group.height;
                return dataRowsHeight > 0 ? dataRowsHeight : this.#sheet.template.height;
            }
        };

       const itemHeights = new Array(totalVirtualCount);
        for (let i = 0; i < totalVirtualCount; i++) {
            itemHeights[i] = getItemHeight(allRenderItems[i]);
        }

        const { virtualHeight, startIndex, offsetY } = VirtualScrollCalculator.calcVariableMetrics({
            itemHeights,
            viewHeight: this.#sheet.viewport.height,
            fixedHeight: this.#sheet.viewport.fixedHeight,
            scrollTop
        });

        this.#sheet.elements.scrollHolder.style.height = `${virtualHeight}px`;

        if (bodyContent) {
            bodyContent.querySelectorAll("tbody.body").forEach(($tbody) => {
                $tbody.style.top = `-${offsetY}px`;
            });
        }

        const targetEnd = Math.min(totalVirtualCount, startIndex + this.#sheet.viewport.tr.length);
        const renderedItems = allRenderItems.slice(startIndex, targetEnd);

        if (renderedItems.length === 0) return;

        const currentGen = this.#cellScheduler.nextGeneration();

        const headerGroupIds = [];//this.#getParentGroupIds(renderedItems, allRenderItems);
        const shouldHoldHeader = true;//this.#isShouldHoldHeader(renderedItems);

        if (!shouldHoldHeader) {
            ['.ng-container-left', '.ng-container-body', '.ng-container-right'].forEach(selector => {
                const container = this.#sheet.querySelector(`.ng-sheet-body ${selector}`);
                if (!container) return;

                container.querySelectorAll('thead.foot tr').forEach(($tr, rowIndex) => {
                    const targetGroupId = headerGroupIds[rowIndex];

                    if (targetGroupId) {
                        $tr.style.display = '';
                        const targetGroup = allRenderItems.find(item => item.groupId === targetGroupId && item.type === 'group');
                        if (targetGroup) {
                            const actualIndex = allRenderItems.indexOf(targetGroup);
                            //this.#bindGroupRowData($tr, allRenderItems, targetGroup.record, actualIndex);
                            this.#cellScheduler.bindGroupRow($tr, this.#chchedAllRecords, targetGroup.record, actualIndex, currentGen, true);
                        }
                    } else {
                        $tr.style.display = 'none';
                    }
                });
            });
        }


        const trueFirstItem = renderedItems.find(item => {
            // 만약 group 타입이고 headerGroupIds에 포함되어 있다면 본문에서 숨겨지므로 제외
            if (item.type === 'group' && headerGroupIds.includes(item.groupId)) {
                return false;
            }
            return true;
        });

        // ==========================================
        // 💡 2단계: 본문(tbody.body) 렌더링 (모든 아이템 빠짐없이 출력)
        // ==========================================
        [
            this.#sheet.elements.left.tbody.body,
            this.#sheet.elements.body.tbody.body,
            this.#sheet.elements.right.tbody.body
        ].forEach(($tbody, tbodyIdx) => {
            if (!$tbody) return;

            let vIndex = startIndex;

            for (let i = 0; i < $tbody.trs.length; i += templateLength) {
                const itemIndex = Math.floor(i / templateLength);
                const item = renderedItems[itemIndex];
                const chunkTrs = $tbody.trs.slice(i, i + templateLength);

                if (!item || itemIndex >= renderedItems.length) {
                    chunkTrs.forEach(tr => {
                        tr.style.display = 'none';
                        tr.dataset.matrixRow = null;
                        tr.dataset.row = null;
                        tr.dataset.index = null;
                    });
                    continue;
                }

                const dataIndex = startIndex + itemIndex;

                chunkTrs.forEach((tr, subIdx) => {
                    tr.dataset.virtualIndex = vIndex;
                    tr.dataset.row = (item.type === 'data') ? dataIndex : '';

                    const isTrGroup = tr.getAttribute('group-by') ? true : false;

                    if (item.type === 'group') {
                        if (isTrGroup) {
                            const depth = item.record[GROUP_IDX.DEPTH];
                            if (subIdx === depth) {
                                tr.style.display = '';

                                //this.#bindGroupRowData(tr, allRenderItems, item.record, startIndex + itemIndex);
                                this.#cellScheduler.bindGroupRow(tr, this.#chchedAllRecords, item.record, dataIndex, currentGen, true);
                            } else {
                                tr.style.display = 'none';
                                tr.dataset.matrixRow = null;
                                tr.dataset.row = null;
                                tr.dataset.index = null;
                            }
                        } else {
                            tr.style.display = 'none';
                            tr.dataset.matrixRow = null;
                            tr.dataset.row = null;
                            tr.dataset.index = null;
                        }
                    } else {
                        if (isTrGroup) {
                            tr.style.display = 'none';
                            tr.dataset.matrixRow = null;
                            tr.dataset.row = null;
                            tr.dataset.index = null;
                        } else {
                            tr.style.display = '';
                            const rowid = item.record.m._[NINE_TABLE.META.INDEX.ROWID];
                            this.#cellScheduler.bindRow(tr, item.record, rowid, dataIndex, currentGen, true);
                        }
                    }
                });
            }
        });

        this.#sheet.selection.refresh();
        this.#cellScheduler.scheduleIdleSync();
    };





    #handleTreeScroll = (scrollTop, force = false) => {
        const allRenderItems = this.#sheet.view.getArray() || [];
        const totalCount = allRenderItems.length;

        if (totalCount === 0) {
            this.#sheet.elements.scrollHolder.style.height = '0px';
            this.#rowPool.hideAllRows();
            return;
        }

        const rowHeight = this.#sheet.template.height;

        const fixedHeight = (this.#sheet.elements.body.thead?.offsetHeight || 0) +
            (this.#sheet.elements.body.tfoot?.offsetHeight || 0) +
            this.#sheet.elements.body.tbody.head.offsetHeight;

        const viewHeight = this.#sheet.querySelector('.ng-sheet-body').offsetHeight || 0;
        const rawTotalHeight = Math.max(totalCount * rowHeight - (viewHeight - fixedHeight - rowHeight) - rowHeight, 0);

        const { virtualHeight, startIndex, offsetY } = VirtualScrollCalculator.calcFixedMetrics({
            totalCount,
            rowHeight,
            rawTotalHeight,
            scrollTop
        });

        this.#sheet.elements.scrollHolder.style.height = `${virtualHeight}px`;

        this.#sheet.elements.left.tbody.body.style.transform =
            this.#sheet.elements.body.tbody.body.style.transform =
                this.#sheet.elements.right.tbody.body.style.transform = `translate3d(0px, -${offsetY}px, 0px)`;

        const firstTr = this.#rowPool.firstTr;
        const currentStartIndex = firstTr && firstTr.dataset.index !== undefined && firstTr.dataset.index !== 'null'
            ? parseInt(firstTr.dataset.index, 10)
            : -1;

        if (!force && currentStartIndex === startIndex) {
            return;
        }

        const templateLength = this.#sheet.template.length || 1;
        const targetEnd = Math.min(totalCount, startIndex + Math.ceil(this.#sheet.querySelector('.ng-sheet-body').clientHeight / rowHeight) + this.#rowPool.bufferRowCount);
        const renderedItems = allRenderItems.slice(startIndex, targetEnd);

        const currentGen = this.#cellScheduler.nextGeneration();

        // 3. 본문 렌더링 및 트리 노드 데이터 바인딩
        [
            this.#sheet.elements.left.tbody.body,
            this.#sheet.elements.body.tbody.body,
            this.#sheet.elements.right.tbody.body
        ].forEach(($tbody, tbodyIdx) => {
            if (!$tbody) return;

            $tbody.trs.forEach(($tr, index) => {
                const itemIndex = Math.floor(index / templateLength);
                const item = renderedItems[itemIndex];
                const dataIndex = startIndex + itemIndex;

                if (!item || dataIndex >= totalCount) {
                    $tr.style.display = 'none';
                    $tr.dataset.matrixRow = null;
                    $tr.dataset.row = null;
                    $tr.dataset.index = null;
                    return;
                }

                $tr.style.display = '';
                const rowid = item.record.m._[NINE_TABLE.META.INDEX.ROWID];

                this.#cellScheduler.bindTreeRow($tr, item, rowid, dataIndex, currentGen, true);
            });
        });

        this.#sheet.selection.refresh();

        this.#cellScheduler.scheduleIdleSync();
    };


    scrollToIndex = (index) => {
        const bodyViewport = this.#sheet.querySelector('.ng-sheet-body');
        const viewRecords = this.#sheet.view.getArray() || [];
        const totalCount = viewRecords.length;
        if (!bodyViewport || totalCount === 0) return;

        const clampedIndex = Math.max(0, Math.min(index, totalCount - 1));
        const maxScrollTop = Math.max(0, bodyViewport.scrollHeight - bodyViewport.clientHeight);
        let targetScrollTop = 0;

        // 1. 그룹 모드(가변 높이): 목표 index 이전까지의 실제 누적 높이 기준
        if (this.#sheet.isGroupBy) {
            let rawOffset = 0;
            let rawTotal = 0;

            for (let i = 0; i < totalCount; i++) {
                const item = viewRecords[i];
                const h = item.type === 'group'
                    ? (this.#sheet.template.heights?.[item.record[GROUP_IDX.DEPTH]] || this.#sheet.template.height)
                    : Math.max(this.#sheet.template.height - (this.#sheet.template.group?.height || 0), this.#sheet.template.height);

                if (i < clampedIndex) rawOffset += h;
                rawTotal += h;
            }

            const viewHeight = bodyViewport.offsetHeight || 0;
            const fixedHeight = this.#sheet.viewport?.fixedHeight || 0;
            const rawTotalHeight = Math.max(rawTotal - (viewHeight - fixedHeight), 0);

            const { virtualHeight } = VirtualScrollCalculator.calcVariableMetrics({
                itemHeights: viewRecords.map((item) => item.type === 'group'
                    ? (this.#sheet.template.heights?.[item.record[GROUP_IDX.DEPTH]] || this.#sheet.template.height)
                    : Math.max(this.#sheet.template.height - (this.#sheet.template.group?.height || 0), this.#sheet.template.height)),
                viewHeight,
                fixedHeight,
                scrollTop: 0,
            });

            targetScrollTop = rawTotalHeight > 0
                ? (rawOffset / rawTotalHeight) * virtualHeight
                : 0;
        } else {
            // 2. 일반 / 트리 모드(고정 템플릿 높이): calcFixedMetrics와 동일한 비율 적용
            const rowHeight = this.#sheet.template.height;
            if (!rowHeight || rowHeight <= 0) return;

            const fixedHeight = (this.#sheet.elements.body.thead?.offsetHeight || 0) +
                (this.#sheet.elements.body.tfoot?.offsetHeight || 0) +
                (this.#sheet.elements.body.tbody.head?.offsetHeight || 0);

            const viewHeight = bodyViewport.offsetHeight || 0;
            const rawTotalHeight = Math.max(totalCount * rowHeight - (viewHeight - fixedHeight - rowHeight) - rowHeight, 0);

            const { virtualHeight } = VirtualScrollCalculator.calcFixedMetrics({
                totalCount,
                rowHeight,
                rawTotalHeight,
                scrollTop: 0,
            });

            const rawOffset = clampedIndex * rowHeight;
            targetScrollTop = rawTotalHeight > 0
                ? (rawOffset / rawTotalHeight) * virtualHeight
                : 0;
        }

        targetScrollTop = Math.max(0, Math.min(targetScrollTop, maxScrollTop));

        // scroll 이벤트 리스너의 중복/가드 충돌을 피하며 즉시 반영
        this.#isProgrammaticScroll = true;
        bodyViewport.scrollTop = targetScrollTop;
        this.#enqueueScroll(targetScrollTop, true);
        this.#sheet.querySelector('nine-table-vscrollbar')?.refresh();

        requestAnimationFrame(() => {
            this.#isProgrammaticScroll = false;
        });
    };

    initialize = () => {

        const bodyViewport = this.#sheet.querySelector('.ng-sheet-body');

        if (bodyViewport) {
            this.#sheetHeight = bodyViewport.clientHeight;
            //trace.log("this.#sheetHeight", this.#sheetHeight, this.#sheet);

            this.#rowPool.updateRowCount();
            this.#rowPool.renderAll();

            this.#enqueueScroll(bodyViewport.scrollTop, true);

            bodyViewport.addEventListener('scroll', (e) => {

                this.#sheet.querySelectorAll("cell-combo-panel").forEach($el => {
                    $el.classList.remove('active');
                });


                if (this.#isProgrammaticScroll) return;

                const rowHeight = this.#sheet.template.height || 0;
                const totalCount = this.#sheet.view.getArray()?.length || 0;
                const rawTotalVirtualHeight = totalCount * rowHeight;

                if (rawTotalVirtualHeight <= bodyViewport.clientHeight) {
                    return;
                }

                this.#enqueueScroll(bodyViewport.scrollTop);

                this.#sheet.querySelector('nine-table-vscrollbar').refresh();

            }, { passive: true });
        }
    };

    destroy = () => {
        this.#cellScheduler.destroy();
        if (this.#resizeObserver) {
            this.#resizeObserver.disconnect();
            this.#resizeObserver = null;
        }
    };

    #initResizeObserver = () => {

        if (!this.#sheet || !(this.#sheet instanceof HTMLElement)) return;

        this.#resizeObserver = new ResizeObserver((entries) => {
            for (const entry of entries) {

                const sheetEl = entry.target;
                if (!sheetEl.classList.contains('active')) continue;

                const height = entry.contentRect.height;
                const width = entry.contentRect.width;

                if (width > 0 && this.#sheet.isAutoFitCol) {
                    this.#sheet.autoFit(true);
                }

                if (height > 0 && this.#sheetHeight !== height) {
                    this.#sheetHeight = height;
                    this.#rowPool.updateRowCount();

                    if (this.#sheet.template.height !== null) {
                        this.#rowPool.renderAll();
                        this.refresh();
                    }
                }
            }
        });

        this.#resizeObserver.observe(this.#sheet);
    };
}