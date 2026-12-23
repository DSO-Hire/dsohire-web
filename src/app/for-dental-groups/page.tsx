/**
 * /for-dental-groups — the consolidated employer home for DSO Hire.
 *
 * Part of the dual-lens website restructure: `/` is now a neutral dual
 * doorway, and this page is THE fully-realized employer home. It inherits
 * the SEO role the old homepage held for employer-intent searches.
 *
 * Audience: COO / VP HR / Director of Recruiting at multi-location DSOs,
 * currently using per-listing job boards or staffing agencies.
 *
 * Goal: convert from "browsing" to "Start Posting Jobs" or "Contact Sales".
 *
 * Section order (sourced from both the old homepage and the prior
 * /for-dental-groups long-form pitch, deduplicated):
 *   1. Hero — old homepage's kanban-preview hero (CTAs re-pointed)
 *   2. ProofStrip — old homepage
 *   3. ProblemSection — prior /for-dental-groups
 *   4. RoiMath — prior /for-dental-groups
 *   5. FeatureShowcase — old homepage
 *   6. PricingTeaser — old homepage (id="pricing", hero CTA anchor)
 *   7. HowItWorks — old homepage
 *   8. FinalCta — prior /for-dental-groups (operator-voiced)
 */

import Link from "next/link";
import {
  ArrowRight,
  ArrowUpRight,
  ClipboardList,
  Columns3,
  FileSignature,
  Search,
  ShieldCheck,
  Wand2,
  Workflow,
} from "lucide-react";
import { Eyebrow } from "@/components/brand/eyebrow";
import { Button } from "@/components/ui/button";
import { Tag } from "@/components/brand/tag";
import { PracticeFitMark } from "@/components/practice-fit/brand/practice-fit-mark";
import { PracticeFitWordmark } from "@/components/practice-fit/brand/practice-fit-wordmark";
import { DsoFitWordmark } from "@/components/practice-fit/brand/dsofit-wordmark";
import { DsoFitMark } from "@/components/practice-fit/brand/dsofit-mark";
import { getAllTiers, type TierConfig } from "@/lib/stripe/prices";
import { SiteShell } from "@/components/marketing/site-shell";
import { FaqAccordion } from "@/components/marketing/faq-accordion";
import { FitDial } from "@/components/marketing/fit-dial";
import type { Metadata } from "next";
import { FilmSection } from "@/components/marketing/film-section";
import { OneChairStory, OCS_BOOT } from "@/components/marketing/one-chair/one-chair-story";
import { DemoBand } from "@/components/marketing/demo-band";
import { CtaBand } from "@/components/marketing/cta-band";
import { RoiCalculator, type RoiInitial } from "@/components/marketing/roi-calculator";
import { CORPORATE_FUNCTIONS } from "@/lib/corporate/functions";
import { DEMO_URL } from "@/lib/marketing/demo";
import { JsonLd } from "@/components/seo/json-ld";
import { SoftwareAppJsonLd } from "@/components/seo/software-app-jsonld";
import { faqPageJsonLd } from "@/components/seo/schema";

export const metadata: Metadata = {
  alternates: { canonical: "/for-dental-groups" },
  title: "Dental Group Hiring Platform: Flat-Fee Job Board for Multi-Location Practices",
  description:
    "DSO Hire is the flat-fee dental hiring platform built for multi-location dental groups, DSOs and independent multi-practice owners alike. Post across every location for one flat monthly fee: no per-listing fees, no 20–30% placement fees, no recruiter middlemen. Team accounts and an applicant pipeline built for the way dental groups actually hire.",
  keywords: [
    "dental group hiring",
    "DSO hiring",
    "multi-location dental hiring",
    "multi-practice dental recruiting",
    "dental support organization recruiting",
    "flat-fee dental job board",
    "no placement fees dental hiring",
    "dental ATS for groups and DSOs",
  ],
};

