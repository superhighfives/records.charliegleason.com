import { SignedIn } from "@clerk/clerk-react";
import { useHotkeys } from "@tanstack/react-hotkeys";
import { Link } from "@tanstack/react-router";
import {
	BadgeCheck,
	Check,
	ChevronDown,
	ChevronLeft,
	ChevronRight,
	ChevronUp,
	Copy,
	ExternalLink,
	Link2,
	SquarePen,
} from "lucide-react";
import {
	type CSSProperties,
	type ReactNode,
	useEffect,
	useRef,
	useState,
} from "react";

import { FadeImage, preloadImage } from "#/components/fade-image";
import { NotesContent } from "#/components/notes-content";
import { SleevePlaceholder } from "#/components/sleeve-placeholder";
import { Button } from "#/components/ui/button";
import { ImageZoom } from "#/components/ui/image-zoom";
import { SheetDescription, SheetTitle } from "#/components/ui/sheet";
import { VinylDisc } from "#/components/vinyl-disc";
import type { Record } from "#/db/schema";
import { parseColorPalette } from "#/lib/color-palette";
import { DEFAULT_COLOR_NAME } from "#/lib/colors";
import { displayCoverKey, photoUrl } from "#/lib/cover";
import { loadCoverColors } from "#/lib/cover-colors";
import type { PublicRecord } from "#/lib/records";
import {
	type RecordSlugs,
	recordHref,
	recordPermalink,
} from "#/lib/records-path";
import { sleeveEdgeClipPath } from "#/lib/sleeve-edge";
import { cn } from "#/lib/utils";
import { effectiveValue, formatMoney, parseValueBreakdown } from "#/lib/value";

/**
 * What the panel renders. Public callers pass a {@link PublicRecord} (no
 * capture photo, no valuation); the admin drawer passes a full row and sets
 * `admin` to surface the private valuation fields, which are optional here so
 * both shapes fit.
 */
export type PanelRecord = Omit<
	PublicRecord,
	| "copies"
	| "editions"
	| "colorName"
	| "colorTextureImageKey"
	| "colorTextureStatus"
	| "colorPalette"
	| "colorTranslucent"
> &
	// `copies` (physical copies owned) and `editions` (the published ones besides
	// this, which the panel switches between) are derived on the public list; the
	// admin drawer passes a raw row without them, so they're optional here.
	Partial<Pick<PublicRecord, "copies"> & { editions: PanelEdition[] }> &
	// The color chip's joined name/texture/palette (see `listPublicRecords`) —
	// likewise optional, since the admin drawer passes a raw `records` row with
	// only `colorId`.
	Partial<
		Pick<
			PublicRecord,
			| "colorName"
			| "colorTextureImageKey"
			| "colorTextureStatus"
			| "colorPalette"
			| "colorTranslucent"
		>
	> &
	Partial<
		Pick<
			Record,
			| "manualValue"
			| "discogsValue"
			| "discogsValueCurrency"
			| "discogsValueJson"
			| "discogsValueFetchedAt"
		>
	>;

/** One copy of a record the panel can show: the record or one of its editions. */
export type PanelEdition = Omit<PanelRecord, "copies" | "editions">;

/** A headline fact rendered as a bordered card (the OpenRouter-style stat grid). */
function Stat({ label, children }: { label: string; children: ReactNode }) {
	return (
		<div className="border border-border p-3">
			<p className="font-mono text-[10px] uppercase tracking-wide text-muted-foreground">
				{label}
			</p>
			<p className="mt-0.5 font-medium tabular-nums">{children ?? "—"}</p>
		</div>
	);
}

/** A label/value line in the Specifications list. */
function Spec({ label, children }: { label: string; children: ReactNode }) {
	return (
		<div className="flex items-baseline justify-between gap-4 py-2 text-sm">
			<dt className="shrink-0 text-muted-foreground">{label}</dt>
			<dd className="min-w-0 text-right">{children ?? "—"}</dd>
		</div>
	);
}

function dash(value: string | number | null | undefined): ReactNode {
	if (value == null || value === "") return "—";
	return value;
}

/**
 * Admin-only valuation block: the headline value (confirmed manual figure if the
 * collector entered one, else the Discogs guess), both underlying numbers, and
 * the per-condition Discogs breakdown when we have it.
 */
