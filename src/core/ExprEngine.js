import { trace } from "@nopeer";
import {NINE_TABLE} from "@";

export class ExprEngine {
    #host;
    #exprCache = new Map();
    #allowDynamicExpr;

    constructor(host, { allowDynamicExpr = true } = {}) {

        this.#host = host;
        this.#allowDynamicExpr = allowDynamicExpr;
    }

    evaluate(expr, rowItem, index = 0, isGroup = false) {

        if (expr === undefined || expr === null) return "";

        try {
            //const trimmedExpr = String(expr).trim();
            //const compiledExpr = isGroup ? trimmedExpr : this.#rewriteExpr(trimmedExpr);

            // 단순 필드명 직접 참조는 동적 실행 없이 처리
            /**
            if (!isGroup && fields.includes(trimmedExpr)) {
                const idx = this.#host.fields.indexOf(trimmedExpr);
                return rowItem?.v?.[idx] ?? "";
            } */

            if (
                expr.includes("provider.") ||
                expr.includes("host.") ||
                expr.includes("data.") ||
                //rowItem.includes("rowItem.v") ||
                expr.includes("(")
            ) {
                if (!this.#allowDynamicExpr) {
                    return expr;
                }

                const cacheKey = `${isGroup ? "G" : "R"}:${expr}`;
                let evalFn = this.#exprCache.get(cacheKey);

                if (isGroup) {
                    if (!evalFn) {
                        evalFn = new Function(
                            "childrenItems",
                            "index",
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
                            return (${expr});
                            `
                        );
                        this.#exprCache.set(cacheKey, evalFn);
                    }

                    return evalFn(rowItem, index, this.#host, this.#host.fields.get());
                }

                if (!evalFn) {
                    evalFn = new Function(
                        "rowItem",
                        "index",
                        "host",
                        `

                        const provider = host;
                        let data = rowItem;
                        if (data && data.meta) data.meta.index = Number(index);

                        if (!data && !host) return "";
                        return (${expr});
                        `
                    );

                    this.#exprCache.set(cacheKey, evalFn);
                }

                return evalFn(rowItem, index, this.#host);
            }

            return expr;
        } catch (e) {
            if (String(expr).includes("getLabel")) {
                console.trace("ExprEngine evaluation error:getLabel", expr, e);
            }
            return expr;
        }
    }
}