/**
 * What needs the founder today. Pure, so every rule is testable: given the
 * current state, return the short list of things worth acting on, most
 * urgent first. A quiet list means nothing is wrong, so a rule only belongs
 * here if there is something a person can do about it.
 */

import type { Customer, Health, OpsApplication, OpsJob, PendingInvite, Pulse } from "./ops";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

export type Turn = "office" | "applicant" | "interview" | "talking" | "closed";

/** Whose move it is on an application. */
export function whoseTurn(a: OpsApplication): Turn {
  if (a.withdrawn_at || a.hired_at || ["rejected", "withdrawn", "hired"].includes(a.stage_kind ?? "")) {
    return "closed";
  }
  if (a.interview_at) return "interview";
  if (!a.answered_at) return "office";
  if (a.last_applicant_at && (!a.last_office_at || a.last_applicant_at > a.last_office_at)) {
    return "office";
  }
  if (a.last_office_at && a.last_office_read === false) return "applicant";
  return "talking";
}

/** When the current wait started. */
export function waitingSince(a: OpsApplication): string {
  const turn = whoseTurn(a);
  if (turn === "office") return a.answered_at ? (a.last_applicant_at ?? a.created_at) : a.created_at;
  if (turn === "applicant") return a.last_office_at ?? a.created_at;
  return a.stage_entered_at ?? a.created_at;
}

export interface AttentionItem {
  key: string;
  /** "now" is a problem today; "soon" is worth a nudge. */
  tone: "now" | "soon";
  title: string;
  detail: string;
  href: string;
  linkLabel: string;
  /** Invites that can be re-sent from the list. */
  invites?: { dsoId: string; people: PendingInvite[] };
}

export function age(iso: string, now: number): string {
  const ms = Math.max(0, now - new Date(iso).getTime());
  const mins = Math.round(ms / 60_000);
  if (mins < 60) return mins <= 1 ? "1 minute" : `${mins} minutes`;
  const hours = Math.round(ms / HOUR);
  if (hours < 48) return hours === 1 ? "1 hour" : `${hours} hours`;
  return `${Math.round(ms / DAY)} days`;
}

function plural(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}

function place(p: { city: string | null; state: string | null } | null): string {
  return [p?.city, p?.state].filter(Boolean).join(", ");
}

