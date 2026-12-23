import ShadowCanvas from "./ShadowCanvas.js";

export default class Lumen {
	#container;
	#shadows;
	#ease;
	#minLimit;
	#maxLimit;

	#target = { x: 0.28, y: 0.72, z: 0.65 };
	#current = { x: 0.28, y: 0.72, z: 0.65 };
	#rafId = null;
	#keepAliveUntil = 0;
	#abortCtrl = new AbortController();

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

	destroy() {
		this.#abortCtrl.abort();
		if (this.#rafId !== null) {
			cancelAnimationFrame(this.#rafId);
			this.#rafId = null;
		}
		this.#shadows?.destroy();
		this.#shadows = null;
		this.#container = null;
	}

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
				this.#keepAlive(450);
			},
			{ passive: true, signal },
		);

		window.addEventListener(
			"resize",
			() => {
				this.#keepAlive(150);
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

		const legend = document.querySelector(".legend");
		legend?.addEventListener(
			"pointermove",
			e => {
				const rect = legend.getBoundingClientRect();
				const zoom = parseFloat(legend.style.getPropertyValue("--zoom")) || 1;
				legend.style.setProperty(
					"--sheen-x",
					`${((e.clientX - rect.left) / zoom).toFixed(1)}px`,
				);
				legend.style.setProperty(
					"--sheen-y",
					`${((e.clientY - rect.top) / zoom).toFixed(1)}px`,
				);
				legend.style.setProperty("--sheen-opacity", "1");
			},
			{ passive: true, signal },
		);

		legend?.addEventListener(
			"pointerleave",
			() => {
				legend.style.setProperty("--sheen-opacity", "0");
			},
			{ passive: true, signal },
		);
	}

	#updateTarget(clientX, clientY) {
		const vw = window.innerWidth || 1;
		const vh = window.innerHeight || 1;

		const rawX = clientX / vw;
		const rawY = 1 - clientY / vh;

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

	#apply({ x, y, z }) {
		if (!this.#container) return;

		const vw = window.innerWidth || 1;
		const vh = window.innerHeight || 1;
		const lampX = x * vw;
		const lampY = (1 - y) * vh;

		this.#container.style.setProperty("--light-pos-x", x.toFixed(4));
		this.#container.style.setProperty("--light-pos-y", y.toFixed(4));
		this.#container.style.setProperty("--light-pos-z", z.toFixed(4));

		const spheres = Array.from(this.#container.children);
		let floorY = 0;
		for (const el of spheres) {
			if (
				!el.matches(":hover") &&
				!el.classList.contains("is-pinned") &&
				!el.classList.contains("legend-active")
			) {
				const b = el.getBoundingClientRect().bottom;
				if (b > floorY) floorY = b;
			}
		}
		if (!floorY && spheres.length) {
			floorY = Math.max(
				...spheres.map(el => el.getBoundingClientRect().bottom),
			);
		}

		// Синхронный горизонт: выше y = 0.78 лампа переходит за плоскость шаров
		const backAmount = Math.max(0, (y - 0.78) / 0.21);

		const localLights = new Map();
		for (const el of spheres) {
			const rect = el.getBoundingClientRect();
			if (!rect.width) continue;

			const cx = rect.left + rect.width / 2;
			const cy = rect.top + rect.height / 2;

			const deltaX = (lampX - cx) / vw;
			const deltaY = (cy - lampY) / vh;
			const floorDeltaY = (floorY - lampY) / vh;

			const lx = this.#clamp(0.5 + deltaX * 1.15, -0.18, 1.18);
			const ly = this.#clamp(
				0.5 + deltaY * 0.92 + backAmount * 0.22,
				0.22,
				1.16,
			);
			const floorLy = this.#clamp(0.5 + floorDeltaY * 1.05, 0.26, 1.32);

			// Сохраняем мощность софтбокса в углах, чтобы блик не тускнел
			const localDist = Math.hypot(lx - 0.5, ly - 0.5);
			const lz = this.#clamp(1 - localDist * 0.55, 0.45, 0.96);

			el.style.setProperty("--light-pos-x", lx.toFixed(4));
			el.style.setProperty("--light-pos-y", ly.toFixed(4));
			el.style.setProperty("--light-pos-z", lz.toFixed(4));
			el.style.setProperty("--light-back", backAmount.toFixed(4));

			localLights.set(el, {
				x: lx,
				y: ly,
				z: lz,
				floorY: floorLy,
				back: backAmount,
			});
		}

		this.#shadows?.render({ x, y, z, back: backAmount }, localLights);
	}
}
