/**
 * Встроенные цветовые палитры для визуализации данных без колонки цветов
 * и интерактивного переключения по клавише P.
 */

export const PALETTES = Object.freeze({
	// 1. Авторская студийная керамика (сбалансированная по OKLCH для всех тем)
	author: Object.freeze([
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

	// 2. Канонический Tailwind CSS (полная хроматическая шкала 500)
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

	// 3. Канонический Catppuccin Mocha (14 официальных акцентных цветов)
	catppuccin: Object.freeze([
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
	]),

	// 4. Скандинавская журнальная палитра (Nord Frost & Aurora)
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

	// 5. Баухаус (графичный контраст: обсидиан, фарфор, алый, кобальт и охра)
	bauhaus: Object.freeze([
		"#272A32", // studio-obsidian
		"#D62828", // bauhaus-crimson
		"#E5E7EE", // warm-porcelain
		"#1E40AF", // cobalt-blue
		"#EAB308", // signal-ochre
		"#4B5162", // slate-graphite
		"#DC4C3E", // vermilion
		"#CBD0DC", // cool-alabaster
		"#2563EB", // ultramarine
		"#D97706", // burnt-amber
		"#363B47", // deep-charcoal
		"#9CA3B4", // brushed-silver
	]),

	// 6. Монохром (12 ступеней сланцевого графита для строгой аналитики)
	monochrome: Object.freeze([
		"#282C35", // step-1-anthracite
		"#363B47", // step-2-obsidian
		"#454B59", // step-3-basalt
		"#545B6B", // step-4-graphite
		"#646C7E", // step-5-slate
		"#757E91", // step-6-pewter
		"#8690A4", // step-7-steel
		"#98A2B6", // step-8-silver
		"#AAB3C7", // step-9-ash
		"#BCC4D6", // step-10-mist
		"#CED5E4", // step-11-fog
		"#DFE4F0", // step-12-quartz
	]),
});

export const PALETTE_NAMES = Object.freeze(Object.keys(PALETTES));

export const getPaletteColor = (paletteName, index) => {
	const list = PALETTES[paletteName] ?? PALETTES.author;
	return list[index % list.length];
};
