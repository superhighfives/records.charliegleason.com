import { useHotkeys } from "@tanstack/react-hotkeys";
import { useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import {
	type CSSProperties,
	Fragment,
	lazy,
	Suspense,
	useCallback,
	useEffect,
	useMemo,
	useRef,
	useState,
} from "react";

import { CollectionHero, heroDurationMs } from "#/components/collection-hero";
import {
	CollectionSkeleton,
	WallLoading,
} from "#/components/collection-skeleton";
import { CollectionStatsSentence } from "#/components/collection-stats-sentence";
import { CollectionTable } from "#/components/collection-table";
import { useCollectionUI } from "#/components/collection-ui";
import { preloadImage } from "#/components/fade-image";
import { FilterStrip } from "#/components/filter-strip";
import { RecordPager, RecordPanel } from "#/components/record-panel";
import { useRecordPanelSwap } from "#/components/record-panel-swap";
import { ThemeToggle } from "#/components/theme-toggle";
import { Input } from "#/components/ui/input";
import { Sheet, SheetContent } from "#/components/ui/sheet";
import { ViewMenu } from "#/components/view-menu";
import { useWallPage } from "#/components/wall/use-wall-page";
import { WallCursor } from "#/components/wall/wall-cursor";
import { WallPlaque } from "#/components/wall/wall-plaque";
import {
	type CollectionFilters,
	DEFAULT_TABLE_SORT,
	hasAnyFilter,
	matchesFilters,
	NO_FILTERS,
	sortRecords,
	type TableSort,
} from "#/lib/collection-filters";
import { displayCoverKey, photoUrl } from "#/lib/cover";
import { emojiSrc } from "#/lib/emoji";
import { DEFAULT_FILTER_SETTINGS } from "#/lib/filter-settings";
import type { PublicRecord } from "#/lib/records";
import type { RecordPaths } from "#/lib/records-path";
import { publicRecordsQueryOptions } from "#/lib/records-queries";
import { filterSettingsQueryOptions } from "#/lib/settings-queries";
import { cn } from "#/lib/utils";

// charliegleason.com's emoji generator, rendering the 🎵 (musical note) glyph.
const HERO_EMOJI = emojiSrc("%F0%9F%8E%B5");

// Safety net for `useFontsReady` — a slow/failed font fetch (offline,
// blocked font CDN) shouldn't wedge the page behind the skeleton forever.
const FONT_READY_TIMEOUT_MS = 2000;

// Every Fraunces face the hero (and header `h1`) actually render with —
// weight + style, size doesn't matter for triggering the fetch. Keep this in
// sync with the `font-serif`/`italic`/`font-semibold` combinations used below.
const CRITICAL_FONTS = [
	"600 1em Fraunces",
	"500 1em Fraunces",
	"italic 500 1em Fraunces",
];

/**
 * True once every font in {@link CRITICAL_FONTS} has loaded, or after
 * {@link FONT_READY_TIMEOUT_MS}. Starts `false` on both server and client
 * (`document.fonts` doesn't exist during SSR) so hydration matches — the real
 * content only mounts once this flips, rather than painting text in a
 * fallback font that then reflows as each custom font swaps in.
 *
 * Explicitly `document.fonts.load(...)` each face rather than awaiting the
 * passive `document.fonts.ready` — `ready` only resolves once every font
 * *already in flight* has settled, and a font only enters flight once the
 * browser lays out text that needs it. The loading placeholder (`CollectionSkeleton`)
 * has no Fraunces text in it, so nothing on screen had actually requested Fraunces
 * yet: `ready` was resolving as a same-tick no-op, and the real fetch (and the
 * reflow it causes) only started once the hero text itself mounted — the
 * exact flash this hook exists to prevent. Explicit `load()` calls kick off
 * the request regardless of what's currently rendered.
 */
function useFontsReady(): boolean {
	const [ready, setReady] = useState(false);
	useEffect(() => {
		if (typeof document === "undefined" || !("fonts" in document)) {
			setReady(true);
			return;
		}
		let cancelled = false;
		const timeout = setTimeout(() => {
			if (!cancelled) setReady(true);
		}, FONT_READY_TIMEOUT_MS);
		Promise.all(CRITICAL_FONTS.map((font) => document.fonts.load(font)))
			.catch(() => {})
			.finally(() => {
				if (!cancelled) setReady(true);
			});
		return () => {
			cancelled = true;
			clearTimeout(timeout);
		};
	}, []);
	return ready;
}

/**
 * The 3D record wall, split out so three.js and friends are their own chunk:
 * loaded after the page, and never by the table at `/table`.
 */
const WallGrid = lazy(() =>
	import("#/components/wall/wall-grid").then((m) => ({ default: m.WallGrid })),
);

/**
 * The public collection — the 3D record wall (`layout: "wall"`, at `/`) or the
 * table (`"table"`, at `/table`) — with a record drawer overlaid on top.
 * The open record is driven by `selectedId`, which comes from the route —
 * `null` on the collection, the record at `…/<artist>/<title>`. `artist`
 * narrows the collection to one artist's records (their page, `/<artist>`).
 * Every route renders this one component so the collection (and the text
 * filter, held in context) survive opening and closing a record.
 */
export function CollectionView({
	selectedId,
	layout,
	paths,
	artist,
}: {
	selectedId: number | null;
	layout: "wall" | "table";
	paths: RecordPaths<PublicRecord>;
	artist: string | null;
}) {
	const { data: everything } = useSuspenseQuery(publicRecordsQueryOptions);
	// On an artist's page, everything below — the hero's count, the stats, the
	// filters, the wall or table, paging — only sees their records.
	const data = useMemo(
		() => (artist ? paths.byArtist(artist) : everything),
		[artist, paths, everything],
	);
	const artistName = artist ? (data[0]?.artist ?? null) : null;
	// Prefetched by the layout's loader; the defaults only cover a failed fetch.
	const { data: filterSettings = DEFAULT_FILTER_SETTINGS } = useQuery(
		filterSettingsQueryOptions,
	);
	const navigate = useNavigate();
	const { search, setSearch, animateOpenRef } = useCollectionUI();
	const fontsReady = useFontsReady();
	const wallMode = layout === "wall";
	useWallPage(wallMode);

	// The open record lives in the URL path (`/<artist>/<title>`). Opening
	// pushes a history entry so the back button steps back out of a record;
	// paging + closing replace so arrow-keying through the collection (and the
	// close) don't flood the stack. Setting the animate flag before navigating
	// makes an in-app open slide in (a direct-nav open never runs this).
	const openRecord = useCallback(
		(
			r: { id: number } | null,
			{ replace = false }: { replace?: boolean } = {},
		) => {
			const slugs = r ? paths.slugsOf(r.id) : undefined;
			animateOpenRef.current = slugs != null;
			// Records open and close within the layout they were opened from,
			// and close back to the artist's page if that's where they opened.
			const table = layout === "table";
			const options = { replace, resetScroll: false };
			if (slugs) {
				return navigate({
					to: table ? "/table/$artist/$record" : "/$artist/$record",
					params: slugs,
					...options,
				});
			}
			if (artist) {
				return navigate({
					to: table ? "/table/$artist" : "/$artist",
					params: { artist },
					...options,
				});
			}
			return navigate({ to: table ? "/table" : "/", ...options });
		},
		[navigate, animateOpenRef, layout, paths, artist],
	);

	const closeRecord = useCallback(
		() => openRecord(null, { replace: true }),
		[openRecord],
	);

	const [filters, setFilters] = useState<CollectionFilters>(NO_FILTERS);
	// The table's column sort, artist A–Z until a heading is clicked. The wall
	// ignores it and keeps its own order.
	const [sort, setSort] = useState<TableSort>(DEFAULT_TABLE_SORT);

	// Search first, then the filter strip — kept as two steps because the
	// strip's chip counts are scoped to the search matches (see `facetCounts`).
	const searched = useMemo(() => {
		const q = search.trim().toLowerCase();
		if (!q) return data;
		return data.filter((r) =>
			[r.artist, r.title, r.year]
				.filter(Boolean)
				.some((v) => String(v).toLowerCase().includes(q)),
		);
	}, [data, search]);

	// Then the table's sort, here and not in the table, so the panel pages
	// through records in the order the table shows them.
	const filtered = useMemo(() => {
		const matched = hasAnyFilter(filters)
			? searched.filter((r) => matchesFilters(r, filters))
			: searched;
		return wallMode ? matched : sortRecords(matched, sort);
	}, [searched, filters, sort, wallMode]);

	// Track the open record by id (not index) so re-filtering never jumps to the
	// wrong one.
	const selectedIndex =
		selectedId == null ? -1 : filtered.findIndex((r) => r.id === selectedId);
	const selected = selectedIndex >= 0 ? filtered[selectedIndex] : null;

	// Keep rendering the last-open record while the drawer slides shut. Radix keeps
	// the sheet mounted through its exit animation, but `selected` goes null the
	// instant we close — without this, the body would vanish before the slide-out.
	const lastShown = useRef<{
		record: (typeof filtered)[number];
		index: number;
	}>(null);
	if (selected) lastShown.current = { record: selected, index: selectedIndex };
	const shown = selected
		? { record: selected, index: selectedIndex }
		: lastShown.current;
	const pageBy = (step: number) => {
		const to = shown && filtered[shown.index + step];
		if (to) openRecord(to, { replace: true });
	};
	// Paging with the panel open eases it to the new record's height and
	// slides the new one in (see `useRecordPanelSwap`).
	// The open record's edition (its own copy, 0, first), kept here so the
	// swap eases between editions too. Back to its own copy on every record.
	const [edition, setEdition] = useState({ id: selectedId, index: 0 });
	const editionIndex = edition.id === selectedId ? edition.index : 0;
	useRecordPanelSwap(
		selected
			? { id: selected.id, index: selectedIndex, edition: editionIndex }
			: null,
	);
	// The covers either side of the open record, decoded ahead, so paging
	// shows the next one's cover on its first frame (see `preloadImage`).
	useEffect(() => {
		if (selectedIndex < 0) return;
		for (const i of [-2, -1, 1, 2]) {
			const near = filtered[selectedIndex + i];
			const cover = near ? displayCoverKey(near) : null;
			if (cover) preloadImage(photoUrl(cover, 500));
		}
	}, [filtered, selectedIndex]);

	// If the open record is filtered out (e.g. the search no longer matches it) or
	// the id in the URL isn't a real record, drop back to the collection.
	useEffect(() => {
		if (selectedId != null && selectedIndex === -1)
			openRecord(null, { replace: true });
	}, [selectedId, selectedIndex, openRecord]);

	// Read the slide-in intent at the open edge only, so paging (which also sets
	// the flag, via `openRecord`, while `open` stays true throughout) doesn't
	// retrigger it. `wasOpenRef` tracks whether the *previous* commit was open,
	// so `enterAnimation` is true only on the actual closed→open transition —
	// unlike gating on `open` alone, this stays correct even though the flag
	// keeps getting set to `true` by paging in between.
	const open = selected != null;
	// Both layouts keep their controls in the screen's corners — see
	// `[data-corners]` in styles.css.
	useEffect(() => {
		document.documentElement.dataset.corners = "";
		return () => {
			delete document.documentElement.dataset.corners;
		};
	}, []);
	// Zoomed in on a record on the wall, the page's own text (hero, filters,
	// footer) fades away — see `[data-wall-focus]` in styles.css.
	useEffect(() => {
		const root = document.documentElement;
		if (wallMode && open) root.dataset.wallFocus = "";
		else delete root.dataset.wallFocus;
		return () => {
			delete root.dataset.wallFocus;
		};
	}, [wallMode, open]);
	// Whether the last input was the keyboard (not the mouse or a touch), so
	// opening a record knows where its focus should start.
	const usingKeyboard = useRef(false);
	useEffect(() => {
		const onKey = (e: KeyboardEvent) => {
			if (!e.metaKey && !e.ctrlKey && !e.altKey) usingKeyboard.current = true;
		};
		const onPointer = () => {
			usingKeyboard.current = false;
		};
		window.addEventListener("keydown", onKey, true);
		window.addEventListener("pointerdown", onPointer, true);
		return () => {
			window.removeEventListener("keydown", onKey, true);
			window.removeEventListener("pointerdown", onPointer, true);
		};
	}, []);
	// "/" jumps to the search box, as on the admin list.
	const searchRef = useRef<HTMLInputElement>(null);
	useHotkeys([
		{
			hotkey: "/",
			callback: (e) => {
				e.preventDefault();
				searchRef.current?.focus();
			},
		},
	]);
	const wasOpenRef = useRef(false);
	const enterAnimation = open && !wasOpenRef.current && animateOpenRef.current;
	useEffect(() => {
		wasOpenRef.current = open;
		if (open) animateOpenRef.current = false;
	}, [open, animateOpenRef]);
	// A record linked to directly is open from the page's first paint. It
	// doesn't slide in (that would read as a spurious transition on load),
	// but it doesn't just appear either: it fades in, while the wall loads
	// behind it (see `.record-sheet[data-enter="fade"]`). Only for that first
	// open — once it's closed, records open from the page slide in as usual.
	const [linkedDirectly] = useState(() => selectedId != null);
	const firstOpenRef = useRef(true);
	useEffect(() => {
		if (!open) firstOpenRef.current = false;
	}, [open]);
	const fadeIn = linkedDirectly && firstOpenRef.current;

	// Reuse the route's own loading skeleton as the font-loading gate too —
	// see `useFontsReady`. The data-loading and font-loading phases then read
	// as one continuous skeleton, and the real hero/table only ever mounts (and
	// starts its own staged `rise-in`/`fade-in`, below) once every custom font
	// is actually ready to paint with, instead of racing it.
	if (!fontsReady) return <CollectionSkeleton />;

	// The statement writing itself in *is* the load (see `CollectionHero`);
	// everything else follows it in once it's done.
	const revealMs = heroDurationMs(data.length, artistName);

	const emptyMessage =
		data.length === 0
			? "Nothing here yet."
			: search.trim()
				? `No records match “${search}”.`
				: "No records match those filters.";

	// What both layouts share: the floating search pill, the bottom bar (the
	// filters, then the "…" menu), and the record panel. Each layout below is only the page
	// around them. Delays are inline `style`, not a Tailwind arbitrary
	// `[animation-delay:…]` class — `.rise-in`/`.fade-in` are plain unlayered
	// CSS (not `@layer utilities`), so they'd always beat a layered Tailwind
	// utility regardless of class order; inline style always wins instead.
	const chrome = (
		<>
			<h1 className="sr-only">Records — Charlie Gleason's vinyl collection</h1>
			{/* No header: the big statement is the page's opening. The home
			    link, search and the theme toggle live in one small floating pill
			    in the corner instead, so they're always within reach without a
			    bar across the page. Opaque rather than backdrop-blurred — it sits
			    over the table for the whole scroll, and a blur under it would be
			    recomposited every scroll frame. */}
			<div
				className="floating-controls rise-in"
				style={{ animationDelay: `${revealMs}ms` }}
			>
				<Link to="/" className="block shrink-0" title="Records">
					<img
						src={HERO_EMOJI}
						alt="Records home"
						width={28}
						height={28}
						className="size-7"
					/>
				</Link>
				<Input
					ref={searchRef}
					aria-keyshortcuts="/"
					value={search}
					onChange={(e) => setSearch(e.target.value)}
					placeholder="Search records…"
					aria-label="Search records"
					className="h-8 w-36 rounded-full border-0 bg-transparent shadow-none sm:w-56"
				/>
				<ThemeToggle className="size-8 rounded-full border-0" />
			</div>

			<div
				className="rise-in"
				data-wall-filters
				style={{ animationDelay: `${revealMs}ms` }}
			>
				<div data-wall-chrome>
					<FilterStrip
						records={data}
						countRecords={searched}
						filters={filters}
						settings={filterSettings}
						onChange={setFilters}
					/>
					<ViewMenu layout={layout} artist={artist} />
				</div>
			</div>

			<Sheet
				open={open}
				onOpenChange={(next) => {
					// Replace, not push: opening pushed one entry, so closing collapses it
					// away rather than leaving a stale "back reopens the drawer" entry.
					if (!next) openRecord(null, { replace: true });
				}}
			>
				<SheetContent
					// A floating card in the top right, inset from the window's edges
					// and only as tall as it needs to be (full screen on phones) —
					// see `.record-sheet` in styles.css.
					// On the table, it runs the window's full height instead.
					className={cn(
						"record-sheet p-0 focus-visible:shadow-none sm:top-6 sm:right-6 sm:overflow-hidden sm:rounded-2xl sm:border lg:top-16 lg:right-16",
						wallMode
							? "sm:bottom-auto sm:h-auto sm:max-h-[calc(100dvh-3rem)] lg:max-h-[calc(100dvh-8rem)]"
							: "sm:bottom-6 sm:h-auto lg:bottom-16",
					)}
					enterAnimation={enterAnimation}
					data-enter={fadeIn ? "fade" : undefined}
					// Start keyboard focus on the close button rather than the
					// first control in the panel (the previous-record arrow).
					// Opened from the keyboard, focus starts on the close button
					// (its ring shows where you are); opened with the mouse, on the
					// panel itself, so no ring shows unasked. Tab goes on from either.
					onOpenAutoFocus={(e) => {
						e.preventDefault();
						if (!(e.target instanceof HTMLElement)) return;
						const close = e.target.querySelector<HTMLElement>(
							'[data-slot="sheet-close"]',
						);
						if (usingKeyboard.current && close) close.focus();
						else e.target.focus();
					}}
					// On the wall, a press beside the panel may be a drag (panning
					// the zoomed-in wall), so the wall decides: a click on the empty
					// wall still closes it (`onClose`).
					onPointerDownOutside={
						wallMode ? (e) => e.preventDefault() : undefined
					}
				>
					{shown && (
						<>
							<RecordPager
								index={shown.index}
								total={filtered.length}
								paging={wallMode ? "horizontal" : "vertical"}
								onPrev={() => pageBy(-1)}
								onNext={() => pageBy(1)}
							/>
							<RecordPanel
								key={shown.record.id}
								record={shown.record}
								slugs={paths.slugsOf(shown.record.id)}
								layout={layout}
								paging={wallMode ? "horizontal" : "vertical"}
								onPrev={() => pageBy(-1)}
								onNext={() => pageBy(1)}
								// Still the record's while the panel slides shut.
								edition={edition.id === shown.record.id ? edition.index : 0}
								onEdition={(index) =>
									setEdition({ id: shown.record.id, index })
								}
							/>
						</>
					)}
				</SheetContent>
			</Sheet>
		</>
	);

	const hasRecords = filtered.length > 0;

	// The wall and the table are separate pages around the same chrome, which
	// stays mounted (and its entrance played) across a switch between them —
	// `/` and `/table` share this one `CollectionView`, so `layout` flips live.
	const page = wallMode ? (
		<Fragment key="wall">
			{hasRecords ? (
				<>
					{/* The hero — with the stats sentence under it — sits in the
					    middle of the wall at load (see styles.css). */}
					{!search.trim() && (
						<div
							data-wall-chrome
							data-wall-hero
							// The stats sentence follows the statement in.
							style={{ "--hero-ms": `${revealMs}ms` } as CSSProperties}
						>
							<CollectionHero count={data.length} artist={artistName} />
							<CollectionStatsSentence
								records={data}
								artist={artistName}
								intro
							/>
							<WallPlaque records={data} />
						</div>
					)}
					<Suspense fallback={null}>
						<WallGrid
							records={filtered}
							onOpen={openRecord}
							onClose={closeRecord}
							focusedRecordId={selected?.id ?? null}
						/>
					</Suspense>
				</>
			) : (
				<p className="wall-empty">{emptyMessage}</p>
			)}
		</Fragment>
	) : (
		// Staged reveal on first paint: hero copy, then the table, then the
		// chrome — see the `rise-in`/`fade-in` utilities in styles.css. Each is
		// a CSS `animation ... both`, so it only ever plays once per mount (a
		// search keystroke re-rendering this component doesn't retrigger it)
		// and holds `opacity: 0` for its own delay rather than flashing in at
		// full opacity before its turn.
		<Fragment key="table">
			{!search.trim() && (
				<CollectionHero count={data.length} artist={artistName} />
			)}

			<div
				className="fade-in min-h-[70vh]"
				style={{ animationDelay: `${revealMs + 150}ms` }}
				// `animation-fill-mode: both` holds the finished keyframe for
				// good, which keeps this wrapper a stacking context — and the
				// open record's row couldn't then rise above the panel's
				// dimming overlay (see `.collection-table`). Drop it once done.
				onAnimationEnd={(e) => {
					e.currentTarget.style.animation = "none";
				}}
			>
				{hasRecords ? (
					<CollectionTable
						records={filtered}
						sort={sort}
						onSort={setSort}
						onOpen={openRecord}
						focusedRecordId={selected?.id ?? null}
					/>
				) : (
					<p className="text-muted-foreground">{emptyMessage}</p>
				)}
			</div>

			{/* The wall's cursor here too (mouse only — it waits for one). */}
			<WallCursor record={null} page />

			<footer className="mt-16 border-t border-border pt-32 text-xs text-muted-foreground">
				<div>
					<CollectionStatsSentence records={data} artist={artistName} />
				</div>
				<div className="mt-24 flex flex-wrap items-end justify-between gap-4">
					<div>
						<p className="kicker-muted mb-2">The collection</p>A corner of{" "}
						<a
							href="https://charliegleason.com"
							className="text-brand-strong underline decoration-brand-strong/60 underline-offset-4 hover:text-foreground"
						>
							charliegleason.com
						</a>{" "}
						· set in Fraunces.
					</div>
					<button
						type="button"
						onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
						className="font-mono text-muted-foreground text-xs underline-offset-4 hover:text-foreground hover:underline"
					>
						Back to top ↑
					</button>
				</div>
			</footer>
		</Fragment>
	);

	return (
		<div
			// The table's page starts below the search pill and ends above the
			// bottom bar, so neither covers it.
			className={wallMode ? "w-full" : "w-full px-4 pt-24 pb-28 sm:px-6"}
			// On the wall with records, the page is the surface it's dragged
			// across (see `[data-wall-surface]` in styles.css).
			data-wall-surface={wallMode && hasRecords ? "" : undefined}
			// Until the wall's scene is up, the page shows only the spinner (see
			// `[data-wall-page]` in styles.css). With nothing to draw, there's no
			// scene to wait for.
			data-wall-page={wallMode && hasRecords ? "" : undefined}
		>
			{wallMode && hasRecords && <WallLoading />}
			{chrome}
			{page}
		</div>
	);
}
