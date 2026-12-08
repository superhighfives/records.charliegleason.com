import { useLocation } from "@tanstack/react-router";
import { LoaderCircle } from "lucide-react";
import { useLayoutEffect, useRef } from "react";

import { RECORDS_EMOJI } from "#/lib/emoji";
import { isTablePath } from "#/lib/records-path";

/**
 * Route-level fallback for {@link CollectionView} (`_collection`'s
 * `pendingComponent`), and its font-loading gate (see `useFontsReady`). The
 * page's real loading moment is the hero statement writing itself in
 * (`CollectionHero`), so this is deliberately almost nothing: a blank page
 * in the background colour, so the statement appears onto calm space rather
 * than replacing a spinner. Screen readers still hear "Loading records…"
 * straight away; sighted users only see it if the wait runs long (a cold,
 * slow load — SSR normally has the data ready), when it fades in quietly
 * where the statement will appear. See `.loading-hint` in styles.css.
 *
 * On the wall it's {@link WallLoading} instead, so the wall's black / white
 * is there from the first paint.
 */
export function CollectionSkeleton() {
	const table = useLocation({ select: (l) => isTablePath(l.pathname) });
	if (!table) return <WallLoading />;
	return (
		<div className="w-full px-4 py-10 sm:px-6">
			<output
				aria-live="polite"
				className="loading-hint mt-16 block font-mono text-muted-foreground text-xs sm:mt-20"
			>
				Loading records…
			</output>
		</div>
	);
}

/**
 * The wall while it loads: the wall's own black / white, edge to edge, with
 * the site's mark where the home link will be and a spinner in the middle
 * (if the wait runs long — see `.loading-hint`). Fades away once the scene
 * is up (`data-wall-ready`, see `.wall-loading`).
 */
export function WallLoading() {
	const ref = useRef<HTMLOutputElement>(null);
	// The hint waits a beat before fading in (`.loading-hint`), so a quick
	// load never flashes it. But the wall is loaded in stages — this route's
	// skeleton, the fonts, then the scene — each mounting a `WallLoading` of
	// its own, and each would start that wait over, leaving a slow load blank
	// for longer than it should be. So the wait counts from the page's start:
	// past it, the spinner's already there.
	useLayoutEffect(() => {
		const el = ref.current;
		if (!el) return;
		const delay = Number.parseFloat(getComputedStyle(el).animationDelay) * 1000;
		el.style.animationDelay = `${delay - performance.now()}ms`;
	}, []);
	return (
		<div className="wall-loading">
			{/* Where the home link will be, in the search pill's corner. */}
			<img
				src={RECORDS_EMOJI}
				alt=""
				width={28}
				height={28}
				className="wall-loading-logo"
			/>
			<output ref={ref} aria-live="polite" className="loading-hint">
				<LoaderCircle
					aria-hidden
					className="size-5 animate-spin"
					strokeWidth={1.75}
				/>
				<span className="sr-only">Loading records…</span>
			</output>
		</div>
	);
}
