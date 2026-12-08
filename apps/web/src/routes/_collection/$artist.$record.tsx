import { createFileRoute } from "@tanstack/react-router";

import { pageHead } from "#/lib/page-meta";
import { loadRecordRoute } from "#/lib/record-route";

/**
 * A public record's page on the wall: `/<artist>/<title>` (see
 * `loadRecordRoute`). No component: the `_collection` layout reads the slugs
 * from the route params and opens the panel over the shared collection.
 */
export const Route = createFileRoute("/_collection/$artist/$record")({
	loader: ({ context, params }) =>
		loadRecordRoute(context.queryClient, params, "wall"),
	head: ({ loaderData }) => (loaderData ? pageHead(loaderData.meta) : {}),
});
