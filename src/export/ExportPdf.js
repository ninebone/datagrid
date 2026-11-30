import { buildExportFileName } from "./TableExportExtractor.js";

export class ExportPdf {
    #host;
    #sheet;
    #maxSafeRows;

    constructor(host, { maxSafeRows = 2500 } = {}) {
        this.#host = host;
        this.#maxSafeRows = maxSafeRows;
    }

    export = async (options = {}, extractSheetModel, progress = null) => {
        let jsPDF, html2canvas;
        try {
            const [jspdfMod, html2canvasMod] = await Promise.all([
                import("jspdf"),
                import("html2canvas"),
            ]);
            jsPDF = jspdfMod.jsPDF || jspdfMod.default;
            html2canvas = html2canvasMod.default || html2canvasMod;
        } catch (e) {
            console.error("PDF export dependency load error:", e);
            await nine.alert(
                "The jspdf or html2canvas package is not installed.\nInstall command: npm i jspdf html2canvas"
            );
            return;
        }

        const sheets = Array.from(this.#host.shadowRoot?.querySelectorAll("nine-table-sheet") || []);
        const sheet = sheets.find((s) => s.classList.contains("active")) || sheets[0];

        if (!sheet) {
            progress?.hide();
            await nine.alert("No sheet available to export.");
            return;
        }

        this.#sheet = sheet;

        const rowCount = sheet.view?.count?.() ?? sheet.view?.getArray?.()?.length ?? 0;

        if (rowCount > this.#maxSafeRows) {
            const proceed = await nine.confirm(
                `There are ${rowCount.toLocaleString()} rows of data.\nExporting more than ${this.#maxSafeRows.toLocaleString()} rows as PDF may slow down or freeze the browser. Do you want to continue?`
            );
            if (!proceed) return;
        }

        const showProgress = rowCount > 100;
        const orientation = options.pdfOrientation === "portrait" ? "portrait" : "landscape";
        const doc = new jsPDF({
            orientation,
            unit: "pt",
            format: "a4",
        });

        const pageWidth = doc.internal.pageSize.getWidth();
        const pageHeight = doc.internal.pageSize.getHeight();
        const margin = 24;
        const contentWidthPt = pageWidth - margin * 2;
        const contentHeightPt = pageHeight - margin * 2;

        const renderWidthPx = orientation === "landscape" ? 1120 : 794;
        const pxPerPt = renderWidthPx / contentWidthPt;
        const maxPageHeightPx = Math.floor(contentHeightPt * pxPerPt);

        const { host: sandboxHost, stage: sandbox } = this.#createSandbox(renderWidthPx);
        document.body.appendChild(sandboxHost);

        try {
            const sheetId = sheet.getAttribute("data-sheet-id") || "Sheet1";
            const viewItems = sheet.view?.getArray?.() || [];

            if (showProgress) {
                progress?.show(Math.max(1, viewItems.length), `extracting [${sheetId}]...`);
                await this.#yieldToMain();
            }

            const includeFooter =
                options.includeFooter !== undefined
                    ? Boolean(options.includeFooter)
                    : this.#host.getAttribute("show-footer") === "true";

            const model = await extractSheetModel(sheet, viewItems, {
                ...options,
                excelMode: options.excelMode || "expr",
                preserveHtml: true,
                includeFooter,
            });

            if (!model) {
                progress?.hide();
                await nine.alert("No sheet available to export.");
                return;
            }

            await this.#renderSheetToPdf(doc, html2canvas, sandbox, model, {
                applyHeader: options.applyHeader !== false,
                orientation,
                margin,
                contentWidthPt,
                maxPageHeightPx,
                showProgress,
                progress,
                totalDataCount: viewItems.length,
            });

            if (showProgress) {
                progress?.update(rowCount, rowCount, "downloading PDF...");
                await this.#yieldToMain();
            }

            const fileName = buildExportFileName(this.#host, "pdf", options);
            doc.save(fileName);
        } finally {
            sandboxHost.remove();
            setTimeout(() => {
                progress?.hide();
            }, 100);
        }
    };

