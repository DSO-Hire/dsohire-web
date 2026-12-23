/**
 * /jobs/[id]/apply — candidate apply wizard for a specific job.
 *
 * Auth wall: if logged out, bounce to /candidate/sign-up?next=/jobs/[id]/apply
 * so the user comes back to this exact page after verifying their email.
 *
 * Multi-step wizard:
 *   1. Intro (job confirm + profile prefill summary)
 *   2. Screening questions (only mounted when the job has any)
 *   3. Resume
 *   4. Cover letter
 *   5. Review + submit (with profile-completeness banner)
 *
 * Drafts persist in localStorage keyed by jobId+candidateId. Resuming an
 * existing application surfaces previously saved cover letter + answers.
 */

import { withSourceParam } from "@/lib/analytics/source-param";
import Link from "next/link";
import { redirect, notFound } from "next/navigation";
import { ArrowLeft, MapPin, Briefcase } from "lucide-react";
import { SiteShell } from "@/components/marketing/site-shell";
import { Eyebrow } from "@/components/brand/eyebrow";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { ApplyWizard } from "./apply-wizard";
import { recordApplicationStart } from "@/lib/analytics/record-view";
import type {
  ScreeningQuestion,
  CandidatePrefill,
  ExistingAnswer,
  JobVerificationRequirement,
  CandidateCredential,
  ExistingVerification,
} from "./types";
import type { Metadata } from "next";

interface PageProps {
  params: Promise<{ id: string }>;
  searchParams?: Promise<{ source?: string }>;
}

const ROLE_LABELS: Record<string, string> = {
  dentist: "Dentist",
  dental_hygienist: "Dental Hygienist",
  dental_assistant: "Dental Assistant",
  front_office: "Front Office",
  office_manager: "Office Manager",
  regional_manager: "Regional Manager",
  specialist: "Specialist",
  other: "Other",
};

const EMP_LABELS: Record<string, string> = {
  full_time: "Full Time",
  part_time: "Part Time",
  contract: "Contract",
  prn: "PRN",
  locum: "Locum",
};

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { id } = await params;
  const supabase = await createSupabaseServerClient();
  const { data: job } = await supabase
    .from("jobs")
    .select("title")
    .eq("id", id)
    .maybeSingle();
  return { title: job ? `Apply: ${job.title as string}` : "Apply" };
}

