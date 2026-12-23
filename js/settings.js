/**
 * @typedef {'start start' | 'start end' | 'end end' | 'end start'} LegendPlace
 * @typedef {'block' | 'flex'} LegendMode
 * @typedef {'area' | 'log' | 'linear'} ScaleMode
 * @typedef {'none' | 'asc' | 'desc'} SortMode
 * @typedef {'studio' | 'warm' | 'cool' | 'sunset'} LightPreset
 * @typedef {'dark' | 'light'} ThemeMode
 *
 * @typedef {Object} SpheresSettings
 * @property {string} dataUrl
 * @property {string} title
 * @property {ThemeMode} theme
 * @property {ScaleMode} scale
 * @property {SortMode} sort
 * @property {LightPreset} light
 * @property {string} palette
 * @property {boolean} reverse
 * @property {boolean} layerOrder
 * @property {boolean} wide
 * @property {boolean | null} mobile
 * @property {boolean} compact
 * @property {boolean} tooltips
 * @property {number} overlapRatio
 * @property {number | null} legendWidth
 * @property {number | null} legendCols
 * @property {LegendPlace} legendPlace
 * @property {LegendMode | null} legendMode
 * @property {number} legendZoom
 */

export const LEGEND_PLACES = Object.freeze([
	"start start",
	"start end",
	"end end",
	"end start",
]);

export const LEGEND_MODES = Object.freeze(["block", "flex"]);

export const SCALE_MODES = Object.freeze(["area", "log", "linear"]);

export const SORT_MODES = Object.freeze(["none", "asc", "desc"]);

export const LIGHT_PRESETS = Object.freeze([
	"studio",
	"warm",
	"cool",
	"sunset",
]);

export const SETTING_RANGES = Object.freeze({
	overlapRatio: Object.freeze({ min: -1.5, max: 0.85, step: 0.05 }),
	legendCols: Object.freeze({ min: 1, max: 9, step: 1 }),
	legendWidth: Object.freeze({ min: 18, max: 85, step: 5 }),
	legendZoom: Object.freeze({ min: 0.6, max: 1.6, step: 0.1 }),
});

export const clampStep = (current, dir, { min, max, step }) => {
	const next = Math.round((current + dir * step) * 100) / 100;
	return Math.min(max, Math.max(min, next));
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
	theme: "dark",
	scale: "area",
	sort: "none",
	light: "studio",
	palette: "studio",
	reverse: true,
	layerOrder: true,
	wide: false,
	mobile: null,
	compact: true,
	tooltips: true,
	overlapRatio: 0.2,
	legendWidth: null,
	legendCols: null,
	legendPlace: "start end",
	legendMode: null,
	legendZoom: 1,
});
