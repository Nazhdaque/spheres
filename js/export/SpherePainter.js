/* ==========================================================================
   SPHERE PAINTER — 2D CANVAS РЕНДЕРЕР 6-СЛОЙНОГО PBR-ШЕЙДЕРА СФЕРЫ
   ========================================================================== */
import ColorConverter from "../data/ColorConverter.js";

export default class SpherePainter {
	/* ==========================================================================
	   1. ПАКЕТНАЯ ОТРИСОВКА ВСЕХ СФЕР СЦЕНЫ В ПОРЯДКЕ ГЛУБИНЫ
	   ========================================================================== */
	static drawAll(ctx, spheresEl, isLightTheme) {
		const children = Array.from(spheresEl.children);
		const total = children.length;
		if (!total) return;

		const layerInverted =
			spheresEl.style.getPropertyValue("--layer-order") === "1";

		const items = children
			.map((el, i) => {
				const rect = el.getBoundingClientRect();
				if (!rect.width) return null;

				const customZ = parseFloat(el.style.getPropertyValue("--depth-z"));
				const defaultFrontness =
					total > 1 ? (layerInverted ? total - 1 - i : i) / (total - 1) : 0.5;
				const groundZ = Number.isFinite(customZ)
					? Math.min(1, Math.max(0, customZ))
					: 1 - defaultFrontness;
				const zRank = (1 - groundZ) * 100;

				return { el, rect, zRank, groundZ };
			})
			.filter(Boolean)
			.sort((a, b) => a.zRank - b.zRank);

		for (const { el, rect, groundZ } of items) {
			this.drawOne(ctx, el, rect, isLightTheme, groundZ);
		}
	}

