import "../css/style.css";
import {
	settings,
	nextPaint,
	SORT_MODES,
	UI_SELECTORS,
	UI_CLASSES,
	LIGHT_TOASTS,
	PALETTE_TOASTS,
	THEME_TOASTS,
	THEME_MODES,
} from "./settings.js";
import { getPaletteColor } from "./palettes.js";
import { ParseError } from "./data/DataParser.js";
import ColorConverter from "./data/ColorConverter.js";
import DataSource from "./data/DataSource.js";
import DomRenderer from "./scene/DomRenderer.js";
import LegendLayout from "./scene/LegendLayout.js";
import ScaleManager from "./scene/ScaleManager.js";
import Lumen from "./scene/Lumen.js";
import IntroAnimator from "./scene/IntroAnimator.js";
import DropZone from "./ui/DropZone.js";
import MediaController from "./ui/MediaController.js";
import TitleEditor from "./ui/TitleEditor.js";
import TooltipController from "./ui/TooltipController.js";
import HelpModal from "./ui/HelpModal.js";
import ShortcutController from "./ui/ShortcutController.js";
import { SpheresNavigation, LegendNavigation } from "./ui/FocusNavigator.js";
import PngExporter from "./export/PngExporter.js";

class App {
	#rootEl;
	#baseSettings;
	#state = null;
	#layoutMeta = {
		desiredCols: 1,
		userPinnedCols: false,
		avgLen: 12,
		maxWordLen: 8,
	};
	#defaultTitle = document.title;

	#dataSource;
	#media = null;
	#dropZone = null;
	#helpModal = null;
	#tooltip = null;
	#titleEditor = new TitleEditor();

	#dom = { legend: null, legendList: null, spheres: null };
	#view = {
		scale: null,
		lumen: null,
		intro: null,
		spheresNav: null,
		legendNav: null,
		shortcuts: null,
	};
	#baseItems = [];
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
		this.#media = new MediaController(UI_SELECTORS.logo);

		this.#helpModal?.destroy();
		this.#helpModal = new HelpModal("#help-modal", {
			onAction: actionId => this.#view.shortcuts?.execute(actionId),
		});

		this.#tooltip?.destroy();
		this.#tooltip = new TooltipController(this.#rootEl, {
			enabled: this.#baseSettings.tooltips,
		});

		this.#dropZone?.destroy();
		this.#dropZone = new DropZone(window, {
			onData: raw => this.#handleIncomingRaw(raw),
			onImage: file => this.#media.handleImageFile(file),
			onError: err => this.#logError(err),
		});

		this.#bindRootEvents(signal);
		this.#bindViewportEvents(signal);

		await this.#loadAndMount(() => this.#dataSource.loadInitial(), {
			isInitialLoad: true,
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
		this.#tooltip?.destroy();

		this.#dropZone = null;
		this.#media = null;
		this.#helpModal = null;
		this.#tooltip = null;
		this.#rootEl.replaceChildren();
		document.title = this.#defaultTitle;
	}

	#teardownView() {
		this.#titleEditor.cancel();
		this.#tooltip?.hide();
		this.#view.intro?.destroy();
		this.#view.lumen?.destroy();
		this.#view.spheresNav?.destroy();
		this.#view.legendNav?.destroy();
		this.#view.shortcuts?.destroy();
		this.#view = {
			scale: null,
			lumen: null,
			intro: null,
			spheresNav: null,
			legendNav: null,
			shortcuts: null,
		};
		this.#baseItems = [];
		this.#hoveredPair = null;
	}

	async #loadAndMount(loader, { isInitialLoad = false } = {}) {
		const gen = ++this.#mountGen;
		await this.#runSafely(async () => {
			if (document.readyState !== "complete") {
				await new Promise(resolve =>
					window.addEventListener("load", resolve, { once: true }),
				);
			}
			const parsed = await loader();
			if (gen !== this.#mountGen) return;
			this.#mount(parsed);
			this.#view.lumen?.refresh();

			if (isInitialLoad) {
				nextPaint(() => {
					if (gen === this.#mountGen) this.#playInitialIntro();
				});
			}
		});
	}

	#playInitialIntro() {
		const firstVisit = Boolean(this.#helpModal?.isFirstVisit());
		const isDarkScene = this.#state?.theme !== "quartz";
		const openHelpAfter = firstVisit ? () => this.#helpModal?.open() : null;

		if (!isDarkScene || !this.#view.intro) {
			openHelpAfter?.();
			return;
		}

		this.#view.intro.play({ onComplete: openHelpAfter });
	}

	async #handleIncomingRaw(raw) {
		await this.#loadAndMount(() =>
			this.#dataSource.parseAndSync(raw, { syncUrl: true }),
		);
	}

	#applyLegendLayoutState(layout) {
		Object.assign(this.#state, {
			legendCols: layout.cols,
			legendWidth: layout.width,
			legendMode: layout.mode,
		});

		this.#layoutMeta = {
			desiredCols: layout.cols,
			userPinnedCols: false,
			avgLen: layout.avgLen,
			maxWordLen: layout.maxWordLen,
		};
	}

	#mount(parsed) {
		const prev = this.#state;
		const wasLegendHidden = Boolean(this.#dom.legend?.hidden);

		this.#teardownView();

		const explicitMobile =
			parsed.meta.mobile ??
			(this.#mobilePinned ? prev?.mobile : this.#baseSettings.mobile);
		this.#mobilePinned = explicitMobile !== null;

		this.#state = {
			...this.#baseSettings,
			...(prev && {
				theme: prev.theme,
				scale: prev.scale,
				sort: prev.sort,
				light: prev.light,
				palette: prev.palette,
				reverse: prev.reverse,
				layerOrder: prev.layerOrder,
				wide: prev.wide,
				overlapRatio: prev.overlapRatio,
				perspectiveAngle: prev.perspectiveAngle,
				legendPlace: prev.legendPlace,
				legendZoom: prev.legendZoom,
			}),
			...parsed.meta,
			tooltips: this.#tooltip?.enabled ?? this.#baseSettings.tooltips,
			mobile: Boolean(explicitMobile ?? this.#mobileQuery.matches),
		};

		this.#applyTheme(this.#state.theme);

		const rendered = DomRenderer.render(parsed, this.#rootEl, this.#state);
		rendered.legendWrapper.hidden = wasLegendHidden;
		this.#applyLegendLayoutState(rendered.legendLayout);

		document.title = rendered.title || this.#defaultTitle;

		this.#dom = {
			legend: rendered.legendWrapper,
			legendList: rendered.legendList,
			spheres: rendered.spheresContainer,
		};

		const spheresArr = Array.from(rendered.spheresContainer.children);
		const legendsArr = Array.from(rendered.legendItems);
		const len = spheresArr.length;
		const isReverse = Boolean(this.#state.reverse);

		this.#baseItems = parsed.items.map((item, i) => {
			const domIdx = isReverse ? len - 1 - i : i;
			return {
				value: item.value,
				legend: item.legend,
				color: item.color,
				hasCustomColor: item.hasCustomColor,
				paletteIndex: item.paletteIndex ?? i,
				sphere: spheresArr[domIdx],
				legendEl: legendsArr[domIdx],
			};
		});

		if (this.#state.palette !== this.#baseSettings.palette) {
			this.#applyPalette(this.#state.palette, { useCustomColors: true });
		}

		const lumen = new Lumen(this.#dom.spheres, { ease: 0.11 });

		this.#view = {
			scale: new ScaleManager(this.#dom.spheres, rendered.legendItems),
			lumen,
			intro: new IntroAnimator({
				lumen,
				legendEl: this.#dom.legend,
			}),
			spheresNav: new SpheresNavigation(UI_SELECTORS.spheres),
			legendNav: new LegendNavigation(UI_SELECTORS.legend),
			shortcuts: new ShortcutController({
				spheresEl: this.#dom.spheres,
				legendWrapperEl: this.#dom.legend,
				legendListEl: this.#dom.legendList,
				settings: this.#state,
				layoutMeta: this.#layoutMeta,
				helpModal: this.#helpModal,
				media: this.#media,
				onReverse: () => this.#reorderSpheres(),
				onLayerChange: () => this.#applyPerspective(),
				onSort: () => this.#cycleSort(),
				onLightChange: light => {
					this.#view.lumen?.refresh();
					this.#showLightToast(light);
				},
				onPaletteChange: palette => {
					this.#applyPalette(palette);
					this.#showPaletteToast(palette);
				},
				onThemeChange: theme => this.#applyTheme(theme, { toast: true }),
				onOverlapChange: desired => this.#applyOverlap(desired),
				onPerspectiveChange: angle => this.#applyPerspective(angle),
				onToggleWide: () => this.#applyOverlap(),
				onToggleMobile: () => {
					this.#mobilePinned = true;
					this.#refreshLayout({ resetScroll: true });
				},
				onToggleLegend: () => this.#toggleLegend(),
				onToggleTooltips: enabled => this.#tooltip?.setEnabled(enabled),
				onEditTitle: () => this.#startTitleEdit(),
				onLegendLayoutChange: () => this.#refreshLayout(),
				onClearPins: () => this.#clearAllPins(),
				onSkipIntro: () => {
					if (!this.#view.lumen?.isIntroActive) return false;
					this.#view.intro?.cancel();
					return true;
				},
				onResetSpheres: () => this.#resetSpheres(),
				onResetLegend: () => this.#resetLegend(),
				onResetMedia: () => this.#media?.resetAdjustments(),
				onReset: () => this.#resetAll(),
				onHardReload: () => this.#prepareHardReload(),
				onExportPng: () => this.#exportPng(),
			}),
		};

		if (this.#state.sort !== "none") {
			this.#applyOrder();
		}

		this.#dom.spheres?.setAttribute("data-no-transition", "");
		this.#refreshLayout({ checkCollision: true, resetScroll: true });
		nextPaint(() => {
			this.#dom.spheres?.removeAttribute("data-no-transition");
		});
	}

	#refreshLayout({ checkCollision = false, resetScroll = false } = {}) {
		if (!this.#state || !this.#view.scale) return;

		if (checkCollision && !this.#mobilePinned) {
			this.#state.mobile = this.#shouldUseMobile();
		}

		const isMobile = Boolean(this.#state.mobile);
		document.body.toggleAttribute("data-mobile", isMobile);

		if (
			this.#state.legendMode === "block" &&
			this.#dom.legendList &&
			!this.#dom.legend?.hidden
		) {
			const count = this.#dom.legendList.children.length;
			const targetCols = isMobile
				? LegendLayout.computeResponsiveCols({
						count,
						desiredCols: this.#layoutMeta.desiredCols,
						widthVw: this.#state.legendWidth,
						avgLen: this.#layoutMeta.avgLen,
						zoom: this.#state.legendZoom,
						isMobile: true,
						userPinnedCols: this.#layoutMeta.userPinnedCols,
					})
				: this.#layoutMeta.desiredCols;

			if (this.#state.legendCols !== targetCols) {
				this.#state.legendCols = targetCols;
				this.#dom.legendList.style.setProperty("--col", String(targetCols));
			}
		}

		if (!this.#dom.legend?.hidden) {
			LegendLayout.fitBounds(this.#dom.legend);
		}
		this.#view.scale.invalidateMetrics();
		this.#applyOverlap();
		this.#applyPerspective();

		if (resetScroll) {
			this.#resetSpheresScroll();
		}
	}

	#shouldUseMobile() {
		if (this.#mobileQuery.matches) return true;
		if (!this.#dom.legend || !this.#dom.spheres || this.#dom.legend.hidden) {
			return false;
		}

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

	#applyPerspective(angle = this.#state?.perspectiveAngle ?? 0) {
		if (!this.#view.scale || !this.#state) return;

		const resolved = this.#state.mobile ? 0 : angle;
		this.#view.scale.applyPerspective(resolved);
		this.#view.lumen?.refresh();
	}

	#resetSpheresScroll() {
		const container = this.#dom.spheres;
		if (!container) return;

		requestAnimationFrame(() => {
			container.scrollLeft = 0;
		});
	}

	#toggleLegend() {
		if (!this.#dom.legend) return;
		this.#dom.legend.hidden = !this.#dom.legend.hidden;
		this.#refreshLayout({ checkCollision: true });
	}

	#startTitleEdit() {
		if (!this.#dom.legend || !this.#state) return;

		this.#dom.legend.hidden = false;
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

	#applyTheme(theme = "graphite", { toast = false } = {}) {
		const prevTheme = document.body.dataset.theme;
		const resolved = THEME_MODES.includes(theme) ? theme : "graphite";
		const isDarkMorph =
			Boolean(prevTheme) &&
			prevTheme !== resolved &&
			prevTheme !== "quartz" &&
			resolved !== "quartz";

		document.body.classList.toggle("is-theme-morphing", isDarkMorph);
		document.body.dataset.theme = resolved;
		this.#media?.setTheme(resolved === "quartz" ? "quartz" : "graphite");
		this.#view.lumen?.refresh();

		if (toast) {
			const info = THEME_TOASTS[resolved];
			if (info) {
				this.#tooltip?.showToast(info.label, info.value, info.color);
			}
		}
	}

	#showLightToast(lightName) {
		const info = LIGHT_TOASTS[lightName];
		if (info) {
			this.#tooltip?.showToast(info.label, info.value, info.color);
		}
	}

	#showPaletteToast(paletteName) {
		const info = PALETTE_TOASTS[paletteName];
		if (info) {
			this.#tooltip?.showToast(info.label, info.value, info.color);
		}
	}

	#applyPalette(paletteName, { useCustomColors = false } = {}) {
		if (!this.#baseItems.length) return;

		for (const item of this.#baseItems) {
			const hex =
				useCustomColors && item.hasCustomColor
					? item.color
					: getPaletteColor(paletteName, item.paletteIndex);
			const { l, c, h } = ColorConverter.hexToOklch(hex);
			const colorString = `oklch(${l} ${c} ${h})`;

			item.sphere?.style.setProperty("--c-main", colorString);
			if (item.legendEl) {
				item.legendEl.style.setProperty("--c-main", colorString);
			}
		}

		if (this.#dom.legendList) {
			this.#dom.legendList.style.display = "none";
			void this.#dom.legendList.offsetHeight;
			this.#dom.legendList.style.display = "";
		}

		this.#dom.spheres?.dispatchEvent(new Event("scroll"));
	}

	#getOrderedItems(sort = this.#state.sort, reverse = this.#state.reverse) {
		const ordered = [...this.#baseItems];
		if (sort === "asc") {
			ordered.sort((a, b) => a.value - b.value);
		} else if (sort === "desc") {
			ordered.sort((a, b) => b.value - a.value);
		}
		return reverse ? ordered.reverse() : ordered;
	}

	#applyOrder() {
		if (!this.#baseItems.length || !this.#state) return;

		const ordered = this.#getOrderedItems();
		DomRenderer.applyOrder(
			this.#dom.spheres,
			this.#dom.legendList,
			ordered.map(({ sphere, legendEl }) => ({ sphere, legend: legendEl })),
			false,
		);
		this.#view.scale?.syncOrder(this.#dom.legendList.children);
		this.#applyPerspective();
		this.#view.spheresNav?.syncItems();
		this.#view.legendNav?.syncItems();
	}

	#cycleSort() {
		if (!this.#state || !this.#dom.spheres) return;

		const currentSpheres = Array.from(this.#dom.spheres.children);
		const isSameOrder = items =>
			items.every((item, idx) => item.sphere === currentSpheres[idx]);

		let idx = SORT_MODES.indexOf(this.#state.sort);
		for (let step = 0; step < SORT_MODES.length; step++) {
			idx = (idx + 1) % SORT_MODES.length;
			const candidate = SORT_MODES[idx];
			if (!isSameOrder(this.#getOrderedItems(candidate))) {
				this.#state.sort = candidate;
				break;
			}
		}

		this.#reorderSpheres();
	}

	#reorderSpheres() {
		const container = this.#dom.spheres;
		if (!container) return;

		const spheres = Array.from(container.children);
		for (const el of spheres) el.style.transform = "";

		const firstLeft = new Map(
			spheres.map(el => [el, el.getBoundingClientRect().left]),
		);

		this.#applyOrder();

		const deltas = new Map();
		for (const el of spheres) {
			const dx = (firstLeft.get(el) ?? 0) - el.getBoundingClientRect().left;
			if (Math.abs(dx) > 0.5) deltas.set(el, dx);
		}

		if (deltas.size > 0) {
			container.setAttribute("data-no-transition", "");
			for (const [el, dx] of deltas) {
				const isRaised = el.classList.contains(UI_CLASSES.pinned);
				el.style.transform = isRaised
					? `translate3d(calc(var(--persp-x, 0px) + ${dx}px), calc(var(--persp-y, 0px) + var(--jump-height)), 0) scale(var(--scale-factor), var(--scale-factor))`
					: `translate3d(calc(var(--persp-x, 0px) + ${dx}px), var(--persp-y, 0px), 0) scale(var(--persp-scale, 1), var(--persp-scale, 1))`;
			}

			nextPaint(() => {
				container.removeAttribute("data-no-transition");
				for (const el of deltas.keys()) {
					el.style.transform = "";
				}
			});
		}

		this.#resetSpheresScroll();
	}

	#setHoverPair(pair) {
		if (this.#hoveredPair === pair) return;

		const { activeSphere, activeLegend } = UI_CLASSES;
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
		const { pinned } = UI_CLASSES;
		for (const el of this.#rootEl.querySelectorAll(`.${pinned}`)) {
			el.classList.remove(pinned);
		}
	}

	#resetSpheres() {
		if (!this.#state || !this.#dom.spheres) return;

		const {
			scale,
			sort,
			light,
			palette,
			reverse,
			layerOrder,
			overlapRatio,
			perspectiveAngle,
		} = this.#baseSettings;

		Object.assign(this.#state, {
			scale,
			sort,
			light,
			palette,
			reverse,
			layerOrder,
			overlapRatio,
			perspectiveAngle,
		});

		this.#dom.spheres.dataset.scale = scale;
		this.#dom.spheres.dataset.light = light;
		this.#dom.spheres.style.setProperty(
			"--layer-order",
			layerOrder ? "1" : "0",
		);

		this.#applyPalette(palette, { useCustomColors: true });
		this.#reorderSpheres();
		this.#state.overlapRatio = this.#applyOverlap(overlapRatio) ?? overlapRatio;
		this.#applyPerspective(perspectiveAngle);
	}

	#resetLegend() {
		if (!this.#state || !this.#dom.legend || !this.#dom.legendList) return;

		this.#dom.legend.hidden = false;

		const layout = LegendLayout.compute(this.#baseItems, {
			legendZoom: this.#baseSettings.legendZoom,
		});

		Object.assign(this.#state, {
			legendPlace: this.#baseSettings.legendPlace,
			legendZoom: this.#baseSettings.legendZoom,
		});
		this.#applyLegendLayoutState(layout);

		this.#dom.legend.style.setProperty("--width", String(layout.width));
		this.#dom.legend.style.setProperty(
			"--place",
			this.#baseSettings.legendPlace,
		);
		this.#dom.legend.style.setProperty(
			"--zoom",
			String(this.#baseSettings.legendZoom),
		);
		this.#dom.legendList.style.setProperty("--col", String(layout.cols));
		this.#dom.legendList.style.setProperty("--mode", layout.mode);

		this.#refreshLayout();
	}

	async #resetAll() {
		this.#media?.reset();
		this.#applyTheme(this.#baseSettings.theme);
		this.#tooltip?.setEnabled(this.#baseSettings.tooltips);
		if (this.#state) {
			this.#state.wide = this.#baseSettings.wide;
			this.#mobilePinned = false;
		}
		this.#resetSpheres();
		this.#resetLegend();
		this.#clearAllPins();

		if (this.#state?.theme !== "quartz") {
			nextPaint(() => {
				this.#view.intro?.play();
			});
		}
	}

	#prepareHardReload() {
		if (location.hash) {
			history.replaceState(null, "", location.pathname + location.search);
		}
	}

	async #exportPng() {
		this.#helpModal?.close();
		this.#tooltip?.hide();
		this.#setHoverPair(null);

		await PngExporter.export({
			spheresEl: this.#dom.spheres,
			legendEl: this.#dom.legend,
			title: this.#state?.title ?? "",
			theme: this.#state?.theme ?? "amethyst",
			onDone: () => {
				const accent =
					getComputedStyle(document.body)
						.getPropertyValue("--toast-tone")
						.trim() || "oklch(0.74 0.15 295)";
				this.#tooltip?.showToast("Экспорт", "PNG сохранён", accent);
			},
		});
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
				if (e.target.closest(UI_SELECTORS.legendTitle)) {
					this.#startTitleEdit();
					return;
				}
				const pair = this.#view.scale?.getPair(e.target);
				if (pair) {
					const { pinned } = UI_CLASSES;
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
