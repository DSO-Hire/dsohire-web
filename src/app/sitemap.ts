/**
 * sitemap.ts — dynamic XML sitemap for dsohire.com.
 *
 * Next.js convention: a default-exported function returning a `MetadataRoute.Sitemap`
 * is automatically served at /sitemap.xml. Helps Google discover and prioritize
 * the public marketing surfaces.
 *
 * What's listed: the static marketing routes (home, dual-lens side pages, the
 * 7 role/audience pages, pricing, about, contact, the public dental hiring
 * report, jobs index, companies index, and the major legal slugs).
 *
 * Also listed: /faq, /help, /for-corporate, the four /pricing/[tier] pages,
 * the 17 /corporate-roles/[function] landing pages, and (once distribution is
 * live) dynamic /jobs/[id] + /companies/[slug].
 *
 * What's NOT listed (intentionally): dashboard routes, auth screens, redirects
 * (/calculator, /for-dsos), /coming-soon, /demo, the individual /help/[key]
 * tooltip entries (thin; reachable from /help), and tokenized endpoints
 * (/o/[token], /r/[token], /refer/[code]).
 *
 * `lastModified` is set to the deploy time. That's a fine signal — Google
 * treats it as a hint, not gospel, and re-stamping every route on each deploy
 * tells the crawler the site is actively maintained.
 */

import type { MetadataRoute } from "next";
import { SALARY_ROLES, stateSlug } from "@/lib/comp/salary";
import { isDuplicateRole, stateSalaryInSitemap } from "@/lib/comp/salary-seo";
import { US_STATES } from "@/lib/us-states";
import { getPublicJobsForDistribution } from "@/lib/distribution/public-jobs";
import { PRICING_TIER_ORDER } from "@/lib/stripe/prices";
import { CORPORATE_FUNCTION_SLUGS } from "@/lib/corporate/functions";
import { GUIDES_DATE_PUBLISHED } from "@/lib/guides/loader";

const SITE_URL = "https://dsohire.com";

/**
 * Content date for the /salary templates (BLS OEWS May 2025 distribution,
 * projections, licensing and FAQs added 2026-10-19). Bump when the salary
 * data or templates materially change, instead of re-stamping every deploy.
 */
const SALARY_CONTENT_UPDATED = new Date("2026-10-19");

interface SitemapRoute {
  path: string;
  priority: number;
  changeFrequency: "daily" | "weekly" | "monthly" | "yearly";
  /** Fixed content date when known; otherwise the deploy time is used. */
  lastModified?: string;
}

