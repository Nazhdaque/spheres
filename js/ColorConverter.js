/* ==========================================================================
   COLOR CONVERTER — КОНВЕРТАЦИЯ И ПАРСИНГ ЦВЕТОВЫХ ПРОСТРАНСТВ (SRGB ↔ OKLCH)
   ========================================================================== */
export default class ColorConverter {
	/* --- 1. Регулярные выражения форматов цвета --- */
	static #HEX_PATTERN =
		/^#?([0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;

	static #OKLCH_PATTERN =
		/oklch\(\s*([\d.]+)\s+([\d.]+)\s+([\d.]+)(?:\s*\/\s*([\d.]+))?\s*\)/i;

	/* ==========================================================================
	   2. КОНВЕРТАЦИЯ HEX → RGB → XYZ → OKLCH
	   ========================================================================== */
	static hexToRgb(hex) {
		const match =
			typeof hex === "string" && hex.trim().match(this.#HEX_PATTERN);
		if (!match) return [0.533, 0.533, 0.533];

		let clean = match[1];
		if (clean.length === 3 || clean.length === 4) {
			clean = clean
				.slice(0, 3)
				.split("")
				.map(ch => ch + ch)
				.join("");
		} else {
			clean = clean.slice(0, 6);
		}

		const num = parseInt(clean, 16);
		return [
			((num >> 16) & 255) / 255,
			((num >> 8) & 255) / 255,
			(num & 255) / 255,
		];
	}

	static rgbToXyz(r, g, b) {
		const toLinear = c =>
			c > 0.04045 ? ((c + 0.055) / 1.055) ** 2.4 : c / 12.92;

		const lr = toLinear(r);
		const lg = toLinear(g);
		const lb = toLinear(b);

		return [
			lr * 0.4124564 + lg * 0.3575761 + lb * 0.1804375,
			lr * 0.2126729 + lg * 0.7151522 + lb * 0.072175,
			lr * 0.0193339 + lg * 0.119192 + lb * 0.9503041,
		];
	}

	static xyzToOklch(x, y, z) {
		const l_ = Math.cbrt(
			x * 0.8189330101 + y * 0.3618667424 - z * 0.1288597137,
		);
		const m_ = Math.cbrt(
			x * 0.0329845436 + y * 0.9293118715 + z * 0.0361430881,
		);
		const s_ = Math.cbrt(x * 0.0482003018 + y * 0.2643497082 + z * 0.633851707);

		const L = l_ * 0.2104542553 + m_ * 0.793617785 - s_ * 0.0040720403;
		const a = l_ * 1.9779984951 - m_ * 2.428592205 + s_ * 0.4505937099;
		const b = l_ * 0.0259040371 + m_ * 0.7827717662 - s_ * 0.808675766;

		const C = Math.hypot(a, b);
		let H = Math.atan2(b, a) * (180 / Math.PI);
		if (H < 0) H += 360;

		return {
			l: Number(L.toFixed(4)),
			c: Number(C.toFixed(4)),
			h: Number(H.toFixed(2)),
		};
	}

	static hexToOklch(hex) {
		const [r, g, b] = this.hexToRgb(hex);
		const [x, y, z] = this.rgbToXyz(r, g, b);
		return this.xyzToOklch(x, y, z);
	}

	/* ==========================================================================
	   3. ПАРСИНГ И ФОРМАТИРОВАНИЕ CSS-СТРОК OKLCH
	   ========================================================================== */
	static parseOklch(oklchStr) {
		if (typeof oklchStr !== "string") return null;
		const match = oklchStr.match(this.#OKLCH_PATTERN);
		if (!match) return null;

		return {
			l: parseFloat(match[1]),
			c: parseFloat(match[2]),
			h: parseFloat(match[3]),
			alpha: match[4] !== undefined ? parseFloat(match[4]) : 1,
		};
	}

	static formatOklch(l, c, h, alpha = 1) {
		return alpha < 1
			? `oklch(${l} ${c} ${h} / ${alpha})`
			: `oklch(${l} ${c} ${h})`;
	}
}
