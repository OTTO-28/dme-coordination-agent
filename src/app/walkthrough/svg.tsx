/** Drawing pieces for the walkthrough's diagrams. Same colour rules as the rest of the app (globals.css). */
import type { ReactNode } from "react";

export const INK = "var(--color-ink)";
export const INK2 = "var(--color-ink-2)";
export const INK3 = "var(--color-ink-3)";
export const RULE = "var(--color-rule)";
export const LINK = "var(--color-link)";
export const OK = "var(--color-ok)";
export const BAD = "var(--color-bad)";
export const MODEL = "var(--color-model)";
export const HUMAN = "var(--color-human)";

export type Kind = "ink" | "plain" | "model" | "sim" | "human";

const BOX: Record<Kind, { fill: string; stroke: string; dash?: string; title: string; text: string }> = {
  ink: { fill: INK, stroke: INK, title: "#fff", text: "#d6d9de" },
  plain: { fill: "#fff", stroke: INK, title: INK, text: INK2 },
  model: { fill: "#fdf5ea", stroke: MODEL, title: MODEL, text: INK2 },
  sim: { fill: "#fff", stroke: INK3, dash: "5 4", title: INK, text: INK2 },
  human: { fill: "#fff", stroke: HUMAN, title: HUMAN, text: INK2 },
};

export function Canvas({ w, h, label, children, min = 940 }: { w: number; h: number; label: string; children: ReactNode; min?: number }) {
  return (
    <div className="overflow-x-auto">
      <svg viewBox={`0 0 ${w} ${h}`} role="img" aria-label={label} style={{ minWidth: min }} className="block w-full select-none">
        <defs>
          {[
            ["ink", INK],
            ["grey", INK3],
            ["model", MODEL],
            ["ok", OK],
            ["bad", BAD],
            ["link", LINK],
          ].map(([id, c]) => (
            <marker key={id} id={`head-${id}`} viewBox="0 0 8 8" refX="7" refY="4" markerUnits="userSpaceOnUse" markerWidth="10" markerHeight="10" orient="auto-start-reverse">
              <path d="M0,0.5 L7.5,4 L0,7.5 z" fill={c} />
            </marker>
          ))}
        </defs>
        {children}
      </svg>
    </div>
  );
}

export function Text({ x, y, lines, size = 12, fill = INK2, weight = 400, anchor = "start", mono = false, gap = 1.35 }: { x: number; y: number; lines: string | string[]; size?: number; fill?: string; weight?: number; anchor?: "start" | "middle" | "end"; mono?: boolean; gap?: number }) {
  return (
    <text x={x} y={y} fontSize={size} fill={fill} fontWeight={weight} textAnchor={anchor} fontFamily={mono ? "var(--font-plex-mono)" : undefined} style={{ whiteSpace: "pre" }}>
      {(Array.isArray(lines) ? lines : [lines]).map((l, i) => (
        <tspan key={i} x={x} dy={i ? size * gap : 0}>
          {l || " "}
        </tspan>
      ))}
    </text>
  );
}

export function Box({ x, y, w, h, title, lines = [], kind = "plain", faded = false }: { x: number; y: number; w: number; h: number; title: string; lines?: string[]; kind?: Kind; faded?: boolean }) {
  const s = BOX[kind];
  return (
    <g opacity={faded ? 0.25 : 1}>
      <rect x={x} y={y} width={w} height={h} rx={3} fill={s.fill} stroke={s.stroke} strokeWidth={1.5} strokeDasharray={s.dash} />
      <Text x={x + 14} y={y + 24} lines={title} size={14.5} weight={600} fill={s.title} />
      <Text x={x + 14} y={y + 44} lines={lines} size={12} fill={s.text} />
    </g>
  );
}

export type Tone = "ink" | "grey" | "model" | "ok" | "bad" | "link";
const STROKE: Record<Tone, string> = { ink: INK, grey: INK3, model: MODEL, ok: OK, bad: BAD, link: LINK };

export function Arrow({ d, tone = "ink", both = false, dash, width = 1.5 }: { d: string; tone?: Tone; both?: boolean; dash?: string; width?: number }) {
  return <path d={d} fill="none" stroke={STROKE[tone]} strokeWidth={width} strokeDasharray={dash} markerEnd={`url(#head-${tone})`} markerStart={both ? `url(#head-${tone})` : undefined} />;
}
