import {
	LEGEND_PLACES,
	SCALE_MODES,
	SETTING_RANGES,
	isTypingTarget,
} from "./settings.js";
import LegendLayout from "./LegendLayout.js";

export default class ShortcutController {
	static #HOLD_KEYS = new Set(["KeyL", "KeyB", "KeyP"]);

	#spheresEl;
	#legendWrapperEl;
	#legendListEl;
	#settings;
	#callbacks;
	#helpModal;
	#media;
	#heldKey = null;
	#heldUsed = false;
	#abortCtrl = new AbortController();

	constructor({
		spheresEl,
		legendWrapperEl,
		legendListEl,
		settings,
		helpModal,
		media,
		onReverse,
		onOverlapChange,
		onToggleWide,
		onToggleMobile,
		onEditTitle,
		onLegendLayoutChange,
		onClearPins,
		onReset,
	}) {
		this.#spheresEl = spheresEl;
		this.#legendWrapperEl = legendWrapperEl;
		this.#legendListEl = legendListEl;
		this.#settings = settings;
		this.#helpModal = helpModal;
		this.#media = media;
		this.#callbacks = {
			onReverse,
			onOverlapChange,
			onToggleWide,
			onToggleMobile,
			onEditTitle,
			onLegendLayoutChange,
			onClearPins,
			onReset,
		};

		const { signal } = this.#abortCtrl;
		window.addEventListener("keydown", e => this.#handleKeyDown(e), { signal });
		window.addEventListener("keyup", e => this.#handleKeyUp(e), { signal });
		window.addEventListener(
			"blur",
			() => {
				this.#heldKey = null;
				this.#heldUsed = false;
			},
			{ signal },
		);
	}

	destroy() {
		this.#abortCtrl.abort();
		this.#spheresEl = null;
		this.#legendWrapperEl = null;
		this.#legendListEl = null;
		this.#helpModal = null;
		this.#media = null;
	}

	#hasModifier(e) {
		return e.shiftKey || e.altKey || e.ctrlKey || e.metaKey;
	}

