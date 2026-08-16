import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
	type AskUserQuestionConfig,
	COLLAPSE_KEY_OFF,
	DEFAULT_COLLAPSE_KEY,
	DEFAULT_MAX_HEIGHT_PERCENT,
	DEFAULT_RENDER_MODE,
	dialogRowBudget,
	loadConfig,
	MIN_DIALOG_ROWS,
	resolveCollapseKey,
	resolveMaxHeightPercent,
	resolveRenderMode,
} from "./config.js";

describe("resolveCollapseKey", () => {
	it("returns the default when config has no collapseKey", () => {
		expect(resolveCollapseKey({})).toBe(DEFAULT_COLLAPSE_KEY);
		expect(resolveCollapseKey({ collapseKey: undefined })).toBe(DEFAULT_COLLAPSE_KEY);
	});

	it("returns the default when collapseKey is empty or whitespace", () => {
		expect(resolveCollapseKey({ collapseKey: "" })).toBe(DEFAULT_COLLAPSE_KEY);
		expect(resolveCollapseKey({ collapseKey: "   " })).toBe(DEFAULT_COLLAPSE_KEY);
	});

	it("normalizes the spec (trim + lowercase)", () => {
		expect(resolveCollapseKey({ collapseKey: "  Ctrl+}  " })).toBe("ctrl+}");
		expect(resolveCollapseKey({ collapseKey: "ALT+O" })).toBe("alt+o");
	});

	it("returns the off sentinel unchanged (case-insensitive)", () => {
		expect(resolveCollapseKey({ collapseKey: "off" })).toBe(COLLAPSE_KEY_OFF);
		expect(resolveCollapseKey({ collapseKey: "OFF" })).toBe(COLLAPSE_KEY_OFF);
		expect(resolveCollapseKey({ collapseKey: "  off  " })).toBe(COLLAPSE_KEY_OFF);
	});

	it("falls back to the default for malformed specs", () => {
		// Leading/trailing +, double ++, or empty
		expect(resolveCollapseKey({ collapseKey: "+ctrl+]" })).toBe(DEFAULT_COLLAPSE_KEY);
		expect(resolveCollapseKey({ collapseKey: "ctrl++" })).toBe(DEFAULT_COLLAPSE_KEY);
		// The default itself is valid
		expect(resolveCollapseKey({ collapseKey: "ctrl+]" })).toBe("ctrl+]");
		// Multi-modifier specs are valid
		expect(resolveCollapseKey({ collapseKey: "ctrl+shift+h" })).toBe("ctrl+shift+h");
	});

	it("falls back to the default for typo'd modifiers and unknown key names", () => {
		// `ctr+]` is the dangerous one: pi-tui's parseKeyId takes the LAST `+`-part as
		// the key and ignores unknown parts, so an unvalidated `ctr+]` would match every
		// bare `]` keypress and the raw terminal listener would consume them globally.
		expect(resolveCollapseKey({ collapseKey: "ctr+]" })).toBe(DEFAULT_COLLAPSE_KEY);
		expect(resolveCollapseKey({ collapseKey: "control+]" })).toBe(DEFAULT_COLLAPSE_KEY);
		expect(resolveCollapseKey({ collapseKey: "ctrl+nosuchkey" })).toBe(DEFAULT_COLLAPSE_KEY);
		expect(resolveCollapseKey({ collapseKey: "hello" })).toBe(DEFAULT_COLLAPSE_KEY);
		// Duplicate modifiers are not part of the KeyId grammar
		expect(resolveCollapseKey({ collapseKey: "ctrl+ctrl+]" })).toBe(DEFAULT_COLLAPSE_KEY);
	});

	it("accepts named special keys and bare base keys", () => {
		expect(resolveCollapseKey({ collapseKey: "ctrl+pageup" })).toBe("ctrl+pageup");
		expect(resolveCollapseKey({ collapseKey: "Ctrl+PageUp" })).toBe("ctrl+pageup");
		expect(resolveCollapseKey({ collapseKey: "f5" })).toBe("f5");
		expect(resolveCollapseKey({ collapseKey: "alt+escape" })).toBe("alt+escape");
	});
});

describe("resolveRenderMode", () => {
	it("defaults to overlay when unset or empty", () => {
		expect(resolveRenderMode({})).toBe(DEFAULT_RENDER_MODE);
		expect(resolveRenderMode({ renderMode: undefined })).toBe("overlay");
		expect(resolveRenderMode({ renderMode: "" as never })).toBe("overlay");
		expect(resolveRenderMode({ renderMode: "   " as never })).toBe("overlay");
	});

	it("accepts both modes and normalizes them (trim + lowercase)", () => {
		expect(resolveRenderMode({ renderMode: "overlay" })).toBe("overlay");
		expect(resolveRenderMode({ renderMode: "inline" })).toBe("inline");
		expect(resolveRenderMode({ renderMode: "  INLINE " as never })).toBe("inline");
	});

	it("falls back to the default for unrecognized values", () => {
		// Silent fallback, same contract as the rest of this config: a typo must never
		// leave the questionnaire unrenderable.
		expect(resolveRenderMode({ renderMode: "inlien" as never })).toBe("overlay");
		expect(resolveRenderMode({ renderMode: "modal" as never })).toBe("overlay");
		expect(resolveRenderMode({ renderMode: 1 as never })).toBe("overlay");
	});
});

