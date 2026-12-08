/**
 * The Open Graph cards (1200×630), drawn by satori (see `render.ts`): the
 * site's own look — black, Fraunces in white and the brand's yellow, Geist
 * Mono for the small labels, covers on the wall. Pure markup over plain data
 * (covers arrive as data URIs), so it renders the same on the Worker and in a
 * local preview.
 *
 * Satori's layout is flexbox only: every element with more than one child is
 * `display: flex`, and running text that mixes styles is laid out word by
 * word so it can wrap.
 */

import type { CSSProperties, ReactNode } from "react";

export const OG_WIDTH = 1200;
export const OG_HEIGHT = 630;

/** Font family names, as registered with satori in `render.ts`. */
export const SERIF = "Fraunces";
export const SANS = "DM Sans";
export const MONO = "Geist Mono";

const BG = "#050505";
const FOREGROUND = "#f5f5f5";
const MUTED = "#a3a3a3";
const BORDER = "#262626";
/** `--accent-yellow-strong` on dark. */
const YELLOW = "#facc15";
/** `--text-gradient-end`: the yellow, 35% of the way to the foreground. */
const YELLOW_END = "#f7da6b";
const DOMAIN = "records.charliegleason.com";

const yellowText: CSSProperties = {
	backgroundImage: `linear-gradient(to bottom, ${YELLOW}, ${YELLOW_END})`,
	backgroundClip: "text",
	color: "transparent",
};

function Frame({ children }: { children: ReactNode }) {
	return (
		<div
			style={{
				width: OG_WIDTH,
				height: OG_HEIGHT,
				display: "flex",
				position: "relative",
				overflow: "hidden",
				backgroundColor: BG,
				// The wall's light falls from the middle (see wall-scene.tsx).
				backgroundImage:
					"radial-gradient(ellipse 70% 80% at 50% 45%, #1c1c1c 0%, #0d0d0d 55%, #050505 100%)",
				color: FOREGROUND,
				fontFamily: SANS,
			}}
		>
			{children}
		</div>
	);
}

/** The home pill's 🎵 and the domain, in the card's corner. */
function Signature({
	badge,
	style,
}: {
	badge: string | null;
	style?: CSSProperties;
}) {
	return (
		<div
			style={{
				display: "flex",
				alignItems: "center",
				gap: 14,
				position: "absolute",
				...style,
			}}
		>
			{badge && <img src={badge} width={34} height={34} alt="" />}
			<span
				style={{
					fontFamily: MONO,
					fontSize: 20,
					letterSpacing: 0.5,
					color: MUTED,
				}}
			>
				{DOMAIN}
			</span>
		</div>
	);
}

/** A sleeve: the cover photo, or the site's placeholder when there's none. */
function Sleeve({
	src,
	size,
	style,
}: {
	src: string | null;
	size: number;
	style?: CSSProperties;
}) {
	const box: CSSProperties = {
		width: size,
		height: size,
		borderRadius: 4,
		boxShadow: "0 30px 60px rgba(0,0,0,0.55), 0 8px 18px rgba(0,0,0,0.45)",
		...style,
	};
	return src ? (
		<img src={src} width={size} height={size} alt="" style={box} />
	) : (
		<div
			style={{
				...box,
				display: "flex",
				backgroundImage: "linear-gradient(135deg, #2a2a2a, #161616)",
				border: `1px solid ${BORDER}`,
			}}
		/>
	);
}

/** The record peeking out of its sleeve, in its vinyl's colour. */
function Disc({
	size,
	colors,
	label,
	style,
}: {
	size: number;
	/** The vinyl's palette (light → dark), or black. */
	colors: string[] | null;
	label: string | null;
	style?: CSSProperties;
}) {
	const [light, dark] =
		colors && colors.length > 0
			? [colors[0], colors[colors.length - 1]]
			: ["#2b2b2b", "#0a0a0a"];
	const labelSize = size * 0.34;
	return (
		<div
			style={{
				width: size,
				height: size,
				borderRadius: size / 2,
				display: "flex",
				alignItems: "center",
				justifyContent: "center",
				backgroundImage: `radial-gradient(circle at 35% 30%, ${light} 0%, ${dark} 70%)`,
				boxShadow: "0 24px 50px rgba(0,0,0,0.6)",
				...style,
			}}
		>
			{/* Grooves: a few faint rings between the label and the edge. */}
			{[0.92, 0.8, 0.68, 0.56].map((r) => (
				<div
					key={r}
					style={{
						position: "absolute",
						width: size * r,
						height: size * r,
						borderRadius: (size * r) / 2,
						border: "1px solid rgba(255,255,255,0.07)",
					}}
				/>
			))}
			{label ? (
				<img
					src={label}
					width={labelSize}
					height={labelSize}
					alt=""
					style={{ borderRadius: labelSize / 2 }}
				/>
			) : (
				<div
					style={{
						width: labelSize,
						height: labelSize,
						borderRadius: labelSize / 2,
						backgroundColor: YELLOW,
					}}
				/>
			)}
			<div
				style={{
					position: "absolute",
					width: size * 0.03,
					height: size * 0.03,
					borderRadius: size,
					backgroundColor: BG,
				}}
			/>
		</div>
	);
}

