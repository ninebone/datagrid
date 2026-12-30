// @/core/scroll/VirtualScrollCalculator.js
const MAX_BROWSER_HEIGHT = 15_000_000;

export class VirtualScrollCalculator {
    /**
     * 브라우저 최대 높이(15,000,000px) 초과 시 스케일 팩터 계산
     */
    static getScaledMetrics(rawTotalHeight) {
        const safeRawHeight = Math.max(rawTotalHeight, 0);
        if (safeRawHeight <= MAX_BROWSER_HEIGHT) {
            return {
                rawTotalHeight: safeRawHeight,
                virtualHeight: safeRawHeight,
                scaleFactor: 1
            };
        }
        return {
            rawTotalHeight: safeRawHeight,
            virtualHeight: MAX_BROWSER_HEIGHT,
            scaleFactor: MAX_BROWSER_HEIGHT / safeRawHeight
        };
    }

    /**
     * 1. 일반 / 트리 모드용 고정 높이 메트릭 계산
     */
    static calcFixedMetrics({ totalCount, rowHeight, rawTotalHeight, scrollTop }) {
        const { virtualHeight, scaleFactor } = this.getScaledMetrics(rawTotalHeight);
        const actualScrollTop = scrollTop / scaleFactor;
        const clampedScrollTop = Math.min(actualScrollTop, Math.max(rawTotalHeight, 0));

        const maxStartIndex = Math.max(0, totalCount - 1);
        const startIndex = Math.max(0, Math.min(Math.floor(clampedScrollTop / rowHeight), maxStartIndex));
        const offsetY = clampedScrollTop % rowHeight;

        return { virtualHeight, startIndex, offsetY };
    }

    /**
     * 2-1. 그룹 모드용 누적합(Prefix Sum) 배열 생성 (O(N), 데이터 변경 시 1회만 호출)
     */
    static buildPrefixSum(allRenderItems, { baseHeight, groupHeight, heightsByDepth }) {
        const count = allRenderItems.length;
        const prefixSum = new Float64Array(count + 1);
        const dataRowsHeight =
            baseHeight - groupHeight > 0
                ? baseHeight - groupHeight
                : baseHeight;

        for (let i = 0; i < count; i++) {
            const item = allRenderItems[i];
            let h = dataRowsHeight;

            if (item.type === 'group') {
                const depth = item.record?.[2] ?? 0; // GROUP_IDX.DEPTH 호환을 위해 getItemHeight 사용 권장
                h = heightsByDepth?.[depth] ?? groupHeight ?? baseHeight;
            }

            prefixSum[i + 1] = prefixSum[i] + h;
        }

        return prefixSum;
    }

    /**
     * 2-2. Prefix Sum + 이진 탐색 기반 가변 높이 메트릭 계산 (O(log N))
     */
    static calcVariableMetricsByPrefixSum({ prefixSum, viewHeight, fixedHeight, scrollTop }) {
        const count = prefixSum.length - 1;
        if (count <= 0) {
            return { virtualHeight: 0, startIndex: 0, offsetY: 0, rawTotalHeight: 0 };
        }

        const sumHeight = prefixSum[count];
        const rawTotalHeight = Math.max(sumHeight - viewHeight + fixedHeight, 0);
        const { virtualHeight, scaleFactor } = this.getScaledMetrics(rawTotalHeight);
        const clampedScrollTop = Math.min(Math.max(0, scrollTop / scaleFactor), rawTotalHeight);

        // 이진 탐색: prefixSum[i + 1] > clampedScrollTop 인 최소 인덱스 i 찾기
        let low = 0;
        let high = count - 1;

        while (low < high) {
            const mid = (low + high) >>> 1;
            if (prefixSum[mid + 1] <= clampedScrollTop) {
                low = mid + 1;
            } else {
                high = mid;
            }
        }

        const startIndex = low;
        const offsetY = Math.max(0, clampedScrollTop - prefixSum[startIndex]);

        return {
            virtualHeight,
            startIndex,
            offsetY,
            rawTotalHeight
        };
    }

    /**
     * (하위 호환용) 기존 가변 높이 메트릭 계산
     */
    static calcVariableMetrics({ itemHeights, viewHeight, fixedHeight, scrollTop }) {
        const count = itemHeights.length;
        const prefixSum = new Float64Array(count + 1);
        for (let i = 0; i < count; i++) {
            prefixSum[i + 1] = prefixSum[i] + itemHeights[i];
        }
        return this.calcVariableMetricsByPrefixSum({
            prefixSum,
            viewHeight,
            fixedHeight,
            scrollTop
        });
    }

    /**
     * 3. 특정 위치(rawTargetScrollTop)로 이동할 때의 스케일 적용된 scrollTop 계산
     */
    static calcTargetScrollTop(rawTargetScrollTop, rawTotalHeight) {
        const { scaleFactor } = this.getScaledMetrics(rawTotalHeight);
        return Math.max(0, rawTargetScrollTop * scaleFactor);
    }
}