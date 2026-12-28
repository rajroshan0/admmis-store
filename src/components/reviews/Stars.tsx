import { StarIcon } from "@/components/Icons";

export default function Stars({ value, label, size = 18, className = "text-marigold-dark" }: { value: number; label: string; size?: number; className?: string }) {
  return (
    <span role="img" aria-label={label} className={`inline-flex ${className}`}>
      {[1, 2, 3, 4, 5].map((n) => <StarIcon key={n} filled={n <= Math.round(value)} width={size} height={size} strokeWidth={1.4} />)}
    </span>
  );
}
