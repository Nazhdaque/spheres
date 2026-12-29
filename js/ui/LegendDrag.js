/* ==========================================================================
   LEGEND DRAG — ПЕРЕТАСКИВАНИЕ ЛЕГЕНДЫ И ПРЕДСКАЗЫВАЮЩИЕ МАГНИТНЫЕ СЛОТЫ
   ========================================================================== */
export default class LegendDrag {
	/* --- 1.1. Конфигурация и приватные поля --- */
	static #CONFIG = Object.freeze({
		dragThresholdPx: 6,
		velocityProjection: 0.55,
		leftZoneEdge: 0.36,
		rightZoneEdge: 0.64,
		anchorPaddingPx: 48,
		centerWidthVw: "96",
		cornerWidthVw: "88",
		settleDurationMs: 320,
		interactiveSelector: "h1, li, a, button, input, [contenteditable='true']",
	});

	#rootEl;
	#legendEl;
	#settings;
	#canPlaceInSlot;
	#onPlaceCommit;
	#abortCtrl = new AbortController();

	#pointerId = null;
	#startX = 0;
	#startY = 0;
	#startRect = null;
	#offsetX = 0;
	#offsetY = 0;
	#dragging = false;
	#ghostEl = null;
	#candidatePlace = null;
	#settleTimer = null;

	/* ==========================================================================
	   1. ИНИЦИАЛИЗАЦИЯ И ЖИЗНЕННЫЙ ЦИКЛ
	   ========================================================================== */
	constructor({ rootEl, legendEl, settings, canPlaceInSlot, onPlaceCommit }) {
		this.#rootEl = rootEl;
		this.#legendEl = legendEl;
		this.#settings = settings;
		this.#canPlaceInSlot = canPlaceInSlot;
		this.#onPlaceCommit = onPlaceCommit;

		this.#bindEvents();
	}

	destroy() {
		clearTimeout(this.#settleTimer);
		this.#resetDragState();
		this.#abortCtrl.abort();
		this.#rootEl = null;
		this.#legendEl = null;
		this.#settings = null;
		this.#canPlaceInSlot = null;
		this.#onPlaceCommit = null;
	}

	/* ==========================================================================
	   2. ОБРАБОТКА ЖЕСТОВ ПЕРЕТАСКИВАНИЯ (POINTER EVENTS)
	   ========================================================================== */
	#bindEvents() {
		if (!this.#legendEl) return;
		const { signal } = this.#abortCtrl;

		this.#legendEl.addEventListener(
			"pointerdown",
			e => this.#handlePointerDown(e),
			{ signal },
		);

		window.addEventListener("pointermove", e => this.#handlePointerMove(e), {
			signal,
		});

		const finishDrag = e => this.#handlePointerUp(e);
		window.addEventListener("pointerup", finishDrag, { signal });
		window.addEventListener("pointercancel", finishDrag, { signal });
	}

	#isDragHandle(target) {
		if (!target || !this.#legendEl?.contains(target)) return false;
		return !target.closest(LegendDrag.#CONFIG.interactiveSelector);
	}

	#getZoom() {
		return parseFloat(this.#legendEl?.style.getPropertyValue("--zoom")) || 1;
	}

	#setDragPosition(x, y) {
		if (!this.#legendEl) return;
		this.#legendEl.style.setProperty("--drag-x", `${x.toFixed(1)}px`);
		this.#legendEl.style.setProperty("--drag-y", `${y.toFixed(1)}px`);
	}

	#handlePointerDown(e) {
		if (e.pointerType !== "mouse" || window.innerWidth <= 992) return;
		if (e.button !== 0 || this.#pointerId !== null) return;
		if (!this.#isDragHandle(e.target)) return;

		e.preventDefault();
		const rect = this.#legendEl.getBoundingClientRect();
		this.#pointerId = e.pointerId;
		this.#startX = e.clientX;
		this.#startY = e.clientY;
		this.#startRect = rect;
		this.#offsetX = e.clientX - rect.left;
		this.#offsetY = e.clientY - rect.top;
		this.#dragging = false;
		this.#candidatePlace = this.#settings?.legendPlace ?? "start end";
	}

	#handlePointerMove(e) {
		if (e.pointerId !== this.#pointerId || !this.#legendEl) return;

		const dx = e.clientX - this.#startX;
		const dy = e.clientY - this.#startY;

		if (!this.#dragging) {
			if (Math.hypot(dx, dy) < LegendDrag.#CONFIG.dragThresholdPx) return;
			this.#startDrag();
		}

		const zoom = this.#getZoom();
		this.#setDragPosition(
			(e.clientX - this.#offsetX) / zoom,
			(e.clientY - this.#offsetY) / zoom,
		);

		const nextPlace = this.#predictTargetSlot(dx, dy, e.clientX, e.clientY);
		if (nextPlace && nextPlace !== this.#candidatePlace) {
			this.#candidatePlace = nextPlace;
			this.#updateGhostPlace(nextPlace);
		}
	}

	#startDrag() {
		clearTimeout(this.#settleTimer);
		this.#dragging = true;
		document.body.setAttribute("data-dragging-legend", "");
		window.getSelection()?.removeAllRanges();

		const rect = this.#startRect ?? this.#legendEl.getBoundingClientRect();
		const zoom = this.#getZoom();

		this.#createGhost();

		this.#legendEl.classList.remove("is-settling");
		this.#legendEl.style.transition = "";
		this.#legendEl.style.width = `${(rect.width / zoom).toFixed(1)}px`;
		this.#setDragPosition(rect.left / zoom, rect.top / zoom);
		this.#legendEl.classList.add("is-dragging");
	}

	/* ==========================================================================
	   3. МАГНИТНЫЕ СЛОТЫ, ПРЕДСКАЗАНИЕ ПОЗИЦИИ И ПРИЗРАК (GHOST PREVIEW)
	   ========================================================================== */
	#createGhost() {
		this.#cleanupGhost();
		if (!this.#legendEl || !this.#rootEl) return;

		const ghost = this.#legendEl.cloneNode(true);
		ghost.removeAttribute("id");
		ghost.setAttribute("aria-hidden", "true");
		ghost.classList.remove("is-dragging", "is-settling");
		ghost.classList.add("legend-ghost", "is-hidden");
		ghost.style.width = "";
		ghost.style.removeProperty("--drag-x");
		ghost.style.removeProperty("--drag-y");
		ghost.querySelectorAll("[id]").forEach(el => el.removeAttribute("id"));

		this.#rootEl.appendChild(ghost);
		this.#ghostEl = ghost;
	}

	#applySlotToElement(el, place) {
		if (!el) return;
		el.style.setProperty("--place", place);
		if (this.#settings?.legendMode === "block") {
			const { centerWidthVw, cornerWidthVw } = LegendDrag.#CONFIG;
			el.style.setProperty(
				"--width",
				place === "end center" ? centerWidthVw : cornerWidthVw,
			);
		}
	}

	#isSlotAllowed(place) {
		if (place === "end center") return true;
		if (!this.#ghostEl || !this.#canPlaceInSlot) return true;

		this.#applySlotToElement(this.#ghostEl, place);
		return this.#canPlaceInSlot(this.#ghostEl, place);
	}

	#updateGhostPlace(place) {
		if (!this.#ghostEl) return;

		if (place === this.#settings?.legendPlace) {
			this.#ghostEl.classList.add("is-hidden");
			return;
		}

		this.#applySlotToElement(this.#ghostEl, place);
		this.#ghostEl.classList.remove("is-hidden");
	}

	#cleanupGhost() {
		this.#ghostEl?.remove();
		this.#ghostEl = null;
	}

	#resolveSectorPlace(projectedX, projectedY, vw, vh) {
		const { leftZoneEdge, rightZoneEdge } = LegendDrag.#CONFIG;
		const row = projectedY < vh * 0.5 ? "start" : "end";

		let col = "center";
		if (projectedX < vw * leftZoneEdge) {
			col = "start";
		} else if (projectedX > vw * rightZoneEdge) {
			col = "end";
		}

		return `${row} ${col}`;
	}

	#findFallbackPlace(projectedX, projectedY, cursorX, cursorY, vw, vh) {
		const pad = LegendDrag.#CONFIG.anchorPaddingPx;
		const rect = this.#startRect;
		const startCx = rect ? rect.left + rect.width * 0.5 : this.#startX;
		const startCy = rect ? rect.top + rect.height * 0.5 : this.#startY;

		const anchors = {
			"start start": { x: pad, y: pad },
			"start center": { x: vw * 0.5, y: pad },
			"start end": { x: vw - pad, y: pad },
			"end end": { x: vw - pad, y: vh - pad },
			"end center": { x: vw * 0.5, y: vh - pad },
			"end start": { x: pad, y: vh - pad },
		};

		let fallbackPlace = "end center";
		let bestDist = Infinity;

		for (const [place, pt] of Object.entries(anchors)) {
			if (!this.#isSlotAllowed(place)) continue;
			const dist = Math.hypot(
				projectedX - pt.x + (cursorX - startCx) * 0.1,
				projectedY - pt.y + (cursorY - startCy) * 0.1,
			);
			if (dist < bestDist) {
				bestDist = dist;
				fallbackPlace = place;
			}
		}

		return fallbackPlace;
	}

	#predictTargetSlot(dx, dy, cursorX, cursorY) {
		const vw = document.documentElement.clientWidth || window.innerWidth;
		const vh = document.documentElement.clientHeight || window.innerHeight;
		const k = LegendDrag.#CONFIG.velocityProjection;

		const projectedX = cursorX + dx * k;
		const projectedY = cursorY + dy * k;
		const desiredPlace = this.#resolveSectorPlace(
			projectedX,
			projectedY,
			vw,
			vh,
		);

		const resolvedPlace = this.#isSlotAllowed(desiredPlace)
			? desiredPlace
			: this.#findFallbackPlace(
					projectedX,
					projectedY,
					cursorX,
					cursorY,
					vw,
					vh,
				);

		if (this.#candidatePlace) {
			this.#applySlotToElement(this.#ghostEl, this.#candidatePlace);
		}
		return resolvedPlace;
	}

	/* ==========================================================================
	   4. ЗАВЕРШЕНИЕ ЖЕСТА И FLIP-АНИМАЦИЯ ПОСАДКИ В СЛОТ
	   ========================================================================== */
	#resetDragState() {
		this.#pointerId = null;
		this.#dragging = false;
		document.body.removeAttribute("data-dragging-legend");
		this.#cleanupGhost();

		if (!this.#legendEl) return;
		this.#legendEl.classList.remove("is-dragging", "is-settling");
		this.#legendEl.style.width = "";
		this.#legendEl.style.transform = "";
		this.#legendEl.style.transition = "";
		this.#legendEl.style.removeProperty("--drag-x");
		this.#legendEl.style.removeProperty("--drag-y");
	}

	#handlePointerUp(e) {
		if (e.pointerId !== this.#pointerId) return;
		this.#pointerId = null;

		if (!this.#dragging || !this.#legendEl) return;
		this.#dragging = false;
		document.body.removeAttribute("data-dragging-legend");

		const targetPlace = this.#candidatePlace ?? this.#settings?.legendPlace;
		const currentDragRect = this.#legendEl.getBoundingClientRect();
		const zoom = this.#getZoom();

		this.#cleanupGhost();

		this.#legendEl.style.transition = "none";
		this.#legendEl.classList.remove("is-dragging");
		this.#legendEl.style.width = "";
		this.#legendEl.style.removeProperty("--drag-x");
		this.#legendEl.style.removeProperty("--drag-y");

		this.#onPlaceCommit?.(targetPlace);

		const targetRect = this.#legendEl.getBoundingClientRect();
		const deltaX = (currentDragRect.left - targetRect.left) / zoom;
		const deltaY = (currentDragRect.top - targetRect.top) / zoom;

		if (Math.hypot(deltaX, deltaY) > 1) {
			this.#legendEl.style.transform = `translate3d(${deltaX.toFixed(1)}px, ${deltaY.toFixed(1)}px, 0) scale(1.02)`;
			this.#legendEl.getBoundingClientRect();
			this.#legendEl.style.transition = "";
			this.#legendEl.classList.add("is-settling");
			this.#legendEl.style.transform = "";

			const cleanupSettle = () => {
				clearTimeout(this.#settleTimer);
				this.#legendEl?.classList.remove("is-settling");
			};
			this.#legendEl.addEventListener("transitionend", cleanupSettle, {
				once: true,
			});
			this.#settleTimer = setTimeout(
				cleanupSettle,
				LegendDrag.#CONFIG.settleDurationMs,
			);
		} else {
			this.#legendEl.style.transition = "";
		}
	}
}
