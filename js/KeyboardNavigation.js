import { LEGEND_PLACES } from "./settings.js";
import HelpModal from "./HelpModal.js";

class ElementNavigation {
	#container;
	#items = [];
	#currentIdx = -1;
	#isReverse = false;
	#abortCtrl = new AbortController();

	constructor(containerSelector, itemsSelector = null) {
		const container = document.querySelector(containerSelector);
		if (!container) return;

		const items = itemsSelector
			? Array.from(container.querySelectorAll(itemsSelector))
			: Array.from(container.children);

		if (!items.length) return;

		this.#container = container;
		this.#items = items;

		this.#initAttributes();
		this.#initEvents();
	}

	get container() {
		return this.#container;
	}

	get currentItem() {
		return this.#items[this.#currentIdx] ?? null;
	}

	destroy() {
		this.#abortCtrl.abort();
		this.#container = null;
		this.#items = [];
	}

	onItemActivate(_item) {}
	onItemDeactivate(_item) {}

	resetContainerState() {
		this.#container?.setAttribute("tabindex", "0");
	}

	#initAttributes() {
		this.#container.setAttribute("tabindex", "0");
		for (const item of this.#items) {
			item.removeAttribute("tabindex");
		}
	}

	#initEvents() {
		const { signal } = this.#abortCtrl;
		this.#container.addEventListener("keydown", e => this.#handleKeyDown(e), {
			signal,
		});
		this.#container.addEventListener(
			"focusin",
			() => {
				this.#isReverse =
					this.#container.style.getPropertyValue("--is-reverse") === "1";
			},
			{ signal },
		);
		this.#container.addEventListener("focusout", e => this.#handleFocusOut(e), {
			signal,
		});
	}

	#handleKeyDown(e) {
		if (e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) return;

		let isStepDown = e.key === "ArrowDown" || e.key === "ArrowRight";
		let isStepUp = e.key === "ArrowUp" || e.key === "ArrowLeft";
		const isAction = e.key === "Enter" || e.key === " ";

		if (!isStepDown && !isStepUp && !isAction) return;
		e.preventDefault();

		if (isAction) {
			this.currentItem?.click();
			return;
		}

		if (this.#isReverse) {
			[isStepDown, isStepUp] = [isStepUp, isStepDown];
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

class SpheresNavigation extends ElementNavigation {
	constructor(selector) {
		super(selector);
	}

	onItemActivate(item) {
		this.container?.setAttribute("tabindex", "-1");
		item.setAttribute("tabindex", "0");
		item.focus();
	}

	onItemDeactivate(item) {
		item.setAttribute("tabindex", "-1");
	}

	resetContainerState() {
		super.resetContainerState();
		this.currentItem?.removeAttribute("tabindex");
	}
}

class LegendNavigation extends ElementNavigation {
	constructor(selector) {
		super(selector, "ul > li");
	}
}

class ShortcutController {
	static #RANGES = Object.freeze({
		overlapRatio: { min: -1.5, max: 0.85, step: 0.05 },
		legendCols: { min: 1, max: 12, step: 1 },
		legendWidth: { min: 15, max: 90, step: 5 },
		legendZoom: { min: 0.6, max: 1.6, step: 0.1 },
	});

	#spheresEl;
	#legendWrapperEl;
	#legendListEl;
	#settings;
	#callbacks;
	#helpModal;
	#abortCtrl = new AbortController();

	constructor({
		spheresEl,
		legendWrapperEl,
		legendListEl,
		settings,
		helpModal,
		onReverse,
		onOverlapChange,
		onToggleWide,
		onToggleMobile,
		onClearPins,
		onReset,
	}) {
		this.#spheresEl = spheresEl;
		this.#legendWrapperEl = legendWrapperEl;
		this.#legendListEl = legendListEl;
		this.#settings = settings;
		this.#helpModal = helpModal;
		this.#callbacks = {
			onReverse,
			onOverlapChange,
			onToggleWide,
			onToggleMobile,
			onClearPins,
			onReset,
		};

		window.addEventListener("keydown", e => this.#handleKeyDown(e), {
			signal: this.#abortCtrl.signal,
		});
	}

	destroy() {
		this.#abortCtrl.abort();
		this.#spheresEl = null;
		this.#legendWrapperEl = null;
		this.#legendListEl = null;
		this.#helpModal = null;
	}

	#isTypingTarget(target) {
		const tag = target?.tagName;
		return (
			tag === "INPUT" ||
			tag === "TEXTAREA" ||
			Boolean(target?.isContentEditable)
		);
	}

	#isHelpShortcut(e) {
		return (
			e.shiftKey &&
			!e.altKey &&
			!e.ctrlKey &&
			!e.metaKey &&
			(e.code === "Slash" || e.code === "KeyH")
		);
	}

	#stepValue(key, dir) {
		const { min, max, step } = ShortcutController.#RANGES[key];
		const raw = this.#settings[key] + dir * step;
		const rounded = Math.round(raw * 100) / 100;
		const next = Math.min(max, Math.max(min, rounded));
		this.#settings[key] = next;
		return next;
	}

	#updateLegendCols(dir) {
		if (!this.#legendListEl) return;

		if (this.#settings.legendMode === "flex") {
			this.#settings.legendMode = "block";
			this.#legendListEl.style.setProperty("--mode", "block");
		}

		const count = this.#legendListEl.children.length;
		if (count <= 1) return;

		const maxCols = Math.min(ShortcutController.#RANGES.legendCols.max, count);
		let candidate = this.#settings.legendCols + dir;

		while (candidate >= 1 && candidate <= maxCols) {
			const rows = Math.ceil(count / candidate);
			if (Math.ceil(count / rows) === candidate) {
				this.#settings.legendCols = candidate;
				this.#legendListEl.style.setProperty("--col", String(candidate));
				return;
			}
			candidate += dir;
		}
	}

	#setLogScale(enabled) {
		if (this.#settings.logScale === enabled) return;
		this.#settings.logScale = enabled;
		this.#spheresEl.style.setProperty("--log-scale", enabled ? "1" : "0");
		this.#callbacks.onOverlapChange?.(this.#settings.overlapRatio);
	}

	#toggleFlag(key) {
		const next = !this.#settings[key];
		this.#settings[key] = next;
		return next;
	}

	#cyclePlace() {
		const idx = LEGEND_PLACES.indexOf(this.#settings.legendPlace);
		const next = LEGEND_PLACES[(idx + 1) % LEGEND_PLACES.length];
		this.#settings.legendPlace = next;
		return next;
	}

	#handleKeyDown(e) {
		if (this.#isTypingTarget(e.target)) return;

		if (this.#isHelpShortcut(e)) {
			e.preventDefault();
			this.#helpModal?.toggle();
			return;
		}

		if (this.#helpModal?.isOpen) {
			if (e.key === "Escape") {
				e.preventDefault();
				this.#helpModal.close();
			}
			return;
		}

		if (e.key === "Escape") {
			this.#callbacks.onClearPins?.();
			return;
		}

		if (!e.shiftKey || e.ctrlKey || e.metaKey || !this.#spheresEl) return;

		if (!e.altKey && e.key === "Backspace") {
			e.preventDefault();
			this.#callbacks.onReset?.();
			return;
		}

		const action = e.altKey
			? this.#getLegendAction(e.code)
			: this.#getSphereAction(e.code);

		if (!action) return;

		e.preventDefault();
		action();
	}

	#getSphereAction(code) {
		const actions = {
			ArrowRight: () => {
				const next = this.#stepValue("overlapRatio", -1);
				this.#settings.overlapRatio =
					this.#callbacks.onOverlapChange?.(next) ?? next;
			},
			ArrowLeft: () => {
				const next = this.#stepValue("overlapRatio", 1);
				this.#settings.overlapRatio =
					this.#callbacks.onOverlapChange?.(next) ?? next;
			},
			ArrowUp: () => this.#setLogScale(true),
			ArrowDown: () => this.#setLogScale(false),
			KeyR: () => {
				const on = this.#toggleFlag("reverse");
				this.#spheresEl.style.setProperty("--is-reverse", on ? "1" : "0");
				this.#callbacks.onReverse?.(on);
			},
			KeyM: () => {
				const wide = this.#toggleFlag("wide");
				this.#callbacks.onToggleWide?.(wide);
			},
			KeyO: () => {
				const on = this.#toggleFlag("layerOrder");
				this.#spheresEl.style.setProperty("--layer-order", on ? "1" : "0");
			},
			KeyV: () => {
				const mobile = this.#toggleFlag("mobile");
				this.#callbacks.onToggleMobile?.(mobile);
			},
		};

		return actions[code];
	}

	#getLegendAction(code) {
		const actions = {
			ArrowRight: () => {
				this.#legendWrapperEl?.style.setProperty(
					"--width",
					String(this.#stepValue("legendWidth", 1)),
				);
			},
			ArrowLeft: () => {
				this.#legendWrapperEl?.style.setProperty(
					"--width",
					String(this.#stepValue("legendWidth", -1)),
				);
			},
			ArrowUp: () => this.#updateLegendCols(1),
			ArrowDown: () => this.#updateLegendCols(-1),
			KeyR: () => {
				this.#legendWrapperEl?.style.setProperty("--place", this.#cyclePlace());
			},
			KeyM: () => {
				const next = this.#settings.legendMode === "flex" ? "block" : "flex";
				this.#settings.legendMode = next;
				this.#legendListEl?.style.setProperty("--mode", next);
			},
			Equal: () => {
				this.#legendWrapperEl?.style.setProperty(
					"--zoom",
					String(this.#stepValue("legendZoom", 1)),
				);
			},
			Minus: () => {
				this.#legendWrapperEl?.style.setProperty(
					"--zoom",
					String(this.#stepValue("legendZoom", -1)),
				);
			},
		};

		return actions[code];
	}
}

export const initAccessibility = config => {
	const helpModal = new HelpModal();
	const spheresNav = new SpheresNavigation(config.spheres);
	const legendNav = new LegendNavigation(config.legend);
	const shortcuts = new ShortcutController({ ...config, helpModal });

	return {
		destroy() {
			spheresNav.destroy();
			legendNav.destroy();
			shortcuts.destroy();
			helpModal.destroy();
		},
	};
};
