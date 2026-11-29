import { parseColorPalette } from "#/lib/color-palette";
import { DEFAULT_COLOR_NAME } from "#/lib/default-color";

/**
 * The collection page's filter strip: any number of picks per facet. Picks
 * within a facet combine with OR (10" *or* 7"), facets combine with AND
 * ((10" or 7") *and* 80s), and the whole lot ANDs with the text search. An
 * empty facet doesn't filter at all. Pure functions over the public record
 * list, so the strip and the grid always agree on what a filter means.
 */
export interface CollectionFilters {
	colors: string[];
	sizes: string[];
	decades: number[];
	notes: boolean;
}

export const NO_FILTERS: CollectionFilters = {
	colors: [],
	sizes: [],
	decades: [],
	notes: false,
};

/** `list` with `value` added, or removed if it was already there. */
export function toggleValue<T>(list: T[], value: T): T[] {
	return list.includes(value)
		? list.filter((v) => v !== value)
		: [...list, value];
}

/** The subset of a copy the filters look at. */
interface FilterableEdition {
	colorName: string | null;
	colorPalette: string | null;
	size: string | null;
	year: number | null;
	notes: string | null;
}

/**
 * The subset of a record the filters look at. A record with other editions
 * (a 7" and a 12" of the same single, say) matches a pick if any of them does,
 * and counts once towards every value its editions have between them.
 */
export interface FilterableRecord extends FilterableEdition {
	editions?: FilterableEdition[];
}

/** The record's own copy, then its other editions. */
function editionsOf(record: FilterableRecord): FilterableEdition[] {
	return record.editions?.length ? [record, ...record.editions] : [record];
}

/** Every distinct value `pick` finds across the record's editions. */
function valuesOf<T>(
	record: FilterableRecord,
	pick: (edition: FilterableEdition) => T | null | undefined,
): Set<T> {
	const values = new Set<T>();
	for (const edition of editionsOf(record)) {
		const value = pick(edition);
		if (value != null) values.add(value);
	}
	return values;
}

const colorOf = (e: FilterableEdition) => e.colorName ?? DEFAULT_COLOR_NAME;
const sizeOf = (e: FilterableEdition) => e.size || null;
const decadeOfEdition = (e: FilterableEdition) => decadeOf(e.year);
const notedOf = (e: FilterableEdition) => Boolean(e.notes?.trim());

/** Whether any of `values` is one of the `picks` (no picks matches anything). */
function picked<T>(picks: T[], values: Set<T>): boolean {
	return picks.length === 0 || picks.some((p) => values.has(p));
}

export function hasAnyFilter(f: CollectionFilters): boolean {
	return (
		f.colors.length > 0 || f.sizes.length > 0 || f.decades.length > 0 || f.notes
	);
}

/** 1987 → 1980. */
export function decadeOf(year: number | null | undefined): number | null {
	return year == null || year <= 0 ? null : Math.floor(year / 10) * 10;
}

/** 1980 → "80s", 2010 → "2010s" (two-digit only for the 1900s). */
export function decadeLabel(decade: number): string {
	return decade < 2000 ? `${String(decade).slice(2)}s` : `${decade}s`;
}

export function matchesFilters(
	record: FilterableRecord,
	f: CollectionFilters,
): boolean {
	return (
		picked(f.colors, valuesOf(record, colorOf)) &&
		picked(f.sizes, valuesOf(record, sizeOf)) &&
		picked(f.decades, valuesOf(record, decadeOfEdition)) &&
		(!f.notes || editionsOf(record).some(notedOf))
	);
}

export interface Facet<T> {
	value: T;
	count: number;
}

export interface ColorFacet extends Facet<string> {
	/** A hex to draw the chip's swatch with, if the colour has a palette. */
	swatch: string | null;
}

export interface CollectionFacets {
	colors: ColorFacet[];
	sizes: Facet<string>[];
	decades: Facet<number>[];
	notes: number;
}

const SIZE_ORDER = ['12"', '10"', '7"'];

/**
 * Every value the collection has, with counts: colours by popularity, sizes
 * largest first, decades newest first. Unfiltered — which of these the strip
 * actually offers (thresholds, hidden chips, dropping a group that can't
 * narrow anything) is the admin's call, applied by `stripGroups` in
 * `filter-settings.ts`.
 */
