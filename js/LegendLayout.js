export default class LegendLayout {
	static #CONFIG = Object.freeze({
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
	});

	static #getViewportWidth() {
		return Math.max(
			this.#CONFIG.minViewportPx,
			document.documentElement.clientWidth || this.#CONFIG.defaultViewportPx,
		);
	}

	static getMinColWidth(avgLen = 16, zoom = 1) {
		const C = this.#CONFIG;
		const base = Math.max(
			C.minColWidthPx,
			Math.min(
				C.maxColWidthPx,
				Math.round(avgLen * C.charWidthPx + C.markerPaddingPx),
			),
		);
		return Math.round(base * zoom);
	}

	static computeWidthForCols(cols, avgLen = 16, zoom = 1) {
		const C = this.#CONFIG;
		const vwPx = this.#getViewportWidth();
		const colPx = this.getMinColWidth(avgLen, zoom);
		const rawVw = Math.ceil(
			((colPx * cols + C.innerGutterPx + 12) / vwPx) * 100,
		);
		return Math.min(C.maxAutoWidthVw, Math.max(C.minAutoWidthVw, rawVw));
	}

	static resolveCols(desiredCols, itemCount) {
		if (!itemCount || itemCount <= 1) return 1;
		const clamped = Math.min(itemCount, Math.max(1, Math.round(desiredCols)));
		const rows = Math.ceil(itemCount / clamped);
		return Math.ceil(itemCount / rows);
	}

	static computeMaxSafeCols(count, widthVw, avgLen = 16, zoom = 1) {
		if (count <= 1) return 1;
		const C = this.#CONFIG;
		const vwPx = this.#getViewportWidth();
		const availablePx = (widthVw / 100) * vwPx - C.innerGutterPx;
		const minColPx = this.getMinColWidth(avgLen, zoom);
		const byWidth = Math.max(1, Math.floor(availablePx / minColPx));
		return Math.min(count, Math.max(1, byWidth));
	}

	static computeResponsiveCols({
		count,
		desiredCols,
		widthVw,
		avgLen = 16,
		zoom = 1,
		isMobile = false,
		userPinnedCols = false,
	}) {
		if (!count || count <= 1) return 1;

		const effectiveWidth = isMobile ? 96 : widthVw;
		const maxSafe = this.computeMaxSafeCols(
			count,
			effectiveWidth,
			avgLen,
			zoom,
		);

		const target =
			isMobile && !userPinnedCols
				? Math.max(desiredCols, Math.min(4, maxSafe))
				: desiredCols;

		return this.resolveCols(Math.min(target, maxSafe), count);
	}

	static compute(items, opts = {}) {
		const count = items.length;
		if (!count) {
			return { cols: 1, width: 25, mode: "block", maxSafeCols: 1, avgLen: 10 };
		}

		const C = this.#CONFIG;
		const zoom = opts.legendZoom ?? 1;
		const totalLen = items.reduce(
			(sum, item) =>
				sum + Math.min(34, Math.max(4, (item.legend ?? "").length)),
			0,
		);
		const avgLen = totalLen / count;
		const isShortLabels = avgLen <= C.shortLabelLimit;

		const autoMode = count > C.flexItemThreshold ? "flex" : "block";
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
						C.maxFlexWidthVw,
						Math.max(C.minFlexWidthVw, Math.round(42 + count * 1.1)),
					)
				: this.computeWidthForCols(cols, avgLen, zoom);

		const width = opts.legendWidth ?? autoWidth;
		const maxSafeCols = this.computeMaxSafeCols(count, width, avgLen, zoom);

		return { cols, width, mode, maxSafeCols, avgLen };
	}

	static fitBounds(legendWrapper) {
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