function AdminValuation({ record }: { record: PanelRecord }) {
	const currency = record.discogsValueCurrency ?? "USD";
	const effective = effectiveValue(record);
	const confirmed = record.manualValue != null;
	const breakdown = parseValueBreakdown(record.discogsValueJson);

	if (effective == null && record.discogsValue == null) {
		return (
			<div>
				<h3 className="mb-1 text-sm font-semibold">Valuation</h3>
				<p className="text-sm text-muted-foreground">
					No value yet — fetch it from Discogs or enter one manually on the
					record page.
				</p>
			</div>
		);
	}

	return (
		<div>
			<h3 className="mb-1 text-sm font-semibold">Valuation</h3>
			<p className="text-2xl font-semibold tabular-nums">
				{formatMoney(effective, currency)}
				<span className="ml-2 align-middle text-xs font-normal text-muted-foreground">
					{confirmed ? "confirmed" : "estimated"}
				</span>
			</p>
			<dl className="mt-2 divide-y divide-border">
				<Spec label="Manual value">
					{record.manualValue != null
						? formatMoney(record.manualValue, currency)
						: "—"}
				</Spec>
				<Spec label="Discogs guess">
					{record.discogsValue != null
						? formatMoney(record.discogsValue, currency)
						: "—"}
				</Spec>
			</dl>
			{breakdown.length > 0 && (
				<div className="mt-2 rounded-md border border-border p-2">
					<p className="mb-1 text-xs text-muted-foreground">
						Discogs price by condition
					</p>
					<ul className="grid grid-cols-2 gap-x-4 gap-y-0.5 text-xs">
						{breakdown.map(({ grade, price }) => (
							<li key={grade} className="flex justify-between gap-2">
								<span className="truncate text-muted-foreground">{grade}</span>
								<span className="tabular-nums">
									{formatMoney(price, currency)}
								</span>
							</li>
						))}
					</ul>
				</div>
			)}
		</div>
	);
}

/**
 * The panel's header artwork: the square cover with its per-record sleeve edge
 * (see {@link sleeveEdgeClipPath}), falling back to a placeholder. Tapping it
 * opens a lightbox of the full cover. Positioning is supplied by the caller via
 * `className` so it can overhang the header edge.
 */
function CoverZoom({
	coverKey,
	seed,
	className,
	onOpenChange,
	onReveal,
}: {
	coverKey: string | null;
	/** Seeds the sleeve edge — the record id, matching its grid tile. */
	seed: number;
	className?: string;
	/**
	 * Notified when the lightbox opens/closes so the panel can gate its arrow-key
	 * pager — otherwise an arrow press while the lightbox is open pages to another
	 * record (which remounts the panel) instead of doing nothing.
	 */
	onOpenChange?: (open: boolean) => void;
	/** Fires once the thumbnail has faded in — see {@link FadeImage}'s `onReady`. */
	onReveal?: () => void;
}) {
	// 500, not some smaller width tuned to this `w-44` (176px) rotated
	// thumbnail: it's the width the table's row and the wall's texture loader
	// request too (and the photo route's ready-made size), so this request is
	// a browser cache *hit* off the row or tile that opened it rather than a
	// fresh resize — the whole reason `instant` (below) has anything to show
	// instantly.
	const thumbSrc = coverKey ? photoUrl(coverKey, 500) : null;
	const zoomSrc = coverKey ? photoUrl(coverKey, 1600) : null;
	if (!thumbSrc || !zoomSrc) {
		return (
			<div className={className}>
				<SleevePlaceholder />
			</div>
		);
	}
	return (
		<ImageZoom
			src={zoomSrc}
			alt="cover"
			// `drop-shadow` on the wrapper, not the image: the image's clip-path
			// would cut a box-shadow off, but a parent filter follows the clipped
			// outline.
			className={cn("drop-shadow-xl", className)}
			onOpenChange={onOpenChange}
		>
			<FadeImage
				src={thumbSrc}
				alt=""
				onReady={onReveal}
				// The grid tile this panel opened from has almost certainly already
				// loaded this cover — fading it in here just replays a "reveal" for
				// an image that's already sitting in cache, which reads as an
				// unwanted flicker/reload rather than a real load-in.
				instant
				className="size-full rotate-3 object-cover"
				style={{ clipPath: sleeveEdgeClipPath(seed) }}
			/>
		</ImageZoom>
	);
}

