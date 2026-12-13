import { useEffect, useRef, useState } from "react";
import type { AvatarDef } from "../lib/avatars";

interface Props {
  avatar: AvatarDef;
  size?: number;
  /** Tourne sur lui-même, comme sur un plateau. */
  spin?: boolean;
  /** Angle fixe (radians) quand il ne tourne pas. */
  angle?: number;
  label?: string;
}

const OUTLINE = "#120a14";

/** Assombrit ou éclaircit une couleur hexadécimale. */
function shade(hex: string, amount: number) {
  const n = parseInt(hex.slice(1), 16);
  const c = (v: number) => Math.max(0, Math.min(255, Math.round(v + amount * 255)));
  return `#${[(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => c(v).toString(16).padStart(2, "0")).join("")}`;
}

/**
 * Buste illustré qui tourne sur lui-même (faux 3D) : le visage glisse avec l'angle,
 * le dos laisse voir les cheveux. Trait épais, aplats, liseré lumineux.
 */
export function Avatar3D({ avatar, size = 120, spin = false, angle = 0.35, label }: Props) {
  const [theta, setTheta] = useState(angle);
  const frame = useRef(0);

  useEffect(() => {
    const reduce = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (!spin || reduce) { setTheta(angle); return; }
    let last = performance.now();
    let value = angle;
    const tick = (now: number) => {
      value += ((now - last) / 1000) * 0.9;
      last = now;
      setTheta(value);
      frame.current = requestAnimationFrame(tick);
    };
    frame.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame.current);
  }, [spin, angle]);

  const s = Math.sin(theta);
  const c = Math.cos(theta);
  const front = c > -0.15;
  const dx = s * 20;
  const headRx = 36 + Math.abs(s) * 2;
  const bodyScale = 0.82 + 0.18 * Math.abs(c);
  const { skin, hairColor, cloth, rim } = avatar;
  const id = `av-${avatar.id}`;

  const hairBack = () => {
    switch (avatar.hair) {
      case "afro": return <circle cx={100} cy={80} r={52} fill={hairColor} stroke={OUTLINE} strokeWidth={4} />;
      case "long": return <path d="M58 82 Q56 150 70 168 L130 168 Q144 150 142 82 Z" fill={hairColor} stroke={OUTLINE} strokeWidth={4} />;
      case "tresses": return <path d="M60 84 Q58 160 66 176 L134 176 Q142 160 140 84 Z" fill={hairColor} stroke={OUTLINE} strokeWidth={4} />;
      case "locks": return <path d="M60 80 Q56 140 64 158 L136 158 Q144 140 140 80 Z" fill={hairColor} stroke={OUTLINE} strokeWidth={4} />;
      case "chignon": return <circle cx={100 - dx * 0.6} cy={42} r={17} fill={hairColor} stroke={OUTLINE} strokeWidth={4} />;
      default: return null;
    }
  };

  const hairTop = () => {
    switch (avatar.hair) {
      case "rase": return <path d={`M${64} 80 Q100 ${36} ${136} 80 Q120 60 100 58 Q80 60 64 80 Z`} fill={hairColor} opacity={0.85} />;
      case "court": return <path d="M62 82 Q60 40 100 40 Q140 40 138 82 Q128 62 100 60 Q74 62 62 82 Z" fill={hairColor} stroke={OUTLINE} strokeWidth={4} />;
      case "boucles": return <g fill={hairColor} stroke={OUTLINE} strokeWidth={3}>{[66, 80, 94, 108, 122, 134].map((x, i) => <circle key={x} cx={x} cy={i % 2 ? 50 : 58} r={12} />)}</g>;
      case "afro": return null;
      default: return <path d="M62 84 Q60 40 100 40 Q140 40 138 84 Q124 58 100 58 Q76 58 62 84 Z" fill={hairColor} stroke={OUTLINE} strokeWidth={4} />;
    }
  };

  return (
    <div className={`avatar3d${spin ? " is-spinning" : ""}`} style={{ width: size, height: size * 1.2 }}>
      <svg viewBox="0 0 200 240" role="img" aria-label={label ?? `Avatar ${avatar.name}`} width="100%" height="100%">
        <defs>
          <radialGradient id={`${id}-glow`} cx="50%" cy="45%" r="55%">
            <stop offset="0%" stopColor={rim} stopOpacity={0.45} />
            <stop offset="100%" stopColor={rim} stopOpacity={0} />
          </radialGradient>
          <linearGradient id={`${id}-cloth`} x1={s > 0 ? "0" : "1"} y1="0" x2={s > 0 ? "1" : "0"} y2="1">
            <stop offset="0%" stopColor={shade(cloth, 0.12)} />
            <stop offset="100%" stopColor={shade(cloth, -0.12)} />
          </linearGradient>
          <linearGradient id={`${id}-skin`} x1={s > 0 ? "0" : "1"} y1="0" x2={s > 0 ? "1" : "0"} y2="0">
            <stop offset="0%" stopColor={shade(skin, 0.08)} />
            <stop offset="100%" stopColor={shade(skin, -0.1)} />
          </linearGradient>
        </defs>
        <ellipse cx={100} cy={225} rx={60} ry={8} fill="#000" opacity={0.25} />
        <circle cx={100} cy={110} r={96} fill={`url(#${id}-glow)`} />

        {/* buste */}
        <g transform={`translate(100 0) scale(${bodyScale} 1) translate(-100 0)`}>
          <path d="M30 230 Q32 168 72 156 L128 156 Q168 168 170 230 Z" fill={`url(#${id}-cloth)`} stroke={OUTLINE} strokeWidth={5} />
          {avatar.outfit === "veste" && <path d={`M${100 + dx * 0.3} 160 L${84 + dx * 0.3} 230 M${100 + dx * 0.3} 160 L${116 + dx * 0.3} 230`} stroke={shade(cloth, -0.25)} strokeWidth={5} />}
          {avatar.outfit === "capuche" && <path d="M64 160 Q100 186 136 160" fill="none" stroke={shade(cloth, -0.2)} strokeWidth={9} strokeLinecap="round" />}
          {avatar.outfit === "col" && <path d={`M${86 + dx * 0.3} 157 L${100 + dx * 0.3} 176 L${114 + dx * 0.3} 157`} fill={`url(#${id}-skin)`} stroke={OUTLINE} strokeWidth={4} />}
          <path d="M30 230 Q32 168 72 156" fill="none" stroke={rim} strokeWidth={3} opacity={s < 0 ? 0.9 : 0.35} />
          <path d="M170 230 Q168 168 128 156" fill="none" stroke={rim} strokeWidth={3} opacity={s > 0 ? 0.9 : 0.35} />
        </g>

        {/* cou */}
        <rect x={88 + dx * 0.15} y={124} width={24} height={36} rx={8} fill={`url(#${id}-skin)`} stroke={OUTLINE} strokeWidth={4} />
        {avatar.accessory === "chaine" && front && <path d={`M${84 + dx * 0.3} 160 Q${100 + dx * 0.4} 182 ${116 + dx * 0.3} 160`} fill="none" stroke="#e8c26a" strokeWidth={3} />}

        {hairBack()}
        {/* tête */}
        <ellipse cx={100} cy={92} rx={headRx} ry={46} fill={`url(#${id}-skin)`} stroke={OUTLINE} strokeWidth={5} />
        <path d={`M${100 + (s > 0 ? headRx : -headRx) * 0.92} 74 Q${100 + (s > 0 ? headRx : -headRx) * 1.02} 96 ${100 + (s > 0 ? headRx : -headRx) * 0.86} 116`} fill="none" stroke={rim} strokeWidth={3} opacity={0.8} />

        {front ? (
          <g opacity={Math.min(1, (c + 0.15) * 3)}>
            {/* oreilles */}
            {Math.abs(s) < 0.9 && <ellipse cx={100 - headRx + 2 + dx * 0.2} cy={96} rx={6} ry={10} fill={skin} stroke={OUTLINE} strokeWidth={3} />}
            {Math.abs(s) < 0.9 && <ellipse cx={100 + headRx - 2 + dx * 0.2} cy={96} rx={6} ry={10} fill={skin} stroke={OUTLINE} strokeWidth={3} />}
            {avatar.accessory === "boucles" && <circle cx={100 + headRx - 2 + dx * 0.2} cy={110} r={4} fill="#e8c26a" />}
            {avatar.accessory === "boucles" && <circle cx={100 - headRx + 2 + dx * 0.2} cy={110} r={4} fill="#e8c26a" />}
            {/* yeux, sourcils, nez, bouche */}
            <g transform={`translate(${dx} 0) scale(${0.7 + 0.3 * c} 1)`} style={{ transformOrigin: "100px 92px" }}>
              <path d="M78 80 Q86 75 94 80 M106 80 Q114 75 122 80" stroke={OUTLINE} strokeWidth={4} fill="none" strokeLinecap="round" />
              <ellipse cx={86} cy={90} rx={5} ry={4} fill={OUTLINE} />
              <ellipse cx={114} cy={90} rx={5} ry={4} fill={OUTLINE} />
              <circle cx={88} cy={89} r={1.4} fill="#fff" />
              <circle cx={116} cy={89} r={1.4} fill="#fff" />
              <path d="M100 96 Q97 106 102 108" stroke={shade(skin, -0.25)} strokeWidth={3} fill="none" strokeLinecap="round" />
              <path d="M88 118 Q100 124 112 117" stroke={OUTLINE} strokeWidth={4} fill="none" strokeLinecap="round" />
              {avatar.accessory === "lunettes" && (
                <g fill="rgb(20 10 22 / .55)" stroke={OUTLINE} strokeWidth={3}>
                  <rect x={74} y={82} width={22} height={15} rx={6} />
                  <rect x={104} y={82} width={22} height={15} rx={6} />
                  <path d="M96 88 L104 88" />
                </g>
              )}
            </g>
          </g>
        ) : (
          <ellipse cx={100} cy={86} rx={headRx - 2} ry={42} fill={hairColor} opacity={avatar.hair === "rase" ? 0.6 : 1} />
        )}

        {hairTop()}
        {avatar.accessory === "casquette" && (
          <g stroke={OUTLINE} strokeWidth={4}>
            <path d="M62 66 Q100 26 138 66 Z" fill={rim} />
            {front && <path d={`M${100 + dx} 64 Q${124 + dx * 1.6} 62 ${140 + dx * 1.8} 70`} fill="none" strokeWidth={6} />}
          </g>
        )}
      </svg>
    </div>
  );
}
