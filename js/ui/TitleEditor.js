import DomRenderer from "../scene/DomRenderer.js";

export default class TitleEditor {
	#abortCtrl = null;

	start(legendWrapper, currentTitle, onComplete) {
		if (!legendWrapper) return;

		const titleEl =
			legendWrapper.querySelector("h1") ?? this.#createTitleEl(legendWrapper);
		if (titleEl.isContentEditable) return;

		this.cancel();
		this.#abortCtrl = new AbortController();
		const { signal } = this.#abortCtrl;

		titleEl.contentEditable = "plaintext-only";
		titleEl.focus();
		this.#selectAll(titleEl);

		const finish = save => {
			this.cancel();
			titleEl.removeAttribute("contenteditable");
			const nextRaw = save ? titleEl.textContent : currentTitle;
			const applied = DomRenderer.setLegendTitle(legendWrapper, nextRaw);
			onComplete?.(applied, save);
		};

		titleEl.addEventListener(
			"keydown",
			e => {
				if (e.key === "Enter") {
					e.preventDefault();
					finish(true);
				} else if (e.key === "Escape") {
					e.preventDefault();
					e.stopPropagation();
					finish(false);
				}
			},
			{ signal },
		);

		titleEl.addEventListener("blur", () => finish(true), { signal });
	}

	cancel() {
		this.#abortCtrl?.abort();
		this.#abortCtrl = null;
	}

	#createTitleEl(container) {
		const el = document.createElement("h1");
		container.prepend(el);
		return el;
	}

	#selectAll(el) {
		const selection = window.getSelection();
		const range = document.createRange();
		range.selectNodeContents(el);
		selection?.removeAllRanges();
		selection?.addRange(range);
	}
}
