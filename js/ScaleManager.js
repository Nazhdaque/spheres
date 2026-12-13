export default class ScaleManager {
	static #SELECTORS = Object.freeze({
		targetItem: ".spheres > *, .legend li",
	});

	static #PROPS = Object.freeze({
		value: "--value",
		min: "--min",
		max: "--max",
		reverse: "--is-reverse",
		logScale: "--log-scale",
		overlap: "--overlap-ratio",
	});

	static #DEFAULTS = Object.freeze({
		minScreenSize: 2.33,
		maxScreenSize: 12.52,
		minPositiveValue: 0.0001,
		maxOverlapCap: 0.85,
	});

	#container;
	#spheres = [];
	#values = [];
	#minVal = 0;
	#maxVal = 0;
	#legendItems = [];
	#elementMap = new Map();
	#metricsCache = null;

	constructor(container, legendItems) {
		if (!container) return;
		this.#container = container;
		this.#spheres = this.#calculateScale();
		this.syncLegend(legendItems);
	}

	invalidateMetrics() {
		this.#metricsCache = null;
	}

	syncLegend(legendItems) {
		this.#legendItems = Array.from(legendItems ?? []);
		this.#buildElementMap();
	}

	getPair(target) {
		const item = target?.closest?.(ScaleManager.#SELECTORS.targetItem);
		return item ? (this.#elementMap.get(item) ?? null) : null;
	}

	applyOverlap(
		desiredOverlap,
		{ wide = false, maxCap = ScaleManager.#DEFAULTS.maxOverlapCap } = {},
	) {
		if (!this.#container) return desiredOverlap;

		if (wide || this.#spheres.length <= 1) {
			this.#setProp(ScaleManager.#PROPS.overlap, desiredOverlap);
			return desiredOverlap;
		}

		const metrics = this.#getMetrics();
		const { totalDiameter, restDiameter } =
			this.#computeTargetDiameters(metrics);
		const viewportWidth = document.documentElement.clientWidth - metrics.padX;

		if (restDiameter <= 0 || viewportWidth <= 0) {
			this.#setProp(ScaleManager.#PROPS.overlap, desiredOverlap);
			return desiredOverlap;
		}

		const minOverlapToFit = (totalDiameter - viewportWidth) / restDiameter;
		const clampedMin = Math.min(maxCap, minOverlapToFit);
		const effectiveOverlap = Math.max(desiredOverlap, clampedMin);
		const rounded = Math.round(effectiveOverlap * 1000) / 1000;

		this.#setProp(ScaleManager.#PROPS.overlap, rounded);
		return rounded;
	}

	#setProp(name, val) {
		this.#container.style.setProperty(name, String(val));
	}

	#getMetrics() {
		if (this.#metricsCache) return this.#metricsCache;

		const { minScreenSize, maxScreenSize } = ScaleManager.#DEFAULTS;
		const containerStyle = getComputedStyle(this.#container);
		const minSize =
			parseFloat(containerStyle.getPropertyValue("--min-screen-size")) ||
			minScreenSize;
		const maxSize =
			parseFloat(containerStyle.getPropertyValue("--max-screen-size")) ||
			maxScreenSize;
		const remPx =
			parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;

		const bodyStyle = getComputedStyle(document.body);
		const padX =
			(parseFloat(bodyStyle.paddingLeft) || 0) +
			(parseFloat(bodyStyle.paddingRight) || 0);

		this.#metricsCache = {
			minSize,
			sizeRange: maxSize - minSize,
			remPx,
			padX,
		};
		return this.#metricsCache;
	}

	#computeTargetDiameters({ minSize, sizeRange, remPx }) {
		const scaleMode = this.#container.dataset.scale ?? "area";

		const minVal = this.#minVal;
		const maxVal = this.#maxVal;
		const sqrtMin = Math.sqrt(minVal);
		const sqrtRange = Math.sqrt(maxVal) - sqrtMin;
		const logMin = Math.log(minVal);
		const logRange = Math.log(maxVal) - logMin;
		const linRange = maxVal - minVal;

		let totalDiameter = 0;
		let restDiameter = 0;

		for (let i = 0; i < this.#values.length; i++) {
			const val = this.#values[i];
			let prop = 0;

			if (scaleMode === "area" && sqrtRange > 0) {
				prop = (Math.sqrt(val) - sqrtMin) / sqrtRange;
			} else if (scaleMode === "log" && logRange > 0) {
				prop = (Math.log(val) - logMin) / logRange;
			} else if (scaleMode === "linear" && linRange > 0) {
				prop = (val - minVal) / linRange;
			}

			const diameterPx = (minSize + prop * sizeRange) * remPx;
			totalDiameter += diameterPx;
			if (i > 0) restDiameter += diameterPx;
		}

		return { totalDiameter, restDiameter };
	}

	#calculateScale() {
		const { value, min, max } = ScaleManager.#PROPS;
		const { minPositiveValue } = ScaleManager.#DEFAULTS;
		const spheres = Array.from(this.#container.children);
		if (!spheres.length) return [];

		let minVal = Infinity;
		let maxVal = -Infinity;
		const values = [];

		for (const li of spheres) {
			const raw = parseFloat(li.style.getPropertyValue(value));
			const val = Number.isNaN(raw) || raw <= 0 ? minPositiveValue : raw;
			values.push(val);
			if (val < minVal) minVal = val;
			if (val > maxVal) maxVal = val;
		}

		this.#values = values;
		this.#minVal = minVal;
		this.#maxVal = maxVal;

		this.#setProp(min, minVal);
		this.#setProp(max, maxVal);
		return spheres;
	}

	#buildElementMap() {
		this.#elementMap.clear();
		const isReverse =
			this.#container.style.getPropertyValue(ScaleManager.#PROPS.reverse) ===
			"1";
		const len = this.#spheres.length;

		for (let i = 0; i < len; i++) {
			const sphere = this.#spheres[i];
			const legend = this.#legendItems[isReverse ? len - 1 - i : i] ?? null;
			const pair = { sphere, legend };

			this.#elementMap.set(sphere, pair);
			if (legend) {
				this.#elementMap.set(legend, pair);
			}
		}
	}
}