/** "7\" Single" — what tells one edition from another at a glance. */
function editionLabel(edition: PanelEdition): string {
	return [edition.size, edition.format].filter(Boolean).join(" ") || "Edition";
}

/**
 * A record with more than one edition — the same album as a 7" and a 12",
 * say, each in its own sleeve — lists them as small covers to pick between,
 * the one showing ringed.
 */
function EditionPicker({
	editions,
	index,
	onPick,
}: {
	editions: PanelEdition[];
	index: number;
	onPick: (index: number) => void;
}) {
	return (
		<div className="space-y-1">
			<p className="font-mono text-[10px] uppercase tracking-wide text-muted-foreground">
				Editions
			</p>
			<div className="flex gap-1.5">
				{editions.map((edition, i) => {
					const cover = displayCoverKey(edition);
					return (
						<button
							key={edition.id}
							type="button"
							onClick={() => onPick(i)}
							aria-pressed={i === index}
							aria-label={`Edition ${i + 1} of ${editions.length}: ${editionLabel(edition)}`}
							title={editionLabel(edition)}
							className={cn(
								"size-7 overflow-hidden rounded-sm opacity-60 ring-offset-2 ring-offset-background transition-[opacity,box-shadow] hover:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
								i === index && "opacity-100 ring-1 ring-foreground/70",
							)}
						>
							{cover ? (
								<img
									src={photoUrl(cover, 500)}
									alt=""
									className="size-full object-cover"
								/>
							) : (
								<SleevePlaceholder />
							)}
						</button>
					);
				})}
			</div>
		</div>
	);
}

/**
 * The other editions' sleeves, stacked behind the header's cover and
 * peeking out above it, the nearest two showing. Each brings its edition to
 * the front when clicked. Every edition has a sleeve here, the one showing
 * tucked exactly under the cover, so picking one glides the sleeves between
 * places — the picked one under the cover, the last one back out — rather
 * than popping them in and out.
 */
function EditionStack({
	editions,
	index,
	onPick,
}: {
	editions: PanelEdition[];
	index: number;
	onPick: (index: number) => void;
}) {
	// Each edition's place: 0 under the cover, then the ones after it,
	// wrapping round, nearest first.
	const depthOf = (i: number) =>
		(i - index + editions.length) % editions.length;
	return (
		<>
			{editions
				.map((edition, i) => ({ edition, i, depth: depthOf(i) }))
				// Furthest first, so nearer sleeves paint over them.
				.sort((a, b) => b.depth - a.depth)
				.map(({ edition, i, depth }) => {
					const cover = displayCoverKey(edition);
					const hidden = depth === 0 || depth > 2;
					return (
						<button
							key={edition.id}
							type="button"
							onClick={() => onPick(i)}
							aria-label={`Show edition ${i + 1}: ${editionLabel(edition)}`}
							aria-hidden={hidden || undefined}
							tabIndex={hidden ? -1 : undefined}
							data-depth={Math.min(depth, 3)}
							className="edition-sleeve absolute inset-0 drop-shadow-lg"
						>
							{cover ? (
								<img
									src={photoUrl(cover, 500)}
									alt=""
									className="size-full object-cover"
									style={{ clipPath: sleeveEdgeClipPath(edition.id) }}
								/>
							) : (
								<SleevePlaceholder />
							)}
						</button>
					);
				})}
		</>
	);
}

/**
 * Paging through the collection, top left across from the close button —
 * fixed in place, so it doesn't move with the panel's height from one record
 * to the next. On a translucent pill of the panel's own colour, so it reads
 * over any cover's backdrop. A sibling of the panel, not part of it: the
 * panel remounts on every page, which would swap these buttons out from
 * under the pointer and drop their hover.
 */
