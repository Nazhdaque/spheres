/**
 * @typedef {'start end' | 'end end' | 'end start' | 'start start'} LegendPlace
 * @typedef {'block' | 'flex'} LegendMode
 *
 * @typedef {Object} SpheresSettings
 * @property {string} dataUrl
 * @property {string} title
 * @property {boolean} logScale
 * @property {boolean} reverse
 * @property {boolean} layerOrder
 * @property {boolean} wide
 * @property {boolean | null} mobile
 * @property {number} overlapRatio
 * @property {number} legendWidth
 * @property {number} legendCols
 * @property {LegendPlace} legendPlace
 * @property {LegendMode} legendMode
 * @property {number} legendZoom
 */

export const LEGEND_PLACES = Object.freeze([
	"start end",
	"end end",
	"end start",
	"start start",
]);

export const LEGEND_MODES = Object.freeze(["block", "flex"]);

/** @type {Readonly<SpheresSettings>} */
export const settings = Object.freeze({
	dataUrl: "data.tsv",
	title: "Colors",
	logScale: false,
	reverse: true,
	layerOrder: true,
	wide: false,
	mobile: null,
	overlapRatio: 0.2,
	legendWidth: 30,
	legendCols: 3,
	legendPlace: "start end",
	legendMode: "block",
	legendZoom: 1,
});
