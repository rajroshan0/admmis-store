/** The heading of an admin page, with its main button on the right. */
export default function PageTitle({ title, sub, children }: { title: string; sub?: string; children?: React.ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-3xl font-semibold">{title}</h1>
        {sub && <p className="mt-1 max-w-xl text-sm text-ink-soft">{sub}</p>}
      </div>
      {children}
    </div>
  );
}
