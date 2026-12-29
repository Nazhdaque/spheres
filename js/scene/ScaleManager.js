export default class ScaleManager {
	static #PROPS = Object.freeze({
		value: "--value",
		prevValue: "--prev-value",
		min: "--min",
		max: "--max",
		overlap: "--overlap-ratio",
	});

	static #DEFAULTS = Object.freeze({
		minScreenSize: 2.33,
		maxScreenSize: 12.52,
		maxOverlapCap: 0.95,
	});

	static #MODE_PROPORTION = Object.freeze({
		linear: (v, min, max) => (v - min) / (max - min),
		log: (v, min, max) =>
			(Math.log(v) - Math.log(min)) / (Math.log(max) - Math.log(min)),
		area: (v, min, max) =>
			(Math.sqrt(v) - Math.sqrt(min)) / (Math.sqrt(max) - Math.sqrt(min)),
	});

	#container;
	#spheres = [];
	#legendItems = [];
	#elementMap = new Map();
	#values = [];
	#minVal = 0;
	#maxVal = 0;
	#metricsCache = null;

	constructor(container, legendItems = []) {
		if (!container) return;

		this.#container = container;
		this.#legendItems = Array.from(legendItems);
		this.#spheres = this.#calculateScale();
		this.#syncNeighbors();
		this.#buildElementMap();
	}

	syncOrder(legendItems) {
		if (!this.#container) return;
		this.#legendItems = Array.from(legendItems);
		this.#spheres = Array.from(this.#container.children);
		this.#values = this.#spheres.map(
			li =>
				parseFloat(li.style.getPropertyValue(ScaleManager.#PROPS.value)) || 0,
		);
		this.#syncNeighbors();
		this.#buildElementMap();
	}

	invalidateMetrics() {
		this.#metricsCache = null;
	}

	getPair(target) {
		const el = target?.closest?.("li");
		return el ? (this.#elementMap.get(el) ?? null) : null;
	}

	applyOverlap(desiredRatio, { wide = false } = {}) {
		if (!this.#container || !this.#spheres.length) return desiredRatio;

		const { overlap } = ScaleManager.#PROPS;
		const parsed = parseFloat(this.#container.style.getPropertyValue(overlap));
		const current = Number.isFinite(parsed) ? parsed : 0;
		const target = desiredRatio ?? current;

		if (wide || this.#spheres.length <= 1) {
			this.#setProp(overlap, target);
			return target;
		}

		const effective = Math.max(target, this.#minOverlapToFit());
		this.#setProp(overlap, effective);
		return effective;
	}

	applyPerspective(angleDeg = 0) {
		if (!this.#container || !this.#spheres.length) return;

		const count = this.#spheres.length;
		if (!angleDeg || count <= 1) {
			for (let i = 0; i < count; i++) {
				const st = this.#spheres[i].style;
				st.removeProperty("--persp-x");
				st.removeProperty("--persp-y");
				st.removeProperty("--persp-scale");
				st.removeProperty("--depth-z");
			}
			return;
		}

		const { rootFontSize } = this.#readMetrics();
		const diameters = this.#computeDiameters();
		const overlapRatio =
			parseFloat(
				this.#container.style.getPropertyValue(ScaleManager.#PROPS.overlap),
			) || 0;

		const flatCenters = new Array(count);
		let cursor = diameters[0] * 0.5;
		flatCenters[0] = cursor;

		for (let i = 1; i < count; i++) {
			const touch = Math.sqrt(diameters[i - 1] * diameters[i]);
			cursor += touch * (1 - overlapRatio);
			flatCenters[i] = cursor;
		}

		const rowWidth = cursor + diameters[count - 1] * 0.5;
		const midX = rowWidth * 0.5;
		const halfSpan = Math.max(1, midX);

		const rad = (angleDeg * Math.PI) / 180;
		const cosA = Math.cos(rad);
		const sinA = Math.sin(rad);
		const pitchFactor = 0.48;
		const perspStrength = 0.38;

		let minZ = Infinity;
		let maxZ = -Infinity;
		const zList = new Array(count);
		for (let i = 0; i < count; i++) {
			const z = (flatCenters[i] - midX) * sinA;
			zList[i] = z;
			if (z < minZ) minZ = z;
			if (z > maxZ) maxZ = z;
		}
		const zSpan = Math.max(1, maxZ - minZ);

		for (let i = 0; i < count; i++) {
			const x0 = flatCenters[i] - midX;
			const z = zList[i];
			const zNorm = z / halfSpan;
			const p = 1 / (1 + perspStrength * zNorm);

			const targetX = x0 * cosA * p;
			const dxPx = targetX - x0;
			const radius = diameters[i] * 0.5;
			const floorShift = -z * pitchFactor * p;
			const dyPx = floorShift + (1 - p) * radius;
			const depthZ = 0.14 + ((z - minZ) / zSpan) * 0.72;

			const st = this.#spheres[i].style;
			st.setProperty("--persp-x", `${(dxPx / rootFontSize).toFixed(3)}rem`);
			st.setProperty("--persp-y", `${(dyPx / rootFontSize).toFixed(3)}rem`);
			st.setProperty("--persp-scale", p.toFixed(4));
			st.setProperty("--depth-z", depthZ.toFixed(4));
		}
	}

	#computeDiameters() {
		const { minSize, maxSize } = this.#readMetrics();
		const range = maxSize - minSize;
		const mode = this.#container.dataset.scale || "area";
		const calcProp =
			ScaleManager.#MODE_PROPORTION[mode] ?? ScaleManager.#MODE_PROPORTION.area;
		const hasSpread = this.#maxVal > this.#minVal;

		return this.#values.map(val => {
			const prop = hasSpread ? calcProp(val, this.#minVal, this.#maxVal) : 0;
			return minSize + prop * range;
		});
	}

	#syncNeighbors() {
		const { prevValue } = ScaleManager.#PROPS;
		const hasSpread = this.#maxVal > this.#minVal && this.#minVal > 0;
		const calcLog = ScaleManager.#MODE_PROPORTION.log;

		for (let i = 0; i < this.#spheres.length; i++) {
			const sphere = this.#spheres[i];
			if (i === 0) {
				sphere.style.removeProperty(prevValue);
			} else {
				sphere.style.setProperty(prevValue, String(this.#values[i - 1]));
			}

			const logProp = hasSpread
				? calcLog(this.#values[i], this.#minVal, this.#maxVal)
				: 0;
			sphere.style.setProperty("--log-proportion", logProp.toFixed(4));
		}
	}

	#minOverlapToFit() {
		const { availWidth } = this.#readMetrics();
		const diameters = this.#computeDiameters();

		let touchWidth = (diameters[0] + diameters[diameters.length - 1]) / 2;
		let touchSum = 0;
		for (let i = 1; i < diameters.length; i++) {
			const touch = Math.sqrt(diameters[i - 1] * diameters[i]);
			touchWidth += touch;
			touchSum += touch;
		}

		if (touchSum <= 0) return -Infinity;

		const minOverlap = (touchWidth - availWidth) / touchSum;
		return Math.min(ScaleManager.#DEFAULTS.maxOverlapCap, minOverlap);
	}

	#readMetrics() {
		if (this.#metricsCache) return this.#metricsCache;

		const styles = getComputedStyle(this.#container);
		const rootFontSize =
			parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;

		const minSize =
			(parseFloat(styles.getPropertyValue("--min-screen-size")) ||
				ScaleManager.#DEFAULTS.minScreenSize) * rootFontSize;
		const maxSize =
			(parseFloat(styles.getPropertyValue("--max-screen-size")) ||
				ScaleManager.#DEFAULTS.maxScreenSize) * rootFontSize;

		const bodyStyle = getComputedStyle(document.body);
		const padX =
			(parseFloat(bodyStyle.paddingLeft) || 0) +
			(parseFloat(bodyStyle.paddingRight) || 0);
		const availWidth = Math.max(0, document.documentElement.clientWidth - padX);

		this.#metricsCache = { availWidth, minSize, maxSize, rootFontSize };
		return this.#metricsCache;
	}

	#setProp(name, value) {
		this.#container.style.setProperty(name, String(value));
	}

	#calculateScale() {
		const { value, min, max } = ScaleManager.#PROPS;
		const spheres = Array.from(this.#container.children);
		if (!spheres.length) return [];

		let minVal = Infinity;
		let maxVal = -Infinity;
		const values = [];

		for (const li of spheres) {
			const raw = parseFloat(li.style.getPropertyValue(value));
			if (!Number.isFinite(raw) || raw <= 0) continue;
			values.push(raw);
			if (raw < minVal) minVal = raw;
			if (raw > maxVal) maxVal = raw;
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
		const len = this.#spheres.length;

		for (let i = 0; i < len; i++) {
			const sphere = this.#spheres[i];
			const legend = this.#legendItems[i] ?? null;
			const pair = { sphere, legend };

			this.#elementMap.set(sphere, pair);
			if (legend) {
				this.#elementMap.set(legend, pair);
			}
		}
	}
}
