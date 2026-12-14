import { useSuspenseQuery } from "@tanstack/react-query";
import {
	createFileRoute,
	Outlet,
	useLocation,
	useParams,
} from "@tanstack/react-router";
import { useMemo, useState } from "react";

import { CollectionSkeleton } from "#/components/collection-skeleton";
import { CollectionView } from "#/components/collection-view";
import { rejectImpossiblePath } from "#/lib/record-route";
import { buildRecordPaths, isTablePath } from "#/lib/records-path";
import { publicRecordsQueryOptions } from "#/lib/records-queries";
import { filterSettingsQueryOptions } from "#/lib/settings-queries";

/**
 * Pathless layout shared by the collection's routes: the 3D wall at `/`,
 * `/$artist` and `/$artist/$record`, and the table at the same paths under
 * `/table`. It
 * renders the one
 * `CollectionView` instance, so navigating between the table and an open record
 * only changes this layout's `selectedId` — it does **not** unmount/remount the
 * table. The old sibling-routes setup remounted the whole view (and every
 * `FadeImage`) on open, which read as the page flickering. The child routes
 * (`index`, `records.$id`) now only carry loaders/redirects and render nothing.
 *
 * Owns its own `ensureQueryData` (redundant with — but a cheap cache hit
 * alongside — the child routes' own loaders) so *this* route governs the
 * pending state for `CollectionView`'s `useSuspenseQuery`: without it, the
 * layout (no loader of its own) would mount immediately and suspend on data
 * the child's loader is still fetching, with no `pendingComponent` of its own
 * to catch it.
 */
export const Route = createFileRoute("/_collection")({
	beforeLoad: ({ location }) => rejectImpossiblePath(location.pathname),
	loader: ({ context }) =>
		Promise.all([
			context.queryClient.ensureQueryData(publicRecordsQueryOptions),
			context.queryClient.ensureQueryData(filterSettingsQueryOptions),
		]),
	pendingComponent: CollectionSkeleton,
	component: CollectionLayout,
});

function CollectionLayout() {
	const { data } = useSuspenseQuery(publicRecordsQueryOptions);
	const paths = useMemo(() => buildRecordPaths(data), [data]);
	// Read the slugs loosely (strict: false) so this single layout serves every
	// child route: `/` has neither, `/$artist` only the artist, and
	// `/$artist/$record` both (its loader has already canonicalised them, and
	// sent an unknown one elsewhere).
	const params = useParams({ strict: false });
	const artistParam = typeof params.artist === "string" ? params.artist : null;
	const recordParam = typeof params.record === "string" ? params.record : null;
	const selectedId =
		artistParam && recordParam
			? (paths.find(artistParam, recordParam)?.id ?? null)
			: null;
	const layout = useLocation({
		select: (l) => (isTablePath(l.pathname) ? "table" : "wall"),
	});

	// Which artist the collection is narrowed to. An artist's page narrows it;
	// a record opened from there keeps it narrowed (so paging stays among their
	// records, and closing goes back to their page), but a record opened from
	// the whole collection — or landed on directly — shows the whole lot.
	const [scope, setScope] = useState<string | null>(
		recordParam ? null : artistParam,
	);
	const nextScope = recordParam
		? scope === artistParam
			? scope
			: null
		: artistParam;
	if (nextScope !== scope) setScope(nextScope);

	return (
		<>
			<CollectionView
				selectedId={selectedId}
				layout={layout}
				paths={paths}
				artist={nextScope}
			/>
			<Outlet />
		</>
	);
}
