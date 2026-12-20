import {
	LEGEND_PLACES,
	SCALE_MODES,
	SETTING_RANGES,
	isTypingTarget,
	settings as defaultSettings,
} from "./settings.js";
import LegendLayout from "./LegendLayout.js";

export default class ShortcutController {
	#spheresEl;
	#legendWrapperEl;
	#legendListEl;
	#settings;
	#callbacks;
	#helpModal;
	#media;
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
		const { min, max, step } = SETTING_RANGES[key];
		const raw = this.#settings[key] + dir * step;
		const rounded = Math.round(raw * 100) / 100;
		const next = Math.min(max, Math.max(min, rounded));
		this.#settings[key] = next;
		return next;
	}

	#toggleLegendMode() {
		const mode = this.#settings.legendMode === "flex" ? "block" : "flex";
		this.#settings.legendMode = mode;
		this.#legendListEl?.style.setProperty("--mode", mode);

		if (mode === "block" && this.#settings.legendWidth == null) {
			const fitWidth = LegendLayout.computeWidthForCols(
				this.#settings.legendCols,
				this.#settings._legendAvgLen,
				this.#settings.legendZoom,
			);
			this.#settings.legendWidth = fitWidth;
			this.#legendWrapperEl?.style.setProperty("--width", String(fitWidth));
		}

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
		const maxScreenCols = Math.min(
			SETTING_RANGES.legendCols.max,
			LegendLayout.computeMaxSafeCols(
				count,
				maxViewportWidth,
				this.#settings._legendAvgLen,
				this.#settings.legendZoom,
			),
		);

		const clamped = Math.min(maxScreenCols, Math.max(1, desiredCols));
		const resolved = LegendLayout.resolveCols(clamped, count);

		this.#settings.legendCols = resolved;
		this.#settings._desiredLegendCols = resolved;
		this.#settings._userPinnedCols = true;
		this.#legendListEl.style.setProperty("--col", String(resolved));

		if (!isMobile) {
			const fitWidth = LegendLayout.computeWidthForCols(
				resolved,
				this.#settings._legendAvgLen,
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

		if (dir < 0 && this.#settings.legendMode === "block") {
			const cols = this.#settings.legendCols || 1;
			const zoom = this.#settings.legendZoom || 1;
			const minReasonablePx = cols * 115 * zoom + (cols - 1) * 28 + 36;
			const isOverflowing =
				this.#legendListEl.scrollWidth > this.#legendListEl.clientWidth + 1;

			if (
				newWidthPx < minReasonablePx ||
				isOverflowing ||
				newWidthPx >= prevWidthPx
			) {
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

		if (shiftKey && !altKey) {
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
			};
			return shiftActions[code];
		}

		if (altKey && !shiftKey) {
			const altActions = {
				Digit0: () => this.#media?.resetAdjustments(),
				ArrowRight: () => this.#media?.stepLogoZoom(1),
				ArrowLeft: () => this.#media?.stepLogoZoom(-1),
				ArrowUp: () => this.#media?.stepBgBrightness(1),
				ArrowDown: () => this.#media?.stepBgBrightness(-1),
			};
			return altActions[code];
		}

		if (shiftKey || altKey) return null;

		const baseActions = {
			Digit0: () => {
				const next =
					this.#callbacks.onOverlapChange?.(defaultSettings.overlapRatio) ??
					defaultSettings.overlapRatio;
				this.#settings.overlapRatio = next;
			},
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
				this.#spheresEl.style.setProperty("--is-reverse", on ? "1" : "0");
				this.#callbacks.onReverse?.(on);
			},
			ArrowUp: () => {
				const on = this.#toggleFlag("layerOrder");
				this.#spheresEl.style.setProperty("--layer-order", on ? "1" : "0");
			},
			KeyS: () => {
				const idx = SCALE_MODES.indexOf(this.#settings.scale);
				const next = SCALE_MODES[(idx + 1) % SCALE_MODES.length];
				this.#settings.scale = next;
				this.#spheresEl.dataset.scale = next;
				this.#callbacks.onOverlapChange?.(this.#settings.overlapRatio);
			},
			KeyW: () => {
				const wide = this.#toggleFlag("wide");
				this.#callbacks.onToggleWide?.(wide);
			},
			KeyM: () => {
				const mobile = this.#toggleFlag("mobile");
				this.#callbacks.onToggleMobile?.(mobile);
			},
			KeyR: () => this.#callbacks.onReset?.(),
			KeyL: () => this.#media?.toggleLogo(),
			KeyB: () => this.#media?.toggleBackground(),
		};

		return baseActions[code];
	}
}
