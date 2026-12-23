/* ==========================================================================
   SHADOW CANVAS — ОПТИЧЕСКИЙ ДВИЖОК ТЕНЕЙ И РЕФЛЕКСОВ СЦЕНЫ
   ========================================================================== */
export default class ShadowCanvas {
	/* --- 1.1. Приватные поля и состояние слоёв --- */
	#container;
	#floorCanvas;
	#floorCtx;
	#sphereCanvas;
	#sphereCtx;
	#dpr = 1;
	#width = 0;
	#height = 0;
	#colorCache = new WeakMap();
	#resizeObserver;

	/* ==========================================================================
	   1. ИНИЦИАЛИЗАЦИЯ И ЖИЗНЕННЫЙ ЦИКЛ СЛОЁВ
	   ========================================================================== */
	constructor(spheresContainer) {
		this.#container = spheresContainer;

		this.#floorCanvas = this.#createLayer("shadows-canvas", "0");
		this.#sphereCanvas = this.#createLayer("occlusion-canvas", "2");

		spheresContainer.parentElement?.insertBefore(
			this.#floorCanvas,
			spheresContainer,
		);
		spheresContainer.after(this.#sphereCanvas);

		this.#floorCtx = this.#floorCanvas.getContext("2d");
		this.#sphereCtx = this.#sphereCanvas.getContext("2d");

		this.#syncSize();
		this.#resizeObserver = new ResizeObserver(() => this.#syncSize());
		this.#resizeObserver.observe(document.documentElement);
	}

	destroy() {
		this.#resizeObserver?.disconnect();
		this.#floorCanvas?.remove();
		this.#sphereCanvas?.remove();
		this.#floorCanvas = null;
		this.#floorCtx = null;
		this.#sphereCanvas = null;
		this.#sphereCtx = null;
		this.#container = null;
	}

	#createLayer(className, zIndex) {
		const canvas = document.createElement("canvas");
		canvas.className = className;
		canvas.setAttribute("aria-hidden", "true");
		Object.assign(canvas.style, {
			position: "fixed",
			inset: "0",
			width: "100%",
			height: "100%",
			pointerEvents: "none",
			zIndex,
		});
		return canvas;
	}

	/* ==========================================================================
	   2. ГЛАВНЫЙ ЦИКЛ РАСЧЁТА СЦЕНЫ И КАДРОВОЙ ОТРИСОВКИ
	   ========================================================================== */
	render(globalLight, localLights = null) {
		if (
			!this.#floorCtx ||
			!this.#sphereCtx ||
			!this.#container ||
			!this.#width ||
			!this.#height
		) {
			return;
		}

		this.#floorCtx.clearRect(0, 0, this.#width, this.#height);
		this.#sphereCtx.clearRect(0, 0, this.#width, this.#height);

		const spheres = this.#container.children;
		const total = spheres.length;
		if (!total) return;

		const isLightTheme = document.body.dataset.theme === "light";
		const layerInverted =
			this.#container.style.getPropertyValue("--layer-order") === "1";

		/* --- 2.1. Сбор геометрии, опорной плоскости и 3D-векторов света --- */
		const rawItems = [];
		let baselineY = 0;

		for (let i = 0; i < total; i++) {
			const el = spheres[i];
			const widthPx = el.offsetWidth;
			if (!widthPx) continue;

			const rect = el.getBoundingClientRect();
			const isHovered = el.matches(":hover");
			const isPinned = el.classList.contains("is-pinned");
			const isLegendActive = el.classList.contains("legend-active");
			const isRaised = isHovered || isPinned || isLegendActive;

			if (!isRaised && rect.bottom > baselineY) {
				baselineY = rect.bottom;
			}

			rawItems.push({ el, i, widthPx, rect, isHovered, isPinned, isRaised });
		}

		if (!baselineY && rawItems.length) {
			baselineY = Math.max(...rawItems.map(item => item.rect.bottom));
		}

		const items = rawItems.map(
			({ el, i, widthPx, rect, isHovered, isPinned, isRaised }) => {
				const light = localLights?.get(el) ?? globalLight;

				const rayX = (0.5 - light.x) * 2.8;
				const rayY = (light.y - 0.5) * 1.8;
				const floorLightY = light.floorY ?? light.y;

				const baseDepth =
					total > 1 ? (layerInverted ? total - 1 - i : i) / (total - 1) : 0.5;
				const planeOffset = (baseDepth - 0.5) * 2.5;
				const zRank = isPinned && isHovered ? 1000 : baseDepth * 100;

				const radius = widthPx / 2;
				const currentRadius = rect.width / 2;
				const baseCenterX = rect.left + rect.width / 2;
				const currentCenterY = rect.top + rect.height / 2;

				const floorY = baselineY + planeOffset;
				const liftPx = Math.max(0, floorY - rect.bottom);
				const liftFactor = Math.min(1, liftPx / Math.max(12, radius * 0.65));

				return {
					el,
					zRank,
					baseCenterX,
					currentCenterY,
					floorY,
					radius,
					currentRadius,
					isRaised,
					liftFactor,
					specular: 1,
					lightX: light.x,
					lightY: light.y,
					floorLightY,
					rayX,
					rayY,
					parsedColor: this.#getParsedColor(el),
				};
			},
		);

		/* --- 2.2. Проход 1: Затмение бликов на затенённых сферах --- */
		this.#updateSpecularOcclusion(items);

		/* --- 2.3. Проход 2: Перспективные студийные тени на полу --- */
		for (const item of items) {
			this.#drawFloorShadow(this.#floorCtx, item, isLightTheme);
		}

		/* --- 2.4. Проход 3: Взаимные тени и цветовой рефлекс между сферами --- */
		this.#drawNeighborOcclusion(this.#sphereCtx, items, isLightTheme);
	}

