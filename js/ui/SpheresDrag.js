/* ==========================================================================
   SPHERES DRAG — УПРАВЛЕНИЕ СДВИГОМ И ПЕРСПЕКТИВОЙ СФЕР ПЕРЕТАСКИВАНИЕМ
   ========================================================================== */
import { SETTING_RANGES, isTypingTarget } from "../settings.js";

export default class SpheresDrag {
	/* --- 1.1. Конфигурация и приватные поля --- */
	static #CONFIG = Object.freeze({
		sideZoneWidthPx: 110,
		minSideHeightPx: 54,
		verticalZoneHeightPx: 56,
		spreadStepPx: 14,
		perspectiveStepPx: 14,
		minViewportWidth: 992,
		blockedSelector: ".spheres > *, .legend, .logo, dialog, [popover]",
	});

	#spheresEl;
	#settings;
	#helpModal;
	#onAction;
	#abortCtrl = new AbortController();

	#pointerId = null;
	#activeMode = null;
	#sideSign = 1;
	#lastX = 0;
	#lastY = 0;
	#appliedCursor = "";

	/* ==========================================================================
	   1. ИНИЦИАЛИЗАЦИЯ И ЖИЗНЕННЫЙ ЦИКЛ
	   ========================================================================== */
	constructor({ spheresEl, settings, helpModal, onAction }) {
		this.#spheresEl = spheresEl;
		this.#settings = settings;
		this.#helpModal = helpModal;
		this.#onAction = onAction;

		this.#bindEvents();
	}

	destroy() {
		this.#finishDrag();
		this.#abortCtrl.abort();
		this.#spheresEl = null;
		this.#settings = null;
		this.#helpModal = null;
		this.#onAction = null;
	}

	/* ==========================================================================
	   2. ОПРЕДЕЛЕНИЕ ДВУХЭТАЖНЫХ ЗОН У КРАЙНИХ СФЕР
	   ========================================================================== */
	#bindEvents() {
		const { signal } = this.#abortCtrl;

		window.addEventListener("pointermove", e => this.#handlePointerMove(e), {
			signal,
		});
		window.addEventListener("pointerdown", e => this.#handlePointerDown(e), {
			signal,
		});

		const onPointerEnd = e => {
			if (e.pointerId === this.#pointerId) this.#finishDrag();
		};
		window.addEventListener("pointerup", onPointerEnd, { signal });
		window.addEventListener("pointercancel", onPointerEnd, { signal });
		window.addEventListener("blur", () => this.#finishDrag(), { signal });
	}

	#isInteractionBlocked(target) {
		if (!this.#spheresEl) return true;
		if (window.innerWidth <= SpheresDrag.#CONFIG.minViewportWidth) return true;
		if (this.#helpModal?.isOpen) return true;
		if (document.body.hasAttribute("data-intro")) return true;
		if (document.body.hasAttribute("data-dragging-legend")) return true;
		if (isTypingTarget(target)) return true;
		return Boolean(target?.closest?.(SpheresDrag.#CONFIG.blockedSelector));
	}

	#getRowBounds() {
		const children = this.#spheresEl?.children;
		if (!children?.length) return null;

		let leftEdge = null;
		let rightEdge = null;

		for (let i = 0; i < children.length; i++) {
			const rect = children[i].getBoundingClientRect();
			if (!rect.width) continue;
			if (!leftEdge) leftEdge = rect;
			rightEdge = rect;
		}

		if (!leftEdge || !rightEdge) return null;
		return { leftEdge, rightEdge };
	}

	#canRotatePerspective() {
		const range = SETTING_RANGES.perspectiveAngle;
		const angle = this.#settings?.perspectiveAngle ?? 0;
		const layerOrder = Boolean(this.#settings?.layerOrder);

		return layerOrder
			? angle > 0 || angle < range.max
			: angle > range.min || angle < 0;
	}

	#detectZone(x, y) {
		const bounds = this.#getRowBounds();
		if (!bounds) return null;

		const { sideZoneWidthPx, minSideHeightPx, verticalZoneHeightPx } =
			SpheresDrag.#CONFIG;
		const { leftEdge, rightEdge } = bounds;

		const inLeftBand =
			x >= leftEdge.left - sideZoneWidthPx && x < leftEdge.left;
		const inRightBand =
			x > rightEdge.right && x <= rightEdge.right + sideZoneWidthPx;

		if (!inLeftBand && !inRightBand) return null;

		const edge = inLeftBand ? leftEdge : rightEdge;
		const bandTop = Math.min(edge.top, edge.bottom - minSideHeightPx);
		const bandBottom = edge.bottom;

		if (y >= bandTop && y <= bandBottom) {
			return {
				mode: "overlap",
				sideSign: inLeftBand ? -1 : 1,
				cursor: "ew-resize",
			};
		}

		const layerOrder = Boolean(this.#settings?.layerOrder);
		const isLeverSide = layerOrder ? inRightBand : inLeftBand;
		if (!isLeverSide || !this.#canRotatePerspective()) return null;

		if (y > bandBottom && y <= bandBottom + verticalZoneHeightPx) {
			return { mode: "perspective", sideSign: 1, cursor: "ns-resize" };
		}

		return null;
	}

	/* ==========================================================================
	   3. ОБРАБОТКА ЖЕСТА ПЕРЕТАСКИВАНИЯ И ПРИМЕНЕНИЕ КУРСОРОВ
	   ========================================================================== */
	#setCursor(cursor) {
		if (this.#appliedCursor === cursor) return;
		this.#appliedCursor = cursor;
		document.body.style.cursor = cursor;
	}

	#clearCursor() {
		if (!this.#appliedCursor) return;
		this.#appliedCursor = "";
		document.body.style.cursor = "";
	}

	#handlePointerDown(e) {
		if (e.pointerType !== "mouse" || e.button !== 0) return;
		if (this.#pointerId !== null || this.#isInteractionBlocked(e.target)) {
			return;
		}

		const zone = this.#detectZone(e.clientX, e.clientY);
		if (!zone) return;

		e.preventDefault();
		window.getSelection()?.removeAllRanges();
		document.body.setAttribute("data-dragging-spheres", "");

		this.#pointerId = e.pointerId;
		this.#activeMode = zone.mode;
		this.#sideSign = zone.sideSign;
		this.#lastX = e.clientX;
		this.#lastY = e.clientY;
		this.#setCursor(zone.cursor);
	}

	#handlePointerMove(e) {
		if (this.#pointerId !== null) {
			if (e.pointerId === this.#pointerId) {
				this.#processActiveDrag(e.clientX, e.clientY);
			}
			return;
		}

		if (e.pointerType !== "mouse" || this.#isInteractionBlocked(e.target)) {
			this.#clearCursor();
			return;
		}

		const zone = this.#detectZone(e.clientX, e.clientY);
		if (zone) {
			this.#setCursor(zone.cursor);
		} else {
			this.#clearCursor();
		}
	}

	#dispatchSteps(delta, stepPx, positiveAction, negativeAction) {
		if (Math.abs(delta) < stepPx) return 0;

		const steps = Math.trunc(delta / stepPx);
		const actionId = steps > 0 ? positiveAction : negativeAction;
		for (let i = 0; i < Math.abs(steps); i++) {
			this.#onAction?.(actionId);
		}
		return steps * stepPx;
	}

	#processActiveDrag(clientX, clientY) {
		if (this.#activeMode === "overlap") {
			const { spreadStepPx } = SpheresDrag.#CONFIG;
			const consumed = this.#dispatchSteps(
				(clientX - this.#lastX) * this.#sideSign,
				spreadStepPx,
				"spheres:spread",
				"spheres:compact",
			);
			this.#lastX += consumed * this.#sideSign;
			return;
		}

		if (this.#activeMode === "perspective") {
			const { perspectiveStepPx } = SpheresDrag.#CONFIG;
			const layerOrder = Boolean(this.#settings?.layerOrder);
			const upAction = layerOrder
				? "spheres:perspectiveUp"
				: "spheres:perspectiveDown";
			const downAction = layerOrder
				? "spheres:perspectiveDown"
				: "spheres:perspectiveUp";

			const consumed = this.#dispatchSteps(
				this.#lastY - clientY,
				perspectiveStepPx,
				upAction,
				downAction,
			);
			this.#lastY -= consumed;
		}
	}

	#finishDrag() {
		this.#pointerId = null;
		this.#activeMode = null;
		document.body.removeAttribute("data-dragging-spheres");
		this.#clearCursor();
	}
}
