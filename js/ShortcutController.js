import {
	LEGEND_PLACES,
	LIGHT_PRESETS,
	SCALE_MODES,
	SETTING_RANGES,
	THEME_MODES,
	clampStep,
	isTypingTarget,
} from "./settings.js";

import { PALETTE_NAMES } from "./palettes.js";
import LegendLayout from "./LegendLayout.js";

export default class ShortcutController {
	#spheresEl;
	#legendWrapperEl;
	#legendListEl;
	#settings;
	#layoutMeta;
	#callbacks;
	#helpModal;
	#media;
	#abortCtrl = new AbortController();

	constructor({
		spheresEl,
		legendWrapperEl,
		legendListEl,
		settings,
		layoutMeta,
		helpModal,
		media,
		onReverse,
		onSort,
		onLightChange,
		onPaletteChange,
		onThemeChange,
		onOverlapChange,
		onToggleWide,
		onToggleMobile,
		onToggleLegend,
		onToggleTooltips,
		onEditTitle,
		onLegendLayoutChange,
		onClearPins,
		onResetSpheres,
		onResetLegend,
		onResetMedia,
		onReset,
	}) {
		this.#spheresEl = spheresEl;
		this.#legendWrapperEl = legendWrapperEl;
		this.#legendListEl = legendListEl;
		this.#settings = settings;
		this.#layoutMeta = layoutMeta;
		this.#helpModal = helpModal;
		this.#media = media;
		this.#callbacks = {
			onReverse,
			onSort,
			onLightChange,
			onPaletteChange,
			onThemeChange,
			onOverlapChange,
			onToggleWide,
			onToggleMobile,
			onToggleLegend,
			onToggleTooltips,
			onEditTitle,
			onLegendLayoutChange,
			onClearPins,
			onResetSpheres,
			onResetLegend,
			onResetMedia,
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
		this.#media = null;
	}

