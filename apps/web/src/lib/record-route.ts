import type { QueryClient } from "@tanstack/react-query";
import { notFound, redirect, rootRouteId } from "@tanstack/react-router";
import { artistMeta, type PageMeta, recordMeta } from "#/lib/page-meta";
import {
	artistHref,
	buildRecordPaths,
	parseRecordIdParam,
	recordHref,
} from "#/lib/records-path";
import { publicRecordsQueryOptions } from "#/lib/records-queries";

type Layout = "wall" | "table";

/** A 404 for the whole page, not just inside the collection's layout. */
const pageNotFound = () => notFound({ routeId: rootRouteId });

/**
 * 404 a collection path that no record could have, before any loader reads
 * D1. Slugs are only `[a-z0-9-]` (uppercase redirects to them), so a segment
 * with any other character (`/wp-config.php`, `/opt/.env`) is a probe.
 * Scanner bursts of those overloaded D1 (RECORDS-2C).
 */
export function rejectImpossiblePath(pathname: string) {
	if (!/^[A-Za-z0-9/-]*$/.test(pathname)) throw pageNotFound();
}

async function loadPaths(queryClient: QueryClient) {
	const data = await queryClient.ensureQueryData(publicRecordsQueryOptions);
	return buildRecordPaths(data);
}

/**
 * The loader shared by a record's page on the wall (`/<artist>/<title>`) and
 * on the table (`/table/<artist>/<title>`). A path in the wrong case goes to
 * the right one; an unknown title under a known artist goes to that artist's
 * page; anything else is a 404.
 */
export async function loadRecordRoute(
	queryClient: QueryClient,
	params: { artist: string; record: string },
	layout: Layout,
): Promise<{ id: number; meta: PageMeta }> {
	const paths = await loadPaths(queryClient);
	const artist = params.artist.toLowerCase();
	const found = paths.find(artist, params.record.toLowerCase());
	const slugs = found && paths.slugsOf(found.id);
	if (found && slugs) {
		if (params.artist !== slugs.artist || params.record !== slugs.record) {
			throw redirect({ href: recordHref(slugs, layout), statusCode: 301 });
		}
		return { id: found.id, meta: recordMeta(found, slugs) };
	}
	if (paths.byArtist(artist).length > 0) {
		throw redirect({ href: artistHref(artist, layout) });
	}
	throw pageNotFound();
}

/**
 * The loader shared by an artist's page on the wall (`/<artist>`) and on the
 * table (`/table/<artist>`): the collection, narrowed to their records.
 */
export async function loadArtistRoute(
	queryClient: QueryClient,
	param: string,
	layout: Layout,
): Promise<{ artist: string; meta: PageMeta }> {
	const paths = await loadPaths(queryClient);
	const artist = param.toLowerCase();
	const records = paths.byArtist(artist);
	if (records.length === 0) throw pageNotFound();
	if (param !== artist) {
		throw redirect({ href: artistHref(artist, layout), statusCode: 301 });
	}
	return { artist, meta: artistMeta(artist, records) };
}

/**
 * The old id-led paths (`/records/<id>-<slug>`, and the table's): still the
 * record's permalink, so they redirect to its canonical path for good. An
 * unknown id goes back to the collection.
 */
export async function redirectLegacyRecord(
	queryClient: QueryClient,
	param: string,
	layout: Layout,
): Promise<never> {
	const data = await queryClient.ensureQueryData(publicRecordsQueryOptions);
	const id = parseRecordIdParam(param);
	const slugs = id == null ? undefined : buildRecordPaths(data).slugsOf(id);
	if (!slugs) throw redirect({ to: layout === "table" ? "/table" : "/" });
	throw redirect({ href: recordHref(slugs, layout), statusCode: 301 });
}