const ROUTES: SitemapRoute[] = [
  // Top-level marketing
  { path: "/", priority: 1.0, changeFrequency: "weekly" },
  { path: "/for-dental-groups", priority: 0.9, changeFrequency: "weekly" },
  { path: "/for-candidates", priority: 0.9, changeFrequency: "weekly" },
  { path: "/pricing", priority: 0.8, changeFrequency: "weekly" },
  { path: "/jobs", priority: 0.9, changeFrequency: "daily" },
  { path: "/companies", priority: 0.7, changeFrequency: "weekly" },
  { path: "/about", priority: 0.6, changeFrequency: "monthly" },
  { path: "/contact", priority: 0.5, changeFrequency: "monthly" },
  { path: "/faq", priority: 0.7, changeFrequency: "monthly" },
  { path: "/help", priority: 0.5, changeFrequency: "monthly" },
  { path: "/for-corporate", priority: 0.6, changeFrequency: "monthly" },
  { path: "/dental-hiring-report", priority: 0.7, changeFrequency: "monthly" },
  { path: "/resume-templates", priority: 0.7, changeFrequency: "monthly" },
  { path: "/salary", priority: 0.7, changeFrequency: "weekly", lastModified: "2026-10-19" },
  // #115 FOH — dedicated home for the proprietary fit engine (PF + DSOFit).
  { path: "/practicefit", priority: 0.8, changeFrequency: "monthly" },
  // #115 FOH-6 — trust + comparison net.
  { path: "/security", priority: 0.6, changeFrequency: "monthly" },
  { path: "/hiring-pulse", priority: 0.7, changeFrequency: "daily" },
  { path: "/switch", priority: 0.7, changeFrequency: "monthly" },
  { path: "/vs/job-boards", priority: 0.7, changeFrequency: "monthly" },
  { path: "/vs/staffing-agencies", priority: 0.7, changeFrequency: "monthly" },
  // Sourced, named comparisons (research gate; published 2026-10-19).
  { path: "/vs/dentalpost", priority: 0.7, changeFrequency: "monthly" },
  { path: "/vs/cloud-dentistry", priority: 0.7, changeFrequency: "monthly" },
  { path: "/vs/dental-hiring-software", priority: 0.7, changeFrequency: "monthly" },
  // DSO Hire Research.
  { path: "/research", priority: 0.7, changeFrequency: "monthly" },
  { path: "/research/dental-staffing-agency-costs-2026", priority: 0.8, changeFrequency: "monthly" },
  { path: "/research/dental-hiring-shortage-2026", priority: 0.8, changeFrequency: "monthly" },
  { path: "/research/where-to-post-dso-jobs", priority: 0.8, changeFrequency: "monthly" },

  // Pillar hiring guides (launch SEO spec, Phase 3).
  { path: "/guides", priority: 0.6, changeFrequency: "monthly" },
  { path: "/guides/dso-multi-location-hiring", priority: 0.7, changeFrequency: "monthly", lastModified: GUIDES_DATE_PUBLISHED },
  { path: "/guides/reduce-time-to-hire-dental-practice", priority: 0.7, changeFrequency: "monthly", lastModified: GUIDES_DATE_PUBLISHED },
  { path: "/guides/dental-culture-fit-screening", priority: 0.7, changeFrequency: "monthly", lastModified: GUIDES_DATE_PUBLISHED },
  // Career guide (candidate audience), published + last reviewed 2026-10-20.
  { path: "/guides/how-to-become-dental-hygienist-texas", priority: 0.7, changeFrequency: "monthly", lastModified: "2026-10-20T09:00:00-05:00" },

  // Role / audience landing pages — keep all of them indexable so each
  // role-specific search query has a tailored landing page to rank.
  { path: "/for-dentists", priority: 0.6, changeFrequency: "monthly" },
  { path: "/for-specialists", priority: 0.6, changeFrequency: "monthly" },
  { path: "/for-hygienists", priority: 0.6, changeFrequency: "monthly" },
  { path: "/for-dental-assistants", priority: 0.6, changeFrequency: "monthly" },
  { path: "/for-front-desk", priority: 0.6, changeFrequency: "monthly" },
  { path: "/for-office-managers", priority: 0.6, changeFrequency: "monthly" },
  { path: "/for-dental-therapists", priority: 0.6, changeFrequency: "monthly" },
  { path: "/for-practice-administrators", priority: 0.6, changeFrequency: "monthly" },
  { path: "/for-dental-lab-technicians", priority: 0.6, changeFrequency: "monthly" },
  { path: "/for-sterilization-technicians", priority: 0.6, changeFrequency: "monthly" },

  // Legal — common policies the legal index page links to.
  { path: "/legal", priority: 0.3, changeFrequency: "yearly" },
  { path: "/legal/privacy", priority: 0.3, changeFrequency: "yearly" },
  { path: "/legal/terms", priority: 0.3, changeFrequency: "yearly" },
  { path: "/legal/cookies", priority: 0.3, changeFrequency: "yearly" },
  { path: "/legal/acceptable-use", priority: 0.3, changeFrequency: "yearly" },
  { path: "/legal/dmca", priority: 0.3, changeFrequency: "yearly" },
  { path: "/legal/candidate-terms", priority: 0.3, changeFrequency: "yearly" },
];

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const now = new Date();
  const base = ROUTES.map((r) => ({
    url: `${SITE_URL}${r.path}`,
    lastModified: r.lastModified ? new Date(r.lastModified) : now,
    changeFrequency: r.changeFrequency,
    priority: r.priority,
  }));
  // Per-tier plan pages (/pricing/[tier]).
  const tierPages = PRICING_TIER_ORDER.map((tier) => ({
    url: `${SITE_URL}/pricing/${tier}`,
    lastModified: now,
    changeFrequency: "monthly" as const,
    priority: 0.6,
  }));
  // Corporate-function landing pages (/corporate-roles/[function]).
  const corporatePages = CORPORATE_FUNCTION_SLUGS.map((slug) => ({
    url: `${SITE_URL}/corporate-roles/${slug}`,
    lastModified: now,
    changeFrequency: "weekly" as const,
    priority: 0.5,
  }));
  // Role-level salary hubs (/salary/[role]).
  const salaryHubs = SALARY_ROLES.filter((role) => !isDuplicateRole(role.slug)).map((role) => ({
    url: `${SITE_URL}/salary/${role.slug}`,
    lastModified: SALARY_CONTENT_UPDATED,
    changeFrequency: "monthly" as const,
    priority: 0.6,
  }));
  // Programmatic salary pages: each SOC-bearing role × every state.
  // (Metro pages /salary/[role]/[state]/[metro] are discovered via internal
  // links from the state pages rather than enumerated here.)
  // Only pages with their own state data, and no duplicate-role pages
  // (rules in src/lib/comp/salary-seo.ts).
  const salary = SALARY_ROLES.flatMap((role) =>
    US_STATES.filter((st) => stateSalaryInSitemap(role, st.code)).map((st) => stateSlug(st.name)).map((state) => ({
      url: `${SITE_URL}/salary/${role.slug}/${state}`,
      lastModified: SALARY_CONTENT_UPDATED,
      changeFrequency: "monthly" as const,
      priority: 0.5,
    })),
  );
  // Dynamic public job + company pages. getPublicJobsForDistribution() returns
  // [] until distribution is live (and never includes demo/seed DSOs), so
  // pre-launch this adds nothing and the noindex posture is preserved. Only
  // public-affiliated jobs contribute a /companies/[slug] entry — a
  // private-affiliation slug must never be exposed.
  const publicJobs = await getPublicJobsForDistribution();
  const jobPages = publicJobs.map((job) => ({
    url: `${SITE_URL}/jobs/${job.id}`,
    lastModified: job.postedAt ? new Date(job.postedAt) : now,
    changeFrequency: "weekly" as const,
    priority: 0.6,
  }));
  const companySlugs = Array.from(
    new Set(
      publicJobs.filter((j) => j.isPublicAffiliated).map((j) => j.dsoSlug),
    ),
  ).filter(Boolean);
  const companyPages = companySlugs.map((slug) => ({
    url: `${SITE_URL}/companies/${slug}`,
    lastModified: now,
    changeFrequency: "weekly" as const,
    priority: 0.5,
  }));

  return [...base, ...tierPages, ...corporatePages, ...salaryHubs, ...salary, ...jobPages, ...companyPages];
}