/** A title sized down as it gets longer, so it always fits its column. */
function titleSize(title: string): number {
	const n = title.length;
	if (n <= 14) return 84;
	if (n <= 24) return 72;
	if (n <= 40) return 60;
	if (n <= 60) return 50;
	return 42;
}

/** Shorten an over-long title at a word, with an ellipsis. */
function clip(text: string, max: number): string {
	if (text.length <= max) return text;
	const cut = text.slice(0, max - 1);
	const space = cut.lastIndexOf(" ");
	return `${(space > max * 0.6 ? cut.slice(0, space) : cut).trimEnd()}…`;
}

export interface Fact {
	label: string;
	value: string;
}

export interface RecordCardProps {
	title: string;
	artist: string;
	year: number | null;
	/** Up to three headline facts — year, format, size — as on the panel. */
	facts: Fact[];
	cover: string | null;
	/** The vinyl's palette, light → dark (see `ColorPalette`). */
	vinyl: string[] | null;
	badge: string | null;
}

/** A record: its sleeve and disc on the left, the panel's header on the right. */
export function RecordCard({
	title,
	artist,
	year,
	facts,
	cover,
	vinyl,
	badge,
}: RecordCardProps) {
	const shown = clip(title, 80);
	const size = titleSize(shown);
	return (
		<Frame>
			<Disc
				size={400}
				colors={vinyl}
				label={cover}
				style={{ position: "absolute", left: 250, top: 115 }}
			/>
			<Sleeve
				src={cover}
				size={420}
				style={{
					position: "absolute",
					left: 70,
					top: 105,
					transform: "rotate(-2deg)",
				}}
			/>
			<div
				style={{
					position: "absolute",
					left: 700,
					top: 0,
					right: 70,
					bottom: 0,
					display: "flex",
					flexDirection: "column",
					justifyContent: "center",
				}}
			>
				<div
					style={{
						display: "flex",
						fontFamily: SERIF,
						fontWeight: 600,
						fontSize: size,
						lineHeight: 1.05,
						letterSpacing: -size * 0.02,
						paddingBottom: size * 0.12,
						...yellowText,
					}}
				>
					{shown}
				</div>
				<div
					style={{
						display: "flex",
						marginTop: 14,
						fontFamily: SERIF,
						fontWeight: 500,
						fontSize: 34,
						color: MUTED,
					}}
				>
					{clip(year ? `${artist} · ${year}` : artist, 40)}
				</div>
				{facts.length > 0 && (
					<div style={{ display: "flex", gap: 12, marginTop: 44 }}>
						{facts.map((fact) => (
							<div
								key={fact.label}
								style={{
									display: "flex",
									flexDirection: "column",
									flexGrow: 1,
									padding: "16px 18px",
									borderRadius: 10,
									border: `1px solid ${BORDER}`,
									backgroundColor: "rgba(10,10,10,0.6)",
								}}
							>
								<span
									style={{
										fontFamily: MONO,
										fontSize: 14,
										letterSpacing: 1,
										color: MUTED,
									}}
								>
									{fact.label.toUpperCase()}
								</span>
								<span
									style={{
										marginTop: 6,
										fontSize: 26,
										fontWeight: 500,
										color: FOREGROUND,
									}}
								>
									{fact.value}
								</span>
							</div>
						))}
					</div>
				)}
			</div>
			<Signature badge={badge} style={{ right: 70, bottom: 44 }} />
		</Frame>
	);
}

/**
 * Words for a sentence in the hero's style: the framing in yellow italic,
 * the rest upright in white.
 */
export interface Phrase {
	text: string;
	accent: boolean;
}

function Statement({
	phrases,
	fontSize,
	style,
}: {
	phrases: Phrase[];
	fontSize: number;
	style?: CSSProperties;
}) {
	const words = phrases.flatMap((p) =>
		p.text.split(" ").map((text) => ({ text, accent: p.accent })),
	);
	return (
		<div
			style={{
				display: "flex",
				flexWrap: "wrap",
				justifyContent: "center",
				columnGap: fontSize * 0.26,
				fontFamily: SERIF,
				fontWeight: 500,
				fontSize,
				lineHeight: 1.12,
				letterSpacing: -fontSize * 0.02,
				...style,
			}}
		>
			{words.map((word, i) => (
				<span
					// biome-ignore lint/suspicious/noArrayIndexKey: fixed word order
					key={i}
					style={
						word.accent
							? { fontStyle: "italic", color: YELLOW }
							: { color: FOREGROUND }
					}
				>
					{word.text}
				</span>
			))}
		</div>
	);
}

