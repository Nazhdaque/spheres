/* ==========================================================================
   SHORTCUT CONTROLLER — РЕЕСТР КОМАНД И ГОРЯЧИЕ КЛАВИШИ СЦЕНЫ
   ========================================================================== */
import {
	LEGEND_PLACES,
	LIGHT_PRESETS,
	SCALE_MODES,
	SETTING_RANGES,
	THEME_MODES,
	clampStep,
	getPerspectiveBounds,
	isTypingTarget,
} from "../settings.js";

import { PALETTE_NAMES } from "../palettes.js";
import LegendLayout from "../scene/LegendLayout.js";

export default class ShortcutController {
	/* --- 1.1. Статические таблицы горячих клавиш и приватные поля --- */
	static #BASE_KEYS = Object.freeze({
		ArrowRight: "spheres:spread",
		ArrowLeft: "spheres:compact",
		ArrowUp: "spheres:perspectiveUp",
		ArrowDown: "spheres:perspectiveDown",
		KeyR: "spheres:reverse",
		KeyZ: "spheres:layer",
		KeyO: "spheres:sort",
		KeyS: "spheres:scale",
		KeyL: "spheres:light",
		KeyD: "spheres:farLight",
		KeyP: "spheres:palette",
		KeyT: "spheres:tooltips",
		KeyW: "spheres:wide",
		KeyF: "canvas:fullscreen",
		Backspace: "spheres:reset",
	});

	static #SHIFT_KEYS = Object.freeze({
		KeyG: "legend:mode",
		ArrowRight: "legend:expand",
		ArrowLeft: "legend:shrink",
		ArrowUp: "legend:zoomIn",
		ArrowDown: "legend:zoomOut",
		KeyC: "legend:place",
		KeyT: "legend:title",
		KeyL: "legend:toggle",
		Backspace: "legend:reset",
	});

	static #ALT_KEYS = Object.freeze({
		KeyT: "canvas:theme",
		KeyL: "media:logoToggle",
		ArrowRight: "media:logoZoomIn",
		ArrowLeft: "media:logoZoomOut",
		KeyB: "media:bgToggle",
		ArrowUp: "media:bgBrightUp",
		ArrowDown: "media:bgBrightDown",
		Backspace: "media:reset",
	});

	#spheresEl;
	#legendWrapperEl;
	#legendListEl;
	#settings;
	#layoutMeta;
	#callbacks;
	#helpModal;
	#media;
	#actions;
	#abortCtrl = new AbortController();

	/* ==========================================================================
	   1. ИНИЦИАЛИЗАЦИЯ И ЖИЗНЕННЫЙ ЦИКЛ
	   ========================================================================== */
	constructor({
		spheresEl,
		legendWrapperEl,
		legendListEl,
		settings,
		layoutMeta,
		helpModal,
		media,
		onReverse,
		onLayerChange,
		onPerspectiveChange,
		onSort,
		onLightChange,
		onFarLightChange,
		onPaletteChange,
		onThemeChange,
		onOverlapChange,
		onToggleWide,
		onToggleLegend,
		onToggleTooltips,
		onEditTitle,
		onLegendLayoutChange,
		canCommitLegendLayout,
		onClearPins,
		onSkipIntro,
		onResetSpheres,
		onResetLegend,
		onResetMedia,
		onReset,
		onHardReload,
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
			onLayerChange,
			onPerspectiveChange,
			onSort,
			onLightChange,
			onFarLightChange,
			onPaletteChange,
			onThemeChange,
			onOverlapChange,
			onToggleWide,
			onToggleLegend,
			onToggleTooltips,
			onEditTitle,
			onLegendLayoutChange,
			canCommitLegendLayout,
			onClearPins,
			onSkipIntro,
			onResetSpheres,
			onResetLegend,
			onResetMedia,
			onReset,
			onHardReload,
		};

		this.#actions = this.#buildActions();
		this.#bindInputEvents();
	}

	destroy() {
		this.#abortCtrl.abort();
		this.#spheresEl = null;
		this.#legendWrapperEl = null;
		this.#legendListEl = null;
		this.#helpModal = null;
		this.#media = null;
		this.#actions = null;
	}

	/* ==========================================================================
	   2. ПУБЛИЧНЫЙ ВЫЗОВ КОМАНД И ВСПОМОГАТЕЛЬНЫЕ ОПЕРАЦИИ
	   ========================================================================== */
	execute(actionId) {
		if (!actionId || !this.#actions) return false;
		const handler = this.#actions[actionId];
		if (!handler) return false;
		handler();
		return true;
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

	#stepPerspective(dir) {
		if (this.#settings.wide) return;
		const { min, max } = getPerspectiveBounds(this.#settings);
		const bounds = { min, max, step: SETTING_RANGES.perspectiveAngle.step };
		const next = clampStep(this.#settings.perspectiveAngle, dir, bounds);
		this.#settings.perspectiveAngle = next;
		this.#callbacks.onPerspectiveChange?.(next);
	}

	#toggleFlag(key) {
		const next = !this.#settings[key];
		this.#settings[key] = next;
		return next;
	}

	#cycleValue(key, list) {
		const idx = list.indexOf(this.#settings[key]);
		const next = list[(idx + 1) % list.length];
		this.#settings[key] = next;
		return next;
	}

	/* ==========================================================================
	   3. УПРАВЛЕНИЕ РАСКЛАДКОЙ И РАЗМЕРАМИ ЛЕГЕНДЫ
	   ========================================================================== */
	#canCommitLegend() {
		return this.#callbacks.canCommitLegendLayout?.() ?? true;
	}

	#isBottomCenter() {
		return this.#settings.legendPlace === "end center";
	}

	#toggleLegendMode() {
		const prevMode = this.#settings.legendMode;
		const prevWidth = this.#settings.legendWidth;
		const mode = prevMode === "flex" ? "block" : "flex";
		const maxVw = this.#isBottomCenter() ? 96 : 88;
		let nextWidth = maxVw;

		if (mode === "flex" && this.#legendWrapperEl) {
			const vwPx = document.documentElement.clientWidth || 1440;
			const rectWidth = this.#legendWrapperEl.getBoundingClientRect().width;
			const measuredVw =
				rectWidth > 0 ? Math.ceil((rectWidth / vwPx) * 100) : 52;
			nextWidth = Math.min(maxVw, Math.max(24, measuredVw));
		}

		this.#settings.legendMode = mode;
		this.#settings.legendWidth = nextWidth;
		this.#legendWrapperEl?.style.setProperty("--width", String(nextWidth));
		this.#legendListEl?.style.setProperty("--mode", mode);

		if (!this.#canCommitLegend()) {
			this.#settings.legendMode = prevMode;
			this.#settings.legendWidth = prevWidth;
			this.#legendWrapperEl?.style.setProperty("--width", String(prevWidth));
			this.#legendListEl?.style.setProperty("--mode", prevMode);
			return;
		}

		this.#callbacks.onLegendLayoutChange?.();
	}

	#stepLegendZoom(dir) {
		const prevZoom = this.#settings.legendZoom || 1;
		const nextZoom = this.#stepValue("legendZoom", dir);
		if (nextZoom === prevZoom) return;

		this.#legendWrapperEl?.style.setProperty("--zoom", String(nextZoom));

		if (dir > 0 && !this.#canCommitLegend()) {
			this.#settings.legendZoom = prevZoom;
			this.#legendWrapperEl?.style.setProperty("--zoom", String(prevZoom));
			return;
		}

		this.#callbacks.onLegendLayoutChange?.();
	}

	#updateLegendWidth(dir) {
		if (!this.#legendWrapperEl || !this.#legendListEl) return;

		if (this.#settings.legendMode === "flex") {
			this.#stepLegendFlexWidth(dir);
		} else {
			this.#stepLegendCols(dir);
		}
	}

	#stepLegendFlexWidth(dir) {
		const prevVw = this.#settings.legendWidth;
		const nextVw = LegendLayout.computeNextFlexWidth(
			this.#legendWrapperEl,
			this.#legendListEl,
			dir,
		);
		if (nextVw === null || nextVw === prevVw) return;

		this.#settings.legendWidth = nextVw;
		this.#legendWrapperEl.style.setProperty("--width", String(nextVw));

		if (dir < 0 && !this.#canCommitLegend()) {
			this.#settings.legendWidth = prevVw;
			this.#legendWrapperEl.style.setProperty("--width", String(prevVw));
			return;
		}

		this.#callbacks.onLegendLayoutChange?.();
	}

	#stepLegendCols(dir) {
		const count = this.#legendListEl.children.length;
		if (count <= 1) return;

		const maxSafeCols = LegendLayout.computeMaxSafeCols(
			count,
			this.#isBottomCenter() ? 96 : 88,
			this.#layoutMeta?.targetLen ?? 18,
			this.#settings.legendZoom,
		);
		const current = this.#settings.legendCols || 1;
		const rawTarget = Math.min(maxSafeCols, Math.max(1, current + dir));

		let resolved = current;
		if (dir < 0) {
			resolved = LegendLayout.resolveCols(rawTarget, count);
		} else if (rawTarget > current) {
			for (let c = current + 1; c <= maxSafeCols; c++) {
				if (LegendLayout.resolveCols(c, count) === c) {
					resolved = c;
					break;
				}
			}
		}

		if (resolved === current) return;

		this.#settings.legendCols = resolved;
		this.#legendListEl.style.setProperty("--col", String(resolved));

		if (dir < 0 && !this.#canCommitLegend()) {
			this.#settings.legendCols = current;
			this.#legendListEl.style.setProperty("--col", String(current));
			return;
		}

		if (this.#layoutMeta) {
			this.#layoutMeta.desiredCols = resolved;
		}
		this.#callbacks.onLegendLayoutChange?.();
	}

	#cycleLegendPlace() {
		const prevPlace = this.#settings.legendPlace;
		const next = this.#cycleValue("legendPlace", LEGEND_PLACES);
		this.#legendWrapperEl?.style.setProperty("--place", next);

		if (next === "end center" && this.#settings.legendMode === "block") {
			this.#settings.legendWidth = 96;
			this.#legendWrapperEl?.style.setProperty("--width", "96");
		} else if (
			prevPlace === "end center" &&
			this.#settings.legendMode === "block"
		) {
			this.#settings.legendWidth = 88;
			this.#legendWrapperEl?.style.setProperty("--width", "88");
		}

		if (next !== "end center" && !this.#canCommitLegend()) {
			this.#settings.legendPlace = "end center";
			this.#legendWrapperEl?.style.setProperty("--place", "end center");
			if (this.#settings.legendMode === "block") {
				this.#settings.legendWidth = 96;
				this.#legendWrapperEl?.style.setProperty("--width", "96");
			}
		}

		this.#callbacks.onLegendLayoutChange?.();
	}

	/* ==========================================================================
	   4. ЕДИНЫЙ РЕЕСТР КОМАНД И ДИСПЕТЧЕР КЛАВИАТУРЫ
	   ========================================================================== */
	#buildActions() {
		return Object.freeze({
			// Сферы
			"spheres:spread": () => {
				const next = this.#stepValue("overlapRatio", -1);
				this.#settings.overlapRatio =
					this.#callbacks.onOverlapChange?.(next) ?? next;
			},
			"spheres:compact": () => {
				const next = this.#stepValue("overlapRatio", 1);
				this.#settings.overlapRatio =
					this.#callbacks.onOverlapChange?.(next) ?? next;
			},
			"spheres:reverse": () => {
				const on = this.#toggleFlag("reverse");
				this.#callbacks.onReverse?.(on);
			},
			"spheres:layer": () => {
				const on = this.#toggleFlag("layerOrder");
				this.#spheresEl?.style.setProperty("--layer-order", on ? "1" : "0");
				if (this.#settings.perspectiveAngle) {
					this.#settings.perspectiveAngle = -this.#settings.perspectiveAngle;
				}
				this.#callbacks.onLayerChange?.(on);
			},
			"spheres:perspectiveUp": () => this.#stepPerspective(1),
			"spheres:perspectiveDown": () => this.#stepPerspective(-1),
			"spheres:sort": () => this.#callbacks.onSort?.(),
			"spheres:scale": () => {
				const next = this.#cycleValue("scale", SCALE_MODES);
				if (this.#spheresEl) this.#spheresEl.dataset.scale = next;
				this.#callbacks.onOverlapChange?.(this.#settings.overlapRatio);
			},
			"spheres:light": () => {
				const next = this.#cycleValue("light", LIGHT_PRESETS);
				if (this.#spheresEl) this.#spheresEl.dataset.light = next;
				this.#callbacks.onLightChange?.(next);
			},
			"spheres:farLight": () => {
				const enabled = this.#toggleFlag("farLight");
				this.#callbacks.onFarLightChange?.(enabled);
			},
			"spheres:palette": () => {
				const list = [...PALETTE_NAMES];
				if (this.#settings.hasCustomPalette) {
					const insertAt = Math.min(
						list.length,
						Math.max(0, this.#settings.customPaletteIndex ?? 0),
					);
					list.splice(insertAt, 0, "custom");
				}
				const next = this.#cycleValue("palette", list);
				this.#callbacks.onPaletteChange?.(next);
			},
			"spheres:tooltips": () => {
				const enabled = this.#toggleFlag("tooltips");
				this.#callbacks.onToggleTooltips?.(enabled);
			},
			"spheres:wide": () => {
				if (this.#settings.perspectiveAngle) return;
				const wide = this.#toggleFlag("wide");
				this.#callbacks.onToggleWide?.(wide);
			},
			"spheres:reset": () => this.#callbacks.onResetSpheres?.(),

			// Легенда
			"legend:mode": () => this.#toggleLegendMode(),
			"legend:expand": () => {
				const dir = this.#settings.legendPlace.endsWith("end") ? -1 : 1;
				this.#updateLegendWidth(dir);
			},
			"legend:shrink": () => {
				const dir = this.#settings.legendPlace.endsWith("end") ? 1 : -1;
				this.#updateLegendWidth(dir);
			},
			"legend:zoomIn": () => this.#stepLegendZoom(1),
			"legend:zoomOut": () => this.#stepLegendZoom(-1),
			"legend:place": () => this.#cycleLegendPlace(),
			"legend:title": () => this.#callbacks.onEditTitle?.(),
			"legend:toggle": () => this.#callbacks.onToggleLegend?.(),
			"legend:reset": () => this.#callbacks.onResetLegend?.(),

			// Логотип и фон
			"media:logoToggle": () => this.#media?.toggleLogo(),
			"media:logoZoomIn": () => this.#media?.stepLogoZoom(1),
			"media:logoZoomOut": () => this.#media?.stepLogoZoom(-1),
			"media:bgToggle": () => this.#media?.toggleBackground(),
			"media:bgBrightUp": () => this.#media?.stepBgBrightness(1),
			"media:bgBrightDown": () => this.#media?.stepBgBrightness(-1),
			"media:reset": () => this.#callbacks.onResetMedia?.(),

			// Холст и управление
			"canvas:theme": () => {
				const next = this.#cycleValue("theme", THEME_MODES);
				this.#callbacks.onThemeChange?.(next);
			},
			"canvas:fullscreen": () => {
				if (!document.fullscreenEnabled) return;
				if (document.fullscreenElement) {
					document.exitFullscreen().catch(() => {});
				} else {
					document.documentElement.requestFullscreen().catch(() => {});
				}
			},
			"canvas:clearPins": () => this.#callbacks.onClearPins?.(),
			"canvas:resetAll": () => this.#callbacks.onReset?.(),
		});
	}

	#bindInputEvents() {
		const { signal } = this.#abortCtrl;

		window.addEventListener("keydown", e => this.#handleKeyDown(e), { signal });
		window.addEventListener("wheel", e => this.#handleWheel(e), {
			passive: false,
			signal,
		});
	}

	#canHandleWheel(target) {
		if (!this.#spheresEl) return false;
		if (this.#helpModal?.isOpen || this.#isIntroLocked()) return false;
		if (isTypingTarget(target)) return false;
		if (document.body.hasAttribute("data-dragging-legend")) return false;
		return true;
	}

	#handleWheel(e) {
		if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
		if (!this.#canHandleWheel(e.target)) return;

		const hasPageScroll =
			document.documentElement.scrollHeight >
			document.documentElement.clientHeight + 2;
		if (hasPageScroll) return;

		if (Math.abs(e.deltaY) < 4) return;
		e.preventDefault();
		this.execute(e.deltaY < 0 ? "spheres:spread" : "spheres:compact");
	}

	#handleKeyDown(e) {
		const isHardReload =
			((e.ctrlKey || e.metaKey) && e.shiftKey && e.code === "KeyR") ||
			((e.ctrlKey || e.metaKey || e.shiftKey) && e.code === "F5");

		if (isHardReload) {
			this.#callbacks.onHardReload?.();
			return;
		}

		if (isTypingTarget(e.target) || e.ctrlKey || e.metaKey) return;

		if (e.key === "Escape" && this.#callbacks.onSkipIntro?.()) {
			e.preventDefault();
			return;
		}

		if (!e.shiftKey && !e.altKey && this.#isIntroLocked()) return;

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

		const actionId = this.#resolveActionId(e);
		if (!actionId) return;

		e.preventDefault();
		this.execute(actionId);
	}

	#isIntroLocked() {
		return document.body.hasAttribute("data-intro");
	}

	#resolveActionId({ code, shiftKey, altKey }) {
		if (shiftKey && altKey) {
			return code === "Backspace" ? "canvas:resetAll" : null;
		}
		if (shiftKey) return ShortcutController.#SHIFT_KEYS[code] ?? null;
		if (altKey) return ShortcutController.#ALT_KEYS[code] ?? null;
		return ShortcutController.#BASE_KEYS[code] ?? null;
	}
}