	#isNavigationContext(e) {
		if (!e.code.startsWith("Arrow")) return false;
		return Boolean(
			this.#spheresEl?.contains(e.target) ||
			this.#legendWrapperEl?.contains(e.target),
		);
	}

	#stepValue(key, dir) {
		const next = clampStep(this.#settings[key], dir, SETTING_RANGES[key]);
		this.#settings[key] = next;
		return next;
	}

	#toggleLegendMode() {
		const mode = this.#settings.legendMode === "flex" ? "block" : "flex";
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

	#setLegendCols(desiredCols) {
		if (!this.#legendListEl) return;

		if (this.#settings.legendMode === "flex") {
			this.#settings.legendMode = "block";
			this.#legendListEl.style.setProperty("--mode", "block");
		}

		const count = this.#legendListEl.children.length;
		if (count <= 1) return;

		const isMobile = document.body.hasAttribute("data-mobile");
		const maxViewportWidth = isMobile ? 96 : SETTING_RANGES.legendWidth.max;
		const avgLen = this.#layoutMeta?.avgLen ?? 12;
		const maxScreenCols = Math.min(
			SETTING_RANGES.legendCols.max,
			LegendLayout.computeMaxSafeCols(
				count,
				maxViewportWidth,
				avgLen,
				this.#settings.legendZoom,
			),
		);

		const clamped = Math.min(maxScreenCols, Math.max(1, desiredCols));
		const resolved = LegendLayout.resolveNonEmptyCols(clamped, count);

		this.#settings.legendCols = resolved;
		if (this.#layoutMeta) {
			this.#layoutMeta.desiredCols = resolved;
			this.#layoutMeta.userPinnedCols = true;
		}
		this.#legendListEl.style.setProperty("--col", String(resolved));

		if (!isMobile) {
			const fitWidth = LegendLayout.computeWidthForCols(
				resolved,
				avgLen,
				this.#settings.legendZoom,
			);
			this.#settings.legendWidth = fitWidth;
			this.#legendWrapperEl?.style.setProperty("--width", String(fitWidth));
		}

		this.#callbacks.onLegendLayoutChange?.();
	}

	#updateLegendWidth(dir) {
		if (!this.#legendWrapperEl || !this.#legendListEl) return;

		const prevSetting = this.#settings.legendWidth;
		const prevWidthPx = this.#legendWrapperEl.offsetWidth;

		if (this.#settings.legendMode === "flex") {
			const nextFlexWidth = LegendLayout.computeNextWidth(
				this.#legendWrapperEl,
				this.#legendListEl,
				prevSetting,
				dir,
			);
			if (nextFlexWidth === prevSetting) return;

			this.#settings.legendWidth = nextFlexWidth;
			this.#legendWrapperEl.style.setProperty("--width", String(nextFlexWidth));
			this.#callbacks.onLegendLayoutChange?.();
			return;
		}

		const nextWidth = this.#stepValue("legendWidth", dir);
		if (nextWidth === prevSetting) return;

		this.#legendWrapperEl.style.setProperty("--width", String(nextWidth));
		this.#callbacks.onLegendLayoutChange?.();

		const newWidthPx = this.#legendWrapperEl.offsetWidth;

		if (dir > 0 && newWidthPx <= prevWidthPx) {
			this.#settings.legendWidth = prevSetting;
			this.#legendWrapperEl.style.setProperty("--width", String(prevSetting));
			this.#callbacks.onLegendLayoutChange?.();
			return;
		}

		if (dir < 0) {
			const items = Array.from(this.#legendListEl.children);
			const isOverflowing = items.some(
				li => li.scrollWidth > li.clientWidth + 1,
			);

			if (isOverflowing || newWidthPx >= prevWidthPx) {
				this.#settings.legendWidth = prevSetting;
				this.#legendWrapperEl.style.setProperty("--width", String(prevSetting));
				this.#callbacks.onLegendLayoutChange?.();
			}
		}
	}

	#cycleLegendPlace() {
		const idx = LEGEND_PLACES.indexOf(this.#settings.legendPlace);
		const next = LEGEND_PLACES[(idx + 1) % LEGEND_PLACES.length];
		this.#settings.legendPlace = next;
		this.#legendWrapperEl?.style.setProperty("--place", next);
	}

	#toggleFlag(key) {
		const next = !this.#settings[key];
		this.#settings[key] = next;
		return next;
	}

	#handleKeyDown(e) {
		if (isTypingTarget(e.target) || e.ctrlKey || e.metaKey) return;

		if (!e.shiftKey && !e.altKey && e.code === "KeyH") {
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

		if (!this.#spheresEl) return;

		if (!e.shiftKey && !e.altKey && this.#isNavigationContext(e)) return;

		const action = this.#resolveAction(e);
		if (!action) return;

		e.preventDefault();
		action();
	}

	#resolveAction(e) {
		const { code, shiftKey, altKey } = e;

		if (shiftKey && altKey) {
			if (code === "KeyR") return () => this.#callbacks.onReset?.();
			return null;
		}

		if (shiftKey) {
			if (code === "Digit0") return () => this.#toggleLegendMode();
			if (/^Digit[1-9]$/.test(code)) {
				const cols = Number(code.slice(5));
				return () => this.#setLegendCols(cols);
			}
			const expandDir = this.#settings.legendPlace.endsWith("end") ? -1 : 1;
			const shiftActions = {
				ArrowRight: () => this.#updateLegendWidth(expandDir),
				ArrowLeft: () => this.#updateLegendWidth(-expandDir),
				ArrowUp: () => this.#stepLegendZoom(1),
				ArrowDown: () => this.#stepLegendZoom(-1),
				KeyC: () => this.#cycleLegendPlace(),
				KeyT: () => this.#callbacks.onEditTitle?.(),
				KeyL: () => this.#callbacks.onToggleLegend?.(),
				KeyR: () => this.#callbacks.onResetLegend?.(),
			};
			return shiftActions[code];
		}

		if (altKey) {
			const altActions = {
				KeyT: () => {
					const idx = THEME_MODES.indexOf(this.#settings.theme);
					const next = THEME_MODES[(idx + 1) % THEME_MODES.length];
					this.#settings.theme = next;
					this.#callbacks.onThemeChange?.(next);
				},
				KeyL: () => this.#media?.toggleLogo(),
				ArrowRight: () => this.#media?.stepLogoZoom(1),
				ArrowLeft: () => this.#media?.stepLogoZoom(-1),
				KeyB: () => this.#media?.toggleBackground(),
				ArrowUp: () => this.#media?.stepBgBrightness(1),
				ArrowDown: () => this.#media?.stepBgBrightness(-1),
				KeyR: () => this.#callbacks.onResetMedia?.(),
			};
			return altActions[code];
		}

		const baseActions = {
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
			ArrowDown: () => {
				const on = this.#toggleFlag("reverse");
				this.#callbacks.onReverse?.(on);
			},
			ArrowUp: () => {
				const on = this.#toggleFlag("layerOrder");
				this.#spheresEl.style.setProperty("--layer-order", on ? "1" : "0");
			},
			KeyO: () => this.#callbacks.onSort?.(),
			KeyS: () => {
				const idx = SCALE_MODES.indexOf(this.#settings.scale);
				const next = SCALE_MODES[(idx + 1) % SCALE_MODES.length];
				this.#settings.scale = next;
				this.#spheresEl.dataset.scale = next;
				this.#callbacks.onOverlapChange?.(this.#settings.overlapRatio);
			},
			KeyL: () => {
				const idx = LIGHT_PRESETS.indexOf(this.#settings.light);
				const next = LIGHT_PRESETS[(idx + 1) % LIGHT_PRESETS.length];
				this.#settings.light = next;
				this.#spheresEl.dataset.light = next;
				this.#callbacks.onLightChange?.(next);
			},
			KeyP: () => {
				const idx = PALETTE_NAMES.indexOf(this.#settings.palette);
				const next = PALETTE_NAMES[(idx + 1) % PALETTE_NAMES.length];
				this.#settings.palette = next;
				this.#callbacks.onPaletteChange?.(next);
			},
			KeyT: () => {
				const enabled = this.#toggleFlag("tooltips");
				this.#callbacks.onToggleTooltips?.(enabled);
			},
			KeyW: () => {
				const wide = this.#toggleFlag("wide");
				this.#callbacks.onToggleWide?.(wide);
			},
			KeyM: () => {
				const mobile = this.#toggleFlag("mobile");
				this.#callbacks.onToggleMobile?.(mobile);
			},
			KeyR: () => this.#callbacks.onResetSpheres?.(),
		};

		return baseActions[code];
	}
}
