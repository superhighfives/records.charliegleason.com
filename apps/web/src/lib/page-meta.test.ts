import { describe, expect, it } from "vitest";

import {
	artistMeta,
	collectionMeta,
	notesExcerpt,
	pageHead,
	recordMeta,
} from "#/lib/page-meta";

const record = {
	id: 84,
	artist: "Incubus",
	title: "Morning View",
	year: 2001,
	format: "LP",
	size: '12"',
	label: "Music On Vinyl",
	notes: null,
	updatedAt: new Date("2026-12-01T00:00:00Z"),
};
const slugs = { artist: "incubus", record: "morning-view" };

describe("notesExcerpt", () => {
	it("keeps link text, drops markup, and collapses whitespace", () => {
		expect(
			notesExcerpt(
				"I ordered **[We Were Dead](https://x.test/a)**\n\non Amazon.",
			),
		).toBe("I ordered We Were Dead on Amazon.");
	});
	it("cuts a long note at a word with an ellipsis", () => {
		const out = notesExcerpt("word ".repeat(100), 50);
		expect(out.length).toBeLessThanOrEqual(50);
		expect(out.endsWith("word…")).toBe(true);
	});
});

describe("recordMeta", () => {
	it("describes the record from its facts when it has no notes", () => {
		const meta = recordMeta(record, slugs);
		expect(meta.title).toBe("Morning View by Incubus · Records");
		expect(meta.description).toBe(
			`Morning View by Incubus, from 2001. 12" LP on Music On Vinyl. From Charlie Gleason's record collection.`,
		);
		expect(meta.path).toBe("/incubus/morning-view");
		expect(meta.image).toMatch(/^\/api\/og\/record\/84\.png\?v=/);
	});
	it("leads with the notes when there are some", () => {
		expect(
			recordMeta({ ...record, notes: "Arrived twice." }, slugs).description,
		).toBe("Arrived twice.");
	});
	it("changes the image URL when the record changes", () => {
		const later = recordMeta(
			{ ...record, updatedAt: new Date("2026-12-02T00:00:00Z") },
			slugs,
		);
		expect(later.image).not.toBe(recordMeta(record, slugs).image);
	});
});

describe("artistMeta", () => {
	it("counts their records and spans the years", () => {
		const meta = artistMeta("incubus", [
			record,
			{ ...record, id: 12, title: "Make Yourself", year: 1999 },
		]);
		expect(meta.title).toBe("Incubus · Records");
		expect(meta.description).toBe(
			"2 records by Incubus, from 1999 to 2001, in Charlie Gleason's record collection.",
		);
		expect(meta.path).toBe("/incubus");
		expect(meta.image).toMatch(/^\/api\/og\/artist\/incubus\.png\?v=.*\.2$/);
	});
	it("names the one record of an artist with only one", () => {
		expect(artistMeta("incubus", [record]).description).toBe(
			"Morning View by Incubus, from 2001, in Charlie Gleason's record collection.",
		);
	});
});

describe("pageHead", () => {
	it("makes the URLs absolute and links the canonical", () => {
		const head = pageHead(collectionMeta(319));
		expect(head.links).toEqual([
			{ rel: "canonical", href: "https://records.charliegleason.com/" },
		]);
		expect(head.meta).toContainEqual({
			property: "og:image",
			content: expect.stringMatching(
				/^https:\/\/records\.charliegleason\.com\/api\/og\/collection\.png\?v=.*\.319$/,
			),
		});
	});
});
