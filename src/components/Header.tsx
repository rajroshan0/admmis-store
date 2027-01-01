"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { useCart } from "@/components/CartProvider";
import { BagIcon, CloseIcon, HeartIcon, MenuIcon, SearchIcon, SparkleIcon, UserIcon } from "@/components/Icons";
import { useLang } from "@/components/LangProvider";
import Logo from "@/components/Logo";
import { reviewsCopy } from "@/lib/reviewsCopy";
import { createClient } from "@/lib/supabase/client";

export interface HeaderUser {
  id: string;
  isAdmin: boolean;
  /** May use the Sell page. */
  isStaff: boolean;
  /** Where the profile photo is stored. The photo itself is private to the customer. */
  avatarPath: string | null;
  /** The shop answered in the chat, and the customer has not read it yet. */
  newAnswer: boolean;
}

const ICON = "glass-icon flex h-11 w-11 shrink-0 items-center justify-center rounded-full";

/** The navbar: a floating glass bar. On the home page it lies over the studio photo; elsewhere it has its own space. */
export default function Header({ user, storeName, aiFashion }: {
  user: HeaderUser | null;
  storeName: string;
  /** True when the AI Fashion page is on. Until then its link opens the studio's try-on. */
  aiFashion: boolean;
}) {
  const { t, lang, setLang } = useLang();
  const { count } = useCart();
  const router = useRouter();
  const pathname = usePathname();
  const home = pathname === "/";
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [scrolled, setScrolled] = useState(false);

  // Close the menu after navigating.
  useEffect(() => setOpen(false), [pathname]);

  // The glass is clearer over the photo and thicker over the page below, so the words stay readable.
  useEffect(() => {
    const check = () => setScrolled(window.scrollY > 24);
    check();
    window.addEventListener("scroll", check, { passive: true });
    return () => window.removeEventListener("scroll", check);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  function onSearch(e: FormEvent) {
    e.preventDefault();
    const term = q.trim();
    router.push(term ? `/shop?q=${encodeURIComponent(term)}` : "/shop");
    setOpen(false);
  }

  async function logout() {
    await createClient().auth.signOut();
    setOpen(false);
    router.push("/");
    router.refresh();
  }

  const here = (...paths: string[]) => (paths.some((p) => pathname === p || pathname.startsWith(`${p}/`)) ? ("page" as const) : undefined);

  const links = [
    { href: "/shop", label: t("nav.shop"), current: here("/shop", "/product") },
    { href: user?.newAnswer ? "/ai-fashion/shop" : aiFashion ? "/ai-fashion" : "/?try=couple", label: t("nav.ai"), ai: true, current: here("/ai-fashion") },
    { href: "/app", label: t("nav.app"), current: here("/app") },
    ...(user?.isStaff && !user.isAdmin ? [{ href: "/sell", label: t("nav.sell"), current: here("/sell") }] : []),
    ...(user?.isAdmin ? [{ href: "/admin", label: t("nav.admin"), current: here("/admin") }] : []),
  ];

  const dot = <span className="h-2.5 w-2.5 rounded-full bg-brand"><span className="sr-only">{t("nav.answer")}</span></span>;

  const langToggle = (
    <button
      type="button"
      onClick={() => setLang(lang === "en" ? "ne" : "en")}
      className="glass-icon min-h-[44px] shrink-0 rounded-full px-3 text-sm font-semibold"
      lang={lang === "en" ? "ne" : "en"}
    >
      {t("nav.language")}
    </button>
  );

  const search = (id: string, className: string) => (
    <form onSubmit={onSearch} className={className} role="search">
      <label className="sr-only" htmlFor={id}>
        {t("nav.search")}
      </label>
      <SearchIcon className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-soft" width={18} height={18} />
      <input id={id} value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("nav.search")} className="glass-search" />
    </form>
  );

  return (
    <header className={`site-nav pointer-events-none sticky top-0 z-40 h-16 px-3 pt-2 sm:px-5 ${home ? "is-home" : ""}`}>
      <div className={`glass-bar pointer-events-auto mx-auto flex h-14 max-w-6xl items-center rounded-full px-1.5 lg:pl-6 ${!home || scrolled || open ? "is-solid" : ""}`}>
        <button
          type="button"
          className={`${ICON} relative lg:hidden`}
          aria-label={t("nav.menu")}
          aria-expanded={open}
          aria-controls="site-menu"
          onClick={() => setOpen(!open)}
        >
          {open ? <CloseIcon /> : <MenuIcon />}
          {!open && user?.newAnswer && <span className="absolute right-1.5 top-1.5 flex">{dot}</span>}
        </button>
        <Link href="/" className="shrink-0 text-lg min-[390px]:text-xl sm:text-2xl max-lg:ml-0.5" aria-label={storeName}>
          <Logo />
        </Link>

        <nav className="ml-5 hidden items-center gap-1 text-sm font-semibold lg:flex" aria-label="Main">
          {links.map(({ href, label, ai, current }) => (
            <Link key={href} href={href} aria-current={current} className={`glass-link ${ai ? "is-ai" : ""}`}>
              {ai && <SparkleIcon width={17} height={17} className="text-brand" />}
              {label}
              {ai && user?.newAnswer && dot}
            </Link>
          ))}
        </nav>

        {search("header-search", "relative ml-auto hidden w-[11.75rem] lg:block")}

        <div className="ml-auto flex items-center lg:ml-2">
          <div className="hidden lg:block">{langToggle}</div>
          <Link href={user ? "/account#favourites" : "/login?next=%2Faccount"} className={`${ICON} max-[339px]:hidden`} aria-label={reviewsCopy(lang).favourites}>
            <HeartIcon />
          </Link>
          <Link href="/cart" aria-current={here("/cart", "/checkout")} className={`${ICON} relative`} aria-label={`${t("nav.cart")} (${count})`}>
            <BagIcon />
            {count > 0 && (
              // The key restarts the little pop each time the number changes.
              <span key={count} className="glass-count absolute right-0 top-0 flex h-5 min-w-5 items-center justify-center rounded-full bg-brand px-1 text-[11px] font-bold text-white">
                {count > 99 ? "99+" : count}
              </span>
            )}
          </Link>
          <Link href={user ? "/account" : "/login"} aria-current={here("/account", "/login")} className={ICON} aria-label={user ? t("nav.account") : t("nav.login")}>
            {user?.avatarPath ? <Avatar key={user.avatarPath} path={user.avatarPath} /> : <UserIcon />}
          </Link>
        </div>
      </div>

      {/* Menu for phones and tablets */}
      {open && (
        <div id="site-menu" className="glass-bar glass-menu is-solid pointer-events-auto mx-auto mt-2 max-h-[calc(100dvh-5rem)] max-w-6xl overflow-y-auto rounded-3xl p-4 lg:hidden">
          {search("mobile-search", "relative")}
          <nav className="mt-3 flex flex-col text-base font-semibold" aria-label="Mobile">
            {links.map(({ href, label, ai, current }) => (
              <Link key={href} href={href} aria-current={current} onClick={() => setOpen(false)} className={`glass-link min-h-[48px] ${ai ? "is-ai" : ""}`}>
                {ai && <SparkleIcon width={19} height={19} className="text-brand" />}
                {label}
                {ai && user?.newAnswer && dot}
              </Link>
            ))}
            {user && (
              <Link href="/account" className="glass-link min-h-[48px]">
                {t("nav.account")}
              </Link>
            )}
          </nav>
          <div className="mt-3 flex items-center gap-2 border-t border-ink/10 pt-3">
            {langToggle}
            {user ? (
              <button type="button" onClick={logout} className="ml-auto min-h-[44px] px-3 text-sm font-semibold text-brand-dark">
                {t("nav.logout")}
              </button>
            ) : (
              <>
                <Link href="/login" className="btn-ghost ml-auto !px-4">
                  {t("nav.login")}
                </Link>
                <Link href="/signup" className="btn-primary !px-4">
                  {t("nav.signup")}
                </Link>
              </>
            )}
          </div>
        </div>
      )}
    </header>
  );
}

/** The customer's own photo. The usual icon stays until it has loaded, and if it can't be loaded. */
function Avatar({ path }: { path: string }) {
  const [url, setUrl] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let gone = false;
    createClient()
      .storage.from("profile-images")
      .createSignedUrl(path, 3600)
      .then(({ data }) => !gone && setUrl(data?.signedUrl ?? null))
      .catch(() => {});
    return () => {
      gone = true;
    };
  }, [path]);

  return (
    <span className="relative flex h-9 w-9 items-center justify-center">
      {!loaded && <UserIcon />}
      {url && (
        <Image
          src={url}
          alt=""
          fill
          unoptimized
          sizes="2.25rem"
          onLoad={() => setLoaded(true)}
          className={`rounded-full object-cover ring-2 ring-white ${loaded ? "" : "opacity-0"}`}
        />
      )}
    </span>
  );
}
