/**
 * /candidate/claim: where a guest applicant opens their application.
 *
 * Every email to a guest links here (?email= and ?next=). We send a 6-digit
 * code, they type it in, and their guest application becomes a full account
 * with no password. Someone already signed in goes straight through.
 */

import Link from "next/link";
import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { SiteShell } from "@/components/marketing/site-shell";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { ClaimForm } from "./claim-form";

export const metadata: Metadata = {
  title: "Open your application · DSO Hire",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default async function ClaimPage({
  searchParams,
}: {
  searchParams: Promise<{ email?: string; next?: string }>;
}) {
  const sp = await searchParams;
  const email = (sp.email ?? "").trim().toLowerCase();
  const next = /^\/(candidate|jobs)\//.test(sp.next ?? "") ? sp.next! : "/candidate/dashboard";

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (user) {
    const { data: candidate } = await supabase
      .from("candidates")
      .select("id")
      .eq("auth_user_id", user.id)
      .maybeSingle();
    if (candidate) redirect(next);
  }

  return (
    <SiteShell>
      <div className="mx-auto max-w-[560px] px-6 pb-24 pt-32 sm:pt-40">
        <h1 className="text-3xl font-extrabold leading-[1.08] tracking-[-0.03em] text-ink sm:text-4xl">
          Open your application
        </h1>
        <p className="mb-8 mt-4 text-base leading-relaxed text-slate-body">
          See messages, interview times and where things stand. We&apos;ll email you a
          code to confirm it&apos;s you. There&apos;s no password to set up.
        </p>
        <ClaimForm email={email} next={next} />
        <p className="mt-12 border-t border-[var(--rule)] pt-6 text-sm text-slate-body">
          Already use a password?{" "}
          <Link
            href={`/candidate/sign-in?next=${encodeURIComponent(next)}`}
            className="font-semibold text-heritage-deep underline underline-offset-4 hover:text-ink"
          >
            Sign in
          </Link>
        </p>
      </div>
    </SiteShell>
  );
}
