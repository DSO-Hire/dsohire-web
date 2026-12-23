import Link from "next/link";
import type { NavAccount } from "@/lib/marketing/nav-account";
import { MobileMenu } from "./mobile-menu";

/** Sign in / Dashboard link, primary button and phone menu. */
export function NavActions({ account }: { account: NavAccount }) {
  const { signInHref, signInLabel, primaryCtaHref, primaryCtaLabel } = account;
  return (
    <>
      <Link
        href={signInHref}
        className="nav-link relative hidden sm:inline-flex text-xs font-semibold text-slate-body hover:text-ink transition-colors duration-150 whitespace-nowrap"
      >
        {signInLabel}
      </Link>
      <Link
        href={primaryCtaHref}
        className="btn-lift inline-flex items-center h-9 sm:h-10 px-3.5 sm:px-5 text-xs sm:text-sm bg-primary text-primary-foreground font-bold hover:bg-primary/90 whitespace-nowrap"
      >
        {primaryCtaLabel}
      </Link>
      {/* Hamburger + drawer below md (768px). The drawer holds primary
          links + the Job Candidates sub-list (hover dropdowns don't work
          on touch) + an audience-aware Sign In/Dashboard link + a
          duplicate primary CTA so it stays a thumb-tap away when the menu
          is open. The CTA stays visible at every breakpoint. */}
      <MobileMenu {...account} />
    </>
  );
}
