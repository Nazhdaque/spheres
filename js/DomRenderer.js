import ColorConverter from "./ColorConverter.js";

export default class DomRenderer {
	static resolveCols(desiredCols, itemCount) {
		if (!itemCount || itemCount <= 1) return 1;
		const clamped = Math.min(itemCount, Math.max(1, Math.round(desiredCols)));
		const rows = Math.ceil(itemCount / clamped);
		return Math.ceil(itemCount / rows);
	}

	static render(data, targetContainer, opts = {}) {
		targetContainer.innerHTML = "";

		const title = opts.title ?? "";
		const isReverse = Boolean(opts.reverse);
		const isLogScale = Boolean(opts.logScale);
		const layerOrder = Boolean(opts.layerOrder);
		const effectiveCols =
			opts.legendCols !== undefined
				? this.resolveCols(opts.legendCols, data.items.length)
				: undefined;

		const fragment = document.createDocumentFragment();

		const legendWrapper = document.createElement("header");
		legendWrapper.className = "legend";
		if (opts.legendWidth !== undefined) {
			legendWrapper.style.setProperty("--width", String(opts.legendWidth));
		}
		if (opts.legendPlace) {
			legendWrapper.style.setProperty("--place", opts.legendPlace);
		}
		if (opts.legendZoom !== undefined) {
			legendWrapper.style.setProperty("--zoom", String(opts.legendZoom));
		}

		const legendList = document.createElement("ul");
		legendList.className = "legend__list";
		if (effectiveCols !== undefined) {
			legendList.style.setProperty("--col", String(effectiveCols));
		}
		if (opts.legendMode) {
			legendList.style.setProperty("--mode", opts.legendMode);
		}

		if (title) {
			const titleEl = document.createElement("h1");
			titleEl.textContent = title;
			legendWrapper.appendChild(titleEl);
		}

		const spheresList = document.createElement("ul");
		spheresList.className = "spheres";
		spheresList.style.setProperty("--log-scale", isLogScale ? "1" : "0");
		spheresList.style.setProperty("--is-reverse", isReverse ? "1" : "0");
		spheresList.style.setProperty("--layer-order", layerOrder ? "1" : "0");
		if (opts.overlapRatio !== undefined) {
			spheresList.style.setProperty(
				"--overlap-ratio",
				String(opts.overlapRatio),
			);
		}

		for (const item of data.items) {
			const { l, c, h } = ColorConverter.hexToOklch(item.color);
			const colorString = `oklch(${l} ${c} ${h})`;

			const legendLi = document.createElement("li");
			legendLi.style.setProperty("--c-main", colorString);
			legendLi.textContent = item.legend;

			if (isReverse) {
				legendList.insertBefore(legendLi, legendList.firstChild);
			} else {
				legendList.appendChild(legendLi);
			}

			const sphereLi = document.createElement("li");
			sphereLi.style.setProperty("--value", item.value);
			sphereLi.style.setProperty("--c-main", colorString);
			sphereLi.textContent = item.value.toString().replace(".", ",");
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
			effectiveCols,
			title,
		};
	}

	static reverseLegend(legendList) {
		if (!legendList) return;
		const items = Array.from(legendList.children).reverse();
		legendList.append(...items);
	}
}
