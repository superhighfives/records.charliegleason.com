import { createFileRoute } from "@tanstack/react-router";

import { pageHead } from "#/lib/page-meta";
import { loadArtistRoute } from "#/lib/record-route";

/**
 * An artist's page on the table: `/table/<artist>`, the table narrowed to
 * their records (see `loadArtistRoute`).
 */
export const Route = createFileRoute("/_collection/table/$artist/")({
	loader: ({ context, params }) =>
		loadArtistRoute(context.queryClient, params.artist, "table"),
	head: ({ loaderData }) => (loaderData ? pageHead(loaderData.meta) : {}),
});
