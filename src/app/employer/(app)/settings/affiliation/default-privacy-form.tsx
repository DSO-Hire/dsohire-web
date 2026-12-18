"use client";

/**
 * The DSO-wide starting privacy for new practices. Two plain choices;
 * existing practices are never changed by this.
 */

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import {
  updateDefaultPublicAffiliation,
  type AffiliationActionState,
} from "./actions";

const initialState: AffiliationActionState = { ok: false };

export function DefaultPrivacyForm({
  current,
  dsoName,
}: {
  current: boolean;
  dsoName: string;
}) {
  const [state, action, pending] = useActionState(updateDefaultPublicAffiliation, initialState);
  return (
    <form action={action} className="space-y-3">
      <fieldset className="space-y-2">
        <legend className="sr-only">Default for new practices</legend>
        <label className="flex items-start gap-3 border border-[var(--rule-strong)] bg-card px-4 py-3 cursor-pointer">
          <input
            type="radio"
            name="default_public_affiliation"
            value="true"
            defaultChecked={current}
            className="mt-1 h-4 w-4 accent-heritage"
          />
          <span>
            <span className="block text-sm font-semibold text-ink">Show {dsoName} on their listings</span>
            <span className="block text-xs text-slate-body leading-relaxed">
              Best when your practices carry your group&apos;s brand.
            </span>
          </span>
        </label>
        <label className="flex items-start gap-3 border border-[var(--rule-strong)] bg-card px-4 py-3 cursor-pointer">
          <input
            type="radio"
            name="default_public_affiliation"
            value="false"
            defaultChecked={!current}
            className="mt-1 h-4 w-4 accent-heritage"
          />
          <span>
            <span className="block text-sm font-semibold text-ink">Show only the practice&apos;s own name</span>
            <span className="block text-xs text-slate-body leading-relaxed">
              Best when you acquire practices that keep their original brand.
            </span>
          </span>
        </label>
      </fieldset>
      <div className="flex items-center gap-3">
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : "Save default"}
        </Button>
        {state.ok && state.message && <span className="text-xs text-heritage-deep">{state.message}</span>}
        {state.error && <span className="text-xs text-danger">{state.error}</span>}
      </div>
    </form>
  );
}
