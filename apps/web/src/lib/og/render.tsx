/**
 * Server side of the Open Graph cards: gathers what a card needs (fonts,
 * covers as data URIs, the badge) and renders it to a PNG with satori + resvg
 * (`@cf-wasm/og`). Worker-only — it reads R2 and the Images binding — so it's
 * imported by the `/api/og/$` route alone.
 */

import { env } from "cloudflare:workers";
import { GoogleFont, render } from "@cf-wasm/og/workerd";
import type { ReactElement } from "react";

import { heroWords } from "#/components/collection-hero";
import { parseColorPalette } from "#/lib/color-palette";
import { displayCoverKey } from "#/lib/cover";
import {
	hasPresizedVariants,
	PRESIZED_WIDTHS,
	presizedKey,
} from "#/lib/photo-variants";
import type { PublicRecord } from "#/lib/records";

import { artistSummary, recordFacts } from "./card-data";
import {
	ArtistCard,
	CollectionCard,
	MONO,
	OG_HEIGHT,
	OG_WIDTH,
	RecordCard,
	SANS,
	SERIF,
} from "./cards";

/**
 * The faces the cards set type in. Satori takes static fonts only, which
 * Google Fonts serves per weight/style; `@cf-wasm/og` keeps each download in
 * the Cache API, so only a cold data centre fetches them.
 */
function fonts() {
	return [
		new GoogleFont("Fraunces", { name: SERIF, weight: 500 }),
		new GoogleFont("Fraunces", { name: SERIF, weight: 500, style: "italic" }),
		new GoogleFont("Fraunces", { name: SERIF, weight: 600 }),
		new GoogleFont("DM Sans", { name: SANS, weight: 400 }),
		new GoogleFont("DM Sans", { name: SANS, weight: 500 }),
		new GoogleFont("Geist Mono", { name: MONO, weight: 400 }),
	];
}

function dataUri(bytes: ArrayBuffer, type: string): string {
	return `data:${type};base64,${Buffer.from(bytes).toString("base64")}`;
}

/**
 * A record's cover as a JPEG data URI, `width` wide, or null when it has none
 * (or it can't be read — a card without its cover still beats no card). The
 * masters are WebP, which resvg can't decode, so the Images binding re-encodes
 * the pre-sized copy (or the master, for a cover without one).
 */
async function coverUri(
	record: PublicRecord,
	width: number,
): Promise<string | null> {
	const key = displayCoverKey(record);
	if (!key) return null;
	const presized = hasPresizedVariants(key)
		? PRESIZED_WIDTHS.find((w) => w >= width)
		: undefined;
	const object =
		(presized && (await env.PHOTOS.get(presizedKey(key, presized)))) ||
		(await env.PHOTOS.get(key));
	if (!object) return null;
	try {
		const out = await env.IMAGES.input(object.body)
			.transform({ width, fit: "scale-down" })
			.output({ format: "image/jpeg", quality: 85 });
		return dataUri(await out.response().arrayBuffer(), "image/jpeg");
	} catch (error) {
		console.error("og: cover transform failed", key, error);
		return null;
	}
}

/** The site's badge (the yellow 🎵), from its own static assets. */
async function badgeUri(origin: string): Promise<string | null> {
	const res = await fetch(new URL("/logo192.png", origin));
	if (!res.ok) {
		console.error("og: badge fetch failed", res.status);
		return null;
	}
	return dataUri(await res.arrayBuffer(), "image/png");
}

async function png(element: ReactElement): Promise<Uint8Array<ArrayBuffer>> {
	const result = await render(element, {
		width: OG_WIDTH,
		height: OG_HEIGHT,
		fonts: fonts(),
	}).asPng();
	// A copy onto a plain ArrayBuffer, which is what a Response body takes.
	return new Uint8Array(result.image);
}

export async function renderRecordCard(
	record: PublicRecord,
	origin: string,
): Promise<Uint8Array<ArrayBuffer>> {
	const [cover, badge] = await Promise.all([
		coverUri(record, 500),
		badgeUri(origin),
	]);
	return png(
		<RecordCard
			title={record.title?.trim() || "Untitled"}
			artist={record.artist?.trim() || "Unknown artist"}
			year={record.year}
			facts={recordFacts(record)}
			cover={cover}
			vinyl={parseColorPalette(record.colorPalette)?.colors ?? null}
			badge={badge}
		/>,
	);
}

export async function renderArtistCard(
	records: readonly PublicRecord[],
	origin: string,
): Promise<Uint8Array<ArrayBuffer>> {
	const withCovers = records.filter((r) => displayCoverKey(r)).slice(0, 4);
	const [covers, badge] = await Promise.all([
		Promise.all(withCovers.map((r) => coverUri(r, 500))),
		badgeUri(origin),
	]);
	return png(
		<ArtistCard
			artist={records[0]?.artist?.trim() || "Unknown artist"}
			summary={artistSummary(records)}
			covers={covers.filter((c): c is string => c != null)}
			badge={badge}
		/>,
	);
}

/** How many covers line the collection card's top and bottom edges. */
const STRIP_COVERS = 12;

export async function renderCollectionCard(
	records: readonly PublicRecord[],
	origin: string,
): Promise<Uint8Array<ArrayBuffer>> {
	// The newest covers, so the card moves on as the collection grows.
	const picks = records
		.filter((r) => displayCoverKey(r))
		.slice(0, STRIP_COVERS);
	const [covers, badge] = await Promise.all([
		Promise.all(picks.map((r) => coverUri(r, 350))),
		badgeUri(origin),
	]);
	return png(
		<CollectionCard
			statement={heroWords(records.length)}
			covers={covers.filter((c): c is string => c != null)}
			badge={badge}
		/>,
	);
}
