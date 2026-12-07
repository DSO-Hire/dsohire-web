import { permanentRedirect } from "next/navigation";

/**
 * The public changelog was retired 2026-12-07 (it had stopped being
 * updated). Old links and search results land on the homepage instead of a
 * 404. Page-level redirect on purpose, same as /for-dsos (see its note on
 * config-level redirects breaking the Vercel build). The entries live on in
 * git history (src/content/changelog, removed in the same commit).
 */
export default function ChangelogRedirect() {
  permanentRedirect("/");
}