	#isNavigationContext(e) {
		if (!e.code.startsWith("Arrow")) return false;
		return Boolean(
			this.#spheresEl?.contains(e.target) ||
			this.#legendWrapperEl?.contains(e.target),
		);
	}

	#isHelpShortcut(e) {
		return !this.#hasModifier(e) && e.code === "KeyH";
	}

	#stepValue(key, dir) {
		const { min, max, step } = SETTING_RANGES[key];
		const raw = this.#settings[key] + dir * step;
		const rounded = Math.round(raw * 100) / 100;
		const next = Math.min(max, Math.max(min, rounded));
		this.#settings[key] = next;
		return next;
	}

	#setLegendMode(mode) {
		this.#settings.legendMode = mode;
		this.#legendListEl?.style.setProperty("--mode", mode);
		this.#callbacks.onLegendLayoutChange?.();
	}

	#stepLegendZoom(dir) {
		this.#legendWrapperEl?.style.setProperty(
			"--zoom",
			String(this.#stepValue("legendZoom", dir)),
		);
		this.#callbacks.onLegendLayoutChange?.();
	}

	#getMaxSafeCols(count) {
		const effectiveWidth = document.body.hasAttribute("data-mobile")
			? 96
			: this.#settings.legendWidth;
		const byData = LegendLayout.computeMaxSafeCols(
			count,
			effectiveWidth,
			this.#settings._legendAvgLen,
			this.#settings.legendZoom,
		);
		return Math.min(SETTING_RANGES.legendCols.max, byData);
	}

	#updateLegendCols(dir) {
		if (!this.#legendListEl) return;

		const wasFlex = this.#settings.legendMode === "flex";
		if (wasFlex) {
			this.#settings.legendMode = "block";
			this.#legendListEl.style.setProperty("--mode", "block");
		}

		const count = this.#legendListEl.children.length;
		if (count <= 1) return;

		const maxCols = this.#getMaxSafeCols(count);
		let candidate = this.#settings.legendCols + dir;

		while (candidate >= 1 && candidate <= maxCols) {
			const rows = Math.ceil(count / candidate);
			if (Math.ceil(count / rows) === candidate) {
				this.#settings.legendCols = candidate;
				this.#settings._desiredLegendCols = candidate;
				this.#settings._userPinnedCols = true;
				this.#legendListEl.style.setProperty("--col", String(candidate));

				if (wasFlex) {
					const fitWidth = LegendLayout.computeWidthForCols(
						candidate,
						this.#settings._legendAvgLen,
						this.#settings.legendZoom,
					);
					this.#settings.legendWidth = fitWidth;
					this.#legendWrapperEl?.style.setProperty("--width", String(fitWidth));
				}

				this.#callbacks.onLegendLayoutChange?.();
				return;
			}
			candidate += dir;
		}
	}

	#updateLegendWidth(dir) {
		const nextWidth = this.#stepValue("legendWidth", dir);
		this.#legendWrapperEl?.style.setProperty("--width", String(nextWidth));
		this.#callbacks.onLegendLayoutChange?.();
	}

	#toggleFlag(key) {
		const next = !this.#settings[key];
		this.#settings[key] = next;
		return next;
	}

	#setLegendPlace(index) {
		const place = LEGEND_PLACES[index];
		if (!place) return;
		this.#settings.legendPlace = place;
		this.#legendWrapperEl?.style.setProperty("--place", place);
	}

	#handleHeldCombo(e) {
		if (!this.#heldKey) return false;

		const combos = {
			KeyL: {
				ArrowUp: () => this.#stepLegendZoom(1),
				Equal: () => this.#stepLegendZoom(1),
				ArrowDown: () => this.#stepLegendZoom(-1),
				Minus: () => this.#stepLegendZoom(-1),
				ArrowRight: () => this.#updateLegendWidth(1),
				ArrowLeft: () => this.#updateLegendWidth(-1),
			},
			KeyB: {
				ArrowUp: () => this.#media?.stepLogoZoom(1),
				Equal: () => this.#media?.stepLogoZoom(1),
				ArrowDown: () => this.#media?.stepLogoZoom(-1),
				Minus: () => this.#media?.stepLogoZoom(-1),
			},
			KeyP: {
				ArrowUp: () => this.#media?.stepBgBrightness(1),
				Equal: () => this.#media?.stepBgBrightness(1),
				ArrowDown: () => this.#media?.stepBgBrightness(-1),
				Minus: () => this.#media?.stepBgBrightness(-1),
			},
		};

		const handler = combos[this.#heldKey]?.[e.code];
		if (!handler) return false;

		e.preventDefault();
		this.#heldUsed = true;
		handler();
		return true;
	}

	#handleKeyUp(e) {
		if (e.code !== this.#heldKey) return;

		const wasUsed = this.#heldUsed;
		const code = this.#heldKey;
		this.#heldKey = null;
		this.#heldUsed = false;

		if (wasUsed || this.#helpModal?.isOpen || isTypingTarget(e.target)) {
			return;
		}

		const releaseActions = {
			KeyL: () =>
				this.#setLegendMode(
					this.#settings.legendMode === "flex" ? "block" : "flex",
				),
			KeyB: () => this.#media?.toggleLogo(),
			KeyP: () => this.#media?.toggleBackground(),
		};

		releaseActions[code]?.();
	}

	#handleKeyDown(e) {
		if (isTypingTarget(e.target)) return;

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

		if (this.#hasModifier(e) || !this.#spheresEl) return;

		if (ShortcutController.#HOLD_KEYS.has(e.code)) {
			if (!e.repeat) {
				this.#heldKey = e.code;
				this.#heldUsed = false;
			}
			e.preventDefault();
			return;
		}

		if (this.#handleHeldCombo(e)) return;
		if (this.#isNavigationContext(e)) return;

		const action = this.#getAction(e.code);
		if (!action) return;

		e.preventDefault();
		action();
	}

	#getAction(code) {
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
			ArrowUp: () => this.#updateLegendCols(1),
			ArrowDown: () => this.#updateLegendCols(-1),
			KeyS: () => {
				const idx = SCALE_MODES.indexOf(this.#settings.scale);
				const next = SCALE_MODES[(idx + 1) % SCALE_MODES.length];
				this.#settings.scale = next;
				this.#spheresEl.dataset.scale = next;
				this.#callbacks.onOverlapChange?.(this.#settings.overlapRatio);
			},
			KeyO: () => {
				const on = this.#toggleFlag("reverse");
				this.#spheresEl.style.setProperty("--is-reverse", on ? "1" : "0");
				this.#callbacks.onReverse?.(on);
			},
			KeyZ: () => {
				const on = this.#toggleFlag("layerOrder");
				this.#spheresEl.style.setProperty("--layer-order", on ? "1" : "0");
			},
			KeyW: () => {
				const wide = this.#toggleFlag("wide");
				this.#callbacks.onToggleWide?.(wide);
			},
			KeyM: () => {
				const mobile = this.#toggleFlag("mobile");
				this.#callbacks.onToggleMobile?.(mobile);
			},
			KeyT: () => {
				this.#callbacks.onEditTitle?.();
			},
			KeyR: () => {
				this.#callbacks.onReset?.();
			},
			Digit1: () => this.#setLegendPlace(0),
			Digit2: () => this.#setLegendPlace(1),
			Digit3: () => this.#setLegendPlace(2),
			Digit4: () => this.#setLegendPlace(3),
		};

		return actions[code];
	}
}
