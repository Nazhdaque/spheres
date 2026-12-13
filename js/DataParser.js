import Papa from "papaparse";
import { LEGEND_PLACES, LEGEND_MODES, SETTING_RANGES } from "./settings.js";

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
	static #VALUE_PATTERN = /^([^\d+-]*?)([+-]?\d[\d\s\u00A0]*(?:[.,]\d+)?)(.*)$/;

	static #MULTIPLIERS = Object.freeze([
		{ pattern: /^(?:трлн\.?|t)$/i, factor: 1e12 },
		{ pattern: /^(?:млрд\.?|b)$/i, factor: 1e9 },
		{ pattern: /^(?:млн\.?|m)$/i, factor: 1e6 },
		{ pattern: /^(?:тыс\.?|k)$/i, factor: 1e3 },
	]);

	static #BOOL_KEYS = new Set([
		"logScale",
		"reverse",
		"layerOrder",
		"wide",
		"mobile",
		"compact",
	]);
	static #NUM_KEYS = new Set(Object.keys(SETTING_RANGES));
	static #ENUM_SCHEMA = Object.freeze({
		legendPlace: new Set(LEGEND_PLACES),
		legendMode: new Set(LEGEND_MODES),
	});

	static parseTSV(tsvString) {
		if (!tsvString || typeof tsvString !== "string" || !tsvString.trim()) {
			throw new ParseError("Пустые данные TSV");
		}

		const { data, errors } = Papa.parse(tsvString.trim(), {
			delimiter: "\t",
			skipEmptyLines: "greedy",
		});

		const fatalErrors = errors.filter(err => err.type !== "FieldMismatch");
		if (fatalErrors.length > 0) {
			throw new ParseError("Ошибка синтаксиса TSV", fatalErrors);
		}

		const { meta, rows } = this.#extractMeta(data ?? []);
		const items = [];

		for (const [rawColor = "", rawValue = "", rawLegend = ""] of rows) {
			const trimmedValue = rawValue.trim();
			if (!trimmedValue) continue;

			const parsedItem = this.#parseValueCell(trimmedValue);
			if (!parsedItem) continue;

			items.push({
				color: rawColor.trim() || "#888888",
				legend: rawLegend.trim(),
				...parsedItem,
			});
		}

		if (items.length === 0) {
			throw new ParseError("Не найдено корректных строк со значениями");
		}

		return { items, meta };
	}

	static #parseValueCell(rawCell) {
		const match = rawCell.match(this.#VALUE_PATTERN);
		if (!match) return null;

		const [, rawPrefix, rawNum, rawSuffix] = match;
		const baseValue = parseFloat(
			rawNum.replace(/[\s\u00A0]+/g, "").replace(",", "."),
		);

		if (!Number.isFinite(baseValue)) return null;

		const prefix = rawPrefix.trim();
		const hasLeadingSpace = /^\s/.test(rawSuffix);
		const suffix = rawSuffix.trim();
		const value = baseValue * this.#resolveMultiplier(suffix);

		return {
			value,
			baseValue,
			rawText: rawCell,
			prefix,
			suffix,
			hasUnit: suffix.length > 0,
			multilineUnit: hasLeadingSpace && suffix.length > 0,
		};
	}

	static #resolveMultiplier(suffix) {
		if (!suffix) return 1;
		const firstWord = suffix.split(/\s+/)[0];
		return (
			this.#MULTIPLIERS.find(({ pattern }) => pattern.test(firstWord))
				?.factor ?? 1
		);
	}

	static #extractMeta(data) {
		const meta = {};
		const rows = [];

		for (const row of data) {
			const nonEmpty = row.map(cell => (cell ?? "").trim()).filter(Boolean);
			const match =
				nonEmpty.length === 1 ? nonEmpty[0].match(this.#META_PATTERN) : null;

			if (match) {
				Object.assign(meta, this.#parseSettings(match[1]));
			} else {
				rows.push(row);
			}
		}

		return { meta, rows };
	}

	static #parseSettings(body) {
		const result = {};
		let matchedAny = false;

		for (const match of body.matchAll(this.#PAIR_PATTERN)) {
			matchedAny = true;
			const [, key, dqVal, sqVal, bareVal] = match;
			const val = (dqVal ?? sqVal ?? bareVal ?? "")
				.replace(/\\(["'\\])/g, "$1")
				.trim();

			if (key === "title") {
				result.title = val;
			} else if (this.#ENUM_SCHEMA[key]?.has(val)) {
				result[key] = val;
			} else if (this.#BOOL_KEYS.has(key)) {
				if (val === "true" || val === "1") result[key] = true;
				else if (val === "false" || val === "0") result[key] = false;
			} else if (this.#NUM_KEYS.has(key)) {
				const num = Number(val.replace(",", "."));
				if (Number.isFinite(num)) {
					const { min, max } = SETTING_RANGES[key];
					result[key] = Math.min(max, Math.max(min, num));
				}
			}
		}

		if (!matchedAny && body.trim()) {
			throw new ParseError("Некорректный объект settings в TSV");
		}

		return result;
	}
}
