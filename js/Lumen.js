export default class Lumen {
	#container;
	#ease;
	#min;
	#max;
	#target = { x: 0.28, y: 0.72, z: 0.65 };
	#current = { x: 0.28, y: 0.72, z: 0.65 };
	#lastApplied = { x: NaN, y: NaN, z: NaN };
	#rafId = null;
	#width = window.innerWidth;
	#height = window.innerHeight;
	#abortCtrl = new AbortController();

	constructor(container, { ease = 0.08, limits = {} } = {}) {
		if (!container) return;
		this.#container = container;
		this.#ease = ease;
		this.#min = limits.min ?? 0;
		this.#max = limits.max ?? 1;

		this.#bindEvents();
		this.#scheduleTick();
	}

	destroy() {
		this.#abortCtrl.abort();
		if (this.#rafId !== null) {
			cancelAnimationFrame(this.#rafId);
			this.#rafId = null;
		}
		this.#container = null;
	}

	#scheduleTick() {
		if (this.#rafId === null && this.#container) {
			this.#rafId = requestAnimationFrame(this.#tick);
		}
	}

	#bindEvents() {
		const { signal } = this.#abortCtrl;
		const opts = { passive: true, signal };

		window.addEventListener("pointermove", e => this.#onPointerMove(e), opts);
		window.addEventListener("pointerdown", e => this.#onPointerMove(e), opts);
		window.addEventListener(
			"resize",
			() => {
				this.#width = window.innerWidth;
				this.#height = window.innerHeight;
			},
			opts,
		);
	}

	#clamp(val) {
		return Math.min(this.#max, Math.max(this.#min, val));
	}

	#onPointerMove(event) {
		if (event.isPrimary === false) return;

		const x = event.clientX / (this.#width || 1);
		const y = 1 - event.clientY / (this.#height || 1);

		const distX = (x - 0.5) * 2;
		const distY = (y - 0.5) * 2;
		const maxDist = Math.hypot(distX, distY);
		const z = 1 - maxDist * 0.75;

		this.#target.x = this.#clamp(x);
		this.#target.y = this.#clamp(y);
		this.#target.z = this.#clamp(z);

		this.#scheduleTick();
	}

	#tick = () => {
		this.#rafId = null;
		if (!this.#container) return;

		this.#current.x += (this.#target.x - this.#current.x) * this.#ease;
		this.#current.y += (this.#target.y - this.#current.y) * this.#ease;
		this.#current.z += (this.#target.z - this.#current.z) * this.#ease;

		const cx = Math.round(this.#current.x * 1000) / 1000;
		const cy = Math.round(this.#current.y * 1000) / 1000;
		const cz = Math.round(this.#current.z * 1000) / 1000;

		if (
			cx !== this.#lastApplied.x ||
			cy !== this.#lastApplied.y ||
			cz !== this.#lastApplied.z
		) {
			const { style } = this.#container;
			style.setProperty("--light-pos-x", String(cx));
			style.setProperty("--light-pos-y", String(cy));
			style.setProperty("--light-pos-z", String(cz));

			this.#lastApplied.x = cx;
			this.#lastApplied.y = cy;
			this.#lastApplied.z = cz;
		}

		const isSettled =
			Math.abs(this.#target.x - this.#current.x) < 0.0005 &&
			Math.abs(this.#target.y - this.#current.y) < 0.0005 &&
			Math.abs(this.#target.z - this.#current.z) < 0.0005;

		if (!isSettled) {
			this.#scheduleTick();
		}
	};
}
