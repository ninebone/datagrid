import { trace } from "@nopeer";

export class ExprEngine {
    #host;
    #fields;
    #exprCache = new Map();
    #allowDynamicExpr;

    constructor(host, { allowDynamicExpr = true } = {}) {
        this.#host = host;
        this.#fields = host.fields.get();
        this.#allowDynamicExpr = allowDynamicExpr;
    }

    #rewriteExpr(expr) {
        if (!expr || !this.#fields.length) return expr;

        return expr.replace(/data\.([a-zA-Z_$][\w$]*)/g, (match, fieldName) => {
            const idx = this.#fields.indexOf(fieldName);
            return idx >= 0 ? `rowItem.v[${idx}]` : match;
        });
    }

    #toRowObject(rowItem) {
        const fields = this.#host?.fields?.get?.() || this.#fields || [];
        const values = rowItem?.v;
        if (!Array.isArray(values)) {
            return rowItem && typeof rowItem === "object" ? { ...rowItem } : {};
        }

        const record = {};
        for (let i = 0; i < fields.length; i++) {
            const fieldName = fields[i];
            if (fieldName) {
                record[fieldName] = values[i];
            }
        }
        return record;
    }

    precompile(expr, isGroup) {
        if (!expr) return expr;
        return isGroup ? expr : this.#rewriteExpr(expr);
    }

    evaluate(expr, rowItem, row = 0, isGroup = false) {
        if (expr === undefined || expr === null) return "";

        try {
            const trimmedExpr = String(expr).trim();
            const compiledExpr = isGroup ? trimmedExpr : this.#rewriteExpr(trimmedExpr);
            const fields = this.#host?.fields?.get?.() || this.#fields || [];

            // 단순 필드명 직접 참조는 동적 실행 없이 처리
            if (!isGroup && fields.includes(trimmedExpr)) {
                const idx = fields.indexOf(trimmedExpr);
                return rowItem?.v?.[idx] ?? "";
            }

            if (
                compiledExpr.includes("provider.") ||
                compiledExpr.includes("host.") ||
                compiledExpr.includes("data.") ||
                compiledExpr.includes("rowItem.v") ||
                compiledExpr.includes("(")
            ) {
                if (!this.#allowDynamicExpr) {
                    return expr;
                }

                const cacheKey = `${isGroup ? "G" : "R"}:${compiledExpr}`;
                let evalFn = this.#exprCache.get(cacheKey);

                if (isGroup) {
                    if (!evalFn) {
                        evalFn = new Function(
                            "childrenItems",
                            "row",
                            "host",
                            "fields",
                            `
                            const children = Array.isArray(childrenItems) ? childrenItems : [];
                            const extract = (colnm, predicate) => {
                                const idx = fields.indexOf(colnm);
                                if (idx === -1) return [];
                                const target = typeof predicate === "function" ? children.filter(predicate) : children;
                                return target
                                    .filter((r) => r && (r.v || r.record?.v))
                                    .map((r) => (r.v || r.record.v)[idx]);
                            };

                            const data = new Proxy(children, {
                                get(target, prop) {
                                    if (prop in target || typeof prop === "symbol") return target[prop];
                                    const idx = fields.indexOf(prop);
                                    if (idx >= 0) {
                                        return target.map((r) => (r.v ? r.v[idx] : r[prop]));
                                    }
                                    return target[prop];
                                }
                            });

                            const provider = host;
                            if (!data && !host) return "";
                            return (${compiledExpr});
                            `
                        );
                        this.#exprCache.set(cacheKey, evalFn);
                    }

                    return evalFn(rowItem, row, this.#host, fields);
                }

                if (!evalFn) {
                    evalFn = new Function(
                        "rowData",
                        "rowItem",
                        "row",
                        "host",
                        `
                        const data = rowData;
                        const provider = host;
                        if (!data && !host) return "";
                        return (${compiledExpr});
                        `
                    );
                    this.#exprCache.set(cacheKey, evalFn);
                }

                const rowData = this.#toRowObject(rowItem);
                return evalFn(rowData, rowItem, row, this.#host);
            }

            return compiledExpr;
        } catch (e) {
            if (String(expr).includes("getLabel")) {
                console.trace("ExprEngine evaluation error:getLabel", e);
            }
            return expr;
        }
    }
}