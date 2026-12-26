/* ==========================================================================
   LUMEN — ДВИЖОК ДИНАМИЧЕСКОГО СТУДИЙНОГО ОСВЕЩЕНИЯ И СТЕКЛЯННЫХ БЛИКОВ
   ========================================================================== */
import ShadowCanvas from "./ShadowCanvas.js";

export default class Lumen {
	/* --- 1.1. Приватные поля и состояние источника света --- */
	#container;
	#shadows;
	#ease;
	#minLimit;
	#maxLimit;

	#target = { x: 0.28, y: 0.72, z: 0.65 };
	#current = { x: 0.28, y: 0.72, z: 0.65 };
	#vw = window.innerWidth || 1;
	#vh = window.innerHeight || 1;
	#rafId = null;
	#keepAliveUntil = 0;
	#introLocked = false;
	#pendingPointer = null;
	#lampPower = 1;
	#engravedCache = null;
	#abortCtrl = new AbortController();

	/* ==========================================================================
	   1. ИНИЦИАЛИЗАЦИЯ И ЖИЗНЕННЫЙ ЦИКЛ
	   ========================================================================== */
	constructor(
		container,
		{ ease = 0.11, limits = { min: 0.01, max: 0.99 } } = {},
	) {
		this.#container = container;
		this.#shadows = new ShadowCanvas(container);
		this.#ease = ease;
		this.#minLimit = limits.min;
		this.#maxLimit = limits.max;

		this.#apply(this.#current);
		this.#bindEvents();
	}

	get isIntroActive() {
		return this.#introLocked;
	}

	destroy() {
		this.#abortCtrl.abort();
		if (this.#rafId !== null) {
			cancelAnimationFrame(this.#rafId);
			this.#rafId = null;
		}
		document.body.removeAttribute("data-intro");
		document.body.style.removeProperty("--lamp-power");
		this.#engravedCache = null;
		this.#shadows?.destroy();
		this.#shadows = null;
		this.#container = null;
	}

	beginIntro(startPos, power = 0.02) {
		this.#introLocked = true;
		this.#pendingPointer = null;
		this.#lampPower = power;
		document.body.setAttribute("data-intro", "");
		if (startPos) {
			this.setVirtualLamp(startPos, power);
		}
	}

	setVirtualLamp({ x, y, z }, power = this.#lampPower) {
		if (!this.#container) return;
		this.#lampPower = this.#clamp(power, 0, 1);
		const pos = {
			x: this.#clamp(x),
			y: this.#clamp(y),
			z: this.#clamp(z, 0.35, 0.98),
		};
		this.#current = pos;
		this.#target = { ...pos };
		this.#apply(this.#current);
	}

	endIntro() {
		this.#introLocked = false;
		this.#lampPower = 1;
		document.body.removeAttribute("data-intro");
		document.body.style.removeProperty("--lamp-power");
		this.#container?.style.removeProperty("--lamp-power");
		if (this.#pendingPointer) {
			const { x, y } = this.#pendingPointer;
			this.#pendingPointer = null;
			this.#updateTarget(x, y);
		}
		this.#keepAlive(500);
	}

	refresh() {
		this.#engravedCache = null;
		this.#keepAlive(450);
	}

	/* ==========================================================================
	   2. ОБРАБОТКА СОБЫТИЙ И ПЛАНИРОВЩИК КАДРОВ (RAF LOOP)
	   ========================================================================== */
	#bindEvents() {
		const { signal } = this.#abortCtrl;

		window.addEventListener(
			"pointermove",
			e => {
				if (e.pointerType !== "mouse") return;
				this.#updateTarget(e.clientX, e.clientY);
			},
			{ passive: true, signal },
		);

		window.addEventListener(
			"pointerdown",
			e => {
				this.#updateTarget(e.clientX, e.clientY);
				this.#keepAlive(450);
			},
			{ passive: true, signal },
		);

		window.addEventListener(
			"keydown",
			() => {
				this.#engravedCache = null;
				this.#keepAlive(450);
			},
			{ passive: true, signal },
		);

		window.addEventListener(
			"resize",
			() => {
				this.#vw = window.innerWidth || 1;
				this.#vh = window.innerHeight || 1;
				this.#engravedCache = null;
				this.#keepAlive(150);
			},
			{ passive: true, signal },
		);

		const helpModal = document.getElementById("help-modal");
		helpModal?.addEventListener(
			"close",
			() => {
				this.#engravedCache = null;
				this.#keepAlive(500);
			},
			{ signal },
		);
		helpModal?.querySelector(".help-modal__grid")?.addEventListener(
			"scroll",
			() => {
				this.#engravedCache = null;
				this.#startLoop();
			},
			{ passive: true, signal },
		);

		this.#container?.addEventListener(
			"scroll",
			() => {
				this.#keepAlive(100);
			},
			{ passive: true, signal },
		);

		this.#container?.addEventListener(
			"pointerover",
			() => {
				this.#keepAlive(450);
			},
			{ passive: true, signal },
		);

