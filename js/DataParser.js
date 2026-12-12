import Papa from "papaparse";
import { LEGEND_PLACES, LEGEND_MODES } from "./settings.js";

export class ParseError extends Error {
	constructor(message, details = []) {
		super(message);
		this.name = "ParseError";
		this.details = details;
	}
}

export default class DataParser {
	static #META_PATTERN = /^settings\s*=\s*\{([\s\S]*)\}\s*;?$/;
	static #PAIR_PATTERN =
		/([a-zA-Z_$][\w$]*)\s*:\s*(?:"((?:\\.|[^"\\])*)"|'((?:\\.|[^'\\])*)'|([a-zA-Z0-9_.$-]+))/g;

	static #BOOL_KEYS = new Set([
		"logScale",
		"reverse",
		"layerOrder",
		"wide",
		"mobile",
	]);
	static #NUM_KEYS = new Set([
		"overlapRatio",
		"legendWidth",
		"legendCols",
		"legendZoom",
	]);
	static #ENUM_SCHEMA = Object.freeze({
		legendPlace: new Set(LEGEND_PLACES),
		legendMode: new Set(LEGEND_MODES),
	});

	static parseTSV(tsvString) {
		if (!tsvString || typeof tsvString !== "string" || !tsvString.trim()) {
			throw new ParseError("Пустые данные TSV");
		}

		const normalized = tsvString.trim();
		const { data, errors } = Papa.parse(normalized, {
			delimiter: "\t",
			skipEmptyLines: "greedy",
		});

		const fatalErrors = errors.filter(err => err.type !== "FieldMismatch");
		if (fatalErrors.length > 0) {
			throw new ParseError("Ошибка синтаксиса TSV", fatalErrors);
		}

		const { meta, rows } = this.#extractMeta(data ?? []);
		const items = [];

		for (const parts of rows) {
			const color = (parts[0] ?? "").trim();
			const rawValue = (parts[1] ?? "").trim();
			const legend = (parts[2] ?? "").trim();

			if (!rawValue) continue;

			const parsedValue = parseFloat(rawValue.replace(",", "."));
			if (Number.isNaN(parsedValue)) continue;

			items.push({
				color: color || "#888888",
				value: parsedValue,
				legend,
			});
		}

		if (items.length === 0) {
			throw new ParseError("Не найдено корректных строк со значениями");
		}

		return { items, meta };
	}

	static #extractMeta(data) {
		const meta = {};
		const rows = [];

		for (const row of data) {
			const singleCell = this.#getSingleNonEmptyCell(row);
			const match = singleCell?.match(this.#META_PATTERN);

			if (match) {
				Object.assign(meta, this.#parseSettings(match[1]));
			} else {
				rows.push(row);
			}
		}

		return { meta, rows };
	}

	static #getSingleNonEmptyCell(row) {
		let candidate = null;
		for (let i = 0; i < row.length; i++) {
			const cell = (row[i] ?? "").trim();
			if (!cell) continue;
			if (candidate !== null) return null;
			candidate = cell;
		}
		return candidate;
	}

	static #parseSettings(body) {
		const result = {};
		let matchedAny = false;

		for (const match of body.matchAll(this.#PAIR_PATTERN)) {
			matchedAny = true;
			const [, key, dqVal, sqVal, bareVal] = match;
			const rawVal = dqVal ?? sqVal ?? bareVal ?? "";
			const val = rawVal.replace(/\\(["'\\])/g, "$1").trim();

			if (key === "title") {
				result.title = val;
				continue;
			}

			if (this.#ENUM_SCHEMA[key]?.has(val)) {
				result[key] = val;
				continue;
			}

			if (this.#BOOL_KEYS.has(key)) {
				if (val === "true" || val === "1") result[key] = true;
				else if (val === "false" || val === "0") result[key] = false;
				continue;
			}

			if (this.#NUM_KEYS.has(key)) {
				const num = Number(val.replace(",", "."));
				if (!Number.isNaN(num) && Number.isFinite(num)) {
					result[key] = num;
				}
			}
		}

		if (!matchedAny && body.trim()) {
			throw new ParseError("Некорректный объект settings в TSV");
		}

		return result;
	}
}
