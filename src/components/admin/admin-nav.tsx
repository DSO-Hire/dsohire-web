"use client";

/**
 * Admin navigation: the desktop rail list, the phone menu, and the Cmd-K
 * palette. One list of pages feeds all three so they can't drift apart.
 * Founder-only pages are left out for support staff.
 */

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import {
  Activity,
  BarChart3,
  Briefcase,
  Building2,
  Handshake,
  Inbox,
  LogOut,
  Menu,
  MessageSquare,
  Scale,
  Search,
  ShieldCheck,
  Sun,
  UserRound,
  UsersRound,
  FileText,
  X,
} from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";

interface NavItem {
  label: string;
  href: string;
  match?: string[];
  founderOnly?: boolean;
  Icon: React.ComponentType<{ className?: string }>;
  words: string;
}

const GROUPS: NavItem[][] = [
  [{ label: "Today", href: "/admin", Icon: Sun, words: "home dashboard command cockpit goals" }],
  [
    { label: "Jobs", href: "/admin/jobs", match: ["/admin/jobs", "/admin/job/"], founderOnly: true, Icon: Briefcase, words: "listings openings views roles" },
    { label: "Applicants", href: "/admin/applications", founderOnly: true, Icon: FileText, words: "applications hiring waiting" },
    { label: "Candidates", href: "/admin/candidates", match: ["/admin/candidates", "/admin/candidate/"], founderOnly: true, Icon: UserRound, words: "people sign-ups talent pool" },
  ],
  [
    { label: "Customers", href: "/admin/dsos", match: ["/admin/dsos", "/admin/dso/"], Icon: Building2, words: "dsos groups companies billing plans" },
    { label: "Sales", href: "/crm", founderOnly: true, Icon: Handshake, words: "crm pipeline outreach prospects" },
    { label: "Leads", href: "/admin/leads", founderOnly: true, Icon: Inbox, words: "contact form demo requests opens link" },
    { label: "Support", href: "/admin/support/conversations", match: ["/admin/support"], Icon: MessageSquare, words: "help questions chat" },
  ],
  [
    { label: "Traffic", href: "/admin/analytics", founderOnly: true, Icon: BarChart3, words: "vantage visitors analytics channels pages" },
    { label: "Supply and demand", href: "/admin/liquidity", Icon: Scale, words: "liquidity markets metros" },
    { label: "Health", href: "/admin/health", founderOnly: true, Icon: Activity, words: "emails errors alerts jobs running broken" },
  ],
  [
    { label: "All logins", href: "/admin/accounts", Icon: UsersRound, words: "accounts users last seen" },
    { label: "My account", href: "/admin/account", founderOnly: true, Icon: ShieldCheck, words: "password security" },
  ],
];

function useGroups(founder: boolean) {
  return GROUPS.map((g) => g.filter((i) => founder || !i.founderOnly)).filter((g) => g.length > 0);
}

function isActive(item: NavItem, path: string): boolean {
  if (item.href === "/admin") return path === "/admin";
  return (item.match ?? [item.href]).some((m) => path === m || path.startsWith(m.endsWith("/") ? m : `${m}/`));
}

export function AdminNav({ founder, onNavigate }: { founder: boolean; onNavigate?: () => void }) {
  const path = usePathname();
  return (
    <div className="space-y-4">
      {useGroups(founder).map((group) => (
        <ul key={group[0].href} className="list-none">
          {group.map((item) => {
            const active = isActive(item, path);
            return (
              <li key={item.href}>
                <Link
                  href={item.href}
                  onClick={onNavigate}
                  aria-current={active ? "page" : undefined}
                  className={`flex items-center gap-3 border-l-2 px-5 py-2 text-sm font-semibold transition-colors ${
                    active
                      ? "border-heritage-bright bg-hero-foreground/10 text-hero-foreground"
                      : "border-transparent text-hero-foreground/70 hover:bg-hero-foreground/5 hover:text-hero-foreground"
                  }`}
                >
                  <item.Icon className="h-4 w-4 shrink-0" />
                  {item.label}
                </Link>
              </li>
            );
          })}
        </ul>
      ))}
    </div>
  );
}

export function AdminMobileMenu({ founder, name }: { founder: boolean; name: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        aria-label="Open menu"
        onClick={() => setOpen(true)}
        className="inline-flex size-11 items-center justify-center text-hero-foreground"
      >
        <Menu className="size-5" />
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent
          showCloseButton={false}
          className="top-0 left-0 flex h-dvh w-[280px] max-w-[85vw] translate-x-0 translate-y-0 flex-col gap-0 bg-hero p-0 text-hero-foreground sm:max-w-[280px]"
        >
          <div className="flex items-center justify-between border-b border-hero-foreground/10 py-2 pr-2 pl-5">
            <DialogTitle className="text-sm font-bold">Menu</DialogTitle>
            <DialogDescription className="sr-only">Admin pages</DialogDescription>
            <button type="button" aria-label="Close menu" onClick={() => setOpen(false)} className="inline-flex size-11 items-center justify-center">
              <X className="size-5" />
            </button>
          </div>
          <nav aria-label="Admin" className="flex-1 overflow-y-auto py-4">
            <AdminNav founder={founder} onNavigate={() => setOpen(false)} />
          </nav>
          <SignOut name={name} />
        </DialogContent>
      </Dialog>
    </>
  );
}

