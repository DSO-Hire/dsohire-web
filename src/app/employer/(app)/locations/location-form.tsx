"use client";

/**
 * LocationForm — shared form for /employer/locations/new and /employer/locations/[id].
 *
 * Wraps create / update server actions with useActionState. Field shape mirrors
 * the onboarding-form so DSOs see the same surface everywhere they enter
 * location info.
 */

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useState } from "react";
import { ArrowRight, Save } from "lucide-react";
import {
  createLocation,
  updateLocation,
  type LocationActionState,
} from "./actions";
import { normalizeStateInput } from "@/components/ui/state-combobox";
import { LocationAutocompleteField } from "@/components/ui/location-autocomplete-input";

export interface LocationFormInitial {
  id: string;
  name: string;
  address_line1: string | null;
  address_line2: string | null;
  city: string | null;
  state: string | null;
  postal_code: string | null;
  /**
   * Per-location DSO-affiliation toggle (Phase 4.5.b launch-blocker,
   * locked 2026-05-08). True (default) shows the DSO name on public
   * surfaces; false hides it for acquired-brand practices that retain
   * their original brand publicly.
   */
  public_dso_affiliation: boolean;
  /**
   * Anonymity tier 2 (2026-06-04). When true, the MASKED public/candidate name
   * for this location becomes a generic "Dental Office in {city}" instead of the
   * practice name. Default false. Internal/team views always see the real name.
   */
  anonymize_name: boolean;
  /**
   * Per-location practice website URL. Optional. Surfaced on candidate-
   * facing job listings only when public_dso_affiliation is true.
   */
  website: string | null;
}

interface LocationFormProps {
  dsoId: string;
  mode: "create" | "edit";
  initial?: LocationFormInitial;
  /**
   * The DSO's display name — interpolated into the affiliation toggle's
   * helper copy ("Display {dsoName} on the public job page"). Required
   * when mode = 'edit'; ignored on 'create' (toggle isn't shown there
   * since new locations default to public + can be flipped post-create).
   */
  dsoName?: string;
  /**
   * Create mode: the DSO's default for new practices (Settings > Affiliation).
   * The privacy choices are shown on create too, prefilled from this, so
   * nobody adds a practice without seeing whether it shows the group's name.
   */
  defaultPublicAffiliation?: boolean;
}

const initialState: LocationActionState = { ok: false };