export function buildFacets(records: FilterableRecord[]): CollectionFacets {
	const colors = new Map<string, ColorFacet>();
	const sizes = new Map<string, number>();
	const decades = new Map<number, number>();
	let notes = 0;
	for (const r of records) {
		for (const edition of editionsOf(r)) {
			const name = colorOf(edition);
			if (!colors.has(name))
				colors.set(name, {
					value: name,
					count: 0,
					swatch:
						name === DEFAULT_COLOR_NAME
							? null
							: (parseColorPalette(edition.colorPalette)?.dominant ?? null),
				});
		}
		for (const name of valuesOf(r, colorOf)) {
			const facet = colors.get(name);
			if (facet) facet.count++;
		}
		for (const size of valuesOf(r, sizeOf))
			sizes.set(size, (sizes.get(size) ?? 0) + 1);
		for (const decade of valuesOf(r, decadeOfEdition))
			decades.set(decade, (decades.get(decade) ?? 0) + 1);
		if (editionsOf(r).some(notedOf)) notes++;
	}
	const colorList = [...colors.values()].sort((a, b) => b.count - a.count);
	const sizeList = [...sizes]
		.map(([value, count]) => ({ value, count }))
		.sort((a, b) => sizeRank(a.value) - sizeRank(b.value));
	const decadeList = [...decades]
		.map(([value, count]) => ({ value, count }))
		.sort((a, b) => b.value - a.value);
	return { colors: colorList, sizes: sizeList, decades: decadeList, notes };
}

function sizeRank(size: string): number {
	const i = SIZE_ORDER.indexOf(size);
	return i === -1 ? SIZE_ORDER.length : i;
}

export interface FacetCounts {
	colors: Map<string, number>;
	sizes: Map<string, number>;
	decades: Map<number, number>;
	notes: number;
}

/**
 * Live counts for the strip's chips, given the current picks: each facet is
 * counted against `records` filtered by every *other* facet, never its own.
 * So with "has notes" on, a decade chip says how many records with notes
 * are from that decade; and because picks within a facet OR together, a
 * decade chip's count is exactly what selecting it would add, whether or
 * not other decades are already picked. Pass the search-matched records so
 * the counts respect the search box too.
 */
export function facetCounts(
	records: FilterableRecord[],
	f: CollectionFilters,
): FacetCounts {
	const colors = new Map<string, number>();
	const sizes = new Map<string, number>();
	const decades = new Map<number, number>();
	let notes = 0;
	const withoutColors = { ...f, colors: [] };
	const withoutSizes = { ...f, sizes: [] };
	const withoutDecades = { ...f, decades: [] };
	const withoutNotes = { ...f, notes: false };
	for (const r of records) {
		if (matchesFilters(r, withoutColors))
			for (const name of valuesOf(r, colorOf))
				colors.set(name, (colors.get(name) ?? 0) + 1);
		if (matchesFilters(r, withoutSizes))
			for (const size of valuesOf(r, sizeOf))
				sizes.set(size, (sizes.get(size) ?? 0) + 1);
		if (matchesFilters(r, withoutDecades))
			for (const decade of valuesOf(r, decadeOfEdition))
				decades.set(decade, (decades.get(decade) ?? 0) + 1);
		if (editionsOf(r).some(notedOf) && matchesFilters(r, withoutNotes)) notes++;
	}
	return { colors, sizes, decades, notes };
}

export type SortColumn = "title" | "artist" | "year" | "size";

export interface TableSort {
	column: SortColumn;
	direction: "asc" | "desc";
}

interface SortableRecord {
	title: string;
	artist: string;
	year: number | null;
	size: string | null;
}

/** The table's order until a heading is clicked. */
export const DEFAULT_TABLE_SORT: TableSort = {
	column: "artist",
	direction: "asc",
};

/**
 * The table's records in column order. Ties fall back to artist, then title
 * (A–Z whichever way the column runs), and records with no year or size go
 * last either way.
 */
export function sortRecords<T extends SortableRecord>(
	records: T[],
	{ column, direction }: TableSort,
): T[] {
	const sign = direction === "asc" ? 1 : -1;
	const byName = (a: T, b: T) =>
		collator.compare(a.artist, b.artist) || collator.compare(a.title, b.title);
	if (column === "title" || column === "artist")
		return [...records].sort(
			(a, b) => sign * collator.compare(a[column], b[column]) || byName(a, b),
		);
	const rank = (r: T) =>
		column === "year" ? r.year : r.size ? sizeRank(r.size) : null;
	return [...records].sort((a, b) => {
		const x = rank(a);
		const y = rank(b);
		if (x == null || y == null)
			return (x == null ? 1 : 0) - (y == null ? 1 : 0) || byName(a, b);
		return sign * (x - y) || byName(a, b);
	});
}

const collator = new Intl.Collator(undefined, {
	numeric: true,
	sensitivity: "base",
});
