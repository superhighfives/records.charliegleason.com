/**
 * What the Open Graph cards say, worked out from public records: pure, so the
 * renderer (`render.tsx`, Worker-only) and the tests share it.
 */

import { numberToWords } from "#/lib/number-to-words";
import type { PublicRecord } from "#/lib/records";

import type { Fact } from "./cards";

/**
 * The label, short enough for its box: Discogs' "Not On Label (… Self-released)"
 * reads as what it is, and anything else long is cut at a word.
 */
function labelValue(label: string): string {
	if (/^not on label\b/i.test(label)) return "Self-released";
	if (label.length <= 22) return label;
	const cut = label.slice(0, 21);
	const space = cut.lastIndexOf(" ");
	return `${(space > 12 ? cut.slice(0, space) : cut).trimEnd()}…`;
}

/** The panel's headline facts, less the year (it's in the byline). */
export function recordFacts(
	r: Pick<PublicRecord, "format" | "discCount" | "size" | "label" | "genre">,
): Fact[] {
	const format = r.format
		? r.discCount && r.discCount > 1
			? `${r.discCount}×${r.format}`
			: r.format
		: null;
	const facts: (Fact | null)[] = [
		format ? { label: "Format", value: format } : null,
		r.size ? { label: "Size", value: r.size } : null,
		r.label
			? { label: "Label", value: labelValue(r.label) }
			: r.genre
				? { label: "Genre", value: r.genre }
				: null,
	];
	return facts.filter((f): f is Fact => f != null);
}

/** "Nine records, from 2002 to 2014." */
export function artistSummary(
	records: readonly Pick<PublicRecord, "year">[],
): string {
	const count = records.length;
	const noun = count === 1 ? "record" : "records";
	const words = numberToWords(count);
	const lead = `${words.charAt(0).toUpperCase()}${words.slice(1)} ${noun}`;
	const years = records
		.map((r) => r.year)
		.filter((y): y is number => y != null && y > 0);
	if (years.length === 0) return `${lead}.`;
	const first = Math.min(...years);
	const last = Math.max(...years);
	return first === last
		? `${lead}, from ${first}.`
		: `${lead}, from ${first} to ${last}.`;
}