export default async function ForDsosPage({
  searchParams,
}: {
  searchParams: Promise<RoiInitial>;
}) {
  const initial = await searchParams;
  const tiers = getAllTiers();
  const entryPrice = Math.min(...tiers.map((t) => t.monthlyPrice));
  return (
    <SiteShell ctaIntent="dso">
      <SoftwareAppJsonLd />
      <div className="mk-numbered">
      <Hero entryPrice={entryPrice} />
      </div>
      {/* Boot: opt into the pinned layout before first paint when motion is allowed. */}
      <script dangerouslySetInnerHTML={{ __html: OCS_BOOT }} />
      <OneChairStory />
      <div className="mk-numbered">
      <FilmSection
        eyebrow="Prefer to watch?"
        headline="The same hire, in two minutes."
        sub="Follow a Denver hygiene chair through the whole platform: the posting drafts itself, PracticeFit builds the short list, your team works one pipeline, and the offer routes to the right approver."
        src="/media/marketing/dso-video-16x9.mp4"
        poster="/media/marketing/dso-video-poster.jpg"
      />
      <RoiCalculator
        id="calculator"
        eyebrow="Run your numbers"
        heading="What does hiring cost your group today?"
        className="px-6 sm:px-14 py-24 sm:py-28 max-w-[1240px] mx-auto"
        initial={initial}
        tiers={tiers.map((t) => ({
          id: t.id,
          name: t.name,
          annualMonthly: t.annualMonthlyEquivalent,
          maxActiveJobs: t.maxActiveJobs,
        }))}
      />
      <PracticeFitBand />
      <FeatureShowcase />
      <DemoBand />
      <PricingTeaser />
      <FAQ />
      <CtaBand
        title={
"Stop paying per hire. Start hiring per location."
        }
        sub="Look around the live product first, start posting today, or have us walk you through it. Whichever pace suits your group."
        sourceContext={{ page: "for-dental-groups" }}
      />
      </div>
    </SiteShell>
  );
}

/* ═══════════════════════════════════════════════════════
   HERO
   Text-led on purpose: the object (the hiring board) is the scroll story
   right below, and its top edge rises into view from here.
═══════════════════════════════════════════════════════ */

