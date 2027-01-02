import { TheadCellElement } from "./core/CellElement.js";

export class CellTreeThead extends TheadCellElement {

    #textElement;
    #checkboxElement;

    #isCheckable = false;
    #syncToData = false;
    #checkBind = "CHK";

    #trueValue = true;
    #falseValue = false;
    #hasExplicitBoolValues = false;

    #treeKeyBind = "id";
    #treeParentKeyBind = "parentId";

    #depthRenderTimer = null;
    #initialized = false;

    constructor() {
        super();
    }

    connectedCallback() {
        super.connectedCallback();

        if (this.#initialized) return;

        this.#initialized = true;
        this.#init();
    }

    disconnectedCallback() {
        if (this.#depthRenderTimer !== null) {
            clearTimeout(this.#depthRenderTimer);
            this.#depthRenderTimer = null;
        }

        super.disconnectedCallback?.();
    }

    #init = () => {
        this.#parseCheckConfig();
        this.#renderer();
        this.#initEvent();
        this.syncCheckState();
    };

    #parseCheckConfig() {
        const bodyTreeCell = this.sheet?.source?.table
            ?.querySelector("tbody [cell-type='tree']");

        this.#isCheckable =
            this.getAttribute("checkable") === "true" ||
            bodyTreeCell?.getAttribute("checkable") === "true";

        this.#syncToData =
            this.getAttribute("check-sync") === "data" ||
            bodyTreeCell?.getAttribute("check-sync") === "data";

        this.#checkBind =
            this.getAttribute("check-bind") ||
            bodyTreeCell?.getAttribute("check-bind") ||
            "CHK";

        const hasTrue =
            this.hasAttribute("true-value") ||
            bodyTreeCell?.hasAttribute("true-value");

        const hasFalse =
            this.hasAttribute("false-value") ||
            bodyTreeCell?.hasAttribute("false-value");

        this.#hasExplicitBoolValues = Boolean(hasTrue || hasFalse);

        if (this.#hasExplicitBoolValues) {
            this.#trueValue =
                this.getAttribute("true-value") ??
                bodyTreeCell?.getAttribute("true-value") ??
                "Y";

            this.#falseValue =
                this.getAttribute("false-value") ??
                bodyTreeCell?.getAttribute("false-value") ??
                "N";
        } else {
            this.#trueValue = true;
            this.#falseValue = false;
        }

        this.#treeKeyBind =
            this.getAttribute("key-name") ||
            bodyTreeCell?.getAttribute("key-name") ||
            "id";

        this.#treeParentKeyBind =
            this.getAttribute("parent-key-name") ||
            bodyTreeCell?.getAttribute("parent-key-name") ||
            "parentId";

        if (this.#isCheckable) {
            this.setAttribute("checkable", "true");
        } else {
            this.removeAttribute("checkable");
        }
    }