export function RecordPager({
	index,
	total,
	onPrev,
	onNext,
	paging,
}: {
	index: number;
	total: number;
	onPrev: () => void;
	onNext: () => void;
	/** See `RecordPanel`. */
	paging?: "horizontal" | "vertical";
}) {
	// A page lights its arrow for a moment, so the arrow keys show on the
	// buttons too. A filter change that moves the index doesn't.
	const [lit, setLit] = useState<"prev" | "next" | null>(null);
	const last = useRef({ index, total });
	useEffect(() => {
		const was = last.current;
		last.current = { index, total };
		if (total !== was.total || Math.abs(index - was.index) !== 1) {
			setLit(null);
			return;
		}
		setLit(index > was.index ? "next" : "prev");
		const t = setTimeout(() => setLit(null), 300);
		return () => clearTimeout(t);
	}, [index, total]);

	const button =
		"size-7 rounded-full data-[lit]:scale-90 data-[lit]:bg-foreground/25";
	return (
		<div className="absolute top-2.5 left-3 z-20 flex items-center rounded-full bg-background/60 p-0.5 pr-3 backdrop-blur-sm">
			<Button
				type="button"
				variant="ghost"
				className={button}
				data-lit={lit === "prev" ? "" : undefined}
				disabled={index <= 0}
				onClick={onPrev}
				aria-label="Previous record"
			>
				{paging === "vertical" ? <ChevronUp /> : <ChevronLeft />}
			</Button>
			<Button
				type="button"
				variant="ghost"
				className={button}
				data-lit={lit === "next" ? "" : undefined}
				disabled={index >= total - 1}
				onClick={onNext}
				aria-label="Next record"
			>
				{paging === "vertical" ? <ChevronDown /> : <ChevronRight />}
			</Button>
			<span className="ml-1.5 font-mono text-xs text-foreground/80 tabular-nums">
				{index + 1} / {total}
			</span>
		</div>
	);
}

/**
 * The record detail drawer body — a title header with the cover floating at its
 * right edge, a grid of headline facts, a specifications list, notes, and
 * arrow keys that page through the current (filtered) collection. Rendered
 * inside a `<SheetContent>`, next to a `RecordPager`.
 */
