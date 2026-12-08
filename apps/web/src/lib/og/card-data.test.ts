import { describe, expect, it } from "vitest";

import { artistSummary, recordFacts } from "#/lib/og/card-data";

const base = {
	format: "LP",
	discCount: 1,
	size: '12"',
	label: "Music On Vinyl",
	genre: "Rock",
};

describe("recordFacts", () => {
	it("gives format, size and label", () => {
		expect(recordFacts(base)).toEqual([
			{ label: "Format", value: "LP" },
			{ label: "Size", value: '12"' },
			{ label: "Label", value: "Music On Vinyl" },
		]);
	});
	it("counts the discs of a multi-disc set", () => {
		expect(recordFacts({ ...base, discCount: 2 })[0]?.value).toBe("2×LP");
	});
	it("names a self-release, and shortens a long label at a word", () => {
		expect(
			recordFacts({
				...base,
				label: "Not On Label (Arcade Fire Self-released)",
			})[2]?.value,
		).toBe("Self-released");
		expect(
			recordFacts({ ...base, label: "Some Very Long Record Company Ltd" })[2]
				?.value,
		).toBe("Some Very Long…");
	});
	it("falls back to the genre, and skips what's missing", () => {
		expect(
			recordFacts({ ...base, label: null, size: null, format: null }),
		).toEqual([{ label: "Genre", value: "Rock" }]);
	});
});

describe("artistSummary", () => {
	it("spells out the count and spans the years", () => {
		expect(
			artistSummary([{ year: 2002 }, { year: 2014 }, { year: 2008 }]),
		).toBe("Three records, from 2002 to 2014.");
	});
	it("handles one record, one year, and no years", () => {
		expect(artistSummary([{ year: 2001 }])).toBe("One record, from 2001.");
		expect(artistSummary([{ year: 2001 }, { year: 2001 }])).toBe(
			"Two records, from 2001.",
		);
		expect(artistSummary([{ year: null }])).toBe("One record.");
	});
});
