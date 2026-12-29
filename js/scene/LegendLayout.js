/* ==========================================================================
   LEGEND LAYOUT — АВТОПОДБОР РЕЖИМА, КОЛОНОК И ПОШАГОВОЙ ШИРИНЫ СТРОКИ
   ========================================================================== */
export default class LegendLayout {
	static #CONFIG = Object.freeze({
		minColumnPx: 145,
		maxCols: 8,
		defaultViewportPx: 1440,
		flexCharCap: 200,
		flexItemsCap: 8,
		desktopMaxWidthVw: 88,
		mobileMaxWidthVw: 96,
		minWidthVw: 14,
		wrapThresholdChars: 26,
		charWidthEm: 0.58,
		itemChromeEm: 2.2,
		containerChromeEm: 2.7,
		columnGapEm: 2.0,
		baseFontPx: 13.6,
	});

	static compute(items, { legendZoom = 1, isMobile = false } = {}) {
		const count = items.length;
		const maxVw = this.#maxWidthVw(isMobile);
		if (count <= 0) {
			return { cols: 1, width: maxVw, mode: "flex", targetLen: 14 };
		}

		const { totalChars, maxWordLen, targetLen } = this.#analyzeItems(items);
		const isShortList =
			count <= this.#CONFIG.flexItemsCap &&
			totalChars <= this.#CONFIG.flexCharCap &&
			maxWordLen <= 22;

		if (isShortList) {
			return { cols: 1, width: maxVw, mode: "flex", targetLen: 14 };
		}

		const maxSafeCols = this.computeMaxSafeCols(
			count,
			maxVw,
			targetLen,
			legendZoom,
		);
		const idealCols = Math.min(maxSafeCols, Math.ceil(Math.sqrt(count)));
		const cols = this.resolveCols(idealCols, count, { balanced: true });

		return { cols, width: maxVw, mode: "block", targetLen };
	}

	static resolveCols(desiredCols, itemCount, { balanced = false } = {}) {
		let cols = Math.min(itemCount, Math.max(1, Math.round(desiredCols)));
		while (cols > 1) {
			const rows = Math.ceil(itemCount / cols);
			const lastColItems = itemCount - rows * (cols - 1);
			const minRequired = balanced && rows >= 4 ? 2 : 1;
			if (lastColItems >= minRequired) break;
			cols--;
		}
		return cols;
	}

	static computeMaxSafeCols(
		itemCount,
		widthVw,
		targetLen = 18,
		legendZoom = 1,
	) {
		if (itemCount <= 1) return 1;

		const { vwPx, colPx, gapPx, chromePx } = this.#getColumnMetrics(
			targetLen,
			legendZoom,
		);
		const availPx = (vwPx * widthVw) / 100;
		const byWidth = Math.floor(
			Math.max(0, availPx - chromePx + gapPx) / (colPx + gapPx),
		);

		return Math.max(1, Math.min(this.#CONFIG.maxCols, itemCount, byWidth));
	}

	static computeNextFlexWidth(legendWrapper, legendList, dir) {
		const box = this.#measureFlexBox(legendWrapper, legendList);
		if (!box) return null;

		const { items, currentContentPx, colGapPx, chromeX, vwPx, minVw, maxVw } =
			box;

		if (dir > 0) {
			const firstBottom = items[0].getBoundingClientRect().bottom;
			const wrapped = items.find(
				el => el.getBoundingClientRect().top > firstBottom - 2,
			);
			if (!wrapped) return null;

			const neededPx =
				currentContentPx +
				colGapPx +
				wrapped.getBoundingClientRect().width / box.zoom;
			return this.#clampVw(
				Math.ceil(((neededPx + chromeX) / vwPx) * 100),
				minVw,
				maxVw,
			);
		}

		const rightmost = items.reduce((acc, el) =>
			el.getBoundingClientRect().right >= acc.getBoundingClientRect().right - 1
				? el
				: acc,
		);
		const rowTop = rightmost.getBoundingClientRect().top;
		const rowCount = items.filter(
			el => Math.abs(el.getBoundingClientRect().top - rowTop) <= 4,
		).length;

		if (rowCount <= 1) return null;

		const targetPx =
			currentContentPx -
			rightmost.getBoundingClientRect().width / box.zoom -
			colGapPx * 0.5;
		return this.#clampVw(
			Math.floor(((targetPx + chromeX) / vwPx) * 100),
			minVw,
			maxVw,
		);
	}

	static snapFlexWidth(legendWrapper, legendList, currentWidthVw) {
		const box = this.#measureFlexBox(legendWrapper, legendList);
		if (!box) return currentWidthVw;

		const { currentContentPx, chromeX, vwPx, minVw, maxVw } = box;
		if (currentContentPx <= 0) return currentWidthVw;

		const snappedVw = this.#clampVw(
			Math.ceil(((currentContentPx + chromeX + 4) / vwPx) * 100),
			minVw,
			maxVw,
		);

		return snappedVw < currentWidthVw - 1 ? snappedVw : currentWidthVw;
	}

	/* --- Приватные хелперы --- */
	static #analyzeItems(items) {
		let totalChars = 0;
		let maxWordLen = 0;
		const lengths = [];

		for (const item of items) {
			const text = String(item.legend ?? "").trim();
			totalChars += text.length;
			lengths.push(text.length);
			for (const word of text.split(/\s+/)) {
				if (word.length > maxWordLen) maxWordLen = word.length;
			}
		}

		lengths.sort((a, b) => a - b);
		const p85 =
			lengths[Math.min(items.length - 1, Math.floor(items.length * 0.85))];
		const targetLen = Math.max(
			8,
			maxWordLen,
			Math.min(this.#CONFIG.wrapThresholdChars, p85),
		);

		return { totalChars, maxWordLen, targetLen };
	}

	static #getColumnMetrics(targetLen, legendZoom) {
		const vwPx =
			document.documentElement.clientWidth || this.#CONFIG.defaultViewportPx;
		const fontPx = this.#CONFIG.baseFontPx * (legendZoom || 1);
		const clampedLen = Math.min(
			this.#CONFIG.wrapThresholdChars,
			Math.max(6, targetLen),
		);
		const textWidthEm = clampedLen * this.#CONFIG.charWidthEm;

		return {
			vwPx,
			colPx: Math.max(
				this.#CONFIG.minColumnPx,
				(textWidthEm + this.#CONFIG.itemChromeEm) * fontPx,
			),
			gapPx: this.#CONFIG.columnGapEm * fontPx,
			chromePx: this.#CONFIG.containerChromeEm * fontPx,
		};
	}

	static #measureFlexBox(legendWrapper, legendList) {
		if (!legendWrapper || !legendList) return null;

		const items = Array.from(legendList.children);
		if (items.length <= 1) return null;

		const isCenter =
			legendWrapper.style.getPropertyValue("--place").trim() === "end center";
		const style = getComputedStyle(legendWrapper);
		const zoom = parseFloat(style.zoom) || 1;
		const chromeX =
			(parseFloat(style.paddingLeft) || 0) +
			(parseFloat(style.paddingRight) || 0);
		const colGapPx = parseFloat(getComputedStyle(legendList).columnGap) || 0;

		const listLeft = legendList.getBoundingClientRect().left;
		const maxRight = items.reduce(
			(max, el) => Math.max(max, el.getBoundingClientRect().right),
			listLeft,
		);

		return {
			items,
			zoom,
			chromeX,
			colGapPx,
			currentContentPx: (maxRight - listLeft) / zoom,
			vwPx:
				document.documentElement.clientWidth || this.#CONFIG.defaultViewportPx,
			minVw: this.#CONFIG.minWidthVw,
			maxVw: this.#maxWidthVw(isCenter),
		};
	}

	static #maxWidthVw(isMobile) {
		return isMobile
			? this.#CONFIG.mobileMaxWidthVw
			: this.#CONFIG.desktopMaxWidthVw;
	}

	static #clampVw(val, min, max) {
		return Math.max(min, Math.min(max, val));
	}
}
