import { createFileRoute } from "@tanstack/react-router";

import { pageHead } from "#/lib/page-meta";
import { loadArtistRoute } from "#/lib/record-route";

/**
 * An artist's page on the wall: `/<artist>`, the collection narrowed to their
 * records (see `loadArtistRoute`). No component: the `_collection` layout
 * scopes the shared collection to the artist in the params.
 */
export const Route = createFileRoute("/_collection/$artist/")({
	loader: ({ context, params }) =>
		loadArtistRoute(context.queryClient, params.artist, "wall"),
	head: ({ loaderData }) => (loaderData ? pageHead(loaderData.meta) : {}),
});