/** A strip of covers along an edge, cut by the frame, as on the wall. */
function CoverStrip({
	covers,
	top,
	offset,
}: {
	covers: string[];
	top: number;
	offset: number;
}) {
	const size = 200;
	const gap = 46;
	return (
		<div
			style={{
				position: "absolute",
				top,
				left: offset,
				display: "flex",
				gap,
			}}
		>
			{covers.map((src, i) => (
				<Sleeve
					// biome-ignore lint/suspicious/noArrayIndexKey: covers can repeat
					key={i}
					src={src}
					size={size}
					style={{
						transform: `rotate(${((i * 7) % 5) - 2}deg)`,
						opacity: 0.9,
					}}
				/>
			))}
		</div>
	);
}

export interface CollectionCardProps {
	/** The hero's statement (see `heroWords`). */
	statement: Phrase[];
	/** Covers for the strips along the top and bottom edges. */
	covers: string[];
	badge: string | null;
}

/** The collection: the homepage's hero, between strips of the wall. */
export function CollectionCard({
	statement,
	covers,
	badge,
}: CollectionCardProps) {
	const half = Math.ceil(covers.length / 2);
	return (
		<Frame>
			<CoverStrip covers={covers.slice(0, half)} top={-128} offset={-40} />
			<CoverStrip covers={covers.slice(half)} top={548} offset={-140} />
			{/* Fade the strips into the dark, as the wall recedes. */}
			<div
				style={{
					position: "absolute",
					left: 0,
					top: 0,
					width: OG_WIDTH,
					height: OG_HEIGHT,
					display: "flex",
					backgroundImage: `linear-gradient(to bottom, rgba(5,5,5,0.1) 0%, rgba(5,5,5,0.7) 16%, rgba(5,5,5,0) 34%, rgba(5,5,5,0) 66%, rgba(5,5,5,0.7) 84%, rgba(5,5,5,0.1) 100%)`,
				}}
			/>
			<div
				style={{
					position: "absolute",
					left: 0,
					top: 0,
					width: OG_WIDTH,
					height: OG_HEIGHT,
					display: "flex",
					flexDirection: "column",
					alignItems: "center",
					justifyContent: "center",
					padding: "0 90px",
				}}
			>
				<Statement phrases={statement} fontSize={62} />
				<Signature
					badge={badge}
					style={{ position: "relative", marginTop: 40 }}
				/>
			</div>
		</Frame>
	);
}

export interface ArtistCardProps {
	artist: string;
	/** "Nine records, from 1997 to 2014." */
	summary: string;
	covers: string[];
	badge: string | null;
}

/** An artist: their sleeves fanned out on the left, their name on the right. */
export function ArtistCard({
	artist,
	summary,
	covers,
	badge,
}: ArtistCardProps) {
	const fan = covers.slice(0, 4);
	const size = fan.length > 1 ? 360 : 420;
	const name = clip(artist, 60);
	const nameSize = titleSize(name);
	return (
		<Frame>
			{fan.length === 0 ? (
				<Sleeve
					src={null}
					size={size}
					style={{ position: "absolute", left: 90, top: 105 }}
				/>
			) : (
				fan
					.map((src, i) => (
						<Sleeve
							// biome-ignore lint/suspicious/noArrayIndexKey: fan order is fixed
							key={i}
							src={src}
							size={size}
							style={{
								position: "absolute",
								left: 80 + i * 70,
								top: (OG_HEIGHT - size) / 2 + (i % 2 ? 14 : -10),
								transform: `rotate(${[-4, 3, -1, 5][i]}deg)`,
							}}
						/>
					))
					// The first cover on top.
					.reverse()
			)}
			<div
				style={{
					position: "absolute",
					left: fan.length > 1 ? 720 : 610,
					top: 0,
					right: 70,
					bottom: 0,
					display: "flex",
					flexDirection: "column",
					justifyContent: "center",
				}}
			>
				<div
					style={{
						display: "flex",
						fontFamily: SERIF,
						fontWeight: 600,
						fontSize: nameSize,
						lineHeight: 1.05,
						letterSpacing: -nameSize * 0.02,
						paddingBottom: nameSize * 0.12,
						...yellowText,
					}}
				>
					{name}
				</div>
				<div
					style={{
						display: "flex",
						marginTop: 16,
						fontFamily: SERIF,
						fontStyle: "italic",
						fontWeight: 500,
						fontSize: 32,
						lineHeight: 1.25,
						color: MUTED,
					}}
				>
					{summary}
				</div>
			</div>
			<Signature badge={badge} style={{ right: 70, bottom: 44 }} />
		</Frame>
	);
}
