/** Falling snow for the nearest positioned parent. The numbers are fixed, so server and browser agree. */
export function Snowfall({ count, className = "" }: { count: number; className?: string }) {
  return (
    <div className={`snowfall ${className}`} aria-hidden="true">
      {Array.from({ length: count }, (_, i) => {
        const size = 3 + ((i * 7) % 5);
        const time = 8 + ((i * 5) % 9);
        return (
          <span
            key={i}
            style={{
              left: `${(i * 61.8 + 4) % 100}%`,
              animationDuration: `${time}s`,
              animationDelay: `-${(i * 3.7) % time}s`,
              ["--size" as string]: `${size}px`,
              ["--sway" as string]: `${i % 2 ? 18 : -18}px`,
              opacity: 0.55 + (i % 4) * 0.13,
            }}
          />
        );
      })}
    </div>
  );
}

const EDGE = "#cdd3ec";

/** A bear's head with a woolly hat, drawn around 90,50. */
function Head({ hat, pom }: { hat: string; pom: string }) {
  return (
    <>
      <g fill="#fff" stroke={EDGE} strokeWidth="1.6">
        <circle cx="65" cy="37" r="9" />
        <circle cx="115" cy="37" r="9" />
        <ellipse cx="90" cy="52" rx="29" ry="25" />
      </g>
      <circle cx="64" cy="38" r="4.5" fill="#f7c6d3" />
      <circle cx="116" cy="38" r="4.5" fill="#f7c6d3" />
      <path d="M67 34C70 12 82 7 90 7s20 5 23 27Z" fill={hat} />
      <rect x="63" y="28" width="54" height="10" rx="5" fill="#fff" stroke={EDGE} strokeWidth="1.2" />
      <circle cx="90" cy="7" r="6.5" fill={pom} />
      <g className="bear-eyes" fill="#1a1740">
        <circle cx="79" cy="50" r="3.2" />
        <circle cx="101" cy="50" r="3.2" />
      </g>
      <circle cx="71" cy="58" r="4.5" fill="#f9a8bd" opacity="0.75" />
      <circle cx="109" cy="58" r="4.5" fill="#f9a8bd" opacity="0.75" />
      <ellipse cx="90" cy="60" rx="11" ry="8.5" fill="#eef1fb" />
      <ellipse cx="90" cy="56.5" rx="4.2" ry="3" fill="#1a1740" />
      <path d="M90 59.500v2.500m-4.5 1c1.5 2 3.5 2 4.5-.500 1 2.5 3 2.5 4.5.5" fill="none" stroke="#1a1740" strokeWidth="1.6" strokeLinecap="round" />
    </>
  );
}

function Arm({ d }: { d: string }) {
  return (
    <>
      <path d={d} fill="none" stroke={EDGE} strokeWidth="16.6" strokeLinecap="round" />
      <path d={d} fill="none" stroke="#fff" strokeWidth="13.6" strokeLinecap="round" />
    </>
  );
}

/** Sits in the snow, waves, and holds the new year's number. */
function WavingBear({ year }: { year: string }) {
  return (
    <svg viewBox="-12 -2 166 134" className="bear-big">
      <g className="bear-wave">
        <Arm d="M116 88 138 62" />
      </g>
      <ellipse cx="90" cy="100" rx="35" ry="32" fill="#fff" stroke={EDGE} strokeWidth="1.6" />
      <ellipse cx="90" cy="107" rx="20" ry="19" fill="#eef1fb" />
      <g fill="#fff" stroke={EDGE} strokeWidth="1.6">
        <ellipse cx="70" cy="126" rx="13" ry="7.5" />
        <ellipse cx="110" cy="126" rx="13" ry="7.5" />
      </g>
      <rect x="19" y="70" width="5" height="62" rx="2" fill="#a8713f" />
      <g className="bear-sign">
        <rect x="-8" y="40" width="59" height="32" rx="7" fill="#d42a5b" stroke="#fff" strokeWidth="2.5" />
        <text x="21.5" y="62.5" textAnchor="middle" fontSize="20" fontWeight="800" fill="#fff" className="font-display">{year}</text>
      </g>
      <Arm d="M64 90 27 92" />
      <g className="bear-nod">
        <Head hat="#1f9d8f" pom="#ffb224" />
      </g>
      <rect x="64" y="74" width="52" height="11" rx="5.5" fill="#d42a5b" />
      <path d="M101 80h12l2 23h-12Z" fill="#d42a5b" />
      <path d="M102 88h11.500M102.7 95h11.5" stroke="#fff" strokeWidth="2.4" />
    </svg>
  );
}

/** A cub that slides across on a sledge. */
function SledgeCub() {
  return (
    <svg viewBox="30 -2 124 134" className="bear-cub">
      <ellipse cx="90" cy="94" rx="28" ry="24" fill="#fff" stroke={EDGE} strokeWidth="1.6" />
      <Head hat="#8b5cf6" pom="#fff" />
      <rect x="66" y="74" width="48" height="10" rx="5" fill="#ffb224" />
      <path d="M70 79h10l-6 20H64Z" fill="#ffb224" />
      <path d="M44 106h88c9 0 12-5 12-13" fill="none" stroke="#d42a5b" strokeWidth="9" strokeLinecap="round" />
      <path d="M58 110v12M118 110v12M42 123h92c8 0 12-4 13-9" fill="none" stroke="#a8713f" strokeWidth="4.5" strokeLinecap="round" />
    </svg>
  );
}

