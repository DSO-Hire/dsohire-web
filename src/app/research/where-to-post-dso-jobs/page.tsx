/**
 * /research/where-to-post-dso-jobs: DSO Hire Research, Nº 3.
 *
 * Answers the search "where to post a job for a dental service
 * organization" directly, then compares channels by how they charge.
 *
 * Facts re-checked against each vendor's own page on 2026-12-08:
 *   DentalPost $259/mo, one active post at a time, $149/mo resume search,
 *   corporate page names DSOs and offers volume packages; DirectDental no
 *   placement fees, Clinical $399/mo + $199 per added location (same as the
 *   2026-10-19 dossier quote in docs/research/staffing-agency-costs-2026.md);
 *   Indeed free posts + per-job sponsored minimum, PPSA auto-enrollment (help
 *   article); LinkedIn one free post at a time, $10/day x 30 days = $300 or
 *   less (now on the Hiring Pro pricing page); Jobley (brand name; its site is
 *   hosted at us.job-medley.com), free to post and pay per hire ($5,600 dentist FT, $3,600
 *   hygienist FT, $1,800 assistant FT, $1,500 receptionist FT).
 * Not verified: ADA CareerCenter prices (careercenter.ada.org returned 403),
 * so the page names it without a price. Tempfind left out: its pricing is
 * in CAD and its US availability is unconfirmed.
 *
 * Competitor naming is allowed here (research pages only), quoting each
 * vendor's own page with the access date. Do not add a number that is not
 * in SOURCES.
 */

import Link from "next/link";
import type { Metadata } from "next";
import { Cite } from "@/components/research/cite";
import { DataTable } from "@/components/research/data-table";
import { KeyFindings } from "@/components/research/key-findings";
import { RelatedReports } from "@/components/research/related-reports";
import {
  Prose,
  ReportFaq,
  ReportSection,
  ReportShell,
} from "@/components/research/report-shell";
import { researchRobots } from "@/lib/research/config";
import {
  HIRING_SHORTAGE_2026,
  researchPath,
  STAFFING_COSTS_2026,
  WHERE_TO_POST_2026 as REPORT,
  type ResearchSource,
} from "@/lib/research/reports";
import { PRICING_TIERS } from "@/lib/stripe/prices";

const PATH = researchPath(REPORT.slug);

export const metadata: Metadata = {
  title: { absolute: `${REPORT.title} | DSO Hire Research` },
  description: REPORT.description,
  alternates: { canonical: PATH },
  robots: researchRobots(),
  authors: [{ name: REPORT.author.name }],
  openGraph: {
    title: REPORT.title,
    description: REPORT.description,
    url: `https://dsohire.com${PATH}`,
    type: "article",
    publishedTime: REPORT.datePublished,
    modifiedTime: REPORT.dateModified,
    authors: [REPORT.author.name],
  },
};

const VENDOR = "Vendor, describing its own prices";

const SOURCES: ResearchSource[] = [
  /* 1 */ { label: "DentalPost, Dental Hiring (pricing and FAQ)", url: "https://www.dentalpost.net/dental-hiring/", kind: VENDOR },
  /* 2 */ { label: "DentalPost, Corporate Recruiting", url: "https://info.dentalpost.net/corporate-recruiting/", kind: VENDOR },
  /* 3 */ { label: "DirectDental, Pricing and Plans", url: "https://www.directdental.com/pricing", kind: VENDOR },
  /* 4 */ { label: "DirectDental, home page", url: "https://www.directdental.com/", kind: VENDOR },
  /* 5 */ { label: "Indeed, Hire: Pricing", url: "https://www.indeed.com/hire/pricing", kind: VENDOR },
  /* 6 */ { label: "Indeed Help Center, Pay Per Started Application (PPSA) overview", url: "https://www.indeed.com/help/employers/articles/pay-per-started-application-ppsa-overview", kind: VENDOR },
  /* 7 */ { label: "LinkedIn Help, Post a job on LinkedIn", url: "https://www.linkedin.com/help/linkedin/answer/a517545", kind: VENDOR },
  /* 8 */ { label: "LinkedIn, Hiring Pro pricing overview", url: "https://business.linkedin.com/hire/hiring-pro/pricing", kind: VENDOR },
  /* 9 */ { label: "Jobley, Dental job board and prices (hosted at us.job-medley.com)", url: "https://us.job-medley.com/employer-dental/", kind: VENDOR },
  /* 10 */ { label: "Jobley, home page (hosted at us.job-medley.com)", url: "https://us.job-medley.com/", kind: VENDOR },
  /* 11 */ { label: "American Dental Association, ADA CareerCenter", url: "https://careercenter.ada.org/", kind: "Association job board (prices not verified; page refused automated access)" },
  /* 12 */ { label: "Google Search Central, Job posting (JobPosting) structured data", url: "https://developers.google.com/search/docs/appearance/structured-data/job-posting", kind: "Search engine documentation" },
  /* 13 */ { label: "DSO Hire, Pricing", url: "https://dsohire.com/pricing", kind: "DSO Hire (the publisher of this report), describing its own prices" },
];

