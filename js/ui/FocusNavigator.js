/* ==========================================================================
   FOCUS NAVIGATOR — КЛАВИАТУРНАЯ НАВИГАЦИЯ ПО СФЕРАМ И ЛЕГЕНДЕ (WAI-ARIA)
   ========================================================================== */
class ElementNavigation {
	/* --- 1.1. Приватные поля и состояние фокуса --- */
	#container;
	#itemsSelector;
	#items = [];
	#currentIdx = -1;
	#abortCtrl = null;

	/* ==========================================================================
	   1. ИНИЦИАЛИЗАЦИЯ И ЖИЗНЕННЫЙ ЦИКЛ
	   ========================================================================== */
	constructor(containerSelector, itemsSelector = null) {
		const container = document.querySelector(containerSelector);
		if (!container) return;

		this.#container = container;
		this.#itemsSelector = itemsSelector;
		this.syncItems();

		if (!this.#items.length) return;

		this.#abortCtrl = new AbortController();
		this.#initAttributes();
		this.#initEvents();
	}

	destroy() {
		this.#abortCtrl?.abort();
		this.#abortCtrl = null;

		this.#container?.removeAttribute("tabindex");
		for (const item of this.#items) {
			item.removeAttribute("tabindex");
		}

		this.#container = null;
		this.#items = [];
		this.#currentIdx = -1;
	}

	/* ==========================================================================
	   2. ПУБЛИЧНОЕ API СИНХРОНИЗАЦИИ И ГЕТТЕРЫ
	   ========================================================================== */
	get container() {
		return this.#container;
	}

	get currentItem() {
		return this.#items[this.#currentIdx] ?? null;
	}

	syncItems() {
		if (!this.#container) return;
		const prevItem = this.currentItem;
		this.#items = this.#itemsSelector
			? Array.from(this.#container.querySelectorAll(this.#itemsSelector))
			: Array.from(this.#container.children);
		this.#currentIdx = prevItem ? this.#items.indexOf(prevItem) : -1;
	}

	syncFromHover(item) {
		if (!item) return;
		const idx = this.#items.indexOf(item);
		if (idx !== -1) {
			this.#currentIdx = idx;
		}
	}

	/* ==========================================================================
	   3. УПРАВЛЕНИЕ АТРИБУТАМИ РОУМИНГ-ФОКУСА (ROVING TABINDEX)
	   ========================================================================== */
	onItemActivate(item) {
		this.container?.setAttribute("tabindex", "-1");
		item.setAttribute("tabindex", "0");
		item.focus();
	}

	onItemDeactivate(item) {
		item.setAttribute("tabindex", "-1");
	}

	resetContainerState() {
		this.#container?.setAttribute("tabindex", "0");
		this.currentItem?.removeAttribute("tabindex");
	}

	#initAttributes() {
		this.#container.setAttribute("tabindex", "0");
		for (const item of this.#items) {
			item.removeAttribute("tabindex");
		}
	}

	/* ==========================================================================
	   4. ОБРАБОТКА КЛАВИАТУРЫ И ПЕРЕКЛЮЧЕНИЕ АКТИВНОГО ЭЛЕМЕНТА
	   ========================================================================== */
	#initEvents() {
		const { signal } = this.#abortCtrl;
		this.#container.addEventListener(
			"pointerdown",
			e => {
				if (e.button !== 0) return;
				if (e.target.closest("h1, [contenteditable='true']")) return;
				e.preventDefault();
				if (this.#container.contains(document.activeElement)) {
					document.activeElement.blur();
				}
			},
			{ signal },
		);
		this.#container.addEventListener("keydown", e => this.#handleKeyDown(e), {
			signal,
		});
		this.#container.addEventListener("focusout", e => this.#handleFocusOut(e), {
			signal,
		});
	}

	#handleKeyDown(e) {
		if (e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) return;

		const isStepDown = e.key === "ArrowDown" || e.key === "ArrowRight";
		const isStepUp = e.key === "ArrowUp" || e.key === "ArrowLeft";
		const isAction = e.key === "Enter" || e.key === " ";

		if (!isStepDown && !isStepUp && !isAction) return;
		e.preventDefault();

		if (isAction) {
			this.currentItem?.click();
			return;
		}

		this.#deactivateCurrent();
		this.#calculateNextIndex(isStepDown);
		this.#activateCurrent();
	}

	#deactivateCurrent() {
		const item = this.currentItem;
		if (!item) return;

		item.dispatchEvent(new MouseEvent("mouseout", { bubbles: true }));
		this.onItemDeactivate(item);
	}

	#calculateNextIndex(isStepDown) {
		const len = this.#items.length;
		if (this.#currentIdx === -1) {
			this.#currentIdx = isStepDown ? 0 : len - 1;
		} else {
			const delta = isStepDown ? 1 : -1;
			this.#currentIdx = (this.#currentIdx + delta + len) % len;
		}
	}

	#activateCurrent() {
		const item = this.currentItem;
		if (!item) return;

		item.dispatchEvent(new MouseEvent("mouseover", { bubbles: true }));
		this.onItemActivate(item);
	}

	#handleFocusOut(e) {
		if (this.#container.contains(e.relatedTarget)) return;

		this.#deactivateCurrent();
		this.resetContainerState();
		this.#currentIdx = -1;
	}
}

export class SpheresNavigation extends ElementNavigation {
	constructor(selector) {
		super(selector);
	}
}

export class LegendNavigation extends ElementNavigation {
	constructor(selector) {
		super(selector, "ul > li");
	}
}
