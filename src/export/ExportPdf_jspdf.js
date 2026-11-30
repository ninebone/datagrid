import { buildExportFileName } from "./TableExportExtractor.js";

export class ExportPdf {
    #host;
    #maxSafeRows;
    #fontCache = new Map();
    #mediaCache = new Map();
    #mediaSeq = 0;

    constructor(host, { maxSafeRows = 1000 } = {}) {
        this.#host = host;
        this.#maxSafeRows = maxSafeRows;
    }

    export = async (options = {}, extractSheetModel, progress = null) => {
        let jsPDF, autoTable;
        try {
            const [jspdfMod, autoTableMod] = await Promise.all([
                import("jspdf"),
                import("jspdf-autotable"),
            ]);
            jsPDF = jspdfMod.jsPDF || jspdfMod.default;
            autoTable = autoTableMod.default || autoTableMod;
        } catch (e) {
            console.error("jspdf load error:", e);
            await nine.alert("The jspdf or jspdf-autotable package is not installed.\nInstall command: npm i jspdf jspdf-autotable");
            return;
        }

        const allSheets = Array.from(this.#host.shadowRoot?.querySelectorAll("nine-table-sheet") || []);
        let sheets = allSheets;
        if (options.sheetTarget !== "all") {
            const activeSheet = allSheets.find((s) => s.classList.contains("active")) || allSheets[0];
            sheets = activeSheet ? [activeSheet] : [];
        }

        if (sheets.length === 0) {
            progress?.hide();
            await nine.alert("No sheets available to export.");
            return;
        }

        const allSheetsRowCount = sheets.reduce(
            (sum, s) => sum + (s.view?.count?.() ?? s.view?.getArray?.()?.length ?? 0),
            0
        );

        if (allSheetsRowCount > this.#maxSafeRows) {
            const proceed = await nine.confirm(
                `There are ${allSheetsRowCount.toLocaleString()} rows of data.\nExporting more than ${this.#maxSafeRows.toLocaleString()} rows as PDF may slow down the browser. Do you want to continue?`
            );
            if (!proceed) return;
        }

        this.#mediaCache.clear();
        this.#mediaSeq = 0;

        const showProgress = allSheetsRowCount > 500;
        const orientation = options.pdfOrientation === "portrait" ? "portrait" : "landscape";
        const doc = new jsPDF({
            orientation,
            unit: "pt",
            format: "a4",
        });

        const { fontFamily, hasBold } = await this.#registerFonts(doc);

        let sheetIdx = 0;
        let renderedCount = 0;
        let lastSheetTotal = 0;

        for (const sheet of sheets) {
            sheetIdx++;
            const sheetId = sheet.getAttribute("data-sheet-id") || `Sheet${sheetIdx}`;
            const viewItems = sheet.view?.getArray?.() || [];
            const sheetTotalCount = viewItems.length;
            lastSheetTotal = sheetTotalCount;

            if (showProgress) {
                progress?.show(sheetTotalCount, `processing [${sheetId}]...`, sheetIdx);
                await new Promise((resolve) => setTimeout(resolve, 0));
            }

            const model = await extractSheetModel(sheet, viewItems, {
                ...options,
                excelMode: options.excelMode || "expr",
                preserveHtml: true,
            });
            if (!model) continue;

            if (renderedCount > 0) {
                doc.addPage("a4", orientation);
            }

            await this.#renderSheetToPdf(doc, autoTable, model, {
                showTitle: sheets.length > 1,
                applyHeader: options.applyHeader !== false,
                fontFamily,
                hasBold,
                showProgress,
                sheetTotalCount,
                progress,
            });

            renderedCount++;
        }

        if (renderedCount === 0) {
            progress?.hide();
            await nine.alert("No sheets available to export.");
            return;
        }

        if (showProgress) {
            progress?.update(lastSheetTotal, lastSheetTotal, "downloading...");
            await new Promise((resolve) => setTimeout(resolve, 0));
        }

