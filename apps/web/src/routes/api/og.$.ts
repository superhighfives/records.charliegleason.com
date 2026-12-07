import { waitUntil } from "cloudflare:workers";
import { createFileRoute } from "@tanstack/react-router";

import {
	renderArtistCard,
	renderCollectionCard,
	renderRecordCard,
} from "#/lib/og/render";
import { artistMeta, collectionMeta, recordMeta } from "#/lib/page-meta";
import { listPublicRecords } from "#/lib/records";
import { buildRecordPaths } from "#/lib/records-path";

/**
 * Open Graph cards, 1200×630 PNGs drawn on request (see `src/lib/og/`):
 *
 * - `/api/og/collection.png` — the collection (the homepage's hero)
 * - `/api/og/artist/<artist-slug>.png` — an artist's page
 * - `/api/og/record/<id>.png` — a record's page
 *
 * Pages link them with a `?v=` that changes when the card would (an edit, the
 * design, the count — see `page-meta.ts`). Each card is kept in the edge cache
 * under the URL its page links today, whatever `?v=` was asked for, so a stale
 * or made-up `?v=` can't make it draw the same card over and over.
 */
export const Route = createFileRoute("/api/og/$")({
	server: {
		handlers: {
			GET: async ({ params, request }) => {
				const target = parseTarget(params._splat ?? "");
				if (!target) return notFound();
				const records = await listPublicRecords();
				const origin = new URL(request.url).origin;
				const paths = buildRecordPaths(records);

				if (target.kind === "collection") {
					return cached(
						origin,
						collectionMeta(records.length).image,
						// The unversioned path is the site-wide default; let it move on.
						new URL(request.url).searchParams.has("v") ? IMMUTABLE : SHORT,
						() => renderCollectionCard(records, origin),
					);
				}
				if (target.kind === "artist") {
					const own = paths.byArtist(target.slug);
					if (own.length === 0) return notFound();
					return cached(
						origin,
						artistMeta(target.slug, own).image,
						IMMUTABLE,
						() => renderArtistCard(own, origin),
					);
				}
				const record = records.find((r) => r.id === target.id);
				const slugs = record && paths.slugsOf(record.id);
				if (!record || !slugs) return notFound();
				return cached(origin, recordMeta(record, slugs).image, IMMUTABLE, () =>
					renderRecordCard(record, origin),
				);
			},
		},
	},
});

const IMMUTABLE = "public, max-age=31536000, immutable";
const SHORT = "public, max-age=3600";

type Target =
	| { kind: "collection" }
	| { kind: "artist"; slug: string }
	| { kind: "record"; id: number };

/** The card a path asks for, or null for anything else. */
function parseTarget(splat: string): Target | null {
	if (splat === "collection.png") return { kind: "collection" };
	const artist = splat.match(/^artist\/([a-z0-9-]+)\.png$/);
	if (artist?.[1]) return { kind: "artist", slug: artist[1] };
	const record = splat.match(/^record\/([1-9]\d{0,9})\.png$/);
	if (record?.[1]) return { kind: "record", id: Number(record[1]) };
	return null;
}

function notFound() {
	return new Response("Not found", { status: 404 });
}

/**
 * Serves the card from the edge cache under `canonical` (the path + `?v=` its
 * page links), or draws it and keeps it there.
 */
async function cached(
	origin: string,
	canonical: string,
	cacheControl: string,
	draw: () => Promise<Uint8Array<ArrayBuffer>>,
): Promise<Response> {
	const key = new Request(new URL(canonical, origin).toString());
	const cache = await caches.open("og");
	const hit = await cache.match(key);
	if (hit) {
		const response = new Response(hit.body, hit);
		response.headers.set("cache-control", cacheControl);
		return response;
	}
	const response = new Response(await draw(), {
		headers: {
			"content-type": "image/png",
			"cache-control": IMMUTABLE,
		},
	});
	waitUntil(cache.put(key, response.clone()));
	response.headers.set("cache-control", cacheControl);
	return response;
}
