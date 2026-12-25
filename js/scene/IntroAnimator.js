/* ==========================================================================
   INTRO ANIMATOR — ТОРЖЕСТВЕННЫЙ РОЗЖИГ ПРИБОРА, ПОМПЕЗНЫЙ ПРОКАТ И БЛИК
   ========================================================================== */

/**
 * Режиссёрский пульт управления шоу (адаптивный хронометраж до ~8 сек).
 */
const SHOW_CONFIG = Object.freeze({
	defaultPreset: "lowSweep",

	// 1. Фаза розжига прибора
	warmup: {
		initialDarknessPauseMs: 550, // Пауза в полутьме, чтобы рассмотреть силуэты неосвещённых шаров
		ignitionDurationMs: 1150, // Плавный, торжественный розжиг
		postIgnitionPauseMs: 280, // Короткий «вдох» перед началом движения
		initialPower: 0.02, // Начальное тление (0..1)
	},

	// 2. Фаза проката прожектора («генеральский проезд»)
	sweep: {
		baseDurationMs: 5400, // Эталонная длительность проката для экрана 1440px
		speedMultiplier: 1.0, // Ручной множитель скорости
		tailDragFactor: 2.0, // Выраженное торможение после середины
		stopTolerancePx: 32, // Физический допуск в пикселях до края, при котором свет считается вставшим
	},

	// 3. Адаптация под размер вьюпорта
	viewportScaling: {
		referenceWidthPx: 1440, // Эталонная ширина экрана, под которую настроены тайминги
		minDurationScale: 0.82, // На узких экранах ускоряем не более чем на 18% (без суеты)
		maxDurationScale: 1.18, // На широких экранах замедляем не более чем на 18% (укладываемся в ~8 сек)
	},

	// 4. Фаза хрустального блика на легенде
	sheen: {
		pauseAfterStopMs: 220, // Выдержанная пауза после остановки прожектора
		durationMs: 820, // Длительность прохода блика
		entryOverscanPx: 45, // Близкий старт (без пустого пробега до левого края)
		exitOverscanPx: 145, // Дальний вылет за правый край (убирает «застревание» блика в конце)
	},

	presets: Object.freeze({
		lowSweep: Object.freeze({
			startLamp: Object.freeze({ x: 0.08, y: 0.24, z: 0.56 }),
			endLamp: Object.freeze({ x: 0.84, y: 0.24, z: 0.64 }),
		}),
	}),
});

