import ColorConverter from "./ColorConverter.js";

export default class DomRenderer {
	static #COMPACT_UNITS = Object.freeze([
		{ threshold: 1e12, suffix: "T" },
		{ threshold: 1e9, suffix: "B" },
		{ threshold: 1e6, suffix: "M" },
		{ threshold: 1e3, suffix: "k" },
	]);

	static #LAYOUT = Object.freeze({
		minViewportPx: 320,
		defaultViewportPx: 1440,
		charWidthPx: 7.5,
		markerPaddingPx: 52,
		innerGutterPx: 44,
		minColWidthPx: 105,
		maxColWidthPx: 220,
		minAutoWidthVw: 20,
		maxAutoWidthVw: 64,
		minFlexWidthVw: 48,
		maxFlexWidthVw: 68,
		shortLabelLimit: 11,
		flexItemThreshold: 14,
		unitWeight: 0.75,
	});

	static #getViewportWidth() {
		return Math.max(
			this.#LAYOUT.minViewportPx,
			document.documentElement.clientWidth || this.#LAYOUT.defaultViewportPx,
		);
	}

	static getMinColWidth(avgLen = 16) {
		const L = this.#LAYOUT;
		return Math.max(
			L.minColWidthPx,
			Math.min(
				L.maxColWidthPx,
				Math.round(avgLen * L.charWidthPx + L.markerPaddingPx),
			),
		);
	}

	static computeWidthForCols(cols, avgLen = 16) {
		const L = this.#LAYOUT;
		const vwPx = this.#getViewportWidth();
		const colPx = this.getMinColWidth(avgLen);
		const rawVw = Math.ceil(
			((colPx * cols + L.innerGutterPx + 12) / vwPx) * 100,
		);
		return Math.min(L.maxAutoWidthVw, Math.max(L.minAutoWidthVw, rawVw));
	}

	static resolveCols(desiredCols, itemCount) {
		if (!itemCount || itemCount <= 1) return 1;
		const clamped = Math.min(itemCount, Math.max(1, Math.round(desiredCols)));
		const rows = Math.ceil(itemCount / clamped);
		return Math.ceil(itemCount / rows);
	}

	static computeLegendLayout(items, opts = {}) {
		const count = items.length;
		if (!count) {
			return { cols: 1, width: 25, mode: "block", maxSafeCols: 1, avgLen: 10 };
		}

		const L = this.#LAYOUT;
		const totalLen = items.reduce(
			(sum, item) =>
				sum + Math.min(34, Math.max(4, (item.legend ?? "").length)),
			0,
		);
		const avgLen = totalLen / count;
		const isShortLabels = avgLen <= L.shortLabelLimit;

		const autoMode = count > L.flexItemThreshold ? "flex" : "block";
		const mode = opts.legendMode ?? autoMode;

		let autoCols = 1;
		if (count <= 5) {
			autoCols = 1;
		} else if (count <= 12) {
			autoCols = isShortLabels ? 3 : 2;
		} else {
			autoCols = isShortLabels ? 4 : 3;
		}

		const cols = this.resolveCols(opts.legendCols ?? autoCols, count);

		const autoWidth =
			mode === "flex"
				? Math.min(
						L.maxFlexWidthVw,
						Math.max(L.minFlexWidthVw, Math.round(42 + count * 1.1)),
					)
				: this.computeWidthForCols(cols, avgLen);

		const width = opts.legendWidth ?? autoWidth;
		const maxSafeCols = this.computeMaxSafeCols(count, width, avgLen);

		return { cols, width, mode, maxSafeCols, avgLen };
	}

	static computeMaxSafeCols(count, widthVw, avgLen = 16) {
		if (count <= 1) return 1;
		const L = this.#LAYOUT;
		const vwPx = this.#getViewportWidth();
		const availablePx = (widthVw / 100) * vwPx - L.innerGutterPx;
		const minColPx = this.getMinColWidth(avgLen);
		const byWidth = Math.max(1, Math.floor(availablePx / minColPx));
		return Math.min(count, Math.max(1, byWidth));
	}

	static computeMaxSafeCols(count, widthVw, avgLen = 16) {
		if (count <= 1) return 1;
		const L = this.#LAYOUT;
		const vwPx = this.#getViewportWidth();
		const availablePx = (widthVw / 100) * vwPx - L.innerGutterPx;
		const minColPx = Math.max(
			L.minColWidthPx,
			Math.min(L.maxColWidthPx, avgLen * L.charFactorNarrow + 48),
		);
		const byWidth = Math.max(1, Math.floor(availablePx / minColPx));
		return Math.min(count, Math.max(1, byWidth));
	}

	static formatNumber(value, compact = true) {
		const abs = Math.abs(value);

		if (compact && abs >= 1000) {
			for (const { threshold, suffix } of this.#COMPACT_UNITS) {
				if (abs >= threshold) {
					const scaled = value / threshold;
					const decimals = Math.abs(scaled) >= 100 ? 0 : 1;
					const formatted = Number(scaled.toFixed(decimals))
						.toString()
						.replace(".", ",");
					return `${formatted}${suffix}`;
				}
			}
		}

		return value.toString().replace(".", ",");
	}

	static renderSphereContent(sphereLi, item, compact = true) {
		if (item.hasUnit) {
			const mainPart = `${item.prefix}${this.formatNumber(item.baseValue, false)}`;

			if (item.multilineUnit) {
				const unitSpan = document.createElement("span");
				unitSpan.className = "sphere__unit";
				unitSpan.textContent = item.suffix;
				sphereLi.append(document.createTextNode(mainPart), unitSpan);

				const maxLineLen = Math.max(
					mainPart.length,
					item.suffix.length * this.#LAYOUT.unitWeight,
				);
				sphereLi.style.setProperty(
					"--label-len",
					String(Math.ceil(maxLineLen)),
				);
				return mainPart;
			}

			const fullText = `${mainPart}${item.suffix}`;
			sphereLi.textContent = fullText;
			sphereLi.style.setProperty("--label-len", String(fullText.length));
			return fullText;
		}

		const numText = `${item.prefix}${this.formatNumber(item.value, compact)}`;
		sphereLi.textContent = numText;
		sphereLi.style.setProperty("--label-len", String(numText.length));
		return numText;
	}

	static setLegendTitle(legendWrapper, rawTitle) {
		if (!legendWrapper) return "";
		const title = (rawTitle ?? "").trim();
		let titleEl = legendWrapper.querySelector("h1");

		if (!title) {
			titleEl?.remove();
			return "";
		}

		if (!titleEl) {
			titleEl = document.createElement("h1");
			legendWrapper.prepend(titleEl);
		}

		titleEl.textContent = title;
		return title;
	}

	static render(data, targetContainer, opts = {}) {
		targetContainer.innerHTML = "";

		const title = (opts.title ?? "").trim();
		const isReverse = Boolean(opts.reverse);
		const scaleMode = opts.scale ?? "area";
		const layerOrder = Boolean(opts.layerOrder);
		const isCompact = opts.compact !== false;

		const layout = this.computeLegendLayout(data.items, opts);
		const fragment = document.createDocumentFragment();

		const legendWrapper = document.createElement("header");
		legendWrapper.className = "legend";
		legendWrapper.style.setProperty("--width", String(layout.width));
		if (opts.legendPlace) {
			legendWrapper.style.setProperty("--place", opts.legendPlace);
		}
		if (opts.legendZoom !== undefined) {
			legendWrapper.style.setProperty("--zoom", String(opts.legendZoom));
		}

		if (title) {
			this.setLegendTitle(legendWrapper, title);
		}

		const legendList = document.createElement("ul");
		legendList.className = "legend__list";
		legendList.style.setProperty("--col", String(layout.cols));
		legendList.style.setProperty("--mode", layout.mode);

		const spheresList = document.createElement("ul");
		spheresList.className = "spheres";
		spheresList.dataset.scale = scaleMode;
		spheresList.style.setProperty("--is-reverse", isReverse ? "1" : "0");
		spheresList.style.setProperty("--layer-order", layerOrder ? "1" : "0");
		if (opts.overlapRatio !== undefined) {
			spheresList.style.setProperty(
				"--overlap-ratio",
				String(opts.overlapRatio),
			);
		}

		for (const item of data.items) {
			const { l, c, h } = ColorConverter.hexToOklch(item.color);
			const colorString = `oklch(${l} ${c} ${h})`;

			const legendLi = document.createElement("li");
			legendLi.style.setProperty("--c-main", colorString);
			legendLi.textContent = item.legend;

			if (isReverse) {
				legendList.insertBefore(legendLi, legendList.firstChild);
			} else {
				legendList.appendChild(legendLi);
			}

			const sphereLi = document.createElement("li");
			sphereLi.style.setProperty("--value", item.value);
			sphereLi.style.setProperty("--c-main", colorString);

			const renderedText = this.renderSphereContent(sphereLi, item, isCompact);
			if (item.rawText && item.rawText !== renderedText) {
				sphereLi.title = item.rawText;
			}
			spheresList.appendChild(sphereLi);
		}

		legendWrapper.appendChild(legendList);
		fragment.appendChild(legendWrapper);
		fragment.appendChild(spheresList);
		targetContainer.appendChild(fragment);

		return {
			legendWrapper,
			legendList,
			spheresContainer: spheresList,
			legendItems: legendList.children,
			legendLayout: layout,
			title,
		};
	}

	static reverseLegend(legendList) {
		if (!legendList) return;
		const items = Array.from(legendList.children).reverse();
		legendList.append(...items);
	}

	static fitLegendBounds(legendWrapper) {
		const list = legendWrapper?.querySelector("ul");
		if (!list) return;

		legendWrapper.style.removeProperty("width");

		if (
			getComputedStyle(list).display !== "flex" ||
			list.children.length === 0
		) {
			return;
		}

		const style = getComputedStyle(legendWrapper);
		const zoom = parseFloat(style.zoom) || 1;
		const chromeX = [
			style.paddingLeft,
			style.paddingRight,
			style.borderLeftWidth,
			style.borderRightWidth,
		].reduce((sum, val) => sum + (parseFloat(val) || 0), 0);

		const listLeft = list.getBoundingClientRect().left;
		let maxRight = listLeft;

		for (const el of list.children) {
			const { right } = el.getBoundingClientRect();
			if (right > maxRight) maxRight = right;
		}

		const contentWidth = (maxRight - listLeft) / zoom;
		if (contentWidth > 0) {
			legendWrapper.style.width = `${Math.ceil(contentWidth + chromeX)}px`;
		}
	}
}
