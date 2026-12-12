import "../css/style.css";
import { settings } from "./settings.js";
import DataParser, { ParseError } from "./DataParser.js";
import DomRenderer from "./DomRenderer.js";
import ScaleManager from "./ScaleManager.js";
import Lumen from "./Lumen.js";
import DropZone from "./DropZone.js";
import UrlCodec from "./UrlCodec.js";
import { initAccessibility } from "./KeyboardNavigation.js";

class App {
	static #SELECTORS = Object.freeze({
		spheres: ".spheres",
		legendContainer: ".legend",
	});

	static #CLASSES = Object.freeze({
		pinned: "is-pinned",
		activeSphere: "legend-active",
		activeLegend: "sphere-active",
	});

	#rootEl;
	#settings;
	#currentSettings = null;
	#defaultDocTitle = document.title;
	#legendWrapper = null;
	#legendList = null;
	#container = null;
	#scaleManager = null;
	#lumen = null;
	#a11y = null;
	#dropZone = null;
	#hoveredPair = null;
	#abortCtrl = null;
	#fetchCtrl = null;
	#mobileQuery = window.matchMedia("(width <= 992px)");

	constructor(selector, cfg) {
		const root = document.querySelector(selector);
		if (!root) throw new Error(`Root element "${selector}" not found`);

		this.#rootEl = root;
		this.#settings = cfg;
	}

	async init() {
		this.#abortCtrl?.abort();
		this.#abortCtrl = new AbortController();
		const { signal } = this.#abortCtrl;

		this.#dropZone?.destroy();
		this.#dropZone = new DropZone(window, {
			onData: raw => this.#renderRaw(raw, { syncUrl: true }),
			onError: err => this.#handleError(err),
		});

		this.#bindEvents(signal);

		window.addEventListener("hashchange", () => this.#loadInitial(), {
			signal,
		});
		window.addEventListener(
			"resize",
			() => {
				this.#scaleManager?.invalidateMetrics();
				this.#syncLayout();
			},
			{ passive: true, signal },
		);
		this.#mobileQuery.addEventListener(
			"change",
			e => {
				if (!this.#currentSettings) return;
				this.#currentSettings.mobile = e.matches;
				this.#applyMobileState();
			},
			{ signal },
		);

		await this.#loadInitial();
	}

	destroy() {
		this.#fetchCtrl?.abort();
		this.#fetchCtrl = null;
		this.#abortCtrl?.abort();
		this.#abortCtrl = null;
		this.#dropZone?.destroy();
		this.#dropZone = null;
		this.#lumen?.destroy();
		this.#lumen = null;
		this.#a11y?.destroy();
		this.#a11y = null;
		this.#hoveredPair = null;
		this.#rootEl.replaceChildren();
		document.title = this.#defaultDocTitle;
	}

	async #loadInitial() {
		this.#fetchCtrl?.abort();

		try {
			const fromUrl = await UrlCodec.decode(location.hash);
			if (fromUrl) {
				this.#mount(DataParser.parseTSV(fromUrl));
				return;
			}
		} catch {
			history.replaceState(null, "", location.pathname + location.search);
		}

		await this.#loadDefault();
	}

	async #loadDefault() {
		this.#fetchCtrl?.abort();
		const ctrl = new AbortController();
		this.#fetchCtrl = ctrl;

		try {
			const response = await fetch(this.#settings.dataUrl, {
				signal: ctrl.signal,
			});
			if (!response.ok) {
				throw new ParseError(
					`HTTP ${response.status}: ${this.#settings.dataUrl}`,
				);
			}

			const contentType = response.headers.get("content-type") ?? "";
			if (contentType.includes("text/html")) {
				throw new ParseError(`Файл не найден: ${this.#settings.dataUrl}`);
			}

			const tsvText = await response.text();
			this.#mount(DataParser.parseTSV(tsvText));
		} catch (error) {
			if (error?.name !== "AbortError") {
				this.#handleError(error);
			}
		} finally {
			if (this.#fetchCtrl === ctrl) {
				this.#fetchCtrl = null;
			}
		}
	}

	async #renderRaw(raw, { syncUrl = false } = {}) {
		this.#fetchCtrl?.abort();

		try {
			const parsedData = DataParser.parseTSV(raw);
			this.#mount(parsedData);

			if (syncUrl) {
				try {
					const hash = await UrlCodec.encode(raw);
					const nextUrl = hash ?? location.pathname + location.search;
					history.replaceState(null, "", nextUrl);
				} catch {}
			}
		} catch (error) {
			this.#handleError(error);
		}
	}

	#mount(parsedData) {
		this.#lumen?.destroy();
		this.#a11y?.destroy();
		this.#hoveredPair = null;

		const initialMobile =
			parsedData.meta.mobile ??
			this.#settings.mobile ??
			this.#mobileQuery.matches;

		this.#currentSettings = {
			...this.#settings,
			...parsedData.meta,
			mobile: Boolean(initialMobile),
		};

		const renderResult = DomRenderer.render(
			parsedData,
			this.#rootEl,
			this.#currentSettings,
		);

		if (renderResult.effectiveCols !== undefined) {
			this.#currentSettings.legendCols = renderResult.effectiveCols;
		}

		document.title = renderResult.title || this.#defaultDocTitle;

		this.#legendWrapper = renderResult.legendWrapper;
		this.#legendList = renderResult.legendList;
		this.#container = renderResult.spheresContainer;

		this.#scaleManager = new ScaleManager(
			this.#container,
			renderResult.legendItems,
		);
		this.#applyMobileState();

		this.#lumen = new Lumen(this.#container, {
			ease: 0.08,
			limits: { min: 0.05, max: 0.95 },
		});

		this.#a11y = initAccessibility({
			spheres: App.#SELECTORS.spheres,
			legend: App.#SELECTORS.legendContainer,
			spheresEl: this.#container,
			legendWrapperEl: this.#legendWrapper,
			legendListEl: this.#legendList,
			settings: this.#currentSettings,
			onReverse: () => this.#handleReverse(),
			onOverlapChange: desired => this.#syncLayout(desired),
			onToggleWide: () => this.#syncLayout(),
			onToggleMobile: () => this.#applyMobileState(),
			onClearPins: () => this.#clearAllPins(),
			onReset: () => this.#handleReset(),
		});
	}

	#applyMobileState() {
		if (!this.#currentSettings) return;
		document.body.toggleAttribute(
			"data-mobile",
			Boolean(this.#currentSettings.mobile),
		);
		this.#scaleManager?.invalidateMetrics();
		this.#syncLayout();
	}

	#syncLayout(desiredOverlap = this.#currentSettings?.overlapRatio) {
		if (!this.#scaleManager || !this.#currentSettings) return desiredOverlap;

		const isWide = Boolean(this.#currentSettings.wide);
		document.body.toggleAttribute("data-wide", isWide);

		return this.#scaleManager.applyOverlap(desiredOverlap, {
			wide: isWide,
		});
	}

	#handleReverse() {
		DomRenderer.reverseLegend(this.#legendList);
		this.#scaleManager.syncLegend(this.#legendList.children);
	}

	#setHoverPair(pair) {
		if (this.#hoveredPair === pair) return;

		const { activeSphere, activeLegend } = App.#CLASSES;
		if (this.#hoveredPair) {
			this.#hoveredPair.sphere?.classList.remove(activeSphere);
			this.#hoveredPair.legend?.classList.remove(activeLegend);
		}

		this.#hoveredPair = pair;
		if (pair) {
			pair.sphere?.classList.add(activeSphere);
			pair.legend?.classList.add(activeLegend);
		}
	}

	#togglePinned(pair) {
		const { pinned } = App.#CLASSES;
		pair.sphere?.classList.toggle(pinned);
		pair.legend?.classList.toggle(pinned);
	}

	#clearAllPins() {
		const { pinned } = App.#CLASSES;
		for (const el of this.#rootEl.querySelectorAll(`.${pinned}`)) {
			el.classList.remove(pinned);
		}
	}

	#handleReset() {
		this.#setHoverPair(null);
		if (location.hash) {
			history.replaceState(null, "", location.pathname + location.search);
		}
		this.#loadDefault();
	}

	#bindEvents(signal) {
		this.#rootEl.addEventListener(
			"mouseover",
			e => {
				if (!this.#scaleManager) return;
				this.#setHoverPair(this.#scaleManager.getPair(e.target));
			},
			{ signal },
		);

		this.#rootEl.addEventListener(
			"mouseout",
			e => {
				if (!this.#hoveredPair) return;
				const nextPair = this.#scaleManager?.getPair(e.relatedTarget) ?? null;
				if (nextPair !== this.#hoveredPair) {
					this.#setHoverPair(nextPair);
				}
			},
			{ signal },
		);

		this.#rootEl.addEventListener(
			"click",
			e => {
				const pair = this.#scaleManager?.getPair(e.target);
				if (pair) this.#togglePinned(pair);
			},
			{ signal },
		);
	}

	#handleError(err) {
		if (err instanceof ParseError) {
			console.error(`[${err.name}] ${err.message}`, err.details);
		} else {
			console.error(err);
		}
	}
}

const app = new App("#app", settings);
if (document.readyState === "loading") {
	document.addEventListener("DOMContentLoaded", () => app.init());
} else {
	app.init();
}
