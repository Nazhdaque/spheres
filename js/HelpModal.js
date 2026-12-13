export default class HelpModal {
	static #STORAGE_KEY = "spheres:help-seen";

	#dialog;
	#closeBtn;
	#abortCtrl = new AbortController();

	constructor(selector = "#help-modal") {
		this.#dialog = document.querySelector(selector);
		if (!this.#dialog) return;

		this.#closeBtn = this.#dialog.querySelector(".help-modal__close");
		this.#bindEvents();
	}

	get isOpen() {
		return Boolean(this.#dialog?.open);
	}

	open() {
		if (!this.#dialog || this.#dialog.open) return;
		this.#dialog.showModal();
		this.#markAsSeen();
	}

	close() {
		if (!this.#dialog?.open) return;
		this.#dialog.close();
	}

	toggle() {
		if (this.isOpen) this.close();
		else this.open();
	}

	showOnboardingIfFirstVisit() {
		if (location.hash) return;
		try {
			if (localStorage.getItem(HelpModal.#STORAGE_KEY)) return;
		} catch {
			return;
		}
		this.open();
	}

	destroy() {
		this.#abortCtrl.abort();
		this.close();
		this.#dialog = null;
		this.#closeBtn = null;
	}

	#markAsSeen() {
		try {
			localStorage.setItem(HelpModal.#STORAGE_KEY, "1");
		} catch {}
	}

	#bindEvents() {
		const { signal } = this.#abortCtrl;

		this.#closeBtn?.addEventListener("click", () => this.close(), { signal });

		this.#dialog.addEventListener(
			"click",
			e => {
				if (e.target === this.#dialog) {
					this.close();
				}
			},
			{ signal },
		);
	}
}