export function LocationForm({
  dsoId,
  mode,
  initial,
  dsoName,
  defaultPublicAffiliation,
}: LocationFormProps) {
  const action = mode === "edit" ? updateLocation : createLocation;
  const [state, formAction, pending] = useActionState(action, initialState);
  const router = useRouter();
  const [showDsoAffiliation, setShowDsoAffiliation] = useState<boolean>(
    initial?.public_dso_affiliation ?? defaultPublicAffiliation ?? true
  );
  const [anonymizeName, setAnonymizeName] = useState<boolean>(
    initial?.anonymize_name ?? false
  );
  // After a successful save, refresh the route so the Server Component
  // re-fetches the dso_locations row and the next render of this form
  // (e.g. after the user navigates away + back, or hits Cancel + opens
  // the same location) sees the new value as `initial.public_dso_
  // affiliation`. Without router.refresh(), Next.js's RSC cache can
  // serve stale data even after the action's revalidatePath fires.
  // Caught by Cam 2026-05-08 PM on the affiliation toggle persistence
  // issue.
  useEffect(() => {
    if (state.ok && mode === "edit") {
      router.refresh();
    }
  }, [state, mode, router]);

  return (
    <form action={formAction} className="space-y-6 max-w-[720px]">
      <input type="hidden" name="dso_id" value={dsoId} />
      {mode === "edit" && initial && (
        <input type="hidden" name="location_id" value={initial.id} />
      )}

      <Field
        label="Location name"
        name="name"
        required
        autoComplete="organization"
        placeholder="Downtown Office"
        defaultValue={initial?.name ?? ""}
        helper="The name candidates see on the job listing — usually a neighborhood, mall, or street name. Not your DSO name."
      />

      <Field
        label="Street address"
        name="address_line1"
        autoComplete="street-address"
        placeholder="123 Main Street"
        defaultValue={initial?.address_line1 ?? ""}
        optional
      />

      <Field
        label="Suite / unit"
        name="address_line2"
        autoComplete="address-line2"
        placeholder="Suite 200"
        defaultValue={initial?.address_line2 ?? ""}
        optional
      />

      <div className="grid grid-cols-1 sm:grid-cols-[2fr_1fr_1.2fr] gap-4">
        <div className="sm:col-span-2">
          <label
            htmlFor="loc-city"
            className="block text-2xs font-bold tracking-[2px] uppercase text-slate-body mb-2"
          >
            City &amp; state <span className="text-heritage"> *</span>
          </label>
          <LocationAutocompleteField
            id="loc-city"
            cityName="city"
            stateName="state"
            defaultCity={initial?.city ?? ""}
            defaultState={normalizeStateInput(initial?.state ?? null) ?? ""}
            placeholder="Start typing a city…"
          />
        </div>
        <Field
          label="ZIP"
          name="postal_code"
          autoComplete="postal-code"
          placeholder="66208"
          defaultValue={initial?.postal_code ?? ""}
          optional
        />
      </div>

      <Field
        label="Practice website"
        name="website"
        autoComplete="url"
        placeholder="https://lakeshoredentalkc.com"
        defaultValue={initial?.website ?? ""}
        optional
        helper="Shown on the candidate-facing job listing — but only when this location is set to public (see Public Branding below). Leave blank to hide."
      />

      {/* Per-location DSO-affiliation toggle. Edit mode only — the
          create flow defaults to public; admins can flip after creation
          if the new location is an acquired brand. Form posts the
          checkbox value as `public_dso_affiliation`; unchecked means
          false. The hidden input ensures the field is always present
          in formData even when the checkbox is unchecked (browsers
          omit unchecked checkbox values, which would otherwise leave
          the existing DB value unchanged on submit). */}
      {(
        <div className="border border-[var(--rule-strong)] bg-cream/50 px-5 py-4">
          <div className="flex items-center justify-between gap-3 mb-2">
            <div className="text-2xs font-bold tracking-[2.5px] uppercase text-heritage-deep">
              Public Branding
            </div>
            {/* Persistent at-a-glance status badge — reads from the
                ORIGINAL initial value (server-rendered prop) so the
                user can always see what's currently saved. The form
                state above shows their pending edit; this shows the
                last-persisted truth. After save, router.refresh()
                pulls a fresh prop and this badge re-aligns. */}
            {mode === "edit" && (
            <span
              className={
                "inline-flex items-center px-2 py-0.5 text-2xs font-bold tracking-[1.2px] uppercase " +
                ((initial?.public_dso_affiliation ?? true)
                  ? "bg-heritage text-primary-foreground"
                  : "bg-primary text-primary-foreground")
              }
            >
              {(initial?.public_dso_affiliation ?? true)
                ? "Currently public"
                : "Currently private"}
            </span>
            )}
          </div>
          <label className="flex items-start gap-3 cursor-pointer">
            <input
              type="checkbox"
              name="public_dso_affiliation_checkbox"
              checked={showDsoAffiliation}
              onChange={(e) => setShowDsoAffiliation(e.currentTarget.checked)}
              className="mt-1 h-4 w-4 accent-heritage cursor-pointer flex-shrink-0"
            />
            <div className="min-w-0">
              <div className="text-sm font-semibold text-ink">
                Display{" "}
                <span className="text-heritage-deep">
                  {dsoName ?? "your DSO"}
                </span>{" "}
                on the public job page
              </div>
              <p className="mt-1 text-xs text-slate-meta leading-relaxed">
                When off, candidates see this practice as a standalone
                brand. They won&apos;t see {dsoName ?? "your DSO"}{" "}
                anywhere — not on the job, the location page, the apply
                flow, or in confirmation emails. Use this for acquired
                practices that keep their original public brand.
              </p>
              <p className="mt-2 text-xs text-slate-meta leading-relaxed">
                Multi-location jobs that include a private location will
                also hide {dsoName ?? "the DSO name"} on every other
                location they touch — &ldquo;most-private&rdquo;
                inherits across the whole job.
              </p>
              {mode === "edit" && showDsoAffiliation !==
                (initial?.public_dso_affiliation ?? true) && (
                <p className="mt-2 text-xs text-warning font-semibold">
                  Unsaved change. Click Save to persist.
                </p>
              )}
            </div>
          </label>
          {/* Hidden field carries the actual boolean value to the action.
              Always present, regardless of checkbox state. */}
          <input
            type="hidden"
            name="public_dso_affiliation"
            value={showDsoAffiliation ? "true" : "false"}
          />
        </div>
      )}

      {/* Anonymity tier 2 — hide the practice NAME too (2026-06-04). When on,
          masked public/candidate listings show a neutral "Dental Office in
          {city}" instead of this practice's name. Edit-mode only; same
          hidden-input pattern as the affiliation toggle above. */}
      {(
        <div className="border border-[var(--rule-strong)] bg-cream/50 px-5 py-4">
          <div className="flex items-center justify-between gap-3 mb-3">
            <div className="text-2xs font-bold tracking-[1.5px] uppercase text-heritage-deep">
              Practice-name anonymity
            </div>
            {mode === "edit" && (
            <span
              className={
                "inline-flex items-center px-2 py-0.5 text-2xs font-bold tracking-[1.2px] uppercase " +
                ((initial?.anonymize_name ?? false)
                  ? "bg-primary text-primary-foreground"
                  : "bg-heritage text-primary-foreground")
              }
            >
              {(initial?.anonymize_name ?? false) ? "Name hidden" : "Name shown"}
            </span>
            )}
          </div>
          <label className="flex items-start gap-3 cursor-pointer">
            <input
              type="checkbox"
              name="anonymize_name_checkbox"
              checked={anonymizeName}
              onChange={(e) => setAnonymizeName(e.currentTarget.checked)}
              className="mt-1 h-4 w-4 accent-heritage cursor-pointer flex-shrink-0"
            />
            <div className="min-w-0">
              <div className="text-sm font-semibold text-ink">
                Hide this practice&apos;s name on public + candidate views
              </div>
              <p className="mt-1 text-xs text-slate-body leading-relaxed">
                On masked listings, show a neutral{" "}
                <span className="font-semibold text-ink">
                  &ldquo;Dental Office in {initial?.city ?? "your city"}&rdquo;
                </span>{" "}
                instead of the practice name (and hide the practice logo). Your
                team always sees the real name. Most useful alongside hiding the{" "}
                {dsoName ?? "DSO"} name above.
              </p>
              {mode === "edit" && anonymizeName !== (initial?.anonymize_name ?? false) && (
                <p className="mt-2 text-xs text-warning font-semibold">
                  Unsaved change. Click Save to persist.
                </p>
              )}
            </div>
          </label>
          <input
            type="hidden"
            name="anonymize_name"
            value={anonymizeName ? "true" : "false"}
          />
        </div>
      )}

      {state.error && (
        <div className="bg-danger-bg border-l-4 border-danger p-4">
          <p className="text-sm text-danger">{state.error}</p>
        </div>
      )}

      {state.ok && mode === "edit" && (
        <div className="bg-cream border-l-4 border-heritage p-4">
          <p className="text-sm text-ink font-semibold">Saved.</p>
        </div>
      )}

      <div className="flex flex-wrap gap-3 pt-4 border-t border-[var(--rule)]">
        <button
          type="submit"
          disabled={pending}
          className="inline-flex items-center gap-2.5 px-9 py-4 bg-primary text-primary-foreground text-xs font-bold tracking-[2px] uppercase hover:bg-primary/90 transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
        >
          {pending
            ? mode === "create"
              ? "Adding…"
              : "Saving…"
            : mode === "create"
              ? "Add Location"
              : "Save Changes"}
          {!pending &&
            (mode === "create" ? (
              <ArrowRight className="h-4 w-4" />
            ) : (
              <Save className="h-4 w-4" />
            ))}
        </button>
        <Link
          href="/employer/locations"
          className="inline-flex items-center gap-2.5 px-7 py-4 border border-[var(--rule-strong)] text-ink text-xs font-bold tracking-[2px] uppercase hover:bg-cream transition-colors"
        >
          Cancel
        </Link>
      </div>
    </form>
  );
}

