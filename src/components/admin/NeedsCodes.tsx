export default function NeedsCodes({ file = "011_item_codes.sql", what = "It gives every size and colour its code." }: { file?: string; what?: string }) {
  return (
    <p className="rounded-xl bg-marigold-light px-4 py-3 text-sm">
      <b>One step left:</b> run <code>supabase/migrations/{file}</code> in Supabase → SQL Editor. {what}
    </p>
  );
}
