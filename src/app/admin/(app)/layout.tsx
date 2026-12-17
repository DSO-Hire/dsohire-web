/**
 * Admin frame and Tier-1 gate for every /admin/* page. `(app)` is a route
 * group, so URLs are unchanged. The gate (admin_users membership) runs once
 * here; founder-only pages check again themselves.
 *
 * Desktop gets a rail pinned to the viewport. Phones get a top bar with the
 * same pages in a drawer, so the admin works from a pocket.
 */

import type { ReactNode } from "react";
import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { isSuperadminEmail } from "@/lib/admin/gate";
import { INTERNAL_DEVICE_COOKIE } from "@/lib/analytics/recording";
import { AdminMobileMenu, AdminNav, AdminPalette, SearchButton, SignOut } from "@/components/admin/admin-nav";
import { MarkDevice } from "@/components/admin/client";
import { BrandLockup } from "@/components/marketing/site-shell";

export default async function AdminAppLayout({ children }: { children: ReactNode }) {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/admin/sign-in?next=/admin");

  const { data: adminRow } = await supabase
    .from("admin_users")
    .select("id, role, full_name")
    .eq("auth_user_id", user.id)
    .maybeSingle();
  // Signed in but not staff: don't advertise that /admin exists.
  if (!adminRow) redirect("/employer/dashboard");

  const founder = isSuperadminEmail(user.email);
  const name = (adminRow.full_name as string | null) ?? user.email ?? "Admin";
  const marked = (await cookies()).get(INTERNAL_DEVICE_COOKIE)?.value === "1";

  return (
    <div className="min-h-dvh bg-ivory lg:flex">
      {founder && !marked && <MarkDevice />}
      <AdminPalette founder={founder} />

      <div className="sticky top-0 z-40 flex items-center gap-3 bg-hero px-4 py-2 text-hero-foreground lg:hidden">
        <Link href="/admin" aria-label="Today" className="shrink-0">
          <BrandLockup dark height={26} />
        </Link>
        <div className="ml-auto w-40">
          <SearchButton />
        </div>
        <AdminMobileMenu founder={founder} name={name} />
      </div>

      <aside className="sticky top-0 hidden h-dvh w-[232px] shrink-0 flex-col bg-hero text-hero-foreground lg:flex">
        <div className="shrink-0 px-5 pt-6 pb-5">
          <Link href="/admin" className="mb-6 block" aria-label="Today">
            <BrandLockup dark height={30} />
          </Link>
          <SearchButton />
        </div>
        <nav aria-label="Admin" className="flex-1 overflow-y-auto pb-5">
          <AdminNav founder={founder} />
        </nav>
        <SignOut name={name} />
      </aside>

      <main className="min-w-0 flex-1 px-4 py-8 sm:px-8 lg:px-12 lg:py-12">
        <div className="mx-auto max-w-[1240px]">{children}</div>
      </main>
    </div>
  );
}
