/* ==========================================================================
   LUMEN — ОПТИЧЕСКИЙ ДВИЖОК СТУДИЙНОГО СВЕТА И БЛИКОВ
   ========================================================================== */
import ShadowCanvas from "./ShadowCanvas.js";

export default class Lumen {
	/* --- 1.1. Приватные поля и состояние прожектора --- */
	#container;
	#shadows;
	#ease;
	#current = { x: 0.28, y: 0.72, z: 0.65 };
	#target = { x: 0.28, y: 0.72, z: 0.65 };
	#lampPower = 1;
	#farLight = false;
	#introActive = false;
	#rafId = null;
	#idleUntil = 0;
	#abortCtrl = new AbortController();
	#vw = document.documentElement.clientWidth || 1;
	#vh = document.documentElement.clientHeight || 1;

	#geomCache = new WeakMap();
	#lightCache = new WeakMap();
	#engravedCache = null;
	#legendRect = null;
	#legendEl = null;
	#helpModalEl = null;

	/* ==========================================================================
	   1. ИНИЦИАЛИЗАЦИЯ И ЖИЗНЕННЫЙ ЦИКЛ
	   ========================================================================== */
	constructor(spheresContainer, { ease = 0.11 } = {}) {
		this.#container = spheresContainer;
		this.#ease = ease;
		this.#shadows = new ShadowCanvas(spheresContainer);

		this.#bindEvents();
		this.#keepAlive(300);
	}

	destroy() {
		this.#abortCtrl.abort();
		if (this.#rafId !== null) {
			cancelAnimationFrame(this.#rafId);
			this.#rafId = null;
		}
		this.#shadows?.destroy();
		this.#shadows = null;
		this.#geomCache = new WeakMap();
		this.#lightCache = new WeakMap();
		this.#engravedCache = null;
		this.#legendRect = null;
		this.#legendEl = null;
		this.#helpModalEl = null;
		this.#container = null;
	}

	refresh() {
		this.#vw = document.documentElement.clientWidth || 1;
		this.#vh = document.documentElement.clientHeight || 1;
		this.#lightCache = new WeakMap();
		this.#engravedCache = null;
		this.#legendRect = null;
		this.#apply(this.#current);
		this.#keepAlive(520);
	}

	setFarLight(enabled) {
		const next = Boolean(enabled);
		if (this.#farLight === next) return;
		this.#farLight = next;
		this.#updateTargetZ(this.#target.x, this.#target.y);
		this.#keepAlive(450);
	}

	get isIntroActive() {
		return this.#introActive;
	}

	beginIntro(pos = { x: 0.28, y: 0.72, z: 0.65 }, power = 0) {
		this.#introActive = true;
		this.#lampPower = this.#clamp(power, 0, 1);
		Object.assign(this.#current, pos);
		Object.assign(this.#target, pos);
		this.#apply(this.#current);
	}

	setVirtualLamp(pos, power = 1) {
		if (!this.#introActive) return;
		this.#lampPower = this.#clamp(power, 0, 1);
		Object.assign(this.#current, pos);
		Object.assign(this.#target, pos);
		this.#apply(this.#current);
	}

	endIntro() {
		if (!this.#introActive) return;
		this.#introActive = false;
		this.#lampPower = 1;
		this.#keepAlive(450);
	}

	/* ==========================================================================
	   2. ОБРАБОТКА ВВОДА И ПЛАВНАЯ ИНЕРЦИЯ ИСТОЧНИКА СВЕТА
	   ========================================================================== */
	#updateTargetZ(nx, ny) {
		const distFromCenter = Math.hypot(nx - 0.5, ny - 0.55);
		const zOffset = this.#farLight ? 1.15 : 0;
		this.#target.z = this.#clamp(
			0.95 - distFromCenter * 0.52 + zOffset,
			0.45,
			2.2,
		);
	}

	#bindEvents() {
		const { signal } = this.#abortCtrl;

		window.addEventListener(
			"pointermove",
			e => {
				if (this.#introActive) return;
				const nx = this.#clamp(e.clientX / this.#vw, 0.02, 0.98);
				const ny = this.#clamp(1 - e.clientY / this.#vh, 0.14, 0.99);

				this.#target.x = nx;
				this.#target.y = ny;
				this.#updateTargetZ(nx, ny);
				this.#keepAlive(450);
			},
			{ passive: true, signal },
		);

		window.addEventListener(
			"resize",
			() => {
				this.refresh();
			},
			{ passive: true, signal },
		);

		this.#container?.addEventListener(
			"scroll",
			() => {
				this.#geomCache = new WeakMap();
				this.#apply(this.#current);
			},
			{ passive: true, signal },
		);

		window.addEventListener(
			"scroll",
			() => {
				this.#geomCache = new WeakMap();
				this.#legendRect = null;
				this.#apply(this.#current);
			},
			{ passive: true, signal },
		);

		const wakeEvents = ["pointerover", "pointerout", "transitionrun"];
		for (const evt of wakeEvents) {
			this.#container?.addEventListener(evt, () => this.#keepAlive(480), {
				passive: true,
				signal,
			});
		}

		this.#container?.addEventListener(
			"transitionend",
			() => this.#keepAlive(120),
			{ passive: true, signal },
		);
	}

	#keepAlive(ms = 400) {
		if (this.#introActive) return;
		this.#idleUntil = Math.max(this.#idleUntil, performance.now() + ms);
		if (this.#rafId === null) {
			this.#rafId = requestAnimationFrame(this.#tick);
		}
	}

	#tick = now => {
		if (this.#introActive) {
			this.#rafId = null;
			return;
		}

		const dx = this.#target.x - this.#current.x;
		const dy = this.#target.y - this.#current.y;
		const dz = this.#target.z - this.#current.z;
		const isMoving =
			Math.abs(dx) > 0.0005 || Math.abs(dy) > 0.0005 || Math.abs(dz) > 0.0005;

		if (isMoving) {
			this.#current.x += dx * this.#ease;
			this.#current.y += dy * this.#ease;
			this.#current.z += dz * this.#ease;
			this.#apply(this.#current);
		} else if (now < this.#idleUntil) {
			this.#apply(this.#current);
		}

		if (isMoving || now < this.#idleUntil) {
			this.#rafId = requestAnimationFrame(this.#tick);
		} else {
			this.#rafId = null;
		}
	};

	#clamp(val, min, max) {
		return Math.min(max, Math.max(min, val));
	}