export function buildAttention(input: {
  customers: Customer[];
  jobs: OpsJob[];
  applications: OpsApplication[];
  pulse: Pulse | null;
  health: Health | null;
  now: number;
}): AttentionItem[] {
  const { customers, jobs, applications, pulse, health, now } = input;
  const out: AttentionItem[] = [];
  const since = (iso: string) => now - new Date(iso).getTime();

  if (health) {
    const open = health.broken.filter((b) => since(b.created_at) < 3 * DAY);
    if (open.length > 0) {
      out.push({
        key: "broken",
        tone: "now",
        title: `${plural(open.length, "step")} in a live application didn't go through`,
        detail: "One side may not know what the other did.",
        href: "/admin/health",
        linkLabel: "See what broke",
      });
    }
    const beat = health.heartbeats["founder-alerts"];
    if (beat && since(beat) > HOUR) {
      out.push({
        key: "monitor",
        tone: "now",
        title: `The monitor hasn't run for ${age(beat, now)}`,
        detail: "It re-sends missed emails and alerts you when something breaks.",
        href: "/admin/health",
        linkLabel: "Open health",
      });
    }
  }

  if (pulse && pulse.billing_attention > 0) {
    out.push({
      key: "billing",
      tone: "now",
      title: `${plural(pulse.billing_attention, "payment")} didn't go through`,
      detail: "A customer's card failed or their payment is incomplete.",
      href: "/admin/dsos",
      linkLabel: "See customers",
    });
  }

  for (const a of applications) {
    const turn = whoseTurn(a);
    const wait = since(waitingSince(a));
    const where = [a.job_title, place(a.place)].filter(Boolean).join(", ");
    if (turn === "office" && wait > DAY) {
      out.push({
        key: `office:${a.id}`,
        tone: wait > 3 * DAY ? "now" : "soon",
        title: a.answered_at
          ? `${a.dso_name} hasn't answered an applicant for ${age(waitingSince(a), now)}`
          : `An applicant has waited ${age(waitingSince(a), now)} for a first reply`,
        detail: `${where} at ${a.dso_name}`,
        href: `/admin/applications#${a.id}`,
        linkLabel: "Open",
      });
    } else if (turn === "applicant" && wait > DAY) {
      out.push({
        key: `applicant:${a.id}`,
        tone: "soon",
        title: `An applicant hasn't opened the office's message in ${age(waitingSince(a), now)}`,
        detail: `${where} at ${a.dso_name}${a.last_office_emailed ? ". The email was sent." : ""}`,
        href: `/admin/applications#${a.id}`,
        linkLabel: "Open",
      });
    }
  }

  for (const c of customers) {
    const stuck = c.invites.filter((i) => i.expired || i.other_account);
    if (stuck.length > 0) {
      out.push({
        key: `invites:${c.id}`,
        tone: c.paying ? "now" : "soon",
        title: `${plural(stuck.length, "person", "people")} can't get into ${c.name}`,
        detail: stuck
          .map((i) => (i.other_account ? `${i.email} signed up separately` : `${i.email}'s invite expired`))
          .join(". "),
        href: `/admin/dso/${c.id}`,
        linkLabel: "Open customer",
        invites: { dsoId: c.id, people: stuck },
      });
    }
    if (c.cancelling) {
      out.push({
        key: `cancel:${c.id}`,
        tone: "now",
        title: `${c.name} is set to cancel`,
        detail: "Their plan won't renew. A call now is worth more than one after it ends.",
        href: `/admin/dso/${c.id}`,
        linkLabel: "Open customer",
      });
    }
    if (c.paying && (!c.last_seen_at || since(c.last_seen_at) > 7 * DAY)) {
      out.push({
        key: `quiet:${c.id}`,
        tone: "soon",
        title: `${c.name} hasn't signed in for ${c.last_seen_at ? age(c.last_seen_at, now) : "a while"}`,
        detail: "Paying customers who go quiet are the ones who leave.",
        href: `/admin/dso/${c.id}`,
        linkLabel: "Open customer",
      });
    }
    if (c.paying && c.live_jobs === 0) {
      out.push({
        key: `nojobs:${c.id}`,
        tone: "soon",
        title: `${c.name} is paying but has no live jobs`,
        detail: "Offer to set the next one up with them.",
        href: `/admin/dso/${c.id}`,
        linkLabel: "Open customer",
      });
    }
    if (!c.paying && !c.sub_status && !c.duplicate_of && since(c.created_at) < 21 * DAY) {
      out.push({
        key: `unpaid:${c.id}`,
        tone: "soon",
        title: `${c.name} signed up but didn't choose a plan`,
        detail: `${age(c.created_at, now)} ago${c.owner_email ? `, ${c.owner_email}` : ""}`,
        href: `/admin/dso/${c.id}`,
        linkLabel: "Open",
      });
    }
  }

  for (const j of jobs) {
    if (j.status !== "active" || !j.posted_at || j.applications > 0) continue;
    if (since(j.posted_at) < 7 * DAY) continue;
    out.push({
      key: `dry:${j.id}`,
      tone: "soon",
      title: `No applicants in ${age(j.posted_at, now)} for ${j.title}${j.city ? ` in ${j.city}` : ""}`,
      detail:
        j.views === 0
          ? "Nobody has seen it yet. It needs sharing."
          : `${plural(j.views, "person", "people")} looked, ${j.starts} started. ${
              j.starts === 0 ? "More eyes would help." : "They're stopping partway through."
            }`,
      href: `/admin/job/${j.id}`,
      linkLabel: "Open job",
    });
  }

  if (pulse && pulse.support_open > 0) {
    out.push({
      key: "support",
      tone: "now",
      title: `${plural(pulse.support_open, "support question")} waiting`,
      detail: "From customers or candidates.",
      href: "/admin/support/conversations",
      linkLabel: "Answer",
    });
  }

  return out.sort((x, y) => Number(y.tone === "now") - Number(x.tone === "now"));
}
