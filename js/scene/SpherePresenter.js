/* ==========================================================================
   SPHERE PRESENTER — ПАЛИТРЫ, СОРТИРОВКА С FLIP-АНИМАЦИЕЙ, ХОВЕР И ПИНЫ
   ========================================================================== */
import { nextPaint, SORT_MODES, UI_CLASSES } from "../settings.js";
import { getPaletteColor } from "../palettes.js";
import ColorConverter from "../data/ColorConverter.js";
import DomRenderer from "./DomRenderer.js";

export default class SpherePresenter {
	#rootEl;
	#spheresEl;
	#legendListEl;
	#state;
	#baseItems;
	#scale;
	#spheresNav;
	#legendNav;
	#onPerspectiveSync;
	#onScrollReset;
	#hoveredPair = null;

	constructor({
		rootEl,
		spheresEl,
		legendListEl,
		state,
		baseItems,
		scale,
		spheresNav = null,
		legendNav = null,
		onPerspectiveSync = null,
		onScrollReset = null,
	}) {
		this.#rootEl = rootEl;
		this.#spheresEl = spheresEl;
		this.#legendListEl = legendListEl;
		this.#state = state;
		this.#baseItems = baseItems;
		this.#scale = scale;
		this.#spheresNav = spheresNav;
		this.#legendNav = legendNav;
		this.#onPerspectiveSync = onPerspectiveSync;
		this.#onScrollReset = onScrollReset;
	}

	/* ==========================================================================
	   1. ПРИМЕНЕНИЕ ЦВЕТОВЫХ ПАЛИТР
	   ========================================================================== */
	applyPalette(paletteName, { useCustomColors = false } = {}) {
		if (!this.#baseItems.length) return;

		for (const item of this.#baseItems) {
			const hex =
				useCustomColors && item.hasCustomColor
					? item.color
					: getPaletteColor(paletteName, item.paletteIndex);
			const { l, c, h } = ColorConverter.hexToOklch(hex);
			const colorString = `oklch(${l} ${c} ${h})`;

			item.sphere?.style.setProperty("--c-main", colorString);
			if (item.legendEl) {
				item.legendEl.style.setProperty("--c-main", colorString);
			}
		}

		if (this.#legendListEl) {
			this.#legendListEl.style.display = "none";
			void this.#legendListEl.offsetHeight;
			this.#legendListEl.style.display = "";
		}

		this.#spheresEl?.dispatchEvent(new Event("scroll"));
	}

	/* ==========================================================================
	   2. СОРТИРОВКА И ПЛАВНОЕ FLIP-ПЕРЕУПОРЯДОЧИВАНИЕ СФЕР
	   ========================================================================== */
	getOrderedItems(sort = this.#state.sort, reverse = this.#state.reverse) {
		const ordered = [...this.#baseItems];
		if (sort === "asc") {
			ordered.sort((a, b) => a.value - b.value);
		} else if (sort === "desc") {
			ordered.sort((a, b) => b.value - a.value);
		}
		return reverse ? ordered.reverse() : ordered;
	}

	applyOrder() {
		if (!this.#baseItems.length || !this.#state) return;

		const ordered = this.getOrderedItems();
		DomRenderer.applyOrder(
			this.#spheresEl,
			this.#legendListEl,
			ordered.map(({ sphere, legendEl }) => ({ sphere, legend: legendEl })),
			false,
		);
		this.#scale?.syncOrder(this.#legendListEl.children);
		this.#onPerspectiveSync?.();
		this.#spheresNav?.syncItems();
		this.#legendNav?.syncItems();
	}

	cycleSort() {
		if (!this.#state || !this.#spheresEl) return;

		const currentSpheres = Array.from(this.#spheresEl.children);
		const isSameOrder = items =>
			items.every((item, idx) => item.sphere === currentSpheres[idx]);

		let idx = SORT_MODES.indexOf(this.#state.sort);
		for (let step = 0; step < SORT_MODES.length; step++) {
			idx = (idx + 1) % SORT_MODES.length;
			const candidate = SORT_MODES[idx];
			if (!isSameOrder(this.getOrderedItems(candidate))) {
				this.#state.sort = candidate;
				break;
			}
		}

		this.reorderSpheres();
	}

	reorderSpheres() {
		const container = this.#spheresEl;
		if (!container) return;

		const spheres = Array.from(container.children);
		for (const el of spheres) el.style.transform = "";

		const firstLeft = new Map(
			spheres.map(el => [el, el.getBoundingClientRect().left]),
		);

		this.applyOrder();

		const deltas = new Map();
		for (const el of spheres) {
			const dx = (firstLeft.get(el) ?? 0) - el.getBoundingClientRect().left;
			if (Math.abs(dx) > 0.5) deltas.set(el, dx);
		}

		if (deltas.size > 0) {
			container.setAttribute("data-no-transition", "");
			for (const [el, dx] of deltas) {
				const isRaised = el.classList.contains(UI_CLASSES.pinned);
				el.style.transform = isRaised
					? `translate3d(calc(var(--persp-x, 0px) + ${dx}px), calc(var(--persp-y, 0px) + var(--jump-height)), 0) scale(var(--scale-factor), var(--scale-factor))`
					: `translate3d(calc(var(--persp-x, 0px) + ${dx}px), var(--persp-y, 0px), 0) scale(var(--persp-scale, 1), var(--persp-scale, 1))`;
			}

			nextPaint(() => {
				container.removeAttribute("data-no-transition");
				for (const el of deltas.keys()) {
					el.style.transform = "";
				}
			});
		}

		this.#onScrollReset?.();
	}

	/* ==========================================================================
	   3. ПАРНЫЙ ХОВЕР И УПРАВЛЕНИЕ ЗАКРЕПЛЁННЫМИ СФЕРАМИ (ПИНАМИ)
	   ========================================================================== */
	setHoverPair(pair) {
		if (this.#hoveredPair === pair) return;

		const { activeSphere, activeLegend } = UI_CLASSES;
		this.#hoveredPair?.sphere?.classList.remove(activeSphere);
		this.#hoveredPair?.legend?.classList.remove(activeLegend);

		this.#hoveredPair = pair;
		pair?.sphere?.classList.add(activeSphere);
		pair?.legend?.classList.add(activeLegend);

		if (pair) {
			this.#spheresNav?.syncFromHover(pair.sphere);
			this.#legendNav?.syncFromHover(pair.legend);
		}
	}

	togglePin(pair) {
		if (!pair) return;
		const { pinned } = UI_CLASSES;
		pair.sphere?.classList.toggle(pinned);
		pair.legend?.classList.toggle(pinned);
	}

	clearAllPins() {
		const { pinned } = UI_CLASSES;
		for (const el of this.#rootEl.querySelectorAll(`.${pinned}`)) {
			el.classList.remove(pinned);
		}
	}
}
