"use server";

/**
 * Guest apply server action (E2.1 / Phase 5F, shipped 2026-05-11).
 *
 * Parallel to /jobs/[id]/apply/actions.ts (applyToJob) but supports
 * unauthenticated applications:
 *   - email + name collected explicitly
 *   - candidate row inserted via service role with is_guest=true and
 *     auth_user_id=null
 *   - application inserted via service role
 *   - resume uploaded to a guest-keyed path
 *   - confirmation email sent with a "Claim your account" magic-link
 *     that triggers /auth/callback → links auth_user_id to the existing
 *     guest candidate row (matched by lower(email)).
 *
 * If a guest candidate with this email already exists, we re-use the row
 * (don't insert a duplicate). If they've already applied to this job as a
 * guest, we update the application (idempotent) — same shape as the
 * authenticated path.
 *
 * Honeypot: a `website` field is expected to be empty. Bots fill it; we
 * return a fake success.
 */

import { readResumeFitChoice } from "@/lib/practice-fit/from-resume";
import { candidateLink } from "@/lib/candidate/contact";
import { revalidatePath } from "next/cache";
import { createSupabaseServiceRoleClient } from "@/lib/supabase/server";
import { sendEmail } from "@/lib/email/send";
import { dispatchNotification } from "@/lib/notifications/dispatcher";
import { ApplicationReceived } from "@/emails/candidate/ApplicationReceived";
import { NewApplication } from "@/emails/employer/NewApplication";
import type { ScreeningQuestion } from "../types";
import {
  directUploadName,
  GUEST_PENDING_FOLDER,
  resumeProblem,
  safeResumeName,
} from "@/lib/resume/upload-rules";
import { isKnockoutFailure } from "@/lib/screening/evaluate-knockout";
import { composeName } from "@/lib/candidate/name";
import { recordGoal } from "@/lib/analytics/record-goal";
import { after } from "next/server";
import { scheduleFounderAlertFlush } from "@/lib/founder-alerts/flush";
import { parseResumeForApplication } from "@/lib/resume/parse-on-apply";
import { getDisplayedDsoName } from "@/lib/dso/affiliation-display";
import { getJobAudience } from "@/lib/notifications/job-audience";
import { resolveCandidateReplyTo } from "@/lib/email/candidate-reply-to";

export interface GuestApplyState {
  ok: boolean;
  error?: string;
  message?: string;
  email?: string;
  /** The email belongs to an account, so the form offers a sign-in link. */
  hasAccount?: boolean;
}

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? "https://dsohire.com";
const CLAIM_TTL_DAYS = 90;

const initialAnswerEmpty: AnswerValue = {};
type AnswerValue =
  | { text?: string | null }
  | { choice?: string | null }
  | { choices?: string[] }
  | { number?: number | null };

function hasAnswer(a: AnswerValue | undefined): boolean {
  if (!a) return false;
  const t = (a as { text?: string }).text;
  if (typeof t === "string" && t.trim() !== "") return true;
  const c = (a as { choice?: string }).choice;
  if (typeof c === "string" && c.trim() !== "") return true;
  const cs = (a as { choices?: string[] }).choices;
  if (Array.isArray(cs) && cs.length > 0) return true;
  const n = (a as { number?: number }).number;
  if (typeof n === "number" && !Number.isNaN(n)) return true;
  return false;
}

function parseAnswers(
  questions: ScreeningQuestion[],
  formData: FormData
): Record<string, AnswerValue> {
  const out: Record<string, AnswerValue> = {};
  for (const q of questions) {
    const key = `q__${q.id}`;
    if (q.kind === "multi_select") {
      const values = formData.getAll(key).map((v) => String(v));
      out[q.id] = { choices: values };
    } else if (q.kind === "number") {
      const v = formData.get(key);
      const n = v == null || v === "" ? null : Number(v);
      out[q.id] = { number: typeof n === "number" && !Number.isNaN(n) ? n : null };
    } else if (q.kind === "single_select" || q.kind === "yes_no") {
      const v = formData.get(key);
      out[q.id] = { choice: v == null ? null : String(v) };
    } else {
      const v = formData.get(key);
      out[q.id] = { text: v == null ? null : String(v) };
    }
  }
  void initialAnswerEmpty;
  return out;
}

