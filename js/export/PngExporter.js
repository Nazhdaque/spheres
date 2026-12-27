/* ==========================================================================
   PNG EXPORTER — ЭКСПОРТ ГОТОВОГО СЛАЙДА В HIGH-DPI PNG (CANVAS 2D COMPOSITOR)
   ========================================================================== */
import SpherePainter from "./SpherePainter.js";

export default class PngExporter {
	/* --- 1.1. Параметры рендеринга --- */
	static #DEFAULT_FILENAME = "spheres-slide.png";

	/* ==========================================================================
	   1. ПУБЛИЧНЫЙ МЕТОД ЭКСПОРТА СЦЕНЫ
	   ========================================================================== */
	static async export({
		spheresEl,
		legendEl,
		logoEl = document.querySelector(".logo"),
		title = "",
		theme = "amethyst",
		onDone = null,
	} = {}) {
		if (!spheresEl) return;

		await document.fonts?.ready;

		const vw = document.documentElement.clientWidth || window.innerWidth;
		const vh = document.documentElement.clientHeight || window.innerHeight;
		const dpr = Math.max(2, Math.min(3, window.devicePixelRatio || 2));

		const canvas = document.createElement("canvas");
		canvas.width = Math.round(vw * dpr);
		canvas.height = Math.round(vh * dpr);

		const ctx = canvas.getContext("2d");
		ctx.scale(dpr, dpr);

		const isLightTheme = theme === "quartz";
		const bodyStyles = getComputedStyle(document.body);

		/* --- 1.1. Фон и студийная циклорама --- */
		await this.#drawBackground(ctx, vw, vh, bodyStyles);

		/* --- 1.2. Нижние перспективные тени на полу --- */
		const floorCanvas = document.querySelector("canvas.shadows-canvas");
		if (floorCanvas?.width && floorCanvas?.height) {
			ctx.drawImage(floorCanvas, 0, 0, vw, vh);
		}

		/* --- 1.3. Сферы (6-слойный PBR-шейдер и типографика) --- */
		SpherePainter.drawAll(ctx, spheresEl, isLightTheme);

		/* --- 1.4. Верхние взаимные тени и цветовые рефлексы --- */
		const occlusionCanvas = document.querySelector("canvas.occlusion-canvas");
		if (occlusionCanvas?.width && occlusionCanvas?.height) {
			ctx.drawImage(occlusionCanvas, 0, 0, vw, vh);
		}

		/* --- 1.5. Логотип --- */
		if (
			logoEl &&
			!logoEl.hidden &&
			logoEl.complete &&
			logoEl.naturalWidth > 0
		) {
			const lr = logoEl.getBoundingClientRect();
			if (lr.width > 0 && lr.height > 0) {
				ctx.drawImage(logoEl, lr.left, lr.top, lr.width, lr.height);
			}
		}

		/* --- 1.6. Стеклянная легенда --- */
		if (legendEl && !legendEl.hidden) {
			this.#drawLegend(ctx, canvas, dpr, legendEl, bodyStyles, isLightTheme);
		}

		/* --- 1.7. Скачивание PNG --- */
		const blob = await new Promise(resolve =>
			canvas.toBlob(resolve, "image/png"),
		);
		if (!blob) return;

		const url = URL.createObjectURL(blob);
		const link = document.createElement("a");
		link.href = url;
		link.download = this.#sanitizeFilename(title);
		link.click();
		setTimeout(() => URL.revokeObjectURL(url), 4000);

		onDone?.();
	}

	/* ==========================================================================
	   2. ОТРИСОВКА ФОНА И СТУДИЙНОЙ ЦИКЛОРАМЫ
	   ========================================================================== */
	static async #drawBackground(ctx, vw, vh, bodyStyles) {
		const bgColor =
			bodyStyles.getPropertyValue("--bg-color").trim() || "#0e0c18";
		ctx.fillStyle = bgColor;
		ctx.fillRect(0, 0, vw, vh);

