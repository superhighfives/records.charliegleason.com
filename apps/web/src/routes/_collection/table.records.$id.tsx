import { createFileRoute } from "@tanstack/react-router";

import { redirectLegacyRecord } from "#/lib/record-route";

/**
 * The table's old permalink, `/table/records/<id>-<title-slug>`: redirects to
 * `/table/<artist>/<title>` (see `records.$id.tsx`).
 */
export const Route = createFileRoute("/_collection/table/records/$id")({
	loader: ({ context, params }) =>
		redirectLegacyRecord(context.queryClient, params.id, "table"),
});
