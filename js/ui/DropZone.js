import { isTypingTarget } from "../settings.js";

export default class DropZone {
	static #MAX_BYTES = 1024 * 1024;
	static #MAX_IMAGE_BYTES = 15 * 1024 * 1024;
	static #TEXT_TYPES = new Set([
		"text/tab-separated-values",
		"text/plain",
		"text/csv",
		"",
	]);
	static #TEXT_EXT = /\.(tsv|txt|csv)$/i;

	#target;
	#onData;
	#onImage;
	#onError;
	#overlay;
	#dragDepth = 0;
	#abortCtrl = new AbortController();

	constructor(target = window, { onData, onImage, onError } = {}) {
		this.#target = target;
		this.#onData = onData;
		this.#onImage = onImage;
		this.#onError = onError;
		this.#overlay = this.#createOverlay();
		this.#bindEvents();
	}

	destroy() {
		this.#abortCtrl.abort();
		this.#overlay?.remove();
		this.#overlay = null;
	}

	#createOverlay() {
		const el = document.createElement("div");
		el.className = "drop-overlay";
		el.setAttribute("aria-hidden", "true");
		el.textContent = "Отпустите TSV-таблицу, логотип (logo.*) или фон";
		document.body.appendChild(el);
		return el;
	}

	#setActive(active) {
		this.#overlay?.classList.toggle("is-active", active);
	}

	#hasFiles(dt) {
		return Boolean(dt?.types && Array.from(dt.types).includes("Files"));
	}

	#bindEvents() {
		const { signal } = this.#abortCtrl;

		this.#target.addEventListener(
			"dragenter",
			e => {
				if (!this.#hasFiles(e.dataTransfer)) return;
				e.preventDefault();
				this.#dragDepth += 1;
				this.#setActive(true);
			},
			{ signal },
		);

		this.#target.addEventListener(
			"dragover",
			e => {
				if (!this.#hasFiles(e.dataTransfer)) return;
				e.preventDefault();
				e.dataTransfer.dropEffect = "copy";
			},
			{ signal },
		);

		this.#target.addEventListener(
			"dragleave",
			e => {
				if (!this.#hasFiles(e.dataTransfer)) return;
				this.#dragDepth = Math.max(0, this.#dragDepth - 1);
				if (this.#dragDepth === 0) {
					this.#setActive(false);
				}
			},
			{ signal },
		);

		this.#target.addEventListener(
			"drop",
			e => {
				if (!this.#hasFiles(e.dataTransfer)) return;
				e.preventDefault();
				this.#dragDepth = 0;
				this.#setActive(false);

				for (const file of e.dataTransfer.files ?? []) {
					this.#processFile(file);
				}
			},
			{ signal },
		);

		document.addEventListener(
			"paste",
			e => {
				if (isTypingTarget(e.target)) return;

				const text = e.clipboardData?.getData("text/plain");
				const hasTabularText = Boolean(text && /[\t\n]/.test(text.trim()));

				if (hasTabularText) {
					e.preventDefault();
					this.#onData?.(text);
					return;
				}

				const files = Array.from(e.clipboardData?.files ?? []);
				const imageFile = files.find(f => f.type.startsWith("image/"));
				if (imageFile) {
					e.preventDefault();
					this.#processFile(imageFile);
					return;
				}

				if (text && text.trim()) {
					e.preventDefault();
					this.#onData?.(text);
				}
			},
			{ signal },
		);
	}

	async #processFile(file) {
		if (!file) return;

		if (file.type.startsWith("image/")) {
			if (file.size > DropZone.#MAX_IMAGE_BYTES) {
				this.#onError?.(new Error("Изображение превышает лимит 15 МБ"));
				return;
			}
			this.#onImage?.(file);
			return;
		}

		if (file.size > DropZone.#MAX_BYTES) {
			this.#onError?.(new Error("Файл превышает допустимый размер (1 МБ)"));
			return;
		}

		const validType = DropZone.#TEXT_TYPES.has(file.type);
		const validExt = DropZone.#TEXT_EXT.test(file.name);
		if (!validType && !validExt) {
			this.#onError?.(
				new Error("Поддерживаются файлы .tsv / .txt и изображения"),
			);
			return;
		}

		try {
			const text = await file.text();
			this.#onData?.(text);
		} catch (err) {
			this.#onError?.(err);
		}
	}
}
