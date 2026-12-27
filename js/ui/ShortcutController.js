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
	isTypingTarget,
} from "../settings.js";

import { PALETTE_NAMES } from "../palettes.js";
import LegendLayout from "../scene/LegendLayout.js";

export default class ShortcutController {
	/* --- 1.1. Приватные поля и ссылки на контроллеры --- */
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
		onSkipIntro,
		onResetSpheres,
		onResetLegend,
		onResetMedia,
		onReset,
		onHardReload,
		onExportPng,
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
			onSkipIntro,
			onResetSpheres,
			onResetLegend,
			onResetMedia,
			onReset,
			onHardReload,
			onExportPng,
		};

		this.#actions = this.#buildActions();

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
	#toggleLegendMode() {
		const mode = this.#settings.legendMode === "flex" ? "block" : "flex";
		this.#settings.legendMode = mode;
		this.#legendListEl?.style.setProperty("--mode", mode);
		this.#callbacks.onLegendLayoutChange?.();
	}

	#stepLegendZoom(dir) {
		const prevZoom = this.#settings.legendZoom || 1;
		const nextZoom = this.#stepValue("legendZoom", dir);
		if (nextZoom === prevZoom) return;

		this.#legendWrapperEl?.style.setProperty("--zoom", String(nextZoom));

		if (this.#settings.legendMode === "block" && this.#settings.legendWidth) {
			const scaled = Math.round(
				(this.#settings.legendWidth * prevZoom) / nextZoom,
			);
			const clamped = Math.min(
				SETTING_RANGES.legendWidth.max,
				Math.max(SETTING_RANGES.legendWidth.min, scaled),
			);
			this.#settings.legendWidth = clamped;
			this.#legendWrapperEl?.style.setProperty("--width", String(clamped));
		}

		this.#callbacks.onLegendLayoutChange?.();
	}

	#stepLegendCols(dir) {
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

		const current = this.#settings.legendCols || 1;
		const target = Math.min(maxScreenCols, Math.max(1, current + dir));
		const resolved = LegendLayout.resolveNonEmptyCols(target, count);

		if (resolved === current) return;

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
		const next = this.#cycleValue("legendPlace", LEGEND_PLACES);
		this.#legendWrapperEl?.style.setProperty("--place", next);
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
			"spheres:perspectiveUp": () => {
				const range = SETTING_RANGES.perspectiveAngle;
				const bounds = this.#settings.layerOrder
					? { ...range, min: 0 }
					: { ...range, max: 0 };
				const next = clampStep(this.#settings.perspectiveAngle, 1, bounds);
				this.#settings.perspectiveAngle = next;
				this.#callbacks.onPerspectiveChange?.(next);
			},
			"spheres:perspectiveDown": () => {
				const range = SETTING_RANGES.perspectiveAngle;
				const bounds = this.#settings.layerOrder
					? { ...range, min: 0 }
					: { ...range, max: 0 };
				const next = clampStep(this.#settings.perspectiveAngle, -1, bounds);
				this.#settings.perspectiveAngle = next;
				this.#callbacks.onPerspectiveChange?.(next);
			},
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
			"spheres:palette": () => {
				const next = this.#cycleValue("palette", PALETTE_NAMES);
				this.#callbacks.onPaletteChange?.(next);
			},
			"spheres:tooltips": () => {
				const enabled = this.#toggleFlag("tooltips");
				this.#callbacks.onToggleTooltips?.(enabled);
			},
			"spheres:wide": () => {
				const wide = this.#toggleFlag("wide");
				this.#callbacks.onToggleWide?.(wide);
			},
			"spheres:mobile": () => {
				const mobile = this.#toggleFlag("mobile");
				this.#callbacks.onToggleMobile?.(mobile);
			},
			"spheres:reset": () => this.#callbacks.onResetSpheres?.(),

			// Легенда
			"legend:mode": () => this.#toggleLegendMode(),
			"legend:colsUp": () => this.#stepLegendCols(1),
			"legend:colsDown": () => this.#stepLegendCols(-1),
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
			"canvas:clearPins": () => this.#callbacks.onClearPins?.(),
			"canvas:resetAll": () => this.#callbacks.onReset?.(),
			"canvas:exportPng": () => this.#callbacks.onExportPng?.(),
		});
	}

	#handleKeyDown(e) {
		const isHardReload =
			((e.ctrlKey || e.metaKey) && e.shiftKey && e.code === "KeyR") ||
			((e.ctrlKey || e.metaKey || e.shiftKey) && e.code === "F5");

		if (isHardReload) {
			this.#callbacks.onHardReload?.();
			return;
		}

		if ((e.ctrlKey || e.metaKey) && e.code === "KeyS") {
			e.preventDefault();
			this.execute("canvas:exportPng");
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

		if (shiftKey) {
			if (code === "Digit0") return "legend:mode";

			const shiftMap = {
				Equal: "legend:colsUp",
				NumpadAdd: "legend:colsUp",
				Minus: "legend:colsDown",
				NumpadSubtract: "legend:colsDown",
				ArrowRight: "legend:expand",
				ArrowLeft: "legend:shrink",
				ArrowUp: "legend:zoomIn",
				ArrowDown: "legend:zoomOut",
				KeyC: "legend:place",
				KeyT: "legend:title",
				KeyL: "legend:toggle",
				Backspace: "legend:reset",
			};
			return shiftMap[code] ?? null;
		}

		if (altKey) {
			const altMap = {
				KeyT: "canvas:theme",
				KeyL: "media:logoToggle",
				ArrowRight: "media:logoZoomIn",
				ArrowLeft: "media:logoZoomOut",
				KeyB: "media:bgToggle",
				ArrowUp: "media:bgBrightUp",
				ArrowDown: "media:bgBrightDown",
				Backspace: "media:reset",
			};
			return altMap[code] ?? null;
		}

		const baseMap = {
			ArrowRight: "spheres:spread",
			ArrowLeft: "spheres:compact",
			ArrowUp: "spheres:perspectiveUp",
			ArrowDown: "spheres:perspectiveDown",
			KeyR: "spheres:reverse",
			KeyZ: "spheres:layer",
			KeyO: "spheres:sort",
			KeyS: "spheres:scale",
			KeyL: "spheres:light",
			KeyP: "spheres:palette",
			KeyT: "spheres:tooltips",
			KeyW: "spheres:wide",
			KeyV: "spheres:mobile",
			KeyE: "canvas:exportPng",
			Backspace: "spheres:reset",
		};
		return baseMap[code] ?? null;
	}
}
