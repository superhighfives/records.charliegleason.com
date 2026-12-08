import { describe, expect, it } from "vitest";

import { heroWords } from "#/components/collection-hero";

const sentence = (count: number, artist?: string) =>
	heroWords(count, artist)
		.map((w) => (w.accent ? w.text : `[${w.text}]`))
		.join(" ");

describe("heroWords", () => {
	it("frames the whole collection's count", () => {
		expect(sentence(319)).toBe(
			"All [three] [hundred] [and] [nineteen] of my records, photographed, documented, and displayed.",
		);
	});
	it("names the artist on their page", () => {
		expect(sentence(9, "Augie March")).toBe(
			"All [nine] of my [Augie] [March] records, photographed, documented, and displayed.",
		);
		expect(sentence(2, "Incubus")).toBe(
			"Both of my [Incubus] records, photographed, documented, and displayed.",
		);
		expect(sentence(1, "Kesha")).toBe(
			"My one [Kesha] record, photographed, documented, and displayed.",
		);
	});
});
