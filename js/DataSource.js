import DataParser, { ParseError } from "./DataParser.js";
import UrlCodec from "./UrlCodec.js";

export default class DataSource {
	#defaultUrl;
	#rawTsv = "";
	#title = "";
	#fetchCtrl = null;

	constructor(defaultUrl) {
		this.#defaultUrl = defaultUrl;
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
				const { tsv, title } = this.#unpackPayload(fromUrl);
				const parsed = DataParser.parseTSV(tsv);
				this.#rawTsv = tsv;
				this.#title = title;
				if (title) parsed.meta.title = title;
				return parsed;
			}
		} catch {
			history.replaceState(null, "", location.pathname + location.search);
		}

		return this.loadDefault();
	}

	async loadDefault() {
		this.abort();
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
			const parsed = DataParser.parseTSV(tsvText);
			this.#rawTsv = tsvText;
			this.#title = "";
			return parsed;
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

		if (preserveTitle && this.#title) {
			parsed.meta.title = this.#title;
		} else {
			this.#title = "";
		}

		if (syncUrl) {
			await this.#pushHash();
		}

		return parsed;
	}

	async updateTitleInUrl(newTitle) {
		if (!this.#rawTsv) return;
		this.#title = newTitle;
		await this.#pushHash();
	}

	#unpackPayload(decoded) {
		if (decoded.startsWith("{")) {
			try {
				const obj = JSON.parse(decoded);
				if (typeof obj?.tsv === "string") {
					return { tsv: obj.tsv, title: obj.title ?? "" };
				}
			} catch {}
		}
		return { tsv: decoded, title: "" };
	}

	async #pushHash() {
		try {
			const payload = this.#title
				? JSON.stringify({ tsv: this.#rawTsv, title: this.#title })
				: this.#rawTsv;
			const hash = await UrlCodec.encode(payload);
			const nextUrl = hash ?? location.pathname + location.search;
			history.replaceState(null, "", nextUrl);
		} catch {}
	}
}
