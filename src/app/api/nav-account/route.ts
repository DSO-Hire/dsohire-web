/**
 * GET /api/nav-account — tells a saved public page which menu the signed-in
 * visitor should see. Returns only their audience, never who they are.
 */
import { NextResponse } from "next/server";
import { loadNavAudience } from "@/lib/marketing/nav-account-server";

export async function GET() {
  return NextResponse.json(
    { audience: await loadNavAudience() },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