		this.#container?.addEventListener(
			"pointerout",
			() => {
				this.#keepAlive(450);
			},
			{ passive: true, signal },
		);

		this.#container?.addEventListener(
			"transitionrun",
			() => {
				this.#keepAlive(480);
			},
			{ passive: true, signal },
		);

		this.#container?.addEventListener(
			"transitionend",
			() => {
				this.#keepAlive(120);
			},
			{ passive: true, signal },
		);
	}

	#updateTarget(clientX, clientY) {
		if (this.#introLocked) {
			this.#pendingPointer = { x: clientX, y: clientY };
			return;
		}

		const rawX = clientX / this.#vw;
		const rawY = 1 - clientY / this.#vh;

		const x = this.#clamp(rawX);
		const y = this.#clamp(rawY);

		const distFromCenter = Math.hypot(x - 0.5, y - 0.5);
		const z = this.#clamp(1 - distFromCenter * 0.65, 0.45, 0.96);

		this.#target = { x, y, z };
		this.#startLoop();
	}

	#keepAlive(durationMs = 450) {
		this.#keepAliveUntil = Math.max(
			this.#keepAliveUntil,
			performance.now() + durationMs,
		);
		this.#startLoop();
	}

	#clamp(val, min = this.#minLimit, max = this.#maxLimit) {
		return Math.min(max, Math.max(min, val));
	}

	#startLoop() {
		if (this.#rafId === null) {
			this.#rafId = requestAnimationFrame(() => this.#tick());
		}
	}

	#tick() {
		const dx = this.#target.x - this.#current.x;
		const dy = this.#target.y - this.#current.y;
		const dz = this.#target.z - this.#current.z;

		const isLightMoving =
			Math.abs(dx) >= 0.0005 ||
			Math.abs(dy) >= 0.0005 ||
			Math.abs(dz) >= 0.0005;

		if (isLightMoving) {
			this.#current.x += dx * this.#ease;
			this.#current.y += dy * this.#ease;
			this.#current.z += dz * this.#ease;
		} else {
			this.#current = { ...this.#target };
		}

		this.#apply(this.#current);

		if (isLightMoving || performance.now() < this.#keepAliveUntil) {
			this.#rafId = requestAnimationFrame(() => this.#tick());
		} else {
			this.#rafId = null;
		}
	}
	/* ==========================================================================
	   3. РАСЧЁТ ПАРАЛЛАКСА СВЕТА, БЛИКОВ СТЕКЛА И СБОР ГЕОМЕТРИИ СФЕР
	   ========================================================================== */
	#getHelpEngraved(helpEl) {
		if (this.#engravedCache) return this.#engravedCache;

		const items = helpEl.querySelectorAll(
			".help-modal__header, .help-modal__row:not(:last-child), .help-modal__close, kbd, code",
		);
		this.#engravedCache = Array.from(items, el => {
			const rect = el.getBoundingClientRect();
			return { el, left: rect.left, top: rect.top, width: rect.width };
		});
		return this.#engravedCache;
	}

	#updateGlassSheen(lampX, lampY) {
		const surfaces = document.querySelectorAll(
			".legend, #help-modal[open], .tooltip:popover-open",
		);

		for (const el of surfaces) {
			if (!el?.isConnected || el.hidden) continue;

			const rect = el.getBoundingClientRect();
			if (!rect.width) continue;

			const zoom = parseFloat(el.style.getPropertyValue("--zoom")) || 1;
			el.style.setProperty(
				"--sheen-x",
				`${((lampX - rect.left) / zoom).toFixed(1)}px`,
			);
			el.style.setProperty(
				"--sheen-y",
				`${((lampY - rect.top) / zoom).toFixed(1)}px`,
			);

			if (el.id === "help-modal") {
				const engraved = this.#getHelpEngraved(el);
				for (let i = 0; i < engraved.length; i++) {
					const item = engraved[i];
					if (!item.width) continue;
					item.el.style.setProperty(
						"--el-sheen-x",
						`${(lampX - item.left).toFixed(1)}px`,
					);
					item.el.style.setProperty(
						"--el-sheen-y",
						`${(lampY - item.top).toFixed(1)}px`,
					);
				}
			}
		}
	}

	#measureSpheres() {
		const children = this.#container.children;
		const total = children.length;
		const measured = [];
		let baselineY = 0;

		for (let i = 0; i < total; i++) {
			const el = children[i];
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

			measured.push({ el, i, widthPx, rect, isHovered, isPinned, isRaised });
		}

		if (!baselineY && measured.length) {
			baselineY = Math.max(...measured.map(m => m.rect.bottom));
		}

		for (const item of measured) {
			if (!item.isRaised && baselineY - item.rect.bottom > 2) {
				item.isRaised = true;
			}
		}

		return { measured, baselineY, total };
	}

	#apply({ x, y, z }) {
		if (!this.#container) return;

		const vw = this.#vw;
		const vh = this.#vh;
		const lampX = x * vw;
		const lampY = (1 - y) * vh;

		this.#updateGlassSheen(lampX, lampY);

		const helpModal = document.getElementById("help-modal");
		if (helpModal?.open && !helpModal.hasAttribute("data-peek")) {
			return;
		}

		const posX = x.toFixed(4);
		const posY = y.toFixed(4);
		const posZ = z.toFixed(4);
		const powerStr = this.#lampPower.toFixed(4);

		document.body.style.setProperty("--light-pos-x", posX);
		document.body.style.setProperty("--light-pos-y", posY);
		document.body.style.setProperty("--lamp-power", powerStr);

		this.#container.style.setProperty("--light-pos-x", posX);
		this.#container.style.setProperty("--light-pos-y", posY);
		this.#container.style.setProperty("--light-pos-z", posZ);
		this.#container.style.setProperty("--lamp-power", powerStr);

		const { measured, baselineY, total } = this.#measureSpheres();
		const backAmount = Math.max(0, (y - 0.78) / 0.21);

		const sceneSnapshot = [];
		for (const m of measured) {
			const { el, rect, isRaised } = m;
			const cx = rect.left + rect.width / 2;
			const cy = rect.top + rect.height / 2;
			const contactY = isRaised ? baselineY : rect.bottom;

			const deltaX = (lampX - cx) / vw;
			const deltaY = (cy - lampY) / vh;
			const floorDeltaY = (contactY - lampY) / vh;

			const lx = this.#clamp(0.5 + deltaX * 1.15, -0.18, 1.18);
			const ly = this.#clamp(
				0.5 + deltaY * 0.92 + backAmount * 0.22,
				0.22,
				1.16,
			);
			const floorLy = this.#clamp(0.5 + floorDeltaY * 1.05, 0.26, 1.32);

			const localDist = Math.hypot(lx - 0.5, ly - 0.5);
			const lz = this.#clamp(1 - localDist * 0.55, 0.45, 0.96);

			el.style.setProperty("--light-pos-x", lx.toFixed(4));
			el.style.setProperty("--light-pos-y", ly.toFixed(4));
			el.style.setProperty("--light-pos-z", lz.toFixed(4));
			el.style.setProperty("--light-back", backAmount.toFixed(4));

			sceneSnapshot.push({
				...m,
				light: { x: lx, y: ly, z: lz, floorY: floorLy, back: backAmount },
			});
		}

		this.#shadows?.render(
			{ x, y, z, back: backAmount, power: this.#lampPower },
			{ items: sceneSnapshot, baselineY, total },
		);
	}
}
