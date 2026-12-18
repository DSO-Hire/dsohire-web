"use client";

/**
 * EmployerRailNav — the desktop rail's grouped nav list. Split out of
 * employer-shell.tsx so the active-item highlight can be derived from the URL
 * (usePathname) now that the shell lives in a persistent layout and no longer
 * receives an `active` prop.
 *
 * Icons arrive as PRE-RENDERED nodes from the (server) shell — Server
 * Components can't hand a component reference across the client boundary, but
 * a ReactNode is fine. Each icon node already carries its `rail-ic-*` classes
 * from the shell (so globals.css keeps each icon's hover animation); this
 * component only owns the per-row active state + chrome.
 */

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { MessageSquareReply } from "lucide-react";
import { Eyebrow } from "@/components/brand/eyebrow";
import { openMessenger } from "@/components/messenger/messenger-launcher";
import { isEmployerNavItemActive } from "./employer-nav-active";

export interface RailNavItem {
  id: string;
  label: string;
  href: string;
  /** Pre-rendered icon node (carries its rail-ic-* classes from the shell). */
  icon: ReactNode;
  /** Optional unread/notification badge — heritage pill when > 0. */
  badge?: number;
}

export interface RailNavGroup {
  group: string;
  /** Named eyebrow (GROUP_LABELS) shown above the group's rows. */
  label: string;
  items: RailNavItem[];
}

export function EmployerRailNav({ groups }: { groups: RailNavGroup[] }) {
  const pathname = usePathname() ?? "";
  return (
    <>
      {groups.map((group) => (
        <ul key={group.group} className="list-none space-y-0.5">
          <Eyebrow
            as="li"
            aria-hidden="true"
            className="rail-glabel pt-3.5 pb-1.5 px-2.5 text-sidebar-foreground/55"
          >
            {group.label}
          </Eyebrow>
          {group.items.map((item) => {
            const isActive = isEmployerNavItemActive(pathname, item);
            return (
              <li key={item.id} className="flex items-stretch">
                <Link
                  href={item.href}
                  data-tip={item.label}
                  className={
                    "rail-item group relative flex flex-1 min-w-0 items-center gap-3 px-3 py-2 text-xs font-semibold tracking-[0.2px] border border-transparent transition-colors " +
                    (isActive
                      ? "rail-item-on text-sidebar-foreground"
                      : "text-sidebar-foreground/80 hover:bg-sidebar-foreground/5 hover:text-sidebar-foreground")
                  }
                >
                  {item.icon}
                  <span className="rail-label flex-1">{item.label}</span>
                  {item.badge && item.badge > 0 ? (
                    <span
                      aria-label={`${item.badge} unread`}
                      className="rail-badge ml-2 inline-flex items-center justify-center bg-heritage-deep px-1.5 py-0.5 text-2xs font-bold text-primary-foreground min-w-[18px]"
                    >
                      {item.badge > 99 ? "99+" : item.badge}
                    </span>
                  ) : null}
                </Link>
                {item.id === "inbox" && (
                  // Quick reply: the docked Messages panel, without leaving
                  // the page you're on. (Replaces the old floating button.)
                  // rail-label hides it in the slim rail, like the labels.
                  <button
                    type="button"
                    onClick={() => openMessenger("messages")}
                    aria-label="Quick reply to candidates"
                    title="Quick reply without leaving this page"
                    className="rail-label shrink-0 px-2 text-sidebar-foreground/60 hover:text-sidebar-foreground hover:bg-sidebar-foreground/5 transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-heritage"
                  >
                    <MessageSquareReply className="h-4 w-4" aria-hidden="true" />
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      ))}
    </>
  );
}