    async #renderSheetToPdf(
        doc,
        html2canvas,
        sandbox,
        model,
        {
            applyHeader,
            orientation,
            margin,
            contentWidthPt,
            maxPageHeightPx,
            showProgress,
            progress,
            totalDataCount,
        }
    ) {
        const { sheetId, colWidths, headerRows, bodyRows, footerRows } = model;
        const totalTrCount = bodyRows.length;
        const trPerRecord = totalDataCount > 0 ? Math.max(1, Math.round(totalTrCount / totalDataCount)) : 1;
        const ROW_BATCH = 120 * trPerRecord;

        const hasRowIndicator = this.#hasRowIndicator();
        const effectiveColWidths = hasRowIndicator ? [42, ...colWidths] : colWidths;

        const colgroupHtml = this.#buildColgroupHtml(effectiveColWidths);
        const theadHtml = headerRows.length
            ? `<thead>${headerRows
                  .map((row, rIdx) => {
                      const prefix =
                          hasRowIndicator && rIdx === 0
                              ? `<th rowspan="${headerRows.length}" style="text-align:center;">No</th>`
                              : "";
                      return this.#renderRowHtml(row, "th", applyHeader, prefix);
                  })
                  .join("")}</thead>`
            : "";
        const tfootHtml = footerRows.length
            ? `<tfoot>${footerRows
                  .map((row, rIdx) => {
                      const prefix =
                          hasRowIndicator && rIdx === 0
                              ? `<td rowspan="${footerRows.length}" style="text-align:center;"></td>`
                              : "";
                      return this.#renderRowHtml(row, "td", applyHeader, prefix);
                  })
                  .join("")}</tfoot>`
            : "";

        const ignoreOutsideSandbox = (el) =>
            el !== document.documentElement &&
            el !== document.body &&
            el.id !== "nine-pdf-sandbox" &&
            !el.closest?.("#nine-pdf-sandbox");

        let isFirstPage = true;
        let start = 0;

        do {
            let end = Math.min(start + ROW_BATCH, totalTrCount);
            while (end < totalTrCount && this.#hasOpenRowSpan(bodyRows, start, end)) {
                end++;
            }

            const batchRows = bodyRows.slice(start, end);
            const isLastBatch = end >= totalTrCount;

            const tbodyHtml = `<tbody>${batchRows
                .map((row, idx) => {
                    const trGlobalIdx = start + idx;
                    const subRowIdx = trGlobalIdx % trPerRecord;
                    const displayRowNum = Math.floor(trGlobalIdx / trPerRecord) + 1;
                    const isGroupRow = Boolean(row.isGroup);

                    let prefix = "";
                    if (hasRowIndicator) {
                        if (isGroupRow) {
                            prefix = `<td></td>`;
                        } else if (subRowIdx === 0) {
                            const rsAttr = trPerRecord > 1 ? ` rowspan="${trPerRecord}"` : "";
                            prefix = `<td${rsAttr} style="text-align:center;">${displayRowNum.toLocaleString()}</td>`;
                        }
                    }

                    return this.#renderRowHtml(row, "td", true, prefix);
                })
                .join("")}</tbody>`;

            sandbox.innerHTML = `
                <div class="measure-root">
                    <table>
                        ${colgroupHtml}
                        ${theadHtml}
                        ${tbodyHtml}
                        ${isLastBatch ? tfootHtml : ""}
                    </table>
                </div>
            `;

            await this.#waitForMedia(sandbox);

            const pageSlices = this.#sliceIntoPageTables(sandbox, {
                colgroupHtml,
                theadHtml,
                tfootHtml: isLastBatch ? tfootHtml : "",
                maxPageHeightPx,
            });

            for (const sliceEl of pageSlices) {
                sandbox.innerHTML = "";
                sandbox.appendChild(sliceEl);

                const canvas = await html2canvas(sliceEl, {
                    scale: 1.5,
                    useCORS: true,
                    allowTaint: false,
                    backgroundColor: "#ffffff",
                    logging: false,
                    ignoreElements: ignoreOutsideSandbox,
                });

                const imgData = canvas.toDataURL("image/jpeg", 0.85);
                const imgHeightPt = (canvas.height / canvas.width) * contentWidthPt;

                if (!isFirstPage) {
                    doc.addPage("a4", orientation);
                }
                doc.addImage(imgData, "JPEG", margin, margin, contentWidthPt, imgHeightPt, undefined, "FAST");
                isFirstPage = false;

                canvas.width = 0;
                canvas.height = 0;
            }

            sandbox.innerHTML = "";

            if (showProgress && totalDataCount > 0) {
                const processedData = isLastBatch
                    ? totalDataCount
                    : Math.min(totalDataCount, Math.max(1, Math.round((end / totalTrCount) * totalDataCount)));

                progress?.update(
                    processedData,
                    totalDataCount,
                    `rendering [${sheetId}]... ${processedData.toLocaleString()} / ${totalDataCount.toLocaleString()}`
                );
            }

            start = end;
            await this.#yieldToMain();
        } while (start < totalTrCount);
    }

    #hasRowIndicator() {
        const sourceTable = this.#sheet?.source?.table;
        if (!sourceTable) return false;
        return (
            sourceTable.getAttribute("row-indicator") === "true" ||
            this.#host.getAttribute("row-indicator") === "true"
        );
    }

    #hasOpenRowSpan(bodyRows, start, end) {
        for (let r = start; r < end; r++) {
            const cells = bodyRows[r];
            if (!cells) continue;
            for (const c of cells) {
                if (!c.skip && c.rowSpan > 1 && r + c.rowSpan > end) {
                    return true;
                }
            }
        }
        return false;
    }

    #sliceIntoPageTables(sandbox, { colgroupHtml, theadHtml, tfootHtml, maxPageHeightPx }) {
        const measureRoot = sandbox.querySelector(".measure-root");
        const theadEl = measureRoot?.querySelector("thead");
        const tfootEl = measureRoot?.querySelector("tfoot");
        const trEls = Array.from(measureRoot?.querySelectorAll("tbody > tr") || []);

        const theadH = theadEl ? theadEl.offsetHeight : 0;
        const tfootH = tfootEl ? tfootEl.offsetHeight : 0;

        const recordBlocks = [];
        let i = 0;
        while (i < trEls.length) {
            let span = 1;
            for (let j = i; j < i + span && j < trEls.length; j++) {
                const cells = Array.from(trEls[j].children);
                for (const cell of cells) {
                    const rs = parseInt(cell.getAttribute("rowspan") || "1", 10);
                    if (rs > 1) {
                        span = Math.max(span, (j - i) + rs);
                    }
                }
            }

            const blockTrs = trEls.slice(i, i + span);
            const blockHeight = blockTrs.reduce((sum, tr) => sum + (tr.offsetHeight || 22), 0);
            const blockHtml = blockTrs.map((tr) => tr.outerHTML).join("");

            recordBlocks.push({ html: blockHtml, height: blockHeight });
            i += span;
        }

        const pages = [];
        let currentRowsHtml = [];
        let currentHeight = theadH;

        const flushPage = (includeFooter = false) => {
            const wrapper = document.createElement("div");
            wrapper.className = "pdf-page-slice";
            wrapper.innerHTML = `
                <table>
                    ${colgroupHtml}
                    ${theadHtml}
                    <tbody>${currentRowsHtml.join("")}</tbody>
                    ${includeFooter ? tfootHtml : ""}
                </table>
            `;
            pages.push(wrapper);
            currentRowsHtml = [];
            currentHeight = theadH;
        };

        for (const block of recordBlocks) {
            if (currentRowsHtml.length > 0 && currentHeight + block.height > maxPageHeightPx) {
                flushPage(false);
            }

            currentRowsHtml.push(block.html);
            currentHeight += block.height;
        }

        if (tfootHtml) {
            if (currentRowsHtml.length > 0 && currentHeight + tfootH <= maxPageHeightPx) {
                flushPage(true);
            } else {
                if (currentRowsHtml.length > 0) {
                    flushPage(false);
                }
                flushPage(true);
            }
        } else if (currentRowsHtml.length > 0) {
            flushPage(false);
        }

        return pages;
    }

    #buildColgroupHtml(colWidths) {
        if (!colWidths || !colWidths.length) return "";
        const total = colWidths.reduce((sum, w) => sum + (w || 100), 0);
        if (total <= 0) return "";
        return `<colgroup>${colWidths
            .map((w) => {
                const pct = (((w || 100) / total) * 100).toFixed(4);
                return `<col style="width:${pct}%;" />`;
            })
            .join("")}</colgroup>`;
    }

    #renderRowHtml(cells, defaultTag, applyStyle = true, prefixHtml = "") {
        const isGroupRow = Boolean(cells.isGroup);
        const groupDepth = cells.groupDepth ?? 0;

        const visibleCells = cells.filter((c) => !c.skip);

        const tds = visibleCells
            .map((c) => {
                const tag = c.tag || defaultTag;
                const attrs = [];
                if (c.colSpan > 1) attrs.push(`colspan="${c.colSpan}"`);
                if (c.rowSpan > 1) attrs.push(`rowspan="${c.rowSpan}"`);

                const align = c.align || (tag === "th" ? "center" : "left");
                const styles = [`text-align:${align};`];
                if (!applyStyle) {
                    styles.push("background:transparent;border-color:#e5e7eb;font-weight:normal;");
                }
                attrs.push(`style="${styles.join(" ")}"`);

                const raw = c.value === null || c.value === undefined ? "" : String(c.value);
                const content = c.isHtml ? raw : this.#escapeHtml(raw);
                return `<${tag} ${attrs.join(" ")}>${content}</${tag}>`;
            })
            .join("");

        const rowClass = isGroupRow ? ` class="group-row group-depth-${groupDepth}"` : "";
        return `<tr${rowClass}>${prefixHtml}${tds}</tr>`;
    }

    #createSandbox(renderWidthPx) {
        const host = document.createElement("div");
        host.id = "nine-pdf-sandbox";
        host.style.cssText = `
            position: fixed;
            left: -10000px;
            top: 0;
            width: ${renderWidthPx}px;
            background: #ffffff;
            z-index: -1;
            pointer-events: none;
        `;

        const style = document.createElement("style");
        style.textContent = `
            #nine-pdf-sandbox * { box-sizing: border-box; }
            #nine-pdf-sandbox .measure-root,
            #nine-pdf-sandbox .pdf-page-slice {
                width: 100%;
                background: #ffffff;
                font-family: -apple-system, BlinkMacSystemFont, "Malgun Gothic", "Apple SD Gothic Neo", sans-serif;
                font-size: 10px;
                color: #111827;
            }
            #nine-pdf-sandbox table { width: 100%; border-collapse: collapse; table-layout: fixed; }
            #nine-pdf-sandbox th, #nine-pdf-sandbox td {
                border: 1px solid #cbd5e1;
                padding: 4px 6px;
                line-height: 1.35;
                word-break: break-word;
                overflow-wrap: anywhere;
                vertical-align: middle;
            }
            #nine-pdf-sandbox th { background: #f1f5f9; font-weight: 600; }
            #nine-pdf-sandbox tr.group-row td { background: #f8fafc; font-weight: 700; }
            #nine-pdf-sandbox tr.group-row.group-depth-0 td { background: #f1f5f9; }
            #nine-pdf-sandbox tfoot { display: table-footer-group; background: #f8fafc; font-weight: 600; }
            #nine-pdf-sandbox tfoot td { background: #f8fafc; font-weight: 600; }
            #nine-pdf-sandbox tfoot div { flex-wrap: wrap !important; overflow: visible !important; }
            #nine-pdf-sandbox svg, #nine-pdf-sandbox img { max-width: 100%; vertical-align: middle; }
        `;

        const stage = document.createElement("div");
        host.appendChild(style);
        host.appendChild(stage);

        return { host, stage };
    }

    async #waitForMedia(container) {
        const images = Array.from(container.querySelectorAll("img"));
        if (images.length === 0) return;

        await Promise.all(
            images.map((img) => {
                if (img.complete && img.naturalWidth > 0) return Promise.resolve();
                return new Promise((resolve) => {
                    const done = () => resolve();
                    img.addEventListener("load", done, { once: true });
                    img.addEventListener("error", done, { once: true });
                    setTimeout(done, 3000);
                });
            })
        );
    }

    #yieldToMain() {
        return new Promise((resolve) => setTimeout(resolve, 0));
    }

    #escapeHtml(str) {
        return str
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;");
    }
}