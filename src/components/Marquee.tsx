import { Snowfall, SnowScene } from "@/components/Snow";

function Diamond() {
  return (
    <svg width="10" height="10" viewBox="0 0 10 10" className="mx-6 shrink-0 text-brand" aria-hidden="true">
      <path d="M5 0 L10 5 L5 10 L0 5 Z" fill="currentColor" />
    </svg>
  );
}

/** Slow scrolling strip of shop promises. Pauses on hover; static for reduced-motion users. */
export default function Marquee({ items, code, snowYear }: {
  items: string[];
  /** The promo code, shown after the first item. */
  code?: { label: string; value: string };
  /** Turns the strip into a snowy scene with this year on the bear's sign. */
  snowYear?: string;
}) {
  const row = (hidden: boolean) => (
    <ul className="flex shrink-0 items-center" aria-hidden={hidden || undefined}>
      {items.map((text, i) => (
        <li key={i} className="flex items-center whitespace-nowrap text-sm font-semibold">
          {text}
          <Diamond />
          {i === 0 && code && (
            <>
              <span>
                {code.label}{" "}
                <b className="ml-1 rounded-md bg-brand px-2 py-1 font-bold tracking-wide text-white">{code.value}</b>
              </span>
              <Diamond />
            </>
          )}
        </li>
      ))}
    </ul>
  );

  return (
    <div className="marquee relative overflow-hidden bg-ink text-paper">
      <div className="marquee-track relative z-10 py-2.5">
        {row(false)}
        {row(true)}
        {row(true)}
        {row(true)}
      </div>
      {snowYear ? (
        <>
          <Snowfall count={56} />
          <SnowScene year={snowYear} />
        </>
      ) : (
        <div className="dhaka text-brand" aria-hidden="true" />
      )}
    </div>
  );
}
