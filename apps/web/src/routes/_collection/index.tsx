import { createFileRoute, redirect } from "@tanstack/react-router";

import { collectionMeta, pageHead } from "#/lib/page-meta";
import { buildRecordPaths, recordHref } from "#/lib/records-path";
import { publicRecordsQueryOptions } from "#/lib/records-queries";

export const Route = createFileRoute("/_collection/")({
	// Back-compat: records used to deep-link as `/?record=<id>`; they now live at
	// `/<artist>/<title>`. Keep validating the old param so shared/bookmarked
	// links resolve, then redirect them to the canonical path.
	validateSearch: (
		search: globalThis.Record<string, unknown>,
	): { record?: number } => {
		const raw = search.record;
		const n =
			typeof raw === "number"
				? raw
				: typeof raw === "string"
					? Number(raw)
					: Number.NaN;
		return Number.isInteger(n) && n > 0 ? { record: n } : {};
	},
	beforeLoad: async ({ search, context }) => {
		if (search.record != null) {
			const data = await context.queryClient.ensureQueryData(
				publicRecordsQueryOptions,
			);
			const slugs = buildRecordPaths(data).slugsOf(search.record);
			throw slugs
				? redirect({ href: recordHref(slugs), statusCode: 301 })
				: redirect({ to: "/" }); // unknown id → drop the stale param
		}
	},
	loader: ({ context }) =>
		context.queryClient.ensureQueryData(publicRecordsQueryOptions),
	head: ({ loaderData }) =>
		loaderData ? pageHead(collectionMeta(loaderData.length)) : {},
	// No component: the `_collection` layout renders the grid. This route only
	// carries the `/` data loader + the legacy `?record=` redirect.
});
