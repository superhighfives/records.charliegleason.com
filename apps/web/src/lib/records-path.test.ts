import { describe, expect, it } from "vitest";

import {
	artistHref,
	artistSlug,
	buildRecordPaths,
	isTablePath,
	parseRecordIdParam,
	recordHref,
	recordIdParam,
	recordPermalink,
	slugifyTitle,
} from "#/lib/records-path";

describe("slugifyTitle", () => {
	it("lowercases and dash-joins", () => {
		expect(slugifyTitle("The Moon & Antarctica")).toBe(
			"the-moon-and-antarctica",
		);
	});
	it("strips diacritics", () => {
		expect(slugifyTitle("Björk — Homogénic")).toBe("bjork-homogenic");
	});
	it("trims leading/trailing separators and punctuation", () => {
		expect(slugifyTitle("  ...Baby One More Time!  ")).toBe(
			"baby-one-more-time",
		);
	});
	it("is empty for a null or symbol-only title", () => {
		expect(slugifyTitle(null)).toBe("");
		expect(slugifyTitle("!!!")).toBe("");
	});
});

describe("recordIdParam / recordPermalink", () => {
	it("prefixes the id and appends the slug", () => {
		const r = { id: 293, title: "The Moon & Antarctica" };
		expect(recordIdParam(r)).toBe("293-the-moon-and-antarctica");
		expect(recordPermalink(r)).toBe("/records/293-the-moon-and-antarctica");
	});
	it("falls back to the bare id when the title slugifies to nothing", () => {
		expect(recordIdParam({ id: 7, title: "!!!" })).toBe("7");
		expect(recordPermalink({ id: 7, title: null })).toBe("/records/7");
	});
});

describe("parseRecordIdParam", () => {
	it("pulls the leading id regardless of the slug", () => {
		expect(parseRecordIdParam("293-the-moon-and-antarctica")).toBe(293);
		expect(parseRecordIdParam("293")).toBe(293);
		expect(parseRecordIdParam("293-anything-here")).toBe(293);
	});
	it("rejects params that don't start with a positive integer", () => {
		expect(parseRecordIdParam("abc")).toBeNull();
		expect(parseRecordIdParam("-5")).toBeNull();
		expect(parseRecordIdParam("0-x")).toBeNull();
	});
});

describe("isTablePath", () => {
	it("matches the table and its records", () => {
		expect(isTablePath("/table")).toBe(true);
		expect(isTablePath("/table/records/293-x")).toBe(true);
	});
	it("doesn't match the wall or a path that only starts the same", () => {
		expect(isTablePath("/")).toBe(false);
		expect(isTablePath("/records/293-x")).toBe(false);
		expect(isTablePath("/tablefoo")).toBe(false);
	});
});

describe("artistSlug", () => {
	it("slugs the artist like a title", () => {
		expect(artistSlug("Augie March")).toBe("augie-march");
		expect(artistSlug("Sigur Rós")).toBe("sigur-ros");
	});
	it("steps around the app's own top-level paths", () => {
		expect(artistSlug("Table")).toBe("table-records");
		expect(artistSlug("Admin")).toBe("admin-records");
	});
	it("names a missing artist", () => {
		expect(artistSlug(null)).toBe("unknown");
		expect(artistSlug("???")).toBe("unknown");
	});
});

describe("buildRecordPaths", () => {
	const records = [
		{ id: 84, artist: "Incubus", title: "Morning View" },
		{ id: 170, artist: "Kesha", title: "." },
		{ id: 12, artist: "Incubus", title: "Make Yourself" },
	];

	it("slugs artist and title", () => {
		const paths = buildRecordPaths(records);
		expect(paths.slugsOf(84)).toEqual({
			artist: "incubus",
			record: "morning-view",
		});
		expect(paths.find("incubus", "morning-view")?.id).toBe(84);
	});
	it("falls back to the id for a title with nothing to slug", () => {
		expect(buildRecordPaths(records).slugsOf(170)).toEqual({
			artist: "kesha",
			record: "170",
		});
	});
	it("suffixes a clash on the later record, whatever the list order", () => {
		const paths = buildRecordPaths([
			{ id: 9, artist: "Bright Eyes", title: "Lua" },
			{ id: 3, artist: "Bright Eyes", title: "Lua!" },
		]);
		expect(paths.slugsOf(3)?.record).toBe("lua");
		expect(paths.slugsOf(9)?.record).toBe("lua-2");
		expect(paths.find("bright-eyes", "lua-2")?.id).toBe(9);
	});
	it("lists an artist's records in the list's order", () => {
		const paths = buildRecordPaths(records);
		expect(paths.byArtist("incubus").map((r) => r.id)).toEqual([84, 12]);
		expect(paths.byArtist("nobody")).toEqual([]);
		expect(paths.find("nobody", "nothing")).toBeUndefined();
	});
});

describe("recordHref / artistHref", () => {
	const slugs = { artist: "incubus", record: "morning-view" };
	it("builds the wall's paths", () => {
		expect(recordHref(slugs)).toBe("/incubus/morning-view");
		expect(artistHref("incubus")).toBe("/incubus");
	});
	it("builds the table's paths", () => {
		expect(recordHref(slugs, "table")).toBe("/table/incubus/morning-view");
		expect(artistHref("incubus", "table")).toBe("/table/incubus");
	});
});
