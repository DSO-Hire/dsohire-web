import { renderOgCard } from "@/lib/og/card";

export const alt = "Where to post a job for a dental group or DSO (2026), DSO Hire Research";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function Image() {
  return renderOgCard({
    eyebrow: "DSO Hire Research · December 2026",
    title: "Where to post a job for a",
    accent: "dental group or DSO.",
    footer: "Job boards · Hiring platforms · Pay per hire, sourced",
  });
}
