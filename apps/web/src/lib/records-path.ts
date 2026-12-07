/**
 * Canonical URL helpers for a public record. A record lives at
 * `/<artist-slug>/<title-slug>` (e.g. `/incubus/morning-view`), and an artist's
 * records at `/<artist-slug>`. The table mirrors both under `/table/…`.
 *
 * Slugs are derived from the public list (see `buildRecordPaths`), so the rare
 * record whose artist + title slugify the same as another's still gets a path of
 * its own. The old id-led `/records/<id>-<slug>` path stays as a permalink that
 * redirects to the canonical one (see `recordPermalink`).
 */

/**
 * Fold a string to a diacritic-free lowercase form (ö → o, so "Björk" reads as
 * "bjork"). The shared core of the record slug and the loose-match `normalizeName`
 * in analyze.ts — kept here (a browser-safe module) so both can call it. Callers
 * add their own separator/allowed-char handling on top.
 */
export function foldDiacritics(value: string | null | undefined): string {
	return (value ?? "")
		.normalize("NFKD")
		.replace(/[̀-ͯ]/g, "") // drop combining marks left by NFKD
		.toLowerCase();
}

/** Slugify a record title: lowercase, `&`→"and", diacritics stripped, dash-joined. */
export function slugifyTitle(title: string | null | undefined): string {
	return foldDiacritics(title)
		.replace(/&/g, " and ")
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-+|-+$/g, "");
}

/** The `$id` path param for a record: `293-the-moon-and-antarctica` (slug optional). */
export function recordIdParam(r: { id: number; title: string | null }): string {
	const slug = slugifyTitle(r.title);
	return slug ? `${r.id}-${slug}` : String(r.id);
}

/**
 * A record's permalink, `/records/<id>-<slug>`: led by the id, so it keeps
 * working through a retitle, and redirects to the canonical artist/title path.
 * For callers without the public list to hand (the admin's "live" badge).
 */
export function recordPermalink(r: {
	id: number;
	title: string | null;
}): string {
	return `/records/${recordIdParam(r)}`;
}

/**
 * First path segments the app's own routes already hold. A static route beats
 * `/$artist`, so an artist whose slug lands on one of these would be unreachable
 * — they get a `-records` suffix instead (`/table-records`).
 */
const RESERVED_ARTIST_SLUGS = new Set([
	"admin",
	"api",
	"grid",
	"records",
	"table",
	"404",
	"500",
]);

/** An artist's path segment: `Augie March` → `augie-march`. */
export function artistSlug(artist: string | null | undefined): string {
	const slug = slugifyTitle(artist) || "unknown";
	return RESERVED_ARTIST_SLUGS.has(slug) ? `${slug}-records` : slug;
}

/** A record's two path segments. */
export interface RecordSlugs {
	artist: string;
	record: string;
}

interface PathRecord {
	id: number;
	artist: string | null;
	title: string | null;
}

/** Every public record's slugs, and the lookups the routes need. */
export interface RecordPaths<T extends PathRecord> {
	/** The record's slugs (undefined for an id that isn't in the list). */
	slugsOf(id: number): RecordSlugs | undefined;
	/** The record at `/<artist>/<record>`. */
	find(artist: string, record: string): T | undefined;
	/** An artist's records, in the list's own order (empty for no such artist). */
	byArtist(artist: string): T[];
}

/**
 * Work out every record's slugs from the public list. The title slugifies on
 * its own (`morning-view`), or falls back to the id for a title with nothing
 * to slug (Kesha's `.` → `/kesha/170`). Should two records still land on the
 * same path, the later one (by id, so an existing link never moves) takes a
 * `-2`, `-3`… suffix.
 */
export function buildRecordPaths<T extends PathRecord>(
	records: readonly T[],
): RecordPaths<T> {
	const slugs = new Map<number, RecordSlugs>();
	const byPath = new Map<string, T>();
	for (const r of [...records].sort((a, b) => a.id - b.id)) {
		const artist = artistSlug(r.artist);
		const base = slugifyTitle(r.title) || String(r.id);
		let record = base;
		for (let n = 2; byPath.has(`${artist}/${record}`); n++) {
			record = `${base}-${n}`;
		}
		slugs.set(r.id, { artist, record });
		byPath.set(`${artist}/${record}`, r);
	}
	const byArtist = new Map<string, T[]>();
	for (const r of records) {
		const artist = slugs.get(r.id)?.artist;
		if (!artist) continue;
		const list = byArtist.get(artist);
		if (list) list.push(r);
		else byArtist.set(artist, [r]);
	}
	return {
		slugsOf: (id) => slugs.get(id),
		find: (artist, record) => byPath.get(`${artist}/${record}`),
		byArtist: (artist) => byArtist.get(artist) ?? [],
	};
}

/** The wall's (or the table's) path for a record. */
export function recordHref(
	slugs: RecordSlugs,
	layout: "wall" | "table" = "wall",
): string {
	const path = `/${slugs.artist}/${slugs.record}`;
	return layout === "table" ? `/table${path}` : path;
}

/** The wall's (or the table's) path for an artist's records. */
export function artistHref(
	artist: string,
	layout: "wall" | "table" = "wall",
): string {
	return layout === "table" ? `/table/${artist}` : `/${artist}`;
}

/**
 * Pull the leading numeric id out of a `$id` param (`293-anything` → 293).
 * Returns null when the param doesn't start with a positive integer.
 */
export function parseRecordIdParam(param: string): number | null {
	const m = param.match(/^(\d+)/);
	if (!m) return null;
	const n = Number(m[1]);
	return Number.isInteger(n) && n > 0 ? n : null;
}

/**
 * Whether a path is the table (`/table`, `/table/records/…`) rather than the
 * wall. Shared by the collection's layout and its loading fallback, so they
 * never disagree about which one's showing.
 */
export function isTablePath(pathname: string): boolean {
	return pathname === "/table" || pathname.startsWith("/table/");
}