	/* ==========================================================================
	   2. ОТРИСОВКА ОДНОЙ СФЕРЫ (ЧТЕНИЕ CSS-ТОКЕНОВ И 6 СЛОЁВ СВЕТОТЕНИ)
	   ========================================================================== */
	static drawOne(ctx, el, rect, isLightTheme, groundZ = 0.5) {
		const cs = getComputedStyle(el);
		const num = (prop, fallback) => {
			const val = parseFloat(cs.getPropertyValue(prop));
			return Number.isFinite(val) ? val : fallback;
		};

		const cx = rect.left + rect.width / 2;
		const cy = rect.top + rect.height / 2;
		const r = rect.width / 2;
		const d = rect.width;

		const rawColor = el.style.getPropertyValue("--c-main").trim();
		const { l, c, h } = ColorConverter.parseOklch(rawColor) ?? {
			l: 0.6,
			c: 0.14,
			h: 278,
		};

		const lx = num("--light-pos-x", 0.28);
		const ly = num("--light-pos-y", 0.72);
		const lz = num("--light-pos-z", 0.65);
		const lightBack = num("--light-back", 0);
		const specOpacity = num("--specular-opacity", 1);

		const lightHue = num("--light-hue", 260);
		const lightChroma = num("--light-chroma", 0);
		const lightSpread = num("--light-spread", 1);
		const tintMix = num("--light-tint-mix", 0) / 100;
		const overlayAlpha = num("--light-overlay-alpha", 0);
		const specBoost = num("--light-specular-boost", 1);
		const rimBaseAlpha = num("--rim-base-alpha", 0.36);
		const specSizeMult = num("--spec-size-mult", 1);
		const shadeDepth = num("--shade-depth", isLightTheme ? 0.44 : 0.28);
		const aoBaseOpacity = num(
			"--ao-base-opacity",
			isLightTheme ? 0.42 : 0.52 + groundZ * 0.22,
		);

		const effectiveSpec = Math.min(1, specOpacity * specBoost);

		/* Координаты рисующего источника и farthest-corner */
		const lightX = rect.left + lx * d;
		const lightY = rect.top + (1 - ly) * d;
		const gradR = Math.hypot(
			Math.max(lightX - rect.left, rect.right - lightX),
			Math.max(lightY - rect.top, rect.bottom - lightY),
		);

		ctx.save();
		ctx.beginPath();
		ctx.arc(cx, cy, r, 0, Math.PI * 2);
		ctx.clip();

		/* --- Слой 6: Базовый объём сферы, терминатор, температура света и рефлекс --- */
		const deltaHue = ((lightHue - h + 540) % 360) - 180;
		const tintedH = (h + deltaHue * tintMix + 360) % 360;
		const tintedL = l + (0.86 - l) * tintMix;
		const tintedC = c + (lightChroma * 0.85 - c) * tintMix;

		const darkL = l * shadeDepth;
		const darkC = c * 1.02;
		const litMix = 0.22 + 0.78 * effectiveSpec;
		const litL = darkL + (tintedL - darkL) * litMix;
		const litC = darkC + (tintedC - darkC) * litMix;
		const litH = h + (((tintedH - h + 540) % 360) - 180) * litMix;

		const specMix = 0.56 * effectiveSpec;
		const highL = Math.min(0.99, litL + (0.97 - litL) * specMix);
		const highC = litC + (lightChroma * 0.55 - litC) * specMix;
		const wallBoost = Math.min(0.06, Math.abs(lx - 0.5) * 0.14);
		const reflexL = l * (shadeDepth + 0.05 * specOpacity + wallBoost);

		const g1 = Math.min(0.92, (0.14 + lz * 0.05) * lightSpread);
		const g2 = Math.min(0.95, (0.5 + lz * 0.06) * lightSpread);
		const g3 = Math.min(0.98, (0.84 + lz * 0.04) * lightSpread);

		const baseGrad = ctx.createRadialGradient(
			lightX,
			lightY,
			0,
			lightX,
			lightY,
			gradR,
		);
		baseGrad.addColorStop(
			0,
			`oklch(${highL.toFixed(4)} ${highC.toFixed(4)} ${litH.toFixed(2)})`,
		);
		baseGrad.addColorStop(
			g1,
			`oklch(${litL.toFixed(4)} ${litC.toFixed(4)} ${litH.toFixed(2)})`,
		);
		baseGrad.addColorStop(
			g2,
			`oklch(${darkL.toFixed(4)} ${darkC.toFixed(4)} ${h})`,
		);
		baseGrad.addColorStop(
			g3,
			`oklch(${(darkL * 0.82).toFixed(4)} ${darkC.toFixed(4)} ${h})`,
		);
		baseGrad.addColorStop(
			1,
			`oklch(${reflexL.toFixed(4)} ${(c * 0.85).toFixed(4)} ${h})`,
		);
		ctx.fillStyle = baseGrad;
		ctx.fillRect(rect.left, rect.top, d, d);

		/* --- Слой 5: Цветовой поток пресета света --- */
		if (overlayAlpha > 0 && effectiveSpec > 0.01) {
			const washGrad = ctx.createRadialGradient(
				lightX,
				lightY,
				0,
				lightX,
				lightY,
				gradR,
			);
			washGrad.addColorStop(
				0,
				`oklch(0.78 ${lightChroma} ${lightHue} / ${(overlayAlpha * 1.35 * effectiveSpec).toFixed(3)})`,
			);
			washGrad.addColorStop(
				0.38,
				`oklch(0.68 ${lightChroma} ${lightHue} / ${(overlayAlpha * 0.75 * effectiveSpec).toFixed(3)})`,
			);
			washGrad.addColorStop(0.78, `oklch(0.58 ${lightChroma} ${lightHue} / 0)`);
			washGrad.addColorStop(1, `oklch(0.58 ${lightChroma} ${lightHue} / 0)`);
			ctx.fillStyle = washGrad;
			ctx.fillRect(rect.left, rect.top, d, d);
		}

		/* --- Слой 4: Эллиптический френелевский спекулярный блик --- */
		if (effectiveSpec > 0.01) {
			const edgeX = Math.min(0.85, Math.abs(lx - 0.5) * 1.65);
			const edgeY = Math.min(0.85, Math.abs(ly - 0.5) * 1.65);

			const baseSpecR = (0.26 + lz * 0.28) * specSizeMult * d;
			const specRx = Math.max(1, baseSpecR * (1 - edgeX * 0.55 + edgeY * 0.22));
			const specRy = Math.max(1, baseSpecR * (1 - edgeY * 0.6 + edgeX * 0.2));

			const a0 = (0.44 + lz * 0.1) * effectiveSpec;
			const a1 = (0.15 + lz * 0.06) * effectiveSpec;
			const a2 = (0.04 + lz * 0.02) * effectiveSpec;
			const tintC = (lightChroma * 0.65).toFixed(3);

			ctx.save();
			ctx.translate(lightX, lightY);
			ctx.scale(1, specRy / specRx);
			const specGrad = ctx.createRadialGradient(0, 0, 0, 0, 0, specRx);
			specGrad.addColorStop(
				0,
				`oklch(0.97 ${tintC} ${lightHue} / ${a0.toFixed(3)})`,
			);
			specGrad.addColorStop(
				0.26,
				`oklch(0.96 ${tintC} ${lightHue} / ${a1.toFixed(3)})`,
			);
			specGrad.addColorStop(
				0.56,
				`oklch(0.95 ${tintC} ${lightHue} / ${a2.toFixed(3)})`,
			);
			specGrad.addColorStop(1, `oklch(0.95 ${tintC} ${lightHue} / 0)`);
			ctx.fillStyle = specGrad;
			ctx.beginPath();
			ctx.arc(0, 0, specRx, 0, Math.PI * 2);
			ctx.fill();
			ctx.restore();
		}

		/* --- Слой 3: Контровой свет на теневой кромке (Rim Light) --- */
		const rimX = rect.left + (1 - lx) * d;
		const rimY = rect.top + (ly * (1 - lightBack) + 1.06 * lightBack) * d;
		const rimFar = Math.hypot(
			Math.max(rimX - rect.left, rect.right - rimX),
			Math.max(rimY - rect.top, rect.bottom - rimY),
		);
		const rimOpacity = Math.min(
			0.84,
			rimBaseAlpha * (0.35 + 0.65 * specOpacity) + lightBack * 0.36,
		);
		const rimL = (Math.min(0.94, l * 1.42) * 0.38 + 0.94 * 0.62).toFixed(3);
		const rimC = (c * 0.85 * 0.38 + lightChroma * 0.62).toFixed(3);

		const rimGrad = ctx.createRadialGradient(rimX, rimY, 0, rimX, rimY, rimFar);
		rimGrad.addColorStop(0.85, `oklch(${rimL} ${rimC} ${lightHue} / 0)`);
		rimGrad.addColorStop(
			0.925,
			`oklch(${rimL} ${rimC} ${lightHue} / ${(rimOpacity * 0.45).toFixed(3)})`,
		);
		rimGrad.addColorStop(
			0.97,
			`oklch(${rimL} ${rimC} ${lightHue} / ${rimOpacity.toFixed(3)})`,
		);
		rimGrad.addColorStop(
			1,
			`oklch(${rimL} ${rimC} ${lightHue} / ${(rimOpacity * 0.35).toFixed(3)})`,
		);
		ctx.fillStyle = rimGrad;
		ctx.fillRect(rect.left, rect.top, d, d);

		/* --- Слой 2: Деликатный отсвет от стола снизу (Floor Bounce) --- */
		const sizeRem = d / 16;
		const bounceFactor = isLightTheme
			? Math.min(0.16, Math.max(0, (sizeRem - 2.4) * 0.028))
			: Math.min(0.095, Math.max(0, (sizeRem - 2.8) * 0.017));
		const bounceOpacity =
			bounceFactor *
			Math.min(1, Math.max(0.25, ly)) *
			(0.2 + 0.8 * specOpacity);

		if (bounceOpacity > 0.004) {
			const bounceX = rect.left + (0.5 + (lx - 0.5) * 0.32) * d;
			const bounceY = rect.top + 0.87 * d;
			const bounceRx = 0.84 * r;
			const bounceRy = 0.18 * r;
			const bL = Math.min(0.84, l * 1.24).toFixed(3);
			const bC = (c * 0.82).toFixed(3);

			ctx.save();
			ctx.translate(bounceX, bounceY);
			ctx.scale(1, bounceRy / Math.max(1, bounceRx));
			const bounceGrad = ctx.createRadialGradient(0, 0, 0, 0, 0, bounceRx);
			bounceGrad.addColorStop(
				0,
				`oklch(${bL} ${bC} ${h} / ${bounceOpacity.toFixed(3)})`,
			);
			bounceGrad.addColorStop(
				0.5,
				`oklch(${bL} ${bC} ${h} / ${(bounceOpacity * 0.32).toFixed(3)})`,
			);
			bounceGrad.addColorStop(1, `oklch(${bL} ${bC} ${h} / 0)`);
			ctx.fillStyle = bounceGrad;
			ctx.beginPath();
			ctx.arc(0, 0, bounceRx, 0, Math.PI * 2);
			ctx.fill();
			ctx.restore();
		}

		/* --- Слой 1: Контактное затемнение нижней опорной дуги (Contact AO) --- */
		const aoFade = Math.min(1, Math.max(0.15, (ly - 0.14) * 2.2));
		const aoOpacity = aoBaseOpacity * aoFade;
		const aoX = rect.left + (0.5 + (0.5 - lx) * 0.18) * d;
		const aoY = rect.bottom;
		const aoRx = 0.82 * r;
		const aoRy = 0.24 * r;

		ctx.save();
		ctx.translate(aoX, aoY);
		ctx.scale(1, aoRy / Math.max(1, aoRx));
		const aoGrad = ctx.createRadialGradient(0, 0, 0, 0, 0, aoRx);
		aoGrad.addColorStop(
			0,
			`oklch(0.09 ${(c * 0.65).toFixed(3)} ${h} / ${aoOpacity.toFixed(3)})`,
		);
		aoGrad.addColorStop(
			0.24,
			`oklch(0.12 ${(c * 0.6).toFixed(3)} ${h} / ${(aoOpacity * 0.58).toFixed(3)})`,
		);
		aoGrad.addColorStop(
			0.56,
			`oklch(0.16 ${(c * 0.55).toFixed(3)} ${h} / ${(aoOpacity * 0.22).toFixed(3)})`,
		);
		aoGrad.addColorStop(1, `oklch(0.16 ${(c * 0.55).toFixed(3)} ${h} / 0)`);
		ctx.fillStyle = aoGrad;
		ctx.beginPath();
		ctx.arc(0, 0, aoRx, 0, Math.PI * 2);
		ctx.fill();
		ctx.restore();

		/* --- Текстовое значение внутри сферы (с учётом scale() и .sphere__unit) --- */
		const visualScale = el.offsetWidth ? d / el.offsetWidth : 1;
		const fontSize = (parseFloat(cs.fontSize) || 14) * visualScale;
		const fontWeight = cs.fontWeight || "600";
		const unitEl = el.querySelector(".sphere__unit");

		ctx.textAlign = "center";
		ctx.textBaseline = "middle";
		ctx.fillStyle = cs.color || "#f5f5fa";
		ctx.shadowColor = "rgba(0, 0, 0, 0.48)";
		ctx.shadowBlur = Math.max(1.5, fontSize * 0.045);
		ctx.shadowOffsetX = (0.5 - lx) * fontSize * 0.08;
		ctx.shadowOffsetY = Math.max(1, (ly - 0.5) * fontSize * 0.08);

		if (unitEl) {
			const unitText = unitEl.textContent?.trim() ?? "";
			const mainText = (el.firstChild?.textContent ?? "").trim();
			const unitSize = fontSize * 0.62;
			const lineHeight = fontSize * 1.05;
			const unitLineHeight = unitSize * 1.05;
			const totalH = lineHeight + unitLineHeight;
			const topY = cy - totalH / 2;

			if (mainText) {
				ctx.font = `${fontWeight} ${fontSize}px Geologica, sans-serif`;
				ctx.fillText(mainText, cx, topY + lineHeight * 0.52);
			}
			if (unitText) {
				ctx.save();
				ctx.globalAlpha *= 0.9;
				ctx.font = `400 ${unitSize}px Geologica, sans-serif`;
				ctx.fillText(unitText, cx, topY + lineHeight + unitLineHeight * 0.5);
				ctx.restore();
			}
		} else {
			const label = el.textContent?.trim();
			if (label) {
				ctx.font = `${fontWeight} ${fontSize}px Geologica, sans-serif`;
				ctx.fillText(label, cx, cy + fontSize * 0.04);
			}
		}

		ctx.restore();
	}
}
