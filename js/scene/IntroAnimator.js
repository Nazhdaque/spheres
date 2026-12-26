/* ==========================================================================
   INTRO ANIMATOR — РОЗЖИГ СТУДИЙНОГО ПРОЖЕКТОРА И БЛИК ПО ФАСКЕ ЛЕГЕНДЫ
   ========================================================================== */

/**
 * Режиссёрские настройки вступительной анимации.
 */
export const INTRO_CONFIG = {
	lampPos: { x: 0.28, y: 0.72, z: 0.65 },
	startPower: 0.02, // Начальное тление нити (0..1)
	darkPauseMs: 180, // Короткая пауза в полутьме на старте
	warmupMs: 1050, // Плавный выход прибора и циклорамы на полную мощность

	sheenDelayMs: 90, // Пауза перед проходом блика по легенде
	sheenDurationMs: 780, // Длительность прохода блика
	sheenPadStart: 45, // Вылет блика до левого края плашки (px)
	sheenPadEnd: 145, // Вылет блика за правый край плашки (px)
};

/* --------------------------------------------------------------------------
   Чистые математические утилиты
   -------------------------------------------------------------------------- */

const REDUCED_MOTION = window.matchMedia("(prefers-reduced-motion: reduce)");
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const lerp = (start, end, t) => start + (end - start) * t;
const easeInOutCubic = t =>
	t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
const easeInOutSine = t => -(Math.cos(Math.PI * t) - 1) / 2;

/* --------------------------------------------------------------------------
   Основной класс контроллера
   -------------------------------------------------------------------------- */

export default class IntroAnimator {
	#lumen;
	#legendEl;
	#rafId = null;
	#runId = 0;
	#onComplete = null;

	/**
	 * @param {Object} params
	 * @param {Object} params.lumen - Контроллер освещения сцены
	 * @param {HTMLElement|null} [params.legendEl] - DOM-элемент легенды для блика
	 */
	constructor({ lumen, legendEl = null } = {}) {
		this.#lumen = lumen;
		this.#legendEl = legendEl;
	}

	/**
	 * Запускает плавный розжиг прожектора и контрольный блик по легенде.
	 * @param {Object} [options]
	 * @param {Function|null} [options.onComplete]
	 */
	async play({ onComplete = null } = {}) {
		this.cancel();
		const runId = this.#runId;

		if (!this.#lumen || REDUCED_MOTION.matches) {
			this.#lumen?.setVirtualLamp(INTRO_CONFIG.lampPos, 1);
			this.#lumen?.endIntro();
			onComplete?.();
			return;
		}

		await document.fonts?.ready;
		if (runId !== this.#runId || !this.#lumen) return;

		this.#onComplete = onComplete;

		const { darkPauseMs, warmupMs, sheenDelayMs, sheenDurationMs } =
			INTRO_CONFIG;
		const tWarmupEnd = darkPauseMs + warmupMs;
		const tSheenStart = tWarmupEnd + sheenDelayMs;

		let lampDone = false;
		let legendMetrics = null;

		this.#lumen.beginIntro(INTRO_CONFIG.lampPos, INTRO_CONFIG.startPower);
		const t0 = performance.now();

		const tick = now => {
			if (runId !== this.#runId) return;
			const elapsed = now - t0;

			// 1. Фаза розжига прожектора и циклорамы
			if (!lampDone) {
				if (elapsed < tWarmupEnd) {
					const rawProgress =
						warmupMs > 0 ? clamp((elapsed - darkPauseMs) / warmupMs, 0, 1) : 1;
					const power = lerp(
						INTRO_CONFIG.startPower,
						1,
						easeInOutCubic(rawProgress),
					);
					this.#lumen.setVirtualLamp(INTRO_CONFIG.lampPos, power);
				} else {
					lampDone = true;
					this.#lumen.setVirtualLamp(INTRO_CONFIG.lampPos, 1);
					this.#lumen.endIntro();
				}
			}

			// 2. Фаза блика по фаске легенды (управление уже возвращено пользователю)
			if (elapsed >= tSheenStart) {
				legendMetrics ??= this.#measureLegend();
				const sheenProgress =
					sheenDurationMs > 0
						? clamp((elapsed - tSheenStart) / sheenDurationMs, 0, 1)
						: 1;

				if (legendMetrics) {
					const t = easeInOutSine(sheenProgress);
					const sx = lerp(
						-INTRO_CONFIG.sheenPadStart,
						legendMetrics.w + INTRO_CONFIG.sheenPadEnd,
						t,
					);
					const sy = lerp(
						-INTRO_CONFIG.sheenPadStart * 0.6,
						legendMetrics.h + INTRO_CONFIG.sheenPadEnd * 0.6,
						t,
					);
					this.#setSheenVars(`${sx.toFixed(1)}px`, `${sy.toFixed(1)}px`);
				}

				if (sheenProgress >= 1 && lampDone) {
					this.#finish();
					return;
				}
			}

			this.#rafId = requestAnimationFrame(tick);
		};

		this.#rafId = requestAnimationFrame(tick);
	}

	/**
	 * Мгновенно завершает анимацию и переводит сцену в штатный режим.
	 */
	cancel() {
		this.#runId += 1;
		if (this.#rafId !== null) {
			this.#finish();
		}
	}

	/**
	 * Полностью освобождает ресурсы контроллера.
	 */
	destroy() {
		this.#runId += 1;
		if (this.#rafId !== null) {
			cancelAnimationFrame(this.#rafId);
			this.#rafId = null;
		}
		this.#setSheenVars("-20rem", "-20rem");
		this.#onComplete = null;
		this.#lumen = null;
		this.#legendEl = null;
	}

	/* --------------------------------------------------------------------------
	   Приватные хелперы
	   -------------------------------------------------------------------------- */

	#finish() {
		if (this.#rafId !== null) {
			cancelAnimationFrame(this.#rafId);
			this.#rafId = null;
		}
		const done = this.#onComplete;
		this.#onComplete = null;

		this.#setSheenVars("-20rem", "-20rem");
		if (this.#lumen?.isIntroActive) {
			this.#lumen.setVirtualLamp(INTRO_CONFIG.lampPos, 1);
			this.#lumen.endIntro();
		}
		done?.();
	}

	#measureLegend() {
		const el = this.#legendEl;
		if (!el?.isConnected || el.hidden) return false;

		const { width, height } = el.getBoundingClientRect();
		if (!width || !height) return false;

		const zoom = parseFloat(el.style.getPropertyValue("--zoom")) || 1;
		return { w: width / zoom, h: height / zoom };
	}

	#setSheenVars(x, y) {
		const style = this.#legendEl?.isConnected && this.#legendEl.style;
		if (!style) return;
		style.setProperty("--sheen-x", x);
		style.setProperty("--sheen-y", y);
	}
}
