import { CellElement } from "./core/CellElement.js";
import { GROUP_IDX } from "@/data/Grouping.js";
import { trace } from "@nopeer";

export class CellTree extends CellElement {

	#iconElement;
	#textElement;

	constructor() {
		super();
	}

	connectedCallback() {
		super.connectedCallback();

		this.#init();
	}

	#isHiddenTr($tr) {
		return !$tr || $tr.style.display === "none" || $tr.classList.contains("hidden");
	}

	refresh() {
		if (this.#isHiddenTr(this.tr)) return;

		const isGroupBy = Boolean(this.sheet?.isGroupBy);
		const groupRecord = this.tr._rawGroup?.groupRecord;

		// 그룹바이 모드에서는 Lazy Getter($tr.data)를 깨우지 않고 groupRecord 기준으로 처리
		const record = isGroupBy ? groupRecord : this.data;
		if (!isGroupBy && !record) return;

		let level;
		if (isGroupBy) {
			const groupId = this.tr.dataset.groupId;
			level = groupId
				? groupId.split("_").length - 2
				: (this.sheet.grouping?.columns?.length ?? 0);
		} else {
			level = parseInt(this.tr.dataset.depth, 10) || 0;
		}

		this.style.setProperty('--tree-level', level);

		const displayText = this.getDisplayText();
		if (this.cell.getAttribute("html") === "true") {
			this.#textElement.innerHTML = displayText;
		} else {
			this.#textElement.textContent = displayText;
		}

		this.#updateTreeState(record);
	}

	#updateTreeState(record) {
		const hasChildren = this.#checkHasChildren(record);
		if (!hasChildren) {
			this.#iconElement.className = "icon node";
			return;
		}

		const id = this.tr.dataset.groupId || this.tr.dataset.nodeId;
		const collapseState = this.#getCollapseState(id);

		this.#iconElement.className = "icon";
		this.#iconElement.classList.remove("expand-on", "expand-off", "expand-mix");

		if (collapseState === true) {
			this.#iconElement.classList.add("expand-off");
		} else if (collapseState === false) {
			this.#iconElement.classList.add("expand-on");
		} else {
			this.#iconElement.classList.add("expand-mix");
		}
	}

	#getCollapseState(id) {
		if (this.sheet.isGroupBy) {
			const grouping = this.sheet?.grouping;
			if (!grouping || !id) return false;

			return grouping.isCollapsed(id);
		}

		if (this.sheet.isTree) {
			const treeManager = this.sheet?.treeManager;
			if (treeManager && this.tr.dataset.nodeId) {
				return treeManager.isCollapsed(id);
			}
		}

		return false;
	}

	#checkHasChildren(record) {
		if (this.sheet.isGroupBy) {
			const rawGroup = this.tr._rawGroup?.groupRecord;
			const children = rawGroup?.[GROUP_IDX.CHILDREN];
			if (Array.isArray(children)) {
				return children.length > 0;
			}
			return Array.isArray(record) && record.length > 0;
		}

		if (this.sheet.isTree) {
			return this.tr.dataset.hasChildren === "true";
		}

		return false;
	}

	#init = () => {
		this.#renderer();
		this.#initEvent();
	};

	#renderer = () => {
		this.innerHTML = `
            <div class="item">
                <div class="icon"></div>
                <span class="tree-text"></span>
            </div>
        `;

		this.#iconElement = this.querySelector(".icon");
		this.#textElement = this.querySelector(".tree-text");
	};

	#initEvent = () => {
		this.#iconElement.addEventListener("click", async (e) => {
			e.stopPropagation();

			const id = this.tr.dataset.groupId || this.tr.dataset.nodeId;
			const currentIndex = parseInt(this.tr.dataset.index, 10);
			if (isNaN(currentIndex)) return;

			const treeManager = this.sheet?.treeManager;
			const isTreeMode = !!(treeManager && this.tr.dataset.nodeId);

			const isCollapsed = isTreeMode
				? treeManager.isCollapsed(id)
				: (this.sheet?.grouping ? this.sheet.grouping.isCollapsed(id) : false);

			// 1. 3분할(좌/중/우) 모든 영역의 표시 중인 tbody.body tr 수집
			const allVisibleTrs = Array.from(this.sheet.querySelectorAll('tbody.body tr'))
				.filter($tr => !this.#isHiddenTr($tr));

			const targetTrs = allVisibleTrs.filter($tr => {
				const trIndex = parseInt($tr.dataset.index, 10);
				return !isNaN(trIndex) && trIndex > currentIndex;
			});

			const toggleAction = () => {
				if (isTreeMode) {
					treeManager.toggleNode(id);
				} else if (this.sheet?.grouping) {
					this.sheet.grouping.toggleGroup(id);
				}
			};

			if (targetTrs.length === 0) {
				toggleAction();
				return;
			}

			if (!isCollapsed) {
				// 2. 기준 컨테이너(.ng-container-body) 기준으로 접힐 높이 합산
				const baseRowHeight = this.sheet.template?.height || 0;
				let totalHeight = 0;

				if (!this.sheet.isGroupBy && baseRowHeight > 0) {
					const baseCount = Array.from(this.sheet.querySelectorAll('.ng-container-body tbody.body tr'))
						.filter($tr => {
							if (this.#isHiddenTr($tr)) return false;
							const trIndex = parseInt($tr.dataset.index, 10);
							return !isNaN(trIndex) && trIndex > currentIndex;
						}).length;
					totalHeight = baseCount * baseRowHeight;
				} else {
					const baseTargetTrs = Array.from(this.sheet.querySelectorAll('.ng-container-body tbody.body tr'))
						.filter($tr => {
							if (this.#isHiddenTr($tr)) return false;
							const trIndex = parseInt($tr.dataset.index, 10);
							return !isNaN(trIndex) && trIndex > currentIndex;
						});

					for (const $tr of baseTargetTrs) {
						totalHeight += $tr.getBoundingClientRect().height;
					}
				}

				// 3. 애니메이션은 3분할 전체 targetTrs에 동시 적용 (리플로우 1회)
				for (const $tr of targetTrs) {$tr.classList.remove('tree-expand', 'tree-collapse');
				}
				void targetTrs[0].offsetWidth;

				for (const $tr of targetTrs) {$tr.style.transform = `translateY(-${totalHeight}px)`;
					$tr.classList.add('tree-collapse');
				}

				setTimeout(() => {
					toggleAction();

					for (const $tr of targetTrs) {
						$tr.classList.remove('tree-collapse');$tr.style.transform = '';
					}
				}, 500);
			} else {
				const viewRect = this.sheet.querySelector(".ng-sheet-body").getBoundingClientRect();
				const cellRect = this.tr.getBoundingClientRect();
				const totalHeight = Math.max(0, viewRect.bottom - cellRect.bottom);

				for (const $tr of targetTrs) {$tr.style.transform = `translateY(${totalHeight}px)`;
					$tr.classList.add('tree-expand');
				}

				void targetTrs[0].offsetWidth;

				setTimeout(() => {
					toggleAction();

					for (const $tr of targetTrs) {
						$tr.classList.remove('tree-expand');$tr.style.transform = '';
					}
				}, 500);
			}
		});
	};
}

if (!customElements.get('cell-tree')) {
	customElements.define('cell-tree', CellTree);
}