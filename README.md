# Ninelab HTML Table (`@ninebone/datagrid`)

> **Blazing-fast performance powered by native HTML tags** — A next-generation table extension supporting 1,000,000+ rows virtual rendering and seamless inline editing out of the box.

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)
[![npm version](https://img.shields.io/badge/npm-v1.0.0-blue.svg)](https://www.npmjs.com/package/@ninebone/datagrid)

Tired of heavy, overly complex JavaScript data grids? **Ninelab HTML Table** preserves the familiar structure of native HTML tags while leveraging advanced DOM virtualization to handle massive datasets effortlessly and provide a frictionless inline editing experience.

---

## Key Features

- **1M+ DOM Virtualized Rendering:** Scroll and render over a million rows in a fraction of a second without dropping frames.
- **Seamless Inline Editing & Form Binding:** Native support for Text, Number, Date, Color, Checkbox, Radio, and Combo (Autocomplete) input types.
- **HTML Tag-Based (Zero Learning Curve):** No complicated JS configuration objects required—build tables using familiar tag structures.
- **Shadow DOM & CSS Variables:** Perfect style encapsulation with zero CSS pollution, easily customizable via CSS variables.
- **Framework Agnostic:** Drops seamlessly into React, Vue, Svelte, or Vanilla JS.

---

## Live Demo & Previews

![Ninelab HTML Table Demo](https://raw.githubusercontent.com/ninebone/datagrid/main/assets/demo.gif)

- [Live Demo](https://ninebone.github.io/datagrid/)

---

## Quick Start

### 1. Installation

```bash
npm install @ninebone/core
npm install @ninebone/datagrid
```


### 2. HTML example

```html
    <nine-table show-footer="true">
        <table row-indicator="true">
            <tbody>
                <tr>
                    <td data-bind="sel" cell-type="checkbox"></td>
                    <td data-bind="NAME"></td>
                    <td data-expr="host.renderBadge(data.REC1, data.REC2)" html="true"></td>
                </tr>
            </tbody>
        </table>
    </nine-table>
    
    <script>
        const grd = document.querySelector("nine-table");
    
        grd.provider.add({
            getCommonCode: (group) => exampleData.generateCommonCode(group), // Replace with your code lookup
            renderImage: (v) => `<img src="${v}" alt="" style="vertical-align:middle; width:58px; height:58px; border-radius:50%;" />`,
            renderBadge: (v1, v2) => `<span>Score: ${Number(v1) + Number(v2)}</span>`,
        });
    
        grd.addEventListener("load", () => {
            grd.data.set([
                { sel: false, NAME: "Alice", REC1: 40, REC2: 12 },
            ]);
        });
    </script>
```



## LICENSE
MIT © 2026 ninebone
