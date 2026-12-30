import { trace } from "@nopeer";

export class fields {
    #host;
    #fields = [];

    // 캐시
    #fieldNames = [];
    #fieldIndex = new Map();
    #fieldTypes = new Map();

    constructor(host) {
        this.#host = host;
        this.#init();
    }

    /**
     * 필드 이름 목록 반환
     * O(1)
     *
     * 주의: 반환된 배열은 외부에서 수정하지 않아야 함
     */
    get() {
        return this.#fieldNames;
    }

    /**
     * 필드 객체 목록 반환
     */
    getFields() {
        return this.#fields;
    }

    /**
     * 필드 타입 조회
     * 평균 O(1)
     */
    getType(fieldName) {
        return this.#fieldTypes.get(fieldName) ?? 'string';
    }

    /**
     * 필드 추가
     */
    add = (input) => {
        const list = Array.isArray(input) ? input : [input];

        let changed = false;

        for (const fName of list) {
            if (!fName || this.#fieldIndex.has(fName)) {
                continue;
            }

            const index = this.#fields.length;

            this.#fields.push({
                name: fName,
                type: 'string'
            });

            // 추가 중복 검사에도 즉시 반영
            this.#fieldIndex.set(fName, index);
            this.#fieldTypes.set(fName, 'string');

            changed = true;
        }

        if (changed) {
            this.#refreshCache();
        }
    };

    /**
     * 필드 인덱스 조회
     * 평균 O(1)
     */
    indexOf(v) {
        return this.#fieldIndex.get(v) ?? -1;
    }

    /**
     * 필드 존재 여부
     * 평균 O(1)
     */
    includes(v) {
        return this.#fieldIndex.has(v);
    }

    /**
     * 캐시 재생성
     *
     * 필드가 변경되었을 때만 호출
     */
    #refreshCache = () => {
        const fields = this.#fields;
        const length = fields.length;

        const names = new Array(length);
        const indexes = new Map();
        const types = new Map();

        for (let i = 0; i < length; i++) {
            const field = fields[i];

            names[i] = field.name;
            indexes.set(field.name, i);
            types.set(field.name, field.type);
        }

        this.#fieldNames = names;
        this.#fieldIndex = indexes;
        this.#fieldTypes = types;
    };

    /**
     * 필드 중복 제거 및 정렬
     */
    #adjust = () => {
        const map = new Map();

        for (const field of this.#fields) {
            map.set(field.name, field.type);
        }

        this.#fields = Array.from(
            map,
            ([name, type]) => ({ name, type })
        );

        this.#fields = this.#fields.filter(
            f => f.name !== "" && f.name !== "__ng"
        );

        // 기존 정렬 기준 유지
        this.#fields.sort((a, b) => {
            return b.name.length - a.name.length;
        });

        // 정렬 완료 후 캐시 생성
        this.#refreshCache();
    };

    /**
     * HTML 테이블에서 필드 정보 추출
     */
    #init = () => {
        this.#fields = [];

        const rawTables = Array.from(
            this.#host.querySelectorAll("table")
        );

        if (rawTables.length === 0) {
            this.#refreshCache();
            return;
        }

        for (const tbl of rawTables) {

            // data-bind
            tbl.querySelectorAll('[data-bind]').forEach(el => {
                const fieldName = el.dataset.bind;
                const fieldType =
                    el.getAttribute("data-type") || 'string';

                if (fieldName) {
                    this.#fields.push({
                        name: fieldName,
                        type: fieldType
                    });
                }
            });

            // tree
            tbl.querySelectorAll('[cell-type="tree"]').forEach(el => {
                const keyName = el.getAttribute("key-name");
                const parentKeyName =
                    el.getAttribute("parent-key-name");

                if (keyName) {
                    this.#fields.push({
                        name: keyName,
                        type: 'string'
                    });
                }

                if (parentKeyName) {
                    this.#fields.push({
                        name: parentKeyName,
                        type: 'string'
                    });
                }
            });

            // 표현식 속성
            const exprAttrs = [
                "data-expr",
                "background-color",
                "color",
                "validator",
                "tooltip",
                "visible",
                "readonly",
                "enable",
                "class-expr",
                "icon-color",
                "icon-src"
            ];

            for (const attr of exprAttrs) {
                tbl.querySelectorAll(`[${attr}]`).forEach(el => {
                    let expr = el.getAttribute(attr) || "";

                    if (!expr) return;

                    if (expr.indexOf("data.") < 0) {
                        const lastIndex = expr.search(/[(]/g);

                        if (lastIndex > 0) {
                            try {
                                expr = String(
                                    window[
                                        expr.substring(
                                            0,
                                            lastIndex
                                        ).trim()
                                    ]
                                );
                            } catch (e) {
                                expr = "";
                            }
                        }
                    }

                    expr.split("data.").forEach(v => {
                        v = v.trim();

                        if (
                            ["", "provider."].includes(v) ||
                            v.startsWith("provider.")
                        ) {
                            return;
                        }

                        const lastIndex =
                            v.search(/[^_A-Za-z0-9]/g);

                        let targetField = '';

                        if (lastIndex >= 0) {
                            targetField = v.substring(
                                0,
                                lastIndex
                            );
                        } else if (expr.startsWith("data.")) {
                            targetField = v.replace(
                                "data.",
                                ""
                            );
                        }

                        if (targetField) {
                            this.#fields.push({
                                name: targetField,
                                type: 'string'
                            });
                        }
                    });
                });
            }
        }

        this.#adjust();
    };

    clear = () => {
        this.#fields = [];
        this.#fieldNames = [];
        this.#fieldIndex.clear();
        this.#fieldTypes.clear();
    };

    /**
     * HTML 스캔 없이 지정한 순서 그대로 필드를 교체 (setArray / Fast Path용)
     */
    replace = (input) => {
        const list = Array.isArray(input) ? input : [];
        const seen = new Set();
        const next = [];

        for (const fName of list) {
            if (!fName || fName === "__ng" || seen.has(fName)) continue;
            seen.add(fName);
            next.push({ name: fName, type: "string" });
        }

        this.#fields = next;
        this.#refreshCache();
    };
}