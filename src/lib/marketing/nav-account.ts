/**
 * What the public top menu shows for each kind of visitor. Pure, so the server
 * menu and the browser update on saved pages can't disagree.
 */
export type NavAudience = "guest" | "employer" | "candidate";

export type NavAccount = {
  primaryCtaHref: string;
  primaryCtaLabel: string;
  signInHref: string;
  signInLabel: string;
};

export function navAccountFor(audience: NavAudience, ctaIntent: "candidate" | "dso"): NavAccount {
  if (audience === "employer") {
    // The destination handles any billing or onboarding redirect. A DSO gets
    // the employer action even on candidate-leaning pages.
    return {
      primaryCtaHref: "/employer/jobs/new",
      primaryCtaLabel: "Post a job",
      signInHref: "/employer/dashboard",
      signInLabel: "Dashboard",
    };
  }
  if (audience === "candidate") {
    return {
      primaryCtaHref: "/jobs",
      primaryCtaLabel: "Browse jobs",
      signInHref: "/candidate/dashboard",
      signInLabel: "Dashboard",
    };
  }
  // Signed out (or mid-signup): candidate-first, unless the page courts DSOs.
  return {
    primaryCtaHref: ctaIntent === "dso" ? "/pricing" : "/jobs",
    primaryCtaLabel: ctaIntent === "dso" ? "Post a job" : "Browse jobs",
    signInHref: "/sign-in",
    signInLabel: "Sign in",
  };
}

/** True when the browser holds a Supabase session cookie (may be split: .0, .1). */
export function hasSessionCookie(cookie: string): boolean {
  return /(?:^|;\s*)sb-[^=;]+-auth-token(?:\.\d+)?=[^;]/.test(cookie);
}
