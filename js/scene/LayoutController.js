/* ==========================================================================
   LAYOUT CONTROLLER — ГЕОМЕТРИЯ СЦЕНЫ, ПЕРЕКРЫТИЯ И ПЕРСПЕКТИВА
   ========================================================================== */
import LegendLayout from "./LegendLayout.js";

export default class LayoutController {
	#spheresEl;
	#legendEl;
	#legendListEl;
	#state;
	#baseItems;
	#layoutMeta;
	#scale;
	#lumen;
	#titleEditor;
	#mobileQuery;

	constructor({
		spheresEl,
		legendEl,
		legendListEl,
		state,
		baseItems = [],
		layoutMeta,
		scale,
		lumen,
		titleEditor,
		mobileQuery,
	}) {
		this.#spheresEl = spheresEl;
		this.#legendEl = legendEl;
		this.#legendListEl = legendListEl;
		this.#state = state;
		this.#baseItems = baseItems;
		this.#layoutMeta = layoutMeta;
		this.#scale = scale;
		this.#lumen = lumen;
		this.#titleEditor = titleEditor;
		this.#mobileQuery = mobileQuery;
	}

	get isBottomCenter() {
		return this.#state?.legendPlace === "end center";
	}

	/* ==========================================================================
	   1. ПЕРЕСЧЁТ РАСКЛАДКИ И АДАПТИВНЫЙ РЕЖИМ
	   ========================================================================== */
	refresh({ syncViewport = false, resetScroll = false } = {}) {
		if (!this.#state || !this.#scale) return;

		this.#syncSpheresHeightVar();

		const wasBottomCenter = this.isBottomCenter;
		if (syncViewport && this.#mobileQuery?.matches && !wasBottomCenter) {
			this.#setLegendPlace("end center");
			this.#resetLegendToOptimal(true);
		} else {
			this.#syncLegendLayout(this.isBottomCenter);
		}

		if (
			this.#state.legendMode === "flex" &&
			this.#legendEl &&
			!this.#legendEl.hidden
		) {
			const snapped = LegendLayout.snapFlexWidth(
				this.#legendEl,
				this.#legendListEl,
				this.#state.legendWidth,
			);
			if (snapped !== this.#state.legendWidth) {
				this.#state.legendWidth = snapped;
				this.#legendEl.style.setProperty("--width", String(snapped));
			}
		}

		if (syncViewport && !this.isBottomCenter && this.isLegendOverflowing()) {
			this.#setLegendPlace("end center");
			this.#resetLegendToOptimal(true);
		}

		this.#syncSpheresHeightVar();
		this.#scale.invalidateMetrics();
		this.applyOverlap();
		this.applyPerspective();

		if (resetScroll) {
			this.resetSpheresScroll();
		}
	}

	isLegendOverflowing() {
		if (!this.#legendEl || this.#legendEl.hidden || !this.#spheresEl) {
			return false;
		}
		if (this.isBottomCenter) return false;

		const vh = document.documentElement.clientHeight || window.innerHeight;
		const bodyStyle = getComputedStyle(document.body);
		const padY =
			(parseFloat(bodyStyle.paddingTop) || 0) +
			(parseFloat(bodyStyle.paddingBottom) || 0);
		const rowGap = parseFloat(bodyStyle.rowGap) || 24;

		const legendH = this.#legendEl.getBoundingClientRect().height;
		const spheresH = this.#spheresEl.getBoundingClientRect().height;
		const freeSlotH = (vh - padY - rowGap * 2 - spheresH) * 0.5;

		return legendH > Math.max(96, freeSlotH);
	}

	#setLegendPlace(place) {
		this.#state.legendPlace = place;
		this.#legendEl?.style.setProperty("--place", place);
	}

	#syncSpheresHeightVar() {
		if (!this.#spheresEl) return;
		const h = this.#spheresEl.getBoundingClientRect().height;
		if (h > 0) {
			document.body.style.setProperty("--spheres-h", `${Math.round(h)}px`);
		}
	}

	#syncLegendLayout(isBottomCenter) {
		if (
			this.#state.legendMode !== "block" ||
			!this.#legendListEl ||
			this.#legendEl?.hidden
		) {
			return;
		}

