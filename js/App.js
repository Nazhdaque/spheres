import "../css/style.css";
import {
	settings,
	nextPaint,
	UI_SELECTORS,
	LIGHT_TOASTS,
	FAR_LIGHT_TOASTS,
	PALETTE_TOASTS,
	THEME_TOASTS,
	THEME_MODES,
	getPerspectiveBounds,
} from "./settings.js";
import { ParseError } from "./data/DataParser.js";
import DataSource from "./data/DataSource.js";
import DomRenderer from "./scene/DomRenderer.js";
import LegendLayout from "./scene/LegendLayout.js";
import ScaleManager from "./scene/ScaleManager.js";
import Lumen from "./scene/Lumen.js";
import IntroAnimator from "./scene/IntroAnimator.js";
import SpherePresenter from "./scene/SpherePresenter.js";
import LayoutController from "./scene/LayoutController.js";
import DropZone from "./ui/DropZone.js";
import MediaController from "./ui/MediaController.js";
import TitleEditor from "./ui/TitleEditor.js";
import TooltipController from "./ui/TooltipController.js";
import HelpModal from "./ui/HelpModal.js";
import ShortcutController from "./ui/ShortcutController.js";
import { SpheresNavigation, LegendNavigation } from "./ui/FocusNavigator.js";
import LegendDrag from "./ui/LegendDrag.js";
import SpheresDrag from "./ui/SpheresDrag.js";
import { PALETTE_NAMES } from "./palettes.js";

