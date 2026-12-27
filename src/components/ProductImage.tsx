import Image from "next/image";

/** Product photo, or a tasteful placeholder when none has been uploaded yet. */
export default function ProductImage({
  src,
  alt,
  sizes,
  priority = false,
  className = "",
  initial: letterFrom = alt,
}: {
  src?: string | null;
  alt: string;
  sizes: string;
  priority?: boolean;
  className?: string;
  /** Name for the placeholder letter, when `alt` is empty because the name is written beside the photo. */
  initial?: string;
}) {
  if (!src) {
    const initial = letterFrom.trim().charAt(0).toUpperCase() || "A";
    return (
      <div
        className={`flex h-full w-full items-center justify-center bg-gradient-to-br from-sand to-line ${className}`}
        {...(alt ? { role: "img", "aria-label": alt } : { "aria-hidden": true })}
      >
        <span className="font-display text-5xl text-ink-mute/60">{initial}</span>
      </div>
    );
  }
  return (
    <Image
      src={src}
      alt={alt}
      fill
      sizes={sizes}
      priority={priority}
      className={`object-cover ${className}`}
    />
  );
}
