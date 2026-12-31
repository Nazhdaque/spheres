/**
 * @typedef {'start start' | 'start center' | 'start end' | 'end end' | 'end center' | 'end start'} LegendPlace
 * @typedef {'block' | 'flex'} LegendMode
 * @typedef {'area' | 'log' | 'linear'} ScaleMode
 * @typedef {'none' | 'asc' | 'desc'} SortMode
 * @typedef {'studio' | 'warm' | 'cool'} LightPreset
 * @typedef {'graphite' | 'quartz' | 'amethyst'} ThemeMode
 *
 * @typedef {Object} SpheresSettings
 * @property {string} dataUrl
 * @property {string} title
 * @property {ThemeMode} theme
 * @property {ScaleMode} scale
 * @property {SortMode} sort
 * @property {LightPreset} light
 * @property {boolean} farLight
 * @property {string} palette
 * @property {boolean} reverse
 * @property {boolean} layerOrder
 * @property {boolean} wide
 * @property {boolean} tooltips
 * @property {number} overlapRatio
 * @property {number} perspectiveAngle
 * @property {number | null} legendWidth
 * @property {number | null} legendCols
 * @property {LegendPlace} legendPlace
 * @property {LegendMode | null} legendMode
 * @property {number} legendZoom
 */

export const LEGEND_PLACES = Object.freeze([
	"start end",
	"end end",
	"end center",
	"end start",
	"start start",
	"start center",
]);

export const LEGEND_MODES = Object.freeze(["block", "flex"]);

export const SCALE_MODES = Object.freeze(["area", "log", "linear"]);

export const SORT_MODES = Object.freeze(["none", "asc", "desc"]);

export const LIGHT_PRESETS = Object.freeze(["studio", "warm", "cool"]);

export const THEME_MODES = Object.freeze(["graphite", "quartz", "amethyst"]);

export const UI_SELECTORS = Object.freeze({
	spheres: ".spheres",
	legend: ".legend",
	legendTitle: ".legend h1",
	logo: ".logo",
});

export const UI_CLASSES = Object.freeze({
	pinned: "is-pinned",
	activeSphere: "legend-active",
	activeLegend: "sphere-active",
});

export const LIGHT_TOASTS = Object.freeze({
	studio: {
		label: "Свет",
		value: "Студийный",
		color: "oklch(0.92 0.015 260)",
	},
	warm: { label: "Свет", value: "Тёплый", color: "oklch(0.82 0.12 76)" },
	cool: { label: "Свет", value: "Холодный", color: "oklch(0.78 0.12 224)" },
});

export const FAR_LIGHT_TOASTS = Object.freeze({
	true: {
		label: "Свет",
		value: "Дальний",
		color: "var(--tone-quartz)",
	},
	false: {
		label: "Свет",
		value: "Ближний",
		color: "var(--tone-graphite)",
	},
});

export const PALETTE_TOASTS = Object.freeze({
	custom: {
		label: "Палитра",
		value: "Ваша",
		color: "oklch(0.74 0.14 145)",
	},
	author: {
		label: "Палитра",
		value: "Авторская",
		color: "oklch(0.56 0.1 278)",
	},
	tailwind: {
		label: "Палитра",
		value: "Tailwind",
		color: "oklch(0.69 0.17 162)",
	},
	catppuccin: {
		label: "Палитра",
		value: "Catppuccin",
		color: "oklch(0.84 0.11 345)",
	},
	nord: { label: "Палитра", value: "Nord", color: "oklch(0.76 0.08 212)" },
	bauhaus: {
		label: "Палитра",
		value: "Баухаус",
		color: "oklch(0.56 0.22 25)",
	},
	monochrome: {
		label: "Палитра",
		value: "Монохром",
		color: "oklch(0.64 0.025 265)",
	},
});

export const THEME_TOASTS = Object.freeze({
	graphite: {
		label: "",
		value: "Графит",
		color: "var(--tone-graphite)",
	},
	quartz: {
		label: "",
		value: "Кварц",
		color: "var(--tone-quartz)",
	},
	amethyst: {
		label: "",
		value: "Аметист",
		color: "var(--tone-amethyst)",
	},
});

export const SETTING_RANGES = Object.freeze({
	overlapRatio: Object.freeze({ min: -1.5, max: 0.85, step: 0.05 }),
	perspectiveAngle: Object.freeze({ min: -32, max: 32, step: 4 }),
	legendCols: Object.freeze({ min: 1, max: 9, step: 1 }),
	legendWidth: Object.freeze({ min: 14, max: 88, step: 2 }),
	legendZoom: Object.freeze({ min: 0.6, max: 1.6, step: 0.1 }),
});

export const clampStep = (current, dir, { min, max, step }) => {
	const next = Math.round((current + dir * step) * 100) / 100;
	return Math.min(max, Math.max(min, next));
};

export const getPerspectiveBounds = ({
	perspectiveAngle = 0,
	layerOrder = true,
	wide = false,
} = {}) => {
	if (wide) {
		return { min: 0, max: 0, canUp: false, canDown: false };
	}
	const { min, max } = SETTING_RANGES.perspectiveAngle;
	const bounds = layerOrder ? { min: 0, max } : { min, max: 0 };
	return {
		...bounds,
		canUp: perspectiveAngle < bounds.max,
		canDown: perspectiveAngle > bounds.min,
	};
};

export const nextPaint = fn => {
	requestAnimationFrame(() => {
		requestAnimationFrame(fn);
	});
};

export const isTypingTarget = target => {
	const tag = target?.tagName;
	return (
		tag === "INPUT" || tag === "TEXTAREA" || Boolean(target?.isContentEditable)
	);
};

/** @type {Readonly<SpheresSettings>} */
export const settings = Object.freeze({
	dataUrl: "data.tsv",
	title: "",
	theme: "amethyst",
	scale: "area",
	sort: "none",
	light: "studio",
	farLight: false,
	palette: "author",
	reverse: true,
	layerOrder: true,
	wide: false,
	tooltips: true,
	overlapRatio: 0.2,
	perspectiveAngle: 0,
	legendWidth: null,
	legendCols: null,
	legendPlace: "start end",
	legendMode: null,
	legendZoom: 1,
});
