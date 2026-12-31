import DataParser, { ParseError } from "./DataParser.js";
import UrlCodec from "./UrlCodec.js";

export default class DataSource {
	static #VIEW_KEYS = Object.freeze([
		"theme",
		"palette",
		"light",
		"farLight",
		"scale",
		"sort",
		"reverse",
		"layerOrder",
		"overlapRatio",
		"perspectiveAngle",
		"wide",
		"legendPlace",
		"legendMode",
		"legendZoom",
	]);

	#defaultUrl;
	#baseSettings;
	#rawTsv = "";
	#title = "";
	#viewMeta = {};
	#isCustomData = false;
	#fetchCtrl = null;

	constructor(defaultUrl, baseSettings = {}) {
		this.#defaultUrl = defaultUrl;
		this.#baseSettings = baseSettings;
	}

	get isCustomData() {
		return this.#isCustomData;
	}

	abort() {
		this.#fetchCtrl?.abort();
		this.#fetchCtrl = null;
	}

	async loadInitial() {
		this.abort();

		try {
			const fromUrl = await UrlCodec.decode(location.hash);
			if (fromUrl) {
				const { tsv, title, view } = this.#unpackPayload(fromUrl);
				const parsed = tsv
					? DataParser.parseTSV(tsv)
					: await this.#fetchDefaultParsed();

				this.#rawTsv = tsv;
				this.#isCustomData = Boolean(tsv);
				this.#title = title;
				this.#viewMeta = view;

				if (title) parsed.meta.title = title;
				Object.assign(parsed.meta, view);
				return parsed;
			}
		} catch {
			history.replaceState(null, "", location.pathname + location.search);
		}

		return this.loadDefault();
	}

	async loadDefault() {
		this.abort();
		const parsed = await this.#fetchDefaultParsed();
		this.#rawTsv = "";
		this.#isCustomData = false;
		this.#title = "";
		this.#viewMeta = {};
		return parsed;
	}

	async #fetchDefaultParsed() {
		const ctrl = new AbortController();
		this.#fetchCtrl = ctrl;

		try {
			const response = await fetch(this.#defaultUrl, { signal: ctrl.signal });
			if (!response.ok) {
				throw new ParseError(`HTTP ${response.status}: ${this.#defaultUrl}`);
			}

			const contentType = response.headers.get("content-type") ?? "";
			if (contentType.includes("text/html")) {
				throw new ParseError(`Файл не найден: ${this.#defaultUrl}`);
			}

			const tsvText = await response.text();
			return DataParser.parseTSV(tsvText);
		} finally {
			if (this.#fetchCtrl === ctrl) {
				this.#fetchCtrl = null;
			}
		}
	}

	async parseAndSync(rawTsv, { syncUrl = false, preserveTitle = true } = {}) {
		this.abort();
		const parsed = DataParser.parseTSV(rawTsv);
		this.#rawTsv = rawTsv;
		this.#isCustomData = true;

		if (parsed.items.some(it => it.hasCustomColor)) {
			delete this.#viewMeta.palette;
		}

		if (preserveTitle && this.#title) {
			parsed.meta.title = this.#title;
		} else {
			this.#title = "";
		}

		Object.assign(parsed.meta, this.#viewMeta);

		if (syncUrl) {
			await this.#pushHash();
		}

		return parsed;
	}

	async updateTitleInUrl(newTitle) {
		this.#title = newTitle;
		await this.#pushHash();
	}

	async updateViewInUrl(state) {
		if (!state) return;
		this.#viewMeta = this.#extractViewDelta(state);
		await this.#pushHash();
	}

	clearViewInUrl() {
		this.#viewMeta = {};
	}

	#extractViewDelta(state) {
		const delta = {};
		for (const key of DataSource.#VIEW_KEYS) {
			if (!(key in state)) continue;
			const val = state[key];
			const baseVal = this.#baseSettings[key];
			const forceSave = Boolean(state.hasCustomPalette && key === "palette");
			if ((forceSave || val !== baseVal) && val !== undefined && val !== null) {
				delta[key] = val;
			}
		}
		return delta;
	}

	#sanitizeView(rawView) {
		if (!rawView || typeof rawView !== "object") return {};
		const clean = {};
		for (const key of DataSource.#VIEW_KEYS) {
			if (
				key in rawView &&
				rawView[key] !== undefined &&
				rawView[key] !== null
			) {
				clean[key] = rawView[key];
			}
		}
		return clean;
	}

	#unpackPayload(decoded) {
		if (decoded.startsWith("{")) {
			try {
				const obj = JSON.parse(decoded);
				if (obj && typeof obj === "object") {
					return {
						tsv: typeof obj.tsv === "string" ? obj.tsv : "",
						title: typeof obj.title === "string" ? obj.title : "",
						view: this.#sanitizeView(obj.v),
					};
				}
			} catch {}
		}
		return { tsv: decoded, title: "", view: {} };
	}

	async #pushHash() {
		try {
			const hasView = Object.keys(this.#viewMeta).length > 0;
			const hasTitle = Boolean(this.#title);
			const tsv = this.#isCustomData ? this.#rawTsv : "";

			if (!tsv && !hasTitle && !hasView) {
				if (location.hash) {
					history.replaceState(null, "", location.pathname + location.search);
				}
				return;
			}

			let payload;
			if (!hasTitle && !hasView) {
				payload = tsv;
			} else {
				const box = {};
				if (tsv) box.tsv = tsv;
				if (hasTitle) box.title = this.#title;
				if (hasView) box.v = this.#viewMeta;
				payload = JSON.stringify(box);
			}

			const hash = await UrlCodec.encode(payload);
			const nextUrl = hash ?? location.pathname + location.search;
			history.replaceState(null, "", nextUrl);
		} catch {}
	}
}
