/**
 * Per-page `<head>` for the public collection: a record's page and an artist's
 * page each get their own title, description, canonical URL and Open Graph /
 * Twitter card, with an og:image drawn for them by `/api/og/…` (see
 * `src/lib/og/`). The root route carries the collection's own defaults; a child
 * route's tags win over the root's (TanStack dedupes meta by name/property,
 * deepest first).
 */

import { artistHref, type RecordSlugs, recordHref } from "#/lib/records-path";

export const SITE_ORIGIN = "https://records.charliegleason.com";
export const SITE_NAME = "Records · charliegleason.com";
export const SITE_DESCRIPTION = "Charlie Gleason's vinyl record collection.";

/**
 * Bumped whenever the cards' design changes, so every og:image URL changes
 * with it and the edge cache (and the social sites' own caches) fetch afresh.
 */
export const OG_DESIGN_VERSION = "1";

/** The general card, for the collection and any page without its own. */
export const COLLECTION_OG_PATH = "/api/og/collection.png";

export interface PageMeta {
	title: string;
	description: string;
	/** Path from the site root, made absolute here. */
	path: string;
	/** og:image path from the site root, made absolute here. */
	image: string;
	imageAlt: string;
	type?: "website" | "music.album";
}

type MetaTag =
	| { title: string }
	| { name: string; content: string }
	| { property: string; content: string };

/** The `head()` for a page: its meta tags and canonical link. */
export function pageHead(meta: PageMeta): {
	meta: MetaTag[];
	links: { rel: string; href: string }[];
} {
	const url = `${SITE_ORIGIN}${meta.path}`;
	const image = `${SITE_ORIGIN}${meta.image}`;
	return {
		meta: [
			{ title: meta.title },
			{ name: "description", content: meta.description },
			{ property: "og:type", content: meta.type ?? "website" },
			{ property: "og:site_name", content: SITE_NAME },
			{ property: "og:title", content: meta.title },
			{ property: "og:description", content: meta.description },
			{ property: "og:url", content: url },
			{ property: "og:image", content: image },
			{ property: "og:image:width", content: "1200" },
			{ property: "og:image:height", content: "630" },
			{ property: "og:image:alt", content: meta.imageAlt },
			{ name: "twitter:card", content: "summary_large_image" },
			{ name: "twitter:title", content: meta.title },
			{ name: "twitter:description", content: meta.description },
			{ name: "twitter:image", content: image },
			{ name: "twitter:image:alt", content: meta.imageAlt },
		],
		links: [{ rel: "canonical", href: url }],
	};
}

/** The fields of a public record a page's meta reads. */
export interface MetaRecord {
	id: number;
	artist: string | null;
	title: string | null;
	year: number | null;
	format: string | null;
	size: string | null;
	label: string | null;
	notes: string | null;
	updatedAt: Date | string | number | null;
}

/** A short, stable token for a timestamp — busts the og:image cache on edit. */
function stamp(value: Date | string | number | null): string {
	const ms = value == null ? 0 : new Date(value).getTime();
	return Number.isFinite(ms) ? Math.floor(ms / 1000).toString(36) : "0";
}

/**
 * The notes as one plain line: Markdown links down to their text, emphasis
 * and stray markup dropped, whitespace collapsed, and cut at a word boundary
 * to `max` characters (with an ellipsis) so it fits a card's description.
 */
export function notesExcerpt(notes: string, max = 200): string {
	const plain = notes
		.replace(/!\[[^\]]*\]\([^)]*\)/g, "") // images
		.replace(/\[([^\]]+)\]\([^)]*\)/g, "$1") // links → their text
		.replace(/[*_`#>~]+/g, "")
		.replace(/\s+/g, " ")
		.trim();
	if (plain.length <= max) return plain;
	const cut = plain.slice(0, max - 1);
	const space = cut.lastIndexOf(" ");
	return `${(space > max * 0.6 ? cut.slice(0, space) : cut).replace(/[\s,;:.–—-]+$/, "")}…`;
}

/** `12" LP on Music On Vinyl` — whichever of the parts the record has. */
function physicalLine(r: MetaRecord): string {
	const kind = [r.size, r.format].filter(Boolean).join(" ");
	if (kind && r.label) return `${kind} on ${r.label}`;
	return kind || (r.label ? `On ${r.label}` : "");
}

export function recordMeta(r: MetaRecord, slugs: RecordSlugs): PageMeta {
	const title = r.title?.trim() || "Untitled";
	const artist = r.artist?.trim() || "Unknown artist";
	const byLine = `${title} by ${artist}`;
	const facts = [r.year ? `${byLine}, from ${r.year}` : byLine, physicalLine(r)]
		.filter(Boolean)
		.join(". ");
	return {
		title: `${byLine} · Records`,
		description: r.notes?.trim()
			? notesExcerpt(r.notes)
			: `${facts}. From Charlie Gleason's record collection.`,
		path: recordHref(slugs),
		image: `/api/og/record/${r.id}.png?v=${OG_DESIGN_VERSION}.${stamp(r.updatedAt)}`,
		imageAlt: `The cover of ${byLine}${r.year ? ` (${r.year})` : ""}.`,
		type: "music.album",
	};
}

export function artistMeta(
	slug: string,
	records: readonly MetaRecord[],
): PageMeta {
	const name = records[0]?.artist?.trim() || "Unknown artist";
	const count = records.length;
	const years = records
		.map((r) => r.year)
		.filter((y): y is number => y != null && y > 0);
	const span =
		years.length === 0
			? ""
			: Math.min(...years) === Math.max(...years)
				? `, from ${years[0]}`
				: `, from ${Math.min(...years)} to ${Math.max(...years)}`;
	const latest = records.reduce(
		(max, r) =>
			Math.max(max, r.updatedAt ? new Date(r.updatedAt).getTime() : 0),
		0,
	);
	return {
		title: `${name} · Records`,
		description:
			count === 1
				? `${records[0]?.title ?? "One record"} by ${name}${span}, in Charlie Gleason's record collection.`
				: `${count} records by ${name}${span}, in Charlie Gleason's record collection.`,
		path: artistHref(slug),
		image: `/api/og/artist/${slug}.png?v=${OG_DESIGN_VERSION}.${stamp(latest)}.${count}`,
		imageAlt: `Covers of ${name} records in the collection.`,
	};
}

export function collectionMeta(count: number): PageMeta {
	return {
		title: SITE_NAME,
		description: SITE_DESCRIPTION,
		path: "/",
		image: `${COLLECTION_OG_PATH}?v=${OG_DESIGN_VERSION}.${count}`,
		imageAlt: `All ${count} of Charlie Gleason's records, photographed, documented, and displayed.`,
	};
}
