/* ==========================================================================
   SHADOW CANVAS — ОПТИЧЕСКИЙ ДВИЖОК ТЕНЕЙ И РЕФЛЕКСОВ СЦЕНЫ
   ========================================================================== */
import ColorConverter from "../data/ColorConverter.js";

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
	#specularCache = new WeakMap();
	#occludeCache = new WeakMap();
	#lastFrame = null;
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
		this.#occludeCache = new WeakMap();
		this.#lastFrame = null;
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
	render(globalLight, snapshot = null) {
		this.#lastFrame = { globalLight, snapshot };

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

		const measured = snapshot?.items;
		const count = measured?.length ?? 0;
		if (!count) return;

		const power = globalLight?.power ?? 1;
		const isLightTheme = document.body.dataset.theme === "quartz";

		/* --- 2.1. Построение 3D-дескрипторов сфер из готового снимка геометрии --- */
		const items = new Array(count);
		for (let i = 0; i < count; i++) {
			const m = measured[i];
			const {
				el,
				widthPx,
				rect,
				groundX,
				groundY,
				groundZ,
				liftPx,
				isHovered,
				isPinned,
				light: localLight,
			} = m;
			const light = localLight ?? globalLight;

			const rayX = (0.5 - light.x) * 2.8;
			const rayY = (light.y - 0.5) * 1.8;
			const floorLightY = light.floorY ?? light.y;
			const backAmount = light.back ?? globalLight?.back ?? 0;

			const frontness = 1 - groundZ;
			const planeOffset = (frontness - 0.5) * 2.5;
			const zRank = frontness * 100;

			const baseRadius = widthPx * 0.5;
			const currentRadius = rect.width * 0.5;
			const baseCenterX = groundX ?? rect.left + currentRadius;
			const currentCenterY = rect.top + rect.height * 0.5;

			const isFocusTarget = Boolean(
				isHovered || el.classList.contains("legend-active"),
			);
			const isRaised = Boolean(
				localLight && (isFocusTarget || isPinned || liftPx > 1.5),
			);
			const floorY = (groundY ?? rect.bottom) + planeOffset;
			const liftAmount = liftPx ?? 0;
			const liftFactor = Math.min(1, liftAmount / 42);
			const radius =
				baseRadius + (currentRadius - baseRadius) * (1 - liftFactor * 0.35);

			items[i] = {
				el,
				zRank,
				groundZ,
				baseCenterX,
				currentCenterY,
				floorY,
				radius,
				currentRadius,
				isFocusTarget,
				isRaised,
				liftPx: liftAmount,
				liftFactor,
				specular: 1,
				lightX: light.x,
				lightY: light.y,
				lightZ: light.z ?? globalLight?.z ?? 0.65,
				floorLightY,
				backAmount,
				rayX,
				rayY,
				parsedColor: this.#getParsedColor(el),
			};
		}

		this.#updateOccludingSpheres(items);

		/* --- 2.2. Проход 1: Затмение бликов на затенённых сферах --- */
		this.#updateSpecularOcclusion(items, power);

		/* --- 2.3. Проход 2: Отражения на столе и перспективные студийные тени --- */
		const lightPreset = this.#container.dataset.light || "studio";
		this.#floorCtx.save();
		this.#floorCtx.globalAlpha = power;
		for (let i = 0; i < count; i++) {
			const it = items[i];
			if (
				it.baseCenterX + it.radius * 3.2 < 0 ||
				it.baseCenterX - it.radius * 3.2 > this.#width
			) {
				continue;
			}
			this.#drawFloorReflection(this.#floorCtx, it, isLightTheme, lightPreset);
		}
		for (let i = 0; i < count; i++) {
			const it = items[i];
			if (
				it.baseCenterX + it.radius * 3.2 < 0 ||
				it.baseCenterX - it.radius * 3.2 > this.#width
			) {
				continue;
			}
			this.#drawFloorShadow(this.#floorCtx, it, isLightTheme);
		}
		this.#floorCtx.restore();

		/* --- 2.4. Проход 3: Взаимные тени и цветовой рефлекс между сферами --- */
		this.#sphereCtx.save();
		this.#sphereCtx.globalAlpha = power;
		this.#drawNeighborOcclusion(this.#sphereCtx, items, isLightTheme);
		this.#sphereCtx.restore();
	}

	#updateOccludingSpheres(items) {
		const raisedItems = [];
		for (let i = 0; i < items.length; i++) {
			if (items[i].isRaised) raisedItems.push(items[i]);
		}

		for (let i = 0; i < items.length; i++) {
			const item = items[i];
			let shouldFade = false;

			if (!item.isFocusTarget && raisedItems.length > 0) {
				for (let j = 0; j < raisedItems.length; j++) {
					const raised = raisedItems[j];
					if (raised === item || item.zRank <= raised.zRank) continue;

					const maxDist =
						(raised.currentRadius + item.currentRadius) *
						(item.isRaised ? 0.85 : 0.92);
					const dx = item.baseCenterX - raised.baseCenterX;
					if (Math.abs(dx) >= maxDist) continue;

					const dy = item.currentCenterY - raised.currentCenterY;
					if (dx * dx + dy * dy < maxDist * maxDist) {
						shouldFade = true;
						break;
					}
				}
			}

			if (this.#occludeCache.get(item.el) !== shouldFade) {
				this.#occludeCache.set(item.el, shouldFade);
				item.el.classList.toggle("is-occluding", shouldFade);
			}
		}
	}

	/* ==========================================================================
	   3. РАСЧЁТ ЗАТМЕНИЯ БЛИКОВ В ТЕНИ СОСЕДНИХ ГИГАНТОВ (SPECULAR OCCLUSION)
	   ========================================================================== */
	#updateSpecularOcclusion(items, power = 1) {
		for (let i = 0; i < items.length; i++) {
			const target = items[i];
			if (target.isRaised) {
				target.specular = power;
				this.#setSpecularProperty(target.el, power.toFixed(2));
				continue;
			}

			const backFactor = Math.min(1, target.backAmount ?? 0);
			const litEdgeX =
				target.baseCenterX +
				(target.lightX - 0.5) * target.currentRadius * 0.72;
			let minSpecular = 1;

			for (let j = 0; j < items.length; j++) {
				if (i === j) continue;
				const blocker = items[j];
				if (blocker.currentRadius < target.currentRadius * 0.55) continue;

				const isBlockerBehind = blocker.zRank < target.zRank;
				const sideExposure = Math.max(
					0,
					Math.min(0.45, (Math.abs(target.rayX) - 0.85) * 0.45),
				);
				const frontLightExposure = isBlockerBehind ? sideExposure : 1;
				const backLightExposure = isBlockerBehind ? 1 : sideExposure;
				const zExposure =
					frontLightExposure * (1 - backFactor) +
					backLightExposure * backFactor;

				if (zExposure <= 0.02) continue;

				const shadowCenterX =
					blocker.baseCenterX + blocker.rayX * blocker.currentRadius * 0.58;
				const shadowCenterY =
					blocker.currentCenterY + blocker.rayY * blocker.currentRadius * 0.5;

				const distCenter = Math.hypot(
					target.baseCenterX - shadowCenterX,
					target.currentCenterY - shadowCenterY,
				);
				const distLitEdge = Math.hypot(
					litEdgeX - shadowCenterX,
					target.currentCenterY - shadowCenterY,
				);
				const dist = Math.min(distCenter, distLitEdge * 1.15);

				const radiusRatio = Math.min(
					1,
					blocker.currentRadius / Math.max(1, target.currentRadius),
				);
				const areaCoverage = radiusRatio * radiusRatio;
				const liftDamp = 1 - blocker.liftFactor * 0.35;
				const maxOcclusion = liftDamp * areaCoverage;

				const umbra =
					(blocker.currentRadius + target.currentRadius * 0.2) *
					0.78 *
					liftDamp;
				const penumbra =
					(blocker.currentRadius + target.currentRadius * 0.62) *
					1.28 *
					liftDamp;

				let rawOcclusion = 0;
				if (dist <= umbra) {
					rawOcclusion = maxOcclusion;
				} else if (dist < penumbra) {
					const t = (dist - umbra) / (penumbra - umbra);
					const smooth = t * t * (3 - 2 * t);
					rawOcclusion = maxOcclusion * (1 - smooth);
				}

				const factor = 1 - rawOcclusion * zExposure;
				if (factor < minSpecular) minSpecular = factor;
			}

			const effective = minSpecular * power;
			target.specular = effective;
			this.#setSpecularProperty(target.el, effective.toFixed(2));
		}
	}

	#setSpecularProperty(el, formattedValue) {
		if (this.#specularCache.get(el) === formattedValue) return;
		this.#specularCache.set(el, formattedValue);
		el.style.setProperty("--specular-opacity", formattedValue);
	}

	/* ==========================================================================
	   4. ВЗАИМНЫЕ ТЕНИ И ЦВЕТОВОЙ РЕФЛЕКС МЕЖДУ СФЕРАМИ (NEIGHBOR OCCLUSION)
	   ========================================================================== */
	#drawNeighborOcclusion(ctx, items, isLightTheme) {
		const sorted = [...items].sort((a, b) => a.zRank - b.zRank);
		const baseShadowL = isLightTheme ? 0.16 : 0.06;
		const chromaMult = isLightTheme ? 0.28 : 0.42;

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
					0.48,
					Math.min(1, (caster.zRank - receiver.zRank) / 35),
				);

				const liftShift = 1 + caster.liftFactor * 0.25;
				const shadowX =
					caster.baseCenterX +
					caster.rayX * caster.currentRadius * 0.32 * zGap * liftShift;
				const shadowY =
					caster.currentCenterY +
					caster.rayY * caster.currentRadius * 0.26 * zGap * liftShift;
				const shadowR =
					caster.currentRadius * (1.04 + caster.liftFactor * 0.08);

				const maxShadowDist = receiver.currentRadius + shadowR * 1.18;
				const sdx = shadowX - receiver.baseCenterX;
				const sdy = shadowY - receiver.currentCenterY;
				if (sdx * sdx + sdy * sdy < maxShadowDist * maxShadowDist) {
					const casterStrength =
						(0.35 + 0.65 * (caster.specular ?? 1)) *
						(1 - caster.liftFactor * 0.45);
					occluders.push({ shadowX, shadowY, shadowR, casterStrength });
				}

				if (caster.parsedColor.chroma !== null) {
					const bounceReach =
						receiver.currentRadius + caster.currentRadius * 1.32;
					const bdx = caster.baseCenterX - receiver.baseCenterX;
					const bdy = caster.currentCenterY - receiver.currentCenterY;
					const distSq = bdx * bdx + bdy * bdy;
					if (distSq < bounceReach * bounceReach) {
						const proximity =
							(1 - Math.sqrt(distSq) / bounceReach) *
							(0.25 + 0.75 * (caster.specular ?? 1));
						if (proximity > 0.03) {
							bouncers.push({ caster, proximity });
						}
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

			for (let k = 0; k < occluders.length; k++) {
				const { shadowX, shadowY, shadowR, casterStrength } = occluders[k];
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
				for (let k = 0; k < bouncers.length; k++) {
					const { caster, proximity } = bouncers[k];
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

			let hasFrontOverlap = false;
			for (let j = i + 1; j < sorted.length; j++) {
				const front = sorted[j];
				const dx = front.baseCenterX - receiver.baseCenterX;
				const dy = front.currentCenterY - receiver.currentCenterY;
				const sumR = receiver.currentRadius + front.currentRadius;
				if (dx * dx + dy * dy < sumR * sumR) {
					hasFrontOverlap = true;
					break;
				}
			}

			if (hasFrontOverlap) {
				ctx.save();
				ctx.globalCompositeOperation = "destination-out";
				for (let j = i + 1; j < sorted.length; j++) {
					const front = sorted[j];
					const dx = front.baseCenterX - receiver.baseCenterX;
					const dy = front.currentCenterY - receiver.currentCenterY;
					const sumR = receiver.currentRadius + front.currentRadius;
					if (dx * dx + dy * dy >= sumR * sumR) continue;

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
	}

	/* ==========================================================================
	   5. ОТРАЖЕНИЯ НА СТОЛЕ И ПЕРСПЕКТИВНЫЕ СТУДИЙНЫЕ ТЕНИ НА ПОЛУ
	   ========================================================================== */
	#drawFloorReflection(ctx, item, isLightTheme, lightPreset = "studio") {
		const {
			baseCenterX,
			floorY,
			radius,
			groundZ = 0.5,
			liftFactor,
			specular = 1,
			lightX,
			lightZ = 0.65,
			floorLightY,
			parsedColor,
		} = item;

		if (parsedColor.chroma === null) return;

		const sizeScale = Math.min(1, Math.pow(radius / 46, 0.65));
		const liftDrop = liftFactor * Math.min(28, radius * 0.45);
		const perspSquash = 1 - groundZ * 0.22;

		const lightSideX = (lightX - 0.5) * 2.0;
		const sideAbs = Math.min(1, Math.abs(lightSideX));
		const frontLightFactor = Math.max(
			0.06,
			Math.min(1.25, (0.98 - floorLightY) * 2.1),
		);

		const rx = radius * (0.76 - sideAbs * 0.24 + liftFactor * 0.22);
		const ry =
			radius *
			(0.24 + frontLightFactor * 0.18 + liftFactor * 0.1) *
			perspSquash;

		const cx = baseCenterX + lightSideX * radius * 0.22;
		const cy = floorY + ry * (0.22 + frontLightFactor * 0.3) + liftDrop;

		const proximityBoost = Math.pow(Math.max(0, Math.min(1, lightZ)), 1.5);
		const lightBoost = Math.pow(Math.max(0, specular), 1.35) * proximityBoost;
		const baseAlpha = isLightTheme ? 0.18 : 0.38;
		const alpha =
			baseAlpha *
			(0.45 + 0.55 * sizeScale) *
			(1 - liftFactor * 0.55) *
			(1 - groundZ * 0.16) *
			lightBoost *
			Math.min(1.15, frontLightFactor);

		if (alpha <= 0.006) return;

		ctx.save();
		ctx.globalCompositeOperation = isLightTheme ? "multiply" : "screen";
		ctx.translate(cx, cy);
		ctx.scale(1, ry / Math.max(1, rx));

		const focalX = lightSideX * rx * 0.25;
		const grad = ctx.createRadialGradient(
			focalX,
			-rx * 0.22,
			rx * 0.04,
			0,
			0,
			rx,
		);

		const baseHue = parseFloat(parsedColor.hue) || 278;
		const targetHue =
			lightPreset === "warm" ? 72 : lightPreset === "cool" ? 222 : baseHue;
		const deltaHue = ((targetHue - baseHue + 540) % 360) - 180;
		const tintHue = (baseHue + deltaHue * 0.34 + 360) % 360;
		const tintedColor = {
			chroma: parsedColor.chroma,
			hue: tintHue.toFixed(1),
		};

		const coreL =
			(isLightTheme ? 0.62 : 0.7) + (lightPreset === "warm" ? 0.03 : 0);
		const midL = isLightTheme ? 0.72 : 0.56;
		const chromaMult = isLightTheme ? 0.72 : 0.95;

		grad.addColorStop(
			0,
			this.#formatOklch(tintedColor, coreL, alpha, chromaMult),
		);
		grad.addColorStop(
			0.42,
			this.#formatOklch(tintedColor, midL, alpha * 0.45, chromaMult),
		);
		grad.addColorStop(
			0.8,
			this.#formatOklch(tintedColor, midL, alpha * 0.1, chromaMult),
		);
		grad.addColorStop(1, this.#formatOklch(tintedColor, midL, 0, chromaMult));

		ctx.fillStyle = grad;
		ctx.beginPath();
		ctx.arc(0, 0, rx, 0, Math.PI * 2);
		ctx.fill();
		ctx.restore();
	}

	#drawFloorShadow(ctx, item, isLightTheme) {
		const {
			baseCenterX,
			floorY,
			radius,
			groundZ = 0.5,
			isRaised = false,
			liftPx = 0,
			liftFactor,
			lightX,
			lightZ = 0.65,
			floorLightY,
			parsedColor,
		} = item;

		const coreL = isLightTheme ? 0.2 : 0.015;
		const midL = isLightTheme ? 0.27 : 0.038;
		const edgeL = isLightTheme ? 0.34 : 0.068;
		const chromaScale = isLightTheme ? 0.18 : 0.32;
		const themeAlphaScale = isLightTheme ? 0.62 : 1;
		const depthScale = 1.18 - groundZ * 0.44;

		/* --- 5.1. Вектор перспективной проекции на плоскости стола --- */
		const sizeScale = Math.min(1, Math.pow(radius / 52, 0.72));
		const depthDelta = floorLightY - 0.74;
		const elevation = Math.max(0.28, Math.min(0.98, floorLightY));

		const highAngleDamp = 1 - Math.max(0, depthDelta) * 0.38;
		const backAngleDamp = depthDelta < 0 ? 1 + depthDelta * 0.35 : 1;
		const rayX = (0.5 - lightX) * 2.9 * highAngleDamp * backAngleDamp;

		const lowSunStretch = 1 + Math.pow(1 - elevation, 1.35) * 1.35;
		const backStretch = 1 + Math.abs(depthDelta) * 1.65;
		const lengthMult =
			lowSunStretch * backStretch * (0.52 + 0.48 * sizeScale) * depthScale;

		const tipOffsetX = rayX * radius * 1.5 * lengthMult;
		const depthMult = depthDelta >= 0 ? 1.65 : 1.35;
		const tipOffsetY =
			depthDelta * radius * depthMult * (0.65 + 0.35 * sizeScale) * depthScale;

		const liftShiftX = liftPx * rayX * 0.52;
		const liftShiftY = liftPx * depthDelta * 0.44;

		const softboxSpread = 1.18 - lightZ * 0.28;
		const spreadMult = (1 + liftFactor * 0.65) * softboxSpread;

		/* --- 5.2. Единый конус Umbra -> Penumbra вдоль луча --- */
		const steps =
			isRaised || liftFactor > 0.05 ? 8 : radius < 18 ? 5 : radius < 32 ? 6 : 8;
		const basePlumeAlpha = isLightTheme ? 0.46 : 0.72;
		const plumeAlpha =
			basePlumeAlpha *
			(1 - liftFactor * 0.56) *
			(0.78 + 0.22 * elevation) *
			(1 - groundZ * 0.14) *
			themeAlphaScale;

		const umbraWeight = Math.pow(Math.max(0, 1 - liftFactor), 2.2);
		const perspectiveSquash =
			depthDelta < 0 ? Math.max(0.68, 1 + depthDelta * 0.55) : 1;

		ctx.save();
		for (let s = steps; s >= 1; s--) {
			const t = (s - 0.7) / steps;
			const posT = Math.pow(Math.max(0, t), 1.35);

			const cx = baseCenterX + liftShiftX + tipOffsetX * posT;
			const cy = floorY - radius * 0.015 + liftShiftY + tipOffsetY * posT;

			const umbraTightness = s <= 2 ? 1 - umbraWeight * 0.18 : 1;
			const rx =
				radius *
				(0.68 + posT * 0.72 * lengthMult) *
				spreadMult *
				umbraTightness;
			const ry =
				rx * (0.21 + Math.max(0, depthDelta) * 0.08) * perspectiveSquash;

			const falloff = Math.pow(1 - posT, 1.3);
			const umbraBoost = s <= 2 ? 1 + umbraWeight * (s === 1 ? 0.55 : 0.25) : 1;
			const stepAlpha =
				(plumeAlpha / steps) * 3.4 * (0.14 + 0.86 * falloff) * umbraBoost;

			if (stepAlpha <= 0.004) continue;

			ctx.save();
			ctx.translate(cx, cy);
			ctx.scale(1, ry / Math.max(1, rx));

			const grad = ctx.createRadialGradient(0, 0, rx * 0.04, 0, 0, rx);
			grad.addColorStop(
				0,
				this.#formatOklch(
					parsedColor,
					s <= 2 ? coreL : midL,
					stepAlpha,
					chromaScale,
				),
			);
			grad.addColorStop(
				0.5,
				this.#formatOklch(parsedColor, edgeL, stepAlpha * 0.44, chromaScale),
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
	}

	/* ==========================================================================
	   6. УТИЛИТЫ ЦВЕТА (OKLCH КЭШ) И СИНХРОНИЗАЦИЯ РАЗМЕРОВ VIEWPORT
	   ========================================================================== */
	#getParsedColor(el) {
		const raw = el.style.getPropertyValue("--c-main");
		const cached = this.#colorCache.get(el);
		if (cached && cached.raw === raw) return cached;

		const oklch = ColorConverter.parseOklch(raw);
		const parsed = oklch
			? {
					raw,
					chroma: oklch.c,
					hue: oklch.h.toFixed(1),
				}
			: { raw, chroma: null, hue: "278" };

		this.#colorCache.set(el, parsed);
		return parsed;
	}

	#formatOklch(parsed, lightness, alpha, chromaScale) {
		if (parsed.chroma === null) {
			return `rgba(24, 24, 36, ${alpha.toFixed(3)})`;
		}
		const cacheKey = `${lightness}_${chromaScale}`;
		let prefix = parsed.prefixes?.[cacheKey];
		if (!prefix) {
			const c = (parsed.chroma * chromaScale).toFixed(3);
			prefix = `oklch(${lightness} ${c} ${parsed.hue} / `;
			(parsed.prefixes ??= {})[cacheKey] = prefix;
		}
		return `${prefix}${alpha.toFixed(3)})`;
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

		if (this.#lastFrame) {
			this.render(this.#lastFrame.globalLight, this.#lastFrame.snapshot);
		}
	}
}
