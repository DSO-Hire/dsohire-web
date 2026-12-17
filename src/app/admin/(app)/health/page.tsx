/**
 * /admin/health: is everything running, and did every email arrive? Built so
 * a silent failure shows up here before a customer mentions it.
 */

import type { Metadata } from "next";
import { requireSuperadmin } from "@/lib/admin/gate";
import { nowMs } from "@/lib/admin/format";
import { loadHealth } from "@/lib/admin/ops";
import { HealthView } from "@/components/admin/views/health";

export const metadata: Metadata = { title: "Health · Admin", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function AdminHealth() {
  await requireSuperadmin("/admin/health");
  return <HealthView h={await loadHealth()} now={nowMs()} />;
}
