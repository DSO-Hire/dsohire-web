/**
 * What the link to a filled or paused job shows: that it isn't taking
 * applications, and what else is open. Only for jobs that were once live. The employer name is masked exactly as
 * it was on the listing; confidential and internal-only jobs name nothing.
 */

import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { SiteShell } from "@/components/marketing/site-shell";
import { Button } from "@/components/ui/button";
import { getDisplayedDsoName, getDisplayedDsoNamesBatch } from "@/lib/dso/affiliation-display";
import { createSupabaseServerClient, createSupabaseServiceRoleClient } from "@/lib/supabase/server";

/** Page copy per state. The heading doubles as the browser title. */
export const CLOSED_COPY = {
  filled: {
    heading: "This job has been filled",
    body: "It isn't taking new applications. If you applied, your application and profile are still saved on DSO Hire.",
  },
  paused: {
    heading: "Not accepting applications right now",
    body: "This job isn't taking new applications at the moment. If you already applied, your application is still on file.",
  },
} as const;

export interface ClosedJob {
  id: string;
  status: keyof typeof CLOSED_COPY;
  roleCategory: string;
  /** Null when the job was confidential or internal-only. */
  shown: { title: string; employer: string } | null;
}

export async function loadClosedJob(id: string): Promise<ClosedJob | null> {
  // Service role: the public can only read live jobs.
  const { data: job } = await createSupabaseServiceRoleClient()
    .from("jobs")
    .select(
      "id, title, status, role_category, visibility, confidential, dso:dsos!jobs_dso_id_fkey!inner(id)"
    )
    // A suspended or removed company shows nothing, not even here.
    .eq("dso.status", "active")
    .is("dso.deleted_at", null)
    .eq("id", id)
    .in("status", ["filled", "paused"])
    .is("deleted_at", null)
    .not("posted_at", "is", null)
    .maybeSingle();
  if (!job) return null;

  let shown: ClosedJob["shown"] = null;
  if (!job.confidential && job.visibility === "public") {
    try {
      const { name } = await getDisplayedDsoName({ jobId: id, viewer: { role: "public" } });
      shown = { title: job.title as string, employer: name };
    } catch (err) {
      console.warn("[closed-job] name lookup failed", err);
    }
  }
  return {
    id,
    status: job.status as ClosedJob["status"],
    roleCategory: job.role_category as string,
    shown,
  };
}

export async function ClosedJobPage({ job }: { job: ClosedJob }) {
  const copy = CLOSED_COPY[job.status];
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.rpc("search_jobs_public", {
    category_filter: job.roleCategory,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
  } as any);
  const similar = ((data ?? []) as unknown as Array<{ id: string; title: string }>).slice(0, 5);
  const names = await getDisplayedDsoNamesBatch({
    jobIds: similar.map((j) => j.id),
    viewer: { role: "public" },
  });

  return (
    <SiteShell>
      <section className="mx-auto w-full max-w-3xl px-6 pb-24 pt-36 sm:px-10 sm:pt-44">
        {job.shown && (
          <p className="mb-4 text-base text-slate-body">
            {job.shown.title} at {job.shown.employer}
          </p>
        )}
        <h1 className="text-4xl font-extrabold leading-tight tracking-tight text-ink sm:text-5xl">
          {copy.heading}
        </h1>
        <p className="mt-5 max-w-prose text-base leading-relaxed text-slate-body">
          {copy.body}
        </p>
        <Button asChild variant="heritage" size="lg" className="mt-8">
          <Link href="/jobs">See open jobs</Link>
        </Button>

        {similar.length > 0 && (
          <div className="mt-16">
            <h2 className="text-xl font-bold tracking-tight text-ink">Similar jobs open now</h2>
            <ul className="mt-4 border-t border-[var(--rule)]">
              {similar.map((j) => (
                <li key={j.id} className="border-b border-[var(--rule)]">
                  <Link
                    href={`/jobs/${j.id}`}
                    className="flex items-center justify-between gap-6 py-4 text-ink transition-colors duration-150 hover:text-heritage-deep"
                  >
                    <span className="min-w-0">
                      <span className="block text-base font-bold">{j.title}</span>
                      <span className="mt-0.5 block text-sm text-slate-body">
                        {names.get(j.id)?.name ?? "Dental practice"}
                      </span>
                    </span>
                    <ArrowRight className="size-4 shrink-0" />
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>
    </SiteShell>
  );
}
