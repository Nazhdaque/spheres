/* ==========================================================================
   HELP MODAL — МОДАЛЬНОЕ ОКНО СПРАВКИ И СВЕТОВОЙ ПОРТАЛ (IRIS PEEK)
   ========================================================================== */
export default class HelpModal {
	/* --- 1.1. Константы и приватные поля --- */
	static #STORAGE_KEY = "spheres:help-seen";
	static #PEEK_LEAVE_MS = 220;
	static #PEEK_RADIUS_PX = 96;

	static #CLOSING_ACTIONS = new Set([
		"help:close",
		"legend:title",
		"canvas:fullscreen",
		"canvas:resetAll",
	]);

	static #DISABLED_GUARDS = [
		[
			id => id.startsWith("media:bg"),
			() => !document.body.hasAttribute("data-has-custom-bg"),
		],
		[
			id => id.startsWith("spheres:perspective"),
			() => document.body.hasAttribute("data-wide"),
		],
		[
			id => id === "spheres:perspectiveUp",
			() => document.body.hasAttribute("data-no-persp-up"),
		],
		[
			id => id === "spheres:perspectiveDown",
			() => document.body.hasAttribute("data-no-persp-down"),
		],
		[
			id => id === "spheres:wide",
			() => document.body.hasAttribute("data-perspective"),
		],
	];

	#dialog;
	#closeBtn;
	#onAction;
	#onClose;
	#leaveTimer = null;
	#peekCenter = null;
	#abortCtrl = new AbortController();

	/* ==========================================================================
	   1. ИНИЦИАЛИЗАЦИЯ И ЖИЗНЕННЫЙ ЦИКЛ
	   ========================================================================== */
	constructor(
		selector = "#help-modal",
		{ onAction = null, onClose = null } = {},
	) {
		this.#dialog = document.querySelector(selector);
		if (!this.#dialog) return;

		this.#onAction = onAction;
		this.#onClose = onClose;
		this.#closeBtn = this.#dialog.querySelector(".help-modal__close");
		this.#bindEvents();
	}

	destroy() {
		this.#exitPeek();
		this.#abortCtrl.abort();
		this.close();
		this.#dialog = null;
		this.#closeBtn = null;
		this.#onAction = null;
		this.#onClose = null;
	}

	/* ==========================================================================
	   2. УПРАВЛЕНИЕ ОТКРЫТИЕМ И ОНБОРДИНГОМ
	   ========================================================================== */
	get isOpen() {
		return Boolean(this.#dialog?.open);
	}

	open() {
		if (!this.#dialog || this.#dialog.open) return;
		this.#exitPeek();
		this.#dialog.showModal();
		this.#markAsSeen();
	}

	close() {
		this.#exitPeek();
		if (!this.#dialog?.open) return;
		this.#dialog.close();
	}

	toggle() {
		if (this.isOpen) this.close();
		else this.open();
	}

	isFirstVisit() {
		if (location.hash) return false;
		try {
			return !localStorage.getItem(HelpModal.#STORAGE_KEY);
		} catch {
			return false;
		}
	}

	showOnboardingIfFirstVisit() {
		if (!this.isFirstVisit()) return false;
		this.open();
		return true;
	}

	#markAsSeen() {
		try {
			localStorage.setItem(HelpModal.#STORAGE_KEY, "1");
		} catch {}
	}

	/* ==========================================================================
	   3. РЕЖИМ СВЕТОВОГО ПОРТАЛА (IRIS PEEK) ПРИ КЛИКЕ ПО КНОПКАМ
	   ========================================================================== */
	#enterPeek(kbdEl) {
		if (!this.#dialog || this.#dialog.hasAttribute("data-peek")) return;

		clearTimeout(this.#leaveTimer);
		this.#leaveTimer = null;

		const dt = kbdEl.closest("dt");
		const actionBtns = dt
			? Array.from(dt.querySelectorAll("kbd[data-action]"))
			: [kbdEl];

		let minLeft = Infinity;
		let minTop = Infinity;
		let maxRight = -Infinity;
		let maxBottom = -Infinity;

		for (const btn of actionBtns) {
			const r = btn.getBoundingClientRect();
			if (r.left < minLeft) minLeft = r.left;
			if (r.top < minTop) minTop = r.top;
			if (r.right > maxRight) maxRight = r.right;
			if (r.bottom > maxBottom) maxBottom = r.bottom;
		}

		const cx = (minLeft + maxRight) / 2;
		const cy = (minTop + maxBottom) / 2;
		const halfSpan = Math.max(
			(maxRight - minLeft) / 2,
			(maxBottom - minTop) / 2,
		);
		const peekRadius = Math.max(32, Math.min(56, Math.round(halfSpan + 16)));
		const dialogRect = this.#dialog.getBoundingClientRect();
		const localX = Math.round(cx - dialogRect.left);
		const localY = Math.round(cy - dialogRect.top);
		const maxRadius = Math.ceil(
			Math.hypot(
				Math.max(localX, dialogRect.width - localX),
				Math.max(localY, dialogRect.height - localY),
			) + 48,
		);

		this.#peekCenter = { x: cx, y: cy };
		this.#dialog.style.setProperty("--peek-x", `${localX}px`);
		this.#dialog.style.setProperty("--peek-y", `${localY}px`);
		this.#dialog.style.setProperty("--peek-r", `${peekRadius}px`);
		this.#dialog.style.setProperty("--peek-r-out", `${peekRadius + 38}px`);
		this.#dialog.style.setProperty("--peek-max", `${maxRadius}px`);
		this.#dialog.setAttribute("data-peek", "");
	}

	#exitPeek() {
		clearTimeout(this.#leaveTimer);
		this.#leaveTimer = null;
		this.#peekCenter = null;
		this.#dialog?.removeAttribute("data-peek");
		this.#dialog?.style.removeProperty("--peek-r");
		this.#dialog?.style.removeProperty("--peek-r-out");
	}

	/* ==========================================================================
	   4. ОБРАБОТЧИКИ СОБЫТИЙ МОДАЛЬНОГО ОКНА
	   ========================================================================== */
	#isActionDisabled(actionId) {
		return HelpModal.#DISABLED_GUARDS.some(
			([matches, isBlocked]) => matches(actionId) && isBlocked(),
		);
	}

	#bindEvents() {
		const { signal } = this.#abortCtrl;

		this.#closeBtn?.addEventListener("click", () => this.close(), { signal });

		this.#dialog.addEventListener(
			"click",
			e => {
				if (e.target === this.#dialog) {
					this.close();
					return;
				}

				const actionBtn = e.target.closest("kbd[data-action]");
				if (!actionBtn) return;

				const actionId = actionBtn.dataset.action;
				if (!actionId || this.#isActionDisabled(actionId)) return;

				if (HelpModal.#CLOSING_ACTIONS.has(actionId)) {
					this.close();
					this.#onAction?.(actionId);
					return;
				}

				this.#enterPeek(actionBtn);
				this.#onAction?.(actionId);
			},
			{ signal },
		);

		this.#dialog.addEventListener(
			"pointermove",
			e => {
				if (!this.#peekCenter) return;
				const dist = Math.hypot(
					e.clientX - this.#peekCenter.x,
					e.clientY - this.#peekCenter.y,
				);

				if (dist <= HelpModal.#PEEK_RADIUS_PX) {
					clearTimeout(this.#leaveTimer);
					this.#leaveTimer = null;
				} else if (this.#leaveTimer === null) {
					this.#leaveTimer = setTimeout(() => {
						this.#exitPeek();
					}, HelpModal.#PEEK_LEAVE_MS);
				}
			},
			{ passive: true, signal },
		);

		this.#dialog.addEventListener(
			"close",
			() => {
				this.#exitPeek();
				if (document.activeElement instanceof HTMLElement) {
					document.activeElement.blur();
				}
				this.#onClose?.();
			},
			{ signal },
		);
	}
}
