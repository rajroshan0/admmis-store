import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { safeNext } from "@/lib/auth";
import { site } from "@/lib/site";

export const dynamic = "force-dynamic";

/** What our own emails link to. The last three are sent only from the Supabase dashboard. */
const TYPES = { signup: "signup", email: "email", recovery: "recovery", invite: "invite", magiclink: "magiclink", email_change: "email_change" } as const;

/** Our emails send the whole address of this page, with the real destination inside it. */
function destination(value: string | null): string {
  let next = value;
  if (value?.startsWith("http")) {
    try {
      next = new URL(value).searchParams.get("next");
    } catch {
      next = null;
    }
  }
  return safeNext(next, "/");
}

/**
 * Landing page for the links in the shop's emails (docs/emails).
 * `token_hash` works in every browser and on every phone. `code` comes from Supabase's standard emails and works only
 * in the browser where the person signed up, although their address is confirmed in any case.
 */
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const tokenHash = params.get("token_hash"), code = params.get("code");
  const type = TYPES[params.get("type") as keyof typeof TYPES];
  const next = destination(params.get("next"));
  // Somebody who was invited has no password yet.
  const newPassword = type === "recovery" || type === "invite" || next === "/reset-password";
  const go = (path: string) => NextResponse.redirect(new URL(path, site.url));

  if (tokenHash && type) {
    const { error } = await (await createClient()).auth.verifyOtp({ token_hash: tokenHash, type });
    if (!error) return go(newPassword ? "/reset-password" : next);
  } else if (code) {
    const { error } = await (await createClient()).auth.exchangeCodeForSession(code);
    if (!error) return go(next);
  }
  const why = newPassword ? "reset" : code ? "confirmed" : "link";
  return go(`/login?error=${why}${newPassword || next === "/" ? "" : `&next=${encodeURIComponent(next)}`}`);
}
