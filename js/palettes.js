/**
 * Встроенные цветовые палитры для визуализации данных без колонки цветов
 * и интерактивного переключения по клавише P.
 */

export const PALETTES = Object.freeze({
	// 1. Студийная матовая керамика (сбалансированная по OKLCH для обеих тем)
	studio: Object.freeze([
		"#6B6CA8", // dusk-indigo
		"#557BB0", // fjord-blue
		"#4B8B9E", // glacier-teal
		"#4D9689", // deep-sage
		"#659B73", // eucalyptus
		"#8A9A5B", // olive-moss
		"#B69652", // warm-ochre
		"#C98258", // terracotta
		"#C66D6B", // dusty-coral
		"#B76784", // muted-rose
		"#9B689B", // plum-velvet
		"#826AA8", // soft-lavender
	]),

	// 2. Авторская контрастная палитра
	author: Object.freeze([
		"#5A38B2", // indigo-500
		"#275DC7", // blue-500
		"#067CAE", // sky-500
		"#029AA1", // cyan-500
		"#0CB87F", // emerald-500
		"#65C55B", // green-500
		"#C4CD20", // lime-500
		"#EFB513", // amber-500
		"#FA8E45", // orange-500
		"#F46463", // red-500
		"#D2418F", // magenta-500
		"#9539A2", // purple-500
	]),

	// 3. Канонический Tailwind CSS (полная хроматическая шкала 500)
	tailwind: Object.freeze([
		"#ef4444", // red
		"#f97316", // orange
		"#f59e0b", // amber
		"#eab308", // yellow
		"#84cc16", // lime
		"#22c55e", // green
		"#10b981", // emerald
		"#14b8a6", // teal
		"#06b6d4", // cyan
		"#0ea5e9", // sky
		"#3b82f6", // blue
		"#6366f1", // indigo
		"#8b5cf6", // violet
		"#a855f7", // purple
		"#d946ef", // fuchsia
		"#ec4899", // pink
		"#f43f5e", // rose
	]),

	// 4. Каноническая пастель (Catppuccin Mocha + мягкие пудровые тона)
	pastel: Object.freeze([
		"#f5e0dc", // rosewater
		"#f2cdcd", // flamingo
		"#f5c2e7", // pink
		"#cba6f7", // mauve
		"#f38ba8", // red
		"#eba0ac", // maroon
		"#fab387", // peach
		"#f9e2af", // yellow
		"#a6e3a1", // green
		"#94e2d5", // teal
		"#89dceb", // sky
		"#74c7ec", // sapphire
		"#89b4fa", // blue
		"#b4befe", // lavender
		"#d8b4fe", // soft-lilac
		"#99f6e4", // soft-mint
	]),

	// 5. Научный стандарт Okabe–Ito (Colorblind-Safe)
	"okabe-ito": Object.freeze([
		"#e69f00", // orange
		"#56b4e9", // sky blue
		"#009e73", // bluish green
		"#f0e442", // yellow
		"#0072b2", // blue
		"#d55e00", // vermilion
		"#cc79a7", // reddish purple
		"#4f46e5", // deep indigo
	]),

	// 6. Скандинавская журнальная палитра (Nord Frost & Aurora)
	nord: Object.freeze([
		"#88c0d0", // frost cyan
		"#81a1c1", // frost blue
		"#5e81ac", // frost deep
		"#bf616a", // aurora red
		"#d08770", // aurora orange
		"#ebcb8b", // aurora yellow
		"#a3be8c", // aurora green
		"#b48ead", // aurora purple
		"#689d6a", // sage
		"#d79921", // ochre
		"#b16286", // plum
		"#458588", // slate teal
		"#cc241d", // crimson
		"#98971a", // olive
	]),
});

export const PALETTE_NAMES = Object.freeze(Object.keys(PALETTES));

export const getPaletteColor = (paletteName, index) => {
	const list = PALETTES[paletteName] ?? PALETTES.studio;
	return list[index % list.length];
};
