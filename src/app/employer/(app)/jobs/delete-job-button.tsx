"use client";

/** Delete a job, with a confirm step. Shared by both edit pages. */

import { useActionState, useState } from "react";
import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { softDeleteJob, type JobActionState } from "./actions";

const initial: JobActionState = { ok: false };

export function DeleteJobButton({ jobId, jobTitle }: { jobId: string; jobTitle: string }) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState(softDeleteJob, initial);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex items-center gap-2 border border-danger px-5 py-2.5 text-sm font-bold text-danger transition-colors duration-150 hover:bg-danger-bg"
      >
        <Trash2 className="size-3.5" />
        Delete job
      </button>
      <Dialog open={open} onOpenChange={(next) => !pending && setOpen(next)}>
        <DialogContent className="gap-0 p-6 sm:max-w-md">
          <DialogTitle className="pr-8 text-xl font-extrabold leading-tight tracking-tight text-ink">
            Delete {jobTitle}?
          </DialogTitle>
          <DialogDescription className="mt-2 text-sm leading-relaxed text-slate-body">
            The listing comes down and leaves your jobs list. Applicants are not told. If you hired
            someone, cancel and mark the job filled instead.
          </DialogDescription>
          {state.error && (
            <p role="alert" className="mt-4 text-sm text-danger">
              {state.error}
            </p>
          )}
          <form
            action={action}
            className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end"
          >
            <input type="hidden" name="job_id" value={jobId} />
            <Button type="button" variant="outline" disabled={pending} onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="destructive" disabled={pending}>
              {pending ? "Deleting…" : "Delete job"}
            </Button>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