class App {
	#rootEl;
	#baseSettings;
	#state = null;
	#layoutMeta = {
		desiredCols: 1,
		targetLen: 14,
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
		presenter: null,
		layout: null,
		spheresNav: null,
		legendNav: null,
		legendDrag: null,
		spheresDrag: null,
		shortcuts: null,
	};
	#baseItems = [];

	#appAbortCtrl = null;
	#urlSyncTimer = null;
	#mountGen = 0;
	#mobileQuery = window.matchMedia("(width <= 992px)");

	constructor(selector, cfg) {
		const root = document.querySelector(selector);
		if (!root) throw new Error(`Root element "${selector}" not found`);

		this.#rootEl = root;
		this.#baseSettings = cfg;
		this.#dataSource = new DataSource(cfg.dataUrl, cfg);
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
		clearTimeout(this.#urlSyncTimer);
		this.#urlSyncTimer = null;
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
		this.#view.legendDrag?.destroy();
		this.#view.spheresDrag?.destroy();
		this.#view.shortcuts?.destroy();
		this.#view = {
			scale: null,
			lumen: null,
			intro: null,
			presenter: null,
			layout: null,
			spheresNav: null,
			legendNav: null,
			legendDrag: null,
			spheresDrag: null,
			shortcuts: null,
		};
		this.#baseItems = [];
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
			targetLen: layout.targetLen,
		};
	}

	#resolvePaletteState(parsed, prev) {
		const explicitlyPresetFromUrl =
			!prev && Boolean(parsed.meta.palette) && parsed.meta.palette !== "custom";

		const hasCustomPalette =
			!explicitlyPresetFromUrl &&
			this.#dataSource.isCustomData &&
			parsed.items.some(it => it.hasCustomColor);

		let customPaletteIndex = prev?.customPaletteIndex ?? null;
		if (hasCustomPalette && customPaletteIndex === null) {
			const prevIdx = PALETTE_NAMES.indexOf(prev?.palette);
			customPaletteIndex = prevIdx > 0 ? prevIdx + 1 : 0;
		} else if (!hasCustomPalette) {
			customPaletteIndex = null;
		}

		const inheritedPalette =
			prev?.palette === "custom" && !hasCustomPalette
				? this.#baseSettings.palette
				: prev?.palette;

		const palette =
			parsed.meta.palette ??
			(hasCustomPalette ? "custom" : inheritedPalette) ??
			this.#baseSettings.palette;

		return { palette, hasCustomPalette, customPaletteIndex };
	}

	#mount(parsed) {
		const prev = this.#state;
		const wasLegendHidden = Boolean(this.#dom.legend?.hidden);

		this.#teardownView();

		const initialPlace =
			parsed.meta.legendPlace ??
			prev?.legendPlace ??
			(this.#mobileQuery.matches
				? "end center"
				: this.#baseSettings.legendPlace);

		const paletteState = this.#resolvePaletteState(parsed, prev);
		const isWide = Boolean(
			parsed.meta.wide ?? prev?.wide ?? this.#baseSettings.wide,
		);
		const rawAngle =
			parsed.meta.perspectiveAngle ??
			prev?.perspectiveAngle ??
			this.#baseSettings.perspectiveAngle;

		this.#state = {
			...this.#baseSettings,
			...(prev && {
				theme: prev.theme,
				scale: prev.scale,
				sort: prev.sort,
				light: prev.light,
				farLight: prev.farLight,
				reverse: prev.reverse,
				layerOrder: prev.layerOrder,
				wide: prev.wide,
				overlapRatio: prev.overlapRatio,
				perspectiveAngle: prev.perspectiveAngle,
				legendPlace: prev.legendPlace,
				legendZoom: prev.legendZoom,
			}),
			...parsed.meta,
			...paletteState,
			wide: isWide,
			perspectiveAngle: isWide ? 0 : rawAngle,
			legendPlace: initialPlace,
			tooltips: this.#tooltip?.enabled ?? this.#baseSettings.tooltips,
		};

		this.#applyTheme(this.#state.theme, { morph: Boolean(prev) });
		this.#syncPerspectiveState();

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

		const scale = new ScaleManager(this.#dom.spheres, rendered.legendItems);
		const lumen = new Lumen(this.#dom.spheres, { ease: 0.11 });
		lumen.setFarLight(this.#state.farLight);
		const spheresNav = new SpheresNavigation(UI_SELECTORS.spheres);
		const legendNav = new LegendNavigation(UI_SELECTORS.legend);

		const layout = new LayoutController({
			spheresEl: this.#dom.spheres,
			legendEl: this.#dom.legend,
			legendListEl: this.#dom.legendList,
			state: this.#state,
			baseItems: this.#baseItems,
			layoutMeta: this.#layoutMeta,
			scale,
			lumen,
			titleEditor: this.#titleEditor,
			mobileQuery: this.#mobileQuery,
		});

		const presenter = new SpherePresenter({
			rootEl: this.#rootEl,
			spheresEl: this.#dom.spheres,
			legendListEl: this.#dom.legendList,
			state: this.#state,
			baseItems: this.#baseItems,
			scale,
			spheresNav,
			legendNav,
			onPerspectiveSync: () => layout.applyPerspective(),
			onScrollReset: () => layout.resetSpheresScroll(),
		});

		presenter.applyPalette(this.#state.palette);

		this.#view = {
			scale,
			lumen,
			intro: new IntroAnimator({
				lumen,
				legendEl: this.#dom.legend,
			}),
			presenter,
			layout,
			spheresNav,
			legendNav,
			legendDrag: new LegendDrag({
				rootEl: this.#rootEl,
				legendEl: this.#dom.legend,
				settings: this.#state,
				canPlaceInSlot: (ghostEl, place) =>
					layout.canPlaceGhostInSlot(ghostEl, place),
				onPlaceCommit: place => {
					layout.setLegendPlace(place);
					this.#scheduleUrlSync();
				},
			}),
			spheresDrag: new SpheresDrag({
				spheresEl: this.#dom.spheres,
				settings: this.#state,
				helpModal: this.#helpModal,
				onAction: actionId => this.#view.shortcuts?.execute(actionId),
			}),
			shortcuts: new ShortcutController({
				spheresEl: this.#dom.spheres,
				legendWrapperEl: this.#dom.legend,
				legendListEl: this.#dom.legendList,
				settings: this.#state,
				layoutMeta: this.#layoutMeta,
				helpModal: this.#helpModal,
				media: this.#media,
				...this.#createShortcutCallbacks(layout, presenter, lumen),
			}),
		};

		if (this.#state.sort !== "none") {
			presenter.applyOrder();
		}

		this.#dom.spheres?.setAttribute("data-no-transition", "");
		layout.refresh({ syncViewport: true, resetScroll: true });
		nextPaint(() => {
			this.#dom.spheres?.removeAttribute("data-no-transition");
		});
	}

	#createShortcutCallbacks(layout, presenter, lumen) {
		return {
			onReverse: () => {
				presenter.reorderSpheres();
				this.#scheduleUrlSync();
			},
			onLayerChange: () => {
				layout.applyPerspective();
				this.#syncPerspectiveState();
				this.#scheduleUrlSync();
			},
			onSort: () => {
				presenter.cycleSort();
				this.#scheduleUrlSync();
			},
			onLightChange: light => {
				lumen.refresh();
				this.#showToast(LIGHT_TOASTS, light);
				this.#scheduleUrlSync();
			},
			onFarLightChange: enabled => {
				lumen.setFarLight(enabled);
				this.#showToast(FAR_LIGHT_TOASTS, String(enabled));
				this.#scheduleUrlSync();
			},
			onPaletteChange: palette => {
				presenter.applyPalette(palette);
				lumen.refresh();
				this.#showToast(PALETTE_TOASTS, palette);
				this.#scheduleUrlSync();
			},
			onThemeChange: theme => {
				this.#applyTheme(theme, { toast: true });
				this.#scheduleUrlSync();
			},
			onOverlapChange: desired => {
				const applied = layout.applyOverlap(desired);
				this.#scheduleUrlSync();
				return applied;
			},
			onPerspectiveChange: angle => {
				layout.applyPerspective(angle);
				this.#syncPerspectiveState();
				this.#scheduleUrlSync();
			},
			onToggleWide: () => {
				layout.applyOverlap();
				lumen.refresh();
				this.#scheduleUrlSync();
			},
			onToggleLegend: () => layout.toggleLegend(),
			onToggleTooltips: enabled => this.#tooltip?.setEnabled(enabled),
			onEditTitle: () =>
				layout.startTitleEdit(this.#defaultTitle, applied =>
					this.#dataSource.updateTitleInUrl(applied),
				),
			onLegendLayoutChange: () => {
				layout.refresh();
				this.#scheduleUrlSync();
			},
			canCommitLegendLayout: () => !layout.isLegendOverflowing(),
			onClearPins: () => presenter.clearAllPins(),
			onSkipIntro: () => {
				if (!lumen.isIntroActive) return false;
				this.#view.intro?.cancel();
				return true;
			},
			onResetSpheres: () => {
				this.#resetSpheres();
				this.#scheduleUrlSync();
			},
			onResetLegend: () => {
				this.#resetLegend();
				this.#scheduleUrlSync();
			},
			onResetMedia: () => this.#media?.resetAdjustments(),
			onReset: () => this.#resetAll(),
			onHardReload: () => this.#prepareHardReload(),
		};
	}

	#applyTheme(theme = "graphite", { toast = false, morph = true } = {}) {
		const prevTheme = document.body.dataset.theme;
		const resolved = THEME_MODES.includes(theme) ? theme : "graphite";
		const isDarkMorph =
			morph &&
			Boolean(prevTheme) &&
			prevTheme !== resolved &&
			prevTheme !== "quartz" &&
			resolved !== "quartz";

		document.body.classList.toggle("is-theme-morphing", isDarkMorph);
		document.body.dataset.theme = resolved;
		this.#media?.setTheme(resolved === "quartz" ? "quartz" : "graphite");
		this.#view.lumen?.refresh();

		if (toast) {
			this.#showToast(THEME_TOASTS, resolved);
		}
	}

	#syncPerspectiveState() {
		const angle = this.#state?.perspectiveAngle ?? 0;
		const { canUp, canDown } = getPerspectiveBounds(this.#state);

		document.body.toggleAttribute("data-perspective", Boolean(angle));
		document.body.toggleAttribute("data-no-persp-up", !canUp);
		document.body.toggleAttribute("data-no-persp-down", !canDown);
	}

	#showToast(map, key) {
		const info = map[key];
		if (info) {
			this.#tooltip?.showToast(info.label, info.value, info.color);
		}
	}

	#resetSpheres() {
		if (!this.#state || !this.#dom.spheres) return;

		const {
			scale,
			sort,
			light,
			farLight,
			reverse,
			layerOrder,
			overlapRatio,
			perspectiveAngle,
		} = this.#baseSettings;

		const defaultPalette = this.#state.hasCustomPalette
			? "custom"
			: this.#baseSettings.palette;

		Object.assign(this.#state, {
			scale,
			sort,
			light,
			farLight,
			palette: defaultPalette,
			reverse,
			layerOrder,
			overlapRatio,
			perspectiveAngle,
		});

		this.#view.lumen?.setFarLight(farLight);
		this.#dom.spheres.dataset.scale = scale;
		this.#dom.spheres.dataset.light = light;
		this.#dom.spheres.style.setProperty(
			"--layer-order",
			layerOrder ? "1" : "0",
		);

		this.#view.presenter?.applyPalette(defaultPalette);
		this.#view.presenter?.reorderSpheres();
		this.#state.overlapRatio =
			this.#view.layout?.applyOverlap(overlapRatio) ?? overlapRatio;
		this.#view.layout?.applyPerspective(perspectiveAngle);
		this.#syncPerspectiveState();
	}

	#resetLegend() {
		if (!this.#state || !this.#dom.legend || !this.#dom.legendList) return;

		this.#dom.legend.hidden = false;

		const isMobileViewport = this.#mobileQuery.matches;
		const defaultPlace = isMobileViewport
			? "end center"
			: this.#baseSettings.legendPlace;

		const layout = LegendLayout.compute(this.#baseItems, {
			legendZoom: this.#baseSettings.legendZoom,
			isMobile: isMobileViewport,
		});

		Object.assign(this.#state, {
			legendPlace: defaultPlace,
			legendZoom: this.#baseSettings.legendZoom,
		});
		this.#applyLegendLayoutState(layout);

		this.#dom.legend.style.setProperty("--width", String(layout.width));
		this.#dom.legend.style.setProperty("--place", defaultPlace);
		this.#dom.legend.style.setProperty(
			"--zoom",
			String(this.#baseSettings.legendZoom),
		);
		this.#dom.legendList.style.setProperty("--col", String(layout.cols));
		this.#dom.legendList.style.setProperty("--mode", layout.mode);

		this.#view.layout?.refresh({ syncViewport: true });
	}

	async #resetAll() {
		clearTimeout(this.#urlSyncTimer);
		this.#dataSource.clearViewInUrl();
		this.#media?.reset();
		this.#applyTheme(this.#baseSettings.theme);
		this.#tooltip?.setEnabled(this.#baseSettings.tooltips);
		if (this.#state) {
			this.#state.wide = this.#baseSettings.wide;
		}
		this.#resetSpheres();
		this.#resetLegend();
		this.#view.presenter?.clearAllPins();
		this.#scheduleUrlSync();

		if (this.#state?.theme !== "quartz") {
			nextPaint(() => {
				this.#view.intro?.play();
			});
		}
	}

	#scheduleUrlSync() {
		clearTimeout(this.#urlSyncTimer);
		this.#urlSyncTimer = setTimeout(() => {
			if (this.#state) {
				this.#dataSource.updateViewInUrl(this.#state);
			}
		}, 250);
	}

	#prepareHardReload() {
		if (location.hash) {
			history.replaceState(null, "", location.pathname + location.search);
		}
	}

	#bindRootEvents(signal) {
		this.#rootEl.addEventListener(
			"mouseover",
			e =>
				this.#view.presenter?.setHoverPair(
					this.#view.scale?.getPair(e.target) ?? null,
				),
			{ signal },
		);

		this.#rootEl.addEventListener(
			"mouseout",
			e => {
				const next = this.#view.scale?.getPair(e.relatedTarget) ?? null;
				this.#view.presenter?.setHoverPair(next);
			},
			{ signal },
		);

		this.#rootEl.addEventListener(
			"click",
			e => {
				if (e.target.closest(UI_SELECTORS.legendTitle)) {
					this.#view.layout?.startTitleEdit(this.#defaultTitle, applied =>
						this.#dataSource.updateTitleInUrl(applied),
					);
					return;
				}
				const pair = this.#view.scale?.getPair(e.target);
				if (pair) {
					this.#view.presenter?.togglePin(pair);
					if (e.detail > 0 && document.activeElement instanceof HTMLElement) {
						document.activeElement.blur();
					}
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
			() =>
				this.#view.layout?.refresh({ syncViewport: true, resetScroll: true }),
			{ passive: true, signal },
		);

		this.#mobileQuery.addEventListener(
			"change",
			() =>
				this.#view.layout?.refresh({ syncViewport: true, resetScroll: true }),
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