export function SignOut({ name }: { name: string }) {
  return (
    <div className="flex shrink-0 items-center justify-between gap-3 border-t border-hero-foreground/10 px-5 py-4">
      <span className="truncate text-sm font-semibold text-hero-foreground/80">{name}</span>
      <form action="/employer/sign-out" method="post">
        <button
          type="submit"
          className="inline-flex items-center gap-2 whitespace-nowrap text-xs font-semibold text-hero-foreground/60 transition-colors hover:text-hero-foreground"
        >
          <LogOut className="size-3.5" />
          Sign out
        </button>
      </form>
    </div>
  );
}

interface Hit {
  key: string;
  label: string;
  sub: string;
  href: string;
}

const OPEN_PALETTE = "admin:palette";

/**
 * Cmd-K: jump to a page, or find any customer, candidate or job. Mount once;
 * two copies would both answer the shortcut.
 */
export function AdminPalette({ founder }: { founder: boolean }) {
  const router = useRouter();
  const listId = useId();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [found, setFound] = useState<{ q: string; hits: Hit[] }>({ q: "", hits: [] });
  const [at, setAt] = useState(0);
  const list = useRef<HTMLUListElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((v) => !v);
      }
    };
    const onOpen = () => setOpen(true);
    addEventListener("keydown", onKey);
    addEventListener(OPEN_PALETTE, onOpen);
    return () => {
      removeEventListener("keydown", onKey);
      removeEventListener(OPEN_PALETTE, onOpen);
    };
  }, []);

  const term = q.trim().toLowerCase();
  useEffect(() => {
    if (term.length < 2) return;
    const stop = new AbortController();
    const t = setTimeout(async () => {
      try {
        const res = await fetch(`/admin/search/suggest?q=${encodeURIComponent(term)}`, { signal: stop.signal });
        if (res.ok) setFound({ q: term, hits: (await res.json()) as Hit[] });
      } catch {
        /* superseded by the next keystroke */
      }
    }, 150);
    return () => {
      clearTimeout(t);
      stop.abort();
    };
  }, [term]);

  const pages: Hit[] = useGroups(founder)
    .flat()
    .filter((i) => !term || `${i.label} ${i.words}`.toLowerCase().includes(term))
    .map((i) => ({ key: i.href, label: i.label, sub: "Page", href: i.href }));
  const records = term.length >= 2 && term.startsWith(found.q) ? found.hits : [];
  const hits = [...records, ...pages];
  const current = Math.min(at, Math.max(0, hits.length - 1));

  const go = (hit: Hit | undefined) => {
    if (!hit) return;
    setOpen(false);
    setQ("");
    setAt(0);
    router.push(hit.href);
  };
  const move = (by: number) => {
    const next = hits.length ? (current + by + hits.length) % hits.length : 0;
    setAt(next);
    list.current?.children[next]?.scrollIntoView({ block: "nearest" });
  };

  return (
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent
          showCloseButton={false}
          className="top-[12dvh] translate-y-0 gap-0 overflow-hidden p-0 sm:max-w-[560px]"
        >
          <DialogTitle className="sr-only">Find anything</DialogTitle>
          <DialogDescription className="sr-only">
            Type a name, a job or a page. Use the arrow keys and Enter.
          </DialogDescription>
          <input
            autoFocus
            role="combobox"
            aria-expanded
            aria-controls={listId}
            aria-activedescendant={hits[current] ? `${listId}-${current}` : undefined}
            aria-label="Find a customer, candidate, job or page"
            placeholder="A customer, candidate, job or page"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setAt(0);
            }}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                e.preventDefault();
                move(e.key === "ArrowDown" ? 1 : -1);
              } else if (e.key === "Enter") {
                e.preventDefault();
                go(hits[current]);
              }
            }}
            className="w-full border-b border-[var(--rule-strong)] bg-transparent px-5 py-4 text-base text-ink outline-none placeholder:text-slate-meta"
          />
          <ul ref={list} id={listId} role="listbox" className="max-h-[50dvh] overflow-y-auto py-2">
            {hits.map((h, i) => (
              <li
                key={h.key}
                id={`${listId}-${i}`}
                role="option"
                aria-selected={i === current}
                onMouseMove={() => setAt(i)}
                onClick={() => go(h)}
                className={`flex cursor-pointer items-baseline justify-between gap-4 px-5 py-2.5 ${i === current ? "bg-ivory-deep" : ""}`}
              >
                <span className="truncate text-sm font-semibold text-ink">{h.label}</span>
                <span className="shrink-0 truncate text-xs text-slate-meta">{h.sub}</span>
              </li>
            ))}
          </ul>
          {hits.length === 0 && (
            <p className="px-5 pb-5 text-sm text-slate-body">Nothing matches “{q.trim()}”.</p>
          )}
        </DialogContent>
      </Dialog>
  );
}

/** Opens the palette. The phone bar and the rail each have one. */
export function SearchButton() {
  return (
    <button
      type="button"
      onClick={() => dispatchEvent(new Event(OPEN_PALETTE))}
      className="flex w-full items-center gap-2.5 border border-hero-foreground/15 px-3 py-2 text-sm text-hero-foreground/70 transition-colors hover:border-hero-foreground/35 hover:text-hero-foreground"
    >
      <Search className="size-4 shrink-0" />
      <span className="flex-1 text-left">Search</span>
      <kbd className="hidden shrink-0 font-sans text-xs text-hero-foreground/50 lg:inline">⌘K</kbd>
    </button>
  );
}