export async function submitGuestApplication(
  _prev: GuestApplyState,
  formData: FormData
): Promise<GuestApplyState> {
  const jobId = String(formData.get("job_id") ?? "").trim();
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const firstName = String(formData.get("first_name") ?? "").trim();
  const lastName = String(formData.get("last_name") ?? "").trim();
  const coverLetter = String(formData.get("cover_letter") ?? "").trim();
  const phone = String(formData.get("phone") ?? "").trim();
  const sourceTag =
    String(formData.get("source") ?? "").trim().slice(0, 64) || null;
  const honeypot = String(formData.get("website") ?? "").trim();
  const resumeFile = formData.get("resume") as File | null;
  // Set instead of `resume` when the file was too big to travel with the form.
  const directPath = String(formData.get("resume_path") ?? "").trim();

  if (honeypot) {
    return { ok: true, email, message: "Application submitted." };
  }

  if (!jobId) return { ok: false, error: "Missing job reference." };
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { ok: false, error: "Please enter a valid email address." };
  }
  if (!firstName || !lastName) {
    return { ok: false, error: "Please enter your first and last name." };
  }

  const admin = createSupabaseServiceRoleClient();

  // 1. Verify the job is active.
  const { data: job, error: jobErr } = await admin
    .from("jobs")
    .select("id, dso_id, title, status, deleted_at")
    .eq("id", jobId)
    .maybeSingle();
  if (jobErr || !job || (job.status as string) !== "active" || job.deleted_at) {
    return { ok: false, error: "This job is no longer accepting applications." };
  }

  // 2. Block guest apply if an AUTH candidate already exists with this email.
  // (Their account exists; they should sign in to apply, not create a
  // duplicate guest row.)
  const { data: { users: existingUsers } = { users: [] } } =
    await admin.auth.admin.listUsers({ page: 1, perPage: 1 });
  void existingUsers;
  const { data: matchingAuthCandidate } = await admin
    .from("candidates")
    .select("id, auth_user_id")
    .eq("email", email)
    .eq("is_guest", false)
    .maybeSingle();
  if (matchingAuthCandidate) {
    return {
      ok: false,
      hasAccount: true,
      error:
        "You already have an account with this email. Sign in and we'll bring you back to this job.",
    };
  }

  // 3. Get-or-create the guest candidate row.
  let candidateId: string;
  let createdGuest = false;
  const { data: existingGuest } = await admin
    .from("candidates")
    .select("id, resume_url")
    .eq("email", email)
    .eq("is_guest", true)
    .maybeSingle();

  if (existingGuest) {
    candidateId = existingGuest.id as string;
    // Refresh the claim window every time the guest re-applies.
    await admin
      .from("candidates")
      .update({
        first_name: firstName,
        last_name: lastName,
        phone: phone || null,
        claim_expires_at: new Date(
          Date.now() + CLAIM_TTL_DAYS * 86400 * 1000
        ).toISOString(),
      })
      .eq("id", candidateId);
  } else {
    const { data: inserted, error: insertErr } = await admin
      .from("candidates")
      .insert({
        auth_user_id: null,
        email,
        first_name: firstName,
        last_name: lastName,
        phone: phone || null,
        is_guest: true,
        claim_expires_at: new Date(
          Date.now() + CLAIM_TTL_DAYS * 86400 * 1000
        ).toISOString(),
      })
      .select("id")
      .single();
    if (insertErr || !inserted) {
      console.warn("[guest-apply] candidate insert failed", insertErr);
      return { ok: false, error: "Couldn't create your guest profile." };
    }
    candidateId = inserted.id as string;
    createdGuest = true;
  }

  // 4. Pull screening questions + validate.
  // E2.10 — same knockout fields pulled here so the guest apply flow
  // gets the same soft-knockout tagging.
  const { data: rawQuestions } = await admin
    .from("job_screening_questions")
    .select(
      "id, prompt, helper_text, kind, options, required, sort_order, knockout, knockout_correct_answer"
    )
    .eq("job_id", jobId);
  const questions = (rawQuestions ?? []) as unknown as ScreeningQuestion[];
  const answersByQuestion = parseAnswers(questions, formData);
  const missingRequired = questions.find(
    (q) => q.required && !hasAnswer(answersByQuestion[q.id])
  );
  if (missingRequired) {
    return {
      ok: false,
      error: `Please answer the required question: "${missingRequired.prompt.slice(0, 80)}"`,
    };
  }

  // 5. Resume upload — guest path uses candidate-id-keyed storage path
  // (no auth.uid() available). The `resumes` bucket policy is service-
  // role-friendly since we use the admin client.
  let resumeUrl: string | null = (existingGuest?.resume_url as string | null) ?? null;
  const hasFile = Boolean(resumeFile && resumeFile.size > 0);
  if (hasFile || directPath) {
    const directName = directUploadName(directPath, GUEST_PENDING_FOLDER);
    let path: string;
    let uploadErr: { message: string } | null;
    if (resumeFile && hasFile) {
      const problem = resumeProblem(resumeFile);
      if (problem) return { ok: false, error: problem };
      path = `guest/${candidateId}/${Date.now()}-${safeResumeName(resumeFile.name)}`;
      ({ error: uploadErr } = await admin.storage
        .from("resumes")
        .upload(path, await resumeFile.arrayBuffer(), {
          contentType: resumeFile.type,
          upsert: false,
        }));
    } else {
      path = `guest/${candidateId}/${Date.now()}-${directName}`;
      uploadErr = directName
        ? (await admin.storage.from("resumes").move(directPath, path)).error
        : { message: "unexpected resume_path" };
    }
    // Stop here rather than send an application missing the resume they chose.
    if (uploadErr) {
      console.warn("[guest-apply] resume upload failed", uploadErr.message);
      return { ok: false, error: "We couldn't save your resume. Please try again." };
    }
    resumeUrl = path;
    if (!existingGuest?.resume_url) {
      await admin
        .from("candidates")
        .update({ resume_url: path })
        .eq("id", candidateId);
    }
  }

  // 6. Application — idempotent on (job_id, candidate_id).
  const { data: priorApp } = await admin
    .from("applications")
    .select("id")
    .eq("job_id", jobId)
    .eq("candidate_id", candidateId)
    .maybeSingle();
  // Resolve the job's DSO and its default 'open'-kind stage so re-applies
  // can flip the application back to the open stage (the original insert
  // gets stage_id auto-filled by the BEFORE INSERT trigger).
  let openStageId: string | null = null;
  {
    const { data: jobRow } = await admin
      .from("jobs")
      .select("dso_id")
      .eq("id", jobId)
      .maybeSingle();
    const dsoId = (jobRow as { dso_id: string } | null)?.dso_id ?? null;
    if (dsoId) {
      const { data: stageRow } = await admin
        .from("dso_pipeline_stages")
        .select("id")
        .eq("dso_id", dsoId)
        .eq("kind", "open")
        .eq("is_default", true)
        .maybeSingle();
      openStageId = (stageRow as { id: string } | null)?.id ?? null;
    }
  }
  let applicationId: string;
  if (priorApp) {
    applicationId = priorApp.id as string;
    await admin
      .from("applications")
      .update({
        cover_letter: coverLetter || null,
        resume_url: resumeUrl,
        resume_fit: readResumeFitChoice(formData),
        ...(openStageId ? { stage_id: openStageId } : {}),
        ...(sourceTag ? { source: sourceTag } : {}),
      })
      .eq("id", applicationId);
  } else {
    // stage_id auto-filled by the applications_fill_default_stage trigger.
    const { data: inserted, error: appErr } = await admin
      .from("applications")
      .insert({
        job_id: jobId,
        candidate_id: candidateId,
        cover_letter: coverLetter || null,
        resume_url: resumeUrl,
        source: sourceTag,
        resume_fit: readResumeFitChoice(formData),
      })
      .select("id")
      .single();
    if (appErr || !inserted) {
      console.warn("[guest-apply] application insert failed", appErr);
      return { ok: false, error: "Couldn't submit your application." };
    }
    applicationId = inserted.id as string;
  }

  // 7. Screening answers — delete + insert to keep idempotent. Same table
  // as the auth'd apply path (application_question_answers).
  const { error: answerDeleteErr } = await admin
    .from("application_question_answers")
    .delete()
    .eq("application_id", applicationId);
  if (answerDeleteErr) {
    console.warn("[guest-apply] answer delete failed", answerDeleteErr);
  }
  const answerRows: Array<Record<string, unknown>> = [];
  for (const q of questions) {
    const a = answersByQuestion[q.id];
    if (!hasAnswer(a)) continue;
    const t = (a as { text?: string }).text;
    const c = (a as { choice?: string }).choice;
    const cs = (a as { choices?: string[] }).choices;
    const n = (a as { number?: number }).number;
    answerRows.push({
      application_id: applicationId,
      question_id: q.id,
      answer_text: typeof t === "string" ? t : null,
      answer_choice: typeof c === "string" ? c : null,
      answer_choices: Array.isArray(cs) && cs.length > 0 ? cs : null,
      answer_number: typeof n === "number" ? n : null,
    });
  }
  if (answerRows.length > 0) {
    const { error: answerInsertErr } = await admin
      .from("application_question_answers")
      .insert(answerRows);
    if (answerInsertErr) {
      console.warn("[guest-apply] answer insert failed", answerInsertErr);
    }
  }

  // E2.10 — soft knockout evaluation (same flow as the auth'd apply path).
  // Guest applications can also fail knockouts; the recruiter sees the
  // chip in the kanban regardless of whether the candidate ever claimed
  // the account. Failures truncated at 80 chars to bound chip width.
  const knockoutQuestions = questions.filter(
    (q) =>
      (q as ScreeningQuestion & { knockout?: boolean }).knockout === true
  );
  if (knockoutQuestions.length > 0) {
    const failedPrompts: string[] = [];
    for (const q of knockoutQuestions) {
      const correctAnswer = (q as ScreeningQuestion & {
        knockout_correct_answer?: unknown;
      }).knockout_correct_answer;
      const candidateAnswer = answersByQuestion[q.id];
      if (
        isKnockoutFailure(correctAnswer, candidateAnswer, q.kind as string)
      ) {
        const truncated =
          q.prompt.length > 80 ? q.prompt.slice(0, 77) + "..." : q.prompt;
        failedPrompts.push(truncated);
      }
    }
    if (failedPrompts.length > 0) {
      const { error: koError } = await admin
        .from("applications")
        .update({
          knockout_failed_questions: failedPrompts,
          knockout_failed_at: new Date().toISOString(),
        })
        .eq("id", applicationId);
      if (koError) {
        console.warn("[guest-apply] knockout tag write failed:", koError);
      }
    }
  }

  // 8. Emails — fire-and-forget. Guest path doesn't have an auth.users
  // row yet, so we use dispatchNotification directly with `userId: null`
  // and an explicit `to:` address. (The notification orchestrator's
  // user-preference check is skipped when userId is null.)
  const claimUrl = candidateLink(
    { email, userId: null },
    `/candidate/applications/${applicationId}`
  );
  const { data: dsoRow } = await admin
    .from("dsos")
    .select("name")
    .eq("id", job.dso_id as string)
    .maybeSingle();
  // Corporate name: employer-facing subject lines only.
  const dsoName = (dsoRow?.name as string | undefined) ?? "the practice";

  after(async () => {
    // What the guest may see: the shared affiliation helper (private
    // locations, anonymized offices, reveal policy). Neutral on failure.
    let candidateDsoName = "the hiring team";
    let isCorporate = false;
    try {
      const displayed = await getDisplayedDsoName({
        jobId: job.id as string,
        viewer: { role: "candidate", applicationId },
      });
      candidateDsoName = displayed.name;
      isCorporate = displayed.isCorporate;
    } catch (err) {
      console.warn("[guest-apply] display name lookup failed", err);
    }
    await sendEmail({
      to: email,
      subject: `Application received: ${job.title as string}`,
      template: "candidate.application_received.guest",
      replyTo: await resolveCandidateReplyTo(job.dso_id as string, { masked: !isCorporate }),
      relatedDsoId: job.dso_id as string,
      relatedCandidateId: candidateId,
      react: ApplicationReceived({
        candidateName: composeName({ first_name: firstName, last_name: lastName }),
        jobTitle: job.title as string,
        dsoName: candidateDsoName,
        trackingUrl: claimUrl,
      }),
    });
  });

  // Notify DSO members.
  after(async () => {
    try {
      // Teammates who can see this job (confidential + office scope).
      const recipients = (
        await getJobAudience({ jobId: job.id as string, dsoId: job.dso_id as string }, admin)
      ).map((m) => ({ auth_user_id: m.authUserId, full_name: m.fullName }));
      const employerApplicationUrl = `${SITE_URL}/employer/applications/${applicationId}`;
      for (const m of recipients) {
        try {
          const res = await admin.auth.admin.getUserById(m.auth_user_id);
          const memberEmail = res.data?.user?.email ?? null;
          if (!memberEmail) continue;
          await dispatchNotification({
            userId: m.auth_user_id,
            eventKind: "employer.new_application",
            relatedDsoId: job.dso_id as string,
            relatedCandidateId: candidateId,
            email: {
              to: memberEmail,
              subject: `New application: ${job.title as string} · ${dsoName}`,
              react: NewApplication({
                recipientName: m.full_name?.split(" ")[0] || "there",
                candidateName: composeName({ first_name: firstName, last_name: lastName }),
                candidateEmail: email,
                jobTitle: job.title as string,
                applicationUrl: employerApplicationUrl,
              }),
            },
          });
        } catch (err) {
          console.warn("[guest-apply] notify member failed", err);
        }
      }
    } catch (err) {
      console.warn("[guest-apply] employer notify failed", err);
    }
  });

  // Vantage goal — guest application submitted. after() so the write survives
  // the serverless freeze (fail-silent).
  after(() => recordGoal("apply_submit", { guest: true }));
  scheduleFounderAlertFlush();

  // Parse-on-apply (2026-07-10) — guests are the population that NEVER
  // runs the profile import wizard, so this is where the employer-side
  // extraction earns its keep. Guests have no auth user; the usage-log
  // insert FK-fails and is warn-swallowed (documented in parse-on-apply).
  {
    const parseAppId = applicationId;
    const parseResumePath = resumeUrl;
    const parseLogId = candidateId;
    after(async () => {
      await parseResumeForApplication({
        applicationId: parseAppId,
        resumePath: parseResumePath,
        userIdForUsageLog: parseLogId,
      });
    });
  }

  revalidatePath(`/jobs/${jobId}`);
  return {
    ok: true,
    email,
    message: createdGuest
      ? "Application submitted."
      : "Application submitted. We've updated your existing guest profile.",
  };
}