const usd = (n: number) =>
  n.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });

const solo = PRICING_TIERS.solo;
const growth = PRICING_TIERS.growth;
const enterprise = PRICING_TIERS.enterprise;

/** Ten open roles, one at each of ten locations. DSO Hire calculation on list prices. */
const TEN_ROLES = {
  dentalPost: 259 * 10,
  directDental: 399 + 9 * 199,
  linkedIn: 300 * 10,
};

/** Re-check every price on this page each quarter; next due March 2027. */
const LAST_CHECKED = "December 8, 2026";

const FAQ = [
  {
    q: "Where should a dental service organization post a job?",
    a: "Most dental groups post in three places: a dental channel that dental candidates search (a dental job board such as DentalPost or the ADA CareerCenter, or a hiring platform built for multi-location groups such as DSO Hire or DirectDental), a general job board such as Indeed or LinkedIn for extra reach, and their own careers page, marked up so Google for Jobs shows every opening for free. Pay-per-hire marketplaces such as Jobley are a fourth option for groups that hire rarely.",
  },
  {
    q: "How much does it cost to post a dental job?",
    a: `List prices checked ${LAST_CHECKED}: DentalPost charges $259 a month for one active job post at a time. DirectDental's Clinical plan is $399 a month plus $199 for each added location. Indeed lets many jobs post free and sells sponsorship billed per started application. LinkedIn allows one free job at a time; its own example of a promoted post is $10 a day for 30 days, $300 or less. Jobley is free to post and charges per hire, for example $3,600 for a full-time hygienist.`,
  },
  {
    q: "What is the cheapest way to post jobs for many dental locations?",
    a: `It depends on how the channel charges. Per-post pricing grows with every open role, per-location pricing grows with every office, and flat pricing does not grow until you pass a plan limit. At list prices, ten open roles at ten locations come to about ${usd(TEN_ROLES.dentalPost)} a month on DentalPost (one subscription per active post), ${usd(TEN_ROLES.directDental)} a month on DirectDental's Clinical plan, and ${usd(growth.monthlyPrice)} a month on DSO Hire's ${growth.name} plan, which allows up to ${growth.maxActiveJobs} active listings. These are DSO Hire calculations; volume deals may be lower.`,
  },
  {
    q: "What should a multi-location dental group look for in a job posting channel?",
    a: "Five things: whether the cost rises with each opening or office, whether every location's roles and candidates live in one pipeline, whether each office's hiring manager can be limited to their own location, whether jobs reach Google for Jobs and your own careers page, and whether you pay a fee when you hire.",
  },
  {
    q: "Can a dental group get its jobs on Google for free?",
    a: "Yes. Google for Jobs reads JobPosting structured data from the page where a job is posted. If your careers page or hiring platform publishes that markup, your openings can appear in Google's job search at no cost. Google publishes the required fields in its Search Central documentation.",
  },
] as const;

