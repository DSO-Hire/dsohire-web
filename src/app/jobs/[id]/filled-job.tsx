/**
 * What a filled job's link shows: that it's filled, and what else is open.
 * Only for jobs that were once live. The employer name is masked exactly as
 * it was on the listing; confidential and internal-only jobs name nothing.
 */

import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { SiteShell } from "@/components/marketing/site-shell";
import { Button } from "@/components/ui/button";
import { getDisplayedDsoName, getDisplayedDsoNamesBatch } from "@/lib/dso/affiliation-display";
import { createSupabaseServerClient, createSupabaseServiceRoleClient } from "@/lib/supabase/server";

export interface FilledJob {
  id: string;
  roleCategory: string;
  /** Null when the job was confidential or internal-only. */
  shown: { title: string; employer: string } | null;
}

export async function loadFilledJob(id: string): Promise<FilledJob | null> {
  // Service role: the public can only read live jobs.
  const { data: job } = await createSupabaseServiceRoleClient()
    .from("jobs")
    .select("id, title, role_category, visibility, confidential")
    .eq("id", id)
    .eq("status", "filled")
    .is("deleted_at", null)
    .not("posted_at", "is", null)
    .maybeSingle();
  if (!job) return null;

  let shown: FilledJob["shown"] = null;
  if (!job.confidential && job.visibility === "public") {
    try {
      const { name } = await getDisplayedDsoName({ jobId: id, viewer: { role: "public" } });
      shown = { title: job.title as string, employer: name };
    } catch (err) {
      console.warn("[filled-job] name lookup failed", err);
    }
  }
  return { id, roleCategory: job.role_category as string, shown };
}

export async function FilledJobPage({ job }: { job: FilledJob }) {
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
          This job has been filled
        </h1>
        <p className="mt-5 max-w-prose text-base leading-relaxed text-slate-body">
          It isn&apos;t taking new applications. If you applied, your application and profile are
          still saved on DSO Hire.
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
