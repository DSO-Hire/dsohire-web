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
 *   less (now on the Hiring Pro pricing page); Jobley, which now redirects to
 *   Job Medley, free to post and pay per hire ($5,600 dentist FT, $3,600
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
import { Callout } from "@/components/research/callout";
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
  /* 9 */ { label: "Job Medley (formerly Jobley), Hire dental professionals", url: "https://us.job-medley.com/employer-dental/", kind: VENDOR },
  /* 10 */ { label: "Job Medley (formerly Jobley), home page", url: "https://us.job-medley.com/", kind: VENDOR },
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

const FAQ = [
  {
    q: "Where should a dental service organization post a job?",
    a: `A DSO has four kinds of places to post a job: dental job boards (DentalPost, the ADA CareerCenter), general job boards (Indeed, LinkedIn), dental hiring platforms built for multi-location groups (DSO Hire, DirectDental), and pay-per-hire marketplaces (Jobley, now Job Medley). Its own careers page should list every opening too, marked up so Google for Jobs can show it for free. Most groups combine a dental channel with a general board.`,
  },
  {
    q: "How much does it cost to post a dental job?",
    a: "List prices checked December 8, 2026: DentalPost charges $259 a month for one active job post at a time. DirectDental's Clinical plan is $399 a month plus $199 for each added location. Indeed lets many jobs post free and sells sponsorship billed per started application. LinkedIn allows one free job at a time; its own example of a promoted post is $10 a day for 30 days, $300 or less. Jobley (now Job Medley) is free to post and charges per hire, for example $3,600 for a full-time hygienist.",
  },
  {
    q: "What is the cheapest way to post jobs for many dental locations?",
    a: `It depends on how the channel charges. Per-post pricing grows with every open role, per-location pricing grows with every office, and flat pricing does not grow until you pass a plan limit. At list prices, ten open roles at ten locations come to about ${usd(TEN_ROLES.dentalPost)} a month on DentalPost (one subscription per active post), ${usd(TEN_ROLES.directDental)} a month on DirectDental's Clinical plan, and ${usd(growth.monthlyPrice)} a month on DSO Hire's ${growth.name} plan, which allows up to ${growth.maxActiveJobs} active listings. These are DSO Hire calculations; volume deals may be lower.`,
  },
  {
    q: "Can a dental group get its jobs on Google for free?",
    a: "Yes. Google for Jobs reads JobPosting structured data from the page where a job is posted. If your careers page or hiring platform publishes that markup, your openings can appear in Google's job search at no cost. Google publishes the required fields in its Search Central documentation.",
  },
  {
    q: "Is the ADA CareerCenter a good place to post a dentist job?",
    a: "The ADA CareerCenter is the American Dental Association's job board and is a natural place to reach dentists. We could not verify its current employer prices because its site refused automated access when we checked, so confirm pricing on the site before you buy.",
  },
] as const;

export default function WhereToPostReport() {
  return (
    <ReportShell
      report={REPORT}
      kicker="DSO Hire Research · Nº 3 · December 2026"
      title="Where to post a job for a dental group or DSO."
      dek="A dental group can post on dental job boards, general job boards, dental hiring platforms built for multi-location groups, and pay-per-hire marketplaces. What separates them is how they charge, which decides the bill when you are hiring across many offices."
      sources={SOURCES}
      accessed="December 8, 2026"
      cta={{
        title: "See flat pricing on your own roles.",
        sub: "Every location and listing on one board, no placement fees. Live demo, no sign-up.",
      }}
      methodology={
        <>
          <p>
            Every price in this report was read on the vendor&rsquo;s own page on December 8,
            2026. We left out figures that appeared only in search snippets or third-party
            roundups. The ADA CareerCenter refused automated access that day, so we name it
            without a price. Tempfind, which also appears in searches like this one, is left
            out because its published prices are in Canadian dollars and we could not
            confirm it operates in the US.
          </p>
          <p>
            Lines labeled <strong>DSO Hire calculation</strong>{" "}are our arithmetic on list
            prices, with the assumption stated. Several vendors offer volume packages for
            DSOs that they do not publish, so treat these as list-price ceilings, not quotes.
          </p>
          <p>
            We sell hiring software to dental groups, and DSO Hire is one of the options in
            this report. We list our own prices from our pricing page and say where another
            channel is the better fit.
          </p>
        </>
      }
    >
      <Prose>
        <p>
          <strong>The short answer:</strong>{" "}post where dental candidates look, and pick
          channels by how they charge. For a dental service organization that usually means a
          dental channel (a dental job board or a hiring platform built for multi-location
          groups), a general board like Indeed for reach, and your own careers page marked up
          for Google for Jobs, which costs nothing.
        </p>
        <p>
          The harder question is cost. A single office hiring one hygienist can use almost
          anything. A group with openings at ten offices pays very different bills depending
          on whether a channel charges per post, per location, per click, per hire, or a flat
          fee.
        </p>
      </Prose>

      <div className="mt-12">
        <KeyFindings
          findings={[
            <>
              <strong>Dental job boards charge per active post.</strong>{" "}DentalPost is $259 a
              month for one active job post at a time.<Cite n={1} />{" "}Its corporate page offers
              volume packages for DSOs and multi-location groups.<Cite n={2} />
            </>,
            <>
              <strong>Some dental platforms charge per location.</strong>{" "}DirectDental&rsquo;s
              Clinical plan is $399 a month plus $199 for each added location, with no
              placement fees.<Cite n={[3, 4]} />
            </>,
            <>
              <strong>General boards start free and charge for reach.</strong>{" "}Indeed lets
              many jobs post free and bills sponsored jobs per started application.
              <Cite n={[5, 6]} />{" "}LinkedIn allows one free job at a time.<Cite n={7} />
            </>,
            <>
              <strong>Pay-per-hire marketplaces cost nothing until you hire.</strong>{" "}Jobley
              (now Job Medley) charges $3,600 per full-time hygienist and $5,600 per
              full-time dentist.<Cite n={9} />
            </>,
            <>
              <strong>Google for Jobs is free.</strong>{" "}It reads JobPosting structured data
              from the page where the job is posted.<Cite n={12} />
            </>,
            <>
              <strong>At ten open roles across ten offices, list prices range widely:</strong>{" "}
              about {usd(TEN_ROLES.directDental)} to {usd(TEN_ROLES.linkedIn)} a month on
              per-location and per-post channels, against {usd(growth.monthlyPrice)} on a flat
              plan (DSO Hire calculation).<Cite n={[1, 3, 8, 13]} />
            </>,
          ]}
        />
      </div>

      {/* ── 1. The options ─────────────────────────────────────────── */}
      <ReportSection
        id="options"
        kicker="01 · The options"
        title="Where to post, and how each place charges."
      >
        <Prose>
          <p>
            These are the channels a dental group can post to directly. Prices are list
            prices from each vendor&rsquo;s own page.
          </p>
        </Prose>

        <DataTable
          caption="Where a dental group can post a job, by how the channel charges (list prices, December 8, 2026)"
          minWidth="760px"
          columns={[
            { header: "Channel" },
            { header: "Type" },
            { header: "How it charges" },
            { header: "Fits best when" },
          ]}
          rows={[
            [
              <>DentalPost<Cite n={[1, 2]} /></>,
              "Dental job board",
              "$259/mo per active post; $149/mo resume search; DSO volume packages by inquiry",
              "You have a few openings and want a dental audience",
            ],
            [
              <>ADA CareerCenter<Cite n={11} /></>,
              "Association job board",
              "Not verified (site refused access)",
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
              "One free job at a time; promoted posts on a daily budget ($10/day for 30 days is $300 or less)",
              "You are hiring office managers, regional and corporate roles",
            ],
            [
              <>DirectDental<Cite n={[3, 4]} /></>,
              "Dental hiring platform",
              "Clinical $399/mo + $199 per added location; no placement fees",
              "You want postings sent to partner boards for you",
            ],
            [
              <>Jobley (now Job Medley)<Cite n={[9, 10]} /></>,
              "Pay-per-hire marketplace",
              "Free to post; per full-time hire: dentist $5,600, hygienist $3,600, assistant $1,800, front desk $1,500",
              "You hire rarely and would rather pay only on success",
            ],
            [
              <>DSO Hire<Cite n={13} /></>,
              "Dental hiring platform for multi-location groups",
              `Flat monthly: ${usd(solo.monthlyPrice)} (${solo.maxActiveJobs} listings) to ${usd(enterprise.monthlyPrice)} (unlimited); no placement fees`,
              "You hire across several locations and want one pipeline",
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
              Job Medley also prices part-time hires at half the full-time fee and refunds 90
              to 50 percent if a hire leaves within 30 days.<Cite n={9} />{" "}DSO Hire is the
              publisher of this report.
            </>
          }
        />
      </ReportSection>

      {/* ── 2. Cost at scale ───────────────────────────────────────── */}
      <ReportSection
        id="cost-at-scale"
        kicker="02 · Many locations"
        title="For a group, the pricing model matters more than the sticker price."
      >
        <Prose>
          <p>
            Per-post pricing grows with every open role. Per-location pricing grows with every
            office. Per-click and per-application pricing grows with demand for the job.
            Per-hire pricing grows with every person you hire. A flat plan stays flat until you
            pass its listing limit.
          </p>
        </Prose>

        <Callout tone="calc">
          <p>
            <strong>Ten open roles, one at each of ten offices, at list prices:</strong>
          </p>
          <ul className="mt-3 space-y-2 list-disc pl-5 marker:text-slate-meta">
            <li>
              DentalPost: {usd(TEN_ROLES.dentalPost)} a month, assuming one $259 subscription
              per active post.<Cite n={1} />
            </li>
            <li>
              DirectDental Clinical: {`${usd(TEN_ROLES.directDental)} a month ($399 + 9 × $199).`}
              <Cite n={3} />
            </li>
            <li>
              LinkedIn promoted posts: up to {usd(TEN_ROLES.linkedIn)} a month at its own $10
              a day example for each post.<Cite n={8} />
            </li>
            <li>
              DSO Hire {growth.name}: {usd(growth.monthlyPrice)} a month, up to{" "}
              {growth.maxActiveJobs} active listings.<Cite n={13} />
            </li>
            <li>
              Indeed is free for many jobs, and sponsorship depends on the job, so it has no
              fixed total. Job Medley is $0 until you hire, then $3,600 per full-time
              hygienist.<Cite n={[5, 9]} />
            </li>
          </ul>
          <p className="mt-3">
            Volume packages for DSOs are not published, so real bills may be lower.
          </p>
        </Callout>
      </ReportSection>

      {/* ── 3. Google for Jobs ─────────────────────────────────────── */}
      <ReportSection
        id="google-for-jobs"
        kicker="03 · Free reach"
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
            platform that publishes it for you on each job page. Either way, make sure each
            job has one canonical page so Google does not see duplicates.
          </p>
        </Prose>
      </ReportSection>

      {/* ── 4. Where DSO Hire fits ─────────────────────────────────── */}
      <ReportSection
        id="dso-hire"
        kicker="04 · Where we fit"
        title="When DSO Hire is the right choice, and when it is not."
      >
        <Prose>
          <p>
            DSO Hire is built for groups hiring across several locations. Every plan is a flat
            monthly price with no placement fees, from {usd(solo.monthlyPrice)} a month ({solo.name}) to{" "}
            {usd(enterprise.monthlyPrice)} a month ({enterprise.name}). Each public job page
            publishes Google for Jobs structured data, and you can keep any job off search.{" "}
            <Link href="/pricing">See plan details</Link>.
          </p>
          <ul>
            <li>
              <strong>Choose something else</strong>{" "}if you fill one role a year (a single
              board post or a pay-per-hire marketplace will cost less), if you need temp
              shifts booked (we do not book shifts), or if you want the broadest general
              reach for non-dental roles (Indeed and LinkedIn are larger).
            </li>
            <li>
              <strong>Choose DSO Hire</strong>{" "}if several offices are hiring at once and you
              want every location, listing and candidate in one pipeline at a price that does
              not rise with each opening.
            </li>
          </ul>
        </Prose>
      </ReportSection>

      <RelatedReports reports={[STAFFING_COSTS_2026, HIRING_SHORTAGE_2026]} />

      <ReportFaq items={FAQ} />
    </ReportShell>
  );
}