export default function WhereToPostReport() {
  return (
    <ReportShell
      report={REPORT}
      kicker="DSO Hire Research · Nº 3 · December 2026"
      title="Where to post a job for a dental group or DSO."
      dek="Most dental groups post in three places: a dental channel, a general board for reach, and their own careers page on Google for Jobs. For a group hiring across several offices, the bigger decision is how each channel charges."
      sources={SOURCES}
      accessed={LAST_CHECKED}
      cta={{
        title: "One board for every office, one flat price.",
        sub: "See your locations, roles and candidates in one pipeline, with no placement fees. Live demo, no sign-up.",
      }}
      methodology={
        <>
          <p>
            Every price in this report was read on the vendor&rsquo;s own page on{" "}
            {LAST_CHECKED}, and we re-check them every quarter. We left out figures that
            appeared only in search snippets or third-party roundups. The ADA CareerCenter
            refused automated access that day, so we name it without a price. Tempfind, which
            also appears in searches like this one, is left out because its published prices
            are in Canadian dollars and we could not confirm it operates in the US.
          </p>
          <p>
            Lines labeled <strong>DSO Hire calculation</strong>{" "}are our arithmetic on list
            prices, with the assumption stated. Several vendors offer volume packages for
            DSOs that they do not publish, so treat these as list-price ceilings, not quotes.
          </p>
          <p>
            We sell hiring software to dental groups, and DSO Hire is one of the options in
            this report. We list our own prices from our pricing page and say where another
            channel is the better fit. If a price here is out of date, tell us and we will
            correct it.
          </p>
        </>
      }
    >
      <Prose>
        <p>
          <strong>The short answer.</strong>{" "}A dental group or DSO usually posts in three
          places:
        </p>
      </Prose>
      <div className="max-w-[720px] text-base leading-[1.75] text-slate-body [&_strong]:text-ink [&_strong]:font-bold">
          <ol className="mt-4 space-y-2 list-decimal pl-6 marker:font-bold marker:text-ink">
          <li>
            <strong>A dental channel</strong>{" "}that dental candidates search: a dental job
            board, or a hiring platform built for multi-location groups.
          </li>
          <li>
            <strong>A general job board</strong>{" "}such as Indeed or LinkedIn, for extra reach.
          </li>
          <li>
            <strong>Your own careers page</strong>, marked up so Google for Jobs lists every
            opening for free.<Cite n={12} />
          </li>
          </ol>
      </div>
      <Prose>
        <p className="mt-5">
          For one office hiring one hygienist, almost any channel works. For a group with
          openings at ten offices, the bill depends on whether a channel charges per post, per
          location, per click, per hire, or a flat fee. That is where most of the difference
          is.
        </p>
      </Prose>

      <div className="mt-12">
        <KeyFindings
          findings={[
            <>
              <strong>At ten open roles across ten offices, list prices range widely:</strong>{" "}
              about {usd(TEN_ROLES.directDental)} to {usd(TEN_ROLES.linkedIn)} a month on
              per-location and per-post channels, against {usd(growth.monthlyPrice)} on a flat
              plan (DSO Hire calculation).<Cite n={[1, 3, 8, 13]} />
            </>,
            <>
              <strong>Dental job boards charge per active post.</strong>{" "}DentalPost is $259 a
              month for one active job post at a time, with volume packages for DSOs by
              inquiry.<Cite n={[1, 2]} />
            </>,
            <>
              <strong>General boards start free and charge for reach.</strong>{" "}Indeed lets
              many jobs post free and bills sponsored jobs per started application.
              <Cite n={[5, 6]} />{" "}LinkedIn allows one free job at a time.<Cite n={7} />
            </>,
            <>
              <strong>Pay-per-hire costs nothing until you hire.</strong>{" "}Jobley charges
              $3,600 per full-time hygienist and $5,600 per full-time dentist.<Cite n={9} />
            </>,
            <>
              <strong>Google for Jobs is free.</strong>{" "}It reads JobPosting structured data
              from the page where the job is posted.<Cite n={12} />
            </>,
          ]}
        />
      </div>

      {/* ── 1. Cost across many offices ───────────────────────────── */}
      <ReportSection
        id="cost-at-scale"
        kicker="01 · Many offices"
        title="For a group, how a channel charges matters more than its price."
      >
        <Prose>
          <p>
            Per-post pricing grows with every open role. Per-location pricing grows with every
            office. Per-click and per-application pricing grows with demand for the job.
            Per-hire pricing grows with every person you hire. A flat plan stays flat until you
            pass its listing limit. Here is what that looks like for a group with one opening
            at each of ten offices.
          </p>
        </Prose>

        <DataTable
          caption="Ten open roles, one at each of ten offices, by pricing model (DSO Hire calculation on list prices)"
          minWidth="680px"
          columns={[
            { header: "Pricing model" },
            { header: "Example" },
            { header: "Ten roles, ten offices", numeric: true },
          ]}
          rows={[
            [
              "Per active post",
              <>DentalPost, $259/mo per post<Cite n={1} /></>,
              `${usd(TEN_ROLES.dentalPost)}/mo`,
            ],
            [
              "Per location",
              <>DirectDental Clinical, $399/mo + $199 per added location<Cite n={3} /></>,
              `${usd(TEN_ROLES.directDental)}/mo`,
            ],
            [
              "Daily budget per post",
              <>LinkedIn, $10/day for 30 days is $300 or less<Cite n={8} /></>,
              `up to ${usd(TEN_ROLES.linkedIn)}/mo`,
            ],
            [
              "Per started application",
              <>Indeed Sponsored Jobs; many jobs post free<Cite n={[5, 6]} /></>,
              "Varies by job",
            ],
            [
              "Per hire",
              <>Jobley, $3,600 per full-time hygienist<Cite n={9} /></>,
              "$0 until you hire",
            ],
            [
              "Flat monthly",
              <>DSO Hire {growth.name}, up to {growth.maxActiveJobs} active listings<Cite n={13} /></>,
              `${usd(growth.monthlyPrice)}/mo`,
            ],
          ]}
          footnote={
            <>
              DentalPost assumes one subscription per active post, since its page says each
              covers one active post at a time.<Cite n={1} />{" "}Volume packages for DSOs are not
              published, so real bills may be lower. DSO Hire is the publisher of this report.
            </>
          }
        />
      </ReportSection>

      {/* ── 2. What a group needs ─────────────────────────────────── */}
      <ReportSection
        id="checklist"
        kicker="02 · What to ask"
        title="Five questions to ask any channel before a group signs up."
      >
        <Prose>
          <ul>
            <li>
              <strong>Does the cost rise with each opening or each office?</strong>{" "}A group
              that hires all year should know how the bill grows, not just where it starts.
            </li>
            <li>
              <strong>Do all locations share one pipeline?</strong>{" "}Separate posts per office
              mean separate inboxes, and the same candidate applying to two offices shows up
              twice.
            </li>
            <li>
              <strong>Can each office&rsquo;s hiring manager see only their own location?</strong>{" "}
              Regional and corporate teams need the full view; an office manager usually
              should not.
            </li>
            <li>
              <strong>Do jobs reach Google for Jobs and your own careers page?</strong>{" "}That
              is free reach, and candidates trust a listing on your own site.<Cite n={12} />
            </li>
            <li>
              <strong>Is there a fee when you hire?</strong>{" "}Per-hire and placement fees can
              outweigh everything else for roles you fill often.
            </li>
          </ul>
        </Prose>
      </ReportSection>

      {/* ── 3. The channels ───────────────────────────────────────── */}
      <ReportSection
        id="options"
        kicker="03 · The channels"
        title="Where a dental group can post, and when each fits."
      >
        <Prose>
          <p>
            Prices are list prices from each vendor&rsquo;s own page, checked {LAST_CHECKED}.
          </p>
        </Prose>

        <DataTable
          caption={`Where a dental group can post a job (list prices, ${LAST_CHECKED})`}
          minWidth="760px"
          columns={[
            { header: "Channel" },
            { header: "Type" },
            { header: "How it charges" },
            { header: "Fits best when" },
          ]}
          rows={[
            [
              <>DSO Hire<Cite n={13} /></>,
              "Dental hiring platform for multi-location groups",
              `Flat monthly: ${usd(solo.monthlyPrice)} (${solo.maxActiveJobs} listings) to ${usd(enterprise.monthlyPrice)} (unlimited); no placement fees`,
              "Several offices are hiring and you want one pipeline at a price that does not rise with each opening",
            ],
            [
              <>DentalPost<Cite n={[1, 2]} /></>,
              "Dental job board",
              "$259/mo per active post; $149/mo resume search; DSO volume packages by inquiry",
              "You have a few openings and want a dental audience",
            ],
            [
              <>DirectDental<Cite n={[3, 4]} /></>,
              "Dental hiring platform",
              "Clinical $399/mo + $199 per added location; no placement fees",
              "You want postings sent to partner boards for you",
            ],
            [
              <>ADA CareerCenter<Cite n={11} /></>,
              "Association job board",
              "See its site (we could not check prices)",
              "You are hiring dentists and want the ADA audience",
            ],
            [
              <>Indeed<Cite n={[5, 6]} /></>,
              "General job board",
              "Many jobs free; sponsored jobs billed per started application, minimum set per job",
              "You want the widest reach, including non-dental roles",
            ],
            [
              <>LinkedIn<Cite n={[7, 8]} /></>,
              "General job board",
              "One free job at a time; promoted posts on a daily budget",
              "You are hiring office managers, regional and corporate roles",
            ],
            [
              <>Jobley<Cite n={[9, 10]} /></>,
              "Pay-per-hire marketplace",
              "Free to post; per full-time hire: dentist $5,600, hygienist $3,600, assistant $1,800, front desk $1,500",
              "You hire rarely and would rather pay only on success",
            ],
            [
              <>Your careers page + Google for Jobs<Cite n={12} /></>,
              "Free search listing",
              "Free with JobPosting structured data",
              "Always, alongside any paid channel",
            ],
          ]}
          footnote={
            <>
              Jobley prices part-time hires at half the full-time fee and refunds 90 to 50
              percent if a hire leaves within 30 days.<Cite n={9} />{" "}DSO Hire is the publisher
              of this report.
            </>
          }
        />
      </ReportSection>

      {/* ── 4. Google for Jobs ─────────────────────────────────────── */}
      <ReportSection
        id="google-for-jobs"
        kicker="04 · Free reach"
        title="Get every opening into Google for Jobs."
      >
        <Prose>
          <p>
            Google&rsquo;s job search shows postings from any site that publishes JobPosting
            structured data, at no cost to the employer.<Cite n={12} />{" "}The required fields
            are the title, description, date posted, hiring organization, and location; pay
            and an expiry date are recommended. Pages that list jobs without that markup are
            not eligible for Google&rsquo;s job search experience.
          </p>
          <p>
            Two ways to get there: add the markup to your own careers page, or post through a
            platform that publishes it for you on each job page. Either way, give each job one
            canonical page so Google does not see duplicates.
          </p>
        </Prose>
      </ReportSection>

      {/* ── 5. Where DSO Hire fits ─────────────────────────────────── */}
      <ReportSection
        id="dso-hire"
        kicker="05 · Where we fit"
        title="When DSO Hire is the right choice, and when it is not."
      >
        <Prose>
          <p>
            DSO Hire is built for groups hiring across several locations. Every plan is a flat
            monthly price with no placement fees, from {usd(solo.monthlyPrice)} a month ({solo.name}) to{" "}
            {usd(enterprise.monthlyPrice)} a month ({enterprise.name}).
          </p>
          <ul>
            <li>
              <strong>One pipeline for every office.</strong>{" "}All locations, roles and
              candidates on one board, with hiring managers limited to the locations they run.
            </li>
            <li>
              <strong>Free reach included.</strong>{" "}A careers page for your group, a widget
              for your own website, and Google for Jobs markup on each public job page.
            </li>
            <li>
              <strong>Fit scoring built for dentistry.</strong>{" "}Every application is scored
              against the practice&rsquo;s own profile, so the strongest candidates rise first.
            </li>
          </ul>
          <p className="mt-5">
            <strong>Choose something else</strong>{" "}if you fill one role a year (a single board
            post or a pay-per-hire marketplace will cost less), if you need temp shifts booked
            (we do not book shifts), or if you want the broadest general reach for non-dental
            roles (Indeed and LinkedIn are larger). <Link href="/pricing">See plan details</Link>.
          </p>
        </Prose>
      </ReportSection>

      <RelatedReports reports={[STAFFING_COSTS_2026, HIRING_SHORTAGE_2026]} />

      <ReportFaq items={FAQ} />
    </ReportShell>
  );
}