	/* ==========================================================================
	   3. РАСЧЁТ ЗАТМЕНИЯ БЛИКОВ В ТЕНИ СОСЕДНИХ ГИГАНТОВ (SPECULAR OCCLUSION)
	   ========================================================================== */
	#updateSpecularOcclusion(items) {
		for (let i = 0; i < items.length; i++) {
			const target = items[i];
			if (target.isRaised) {
				target.specular = 1;
				target.el.style.setProperty("--specular-opacity", "1");
				continue;
			}

			let minSpecular = 1;
			for (let j = 0; j < items.length; j++) {
				if (i === j) continue;
				const blocker = items[j];
				if (blocker.currentRadius <= target.currentRadius * 1.15) continue;

				const isBlockerBehind = blocker.zRank < target.zRank;
				const zExposure = isBlockerBehind
					? Math.max(0, Math.min(0.45, (Math.abs(target.rayX) - 0.85) * 0.45))
					: 1;

				if (zExposure <= 0.02) continue;

				const shadowCenter =
					blocker.baseCenterX + blocker.rayX * blocker.currentRadius * 0.85;
				const dist = Math.abs(target.baseCenterX - shadowCenter);

				const heightAttenuation = 1 - blocker.liftFactor * 0.35;
				const umbra = blocker.currentRadius * 0.82 * heightAttenuation;
				const penumbra = blocker.currentRadius * 1.7 * heightAttenuation;

				let rawOcclusion = 0;
				if (dist <= umbra) {
					rawOcclusion = heightAttenuation;
				} else if (dist < penumbra) {
					const t = (dist - umbra) / (penumbra - umbra);
					const smooth = t * t * (3 - 2 * t);
					rawOcclusion = heightAttenuation * (1 - smooth);
				}

				const factor = 1 - rawOcclusion * zExposure;
				if (factor < minSpecular) minSpecular = factor;
			}

			target.specular = minSpecular;
			target.el.style.setProperty("--specular-opacity", minSpecular.toFixed(2));
		}
	}

	/* ==========================================================================
	   4. ВЗАИМНЫЕ ТЕНИ И ЦВЕТОВОЙ РЕФЛЕКС МЕЖДУ СФЕРАМИ (NEIGHBOR OCCLUSION)
	   ========================================================================== */
	#drawNeighborOcclusion(ctx, items, isLightTheme) {
		const sorted = [...items].sort((a, b) => a.zRank - b.zRank);

		for (let i = 0; i < sorted.length; i++) {
			const receiver = sorted[i];
			const lightIntensity = Math.max(
				0.32,
				Math.min(1, (receiver.lightY - 0.1) * 1.35),
			);
			const occluders = [];
			const bouncers = [];

			for (let j = i + 1; j < sorted.length; j++) {
				const caster = sorted[j];
				const zGap = Math.max(
					0.15,
					Math.min(1, (caster.zRank - receiver.zRank) / 40),
				);

				const liftShift = 1 + caster.liftFactor * 0.25;
				const shadowOffsetX =
					caster.rayX * caster.currentRadius * 0.32 * zGap * liftShift;
				const shadowOffsetY =
					caster.rayY * caster.currentRadius * 0.26 * zGap * liftShift;

				const shadowX = caster.baseCenterX + shadowOffsetX;
				const shadowY = caster.currentCenterY + shadowOffsetY;
				const shadowR =
					caster.currentRadius * (1.04 + caster.liftFactor * 0.08);

				const dist = Math.hypot(
					shadowX - receiver.baseCenterX,
					shadowY - receiver.currentCenterY,
				);

				if (dist < receiver.currentRadius + shadowR * 1.18) {
					const casterStrength =
						(0.35 + 0.65 * (caster.specular ?? 1)) *
						(1 - caster.liftFactor * 0.45);
					occluders.push({ shadowX, shadowY, shadowR, casterStrength });
				}

				const centerDist = Math.hypot(
					caster.baseCenterX - receiver.baseCenterX,
					caster.currentCenterY - receiver.currentCenterY,
				);
				const bounceReach =
					receiver.currentRadius + caster.currentRadius * 1.32;
				if (centerDist < bounceReach && caster.parsedColor.chroma !== null) {
					const proximity =
						(1 - centerDist / bounceReach) *
						(0.25 + 0.75 * (caster.specular ?? 1));
					if (proximity > 0.03) {
						bouncers.push({ caster, proximity });
					}
				}
			}

			if (!occluders.length && !bouncers.length) continue;

			ctx.save();
			ctx.beginPath();
			ctx.arc(
				receiver.baseCenterX,
				receiver.currentCenterY,
				receiver.currentRadius - 0.5,
				0,
				Math.PI * 2,
			);
			ctx.clip();

			const baseShadowL = isLightTheme ? 0.16 : 0.06;
			const chromaMult = isLightTheme ? 0.28 : 0.42;

			for (const { shadowX, shadowY, shadowR, casterStrength } of occluders) {
				const outerR = shadowR * 1.18;
				const grad = ctx.createRadialGradient(
					shadowX,
					shadowY,
					shadowR * 0.42,
					shadowX,
					shadowY,
					outerR,
				);
				const alpha =
					(isLightTheme ? 0.52 : 0.68) * lightIntensity * casterStrength;
				const c = receiver.parsedColor;

				grad.addColorStop(
					0,
					this.#formatOklch(c, baseShadowL, alpha, chromaMult),
				);
				grad.addColorStop(
					0.55,
					this.#formatOklch(c, baseShadowL + 0.02, alpha * 0.72, chromaMult),
				);
				grad.addColorStop(
					0.82,
					this.#formatOklch(c, baseShadowL + 0.04, alpha * 0.28, chromaMult),
				);
				grad.addColorStop(
					1,
					this.#formatOklch(c, baseShadowL + 0.05, 0, chromaMult),
				);

				ctx.fillStyle = grad;
				ctx.beginPath();
				ctx.arc(shadowX, shadowY, outerR, 0, Math.PI * 2);
				ctx.fill();
			}

			if (bouncers.length) {
				ctx.globalCompositeOperation = "screen";
				for (const { caster, proximity } of bouncers) {
					const bounceR = caster.currentRadius * 1.24;
					const bounceAlpha = Math.min(
						isLightTheme ? 0.16 : 0.24,
						proximity * 0.3 * lightIntensity,
					);
					const grad = ctx.createRadialGradient(
						caster.baseCenterX,
						caster.currentCenterY,
						caster.currentRadius * 0.85,
						caster.baseCenterX,
						caster.currentCenterY,
						bounceR,
					);
					grad.addColorStop(
						0,
						this.#formatOklch(caster.parsedColor, 0.78, bounceAlpha, 0.95),
					);
					grad.addColorStop(
						0.55,
						this.#formatOklch(
							caster.parsedColor,
							0.72,
							bounceAlpha * 0.45,
							0.85,
						),
					);
					grad.addColorStop(
						1,
						this.#formatOklch(caster.parsedColor, 0.72, 0, 0.85),
					);

					ctx.fillStyle = grad;
					ctx.beginPath();
					ctx.arc(
						caster.baseCenterX,
						caster.currentCenterY,
						bounceR,
						0,
						Math.PI * 2,
					);
					ctx.fill();
				}
			}

			ctx.restore();

			ctx.save();
			ctx.globalCompositeOperation = "destination-out";
			for (let j = i + 1; j < sorted.length; j++) {
				const front = sorted[j];
				ctx.beginPath();
				ctx.arc(
					front.baseCenterX,
					front.currentCenterY,
					front.currentRadius,
					0,
					Math.PI * 2,
				);
				ctx.fill();
			}
			ctx.restore();
		}
	}

	/* ==========================================================================
	   5. ПЕРСПЕКТИВНЫЕ СТУДИЙНЫЕ ТЕНИ НА ПОЛУ (ПРОЕКЦИЯ НА ПЛОСКОСТЬ СТОЛА)
	   ========================================================================== */
	#drawFloorShadow(ctx, item, isLightTheme) {
		const {
			baseCenterX,
			floorY,
			radius,
			liftFactor,
			lightX,
			floorLightY,
			parsedColor,
		} = item;

		const coreL = isLightTheme ? 0.22 : 0.02;
		const midL = isLightTheme ? 0.28 : 0.04;
		const edgeL = isLightTheme ? 0.34 : 0.07;
		const chromaScale = isLightTheme ? 0.18 : 0.32;
		const themeAlphaScale = isLightTheme ? 0.62 : 1;

		/* --- 5.1. Вектор перспективной проекции и веера на плоскости стола --- */
		const sizeScale = Math.min(1, Math.pow(radius / 52, 0.72));
		const rayX = (0.5 - lightX) * 3.1;
		const depthDelta = floorLightY - 0.74;
		const elevation = Math.max(0.28, Math.min(0.98, floorLightY));
		const frontFade = Math.max(0.18, Math.min(1, (floorLightY - 0.26) * 2.3));

		const lowSunStretch = 1 + Math.pow(1 - elevation, 1.4) * 1.35;
		const backStretch = 1 + Math.max(0, depthDelta) * 1.55;
		const lengthMult = lowSunStretch * backStretch * (0.52 + 0.48 * sizeScale);

		const tipOffsetX = rayX * radius * 1.55 * lengthMult;
		const tipOffsetY = depthDelta * radius * 1.05 * (0.65 + 0.35 * sizeScale);

		const spreadMult = 1 + liftFactor * 0.38;
		const groundContact = 1 - liftFactor;

		/* --- 5.2. Единый перспективный конус полутени вдоль луча --- */
		const steps = 5;
		const basePlumeAlpha = isLightTheme ? 0.42 : 0.68;
		const plumeAlpha =
			(basePlumeAlpha - liftFactor * 0.22) *
			(0.75 + 0.25 * elevation) *
			frontFade *
			themeAlphaScale;

		const backSquash =
			depthDelta < 0 ? Math.max(0.55, 1 + depthDelta * 1.1) : 1;
		const baseLift = depthDelta < 0 ? depthDelta * radius * 0.16 : 0;

		ctx.save();
		for (let s = steps; s >= 1; s--) {
			const t = s / steps;
			const posT = Math.pow(t, 1.15);

			const cx = baseCenterX + tipOffsetX * posT;
			const cy = floorY - radius * 0.015 + baseLift + tipOffsetY * posT;

			const rx = radius * (0.82 + t * 0.64 * lengthMult) * spreadMult;
			const ry = rx * (0.24 + Math.max(0, depthDelta) * 0.08) * backSquash;
			const falloff = Math.pow(1 - t, 1.15);
			const stepAlpha = (plumeAlpha / steps) * 3.4 * (0.22 + 0.78 * falloff);

			if (stepAlpha <= 0.004) continue;

			ctx.save();
			ctx.translate(cx, cy);
			ctx.scale(1, ry / Math.max(1, rx));

			const grad = ctx.createRadialGradient(0, 0, rx * 0.05, 0, 0, rx);
			grad.addColorStop(
				0,
				this.#formatOklch(parsedColor, midL, stepAlpha, chromaScale),
			);
			grad.addColorStop(
				0.52,
				this.#formatOklch(parsedColor, edgeL, stepAlpha * 0.48, chromaScale),
			);
			grad.addColorStop(
				1,
				this.#formatOklch(parsedColor, edgeL, 0, chromaScale),
			);

			ctx.fillStyle = grad;
			ctx.beginPath();
			ctx.arc(0, 0, rx, 0, Math.PI * 2);
			ctx.fill();
			ctx.restore();
		}
		ctx.restore();

		/* --- 5.3. Тонкая контактная линия касания шара со столом --- */
		if (groundContact > 0.05) {
			const contactRx = radius * 0.56;
			const contactRy = Math.max(1.5, radius * 0.045);
			const contactAlpha =
				(isLightTheme ? 0.52 : 0.78) *
				groundContact *
				(0.45 + 0.55 * frontFade) *
				themeAlphaScale;

			ctx.save();
			ctx.translate(baseCenterX, floorY - contactRy * 0.2);
			ctx.scale(1, contactRy / Math.max(1, contactRx));

			const contactGrad = ctx.createRadialGradient(0, 0, 0, 0, 0, contactRx);
			contactGrad.addColorStop(
				0,
				this.#formatOklch(parsedColor, coreL, contactAlpha, chromaScale * 0.6),
			);
			contactGrad.addColorStop(
				0.55,
				this.#formatOklch(
					parsedColor,
					midL,
					contactAlpha * 0.3,
					chromaScale * 0.6,
				),
			);
			contactGrad.addColorStop(
				1,
				this.#formatOklch(parsedColor, edgeL, 0, chromaScale * 0.6),
			);

			ctx.fillStyle = contactGrad;
			ctx.beginPath();
			ctx.arc(0, 0, contactRx, 0, Math.PI * 2);
			ctx.fill();
			ctx.restore();
		}
	}

	/* ==========================================================================
	   6. УТИЛИТЫ ЦВЕТА (OKLCH КЭШ) И СИНХРОНИЗАЦИЯ РАЗМЕРОВ VIEWPORT
	   ========================================================================== */
	#getParsedColor(el) {
		const raw = el.style.getPropertyValue("--c-main");
		const cached = this.#colorCache.get(el);
		if (cached && cached.raw === raw) return cached;

		const match = raw.match(/oklch\(\s*([\d.]+)\s+([\d.]+)\s+([\d.]+)/i);
		const parsed = match
			? {
					raw,
					chroma: parseFloat(match[2]),
					hue: parseFloat(match[3]).toFixed(1),
				}
			: { raw, chroma: null, hue: "278" };

		this.#colorCache.set(el, parsed);
		return parsed;
	}

	#formatOklch(parsed, lightness, alpha, chromaScale) {
		if (parsed.chroma === null) {
			return `rgba(24, 24, 36, ${alpha.toFixed(3)})`;
		}
		const c = (parsed.chroma * chromaScale).toFixed(3);
		return `oklch(${lightness} ${c} ${parsed.hue} / ${alpha.toFixed(3)})`;
	}

	#syncSize() {
		if (!this.#floorCanvas || !this.#sphereCanvas) return;
		this.#dpr = 1;
		this.#width = document.documentElement.clientWidth;
		this.#height = document.documentElement.clientHeight;

		for (const canvas of [this.#floorCanvas, this.#sphereCanvas]) {
			canvas.width = Math.round(this.#width * this.#dpr);
			canvas.height = Math.round(this.#height * this.#dpr);
		}
		this.#floorCtx?.setTransform(this.#dpr, 0, 0, this.#dpr, 0, 0);
		this.#sphereCtx?.setTransform(this.#dpr, 0, 0, this.#dpr, 0, 0);
	}
}