/* ───── small input ───── */

function Field({
  label,
  name,
  required,
  optional,
  placeholder,
  defaultValue,
  autoComplete,
  maxLength,
  uppercase,
  helper,
}: {
  label: string;
  name: string;
  required?: boolean;
  optional?: boolean;
  placeholder?: string;
  defaultValue?: string | number;
  autoComplete?: string;
  maxLength?: number;
  uppercase?: boolean;
  helper?: string;
}) {
  return (
    <div>
      <label
        htmlFor={`loc-${name}`}
        className="block text-2xs font-bold tracking-[2px] uppercase text-slate-body mb-2"
      >
        {label}
        {required && <span className="text-heritage"> *</span>}
        {optional && (
          <span className="text-slate-meta font-normal normal-case tracking-normal">
            {" "}
            (optional)
          </span>
        )}
      </label>
      <input
        id={`loc-${name}`}
        name={name}
        required={required}
        placeholder={placeholder}
        defaultValue={defaultValue}
        autoComplete={autoComplete}
        maxLength={maxLength}
        className={`w-full px-4 py-3 bg-cream border border-[var(--rule-strong)] text-ink text-sm placeholder:text-slate-meta focus:outline-none focus:border-heritage focus:ring-1 focus:ring-heritage transition-colors ${
          uppercase ? "uppercase" : ""
        }`}
      />
      {helper && (
        <p className="mt-1.5 text-xs text-slate-meta leading-relaxed">
          {helper}
        </p>
      )}
    </div>
  );
}