export function RecordPanel({
	record,
	onPrev,
	onNext,
	paging,
	edition: editionProp,
	onEdition,
	admin = false,
	slugs,
	layout = "wall",
}: {
	record: PanelRecord;
	onPrev: () => void;
	onNext: () => void;
	/**
	 * How the collection behind the panel runs: its arrows point that way,
	 * and every arrow key pages (up/left back, down/right on). Unset (the
	 * admin drawer), only left/right page, so up/down still scroll the panel.
	 */
	paging?: "horizontal" | "vertical";
	/**
	 * Which of the record's editions is showing — its own copy (0) first —
	 * when the caller tracks it, so it can ease the panel between editions
	 * as it does between records (see `useRecordPanelSwap`). Otherwise the
	 * panel keeps it, starting afresh on every record.
	 */
	edition?: number;
	onEdition?: (index: number) => void;
	/** Admin drawer: surface the private valuation + pinned-release status. */
	admin?: boolean;
	/**
	 * The record's public path, and the layout it's open in: the copied link
	 * is its canonical `/<artist>/<title>`, and the artist's name links to
	 * their page. Unset (the admin drawer), the link is the id-led permalink
	 * and the name is plain text.
	 */
	slugs?: RecordSlugs;
	layout?: "wall" | "table";
}) {
	// Which value was last copied, so the right button shows its confirmation tick.
	// Resets on its own; the panel is keyed by record id at the call site, so paging
	// to another record remounts this component with a fresh state.
	const [copied, setCopied] = useState<"catno" | "link" | null>(null);

	// Everything about the copy in hand (its cover, vinyl, size, pressing)
	// follows the edition picked; the link stays the record's own.
	const editions: PanelEdition[] = [record, ...(record.editions ?? [])];
	const [ownEdition, setOwnEdition] = useState(0);
	const editionIndex = editionProp ?? ownEdition;
	const edition = editions[editionIndex] ?? record;
	// Whether the edition has changed since the panel opened on this record,
	// so its cover fades in — but not on the panel's own first open.
	const [openedOn] = useState(editionIndex);
	const [swapped, setSwapped] = useState(false);
	if (!swapped && editionIndex !== openedOn) setSwapped(true);
	const pickEdition = (i: number) => {
		if (i === editionIndex) return;
		setOwnEdition(i);
		onEdition?.(i);
	};
	// The other editions' covers, ready before they're picked.
	const editionCovers = editions
		.map((e) => displayCoverKey(e))
		.filter((key) => key != null)
		.join(" ");
	useEffect(() => {
		for (const key of editionCovers.split(" ").filter(Boolean))
			preloadImage(photoUrl(key, 500));
	}, [editionCovers]);

	// Echoes the collection grid's title treatment (see RecordTile) — same
	// `.title-palette` gradient, same default-chip fallback to the site accent.
	const isDefaultColor = edition.colorName === DEFAULT_COLOR_NAME;
	const palette = isDefaultColor
		? null
		: parseColorPalette(edition.colorPalette);
	const paletteFrom = palette?.colors[0];
	const paletteTo = palette?.colors[1] ?? palette?.colors[0];

	// The cover lightbox opens its own dialog on top of the panel. While it's open
	// the arrow-key pager must stand down — otherwise an arrow press pages to
	// another record (remounting the panel) instead of being handled by the dialog.
	const [zoomOpen, setZoomOpen] = useState(false);

	// Sequences the header artwork's entrance: the disc stays hidden (`opacity-0`)
	// until `CoverZoom`'s `onReveal` fires — which happens as soon as the cover
	// *starts* fading in, not once it finishes — so `vinyl-peek--static`'s slide-out
	// carries a matching CSS `transition-delay` (see styles.css) to hold off until
	// the cover's own fade has actually completed. Without that delay the two
	// animations race and the disc ends up sliding out mid-fade instead of after.
	const [coverReady, setCoverReady] = useState(false);

	const copy = async (
		text: string | null | undefined,
		key: "catno" | "link",
	) => {
		if (!text) return;
		try {
			await navigator.clipboard.writeText(text);
			setCopied(key);
		} catch {
			// Clipboard denied (insecure context / permissions) — nothing to do.
		}
	};

	// A shareable, absolute deep link to this record's page (the canonical
	// `/<artist>/<title>` path). Built at click time so it works off any host.
	const copyLink = () =>
		copy(
			`${window.location.origin}${slugs ? recordHref(slugs) : recordPermalink(record)}`,
			"link",
		);

	// Prefer the specific release when we have one, otherwise fall back to the
	// master (the album as a work). Public records carry at least one of the two
	// (some releases have no master group on Discogs at all), so there is
	// normally a target either way.
	const discogsId = edition.discogsId ?? edition.masterId;
	const discogsHref = edition.discogsId
		? (edition.discogsUrl ??
			`https://www.discogs.com/release/${edition.discogsId}`)
		: edition.masterId
			? `https://www.discogs.com/master/${edition.masterId}`
			: (edition.discogsUrl ?? null);

	// Clear the "copied" tick after a moment. Driven by an effect so the timer is
	// cancelled on unmount (paging remounts the panel), avoiding a state update on
	// an unmounted component.
	useEffect(() => {
		if (!copied) return;
		const t = setTimeout(() => setCopied(null), 1500);
		return () => clearTimeout(t);
	}, [copied]);

	// Admin drawer falls back to the raw capture so an in-progress record still
	// shows an image; the public panel shows only an approved photo (else nothing).
	const cover = displayCoverKey(edition, { includeCapture: admin });
	// The header's backdrop: a soft mesh of the cover's key colours, sampled
	// from the thumbnail it already shows (so it's a cache hit).
	const [meshColors, setMeshColors] = useState<string[] | null>(null);
	useEffect(() => {
		setMeshColors(null);
		if (!cover) return;
		let cancelled = false;
		loadCoverColors(photoUrl(cover, 500)).then((colors) => {
			if (!cancelled) setMeshColors(colors);
		});
		return () => {
			cancelled = true;
		};
	}, [cover]);

	const added = edition.createdAt
		? edition.createdAt.toLocaleDateString(undefined, {
				year: "numeric",
				month: "short",
				day: "numeric",
			})
		: null;

	// Arrow keys page through the collection (Escape is handled by the Sheet).
	// useHotkeys matches the *bare* arrows only, so modified combos — notably
	// Cmd/Alt+Arrow for browser back/forward — pass straight through instead of
	// being hijacked. `ignoreInputs` (on by default for single keys) also skips
	// events from text fields, so caret movement in the notes editor is safe.
	useHotkeys(
		[
			{ hotkey: "ArrowLeft", callback: onPrev },
			{ hotkey: "ArrowRight", callback: onNext },
			...(paging
				? [
						{ hotkey: "ArrowUp" as const, callback: onPrev },
						{ hotkey: "ArrowDown" as const, callback: onNext },
					]
				: []),
		],
		{ enabled: !zoomOpen },
	);

	// The header is a square cover hero with the title copy pinned to its bottom
	// edge. It sticks with a negative `top` so the empty top of the square scrolls
	// away and only the bottom band — the title and thumbnail — stays fixed. That offset
	// is (title height − hero height); both depend on layout (panel width, title
	// length), so it's measured here and kept current with a ResizeObserver rather
	// than hard-coded.
	const scrollRef = useRef<HTMLDivElement>(null);
	const headerRef = useRef<HTMLDivElement>(null);
	const barRef = useRef<HTMLDivElement>(null);
	useEffect(() => {
		const el = scrollRef.current;
		const header = headerRef.current;
		const bar = barRef.current;
		if (!el || !header || !bar) return;
		// Distance the header travels before it pins (the empty top of the square).
		let collapse = 1;
		let raf = 0;
		// `--hero` runs 0 (at the top) → 1 (once pinned); the backdrop reads it to
		// fade out as the hero collapses, so the pinned band is just the title and
		// thumbnail. Written straight onto the node, so scrolling never re-renders.
		const paint = () => {
			raf = 0;
			el.style.setProperty(
				"--hero",
				String(Math.min(1, Math.max(0, el.scrollTop / collapse))),
			);
		};
		const measure = () => {
			// Clamp to ≤ 0: if the title band is taller than the square (a long title
			// in the narrow column left by the cover gutter on a full-width sheet), a
			// positive `top` would push the header *down* instead of pinning it — there
			// is simply no empty top to collapse, so it sticks flush at 0.
			const top = Math.min(
				0,
				Math.round(bar.offsetHeight - header.offsetHeight),
			);
			header.style.top = `${top}px`;
			collapse = Math.max(1, -top);
			paint();
		};
		const onScroll = () => {
			if (!raf) raf = requestAnimationFrame(paint);
		};
		measure();
		const ro = new ResizeObserver(measure);
		ro.observe(el);
		ro.observe(bar);
		el.addEventListener("scroll", onScroll, { passive: true });
		return () => {
			ro.disconnect();
			el.removeEventListener("scroll", onScroll);
			if (raf) cancelAnimationFrame(raf);
		};
	}, []);

	return (
		<>
			{/* Admin-only jump to the full editor. Clerk's `SignedIn` renders nothing
			    for signed-out visitors, so this never shows on the public site. `pr-12`
			    keeps the row clear of the Sheet's top-right close button. */}
			<SignedIn>
				<div className="flex items-center gap-2 border-b border-border bg-brand/5 px-6 py-4 pr-12 pl-40">
					<span className="font-mono text-[10px] font-semibold uppercase tracking-wide text-brand-strong">
						Admin
					</span>
					<Link
						to="/admin/records/$id"
						params={{ id: String(record.id) }}
						className="inline-flex items-center gap-1.5 text-xs font-medium text-brand-strong hover:text-foreground"
					>
						<SquarePen className="size-3.5" />
						Edit record
					</Link>
				</div>
			</SignedIn>
			{/* The panel scrolls in one column. The header is a square cover hero: the
			    cover heavily faded as a backdrop, the title copy at
			    its bottom edge, and the cover thumbnail floating over that edge. It sticks with a
			    negative `top` (set in the effect above) so the empty top scrolls away
			    and only the bottom band — title and thumbnail — stays pinned while the
			    specs and notes scroll beneath. `bg-background` hides that content
			    behind the band, and the backdrop fades out via `--hero` as it
			    collapses, leaving just the title and thumbnail once pinned. */}
			<div
				ref={scrollRef}
				// Paging between records, the text and cover marked
				// `data-panel-slide` fade and slide in (record-panel-swap.ts).
				// `overflow-x-hidden`: so a slide never flashes a scrollbar.
				data-panel-body=""
				className="relative min-h-0 flex-1 overflow-x-hidden overflow-y-auto"
			>
				<div
					ref={headerRef}
					data-panel-header=""
					className="sticky z-10 flex aspect-[3/2] flex-col justify-end bg-background"
				>
					{meshColors && (
						<div
							aria-hidden
							// Blends from the last record's when paging (record-panel-swap.ts).
							data-panel-mesh=""
							className="pointer-events-none absolute inset-0 -z-10 mask-b-from-25% mask-b-to-100%"
							// Fades out as `--hero` pins, leaving just the title band.
							style={{
								...meshStyle(meshColors),
								opacity: "calc(0.6 * (1 - var(--hero, 0)))",
							}}
						/>
					)}
					<div
						ref={barRef}
						data-panel-slide=""
						className="relative min-w-0 p-6 pr-52 before:content-[''] before:h-px before:w-full before:absolute before:bottom-0 before:left-0 before:bg-muted before:opacity-[calc(var(--hero,0))]"
					>
						<SheetTitle className="min-w-0 font-serif text-lg leading-tight text-pretty">
							<span
								className={cn(
									paletteFrom
										? "title-palette bg-clip-text text-transparent"
										: isDefaultColor && "text-brand-strong",
								)}
								style={
									paletteFrom
										? ({
												"--pal-a": paletteFrom,
												"--pal-b": paletteTo,
											} as CSSProperties)
										: undefined
								}
							>
								{record.title}
							</span>{" "}
							<button
								type="button"
								onClick={copyLink}
								aria-label="Copy link to this record"
								className="ml-0.5 inline-flex -translate-y-px items-center rounded-full p-0.5 align-middle text-muted-foreground transition-colors hover:text-foreground"
							>
								{copied === "link" ? (
									<Check className="size-3.5" />
								) : (
									<Link2 className="size-3.5" />
								)}
							</button>
						</SheetTitle>
						<SheetDescription
							data-edition-fade=""
							className="font-serif text-pretty"
						>
							{slugs ? (
								<Link
									{...(layout === "table"
										? { to: "/table/$artist", params: { artist: slugs.artist } }
										: { to: "/$artist", params: { artist: slugs.artist } })}
									className="underline decoration-current/30 underline-offset-4 transition-colors hover:text-foreground hover:decoration-current"
								>
									{record.artist}
								</Link>
							) : (
								record.artist
							)}
							{edition.year ? ` · ${edition.year}` : ""}
						</SheetDescription>
						{admin && record.discogsId && (
							<span className="mt-1 inline-flex items-center gap-1 rounded-full bg-brand/15 px-2 py-0.5 text-xs font-medium text-brand-strong">
								<BadgeCheck className="size-3.5" />
								Release pinned
							</span>
						)}
						{(discogsHref || editions.length > 1) && (
							<div className="mt-3 flex flex-wrap gap-x-6 gap-y-2">
								{discogsHref && (
									<div data-edition-fade="" className="space-y-0.5">
										<p className="font-mono text-[10px] uppercase tracking-wide text-muted-foreground">
											Discogs
										</p>
										<a
											href={discogsHref}
											target="_blank"
											rel="noreferrer"
											className="inline-flex items-center gap-1.5 text-sm font-medium tabular-nums hover:text-brand"
										>
											{discogsId ? `#${discogsId}` : "View on Discogs"}
											<ExternalLink className="size-3 text-muted-foreground" />
										</a>
									</div>
								)}
								{editions.length > 1 && (
									<EditionPicker
										editions={editions}
										index={editionIndex}
										onPick={pickEdition}
									/>
								)}
							</div>
						)}
					</div>
					{/* No `group` here (unlike the grid tile) — the detail view's disc stays
					    at rest until the cover's revealed, then holds its peek (no hover
					    slide-out). */}
					<div
						data-panel-slide=""
						// Between editions the cover cross-fades itself (below), so
						// the panel's fade leaves it be.
						data-panel-cover=""
						className="absolute right-8 -bottom-8 z-10 aspect-square w-44"
					>
						{editions.length > 1 && (
							<EditionStack
								editions={editions}
								index={editionIndex}
								onPick={pickEdition}
							/>
						)}
						<VinylDisc
							// `.vinyl-disc`'s rest position sits directly behind the cover, but
							// while the cover is still loading its `FadeImage` is transparent
							// (opacity-0 pre-reveal), so the disc would show straight through —
							// hence the explicit `opacity-0` here rather than relying on the
							// cover to obscure it. Once `coverReady` fires the disc snaps
							// visible (still hidden behind the now fully-faded-in cover) and
							// `vinyl-peek--static` (in place of the grid's hover-only peek —
							// this static thumbnail has no hover) slides it out to a small
							// permanent peek, delayed to start only once the cover's own fade
							// has finished — see styles.css. Inset a bit (twMerge overrides the
							// base `inset-0`): the thumbnail is rotated and clipped to a slightly
							// worn sleeve edge, so a full-bleed disc reads as overflowing past the visible artwork
							// rather than peeking from behind it. The extra `scale` in
							// `.vinyl-peek--static` below shrinks the disc a bit further still —
							// the static peek's fixed translate distance (tuned to clear the
							// cover's own rotation overhang, not just this inset) otherwise still
							// carried a full-size disc past the cover's edge on some records.
							className={cn(
								"inset-[12%] opacity-0",
								coverReady && "opacity-100 vinyl-peek--static",
							)}
							colorName={edition.colorName}
							textureImageKey={edition.colorTextureImageKey}
							textureStatus={edition.colorTextureStatus}
							translucent={edition.colorTranslucent}
							size={edition.size}
							discCount={edition.discCount}
						/>
						<CoverZoom
							key={edition.id}
							coverKey={cover}
							seed={edition.id}
							onOpenChange={setZoomOpen}
							onReveal={() => setCoverReady(true)}
							// A picked edition's cover fades in over the last one's
							// sleeve, which waits under it before gliding back out.
							className={cn("relative size-full", swapped && "edition-in")}
						/>
					</div>
				</div>

				{edition.notes && (
					<div
						data-panel-slide-items=""
						className="relative overflow-hidden border-t border-brand bg-gradient-to-br from-brand/10 via-brand/[0.04] to-transparent p-4"
					>
						<h3 className="mb-2 font-mono text-[10px] font-semibold uppercase tracking-wide text-brand-strong">
							Notes
						</h3>
						<NotesContent className="font-notes leading-relaxed text-pretty text-foreground/90">
							{edition.notes}
						</NotesContent>
					</div>
				)}

				<div data-panel-slide-items="" className="p-6 space-y-6 border-t">
					<div className="grid grid-cols-3 gap-2">
						<Stat label="Year">{dash(edition.year)}</Stat>
						<Stat label="Format">{dash(edition.format)}</Stat>
						<Stat label="Size">{dash(edition.size)}</Stat>
					</div>

					<div>
						<dl className="divide-y divide-border">
							<Spec label="Genre">{dash(edition.genre)}</Spec>
							<Spec label="Label">{dash(edition.label)}</Spec>
							<Spec label="Added">{dash(added)}</Spec>
							{edition.catno && (
								<Spec label="Cat No.">
									<button
										type="button"
										onClick={() => copy(edition.catno, "catno")}
										className="inline-flex items-center gap-1.5 text-sm font-medium hover:text-brand"
									>
										{edition.catno}
										{copied === "catno" ? (
											<Check className="size-3" />
										) : (
											<Copy className="size-3 text-muted-foreground" />
										)}
									</button>
								</Spec>
							)}
							{/* Copies the Editions picker can't show (not published yet). */}
							{record.copies != null && record.copies > editions.length && (
								<Spec label="Copies">{record.copies} copies</Spec>
							)}
							{record.pitchforkScore != null && (
								<Spec label="Pitchfork">
									{record.pitchforkUrl ? (
										<a
											href={record.pitchforkUrl}
											target="_blank"
											rel="noreferrer"
											className="font-semibold tabular-nums text-brand hover:text-brand-strong"
										>
											{record.pitchforkScore}
										</a>
									) : (
										<span className="font-semibold tabular-nums text-brand">
											{record.pitchforkScore}
										</span>
									)}
								</Spec>
							)}
						</dl>
					</div>

					{admin && <AdminValuation record={record} />}
				</div>
			</div>
		</>
	);
}

/** Where each colour of the header's mesh glows from (x% y%). */
const MESH_SPOTS = ["18% 22%", "82% 18%", "78% 80%", "22% 82%"];

/**
 * A key colour, lifted to at least `--mesh-floor` lightness (keeping its hue
 * and chroma). In light mode a dark cover's navies and blacks, laid over
 * white, came out as a muddy grey; lifted, they read as a tint of the same
 * colour. Dark mode's floor is 0, so colours pass through as sampled.
 */
function meshTint(color: string): string {
	return `oklch(from ${color} max(l, var(--mesh-floor, 0)) c h)`;
}

/** The header backdrop: a radial glow per key colour, over the first. */
function meshStyle(colors: string[]): CSSProperties {
	const glows = MESH_SPOTS.map(
		(at, i) =>
			`radial-gradient(at ${at}, ${meshTint(colors[i % colors.length])} 0, transparent 65%)`,
	);
	return {
		backgroundColor: meshTint(colors[0]),
		backgroundImage: glows.join(", "),
	};
}