		const count = this.#legendListEl.children.length;
		const maxSafeCols = LegendLayout.computeMaxSafeCols(
			count,
			isBottomCenter ? 96 : 88,
			this.#layoutMeta.targetLen,
			this.#state.legendZoom,
		);
		const desired = Math.min(
			maxSafeCols,
			Math.max(1, this.#layoutMeta.desiredCols || 1),
		);
		const targetCols = LegendLayout.resolveCols(desired, count);

		if (this.#state.legendCols !== targetCols) {
			this.#state.legendCols = targetCols;
			this.#legendListEl.style.setProperty("--col", String(targetCols));
		}
	}

	#resetLegendToOptimal(isBottomCenter) {
		if (!this.#legendEl || !this.#legendListEl) return;

		const optimal = LegendLayout.compute(this.#baseItems, {
			legendZoom: this.#state.legendZoom,
			isMobile: isBottomCenter,
		});

		this.#state.legendCols = optimal.cols;
		this.#state.legendWidth = optimal.width;
		this.#state.legendMode = optimal.mode;
		this.#layoutMeta.targetLen = optimal.targetLen;
		this.#layoutMeta.desiredCols = optimal.cols;

		this.#legendEl.style.setProperty("--width", String(optimal.width));
		this.#legendListEl.style.setProperty("--col", String(optimal.cols));
		this.#legendListEl.style.setProperty("--mode", optimal.mode);
	}

	setLegendPlace(place) {
		if (!this.#state || !this.#legendEl) return;

		const prevPlace = this.#state.legendPlace;
		this.#setLegendPlace(place);

		if (place === "end center" && this.#state.legendMode === "block") {
			this.#state.legendWidth = 96;
			this.#legendEl.style.setProperty("--width", "96");
		} else if (
			prevPlace === "end center" &&
			this.#state.legendMode === "block"
		) {
			this.#state.legendWidth = 88;
			this.#legendEl.style.setProperty("--width", "88");
		}

		this.refresh();
	}

	canPlaceGhostInSlot(ghostEl, place) {
		if (!ghostEl || !this.#spheresEl) return true;
		if (place === "end center") return true;
		if (this.#mobileQuery?.matches) return false;

		const vh = document.documentElement.clientHeight || window.innerHeight;
		const bodyStyle = getComputedStyle(document.body);
		const padY =
			(parseFloat(bodyStyle.paddingTop) || 0) +
			(parseFloat(bodyStyle.paddingBottom) || 0);
		const rowGap = parseFloat(bodyStyle.rowGap) || 24;

		const ghostH = ghostEl.getBoundingClientRect().height;
		const spheresH = this.#spheresEl.getBoundingClientRect().height;
		const freeSlotH = (vh - padY - rowGap * 2 - spheresH) * 0.5;

		return ghostH <= Math.max(96, freeSlotH);
	}

	/* ==========================================================================
	   2. ПЕРЕКРЫТИЯ, ПЕРСПЕКТИВА И СКРОЛЛ СФЕР
	   ========================================================================== */
	applyOverlap(desired = this.#state?.overlapRatio) {
		if (!this.#scale || !this.#state) return desired;

		const isWide = Boolean(this.#state.wide || this.#mobileQuery?.matches);
		document.body.toggleAttribute("data-wide", isWide);

		return this.#scale.applyOverlap(desired, { wide: isWide });
	}

	applyPerspective(angle = this.#state?.perspectiveAngle ?? 0) {
		if (!this.#scale || !this.#state) return;

		const resolved = this.#mobileQuery?.matches ? 0 : angle;
		this.#scale.applyPerspective(resolved);
		this.#lumen?.refresh();
	}

	resetSpheresScroll() {
		const container = this.#spheresEl;
		if (!container) return;

		requestAnimationFrame(() => {
			container.scrollLeft = 0;
		});
	}

	/* ==========================================================================
	   3. ВИДИМОСТЬ И ЗАГОЛОВОК ЛЕГЕНДЫ
	   ========================================================================== */
	toggleLegend() {
		if (!this.#legendEl) return;
		this.#legendEl.hidden = !this.#legendEl.hidden;
		if (!this.#legendEl.hidden) {
			this.refresh({ syncViewport: true });
		} else {
			this.#lumen?.refresh();
		}
	}

	startTitleEdit(defaultTitle, onSaved) {
		if (!this.#legendEl || !this.#state) return;

		this.#legendEl.hidden = false;
		this.#titleEditor?.start(
			this.#legendEl,
			this.#state.title ?? "",
			(applied, saved) => {
				this.#state.title = applied;
				document.title = applied || defaultTitle;
				this.refresh({ syncViewport: true });
				if (saved) {
					onSaved?.(applied);
				}
			},
		);
	}
}
