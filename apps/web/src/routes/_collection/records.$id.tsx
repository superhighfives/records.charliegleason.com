import { createFileRoute } from "@tanstack/react-router";

import { redirectLegacyRecord } from "#/lib/record-route";

/**
 * A record's permalink, `/records/<id>-<title-slug>` — the path every record
 * had before they moved to `/<artist>/<title>`. Kept so shared links (and
 * links in notes) keep working: it redirects to the canonical path.
 */
export const Route = createFileRoute("/_collection/records/$id")({
	loader: ({ context, params }) =>
		redirectLegacyRecord(context.queryClient, params.id, "wall"),
});
