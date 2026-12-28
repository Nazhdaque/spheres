/* ==========================================================================
   LAYOUT CONTROLLER — ГЕОМЕТРИЯ СЦЕНЫ, КОЛЛИЗИИ, ПЕРЕКРЫТИЯ И ПЕРСПЕКТИВА
   ========================================================================== */
import LegendLayout from "./LegendLayout.js";

export default class LayoutController {
	#spheresEl;
	#legendEl;
	#legendListEl;
	#state;
	#layoutMeta;
	#scale;
	#lumen;
	#titleEditor;
	#mobileQuery;
	#mobilePinned = false;

	constructor({
		spheresEl,
		legendEl,
		legendListEl,
		state,
		layoutMeta,
		scale,
		lumen,
		titleEditor,
		mobileQuery,
		mobilePinned = false,
	}) {
		this.#spheresEl = spheresEl;
		this.#legendEl = legendEl;
		this.#legendListEl = legendListEl;
		this.#state = state;
		this.#layoutMeta = layoutMeta;
		this.#scale = scale;
		this.#lumen = lumen;
		this.#titleEditor = titleEditor;
		this.#mobileQuery = mobileQuery;
		this.#mobilePinned = mobilePinned;
	}

	get mobilePinned() {
		return this.#mobilePinned;
	}

	set mobilePinned(val) {
		this.#mobilePinned = Boolean(val);
	}

	/* ==========================================================================
	   1. ПЕРЕСЧЁТ РАСКЛАДКИ И ДЕТЕКТОР КОЛЛИЗИЙ
	   ========================================================================== */
	refresh({ checkCollision = false, resetScroll = false } = {}) {
		if (!this.#state || !this.#scale) return;

		if (checkCollision) {
			const mustUseMobile = this.shouldUseMobile();
			if (mustUseMobile) {
				this.#state.mobile = true;
				this.#mobilePinned = false;
			} else if (!this.#mobilePinned) {
				this.#state.mobile = false;
			}
		}

		const isMobile = Boolean(this.#state.mobile);
		document.body.toggleAttribute("data-mobile", isMobile);

		if (
			this.#state.legendMode === "block" &&
			this.#legendListEl &&
			!this.#legendEl?.hidden
		) {
			const count = this.#legendListEl.children.length;
			const targetCols = isMobile
				? LegendLayout.computeResponsiveCols({
						count,
						desiredCols: this.#layoutMeta.desiredCols,
						widthVw: this.#state.legendWidth,
						avgLen: this.#layoutMeta.avgLen,
						zoom: this.#state.legendZoom,
						isMobile: true,
						userPinnedCols: this.#layoutMeta.userPinnedCols,
					})
				: this.#layoutMeta.desiredCols;

			if (this.#state.legendCols !== targetCols) {
				this.#state.legendCols = targetCols;
				this.#legendListEl.style.setProperty("--col", String(targetCols));
			}

			if (!isMobile) {
				const minWidth = LegendLayout.computeWidthForCols(
					targetCols,
					Math.max(this.#layoutMeta.avgLen, this.#layoutMeta.maxWordLen),
					this.#state.legendZoom,
				);
				if (this.#state.legendWidth < minWidth) {
					this.#state.legendWidth = minWidth;
					this.#legendEl.style.setProperty("--width", String(minWidth));
				}
			}
		}

		if (!this.#legendEl?.hidden) {
			LegendLayout.fitBounds(this.#legendEl);
		}
		this.#scale.invalidateMetrics();
		this.applyOverlap();
		this.applyPerspective();

		if (resetScroll) {
			this.resetSpheresScroll();
		}
	}

	shouldUseMobile() {
		if (this.#mobileQuery?.matches) return true;
		if (!this.#legendEl || !this.#spheresEl || this.#legendEl.hidden) {
			return false;
		}

		const wasMobile = document.body.hasAttribute("data-mobile");
		const wasWide = document.body.hasAttribute("data-wide");

		document.body.removeAttribute("data-mobile");
		document.body.toggleAttribute("data-wide", Boolean(this.#state?.wide));

		if (wasMobile && !this.#state?.wide) {
			this.#scale?.applyOverlap(this.#state?.overlapRatio, {
				wide: false,
			});
		}

		const legendRect = this.#legendEl.getBoundingClientRect();
		const spheresRect = this.#spheresEl.getBoundingClientRect();
		const gap = 16;

		const collides =
			legendRect.left < spheresRect.right + gap &&
			legendRect.right > spheresRect.left - gap &&
			legendRect.top < spheresRect.bottom + gap &&
			legendRect.bottom > spheresRect.top - gap;

		document.body.toggleAttribute("data-mobile", wasMobile);
		document.body.toggleAttribute("data-wide", wasWide);

		return collides;
	}

	/* ==========================================================================
	   2. ПЕРЕКРЫТИЯ, ПЕРСПЕКТИВА И СКРОЛЛ СФЕР
	   ========================================================================== */
	applyOverlap(desired = this.#state?.overlapRatio) {
		if (!this.#scale || !this.#state) return desired;

		const isWide = Boolean(this.#state.wide || this.#state.mobile);
		document.body.toggleAttribute("data-wide", isWide);

		return this.#scale.applyOverlap(desired, { wide: isWide });
	}

	applyPerspective(angle = this.#state?.perspectiveAngle ?? 0) {
		if (!this.#scale || !this.#state) return;

		const resolved = this.#state.mobile ? 0 : angle;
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

	toggleMobile() {
		if (this.shouldUseMobile()) {
			this.#state.mobile = true;
			this.#mobilePinned = false;
			return;
		}
		this.#mobilePinned = true;
		this.refresh({ resetScroll: true });
	}

	/* ==========================================================================
	   3. ВИДИМОСТЬ И ЗАГОЛОВОК ЛЕГЕНДЫ
	   ========================================================================== */
	toggleLegend() {
		if (!this.#legendEl) return;
		this.#legendEl.hidden = !this.#legendEl.hidden;
		this.refresh({ checkCollision: true });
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
				this.refresh({ checkCollision: true });
				if (saved) {
					onSaved?.(applied);
				}
			},
		);
	}
}
