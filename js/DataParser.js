import Papa from "papaparse";

export class ParseError extends Error {
	constructor(message, details = []) {
		super(message);
		this.name = "ParseError";
		this.details = details;
	}
}

export default class DataParser {
	static #VALUE_PATTERN =
		/^([^\d+-]*?)([+-]?\d(?:[\s\u00A0]*\d)*(?:[.,]\d+)?)(.*)$/;

	static #MULTIPLIERS = Object.freeze([
		{ pattern: /^(?:трлн\.?|t)$/i, factor: 1e12 },
		{ pattern: /^(?:млрд\.?|b)$/i, factor: 1e9 },
		{ pattern: /^(?:млн\.?|m)$/i, factor: 1e6 },
		{ pattern: /^(?:тыс\.?|k)$/i, factor: 1e3 },
	]);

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

		const items = [];

		for (const [rawColor = "", rawValue = "", rawLegend = ""] of data ?? []) {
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

		return { items, meta: {} };
	}

	static #parseValueCell(rawCell) {
		const cleaned = rawCell.replace(/[\u200E\u200F\u202A-\u202E]/g, "");
		const match = cleaned.match(this.#VALUE_PATTERN);
		if (!match) return null;

		const [, rawPrefix, rawNum, rawSuffix] = match;
		const baseValue = parseFloat(
			rawNum.replace(/[\s\u00A0]+/g, "").replace(",", "."),
		);

		if (!Number.isFinite(baseValue) || baseValue <= 0) return null;

		const prefix = rawPrefix.trim();
		const hasLeadingSpace = /^\s/.test(rawSuffix);
		const suffix = rawSuffix.trim();
		const value = baseValue * this.#resolveMultiplier(suffix);

		return {
			value,
			baseValue,
			rawText: cleaned,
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
}