        const fileName = buildExportFileName(this.#host, "pdf", options);
        doc.save(fileName);

        this.#mediaCache.clear();

        setTimeout(() => {
            progress?.hide();
        }, 100);
    };

    async #renderSheetToPdf(
        doc,
        autoTable,
        model,
        { showTitle, applyHeader, fontFamily, hasBold, showProgress, sheetTotalCount, progress }
    ) {
        const { sheetId, colWidths, headerRows, bodyRows, footerRows } = model;
        const margin = 28;
        let startY = margin;

        if (showTitle) {
            doc.setFont(fontFamily, hasBold ? "bold" : "normal");
            doc.setFontSize(11);
            doc.setTextColor(17, 24, 39);
            doc.text(sheetId, margin, startY + 8);
            startY += 18;
        }

        const head = await Promise.all(
            headerRows.map((row) => this.#mapRowCells(row, "th", applyHeader, hasBold))
        );

        const body = [];
        const totalBody = bodyRows.length;
        const progressTotal = sheetTotalCount || totalBody;

        for (let rIndex = 0; rIndex < totalBody; rIndex++) {
            body.push(await this.#mapRowCells(bodyRows[rIndex], "td", true, hasBold));

            if (showProgress && (rIndex % 100 === 0 || rIndex === totalBody - 1)) {
                const current = Math.min(rIndex + 1, progressTotal);
                progress?.update(
                    current,
                    progressTotal,
                    `processing [${sheetId}]... ${current.toLocaleString()} / ${progressTotal.toLocaleString()}`
                );
                await new Promise((resolve) => setTimeout(resolve, 0));
            }
        }

        const foot = await Promise.all(
            footerRows.map((row) => this.#mapRowCells(row, "td", applyHeader, hasBold))
        );

        const pageWidth = doc.internal.pageSize.getWidth();
        const availableWidth = pageWidth - margin * 2;
        const totalRawWidth = colWidths.reduce((sum, w) => sum + (w || 100), 0);
        const columnStyles = {};

        if (totalRawWidth > 0) {
            const scale = availableWidth / totalRawWidth;
            colWidths.forEach((w, idx) => {
                columnStyles[idx] = { cellWidth: (w || 100) * scale };
            });
        }

        if (showProgress) {
            progress?.update(progressTotal, progressTotal, `rendering [${sheetId}] PDF layout...`);
            await new Promise((resolve) => setTimeout(resolve, 0));
        }

        autoTable(doc, {
            startY,
            margin: { top: margin, right: margin, bottom: margin, left: margin },
            head,
            body,
            foot,
            showHead: "everyPage",
            showFoot: "lastPage",
            theme: "grid",
            rowPageBreak: "avoid",
            styles: {
                font: fontFamily,
                fontSize: 7.5,
                cellPadding: { top: 3, right: 4.5, bottom: 3, left: 4.5 },
                textColor: [17, 24, 39],
                lineColor: [203, 213, 225],
                lineWidth: 0.5,
                overflow: "linebreak",
                valign: "middle",
            },
            headStyles: applyHeader
                ? {
                      fillColor: [241, 245, 249],
                      textColor: [17, 24, 39],
                      fontStyle: hasBold ? "bold" : "normal",
                  }
                : {
                      fillColor: [255, 255, 255],
                      textColor: [17, 24, 39],
                      lineColor: [229, 231, 235],
                      fontStyle: "normal",
                  },
            footStyles: applyHeader
                ? {
                      fillColor: [248, 250, 252],
                      textColor: [17, 24, 39],
                      fontStyle: hasBold ? "bold" : "normal",
                  }
                : {
                      fillColor: [255, 255, 255],
                      textColor: [17, 24, 39],
                      lineColor: [229, 231, 235],
                      fontStyle: "normal",
                  },
            columnStyles,
            // didDrawCell 내 비율 계산 부분 교체
            didDrawCell: (data) => {
                const media = data.cell.raw?._media;
                if (!media || !media.width || !media.height) return;

                const padX = data.cell.padding("horizontal");
                const padY = data.cell.padding("vertical");
                const maxW = Math.max(4, data.cell.width - padX);
                const maxH = Math.max(4, data.cell.height - padY);

                let drawW;
                let drawH;

                if (media.isChart) {
                    // colSpan 등으로 넓어진 셀 폭을 최대한 채우되 셀 높이 이내로 제한
                    drawW = maxW;
                    drawH = Math.min(maxH, (media.height / media.width) * drawW);
                    if (drawH >= maxH) {
                        drawH = maxH;
                        drawW = Math.min(maxW, (media.width / media.height) * drawH);
                    }
                } else {
                    const ratio = Math.min(maxW / media.width, maxH / media.height);
                    drawW = Math.max(4, media.width * ratio);
                    drawH = Math.max(4, media.height * ratio);
                }

                const align = data.cell.styles.halign;
                let x = data.cell.x + data.cell.padding("left");
                if (align === "center") {
                    x = data.cell.x + (data.cell.width - drawW) / 2;
                } else if (align === "right") {
                    x = data.cell.x + data.cell.width - data.cell.padding("right") - drawW;
                }
                const y = data.cell.y + (data.cell.height - drawH) / 2;

                try {
                    doc.addImage(
                        media.dataUrl,
                        media.format || "JPEG",
                        x,
                        y,
                        drawW,
                        drawH,
                        media.alias,
                        "FAST"
                    );
                } catch (e) {
                    console.warn("PDF image draw failed:", e);
                }
            }
        });
    }

    async #mapRowCells(cells, defaultTag, applyStyle, hasBold) {
        const isGroupRow = Boolean(cells.isGroup);
        const groupDepth = cells.groupDepth ?? 0;
        const mapped = [];

        for (const c of cells) {
            if (c.skip) continue;

            const tag = c.tag || defaultTag;
            const rawAlign = String(c.align || (tag === "th" ? "center" : "left")).toLowerCase().trim();
            const align = rawAlign === "end" ? "right" : (["left", "center", "right"].includes(rawAlign) ? rawAlign : "left");

            const raw = c.value === null || c.value === undefined ? "" : String(c.value);
            let content = raw;
            let media = null;

            if (c.isHtml && raw) {
                const parsed = await this.#parseHtmlCell(raw);
                content = parsed.text;
                media = parsed.media;
            }

            const styles = { halign: align };

            if (isGroupRow) {
                styles.fontStyle = hasBold ? "bold" : "normal";
                styles.fillColor = groupDepth === 0 ? [241, 245, 249] : [248, 250, 252];
            } else if (tag === "th" && defaultTag === "td") {
                styles.fillColor = applyStyle ? [241, 245, 249] : [255, 255, 255];
                styles.fontStyle = applyStyle && hasBold ? "bold" : "normal";
            } else if (!applyStyle) {
                styles.fillColor = [255, 255, 255];
                styles.lineColor = [229, 231, 235];
                styles.fontStyle = "normal";
            }

            mapped.push({
                content: media && !content ? "" : content,
                colSpan: c.colSpan > 1 ? c.colSpan : 1,
                rowSpan: c.rowSpan > 1 ? c.rowSpan : 1,
                styles,
                _media: media,
            });
        }

        return mapped;
    }

    async #parseHtmlCell(htmlStr) {
        const hasMediaTag = /<(img|svg)\b/i.test(htmlStr);

        if (!hasMediaTag) {
            const text = htmlStr
                .replace(/<br\s*\/?>/gi, "\n")
                .replace(/<[^>]*>/g, "")
                .replace(/&nbsp;/gi, " ")
                .replace(/&amp;/gi, "&")
                .replace(/&lt;/gi, "<")
                .replace(/&gt;/gi, ">")
                .replace(/&quot;/gi, '"')
                .split("\n")
                .map((line) => line.replace(/\s+/g, " ").trim())
                .filter(Boolean)
                .join(" ")
                .trim();
            return { text, media: null };
        }

        if (this.#mediaCache.has(htmlStr)) {
            return this.#mediaCache.get(htmlStr);
        }

        const normalizedHtml = htmlStr.replace(/<br\s*\/?>/gi, "\n");
        const container = document.createElement("div");
        container.innerHTML = normalizedHtml;

        const text = (container.textContent || container.innerText || "")
            .split("\n")
            .map((line) => line.replace(/\s+/g, " ").trim())
            .filter(Boolean)
            .join(" ")
            .trim();

        const medias = [];

        const imgEl = container.querySelector("img");
        if (imgEl && imgEl.src) {
            const imgMedia = await this.#rasterizeImg(imgEl.src, 42, 42, { fixedSize: 36 });
            if (imgMedia) medias.push(imgMedia);
        }

        const svgEl = container.querySelector("svg");
        if (svgEl) {
            const svgMedia = await this.#rasterizeSvg(svgEl);
            if (svgMedia) medias.push(svgMedia);
        }

        if (medias.length === 0) {
            const result = { text, media: null };
            this.#mediaCache.set(htmlStr, result);
            return result;
        }

        const combinedMedia =
            medias.length === 1 ? medias[0] : await this.#combineMediasHorizontally(medias, 6);

        if (!combinedMedia.alias) {
            combinedMedia.alias = `nine_media_${++this.#mediaSeq}`;
        }

        const result = { text: medias.length > 1 ? "" : text, media: combinedMedia };
        this.#mediaCache.set(htmlStr, result);
        return result;
    }

    #loadImageElement(src, useCors = true) {
        return new Promise((resolve) => {
            const img = new Image();
            if (useCors) {
                img.crossOrigin = "anonymous";
            }
            img.onload = () => resolve(img);
            img.onerror = () => resolve(null);
            img.src = src;
        });
    }

    async #rasterizeImg(src, fallbackW = 24, fallbackH = 24, options = {}) {
        const { fixedSize = null, isChart = false } = options;
        const cacheKey = `img:${src}:${fixedSize || ""}:${isChart ? "chart" : "img"}`;
        if (this.#mediaCache.has(cacheKey)) {
            return this.#mediaCache.get(cacheKey);
        }

        try {
            let img = await this.#loadImageElement(src, true);
            if (!img) {
                img = await this.#loadImageElement(src, false);
            }
            if (!img) {
                this.#mediaCache.set(cacheKey, null);
                return null;
            }

            let w = img.naturalWidth || img.width || fallbackW;
            let h = img.naturalHeight || img.height || fallbackH;
            if (!w || !h) {
                this.#mediaCache.set(cacheKey, null);
                return null;
            }

            // 사진 크기를 행마다 일정하게 맞추기 위해 기준 크기로 정규화
            if (fixedSize) {
                const aspect = w / h;
                if (aspect >= 1) {
                    w = fixedSize;
                    h = Math.max(1, Math.round(fixedSize / aspect));
                } else {
                    h = fixedSize;
                    w = Math.max(1, Math.round(fixedSize * aspect));
                }
            }

            const canvas = document.createElement("canvas");
            canvas.width = Math.round(w);
            canvas.height = Math.round(h);

            const ctx = canvas.getContext("2d");
            ctx.fillStyle = "#ffffff";
            ctx.fillRect(0, 0, w, h);
            ctx.drawImage(img, 0, 0, w, h);

            const media = {
                dataUrl: canvas.toDataURL("image/jpeg", 0.75),
                format: "JPEG",
                width: w,
                height: h,
                isChart,
                alias: `nine_media_${++this.#mediaSeq}`,
            };
            this.#mediaCache.set(cacheKey, media);
            return media;
        } catch {
            this.#mediaCache.set(cacheKey, null);
            return null;
        }
    }

    async #combineMediasHorizontally(medias, gap = 6) {
        const totalW = medias.reduce((sum, m) => sum + m.width, 0) + gap * (medias.length - 1);
        const maxH = Math.max(...medias.map((m) => m.height));

        const loadedImgs = await Promise.all(
            medias.map((m) => this.#loadImageElement(m.dataUrl, false))
        );

        const canvas = document.createElement("canvas");
        canvas.width = Math.round(totalW);
        canvas.height = Math.round(maxH);
        const ctx = canvas.getContext("2d");
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, totalW, maxH);

        let offsetX = 0;
        medias.forEach((m, idx) => {
            const img = loadedImgs[idx];
            if (img) {
                const y = (maxH - m.height) / 2;
                ctx.drawImage(img, offsetX, y, m.width, m.height);
            }
            offsetX += m.width + gap;
        });

        return {
            dataUrl: canvas.toDataURL("image/jpeg", 0.75),
            format: "JPEG",
            width: totalW,
            height: maxH,
            alias: `nine_media_${++this.#mediaSeq}`,
        };
    }

    async #rasterizeSvg(svgEl) {
        try {
            const clone = svgEl.cloneNode(true);
            if (!clone.getAttribute("xmlns")) {
                clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
            }

            const viewBox = (clone.getAttribute("viewBox") || "").trim().split(/[\s,]+/);
            const vbW = viewBox.length === 4 ? parseFloat(viewBox[2]) : 0;
            const vbH = viewBox.length === 4 ? parseFloat(viewBox[3]) : 0;

            // 가로형 차트(viewBox 폭이 높이보다 훨씬 큰 경우, 예: 100x22)는 고해상도 폭으로 래스터화
            const rawW = parseFloat(clone.getAttribute("width")) || vbW || 16;
            const rawH = parseFloat(clone.getAttribute("height")) || vbH || 16;
            const isWideChart = vbW > 0 && vbH > 0 && vbW / vbH >= 2.5;
            const width = isWideChart ? 320 : rawW;
            const height = isWideChart ? Math.round((320 * vbH) / vbW) : rawH;

            clone.setAttribute("width", String(width));
            clone.setAttribute("height", String(height));

            const serialized = new XMLSerializer().serializeToString(clone);
            const cacheKey = `svg:${serialized}:${width}x${height}`;
            if (this.#mediaCache.has(cacheKey)) {
                return this.#mediaCache.get(cacheKey);
            }

            const svgBlob = new Blob([serialized], { type: "image/svg+xml;charset=utf-8" });
            const url = URL.createObjectURL(svgBlob);

            try {
                const media = await this.#rasterizeImg(url, width, height, { isChart: isWideChart });
                this.#mediaCache.set(cacheKey, media);
                return media;
            } finally {
                URL.revokeObjectURL(url);
            }
        } catch {
            return null;
        }
    }

    async #registerFonts(doc) {
        const fontUrl = (typeof nine !== "undefined" ? nine["nine-table"]?.pdfFont : null) || null;
        if (!fontUrl) {
            return { fontFamily: "helvetica", hasBold: true };
        }

        try {
            const base64 = await this.#fetchFontBase64(fontUrl);
            doc.addFileToVFS("NinePdfFont.ttf", base64);
            doc.addFont("NinePdfFont.ttf", "NinePdfFont", "normal");
            doc.setFont("NinePdfFont", "normal");
            return { fontFamily: "NinePdfFont", hasBold: false };
        } catch (e) {
            console.warn("PDF font load failed, fallback to helvetica:", e);
            return { fontFamily: "helvetica", hasBold: true };
        }
    }

    async #fetchFontBase64(url) {
        if (this.#fontCache.has(url)) {
            return this.#fontCache.get(url);
        }
        const res = await fetch(url);
        if (!res.ok) throw new Error(`Font fetch failed: ${res.status}`);
        const buf = await res.arrayBuffer();
        const bytes = new Uint8Array(buf);
        const chunkSize = 0x8000;
        let binary = "";
        for (let i = 0; i < bytes.length; i += chunkSize) {
            binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunkSize));
        }
        const base64 = btoa(binary);
        this.#fontCache.set(url, base64);
        return base64;
    }
}