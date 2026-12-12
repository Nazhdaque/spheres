export default class HelpModal {
	#dialog;
	#abortCtrl = new AbortController();

	constructor(selector = "#help-modal") {
		this.#dialog = document.querySelector(selector);
		if (!this.#dialog) return;

		this.#bindEvents();
	}

	get isOpen() {
		return Boolean(this.#dialog?.open);
	}

	open() {
		if (!this.#dialog || this.#dialog.open) return;
		this.#dialog.showModal();
	}

	close() {
		if (!this.#dialog?.open) return;
		this.#dialog.close();
	}

	toggle() {
		if (this.isOpen) {
			this.close();
		} else {
			this.open();
		}
	}

	destroy() {
		this.close();
		this.#abortCtrl.abort();
		this.#dialog = null;
	}

	#bindEvents() {
		const { signal } = this.#abortCtrl;

		this.#dialog.addEventListener(
			"click",
			e => {
				if (e.target === this.#dialog) {
					this.close();
				}
			},
			{ signal },
		);

		this.#dialog
			.querySelector(".help-modal__close")
			?.addEventListener("click", () => this.close(), { signal });
	}
}
