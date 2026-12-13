import DataParser, { ParseError } from "./DataParser.js";
import UrlCodec from "./UrlCodec.js";

export default class DataSource {
	static #META_LINE_RE = /^settings\s*=\s*\{([\s\S]*)\}\s*;?$/;
	static #TITLE_PAIR_RE = /title\s*:\s*(?:"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')/;

	#defaultUrl;
	#rawTsv = "";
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
				const parsed = DataParser.parseTSV(fromUrl);
				this.#rawTsv = fromUrl;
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
			return parsed;
		} finally {
			if (this.#fetchCtrl === ctrl) {
				this.#fetchCtrl = null;
			}
		}
	}

	async parseAndSync(rawTsv, { syncUrl = false } = {}) {
		this.abort();
		const parsed = DataParser.parseTSV(rawTsv);
		this.#rawTsv = rawTsv;

		if (syncUrl) {
			await this.#pushHash(rawTsv);
		}

		return parsed;
	}

	async updateTitleInUrl(newTitle) {
		if (!this.#rawTsv) return;

		const escaped = newTitle.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
		const lines = this.#rawTsv.split(/\r?\n/);
		let hasMeta = false;

		const nextLines = lines.map(line => {
			const match = line.trim().match(DataSource.#META_LINE_RE);
			if (!match) return line;

			hasMeta = true;
			const body = match[1].trim();

			if (DataSource.#TITLE_PAIR_RE.test(body)) {
				const nextBody = body.replace(
					DataSource.#TITLE_PAIR_RE,
					`title: "${escaped}"`,
				);
				return `settings = { ${nextBody} }`;
			}

			const sep = body ? ", " : "";
			return `settings = { title: "${escaped}"${sep}${body} }`;
		});

		if (!hasMeta && newTitle) {
			nextLines.unshift(`settings = { title: "${escaped}" }`);
		}

		this.#rawTsv = nextLines.join("\n");
		await this.#pushHash(this.#rawTsv);
	}

	async #pushHash(rawText) {
		try {
			const hash = await UrlCodec.encode(rawText);
			const nextUrl = hash ?? location.pathname + location.search;
			history.replaceState(null, "", nextUrl);
		} catch {}
	}
}