    // 전체 선택 시 체크 상태 직접 반영
    setCheckboxState(checked) {
        if (!this.#isCheckable || !this.#checkboxElement) return;

        this.#checkboxElement.checked = Boolean(checked);
        this.#checkboxElement.indeterminate = false;
    }

    // 일반적인 체크 상태 동기화
    syncCheckState() {
        if (!this.#isCheckable || !this.#checkboxElement) return;

        const treeManager = this.sheet?.treeManager;

        if (!treeManager?.getAllCheckState) return;

        const { checked, indeterminate } =
            treeManager.getAllCheckState(
                this.#treeKeyBind,
                this.#treeParentKeyBind
            );

        this.#checkboxElement.checked = checked;
        this.#checkboxElement.indeterminate = indeterminate;
    }

    refresh() {
        this.#updateState();
        this.syncCheckState();
    }

    #renderer = () => {
        if (!this.sheet) return;

        const content = this.getAttribute("content") || "";

        const checkboxHtml = this.#isCheckable
            ? `<input
                    type="checkbox"
                    class="tree-check-all"
                    tabindex="-1"
                    title="Select All"
               />`
            : "";

        this.innerHTML = `
            ${checkboxHtml}

            <div class="wrapper">
                <span class="tree-text"></span>
            </div>

            <div class="tree-icons-container"></div>
        `;

        this.#checkboxElement = this.querySelector(".tree-check-all");
        this.#textElement = this.querySelector(".tree-text");

        this.#textElement.textContent = content;

        if (this.sheet.isGroupBy) {
            const groupCnt =
                this.sheet.source?.table
                    ?.querySelectorAll("tbody tr[group-by]")
                    ?.length || 0;

            if (groupCnt > 0) {
                this.#renderDepthIcons(groupCnt);
            }

        } else {
            this.#depthRenderTimer = setTimeout(() => {
                this.#depthRenderTimer = null;

                if (!this.isConnected) return;

                this.#renderDepthIcons(
                    this.sheet.view?.treeMaxDepth ?? 0
                );

                this.#updateState();
                this.syncCheckState();

            }, 100);
        }
    };

    #renderDepthIcons(totalDepth) {
        const iconContainer =
            this.querySelector(".tree-icons-container");

        if (!iconContainer) return;

        iconContainer.replaceChildren();

        const fragment = document.createDocumentFragment();

        for (let i = 0; i < totalDepth; i++) {
            const iconSpan = document.createElement("div");

            iconSpan.className = "expand-mix";
            iconSpan.title = `Toggle Level ${i + 1} Group`;
            iconSpan.dataset.targetDepth = i;

            fragment.appendChild(iconSpan);
        }

        iconContainer.appendChild(fragment);
    }

    #handleCheckAllChange = (e) => {
        e.stopPropagation();

        const treeManager = this.sheet?.treeManager;

        if (!treeManager?.selectAll) return;

        // 현재 헤더 상태는 syncCheckState()에서 관리
        const checked = this.#checkboxElement.checked;

        // indeterminate 상태에서 클릭하면 전체 선택
        const nextChecked = Boolean(checked);

        this.setCheckboxState(nextChecked);

        treeManager.selectAll(nextChecked, {
            idField: this.#treeKeyBind,
            parentIdField: this.#treeParentKeyBind,
            syncToData: this.#syncToData,
            checkBind: this.#checkBind,
            trueValue: this.#trueValue,
            falseValue: this.#falseValue,
            hasExplicitBoolValues: this.#hasExplicitBoolValues
        });

        // 전체 선택 직후 syncCheckState() 재호출하지 않음
        // TreeManager.selectAll()이 화면 상태를 직접 동기화
    };

    #handleClick = (e) => {
        if (e.target.closest(".tree-check-all")) return;

        const target = e.target.closest(
            ".expand-on, .expand-off, .expand-mix"
        );

        if (!target || !this.contains(target)) return;

        e.stopPropagation();

        const depth = parseInt(target.dataset.targetDepth, 10);

        if (!Number.isInteger(depth)) return;

        const isExpanded = target.classList.contains("expand-on");
        const isCollapsed = target.classList.contains("expand-off");

        if (this.sheet.isGroupBy) {
            const grouping = this.sheet.grouping;

            if (isExpanded) {
                grouping.collapse(depth);
            } else if (isCollapsed) {
                grouping.expand(depth);
            } else {
                grouping.collapse(depth);
            }

        } else {
            const treeManager = this.sheet.treeManager;

            if (isExpanded) {
                treeManager.collapse(depth);
            } else if (isCollapsed) {
                treeManager.expand(depth);
            } else {
                treeManager.collapse(depth);
            }
        }

        this.#updateState();
    };

    #initEvent = () => {
        if (this.#checkboxElement) {
            this.#checkboxElement.addEventListener(
                "click",
                (e) => e.stopPropagation()
            );

            this.#checkboxElement.addEventListener(
                "change",
                this.#handleCheckAllChange
            );
        }

        this.addEventListener("click", this.#handleClick);
    };

    #updateState() {
        const icons = this.querySelectorAll(
            ".tree-icons-container > div"
        );

        if (!icons.length) return;

        icons.forEach(icon => {
            const targetDepth = parseInt(
                icon.dataset.targetDepth,
                10
            );

            if (!Number.isInteger(targetDepth)) return;

            const collapsed = this.#isCollapsed(targetDepth);

            const nextClass =
                collapsed === true
                    ? "expand-off"
                    : collapsed === false
                        ? "expand-on"
                        : "expand-mix";

            if (!icon.classList.contains(nextClass)) {
                icon.className = nextClass;
            }
        });
    }

    #isCollapsed(targetDepth) {
        if (!this.sheet.isGroupBy) {
            return this.sheet.treeManager
                ?.isDepthCollapsed(targetDepth);
        }

        const grouping = this.sheet.grouping;
        const collapsedMap = grouping?.collapsedMap;

        if (!collapsedMap) return false;

        let total = 0;
        let collapsed = 0;

        for (const [groupId, state] of collapsedMap) {
            const depth = groupId.split("_").length - 2;

            if (depth !== targetDepth) continue;

            total++;

            if (state === true) {
                collapsed++;
            }
        }

        if (total === 0) return false;
        if (collapsed === total) return true;
        if (collapsed === 0) return false;

        return null;
    }
}

if (!customElements.get("cell-tree-thead")) {
    customElements.define("cell-tree-thead", CellTreeThead);
}