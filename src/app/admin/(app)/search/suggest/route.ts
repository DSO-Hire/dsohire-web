/** Results for the admin Cmd-K palette. Internal staff only. */

import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { searchAdmin } from "@/lib/admin/search";

export const dynamic = "force-dynamic";

const KIND = { dso: "Customer", candidate: "Candidate", job: "Job", application: "Application" } as const;

export async function GET(request: Request) {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json([], { status: 401 });
  const { data: row } = await supabase
    .from("admin_users")
    .select("id")
    .eq("auth_user_id", user.id)
    .maybeSingle();
  if (!row) return NextResponse.json([], { status: 403 });

  const q = new URL(request.url).searchParams.get("q") ?? "";
  const results = await searchAdmin(q);
  return NextResponse.json(
    results.slice(0, 12).map((r) => ({
      key: `${r.type}:${r.id}`,
      label: r.title,
      sub: r.status ? `${KIND[r.type]}, ${r.status}` : KIND[r.type],
      href: r.href,
    })),
    { headers: { "cache-control": "no-store" } }
  );
}
