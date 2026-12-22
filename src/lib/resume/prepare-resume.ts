/**
 * Browser side of the resume upload. Call it on the FormData just before
 * submitting: it checks the file and, when it is too big to travel with the
 * form, uploads it and swaps `resume` for `resume_path`. Uploading only at
 * submit means nobody's resume is stored unless they press the button.
 *
 * Returns null when the form is ready to send, else what to tell the applicant.
 */

import { createSupabaseBrowserClient } from "@/lib/supabase/browser";
import { createResumeUpload } from "./upload-action";
import { RESUME_INLINE_MAX_BYTES, resumeProblem } from "./upload-rules";

export async function prepareResume(
  formData: FormData,
  { jobId, guest }: { jobId: string; guest: boolean }
): Promise<string | null> {
  const file = formData.get("resume");
  if (!(file instanceof File) || file.size === 0) return null;
  const problem = resumeProblem(file);
  if (problem) return problem;
  if (file.size <= RESUME_INLINE_MAX_BYTES) return null;

  const link = await createResumeUpload({
    jobId,
    guest,
    name: file.name,
    type: file.type,
    size: file.size,
  });
  if (!link.ok) return link.error;
  const { error } = await createSupabaseBrowserClient()
    .storage.from("resumes")
    .uploadToSignedUrl(link.path, link.token, file, { contentType: file.type });
  if (error) return "We couldn't upload your resume. Check your connection and try again.";

  formData.delete("resume");
  formData.set("resume_path", link.path);
  return null;
}

/** For when the request itself fails: offline, a timeout, a server crash. */
export const SUBMIT_FAILED =
  "We couldn't send your application. Check your connection and try again. Everything you entered is still here.";
