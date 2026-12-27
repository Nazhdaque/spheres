/* ==========================================================================
   MEDIA CONTROLLER — УПРАВЛЕНИЕ ЛОГОТИПОМ И КАСТОМНЫМ ФОНОМ СЦЕНЫ
   ========================================================================== */
import { SETTING_RANGES, clampStep } from "../settings.js";

export default class MediaController {
	/* --- 1.1. Ограничения масштаба логотипа и яркости фона --- */
	static #LIMITS = Object.freeze({
		logoZoom:
			SETTING_RANGES.logoZoom ??
			Object.freeze({ min: 0.4, max: 2.5, step: 0.1 }),
		bgBrightness:
			SETTING_RANGES.bgBrightness ??
			Object.freeze({ min: 0.15, max: 1.6, step: 0.05 }),
	});

	#logoEl;
	#defaultLogoSrc;
	#logoUrl = null;
	#bgUrl = null;
	#theme = "amethyst";

	#logoVisible = true;
	#logoZoom = 1;
	#bgEnabled = false;
	#bgBrightness = 1;

	/* ==========================================================================
	   1. ИНИЦИАЛИЗАЦИЯ И ЖИЗНЕННЫЙ ЦИКЛ
	   ========================================================================== */
	constructor(logoSelector = ".logo") {
		this.#logoEl = document.querySelector(logoSelector);
		this.#defaultLogoSrc = this.#logoEl?.getAttribute("src") ?? null;
		this.#syncDOM();
	}

	destroy() {
		this.reset();
		this.#logoEl = null;
	}

	/* ==========================================================================
	   2. ПУБЛИЧНОЕ API УПРАВЛЕНИЯ ТЕМОЙ, ЛОГОТИПОМ И ФОНОМ
	   ========================================================================== */
	setTheme(theme) {
		this.#theme = theme === "quartz" ? "quartz" : "graphite";
		this.#syncDefaultLogoTheme();
	}

	handleImageFile(file) {
		if (!file || !file.type.startsWith("image/")) return false;

		const baseName = file.name
			.replace(/\.[^.]+$/, "")
			.trim()
			.toLowerCase();
		const objectUrl = URL.createObjectURL(file);

		if (baseName === "logo") {
			this.#setCustomLogo(objectUrl);
		} else {
			this.#setCustomBackground(objectUrl);
		}
		return true;
	}

	toggleLogo() {
		if (!this.#logoEl) return;
		this.#logoVisible = !this.#logoVisible;
		this.#syncDOM();
	}

	stepLogoZoom(dir) {
		if (!this.#logoEl) return;
		this.#logoVisible = true;
		this.#logoZoom = clampStep(
			this.#logoZoom,
			dir,
			MediaController.#LIMITS.logoZoom,
		);
		this.#syncDOM();
	}

	toggleBackground() {
		if (!this.#bgUrl) return;
		this.#bgEnabled = !this.#bgEnabled;
		this.#syncDOM();
	}

	stepBgBrightness(dir) {
		if (!this.#bgUrl) return;
		this.#bgEnabled = true;
		this.#bgBrightness = clampStep(
			this.#bgBrightness,
			dir,
			MediaController.#LIMITS.bgBrightness,
		);
		this.#syncDOM();
	}

	resetAdjustments() {
		this.#logoVisible = false;
		this.#logoZoom = 1;
		this.#bgEnabled = false;
		this.#bgBrightness = 1;
		this.#syncDOM();
	}

	reset() {
		this.#logoUrl = this.#revokeUrl(this.#logoUrl);
		this.#bgUrl = this.#revokeUrl(this.#bgUrl);

		this.#syncDefaultLogoTheme();

		this.#logoVisible = true;
		this.#logoZoom = 1;
		this.#bgEnabled = false;
		this.#bgBrightness = 1;
		this.#syncDOM();
	}

	/* ==========================================================================
	   3. СИНХРОНИЗАЦИЯ DOM И УПРАВЛЕНИЕ OBJECT URL
	   ========================================================================== */
	#syncDefaultLogoTheme() {
		if (!this.#logoEl || this.#logoUrl || !this.#defaultLogoSrc) return;

		const themedSrc =
			this.#theme === "quartz"
				? this.#defaultLogoSrc.replace(/-w(\.[^.]+)$/i, "-b$1")
				: this.#defaultLogoSrc.replace(/-b(\.[^.]+)$/i, "-w$1");

		this.#logoEl.setAttribute("src", themedSrc);
	}

	#revokeUrl(url) {
		if (url) URL.revokeObjectURL(url);
		return null;
	}

	#setCustomLogo(url) {
		this.#revokeUrl(this.#logoUrl);
		this.#logoUrl = url;

		if (!this.#logoEl) {
			const img = document.createElement("img");
			img.className = "logo";
			img.alt = "Logo";
			document.body.prepend(img);
			this.#logoEl = img;
		}

		this.#logoEl.src = url;
		this.#logoVisible = true;
		this.#syncDOM();
	}

	#setCustomBackground(url) {
		this.#revokeUrl(this.#bgUrl);
		this.#bgUrl = url;
		this.#bgEnabled = true;
		this.#syncDOM();
	}

	#syncDOM() {
		if (this.#logoEl) {
			this.#logoEl.hidden = !this.#logoVisible;
			this.#logoEl.style.setProperty("--logo-zoom", String(this.#logoZoom));
		}

		document.body.toggleAttribute("data-has-custom-bg", Boolean(this.#bgUrl));

		const bodyStyle = document.body.style;
		if (this.#bgEnabled && this.#bgUrl) {
			document.body.setAttribute("data-custom-bg", "");
			bodyStyle.setProperty("--custom-bg-image", `url("${this.#bgUrl}")`);
			bodyStyle.setProperty("--bg-brightness", String(this.#bgBrightness));
		} else {
			document.body.removeAttribute("data-custom-bg");
			bodyStyle.removeProperty("--custom-bg-image");
			bodyStyle.removeProperty("--bg-brightness");
		}
	}
}
