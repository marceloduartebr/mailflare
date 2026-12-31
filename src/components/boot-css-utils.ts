/**
 * Stylesheets a plugin saved in the browser so they apply before the first paint, like the light/dark class.
 * The plugin writes its CSS under `mailflare-boot-css:<plugin id>`; the style element it uses carries
 * `data-boot-css="<plugin id>"`.
 */
export const BOOT_CSS_PREFIX = "mailflare-boot-css:";

export const bootCssScript = `(() => {
	try {
		for (const key of Object.keys(localStorage)) {
			if (!key.startsWith("${BOOT_CSS_PREFIX}")) continue;
			const style = document.createElement("style");
			style.dataset.bootCss = key.slice(${BOOT_CSS_PREFIX.length});
			style.textContent = localStorage.getItem(key);
			document.head.appendChild(style);
		}
	} catch {}
})();`;

/** Drops the saved stylesheets of plugins that are no longer in the build or are switched off. */
export function removeStaleBootCss(enabled: ReadonlySet<string>): void {
	for (const style of document.querySelectorAll<HTMLStyleElement>("style[data-boot-css]")) {
		const id = style.dataset.bootCss ?? "";
		if (enabled.has(id)) continue;
		style.remove();
		try {
			localStorage.removeItem(`${BOOT_CSS_PREFIX}${id}`);
		} catch {
			// Storage can be unavailable; the element is gone for this page either way.
		}
	}
}
