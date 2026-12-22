"use server";

/**
 * Issues a one-time upload link for a resume too big to travel with the form
 * (see upload-rules.ts). The bucket itself enforces file type and size. Signed-in
 * applicants upload into their own folder. Guests upload into a holding folder:
 * submitGuestApplication moves the file, and the daily sweep clears leftovers.
 */

import { randomUUID } from "node:crypto";
import {
  createSupabaseServerClient,
  createSupabaseServiceRoleClient,
} from "@/lib/supabase/server";
import { GUEST_PENDING_FOLDER, resumeProblem, safeResumeName } from "./upload-rules";

export type ResumeUploadLink =
  | { ok: true; path: string; token: string }
  | { ok: false; error: string };

export async function createResumeUpload(input: {
  jobId: string;
  /** Which form is asking. A guest form stays a guest upload even if they sign in elsewhere. */
  guest: boolean;
  name: string;
  type: string;
  size: number;
}): Promise<ResumeUploadLink> {
  const problem = resumeProblem(input);
  if (problem) return { ok: false, error: problem };

  const admin = createSupabaseServiceRoleClient();
  const { data: job } = await admin
    .from("jobs")
    .select("id")
    .eq("id", String(input.jobId))
    .eq("status", "active")
    .is("deleted_at", null)
    .maybeSingle();
  if (!job) return { ok: false, error: "This job is no longer accepting applications." };

  let folder = GUEST_PENDING_FOLDER;
  if (!input.guest) {
    const {
      data: { user },
    } = await (await createSupabaseServerClient()).auth.getUser();
    if (!user) return { ok: false, error: "Your session expired. Please sign in again." };
    folder = user.id;
  }
  const path = `${folder}/${randomUUID()}-${safeResumeName(String(input.name))}`;
  const { data, error } = await admin.storage.from("resumes").createSignedUploadUrl(path);
  if (error || !data) {
    console.warn("[resume-upload] link failed", error?.message);
    return { ok: false, error: "We couldn't upload your resume. Please try again." };
  }
  return { ok: true, path: data.path, token: data.token };
}