function Tree({ className }: { className: string }) {
  return (
    <svg viewBox="0 0 80 110" className={className}>
      <rect x="35" y="88" width="10" height="22" fill="#8a5a33" />
      <path d="M40 6 62 42H18ZM40 28l28 38H12ZM40 52l34 42H6Z" fill="#2c7f6b" />
      <path d="M40 6 50 23c-4 4-6-1-10 2s-6-1-10-2ZM40 28" fill="#fff" />
      <path d="M18 42h44l-7-9c-5 5-9 0-15 3s-10 2-15-3ZM12 66h56l-8-10c-6 6-12 0-20 4s-14 2-20-4ZM6 94h68l-9-11c-8 6-16 0-25 4s-17 2-25-4Z" fill="#fff" opacity="0.92" />
      <g className="tree-lights">
        <circle cx="33" cy="47" r="2.8" fill="#ffb224" />
        <circle cx="48" cy="51" r="2.8" fill="#ff6b93" />
        <circle cx="27" cy="73" r="2.8" fill="#7dd3fc" />
        <circle cx="43" cy="76" r="2.8" fill="#ffb224" />
        <circle cx="57" cy="73" r="2.8" fill="#c4b5fd" />
      </g>
    </svg>
  );
}

type Bauble = { left: number; string: number; size: number; look: "swirl" | "band" | "star" };

/** Where the baubles hang. The gap on the right is for the bear. */
const BAUBLES: Bauble[] = [
  { left: 2, string: 6, size: 18, look: "swirl" },
  { left: 8, string: 15, size: 27, look: "band" },
  { left: 15, string: 8, size: 21, look: "star" },
  { left: 22, string: 10, size: 30, look: "swirl" },
  { left: 29, string: 5, size: 18, look: "band" },
  { left: 35, string: 13, size: 22, look: "star" },
  { left: 41, string: 6, size: 19, look: "swirl" },
  { left: 47, string: 14, size: 28, look: "band" },
  { left: 54, string: 6, size: 21, look: "star" },
  { left: 60, string: 11, size: 30, look: "swirl" },
  { left: 67, string: 6, size: 18, look: "band" },
  { left: 90, string: 6, size: 20, look: "star" },
  { left: 96, string: 11, size: 24, look: "swirl" },
];

function Baubles() {
  return (
    <div className="baubles">
      {BAUBLES.map(({ left, string, size, look }, i) => (
        <span
          key={left}
          // Phones have room for every second one.
          className={i % 2 ? "hidden sm:block" : undefined}
          style={{ left: `${left}%`, width: size, animationDuration: `${2.4 + (i % 4) * 0.45}s`, animationDelay: `-${(i * 0.7) % 3}s` }}
        >
          <i style={{ height: string }} />
          <svg viewBox="0 0 40 46" width={size}>
            <clipPath id={`bauble-${i}`}><circle cx="20" cy="26" r="19" /></clipPath>
            <rect x="15" y="1" width="10" height="7" rx="2" fill="#ffb224" />
            <g clipPath={`url(#bauble-${i})`}>
              <rect y="6" width="40" height="40" fill={look === "star" ? "#fff" : "#e0355f"} />
              {look === "swirl" && <path d="M-4 20C8 24 10 10 22 4M-4 32C12 36 14 16 32 8M0 44C18 44 18 24 42 16M14 50C26 46 26 34 44 28" fill="none" stroke="#fff" strokeWidth="4" />}
              {look === "band" && (
                <>
                  <path d="M-2 21l5-3 5 3 5-3 5 3 5-3 5 3 5-3 5 3 5-3v14l-5 3-5-3-5 3-5-3-5 3-5-3-5 3-5-3-5 3Z" fill="#fff" />
                  <path d="M-2 24l5-3 5 3 5-3 5 3 5-3 5 3 5-3 5 3 5-3v8l-5 3-5-3-5 3-5-3-5 3-5-3-5 3-5-3-5 3Z" fill="#3f6df5" />
                </>
              )}
              {look === "star" && (
                <>
                  <circle cx="20" cy="26" r="16.5" fill="none" stroke="#e0355f" strokeWidth="6" />
                  <path d="M20 17v18M12.2 21.500l15.6 9M27.8 21.500l-15.6 9" stroke="#3f6df5" strokeWidth="2.6" strokeLinecap="round" />
                </>
              )}
            </g>
            <ellipse cx="13" cy="18" rx="3.5" ry="5" fill="#fff" opacity="0.35" transform="rotate(35 13 18)" />
          </svg>
        </span>
      ))}
    </div>
  );
}

/** Snowy ground with two bears. The front snow has the page's colour, so the strip melts into the page. */
export function SnowScene({ year }: { year: string }) {
  return (
    <div className="snow-scene" aria-hidden="true">
      <Baubles />
      <Tree className="snow-tree left-[4%] h-[58%]" />
      <Tree className="snow-tree left-[11%] hidden h-[44%] sm:block" />
      <Tree className="snow-tree right-[5%] hidden h-[54%] sm:block" />
      <svg viewBox="0 0 1200 60" preserveAspectRatio="none" className="snow-back">
        <path d="M0 26C150 4 300 44 470 24S780 6 930 26s190 10 270-4V60H0Z" fill="#cfd6f0" />
      </svg>
      <div className="sledge"><SledgeCub /></div>
      <WavingBear year={year} />
      <svg viewBox="0 0 1200 40" preserveAspectRatio="none" className="snow-front">
        <path d="M0 18C120 34 250 6 420 16s270 20 420 6 240-14 360 0V40H0Z" fill="#f8f6fc" />
      </svg>
    </div>
  );
}
