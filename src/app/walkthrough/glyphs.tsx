"use client";
/** The things that travel in the walkthrough's pictures, each drawn around 0,0, and a way to send one along a path. */
import { useSyncExternalStore } from "react";
import { INK } from "./svg";

export type GlyphName = "ring" | "words" | "page" | "text" | "miss" | "alarm" | "ask" | "chair" | "dot";

export function Glyph({ what, color = INK, size = 1 }: { what: GlyphName; color?: string; size?: number }) {
  const line = { fill: "none", stroke: color, strokeWidth: 1.7, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
  return (
    <g transform={size === 1 ? undefined : `scale(${size})`}>
      {what === "dot" && <circle r={5} fill={color} />}
      {what === "ring" && (
        // A phone handset.
        <g>
          <circle r={12} fill="#fff" stroke={color} strokeWidth={1.7} />
          <path d="M-4.6,-5.4 l2.2,-0.8 l1.6,3.4 l-1.6,1.4 c0.8,1.8 2,3 3.8,3.8 l1.4,-1.6 l3.4,1.6 l-0.8,2.2 c-1,1.2 -2.4,1.2 -4,0.6 c-3,-1.2 -5.4,-3.6 -6.6,-6.6 c-0.6,-1.6 -0.6,-3 0.6,-4 z" fill={color} />
        </g>
      )}
      {what === "words" && (
        // Lines of a transcript.
        <g>
          <rect x={-12} y={-10} width={24} height={20} rx={2} fill="#fff" stroke={color} strokeWidth={1.7} />
          <path d="M-7,-4.5 h14 M-7,0 h10 M-7,4.5 h13" {...line} />
        </g>
      )}
      {what === "page" && (
        <g>
          <path d="M-9,-12 h12 l6,6 v18 h-18 z" fill="#fff" stroke={color} strokeWidth={1.7} strokeLinejoin="round" />
          <path d="M3,-12 v6 h6 M-5,-2 h10 M-5,2.5 h10 M-5,7 h6" {...line} strokeWidth={1.3} />
        </g>
      )}
      {what === "text" && <path d="M-12,-9 h24 v14 h-13 l-5,5 v-5 h-6 z" fill="#fff" stroke={color} strokeWidth={1.7} strokeLinejoin="round" />}
      {what === "miss" && <path d="M-6,-6 L6,6 M6,-6 L-6,6" stroke={color} strokeWidth={3} strokeLinecap="round" />}
      {what === "alarm" && (
        <g>
          <circle r={10} fill="#fff" stroke={color} strokeWidth={2.2} />
          <path d="M0,-5.5 V0 L4,2.6" {...line} strokeWidth={2.2} />
        </g>
      )}
      {what === "ask" && (
        <g>
          <circle r={12} fill={color} />
          <text y={5.5} textAnchor="middle" fontSize={16} fontWeight={700} fill="#fff">
            ?
          </text>
        </g>
      )}
      {what === "chair" && (
        // A wheelchair, side on.
        <g>
          <circle cx={0} cy={0} r={22} fill="#fff" />
          <path d="M-9,-12 h4 v13 h13 l2,9 h4 M-5,-4 h11" {...line} strokeWidth={2} />
          <circle cx={-2} cy={6} r={7.5} {...line} strokeWidth={2} />
          <circle cx={9} cy={12} r={2.4} fill={color} />
        </g>
      )}
    </g>
  );
}

const QUERY = "(prefers-reduced-motion: reduce)";
/** True when the reader has asked for less motion. The server assumes not. */
export function useStill(): boolean {
  return useSyncExternalStore(
    (cb) => {
      const m = window.matchMedia(QUERY);
      m.addEventListener("change", cb);
      return () => m.removeEventListener("change", cb);
    },
    () => window.matchMedia(QUERY).matches,
    () => false,
  );
}

/**
 * Something that travels along `d` once in every `cycle` seconds, between
 * `from` and `to`, and is out of sight the rest of the time. Several of these
 * with the same cycle tell a short story that repeats.
 */
export function Traveller({ d, what, color, from, to, cycle, back = false, hold = 0, label }: { d: string; what: GlyphName; color?: string; from: number; to: number; cycle: number; back?: boolean; /** Seconds to stay visible after arriving. */ hold?: number; label?: string }) {
  const still = useStill();
  if (still) return null;
  const t = (s: number) => Math.min(1, Math.max(0, s / cycle)).toFixed(4);
  const [a, b] = back ? [1, 0] : [0, 1];
  const e = 0.001 * cycle;
  return (
    <g opacity={0} aria-hidden>
      <Glyph what={what} color={color} />
      {label && (
        <text y={-17} textAnchor="middle" fontSize={11.5} fontWeight={600} fill={color ?? INK} stroke="#fff" strokeWidth={4} paintOrder="stroke">
          {label}
        </text>
      )}
      <animateMotion path={d} dur={`${cycle}s`} repeatCount="indefinite" calcMode="linear" keyPoints={`${a};${a};${b};${b}`} keyTimes={`0;${t(from + e)};${t(to)};1`} />
      <animate attributeName="opacity" dur={`${cycle}s`} repeatCount="indefinite" calcMode="discrete" values="0;1;0" keyTimes={`0;${t(from + e)};${t(to + hold)}`} />
    </g>
  );
}