describe("resolveMaxHeightPercent", () => {
	it("defaults per mode when unset", () => {
		expect(resolveMaxHeightPercent({}, "overlay")).toBe(100);
		expect(resolveMaxHeightPercent({}, "inline")).toBe(60);
		expect(resolveMaxHeightPercent({}, "inline")).toBe(DEFAULT_MAX_HEIGHT_PERCENT.inline);
	});

	it("accepts whole percentages inside the range", () => {
		expect(resolveMaxHeightPercent({ maxHeightPercent: 20 }, "inline")).toBe(20);
		expect(resolveMaxHeightPercent({ maxHeightPercent: 75 }, "inline")).toBe(75);
		expect(resolveMaxHeightPercent({ maxHeightPercent: 100 }, "inline")).toBe(100);
		// An explicit value overrides the mode default in both directions.
		expect(resolveMaxHeightPercent({ maxHeightPercent: 50 }, "overlay")).toBe(50);
	});

	it("rounds fractional input", () => {
		expect(resolveMaxHeightPercent({ maxHeightPercent: 66.4 }, "inline")).toBe(66);
		expect(resolveMaxHeightPercent({ maxHeightPercent: 66.5 }, "inline")).toBe(67);
	});

	it("falls back to the mode default for out-of-range and non-numeric values", () => {
		expect(resolveMaxHeightPercent({ maxHeightPercent: 19 }, "inline")).toBe(60);
		expect(resolveMaxHeightPercent({ maxHeightPercent: 101 }, "inline")).toBe(60);
		expect(resolveMaxHeightPercent({ maxHeightPercent: 0 }, "inline")).toBe(60);
		expect(resolveMaxHeightPercent({ maxHeightPercent: -50 }, "inline")).toBe(60);
		expect(resolveMaxHeightPercent({ maxHeightPercent: Number.NaN }, "inline")).toBe(60);
		expect(resolveMaxHeightPercent({ maxHeightPercent: Number.POSITIVE_INFINITY }, "inline")).toBe(60);
		expect(resolveMaxHeightPercent({ maxHeightPercent: "60" as never }, "inline")).toBe(60);
		expect(resolveMaxHeightPercent({ maxHeightPercent: null as never }, "overlay")).toBe(100);
	});
});

describe("dialogRowBudget", () => {
	it("takes the configured share of the terminal height", () => {
		expect(dialogRowBudget(40, 60)).toBe(24);
		expect(dialogRowBudget(24, 60)).toBe(14);
		expect(dialogRowBudget(50, 50)).toBe(25);
	});

	it("100 percent is the full terminal (pre-setting behaviour)", () => {
		expect(dialogRowBudget(40, 100)).toBe(40);
		expect(dialogRowBudget(24, 100)).toBe(24);
	});

	it("never drops below the row floor", () => {
		// 60% of 12 is 7 rows, which would starve the dialog's middle region.
		expect(dialogRowBudget(12, 60)).toBe(MIN_DIALOG_ROWS);
		expect(dialogRowBudget(30, 20)).toBe(MIN_DIALOG_ROWS);
	});

	it("never exceeds the terminal, even below the floor", () => {
		expect(dialogRowBudget(8, 60)).toBe(8);
		expect(dialogRowBudget(3, 100)).toBe(3);
	});

	it("yields 0 for an unreported or nonsensical terminal height", () => {
		// The dialog builder already treats 0 as its chrome-only path.
		expect(dialogRowBudget(0, 60)).toBe(0);
		expect(dialogRowBudget(-5, 60)).toBe(0);
		expect(dialogRowBudget(Number.NaN, 60)).toBe(0);
	});
});

describe("loadConfig", () => {
	// Use the test HOME set by the project's setup.ts. The config module resolves
	// `~` at import time, so we use the directory that setup.ts has already wired up
	// and write a per-test config inside it.
	const home = process.env.HOME ?? "";
	const configPath = join(home, ".config", "rpiv-ask-user-question", "config.json");

	// We can't mutate HOME here (configPath was resolved at import time, see
	// the read in `loadJsonConfig` for the design rationale), so we test against
	// the directory setup.ts points at and clean up after ourselves.
	const removeConfig = (): void => {
		if (existsSync(configPath)) rmSync(configPath);
	};

	afterEach(removeConfig);

	it("returns an empty config when no file is present", () => {
		removeConfig();
		expect(loadConfig().collapseKey).toBeUndefined();
		expect(loadConfig().renderMode).toBeUndefined();
	});

	it("reads a valid JSON config", () => {
		mkdirSync(join(home, ".config", "rpiv-ask-user-question"), { recursive: true });
		writeFileSync(
			configPath,
			JSON.stringify({
				collapseKey: "alt+o",
				renderMode: "inline",
				maxHeightPercent: 70,
				guidance: { promptSnippet: "x" },
			} satisfies AskUserQuestionConfig),
		);
		const c = loadConfig();
		expect(c.collapseKey).toBe("alt+o");
		expect(c.renderMode).toBe("inline");
		expect(c.maxHeightPercent).toBe(70);
		expect(c.guidance?.promptSnippet).toBe("x");
	});
});