function Hero({ entryPrice }: { entryPrice: number }) {
  return (
    <section className="relative pt-[140px] pb-10 lg:pb-6 px-6 sm:px-14">
      <div className="relative max-w-[1240px] mx-auto">
        <Eyebrow as="p" className="mk-hero text-heritage-deep mb-8">
          Built for multi-location dental groups
        </Eyebrow>

        <h1
          style={{ "--mk-delay": "60ms" } as React.CSSProperties}
          className="mk-hero text-4xl sm:text-5xl md:text-7xl lg:text-[4.444rem] font-extrabold tracking-[-0.035em] leading-[1.02] text-ink mb-10 sm:mb-12 text-balance max-w-[1000px]"
        >
          Every practice. Every role. One pipeline.
        </h1>

        <div
          className="mk-hero grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_auto] gap-8 lg:gap-16 lg:items-end"
          style={{ "--mk-delay": "130ms" } as React.CSSProperties}
        >
          <p className="text-lg sm:text-xl text-slate-body leading-relaxed text-pretty max-w-[620px]">
            One flat monthly fee covers every location you run, from a
            handful of practices to a national DSO. No per-listing charges,
            no 20 to 30% placement fees, no recruiter in the middle.
          </p>

          <div>
            <div className="flex flex-wrap items-center gap-3.5 mb-4">
              <Button asChild variant="heritage" size="xl" className="btn-lift">
                <a href={DEMO_URL} target="_blank" rel="noopener">
                  See it live, no sign-up
                  <ArrowUpRight className="size-4" />
                </a>
              </Button>
              <Button asChild variant="outline" size="xl" className="btn-lift">
                <Link href="/employer/sign-up">
                  Start posting jobs
                  <ArrowRight className="size-3.5" />
                </Link>
              </Button>
            </div>
            <p className="text-sm text-slate-meta">
              Plans from <span className="text-ink font-semibold tabular">${entryPrice}/mo</span>. Cancel anytime.{" "}
              <Link href="#calculator" className="font-semibold text-heritage-deep hover:text-ink transition-colors">
                Run your numbers
              </Link>
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
/* ═══════════════════════════════════════════════════════
   PRACTICEFIT BAND — #115 FOH-1
   The moat, finally shown moving: a real-looking fit score assembling
   itself (FitDial client primitive). Employer-voiced. White band breaks
   the ivory→cream section rhythm on purpose (review §1.2a).
═══════════════════════════════════════════════════════ */

function PracticeFitBand() {
  return (
    <section className="bg-card border-y border-[var(--rule)] px-6 sm:px-14 py-24">
      <div className="max-w-[1240px] mx-auto grid grid-cols-1 lg:grid-cols-[1.05fr_1fr] gap-14 lg:gap-20 items-center">
        <div>
          {/* The wordmark IS the eyebrow — large and load-bearing. (It embeds
              its own sparkle mark; never pair it with a standalone mark.) */}
          <div data-reveal className="mb-5">
            <PracticeFitWordmark surface="light" tm className="text-[1.667rem]" />
          </div>
          <h2
            data-reveal
            style={{ "--mk-delay": "70ms" } as React.CSSProperties}
            className="text-3xl sm:text-5xl font-extrabold tracking-[-1.6px] leading-[1.1] text-ink max-w-[640px] mb-6"
          >
            Applicants, ranked by how they&apos;d actually fit your practice.
          </h2>
          <p
            data-reveal
            style={{ "--mk-delay": "140ms" } as React.CSSProperties}
            className="text-base text-slate-body leading-[1.7] max-w-[560px] mb-7"
          >
            Not keyword matching: a two-sided fit model built only for
            dentistry. Schedule overlap, PMS fluency, clinical mix, pace and
            culture: every applicant lands in your pipeline already scored, so
            your team starts with the strongest fits instead of a stack of
            resumes. Included on every tier.
          </p>

          {/* Co-brand: the corporate half of the engine. */}
          <div
            data-reveal
            style={{ "--mk-delay": "180ms" } as React.CSSProperties}
            className="flex flex-wrap items-center gap-x-3 gap-y-2 border-l-2 border-heritage bg-cream/70 px-5 py-4 mb-8 max-w-[560px]"
          >
            <DsoFitWordmark surface="light" tm className="text-[0.944rem]" />
            <span className="text-xs text-slate-body leading-snug">
              Hiring for HQ too? The same engine scores corporate candidates
              (finance, ops, marketing, HR):{" "}
              <Link
                href="/for-corporate"
                className="font-semibold text-heritage-deep hover:text-ink transition-colors underline underline-offset-2"
              >
                see DSOFit for corporate roles
              </Link>
              .
            </span>
          </div>

          <Link
            data-reveal
            style={{ "--mk-delay": "220ms" } as React.CSSProperties}
            href="#pricing"
            className="inline-flex items-center gap-2.5 px-7 py-3.5 bg-primary text-primary-foreground text-sm font-bold hover:bg-primary/90 transition-colors"
          >
            See It On Your Openings
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        {/* Right: the dial framed as the actual product surface — an
            applicant card your team sees, not an abstract gauge. */}
        <div data-reveal style={{ "--mk-delay": "180ms" } as React.CSSProperties}>
          <div
            className="bg-card border border-[var(--rule-strong)] overflow-hidden"
            style={{
              boxShadow:
                "0 30px 60px -30px rgba(7,15,28,0.18), 0 10px 24px -12px rgba(7,15,28,0.10)",
            }}
          >
            <div className="flex items-start justify-between gap-4 px-6 py-4 bg-cream border-b border-[var(--rule)]">
              <div className="min-w-0">
                <Eyebrow className="text-2xs text-heritage-deep mb-1">
                  New Applicant · Hygienist · Maple &amp; 3rd
                </Eyebrow>
                <div className="text-[0.889rem] font-bold tracking-[-0.3px] text-ink leading-tight">
                  Sarah Chen, RDH
                </div>
                <div className="text-xs text-slate-body mt-0.5 tabular">
                  7 yrs · Eaglesoft · Westerville, OH
                </div>
              </div>
              <Tag tone="heritage" className="shrink-0">
                Strong Match
              </Tag>
            </div>
            <div className="px-6 sm:px-8 py-8">
              <FitDial
                score={92}
                caption="Strong match"
                dimensions={[
                  { label: "Schedule overlap", value: 94 },
                  { label: "PMS fluency", value: 88 },
                  { label: "Clinical mix", value: 91 },
                  { label: "Pace & culture", value: 86 },
                ]}
              />
            </div>
            <div className="px-6 py-4 border-t border-[var(--rule)] bg-cream/50 text-xs text-slate-body leading-relaxed">
              <strong className="text-heritage-deep font-bold">Why this match:</strong>{" "}
              4-day week lines up with the schedule · Eaglesoft is her daily
              driver · recall-heavy hygiene mix matches the book.
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

/* ═══════════════════════════════════════════════════════
   FEATURE SHOWCASE
   2-3 split: top row carries the two most-visual features (AI JD generator
   + kanban realtime), bottom row carries the three supporting depth
   features. Cream background contrasts the white sections that bracket it.
═══════════════════════════════════════════════════════ */

interface ShowcaseFeature {
  icon: React.ComponentType<{ className?: string }>;
  title: React.ReactNode;
  body: string;
  status: "now" | "h2-2026";
}

const SHOWCASE_TOP: ShowcaseFeature[] = [
  {
    icon: PracticeFitMark,
    title: (
      <span className="inline-flex flex-wrap items-center gap-1.5">
        <PracticeFitWordmark surface="light" tm className="text-[1rem]" />
        <span>matching</span>
      </span>
    ),
    body: "A five-minute, two-sided assessment captures what no resume can (work pace, mentorship, culture, schedule), and our proprietary dental fit score ranks every applicant against the role on it, plus real commute distance, PMS fluency, licensure, certifications, and specialty. Your strongest matches surface first, not your most recent.",
    status: "now",
  },
  {
    icon: DsoFitMark,
    title: (
      <span className="inline-flex flex-wrap items-center gap-1.5">
        <DsoFitWordmark surface="light" tm className="text-[1rem]" />
        <span>for corporate hiring</span>
      </span>
    ),
    body: `The back-office half of the engine. Finance, ops, marketing, HR, IT: ${CORPORATE_FUNCTIONS.length} corporate functions scored on seniority, multi-site scale, dental-domain depth, and leadership scope. Pair it with a confidential search to quietly run a CFO or COO replacement only your inner circle can see.`,
    status: "now",
  },
  {
    icon: Columns3,
    title: "Pipeline kanban with real-time team sync",
    body: "Drag candidates through New → Screening → Interview → Offer → Hired. When one teammate moves a card, everyone sees it within half a second. Bulk actions, multi-card drag, @mention comments. No refresh, no email chains.",
    status: "now",
  },
];

const SHOWCASE_BOTTOM: ShowcaseFeature[] = [
  {
    icon: Workflow,
    title: "Automations + drip sequences",
    body: "If-this-then-that rules on your pipeline (auto-message on stage change, nudge idle candidates, notify teammates), plus multi-step drip sequences that keep silver-medal candidates warm without anyone remembering to follow up.",
    status: "now",
  },
  {
    icon: FileSignature,
    title: "Offers with approval chains + comp guardrails",
    body: "Templated offer letters sent on a secure accept/decline link. Out-of-range or above-ceiling offers route to owner sign-off automatically, and every send is snapshotted as the legal record.",
    status: "now",
  },
  {
    icon: ShieldCheck,
    title: "Per-teammate permissions + confidential searches",
    body: "Dentrix-style control: tune exactly what each recruiter or hiring manager can see and do, down to hiding pay fields, and restrict sensitive searches to the people on them. Every change audit-logged.",
    status: "now",
  },
  {
    icon: Search,
    title: "Talent Pool sourcing",
    body: "Search opt-in candidates with boolean queries and reach out before they apply. Save the best to your group's pool and rank them by PracticeFit against any open role.",
    status: "now",
  },
  {
    icon: ClipboardList,
    title: "Screening library + role scorecards",
    body: "130+ curated screening questions across clinical and corporate roles, knockout rules included. Then score finalists with multi-reviewer, role-specific scorecards that roll up automatically.",
    status: "now",
  },
  {
    icon: Wand2,
    title: "AI that speaks dental",
    body: "A JD generator that knows DDS, RDH, EFDA, and perio. AI-suggested rejection reasons that stay compliant. An in-app assistant that answers from your live data. All dental-tuned, all included.",
    status: "now",
  },
];

function FeatureShowcase() {
  return (
    <section className="bg-cream border-y border-[var(--rule)] px-6 sm:px-14 py-28">
      <div className="max-w-[1240px] mx-auto">
        <SectionEyebrow>The Product</SectionEyebrow>
        <SectionHeadline>
          Built for how dental hiring actually works.
        </SectionHeadline>
        <SectionSub>
          A full dental hiring platform (applicant pipeline, candidate
          sourcing, matching, and dental-specific tooling) with the same
          feature depth at every paid tier.
        </SectionSub>

        {/* Top row — 3 columns, the headline features */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mt-12">
          {SHOWCASE_TOP.map((f, i) => (
            <FeatureCard key={i} feature={f} />
          ))}
        </div>

        {/* Bottom row — 3 columns, supporting depth features */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mt-6">
          {SHOWCASE_BOTTOM.map((f, i) => (
            <FeatureCard key={i} feature={f} />
          ))}
        </div>
      </div>
    </section>
  );
}

function FeatureCard({ feature }: { feature: ShowcaseFeature }) {
  const Icon = feature.icon;
  const isLive = feature.status === "now";
  return (
    <div
      className="relative bg-card border border-[var(--rule)] p-7 flex flex-col motion-safe:transition-all motion-safe:duration-200 motion-safe:hover:-translate-y-1 hover:border-[var(--rule-strong)] hover:shadow-3"
    >
      {/* Status pill */}
      <Tag
        tone={isLive ? "heritage" : "neutral"}
        className="absolute top-5 right-5"
      >
        {isLive ? "Available now" : "On the roadmap"}
      </Tag>

      {/* Heritage-tinted icon square */}
      <span
        className="inline-flex items-center justify-center w-10 h-10 mb-5 text-heritage-deep"
        style={{ background: "var(--heritage-tint)" }}
        aria-hidden
      >
        <Icon className="h-5 w-5" />
      </span>

      <div className="text-[1rem] font-extrabold tracking-[-0.4px] text-ink mb-2.5 leading-tight pr-20">
        {feature.title}
      </div>
      <p className="text-sm text-slate-body leading-[1.65]">
        {feature.body}
      </p>
    </div>
  );
}

/* ═══════════════════════════════════════════════════════
   PRICING — driven from src/lib/stripe/prices.ts
═══════════════════════════════════════════════════════ */

function PricingTeaser() {
  const tiers = getAllTiers();
  return (
    <section id="pricing" className="bg-card border-t border-[var(--rule)] px-6 sm:px-14 py-28">
      <div className="max-w-[1240px] mx-auto">
        <SectionEyebrow>Pricing</SectionEyebrow>
        <SectionHeadline>One flat fee. Sized to your footprint.</SectionHeadline>
        <SectionSub>
          Pick the tier that matches your practice count. Cancel or change tiers anytime.
        </SectionSub>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-px bg-[var(--rule)] border border-[var(--rule)] mt-10">
          {tiers.map((tier) => (
            <PricingTier key={tier.id} tier={tier} />
          ))}
        </div>

        <p className="mt-10 text-sm text-slate-body text-center leading-relaxed">
          All tiers include multi-location posting, candidate dashboards, and
          Stripe-secured billing.{" "}
          <strong className="text-ink font-bold">
            No per-listing fees. No placement fees. Ever.
          </strong>
        </p>
      </div>
    </section>
  );
}

function PricingTier({ tier }: { tier: TierConfig }) {
  // Mirrors the /pricing page TierCard exactly — Growth column fills navy with
  // ivory text, heritage-green floating "Most Popular" pill above the card, and
  // a heritage-green CTA button. Non-featured cards lift on hover for parity
  // with the rest of the marketing surfaces.
  const isFeatured = tier.badge === "Our pick";
  return (
    <div
      className={`relative p-9 flex flex-col motion-safe:transition-all motion-safe:duration-200 ${
        isFeatured
          ? "bg-hero text-hero-foreground"
          : "bg-card text-ink motion-safe:hover:-translate-y-1 hover:shadow-2 hover:bg-cream/30"
      }`}
    >
      {isFeatured && (
        <div className="absolute -top-3 left-1/2 -translate-x-1/2 px-3 py-1 bg-heritage text-primary-foreground text-xs font-semibold whitespace-nowrap z-10">
          Our pick for multi-region groups
        </div>
      )}

      <div
        className={`text-2xl font-extrabold tracking-[-0.6px] mb-2 ${
          isFeatured ? "text-hero-foreground" : "text-ink"
        }`}
      >
        {tier.name}
      </div>
      <div
        className={`text-xs mb-6 min-h-[34px] leading-snug ${
          isFeatured ? "text-hero-foreground/70" : "text-slate-body"
        }`}
      >
        {tier.tagline}
      </div>

      <div className="flex items-baseline gap-1.5 mb-1.5">
        <div
          className={`text-[2.222rem] font-extrabold tracking-[-1.5px] leading-none tabular ${
            isFeatured ? "text-hero-foreground" : "text-ink"
          }`}
        >
          ${tier.monthlyPrice.toLocaleString()}
        </div>
        <div
          className={`text-sm font-medium ${
            isFeatured ? "text-hero-foreground/70" : "text-slate-body"
          }`}
        >
          / month
        </div>
      </div>
      <div
        className={`text-xs tracking-[0.4px] mb-7 min-h-[32px] leading-[1.45] ${
          isFeatured ? "text-hero-foreground/60" : "text-slate-meta"
        }`}
      >
        {tier.id === "solo" && "For privately-owned 2–5 location groups"}
        {tier.id === "growth" && "Up to 20 listings for regional groups"}
        {tier.id === "scale" && "Up to 100 listings + per-location analytics"}
        {tier.id === "enterprise" && "Account management included"}
      </div>

      <Link
        href={`/employer/sign-up?tier=${tier.id}`}
        className={`block text-center px-4 py-3.5 text-sm font-bold mb-6 transition-colors border ${
          isFeatured
            ? "bg-heritage text-primary-foreground border-heritage hover:bg-heritage-deep hover:border-heritage-deep"
            : "bg-ivory text-ink border-[var(--rule-strong)] hover:bg-primary hover:text-primary-foreground hover:border-ink"
        }`}
      >
        {tier.id === "solo" && "Start with Solo"}
        {tier.id === "growth" && "Choose Growth"}
        {tier.id === "scale" && "Choose Scale"}
        {tier.id === "enterprise" && "Contact Sales"}
      </Link>

      <ul
        className={`list-none border-t pt-4 ${
          isFeatured ? "border-hero-foreground/15" : "border-[var(--rule)]"
        }`}
      >
        {tier.features.map((feature, i) => (
          <li
            key={i}
            className={`text-xs py-1.5 flex items-start gap-2 leading-snug ${
              isFeatured ? "text-hero-foreground/90" : "text-ink"
            }`}
          >
            <span className="text-heritage-light font-extrabold flex-shrink-0">✓</span>
            <span>{feature}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/* ═══════════════════════════════════════════════════════
   FAQ — employer-buying questions
═══════════════════════════════════════════════════════ */

const FAQ_ITEMS = [
  {
    q: "What does the subscription actually cover?",
    a: "Multi-location job postings, the full applicant pipeline with kanban + scorecards + team comments, candidate dashboards, branded company page, application + candidate data exports for your HR records, and Stripe-secured billing. Pricing scales with your practice count; features are the same depth at every paid tier. Active-listing caps are tier-based: Solo up to 5, Growth up to 20, Scale up to 100, Enterprise unlimited. Hiring itself is never capped: applications, hires, and hiring managers are unlimited on every tier.",
  },
  {
    q: "Can we try it before we pay?",
    a: "Yes. The live demo signs you into a working dental group account with sample data: the pipeline, PracticeFit scores, offers, and analytics are all the real product, just read-only. No sign-up and no sales call. When you're ready for your own account, plans start month to month.",
  },
  {
    q: "Can I cancel or change tiers anytime?",
    a: "Yes. Change tiers or cancel from your billing settings; Stripe handles prorated billing automatically, and you keep access through the end of your current billing period. No retention call, no penalty.",
  },
  {
    q: "How does multi-location posting actually work?",
    a: "Write the job description once and select which of your practices it applies to in a single flow. We render a per-location listing for each, so candidates see the role at the location they're searching for, without you re-entering the same job. Posting to one practice or fifteen takes the same amount of time.",
  },
  {
    q: "Can I add my team (recruiters, regional managers, office managers)?",
    a: "Yes. Solo includes 5 admin seats and Growth includes 15; Scale includes 50 and Enterprise is unlimited. Hiring managers can be scoped to specific locations so they only see and act on what's relevant to them; admins see the whole group. Adding teammates doesn't change your billing; seat counts are bundled into the tier.",
  },
  {
    q: "Do you take a placement fee?",
    a: "Never. The monthly subscription is the entire cost: we don't take a cut of placements, and we don't charge per listing. Hire whoever applies, keep 100% of their first-year salary.",
  },
  {
    q: "How fast can we get started?",
    a: "Same day. Sign up, pay through Stripe, add your locations, and publish. There's no implementation project, no setup fee, and no sales call required. Want to look first? The live demo opens with no sign-up.",
  },
  {
    q: "What about Indeed, LinkedIn, and the other major job boards?",
    a: "Today, every DSO Hire job is searchable on the platform and indexed by Google for Jobs. A syndication feed for aggregators like Indeed is built and switches on as our first employer listings go live. Until it does, you can cross-post anywhere using the listing copy we generate.",
  },
];

function FAQ() {
  return (
    <section className="bg-cream border-y border-[var(--rule)] px-6 sm:px-14 pt-24 pb-24">
      {/* FAQPage markup from the same FAQ_ITEMS the accordion renders. */}
      <JsonLd data={faqPageJsonLd(FAQ_ITEMS)} />
      <div className="max-w-[860px] mx-auto">
        <Eyebrow data-kick className="text-heritage-deep mb-3.5">
          FAQ
        </Eyebrow>
        <h2 className="text-3xl sm:text-5xl font-extrabold tracking-[-1.6px] leading-[1.1] text-ink mb-12">
          Operator questions, answered straight.
        </h2>
        <FaqAccordion items={FAQ_ITEMS} />
      </div>
    </section>
  );
}

/* ═══════════════════════════════════════════════════════
   SECTION HELPERS
═══════════════════════════════════════════════════════ */

function SectionEyebrow({ children }: { children: React.ReactNode }) {
  return <Eyebrow data-kick className="text-heritage-deep mb-3.5">{children}</Eyebrow>;
}

function SectionHeadline({ children }: { children: React.ReactNode }) {
  return (
    <h2 className="text-3xl sm:text-5xl font-extrabold tracking-[-1.6px] leading-[1.1] text-ink max-w-[720px] mb-4">
      {children}
    </h2>
  );
}

function SectionSub({ children }: { children: React.ReactNode }) {
  return (
    <p className="text-base text-slate-body max-w-[620px] leading-[1.7]">
      {children}
    </p>
  );
}