export default class IntroAnimator {
	static #REDUCED_MOTION = window.matchMedia(
		"(prefers-reduced-motion: reduce)",
	);

	#lumen;
	#legendEl;
	#rafId = null;
	#active = false;
	#runGen = 0;

	constructor({ lumen, legendEl = null } = {}) {
		this.#lumen = lumen;
		this.#legendEl = legendEl;
	}

	destroy() {
		this.cancel();
		this.#lumen = null;
		this.#legendEl = null;
	}

	cancel() {
		this.#runGen += 1;
		if (this.#rafId !== null) {
			cancelAnimationFrame(this.#rafId);
			this.#rafId = null;
		}
		if (this.#active) {
			this.#active = false;
			this.#resetLegendSheen();
			this.#lumen?.endIntro();
		}
	}

	async play(presetName = SHOW_CONFIG.defaultPreset) {
		this.cancel();
		const gen = this.#runGen;

		if (!this.#lumen || IntroAnimator.#REDUCED_MOTION.matches) {
			this.#lumen?.endIntro();
			return;
		}

		await document.fonts?.ready;
		if (gen !== this.#runGen || !this.#lumen) return;

		const preset =
			SHOW_CONFIG.presets[presetName] ??
			SHOW_CONFIG.presets[SHOW_CONFIG.defaultPreset];
		if (!preset) return;

		const timeline = this.#buildTimeline(preset);
		const state = {
			lampFinished: false,
			sheenTriggerMs: null,
		};

		this.#active = true;
		this.#lumen.beginIntro(preset.startLamp, SHOW_CONFIG.warmup.initialPower);
		const startTime = performance.now();

		const tick = now => {
			if (!this.#active || gen !== this.#runGen) return;

			const elapsed = now - startTime;

			this.#updateSweepPhase(elapsed, timeline, preset, state);
			const sheenDone = this.#updateSheenPhase(elapsed, state);

			if (!state.lampFinished || !sheenDone) {
				this.#rafId = requestAnimationFrame(tick);
			} else {
				this.#completeShow();
			}
		};

		this.#rafId = requestAnimationFrame(tick);
	}

	/* --------------------------------------------------------------------------
	   Внутренняя логика режиссуры и адаптации под экран
	   -------------------------------------------------------------------------- */

	#getViewportWidth() {
		return (
			window.innerWidth ||
			document.documentElement?.clientWidth ||
			SHOW_CONFIG.viewportScaling.referenceWidthPx
		);
	}

	#buildTimeline(preset) {
		const { warmup, sweep, viewportScaling } = SHOW_CONFIG;
		const viewportWidth = this.#getViewportWidth();

		// Мягкое масштабирование через квадратный корень, чтобы сохранить ощущение «веса»
		const rawRatio = viewportWidth / viewportScaling.referenceWidthPx;
		const clampedScale = Math.min(
			viewportScaling.maxDurationScale,
			Math.max(viewportScaling.minDurationScale, Math.sqrt(rawRatio)),
		);

		const effectiveSweepDurationMs =
			(sweep.baseDurationMs * clampedScale) /
			Math.max(0.1, sweep.speedMultiplier);

		// Переводим физические пиксели допуска в относительный порог пути (0..1)
		const travelDistancePx =
			Math.abs(preset.endLamp.x - preset.startLamp.x) * viewportWidth;
		const visualStopThreshold =
			travelDistancePx > 0
				? Math.max(0.9, 1 - sweep.stopTolerancePx / travelDistancePx)
				: 0.96;

		const warmupStartMs = warmup.initialDarknessPauseMs;
		const warmupEndMs = warmupStartMs + warmup.ignitionDurationMs;
		const sweepStartMs = warmupEndMs + warmup.postIgnitionPauseMs;
		const sweepEndMs = sweepStartMs + effectiveSweepDurationMs;

		return {
			warmupStartMs,
			warmupEndMs,
			sweepStartMs,
			sweepEndMs,
			sweepDurationMs: effectiveSweepDurationMs,
			visualStopThreshold,
		};
	}

	#computeWarmupPower(elapsed, timeline) {
		const { initialPower, ignitionDurationMs } = SHOW_CONFIG.warmup;
		if (elapsed < timeline.warmupStartMs) return initialPower;
		if (elapsed >= timeline.warmupEndMs) return 1;

		const rawT = (elapsed - timeline.warmupStartMs) / ignitionDurationMs;
		return this.#lerp(initialPower, 1, this.#easeInOutCubic(rawT));
	}

	#updateSweepPhase(elapsed, timeline, preset, state) {
		const { startLamp, endLamp } = preset;

		if (elapsed < timeline.sweepStartMs) {
			const power = this.#computeWarmupPower(elapsed, timeline);
			this.#lumen.setVirtualLamp(startLamp, power);
			return;
		}

		if (elapsed < timeline.sweepEndMs) {
			const rawT = (elapsed - timeline.sweepStartMs) / timeline.sweepDurationMs;
			const progress = this.#easeMajesticCoast(
				rawT,
				SHOW_CONFIG.sweep.tailDragFactor,
			);

			this.#lumen.setVirtualLamp(
				{
					x: this.#lerp(startLamp.x, endLamp.x, progress),
					y: this.#lerp(startLamp.y, endLamp.y, progress),
					z: this.#lerp(startLamp.z, endLamp.z, progress),
				},
				1,
			);

			if (
				progress >= timeline.visualStopThreshold &&
				state.sheenTriggerMs === null
			) {
				state.sheenTriggerMs = elapsed + SHOW_CONFIG.sheen.pauseAfterStopMs;
			}
			return;
		}

		if (!state.lampFinished) {
			state.lampFinished = true;
			this.#lumen.setVirtualLamp(endLamp, 1);
			if (state.sheenTriggerMs === null) {
				state.sheenTriggerMs = elapsed + SHOW_CONFIG.sheen.pauseAfterStopMs;
			}
		}
	}

	#updateSheenPhase(elapsed, state) {
		if (state.sheenTriggerMs === null || elapsed < state.sheenTriggerMs) {
			return false;
		}

		const { durationMs } = SHOW_CONFIG.sheen;
		const rawT = Math.min(1, (elapsed - state.sheenTriggerMs) / durationMs);
		this.#renderLegendSweep(rawT);

		return rawT >= 1;
	}

	#completeShow() {
		this.#rafId = null;
		this.#active = false;
		this.#resetLegendSheen();
		this.#lumen?.endIntro();
	}

	/* --------------------------------------------------------------------------
	   DOM-рендеринг блика и математика изингов
	   -------------------------------------------------------------------------- */

	#renderLegendSweep(rawT) {
		const el = this.#legendEl;
		if (!el?.isConnected || el.hidden) return;

		const rect = el.getBoundingClientRect();
		if (!rect.width || !rect.height) return;

		const zoom = parseFloat(el.style.getPropertyValue("--zoom")) || 1;
		const width = rect.width / zoom;
		const height = rect.height / zoom;

		const sweepT = this.#easeInOutSine(rawT);
		const { entryOverscanPx, exitOverscanPx } = SHOW_CONFIG.sheen;

		const sx = this.#lerp(-entryOverscanPx, width + exitOverscanPx, sweepT);
		const sy = this.#lerp(
			-entryOverscanPx * 0.6,
			height + exitOverscanPx * 0.6,
			sweepT,
		);

		el.style.setProperty("--sheen-x", `${sx.toFixed(1)}px`);
		el.style.setProperty("--sheen-y", `${sy.toFixed(1)}px`);
	}

	#resetLegendSheen() {
		const el = this.#legendEl;
		if (!el?.isConnected) return;
		el.style.setProperty("--sheen-x", "-20rem");
		el.style.setProperty("--sheen-y", "-20rem");
	}

	#lerp(start, end, t) {
		return start + (end - start) * t;
	}

	#easeInOutCubic(t) {
		return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
	}

	#easeMajesticCoast(t, dragFactor) {
		const bent = 1 - Math.pow(1 - t, dragFactor);
		return bent < 0.5
			? 4 * bent * bent * bent
			: 1 - Math.pow(-2 * bent + 2, 3) / 2;
	}

	#easeInOutSine(t) {
		return -(Math.cos(Math.PI * t) - 1) / 2;
	}
}
