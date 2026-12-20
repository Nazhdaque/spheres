export default class MediaController {
	static #LIMITS = Object.freeze({
		logoZoom: Object.freeze({ min: 0.4, max: 2.5, step: 0.1 }),
		bgBrightness: Object.freeze({ min: 0.15, max: 1.6, step: 0.05 }),
	});

	#logoEl;
	#defaultLogoSrc;
	#logoUrl = null;
	#bgUrl = null;

	#logoVisible = true;
	#logoZoom = 1;
	#bgEnabled = false;
	#bgBrightness = 1;

	constructor(logoSelector = ".logo") {
		this.#logoEl = document.querySelector(logoSelector);
		this.#defaultLogoSrc = this.#logoEl?.getAttribute("src") ?? null;
		this.#syncDOM();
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
		this.#logoZoom = this.#clampStep("logoZoom", this.#logoZoom, dir);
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
		this.#bgBrightness = this.#clampStep(
			"bgBrightness",
			this.#bgBrightness,
			dir,
		);
		this.#syncDOM();
	}

	resetAdjustments() {
		this.#logoZoom = 1;
		this.#bgBrightness = 1;
		this.#syncDOM();
	}

	reset() {
		this.#logoUrl = this.#revokeUrl(this.#logoUrl);
		this.#bgUrl = this.#revokeUrl(this.#bgUrl);

		if (this.#logoEl && this.#defaultLogoSrc !== null) {
			this.#logoEl.setAttribute("src", this.#defaultLogoSrc);
		}

		this.#logoVisible = true;
		this.#logoZoom = 1;
		this.#bgEnabled = false;
		this.#bgBrightness = 1;
		this.#syncDOM();
	}

	destroy() {
		this.reset();
		this.#logoEl = null;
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

	#clampStep(key, current, dir) {
		const { min, max, step } = MediaController.#LIMITS[key];
		const next = Math.round((current + dir * step) * 100) / 100;
		return Math.min(max, Math.max(min, next));
	}

	#syncDOM() {
		if (this.#logoEl) {
			this.#logoEl.hidden = !this.#logoVisible;
			this.#logoEl.style.setProperty("--logo-zoom", String(this.#logoZoom));
		}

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
