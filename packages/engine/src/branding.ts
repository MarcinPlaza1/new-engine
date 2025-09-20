export function attachKoraBranding(canvas?: HTMLCanvasElement | null): () => void {
	// Guard for non-DOM environments
	if (typeof document === "undefined" || typeof window === "undefined") {
		return () => {};
	}

	// Create container element
	const el = document.createElement("div");
	el.setAttribute("data-kora-branding", "true");
	el.textContent = "Powered by Kora Engine";
	el.style.position = "fixed";
	el.style.right = "10px";
	el.style.bottom = "10px";
	el.style.zIndex = "2147483647";
	el.style.padding = "4px 8px";
	el.style.borderRadius = "6px";
	el.style.fontFamily = "system-ui, -apple-system, Segoe UI, Roboto, Ubuntu, Cantarell, Noto Sans, Arial, sans-serif";
	el.style.fontSize = "12px";
	el.style.lineHeight = "1.2";
	el.style.letterSpacing = "0.2px";
	el.style.color = "#cfd3de";
	el.style.background = "rgba(13, 17, 23, 0.6)";
	el.style.border = "1px solid rgba(255,255,255,0.08)";
	el.style.backdropFilter = "saturate(120%) blur(2px)";
	el.style.pointerEvents = "none";
	el.style.userSelect = "none";
	el.style.webkitUserSelect as any; // keep TS happy if compiled with DOM types

	document.body.appendChild(el);

	return () => {
		try {
			if (el.parentNode) el.parentNode.removeChild(el);
		} catch {}
	};
}