		const hasCustomBg = document.body.hasAttribute("data-custom-bg");
		const rawBgImg = bodyStyles.getPropertyValue("--custom-bg-image").trim();
		const urlMatch = rawBgImg.match(/^url\(["']?(.+?)["']?\)$/);

		if (hasCustomBg && urlMatch?.[1]) {
			const img = await this.#loadImage(urlMatch[1]);
			if (img) {
				const brightness =
					parseFloat(bodyStyles.getPropertyValue("--bg-brightness")) || 1;
				const dim = Math.max(0, 1 - brightness);
				ctx.save();
				ctx.filter = `brightness(${brightness}) contrast(${1 + dim * 0.22}) saturate(${1 + dim * 0.18})`;

				const scale = Math.max(vw / img.naturalWidth, vh / img.naturalHeight);
				const drawW = img.naturalWidth * scale;
				const drawH = img.naturalHeight * scale;
				ctx.drawImage(img, (vw - drawW) / 2, (vh - drawH) / 2, drawW, drawH);
				ctx.restore();
				return;
			}
		}

		const cx = vw * 0.5;
		const cy = vh * 0.48;
		const maxR = Math.hypot(vw, vh) * 0.56;
		const glowCenter =
			bodyStyles.getPropertyValue("--dimmed-glow-center").trim() || "#241d3b";
		const glowEdge =
			bodyStyles.getPropertyValue("--dimmed-glow-edge").trim() || "#151126";
		const vignette =
			bodyStyles.getPropertyValue("--bg-vignette-edge").trim() || "#090712";

		const mainGrad = ctx.createRadialGradient(cx, cy, 0, cx, cy, maxR);
		mainGrad.addColorStop(0, glowCenter);
		mainGrad.addColorStop(0.76, glowEdge);
		mainGrad.addColorStop(1, vignette);
		ctx.fillStyle = mainGrad;
		ctx.fillRect(0, 0, vw, vh);

		const floorGlow =
			bodyStyles.getPropertyValue("--bg-floor-glow").trim() ||
			"rgba(90, 70, 150, 0.3)";
		ctx.save();
		ctx.translate(vw * 0.5, vh * 0.62);
		ctx.scale(vw * 0.44, vh * 0.19);
		const floorGrad = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
		floorGrad.addColorStop(0, floorGlow);
		floorGrad.addColorStop(0.76, "transparent");
		ctx.fillStyle = floorGrad;
		ctx.beginPath();
		ctx.arc(0, 0, 1, 0, Math.PI * 2);
		ctx.fill();
		ctx.restore();
	}

	/* ==========================================================================
	   3. ОТРИСОВКА СТЕКЛЯННОЙ ЛЕГЕНДЫ
	   ========================================================================== */
	static #drawLegend(
		ctx,
		sourceCanvas,
		dpr,
		legendEl,
		bodyStyles,
		isLightTheme,
	) {
		const rect = legendEl.getBoundingClientRect();
		if (!rect.width || !rect.height) return;

		const legendStyles = getComputedStyle(legendEl);
		const rad = parseFloat(legendStyles.borderTopLeftRadius) || 24;

		ctx.save();
		ctx.beginPath();
		ctx.roundRect(rect.left, rect.top, rect.width, rect.height, rad);
		ctx.clip();

		ctx.save();
		ctx.filter = "blur(22px) saturate(1.25)";
		ctx.drawImage(
			sourceCanvas,
			rect.left * dpr,
			rect.top * dpr,
			rect.width * dpr,
			rect.height * dpr,
			rect.left,
			rect.top,
			rect.width,
			rect.height,
		);
		ctx.restore();

		ctx.fillStyle =
			bodyStyles.getPropertyValue("--glass-bg").trim() ||
			(isLightTheme ? "rgba(255,255,255,0.45)" : "rgba(25,22,42,0.58)");
		ctx.fillRect(rect.left, rect.top, rect.width, rect.height);
		ctx.restore();

		ctx.save();
		ctx.beginPath();
		ctx.roundRect(
			rect.left + 0.5,
			rect.top + 0.5,
			rect.width - 1,
			rect.height - 1,
			rad,
		);
		const rimGrad = ctx.createLinearGradient(
			rect.left,
			rect.top,
			rect.right,
			rect.bottom,
		);
		rimGrad.addColorStop(
			0,
			bodyStyles.getPropertyValue("--glass-edge-hi").trim() ||
				"rgba(255,255,255,0.4)",
		);
		rimGrad.addColorStop(
			0.5,
			bodyStyles.getPropertyValue("--glass-edge-mid").trim() ||
				"rgba(255,255,255,0.12)",
		);
		rimGrad.addColorStop(
			1,
			bodyStyles.getPropertyValue("--glass-edge-lo").trim() ||
				"rgba(0,0,0,0.4)",
		);
		ctx.strokeStyle = rimGrad;
		ctx.lineWidth = 1;
		ctx.stroke();
		ctx.restore();

		const titleEl = legendEl.querySelector("h1");
		const titleText = titleEl?.textContent?.trim();
		if (titleEl && titleText) {
			const tr = titleEl.getBoundingClientRect();
			const ts = getComputedStyle(titleEl);
			const fSize = parseFloat(ts.fontSize) || 13;
			ctx.save();
			ctx.font = `400 ${fSize}px Geologica, sans-serif`;
			ctx.fillStyle = ts.color;
			ctx.textAlign = "left";
			ctx.textBaseline = "top";
			ctx.fillText(titleText, tr.left, tr.top);

			const lineY = tr.bottom + fSize;
			const lineGrad = ctx.createLinearGradient(
				tr.left,
				lineY,
				tr.right,
				lineY,
			);
			lineGrad.addColorStop(
				0,
				isLightTheme
					? "rgba(45, 50, 70, 0.16)"
					: bodyStyles.getPropertyValue("--glass-edge-hi").trim() ||
							"rgba(255,255,255,0.35)",
			);
			lineGrad.addColorStop(1, "transparent");
			ctx.strokeStyle = lineGrad;
			ctx.lineWidth = 1;
			ctx.beginPath();
			ctx.moveTo(tr.left, lineY);
			ctx.lineTo(tr.right, lineY);
			ctx.stroke();
			ctx.restore();
		}

		for (const li of legendEl.querySelectorAll("li")) {
			const lr = li.getBoundingClientRect();
			if (!lr.width || !lr.height) continue;

			const ls = getComputedStyle(li);
			const fSize = parseFloat(ls.fontSize) || 13;
			const dotSize = fSize;
			const dotColor = li.style.getPropertyValue("--c-main").trim() || "#888";

			ctx.save();
			ctx.fillStyle = dotColor;
			ctx.beginPath();
			ctx.arc(
				lr.left + dotSize * 0.5,
				lr.top + fSize * 0.62,
				dotSize * 0.5,
				0,
				Math.PI * 2,
			);
			ctx.fill();

			const textLeft = lr.left + dotSize * 1.75;
			const textMaxW = Math.max(20, lr.right - textLeft);
			const lineHeight = parseFloat(ls.lineHeight) || fSize * 1.25;
			const weight = li.classList.contains("is-pinned")
				? isLightTheme
					? 450
					: 300
				: isLightTheme
					? 220
					: 100;

			ctx.font = `${weight} ${fSize}px Geologica, sans-serif`;
			ctx.fillStyle = ls.color;
			ctx.textAlign = "left";
			ctx.textBaseline = "top";

			this.#drawWrappedText(
				ctx,
				li.textContent?.trim() ?? "",
				textLeft,
				lr.top,
				textMaxW,
				lineHeight,
			);
			ctx.restore();
		}
	}

	static #drawWrappedText(ctx, text, x, y, maxWidth, lineHeight) {
		if (!text) return;
		const words = text.split(/\s+/);
		let line = "";
		let curY = y;

		for (const word of words) {
			const testLine = line ? `${line} ${word}` : word;
			if (ctx.measureText(testLine).width > maxWidth && line) {
				ctx.fillText(line, x, curY);
				line = word;
				curY += lineHeight;
			} else {
				line = testLine;
			}
		}
		if (line) ctx.fillText(line, x, curY);
	}

	static #loadImage(src) {
		return new Promise(resolve => {
			const img = new Image();
			img.crossOrigin = "anonymous";
			img.onload = () => resolve(img);
			img.onerror = () => resolve(null);
			img.src = src;
		});
	}

	static #sanitizeFilename(rawTitle) {
		const clean = String(rawTitle ?? "")
			.trim()
			.replace(/[\/:*?"<>|]+/g, "")
			.replace(/\s+/g, " ")
			.slice(0, 80);
		return clean ? `${clean}.png` : this.#DEFAULT_FILENAME;
	}
}
