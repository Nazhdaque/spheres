import Papa from "papaparse";
import { getPaletteColor } from "../palettes.js";
import { settings } from "../settings.js";

export class ParseError extends Error {
	constructor(message, details = []) {
		super(message);
		this.name = "ParseError";
		this.details = details;
	}
}

export default class DataParser {
	static #HEX_COLOR_PATTERN = /^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;

	static #VALUE_PATTERN =
		/^([^\d+-]*?)([+-]?\d(?:[\s\u00A0]*\d)*(?:[.,]\d+)?)(.*)$/;

	static #MULTIPLIERS = Object.freeze([
		{ pattern: /^(?:трлн\.?|t)$/i, factor: 1e12 },
		{ pattern: /^(?:млрд\.?|b)$/i, factor: 1e9 },
		{ pattern: /^(?:млн\.?|m)$/i, factor: 1e6 },
		{ pattern: /^(?:тыс\.?|k)$/i, factor: 1e3 },
	]);

	static parseTSV(tsvString, defaultPalette = settings.palette) {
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

		for (const row of data ?? []) {
			const parsedRow = this.#parseRow(row, items.length, defaultPalette);
			if (parsedRow) {
				items.push(parsedRow);
			}
		}

		if (items.length === 0) {
			throw new ParseError("Не найдено корректных строк со значениями");
		}

		return { items, meta: {} };
	}

	static #parseRow(row, index, defaultPalette) {
		if (!Array.isArray(row) || row.length === 0) return null;

		let color = null;
		let parsedValue = null;
		const textCells = [];

		for (const rawCell of row) {
			const cell = (rawCell ?? "").trim();
			if (!cell) continue;

			if (!color && this.#HEX_COLOR_PATTERN.test(cell)) {
				color = cell;
				continue;
			}

			if (!parsedValue) {
				const candidate = this.#parseValueCell(cell);
				if (candidate) {
					parsedValue = candidate;
					continue;
				}
			}

			textCells.push(cell);
		}

		if (!parsedValue) return null;

		const hasCustomColor = Boolean(color);

		return {
			color: color || getPaletteColor(defaultPalette, index),
			hasCustomColor,
			paletteIndex: index,
			legend: textCells[0] ?? "",
			...parsedValue,
		};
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
