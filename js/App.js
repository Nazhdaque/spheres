import "../css/style.css";
import { settings } from "./settings.js";
import { ParseError } from "./DataParser.js";
import DataSource from "./DataSource.js";
import DomRenderer from "./DomRenderer.js";
import LegendLayout from "./LegendLayout.js";
import ScaleManager from "./ScaleManager.js";
import Lumen from "./Lumen.js";
import DropZone from "./DropZone.js";
import MediaController from "./MediaController.js";
import TitleEditor from "./TitleEditor.js";
import HelpModal from "./HelpModal.js";
import ShortcutController from "./ShortcutController.js";
import { SpheresNavigation, LegendNavigation } from "./FocusNavigator.js";

class App {
	static #SELECTORS = Object.freeze({
		spheres: ".spheres",
		legend: ".legend",
		legendTitle: ".legend h1",
		logo: ".logo",
	});

	static #CLASSES = Object.freeze({
		pinned: "is-pinned",
		activeSphere: "legend-active",
		activeLegend: "sphere-active",
	});

	#rootEl;
	#baseSettings;
	#state = null;
	#defaultTitle = document.title;

	#dataSource;
	#media = null;
	#dropZone = null;
	#helpModal = null;
	#titleEditor = new TitleEditor();

	#dom = { legend: null, legendList: null, spheres: null };
	#view = {
		scale: null,
		lumen: null,
		spheresNav: null,
		legendNav: null,
		shortcuts: null,
	};
	#hoveredPair = null;

	#appAbortCtrl = null;
	#mountGen = 0;
	#mobilePinned = false;
	#mobileQuery = window.matchMedia("(width <= 992px)");

	constructor(selector, cfg) {
		const root = document.querySelector(selector);
		if (!root) throw new Error(`Root element "${selector}" not found`);

		this.#rootEl = root;
		this.#baseSettings = cfg;
		this.#dataSource = new DataSource(cfg.dataUrl);
	}

	async init() {
		this.#appAbortCtrl?.abort();
		this.#appAbortCtrl = new AbortController();
		const { signal } = this.#appAbortCtrl;

		this.#media?.destroy();
		this.#media = new MediaController(App.#SELECTORS.logo);

		this.#helpModal?.destroy();
		this.#helpModal = new HelpModal();

		this.#dropZone?.destroy();
		this.#dropZone = new DropZone(window, {
			onData: raw => this.#handleIncomingRaw(raw),
			onImage: file => this.#media.handleImageFile(file),
			onError: err => this.#logError(err),
		});

		this.#bindRootEvents(signal);
		this.#bindViewportEvents(signal);

		await this.#loadAndMount(() => this.#dataSource.loadInitial(), {
			showOnboarding: true,
		});
	}

	destroy() {
		this.#mountGen += 1;
		this.#dataSource.abort();
		this.#appAbortCtrl?.abort();
		this.#appAbortCtrl = null;

		this.#teardownView();
		this.#dropZone?.destroy();
		this.#media?.destroy();
		this.#helpModal?.destroy();

		this.#dropZone = null;
		this.#media = null;
		this.#helpModal = null;
		this.#rootEl.replaceChildren();
		document.title = this.#defaultTitle;
	}

	#teardownView() {
		this.#titleEditor.cancel();
		this.#view.lumen?.destroy();
		this.#view.spheresNav?.destroy();
		this.#view.legendNav?.destroy();
		this.#view.shortcuts?.destroy();
		this.#view = {
			scale: null,
			lumen: null,
			spheresNav: null,
			legendNav: null,
			shortcuts: null,
		};
		this.#hoveredPair = null;
	}

	async #loadAndMount(loader, { showOnboarding = false } = {}) {
		const gen = ++this.#mountGen;
		await this.#runSafely(async () => {
			const parsed = await loader();
			if (gen !== this.#mountGen) return;
			this.#mount(parsed);
			if (showOnboarding) {
				this.#helpModal?.showOnboardingIfFirstVisit();
			}
		});
	}

	async #handleIncomingRaw(raw) {
		await this.#loadAndMount(() =>
			this.#dataSource.parseAndSync(raw, { syncUrl: true }),
		);
	}

	#mount(parsed) {
		this.#teardownView();

		const explicitMobile = parsed.meta.mobile ?? this.#baseSettings.mobile;
		this.#mobilePinned = explicitMobile !== null;

		this.#state = {
			...this.#baseSettings,
			...parsed.meta,
			mobile: Boolean(explicitMobile ?? this.#mobileQuery.matches),
		};

		const rendered = DomRenderer.render(parsed, this.#rootEl, this.#state);
		const { cols, width, mode, avgLen } = rendered.legendLayout;

		Object.assign(this.#state, {
			legendCols: cols,
			_desiredLegendCols: cols,
			_userPinnedCols: false,
			legendWidth: width,
			legendMode: mode,
			_legendAvgLen: avgLen,
		});

		document.title = rendered.title || this.#defaultTitle;

		this.#dom = {
			legend: rendered.legendWrapper,
			legendList: rendered.legendList,
			spheres: rendered.spheresContainer,
		};

		this.#view = {
			scale: new ScaleManager(this.#dom.spheres, rendered.legendItems),
			lumen: new Lumen(this.#dom.spheres, {
				ease: 0.08,
				limits: { min: 0.05, max: 0.95 },
			}),
			spheresNav: new SpheresNavigation(App.#SELECTORS.spheres),
			legendNav: new LegendNavigation(App.#SELECTORS.legend),
			shortcuts: new ShortcutController({
				spheresEl: this.#dom.spheres,
				legendWrapperEl: this.#dom.legend,
				legendListEl: this.#dom.legendList,
				settings: this.#state,
				helpModal: this.#helpModal,
				media: this.#media,
				onReverse: () => this.#handleReverse(),
				onOverlapChange: desired => this.#applyOverlap(desired),
				onToggleWide: () => this.#applyOverlap(),
				onToggleMobile: () => {
					this.#mobilePinned = true;
					this.#refreshLayout({ resetScroll: true });
				},
				onEditTitle: () => this.#startTitleEdit(),
				onLegendLayoutChange: () => this.#refreshLayout(),
				onClearPins: () => this.#clearAllPins(),
				onReset: () => this.#resetAll(),
			}),
		};

		this.#refreshLayout({ checkCollision: true, resetScroll: true });
	}

	#refreshLayout({ checkCollision = false, resetScroll = false } = {}) {
		if (!this.#state || !this.#view.scale) return;

		if (checkCollision && !this.#mobilePinned) {
			this.#state.mobile = this.#shouldUseMobile();
		}

		const isMobile = Boolean(this.#state.mobile);
		document.body.toggleAttribute("data-mobile", isMobile);

		if (this.#state.legendMode === "block" && this.#dom.legendList) {
			const count = this.#dom.legendList.children.length;
			const targetCols = isMobile
				? LegendLayout.computeResponsiveCols({
						count,
						desiredCols:
							this.#state._desiredLegendCols ?? this.#state.legendCols,
						widthVw: this.#state.legendWidth,
						avgLen: this.#state._legendAvgLen,
						zoom: this.#state.legendZoom,
						isMobile: true,
						userPinnedCols: Boolean(this.#state._userPinnedCols),
					})
				: (this.#state._desiredLegendCols ?? this.#state.legendCols);

			if (this.#state.legendCols !== targetCols) {
				this.#state.legendCols = targetCols;
				this.#dom.legendList.style.setProperty("--col", String(targetCols));
			}
		}

		LegendLayout.fitBounds(this.#dom.legend);
		this.#view.scale.invalidateMetrics();
		this.#applyOverlap();

		if (resetScroll) {
			this.#resetSpheresScroll();
		}
	}

	#shouldUseMobile() {
		if (this.#mobileQuery.matches) return true;
		if (!this.#dom.legend || !this.#dom.spheres) return false;

		const wasMobile = document.body.hasAttribute("data-mobile");
		const wasWide = document.body.hasAttribute("data-wide");

		document.body.removeAttribute("data-mobile");
		document.body.toggleAttribute("data-wide", Boolean(this.#state?.wide));

		if (wasMobile && !this.#state?.wide) {
			this.#view.scale?.applyOverlap(this.#state?.overlapRatio, {
				wide: false,
			});
		}

		const legendRect = this.#dom.legend.getBoundingClientRect();
		const spheresRect = this.#dom.spheres.getBoundingClientRect();
		const gap = 16;

		const collides =
			legendRect.left < spheresRect.right + gap &&
			legendRect.right > spheresRect.left - gap &&
			legendRect.top < spheresRect.bottom + gap &&
			legendRect.bottom > spheresRect.top - gap;

		document.body.toggleAttribute("data-mobile", wasMobile);
		document.body.toggleAttribute("data-wide", wasWide);

		return collides;
	}

	#applyOverlap(desired = this.#state?.overlapRatio) {
		if (!this.#view.scale || !this.#state) return desired;

		const isWide = Boolean(this.#state.wide || this.#state.mobile);
		document.body.toggleAttribute("data-wide", isWide);

		return this.#view.scale.applyOverlap(desired, { wide: isWide });
	}

	#resetSpheresScroll() {
		const container = this.#dom.spheres;
		if (!container) return;

		requestAnimationFrame(() => {
			container.scrollLeft = 0;
		});
	}

	#startTitleEdit() {
		if (!this.#dom.legend || !this.#state) return;

		this.#titleEditor.start(
			this.#dom.legend,
			this.#state.title ?? "",
			(applied, saved) => {
				this.#state.title = applied;
				document.title = applied || this.#defaultTitle;
				this.#refreshLayout({ checkCollision: true });
				if (saved) {
					this.#dataSource.updateTitleInUrl(applied);
				}
			},
		);
	}

	#handleReverse() {
		const container = this.#dom.spheres;
		if (container) {
			container.setAttribute("data-no-transition", "");
			requestAnimationFrame(() => {
				requestAnimationFrame(() => {
					container.removeAttribute("data-no-transition");
				});
			});
		}

		DomRenderer.reverseLegend(this.#dom.legendList);
		this.#view.scale?.syncLegend(this.#dom.legendList.children);
		this.#view.legendNav?.syncItems();
		this.#resetSpheresScroll();
	}

	#setHoverPair(pair) {
		if (this.#hoveredPair === pair) return;

		const { activeSphere, activeLegend } = App.#CLASSES;
		this.#hoveredPair?.sphere?.classList.remove(activeSphere);
		this.#hoveredPair?.legend?.classList.remove(activeLegend);

		this.#hoveredPair = pair;
		pair?.sphere?.classList.add(activeSphere);
		pair?.legend?.classList.add(activeLegend);

		if (pair) {
			this.#view.spheresNav?.syncFromHover(pair.sphere);
			this.#view.legendNav?.syncFromHover(pair.legend);
		}
	}

	#clearAllPins() {
		const { pinned } = App.#CLASSES;
		for (const el of this.#rootEl.querySelectorAll(`.${pinned}`)) {
			el.classList.remove(pinned);
		}
	}

	async #resetAll() {
		this.#teardownView();
		this.#media?.reset();
		if (location.hash) {
			history.replaceState(null, "", location.pathname + location.search);
		}

		await this.#loadAndMount(() => this.#dataSource.loadDefault());
	}

	#bindRootEvents(signal) {
		this.#rootEl.addEventListener(
			"mouseover",
			e => this.#setHoverPair(this.#view.scale?.getPair(e.target) ?? null),
			{ signal },
		);

		this.#rootEl.addEventListener(
			"mouseout",
			e => {
				if (!this.#hoveredPair) return;
				const next = this.#view.scale?.getPair(e.relatedTarget) ?? null;
				if (next !== this.#hoveredPair) this.#setHoverPair(next);
			},
			{ signal },
		);

		this.#rootEl.addEventListener(
			"click",
			e => {
				if (e.target.closest(App.#SELECTORS.legendTitle)) {
					this.#startTitleEdit();
					return;
				}
				const pair = this.#view.scale?.getPair(e.target);
				if (pair) {
					const { pinned } = App.#CLASSES;
					pair.sphere?.classList.toggle(pinned);
					pair.legend?.classList.toggle(pinned);
				}
			},
			{ signal },
		);
	}

	#bindViewportEvents(signal) {
		window.addEventListener(
			"hashchange",
			() => this.#loadAndMount(() => this.#dataSource.loadInitial()),
			{ signal },
		);

		window.addEventListener(
			"resize",
			() => this.#refreshLayout({ checkCollision: true, resetScroll: true }),
			{ passive: true, signal },
		);

		this.#mobileQuery.addEventListener(
			"change",
			() => this.#refreshLayout({ checkCollision: true, resetScroll: true }),
			{ signal },
		);
	}

	async #runSafely(fn) {
		try {
			await fn();
		} catch (error) {
			this.#logError(error);
		}
	}

	#logError(err) {
		if (err instanceof ParseError) {
			console.error(`[${err.name}] ${err.message}`, err.details);
		} else if (err?.name !== "AbortError") {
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
