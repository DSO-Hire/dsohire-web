"use client";

/**
 * Menu pieces for pages saved once and shown to everyone (the salary pages).
 * They render signed out, then switch to the visitor's own menu if the browser
 * holds a session. Signed-out visitors and bots never make the extra request.
 */
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { hasSessionCookie, navAccountFor, type NavAudience } from "@/lib/marketing/nav-account";
import { NavActions } from "./nav-actions";

const AudienceContext = createContext<NavAudience>("guest");

export function SharedNavAccount({ children }: { children: ReactNode }) {
  const [audience, setAudience] = useState<NavAudience>("guest");

  useEffect(() => {
    if (!hasSessionCookie(document.cookie)) return;
    const stop = new AbortController();
    fetch("/api/nav-account", { signal: stop.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((body: { audience?: NavAudience } | null) => {
        if (body?.audience) setAudience(body.audience);
      })
      .catch(() => {}); // the signed-out menu still works
    return () => stop.abort();
  }, []);

  return <AudienceContext.Provider value={audience}>{children}</AudienceContext.Provider>;
}

export function SharedNavActions({ ctaIntent }: { ctaIntent: "candidate" | "dso" }) {
  return <NavActions account={navAccountFor(useContext(AudienceContext), ctaIntent)} />;
}

/** Hides the "Browse jobs" text link while the main button already says it. */
export function SharedBrowseJobsSlot({ ctaIntent, children }: { ctaIntent: "candidate" | "dso"; children: ReactNode }) {
  const account = navAccountFor(useContext(AudienceContext), ctaIntent);
  return account.primaryCtaLabel === "Browse jobs" ? null : children;
}