	/* ==========================================================================
	   3. РАСЧЁТ ПАРАЛЛАКСА СВЕТА, БЛИКОВ СТЕКЛА И СБОР 3D-ГЕОМЕТРИИ СФЕР
	   ========================================================================== */
	#getHelpEngraved(helpEl) {
		const grid = helpEl.querySelector(".help-modal__grid");
		const scrollTop = grid ? grid.scrollTop : 0;

		if (!this.#engravedCache) {
			const items = helpEl.querySelectorAll(
				".help-modal__header, .help-modal__row:not(:last-child), .help-modal__close, kbd, code",
			);
			this.#engravedCache = Array.from(items, el => {
				const rect = el.getBoundingClientRect();
				return {
					el,
					left: rect.left,
					baseTop: rect.top + scrollTop,
					width: rect.width,
				};
			});
		}

		return { list: this.#engravedCache, scrollTop };
	}

	#updateGlassSheen(lampX, lampY) {
		if (!this.#legendEl?.isConnected) {
			this.#legendEl = document.querySelector(".legend");
			this.#legendRect = null;
		}
		if (!this.#helpModalEl?.isConnected) {
			this.#helpModalEl = document.getElementById("help-modal");
		}

		for (const el of [this.#legendEl, this.#helpModalEl]) {
			if (!el?.isConnected || el.hidden) continue;
			if (el === this.#helpModalEl && !el.open) continue;

			const isLegend = el === this.#legendEl;
			const rect = isLegend
				? (this.#legendRect ??= el.getBoundingClientRect())
				: el.getBoundingClientRect();
			if (!rect.width) {
				if (isLegend) this.#legendRect = null;
				continue;
			}

			if (isLegend) {
				const reach = 380;
				const outside =
					lampX < rect.left - reach ||
					lampX > rect.right + reach ||
					lampY < rect.top - reach ||
					lampY > rect.bottom + reach;

				if (outside) {
					if (!el.dataset.sheenIdle) {
						el.dataset.sheenIdle = "1";
						el.style.setProperty("--sheen-x", "-999px");
						el.style.setProperty("--sheen-y", "-999px");
					}
					continue;
				}
				delete el.dataset.sheenIdle;
			}

			const zoom = parseFloat(el.style.getPropertyValue("--zoom")) || 1;
			el.style.setProperty(
				"--sheen-x",
				`${((lampX - rect.left) / zoom).toFixed(1)}px`,
			);
			el.style.setProperty(
				"--sheen-y",
				`${((lampY - rect.top) / zoom).toFixed(1)}px`,
			);

			if (el === this.#helpModalEl) {
				const { list, scrollTop } = this.#getHelpEngraved(el);
				for (let i = 0; i < list.length; i++) {
					const item = list[i];
					if (!item.width) continue;
					item.el.style.setProperty(
						"--el-sheen-x",
						`${(lampX - item.left).toFixed(1)}px`,
					);
					item.el.style.setProperty(
						"--el-sheen-y",
						`${(lampY - (item.baseTop - scrollTop)).toFixed(1)}px`,
					);
				}
			}
		}
	}

	#measureSpheres() {
		const children = this.#container.children;
		const total = children.length;
		const layerInverted =
			this.#container.style.getPropertyValue("--layer-order") === "1";
		const measured = [];
		const isAnimatingLayout = performance.now() < this.#idleUntil;

		for (let i = 0; i < total; i++) {
			const el = children[i];
			const isHovered = el.matches(":hover");
			const isPinned = el.classList.contains("is-pinned");
			const isLegendActive = el.classList.contains("legend-active");
			const isActiveState = isHovered || isPinned || isLegendActive;

			let geom = this.#geomCache.get(el);
			const needsMeasure =
				!geom || isAnimatingLayout || isActiveState || geom.wasActive;

			if (needsMeasure) {
				const widthPx = geom?.widthPx || el.offsetWidth;
				if (!widthPx) continue;
				const rect = el.getBoundingClientRect();

				let restBottom = geom?.restBottom;
				if (!isActiveState) {
					restBottom = rect.bottom;
				} else if (restBottom === undefined) {
					restBottom = rect.bottom;
				}

				geom = { widthPx, rect, restBottom, wasActive: isActiveState };
				this.#geomCache.set(el, geom);
			}

			const { widthPx, rect, restBottom } = geom;
			const liftPx = Math.max(0, restBottom - rect.bottom);
			const isRaised = isActiveState || liftPx > 1.5;

			const customZ = parseFloat(el.style.getPropertyValue("--depth-z"));
			const defaultFrontness =
				total > 1 ? (layerInverted ? total - 1 - i : i) / (total - 1) : 0.5;
			const groundZ = Number.isFinite(customZ)
				? this.#clamp(customZ, 0, 1)
				: 1 - defaultFrontness;

			const groundX = rect.left + rect.width * 0.5;
			const groundY = restBottom;

			measured.push({
				el,
				i,
				widthPx,
				rect,
				groundX,
				groundY,
				groundZ,
				liftPx,
				isHovered,
				isPinned,
				isRaised,
			});
		}

		return { measured, total };
	}

	#apply({ x, y, z }) {
		if (!this.#container) return;

		const vw = this.#vw;
		const vh = this.#vh;
		const lampX = x * vw;
		const lampY = (1 - y) * vh;

		this.#updateGlassSheen(lampX, lampY);

		if (!this.#helpModalEl?.isConnected) {
			this.#helpModalEl = document.getElementById("help-modal");
		}
		if (
			this.#helpModalEl?.open &&
			!this.#helpModalEl.hasAttribute("data-peek")
		) {
			return;
		}

		const posX = x.toFixed(3);
		const posY = y.toFixed(3);
		const posZ = z.toFixed(3);
		const powerStr = this.#lampPower.toFixed(3);

		const bodyStyle = document.body.style;
		const containerStyle = this.#container.style;

		bodyStyle.setProperty("--light-pos-x", posX);
		bodyStyle.setProperty("--light-pos-y", posY);
		bodyStyle.setProperty("--lamp-power", powerStr);

		containerStyle.setProperty("--light-pos-x", posX);
		containerStyle.setProperty("--light-pos-y", posY);
		containerStyle.setProperty("--light-pos-z", posZ);
		containerStyle.setProperty("--lamp-power", powerStr);

		const { measured, total } = this.#measureSpheres();
		const backAmount = Math.max(0, (y - 0.78) / 0.21);
		const backStr = backAmount.toFixed(3);

		const invZ = 0.72 / Math.max(0.45, z);
		const lampDepth = this.#clamp(0.18 + backAmount * 0.85, 0.1, 1.25);

		const sceneSnapshot = new Array(measured.length);
		for (let idx = 0; idx < measured.length; idx++) {
			const m = measured[idx];
			const { el, rect, groundX, groundY, groundZ } = m;
			const cx = groundX;
			const cy = rect.top + rect.height * 0.5;
			const depthDeltaZ = (lampDepth - groundZ) * invZ;

			const deltaX = ((lampX - cx) / vw) * invZ;
			const deltaY = ((cy - lampY) / vh) * invZ + depthDeltaZ * 0.16;
			const floorDeltaY = ((groundY - lampY) / vh) * invZ + depthDeltaZ * 0.36;

			const lx = this.#clamp(0.5 + deltaX * 1.18, -0.18, 1.18);
			const ly = this.#clamp(
				0.5 + deltaY * 0.94 + backAmount * 0.18,
				0.22,
				1.18,
			);
			const floorLy = this.#clamp(
				0.5 + floorDeltaY * 1.04 + backAmount * 0.42,
				0.24,
				1.38,
			);

			const dist3d = Math.hypot(lx - 0.5, ly - 0.5, depthDeltaZ * 0.65);
			const lz = this.#clamp(1.06 - dist3d * 0.52, 0.46, 1.0);

			const lxStr = lx.toFixed(3);
			const lyStr = ly.toFixed(3);
			const lzStr = lz.toFixed(3);
			const cached = this.#lightCache.get(el);

			if (
				!cached ||
				cached.lx !== lxStr ||
				cached.ly !== lyStr ||
				cached.lz !== lzStr ||
				cached.back !== backStr
			) {
				const st = el.style;
				st.setProperty("--light-pos-x", lxStr);
				st.setProperty("--light-pos-y", lyStr);
				st.setProperty("--light-pos-z", lzStr);
				st.setProperty("--light-back", backStr);
				this.#lightCache.set(el, {
					lx: lxStr,
					ly: lyStr,
					lz: lzStr,
					back: backStr,
				});
			}

			sceneSnapshot[idx] = {
				...m,
				light: { x: lx, y: ly, z: lz, floorY: floorLy, back: backAmount },
			};
		}

		this.#shadows?.render(
			{ x, y, z, back: backAmount, power: this.#lampPower },
			{ items: sceneSnapshot, total },
		);
	}
}
