import { trace } from "@nopeer";
import { NINE_TABLE } from "@/core/constants.js";

export class DataAPI {

    #host;

    constructor(host) {
        this.#host = host;
    }

    provider = {
        style: {
            value: '',
        },
        menuItems: [],
        add: (providerObj) => {
            if (!providerObj || typeof providerObj !== 'object') return;

            const { style, menuItems, ...methods } = providerObj;

            if (style && typeof style === 'string') {
                this.provider.style.value = style;
                const $style = this.#host.shadowRoot.querySelector('#ng-provider-style');
                if ($style) {
                    $style.textContent = style;
                } else {
                    this.#host.addEventListener(NINE_TABLE.EVENT.LOAD, event => {
                        const $style = this.#host.shadowRoot.querySelector('#ng-provider-style');
                        if ($style) {
                            $style.textContent = style;
                        }
                    }, { once: true });
                }
            }

            if (Array.isArray(menuItems) || typeof menuItems === 'function') {
                this.provider.menuItems = menuItems;
            }

            if (Object.keys(methods).length > 0) {
                setTimeout(() => {
                    Object.entries(methods).forEach(([name, fn]) => {
                        if (typeof fn === 'function') {
                            this.#host[name] = fn;
                        }
                    });

                    this.#host.rerenderer();
                });
            }
        },
    }

}