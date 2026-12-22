/**
 * Resume upload rules, shared by both apply forms (browser) and their server
 * actions. No storage or database calls in here.
 *
 * Vercel refuses any request over 4.5 MB before our code runs, so a bigger
 * resume goes straight from the browser to private storage and the form
 * carries only its path (`resume_path`). Smaller ones travel with the form.
 */

export const RESUME_MIME: ReadonlySet<string> = new Set([
  "application/pdf",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
]);

/** Must match the `resumes` storage bucket. */
export const RESUME_MAX_BYTES = 10 * 1024 * 1024;

/** Leaves room under Vercel's 4.5 MB for the rest of the form. */
export const RESUME_INLINE_MAX_BYTES = 4 * 1024 * 1024;

/** Where a guest's direct upload waits until their application is saved. */
export const GUEST_PENDING_FOLDER = "guest/pending";

/** Null when the file is fine, else what to tell the applicant. */
export function resumeProblem(file: { type: string; size: number }): string | null {
  if (!RESUME_MIME.has(file.type)) {
    return "Resume must be a PDF or Word document (.pdf, .doc, .docx).";
  }
  if (file.size > RESUME_MAX_BYTES) return "Resume is too large. The limit is 10 MB.";
  return null;
}

/** Storage-safe name. Keeps the end, so the extension survives. */
export function safeResumeName(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(-100) || "resume";
}

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const DIRECT_FILE = new RegExp(`^${UUID}-([a-zA-Z0-9._-]{1,100})$`);

/**
 * The path comes back from the browser, so accept only the shape we issue, in
 * the folder this person may use. Returns the file's own name, or null.
 */
export function directUploadName(path: string, folder: string): string | null {
  if (!path.startsWith(`${folder}/`)) return null;
  return DIRECT_FILE.exec(path.slice(folder.length + 1))?.[1] ?? null;
}
