/* ==========================================================================
   TOOLTIP CONTROLLER — ПОДПИСИ СФЕР И СТАТУС-УВЕДОМЛЕНИЯ (TOAST)
   ========================================================================== */
export default class TooltipController {
	/* --- 1.1. Константы и приватные поля --- */
	static #SHOW_DELAY_MS = 220;
	static #TOAST_DURATION_MS = 2200;
	static #CURSOR_OFFSET_PX = 14;
	static #EDGE_MARGIN_PX = 12;

	#el;
	#labelEl;
	#valueEl;
	#enabled;
	#activeSphere = null;
	#showTimer = null;
	#toastTimer = null;
	#isToast = false;
	#lastPos = { x: 0, y: 0 };
	#abortCtrl = new AbortController();

	/* ==========================================================================
	   1. ИНИЦИАЛИЗАЦИЯ И ЖИЗНЕННЫЙ ЦИКЛ
	   ========================================================================== */
	constructor(rootEl, { enabled = true } = {}) {
		this.#enabled = Boolean(enabled);

		const el = document.createElement("div");
		el.className = "tooltip";
		el.setAttribute("popover", "manual");

		const labelEl = document.createElement("span");
		labelEl.className = "tooltip__label";

		const valueEl = document.createElement("span");
		valueEl.className = "tooltip__value";

		el.append(labelEl, valueEl);
		document.body.appendChild(el);

		this.#el = el;
		this.#labelEl = labelEl;
		this.#valueEl = valueEl;

		this.#bindEvents(rootEl);
	}

	destroy() {
		this.hide();
		this.#abortCtrl.abort();
		this.#el?.remove();
		this.#el = null;
		this.#labelEl = null;
		this.#valueEl = null;
		this.#activeSphere = null;
	}

	/* ==========================================================================
	   2. УПРАВЛЕНИЕ ВИДИМОСТЬЮ И ТОСТАМИ
	   ========================================================================== */
	get enabled() {
		return this.#enabled;
	}

	setEnabled(flag) {
		this.#enabled = Boolean(flag);
		if (!this.#enabled && !this.#isToast) {
			this.hide();
		} else if (this.#enabled && this.#activeSphere) {
			this.#scheduleShow();
		}
		return this.#enabled;
	}

	toggle() {
		return this.setEnabled(!this.#enabled);
	}

	showToast(label, value, color) {
		if (!this.#el) return;

		clearTimeout(this.#showTimer);
		clearTimeout(this.#toastTimer);
		this.#showTimer = null;

		this.#isToast = true;
		this.#el.setAttribute("data-toast", "");
		this.#el.style.transform = "";
		this.#el.style.setProperty("--c-main", color);

		this.#labelEl.textContent = label;
		this.#labelEl.hidden = !label;
		this.#valueEl.textContent = value;
		this.#valueEl.hidden = !value;

		if (!this.#el.matches(":popover-open")) {
			this.#el.showPopover();
		}

		this.#toastTimer = setTimeout(() => {
			this.hide();
		}, TooltipController.#TOAST_DURATION_MS);
	}

	hide() {
		clearTimeout(this.#showTimer);
		clearTimeout(this.#toastTimer);
		this.#showTimer = null;
		this.#toastTimer = null;
		this.#isToast = false;
		this.#el?.removeAttribute("data-toast");

		if (this.#el?.matches(":popover-open")) {
			this.#el.hidePopover();
		}
	}

	/* ==========================================================================
	   3. ОБРАБОТЧИКИ УКАЗАТЕЛЯ И ПОЗИЦИОНИРОВАНИЕ
	   ========================================================================== */
	#bindEvents(rootEl) {
		const { signal } = this.#abortCtrl;

		rootEl.addEventListener(
			"pointerover",
			e => {
				if (e.pointerType !== "mouse") return;
				const sphere = e.target.closest?.(".spheres > li");
				if (!sphere || sphere === this.#activeSphere) return;

				this.#activeSphere = sphere;
				this.#lastPos = { x: e.clientX, y: e.clientY };
				if (this.#enabled) this.#scheduleShow();
			},
			{ signal },
		);

		rootEl.addEventListener(
			"pointermove",
			e => {
				if (e.pointerType !== "mouse" || !this.#activeSphere) return;
				this.#lastPos = { x: e.clientX, y: e.clientY };

				if (!this.#isToast && this.#el.matches(":popover-open")) {
					this.#positionAt(e.clientX, e.clientY);
				} else if (this.#enabled) {
					this.#scheduleShow();
				}
			},
			{ passive: true, signal },
		);

		rootEl.addEventListener(
			"pointerout",
			e => {
				if (!this.#activeSphere) return;
				const nextSphere = e.relatedTarget?.closest?.(".spheres > li");
				if (nextSphere === this.#activeSphere) return;

				this.#activeSphere = null;
				if (!this.#isToast) this.hide();
			},
			{ signal },
		);

		window.addEventListener(
			"pointerdown",
			() => {
				if (!this.#isToast) this.hide();
			},
			{ passive: true, signal },
		);
	}

	#syncContent(sphere) {
		const label = sphere.dataset.tooltipLabel ?? "";
		const color = sphere.style.getPropertyValue("--c-main");

		this.#isToast = false;
		this.#el.removeAttribute("data-toast");
		this.#el.style.setProperty("--c-main", color);
		this.#labelEl.textContent = label;
		this.#labelEl.hidden = !label;
		this.#valueEl.textContent = "";
		this.#valueEl.hidden = true;
	}

	#scheduleShow() {
		clearTimeout(this.#showTimer);
		this.#showTimer = setTimeout(() => {
			if (!this.#enabled || !this.#activeSphere) return;
			const label = this.#activeSphere.dataset.tooltipLabel ?? "";
			if (!label) return;

			clearTimeout(this.#toastTimer);
			this.#toastTimer = null;
			this.#syncContent(this.#activeSphere);

			if (!this.#el.matches(":popover-open")) {
				this.#el.showPopover();
			}
			this.#positionAt(this.#lastPos.x, this.#lastPos.y);
		}, TooltipController.#SHOW_DELAY_MS);
	}

	#positionAt(clientX, clientY) {
		const offset = TooltipController.#CURSOR_OFFSET_PX;
		const margin = TooltipController.#EDGE_MARGIN_PX;
		const vw = document.documentElement.clientWidth;
		const vh = document.documentElement.clientHeight;
		const rect = this.#el.getBoundingClientRect();

		let x = clientX + offset;
		let y = clientY + offset;

		if (x + rect.width + margin > vw) {
			x = Math.max(margin, clientX - rect.width - offset);
		}
		if (y + rect.height + margin > vh) {
			y = Math.max(margin, clientY - rect.height - offset);
		}

		this.#el.style.transform = `translate3d(${Math.round(x)}px, ${Math.round(y)}px, 0)`;
	}
}
