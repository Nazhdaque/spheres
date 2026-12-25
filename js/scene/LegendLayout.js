/* ==========================================================================
   LEGEND LAYOUT — РАСЧЁТ АДАПТИВНОЙ СЕТКИ И ГРАНИЦ ПЛАШКИ ЛЕГЕНДЫ
   ========================================================================== */
import { SETTING_RANGES } from "../settings.js";

export default class LegendLayout {
	/* --- 1.1. Конфигурация типографических метрик и порогов --- */
	static #CONFIG = Object.freeze({
		baseFontSizePx: 13.6,
		charWidthEm: 0.58,
		markerAndGapEm: 1.85,
		colGapEm: 2,
		chromeEm: 2.66,
		minColWidthPx: 115,
		maxColWidthPx: 235,
		minWidthVw: SETTING_RANGES.legendWidth.min,
		desktopMaxWidthVw: SETTING_RANGES.legendWidth.max,
		mobileMaxWidthVw: 96,
		flexCharThreshold: 14,
		flexMaxItems: 8,
		maxCols: SETTING_RANGES.legendCols.max,
		defaultViewportPx: 1440,
	});

	/* ==========================================================================
	   1. АНАЛИЗ ТЕКСТА И МЕТРИК КОЛОНОК
	   ========================================================================== */
	static #metrics(zoom = 1) {
		const { baseFontSizePx, colGapEm, chromeEm, defaultViewportPx } =
			this.#CONFIG;
		const pxPerEm = baseFontSizePx * zoom;
		return {
			pxPerEm,
			gapPx: colGapEm * pxPerEm,
			chromePx: chromeEm * pxPerEm,
			vwPx: document.documentElement.clientWidth || defaultViewportPx,
		};
	}

	static analyzeItems(items) {
		if (!items.length) return { targetLen: 12, maxWordLen: 8 };

		let totalLen = 0;
		let maxTwoWordLen = 0;
		let maxWordLen = 8;

		for (const item of items) {
			const text = (item.legend ?? "").trim();
			totalLen += text.length;

			const words = text.split(/\s+/);
			for (const w of words) {
				const cleanLen = w.replace(/[^a-zA-Zа-яА-ЯёЁ0-9-]/g, "").length;
				if (cleanLen > maxWordLen) maxWordLen = cleanLen;
			}

			const significantWords = words.filter(
				word => word.replace(/[^a-zA-Zа-яА-ЯёЁ0-9]/g, "").length > 3,
			);

			if (significantWords.length <= 2 && text.length > maxTwoWordLen) {
				maxTwoWordLen = text.length;
			}
		}

		const avgLen = totalLen / items.length;
		return {
			targetLen: Math.max(avgLen, maxTwoWordLen),
			maxWordLen,
		};
	}

	static getMinColWidth(targetLen, zoom = 1) {
		const { charWidthEm, markerAndGapEm, minColWidthPx, maxColWidthPx } =
			this.#CONFIG;
		const { pxPerEm } = this.#metrics(zoom);
		const idealPx = (targetLen * charWidthEm + markerAndGapEm) * pxPerEm;
		return Math.min(
			maxColWidthPx * zoom,
			Math.max(minColWidthPx * zoom, idealPx),
		);
	}

	/* ==========================================================================
	   2. ВЫЧИСЛЕНИЕ ЧИСЛА КОЛОНОК И ШИРИНЫ КОНТЕЙНЕРА
	   ========================================================================== */
	static computeWidthForCols(cols, targetLen, zoom = 1) {
		const { minWidthVw, desktopMaxWidthVw } = this.#CONFIG;
		const { gapPx, chromePx, vwPx } = this.#metrics(zoom);
		const colPx = this.getMinColWidth(targetLen, zoom);
		const totalPx = colPx * cols + Math.max(0, cols - 1) * gapPx + chromePx;

		const widthVw = Math.ceil((totalPx / vwPx) * 100);
		return Math.min(desktopMaxWidthVw, Math.max(minWidthVw, widthVw));
	}

	static computeMaxSafeCols(count, widthVw, targetLen, zoom = 1) {
		const { maxCols } = this.#CONFIG;
		const { gapPx, chromePx, vwPx } = this.#metrics(zoom);
		const availPx = (widthVw / 100) * vwPx - chromePx;
		const minColPx = this.getMinColWidth(targetLen, zoom);

		const maxByWidth = Math.floor((availPx + gapPx) / (minColPx + gapPx));
		return Math.min(count, maxCols, Math.max(1, maxByWidth));
	}

	static resolveCols(desiredCols, count) {
		if (count <= 1 || desiredCols <= 1) return 1;

		let cols = Math.min(desiredCols, count);
		while (cols > 1) {
			const rows = Math.ceil(count / cols);
			const lastColItems = count - rows * (cols - 1);
			if (rows >= 2 && lastColItems >= Math.ceil(rows / 2)) {
				return cols;
			}
			cols--;
		}
		return 1;
	}

	static resolveNonEmptyCols(desiredCols, count) {
		if (count <= 1 || desiredCols <= 1) return 1;

		let cols = Math.min(desiredCols, count);
		while (cols > 1) {
			const rows = Math.ceil(count / cols);
			const lastColItems = count - rows * (cols - 1);
			if (lastColItems > 0) return cols;
			cols--;
		}
		return 1;
	}

	/* ==========================================================================
	   3. ОСНОВНОЙ РАСЧЁТ РАСКЛАДКИ И АДАПТИВНАЯ ПЕРЕСТРОЙКА
	   ========================================================================== */
	static compute(items, opts = {}) {
		const count = items.length;
		const zoom = opts.legendZoom ?? 1;
		const { targetLen: avgLen, maxWordLen } = this.analyzeItems(items);

		const {
			flexCharThreshold,
			flexMaxItems,
			desktopMaxWidthVw,
			mobileMaxWidthVw,
		} = this.#CONFIG;
		const isShort = avgLen <= flexCharThreshold && count <= flexMaxItems;
		const mode = opts.legendMode ?? (isShort ? "flex" : "block");

		if (mode === "flex") {
			return {
				cols: 1,
				width: opts.legendWidth ?? mobileMaxWidthVw,
				mode: "flex",
				avgLen,
				maxWordLen,
			};
		}

		let preferredCols = 1;
		if (count >= 16) preferredCols = 4;
		else if (count >= 9) preferredCols = 3;
		else if (count >= 4) preferredCols = 2;

		const maxAllowed = this.computeMaxSafeCols(
			count,
			desktopMaxWidthVw,
			avgLen,
			zoom,
		);
		const rawCols = opts.legendCols ?? Math.min(maxAllowed, preferredCols);
		const cols = this.resolveCols(rawCols, count);
		const width =
			opts.legendWidth ?? this.computeWidthForCols(cols, avgLen, zoom);

		return { cols, width, mode: "block", avgLen, maxWordLen };
	}

	static computeResponsiveCols({
		count,
		desiredCols,
		widthVw,
		avgLen,
		zoom = 1,
		isMobile = false,
		userPinnedCols = false,
	}) {
		if (count <= 1) return 1;

		const effectiveWidth = isMobile ? this.#CONFIG.mobileMaxWidthVw : widthVw;
		const maxCols = this.computeMaxSafeCols(
			count,
			effectiveWidth,
			avgLen,
			zoom,
		);
		const target = Math.min(maxCols, Math.max(1, desiredCols));

		return userPinnedCols ? target : this.resolveCols(target, count);
	}

	/* ==========================================================================
	   4. ПОШАГОВАЯ ШИРИНА В РЕЖИМЕ СТРОКИ И ПОДГОНКА ГРАНИЦ DOM
	   ========================================================================== */
	static computeNextWidth(legendWrapper, legendList, currentWidthVw, dir) {
		if (!legendWrapper || !legendList) return currentWidthVw;

		const items = Array.from(legendList.children);
		if (items.length <= 1) return currentWidthVw;

		const isMobile = document.body.hasAttribute("data-mobile");
		const maxVw = isMobile
			? this.#CONFIG.mobileMaxWidthVw
			: this.#CONFIG.desktopMaxWidthVw;
		const minVw = this.#CONFIG.minWidthVw;
		const vwPx =
			document.documentElement.clientWidth || this.#CONFIG.defaultViewportPx;

		const style = getComputedStyle(legendWrapper);
		const zoom = parseFloat(style.zoom) || 1;
		const chromeX =
			(parseFloat(style.paddingLeft) || 0) +
			(parseFloat(style.paddingRight) || 0);
		const listStyle = getComputedStyle(legendList);
		const colGapPx = parseFloat(listStyle.columnGap) || 0;

		const listLeft = legendList.getBoundingClientRect().left;
		let maxRight = listLeft;
		let maxItemWidth = 0;

		for (const el of items) {
			const r = el.getBoundingClientRect();
			if (r.right > maxRight) maxRight = r.right;
			if (r.width > maxItemWidth) maxItemWidth = r.width;
		}

		const currentContentPx = (maxRight - listLeft) / zoom;

		if (dir > 0) {
			const firstBottom = items[0].getBoundingClientRect().bottom;
			const wrappedItem = items.find(
				el => el.getBoundingClientRect().top > firstBottom - 2,
			);
			if (!wrappedItem) return currentWidthVw;

			const neededContentPx =
				currentContentPx +
				colGapPx +
				wrappedItem.getBoundingClientRect().width / zoom;
			const targetVw = Math.ceil(
				(((neededContentPx + chromeX) * zoom) / vwPx) * 100,
			);
			return Math.min(maxVw, Math.max(currentWidthVw + 1, targetVw));
		}

		const minContentPx = maxItemWidth / zoom;
		if (currentContentPx <= minContentPx + 2) return currentWidthVw;

		const targetContentPx = Math.max(minContentPx, currentContentPx - 6);
		const targetVw = Math.floor(
			(((targetContentPx + chromeX) * zoom) / vwPx) * 100,
		);
		return Math.max(minVw, Math.min(currentWidthVw - 1, targetVw));
	}

	static fitBounds(legendWrapper) {
		if (!legendWrapper) return;
		legendWrapper.style.width = "";

		const list = legendWrapper.querySelector("ul");
		if (!list) return;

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
