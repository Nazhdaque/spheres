export default class DropZone {
	static #DATA_EXT = /\.(tsv|txt|tab)$/i;
	static #MAX_DATA_BYTES = 5 * 1024 * 1024;

	#onData;
	#onError;
	#overlay;
	#dragDepth = 0;
	#abortCtrl = new AbortController();

	constructor(target, { onData, onError }) {
		this.#onData = onData;
		this.#onError = onError ?? console.error;
		this.#overlay = this.#createOverlay();
		this.#bindEvents(target);
	}

	destroy() {
		this.#abortCtrl.abort();
		this.#overlay.remove();
	}

	#createOverlay() {
		const el = document.createElement("div");
		el.className = "drop-overlay";
		el.textContent = "Перетащите .tsv файл сюда или вставьте таблицу (Ctrl+V)";
		document.body.append(el);
		return el;
	}

	#resetDrag() {
		this.#dragDepth = 0;
		this.#overlay.classList.remove("is-active");
	}

	#hasFiles(e) {
		return Boolean(e.dataTransfer?.types.includes("Files"));
	}

	#bindEvents(target) {
		const { signal } = this.#abortCtrl;

		target.addEventListener("dragenter", e => this.#onDragEnter(e), { signal });
		target.addEventListener("dragover", e => this.#onDragOver(e), { signal });
		target.addEventListener("dragleave", e => this.#onDragLeave(e), { signal });
		target.addEventListener("drop", e => this.#onDrop(e), { signal });
		target.addEventListener("paste", e => this.#onPaste(e), { signal });
		window.addEventListener("blur", () => this.#resetDrag(), { signal });
		window.addEventListener(
			"keydown",
			e => {
				if (e.key === "Escape" && this.#dragDepth > 0) {
					this.#resetDrag();
				}
			},
			{ signal },
		);
	}

	#onDragEnter(e) {
		if (!this.#hasFiles(e)) return;
		e.preventDefault();
		if (++this.#dragDepth === 1) {
			this.#overlay.classList.add("is-active");
		}
	}

	#onDragOver(e) {
		if (!this.#hasFiles(e)) return;
		e.preventDefault();
		e.dataTransfer.dropEffect = "copy";
	}

	#onDragLeave(e) {
		if (!this.#hasFiles(e)) return;
		if (--this.#dragDepth <= 0) {
			this.#resetDrag();
		}
	}

	#onDrop(e) {
		if (!this.#hasFiles(e)) return;
		e.preventDefault();
		this.#resetDrag();

		const file = e.dataTransfer?.files?.[0];
		if (file) {
			this.#handleFile(file);
		}
	}

	#onPaste(e) {
		const tag = e.target?.tagName;
		if (tag === "INPUT" || tag === "TEXTAREA" || e.target?.isContentEditable) {
			return;
		}

		const text = e.clipboardData?.getData("text/plain");
		if (text?.trim()) {
			e.preventDefault();
			this.#onData(text);
		}
	}

	async #handleFile(file) {
		if (!DropZone.#DATA_EXT.test(file.name)) {
			this.#onError(new Error(`Неподдерживаемый формат файла: ${file.name}`));
			return;
		}

		if (file.size === 0) {
			this.#onError(new Error(`Файл пуст: ${file.name}`));
			return;
		}

		if (file.size > DropZone.#MAX_DATA_BYTES) {
			this.#onError(new Error(`Файл слишком большой: ${file.name}`));
			return;
		}

		try {
			const content = await file.text();
			this.#onData(content);
		} catch {
			this.#onError(new Error(`Не удалось прочитать файл: ${file.name}`));
		}
	}
}
