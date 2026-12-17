/**
 * /admin/dsos: customers first, then everyone who signed up without paying.
 * Verify, suspend and the rest live on each customer's own page.
 */

import type { Metadata } from "next";
import { nowMs } from "@/lib/admin/format";
import { loadCustomers } from "@/lib/admin/ops";
import { CustomersView } from "@/components/admin/views/customers";

export const metadata: Metadata = { title: "Customers · Admin", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function AdminCustomers() {
  return <CustomersView rows={await loadCustomers()} now={nowMs()} />;
}
