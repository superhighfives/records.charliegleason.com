import { Link, useRouterState } from "@tanstack/react-router";

import { RECORDS_EMOJI } from "#/lib/emoji";

/**
 * The site's mark (🎵), top left on the collection's pages: the home link.
 * Rendered once, above the routes, so it fades in with the first paint and
 * then stays put through everything else — the loading spinner, the wall
 * coming up, a record opening (when the search pill around it steps aside).
 * The pill keeps an empty slot where it sits (collection-view.tsx). See
 * `.site-mark` in styles.css.
 */
export function SiteMark() {
	// The collection's pages only — not the admin, and not a 404 (which keeps
	// the collection's layout matched, under a not-found page of its own).
	const collection = useRouterState({
		select: (s) =>
			s.matches.some((m) => m.routeId === "/_collection") &&
			!s.matches.some((m) => m.globalNotFound || m.status === "notFound"),
	});
	if (!collection) return null;
	return (
		<Link to="/" className="site-mark" title="Records">
			<img src={RECORDS_EMOJI} alt="Records home" width={28} height={28} />
		</Link>
	);
}
