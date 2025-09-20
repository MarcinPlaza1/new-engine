/* @vitest-environment jsdom */
import { describe, it, expect, beforeEach } from "vitest";
import { attachKoraBranding } from "../branding";

describe("Kora branding overlay", () => {
	beforeEach(() => {
		// cleanup between tests
		document.querySelectorAll('[data-kora-branding="true"]').forEach((n) => n.parentNode?.removeChild(n));
	});

	it("attaches a DOM element and cleans up", () => {
		const canvas = document.createElement("canvas");
		document.body.appendChild(canvas);
		const cleanup = attachKoraBranding(canvas);
		const el = document.querySelector('[data-kora-branding="true"]') as HTMLElement | null;
		expect(el).toBeTruthy();
		expect(el?.textContent).toContain("Powered by Kora Engine");
		cleanup();
		expect(document.querySelector('[data-kora-branding="true"]')).toBeNull();
	});
});
