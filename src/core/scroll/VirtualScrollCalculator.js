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
     * 2. 그룹 모드용 가변 높이 메트릭 계산
     */
    static calcVariableMetrics({ itemHeights, viewHeight, fixedHeight, scrollTop }) {
        let sumHeight = 0;
        const count = itemHeights.length;
        for (let i = 0; i < count; i++) {
            sumHeight += itemHeights[i];
        }

        const rawTotalHeight = Math.max(sumHeight - viewHeight + fixedHeight, 0);
        const { virtualHeight, scaleFactor } = this.getScaledMetrics(rawTotalHeight);
        const clampedScrollTop = Math.min(scrollTop / scaleFactor, rawTotalHeight);

        let accumulatedHeight = 0;
        let startIndex = 0;
        for (let i = 0; i < count; i++) {
            const h = itemHeights[i];
            if (accumulatedHeight + h > clampedScrollTop) {
                startIndex = i;
                break;
            }
            accumulatedHeight += h;
            startIndex = i;
        }

        return {
            virtualHeight,
            startIndex,
            offsetY: Math.max(0, clampedScrollTop - accumulatedHeight)
        };
    }

    /**
     * 3. 특정 위치(rawTargetScrollTop)로 이동할 때의 스케일 적용된 scrollTop 계산
     */
    static calcTargetScrollTop(rawTargetScrollTop, rawTotalHeight) {
        const { scaleFactor } = this.getScaledMetrics(rawTotalHeight);
        return Math.max(0, rawTargetScrollTop * scaleFactor);
    }
}