export default async function ApplyPage({ params, searchParams }: PageProps) {
  const { id: jobId } = await params;
  const sp = searchParams ? await searchParams : {};
  const sourceTag = (sp.source ?? "").trim().slice(0, 64) || null;
  const supabase = await createSupabaseServerClient();

  // Before the auth wall, so nobody creates an account for a closed job.
  const { data: job } = await supabase
    .from("jobs")
    .select(
      "id, dso_id, title, employment_type, role_category, status, deleted_at"
    )
    .eq("id", jobId)
    .maybeSingle();
  // The listing page says filled or paused when that is why, and 404s otherwise.
  if (!job || (job.status as string) !== "active") redirect(`/jobs/${jobId}`);

  // Auth wall
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    redirect(`/candidate/sign-up?next=${encodeURIComponent(withSourceParam(`/jobs/${jobId}/apply`, sourceTag))}`);
  }

  // Analytics Phase 1 — record an apply-form START (completion-rate
  // denominator). Fail-silent inside the helper.
  await recordApplicationStart(jobId);

  // DSO + locations + screening questions + verification requirements in parallel
  const [
    { data: dso },
    { data: rawLocations },
    { data: rawQuestions },
    { data: rawVerificationRequirements },
  ] = await Promise.all([
    supabase
      .from("dsos")
      .select("id, name, slug")
      .eq("id", job.dso_id as string)
      .maybeSingle(),
    supabase
      .from("job_locations")
      .select(
        "location:dso_locations(name, city, state, public_dso_affiliation)"
      )
      .eq("job_id", jobId),
    supabase
      .from("job_screening_questions")
      .select("id, prompt, helper_text, kind, options, required, sort_order")
      .eq("job_id", jobId)
      .order("sort_order", { ascending: true }),
    supabase
      .from("job_verification_requirements")
      .select("verification_type, required")
      .eq("job_id", jobId),
  ]);

  const locations = ((rawLocations ?? []) as unknown as Array<{
    location: {
      name: string;
      city: string | null;
      state: string | null;
      public_dso_affiliation: boolean;
    } | null;
  }>)
    .map((r) => r.location)
    .filter((l): l is NonNullable<typeof l> => l !== null);

  // Apply-flow employer name (Phase 4.5.b launch-blocker). The
  // candidate is in the "applying" funnel — they haven't applied yet
  // so the per-application reveal bit doesn't exist; treat them as a
  // public viewer. After they apply, they fall under the candidate-
  // dashboard surfaces which read the application's revealed bit.
  const allLocationsPublic =
    locations.length === 0 || locations.every((l) => l.public_dso_affiliation);
  const singlePracticeName =
    locations.length === 1 ? locations[0]!.name : null;
  const displayedEmployerName = allLocationsPublic
    ? ((dso?.name as string | undefined) ?? "this DSO")
    : (singlePracticeName ?? "Multiple locations");

  const questions = ((rawQuestions ?? []) as unknown as ScreeningQuestion[]) ?? [];

  const verificationRequirements =
    ((rawVerificationRequirements ?? []) as unknown as JobVerificationRequirement[]) ??
    [];

  // Candidate row
  const { data: rawCandidate } = await supabase
    .from("candidates")
    .select(
      "id, first_name, last_name, full_name, headline, summary, years_experience, current_title, availability, resume_url, linkedin_url, phone"
    )
    .eq("auth_user_id", user.id)
    .maybeSingle();

  if (!rawCandidate) {
    redirect(`/candidate/sign-up?next=${encodeURIComponent(withSourceParam(`/jobs/${jobId}/apply`, sourceTag))}`);
  }

  const candidate = rawCandidate as unknown as CandidatePrefill & {
    id: string;
    resume_url: string | null;
  };

  // Candidate profile credentials — only worth fetching when the job
  // actually requires verifications. These back the "link a credential
  // as proof" picker in the wizard's Verifications step.
  let candidateCredentials: CandidateCredential[] = [];
  if (verificationRequirements.length > 0) {
    const [
      { data: rawLicenses },
      { data: rawCertifications },
      { data: rawEducation },
    ] = await Promise.all([
      supabase
        .from("candidate_licenses")
        .select("id, license_type, state")
        .eq("candidate_id", candidate.id),
      supabase
        .from("candidate_certifications")
        .select("id, kind, level")
        .eq("candidate_id", candidate.id),
      supabase
        .from("candidate_education")
        .select("id, degree, field_of_study, school_name")
        .eq("candidate_id", candidate.id),
    ]);

    const licenses = (
      (rawLicenses ?? []) as Array<{
        id: string;
        license_type: string;
        state: string | null;
      }>
    ).map<CandidateCredential>((l) => ({
      source: "candidate_license",
      id: l.id,
      label: [l.license_type, l.state].filter(Boolean).join(" · "),
    }));
    const certifications = (
      (rawCertifications ?? []) as Array<{
        id: string;
        kind: string;
        level: string | null;
      }>
    ).map<CandidateCredential>((c) => ({
      source: "candidate_certification",
      id: c.id,
      label: [c.kind, c.level].filter(Boolean).join(" · "),
    }));
    const education = (
      (rawEducation ?? []) as Array<{
        id: string;
        degree: string | null;
        field_of_study: string | null;
        school_name: string;
      }>
    ).map<CandidateCredential>((e) => ({
      source: "candidate_education",
      id: e.id,
      label: [
        [e.degree, e.field_of_study].filter(Boolean).join(", "),
        e.school_name,
      ]
        .filter(Boolean)
        .join(" — "),
    }));

    candidateCredentials = [...licenses, ...certifications, ...education];
  }

  // Existing application — block re-apply (Cam 2026-05-08 PM:
  // candidates shouldn't be able to apply twice to the same role).
  // Redirect to the existing application detail surface so they can
  // see their status / message the recruiter / withdraw if needed.
  // The action layer also enforces this server-side (defense in depth).
  const { data: existingApp } = await supabase
    .from("my_applications")
    .select("id")
    .eq("job_id", jobId)
    .eq("candidate_id", candidate.id)
    .maybeSingle();

  if (existingApp) {
    redirect(
      `/candidate/applications/${(existingApp as { id: string }).id}?already_applied=1`
    );
  }

  // First-attempt apply only — the redirect above sends repeat applies
  // to the candidate's existing application detail. So `existingAnswers`
  // is always empty by the time we get here. The wizard still gets the
  // prop so its prefill + answer-rehydration code path stays unchanged.
  const existingAnswers: ExistingAnswer[] = [];

  // Likewise always empty here (repeat applies are redirected before this
  // point) — the wizard still gets the prop so its verification-
  // rehydration code path stays unchanged, mirroring existingAnswers.
  const existingVerifications: ExistingVerification[] = [];

  const savedResumeUrl = candidate.resume_url ?? null;
  const savedResumeName = savedResumeUrl
    ? savedResumeUrl.split("/").pop()?.replace(/^\d+-/, "") ?? null
    : null;

  return (
    <SiteShell>
      <section className="pt-[140px] pb-24 px-6 sm:px-14 max-w-[920px] mx-auto">
        <Link
          href={`/jobs/${jobId}`}
          className="inline-flex items-center gap-2 text-xs font-semibold text-heritage-deep hover:text-ink transition-colors mb-8"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to job details
        </Link>

        <Eyebrow className="mb-3">Applying to</Eyebrow>
        <h1 className="text-3xl sm:text-5xl font-extrabold tracking-[-1.5px] leading-[1.05] text-ink mb-4 max-w-[760px]">
          {job.title as string}
        </h1>
        <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm text-slate-body mb-10 pb-10 border-b border-[var(--rule)]">
          <span className="font-semibold text-ink">{displayedEmployerName}</span>
          <span className="inline-flex items-center gap-1.5">
            <Briefcase className="h-3.5 w-3.5" />
            {ROLE_LABELS[job.role_category as string] ?? job.role_category} ·{" "}
            {EMP_LABELS[job.employment_type as string] ?? job.employment_type}
          </span>
          {locations.length > 0 && (
            <span className="inline-flex items-center gap-1.5 tabular">
              <MapPin className="h-3.5 w-3.5" />
              {formatLocations(locations)}
            </span>
          )}
        </div>

        <ApplyWizard
          jobId={jobId}
          jobTitle={job.title as string}
          dsoName={displayedEmployerName}
          questions={questions}
          verificationRequirements={verificationRequirements}
          candidateCredentials={candidateCredentials}
          existingVerifications={existingVerifications}
          candidate={{
            id: candidate.id,
            first_name: candidate.first_name,
            last_name: candidate.last_name,
            full_name: candidate.full_name,
            headline: candidate.headline,
            summary: candidate.summary,
            years_experience: candidate.years_experience,
            current_title: candidate.current_title,
            availability: candidate.availability,
            linkedin_url: candidate.linkedin_url,
            phone: candidate.phone,
          }}
          savedResumeUrl={savedResumeUrl}
          savedResumeName={savedResumeName}
          // Always null at this point — repeat-applies are caught by
          // the redirect above, so this branch only runs for first-
          // attempt applies where there's no prior application.
          existingApplication={null}
          existingAnswers={existingAnswers}
          userEmail={user.email ?? null}
          sourceTag={sourceTag}
        />
      </section>
    </SiteShell>
  );
}

function formatLocations(
  locs: Array<{ city: string | null; state: string | null }>
): string {
  if (locs.length === 0) return "";
  if (locs.length === 1) {
    return [locs[0].city, locs[0].state].filter(Boolean).join(", ");
  }
  const states = Array.from(new Set(locs.map((l) => l.state).filter(Boolean)));
  if (states.length === 1) return `${locs.length} locations · ${states[0]}`;
  return `${locs.length} locations`;
}
