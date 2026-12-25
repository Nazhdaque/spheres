import ColorConverter from "../data/ColorConverter.js";
import LegendLayout from "./LegendLayout.js";

export default class DomRenderer {
	static #COMPACT_UNITS = Object.freeze([
		{ threshold: 1e12, suffix: "T" },
		{ threshold: 1e9, suffix: "B" },
		{ threshold: 1e6, suffix: "M" },
		{ threshold: 1e3, suffix: "k" },
	]);

	static #UNIT_WEIGHT = 0.75;

	static formatNumber(value, compact = true) {
		const abs = Math.abs(value);

		if (compact && abs >= 1000) {
			for (const { threshold, suffix } of this.#COMPACT_UNITS) {
				if (abs >= threshold) {
					const scaled = value / threshold;
					const decimals = Math.abs(scaled) >= 100 ? 0 : 1;
					const formatted = Number(scaled.toFixed(decimals))
						.toString()
						.replace(".", ",");
					return `${formatted}${suffix}`;
				}
			}
		}

		return value.toString().replace(".", ",");
	}

	static renderSphereContent(sphereLi, item, compact = true) {
		if (item.hasUnit) {
			const mainPart = `${item.prefix}${this.formatNumber(item.baseValue, false)}`;

			if (item.multilineUnit) {
				const unitSpan = document.createElement("span");
				unitSpan.className = "sphere__unit";
				unitSpan.textContent = item.suffix;
				sphereLi.append(document.createTextNode(mainPart), unitSpan);

				const maxLineLen = Math.max(
					mainPart.length,
					item.suffix.length * this.#UNIT_WEIGHT,
				);
				sphereLi.style.setProperty(
					"--label-len",
					String(Math.ceil(maxLineLen)),
				);
				return mainPart;
			}

			const fullText = `${mainPart}${item.suffix}`;
			sphereLi.textContent = fullText;
			sphereLi.style.setProperty("--label-len", String(fullText.length));
			return fullText;
		}

		const numText = `${item.prefix}${this.formatNumber(item.value, compact)}`;
		sphereLi.textContent = numText;
		sphereLi.style.setProperty("--label-len", String(numText.length));
		return numText;
	}

	static setLegendTitle(legendWrapper, rawTitle) {
		if (!legendWrapper) return "";
		const title = (rawTitle ?? "").trim();
		let titleEl = legendWrapper.querySelector("h1");

		if (!title) {
			titleEl?.remove();
			return "";
		}

		if (!titleEl) {
			titleEl = document.createElement("h1");
			legendWrapper.prepend(titleEl);
		}

		titleEl.textContent = title;
		return title;
	}

	static render(data, targetContainer, opts = {}) {
		targetContainer.innerHTML = "";

		const title = (opts.title ?? "").trim();
		const isReverse = Boolean(opts.reverse);
		const scaleMode = opts.scale ?? "area";
		const lightPreset = opts.light ?? "studio";
		const layerOrder = Boolean(opts.layerOrder);
		const isCompact = opts.compact !== false;

		const layout = LegendLayout.compute(data.items, opts);
		const fragment = document.createDocumentFragment();

		const legendWrapper = document.createElement("header");
		legendWrapper.className = "legend";
		legendWrapper.style.setProperty("--width", String(layout.width));
		if (opts.legendPlace) {
			legendWrapper.style.setProperty("--place", opts.legendPlace);
		}
		if (opts.legendZoom !== undefined) {
			legendWrapper.style.setProperty("--zoom", String(opts.legendZoom));
		}

		if (title) {
			this.setLegendTitle(legendWrapper, title);
		}

		const legendList = document.createElement("ul");
		legendList.className = "legend__list";
		legendList.style.setProperty("--col", String(layout.cols));
		legendList.style.setProperty("--mode", layout.mode);

		const spheresList = document.createElement("ul");
		spheresList.className = "spheres";
		spheresList.dataset.scale = scaleMode;
		spheresList.dataset.light = lightPreset;
		spheresList.style.setProperty("--layer-order", layerOrder ? "1" : "0");
		if (opts.overlapRatio !== undefined) {
			spheresList.style.setProperty(
				"--overlap-ratio",
				String(opts.overlapRatio),
			);
		}

		const orderedItems = isReverse ? [...data.items].reverse() : data.items;

		for (const item of orderedItems) {
			const { l, c, h } = ColorConverter.hexToOklch(item.color);
			const colorString = `oklch(${l} ${c} ${h})`;

			const legendLi = document.createElement("li");
			legendLi.style.setProperty("--c-main", colorString);
			legendLi.textContent = item.legend;
			legendList.appendChild(legendLi);

			const sphereLi = document.createElement("li");
			sphereLi.style.setProperty("--value", item.value);
			sphereLi.style.setProperty("--c-main", colorString);

			const renderedText = this.renderSphereContent(sphereLi, item, isCompact);
			sphereLi.dataset.tooltipLabel = item.legend ?? "";
			sphereLi.dataset.tooltipValue = item.rawText || renderedText;
			spheresList.appendChild(sphereLi);
		}

		legendWrapper.appendChild(legendList);
		fragment.appendChild(legendWrapper);
		fragment.appendChild(spheresList);
		targetContainer.appendChild(fragment);

		return {
			legendWrapper,
			legendList,
			spheresContainer: spheresList,
			legendItems: legendList.children,
			legendLayout: layout,
			title,
		};
	}

	static applyOrder(spheresList, legendList, orderedPairs, isReverse) {
		if (!spheresList || !legendList) return;

		const pairs = isReverse ? [...orderedPairs].reverse() : orderedPairs;
		spheresList.append(...pairs.map(pair => pair.sphere));
		legendList.append(...pairs.map(pair => pair.legend));
	}
}
