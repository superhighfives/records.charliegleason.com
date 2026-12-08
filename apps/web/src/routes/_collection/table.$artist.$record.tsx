import { createFileRoute } from "@tanstack/react-router";

import { pageHead } from "#/lib/page-meta";
import { loadRecordRoute } from "#/lib/record-route";

/**
 * A public record's page on the table: `/table/<artist>/<title>` (see
 * `loadRecordRoute`). No component: the `_collection` layout opens the panel
 * over the table.
 */
export const Route = createFileRoute("/_collection/table/$artist/$record")({
	loader: ({ context, params }) =>
		loadRecordRoute(context.queryClient, params, "table"),
	head: ({ loaderData }) => (loaderData ? pageHead(loaderData.meta) : {}),
});
