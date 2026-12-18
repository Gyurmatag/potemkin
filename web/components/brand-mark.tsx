import { useId } from "react";
import { cn } from "@/lib/utils";

/**
 * The Potemkin mark: the front of a building, drawn solid, with its depth drawn dashed because
 * there is nothing behind it. A facade, a Potemkin village. Ink on paper; the depth is quieter.
 * `dim` is the quiet version for empty states.
 */
export function FacadeMark({ className, dim = false, title }: { className?: string; dim?: boolean; title?: string }) {
  const id = useId();
  const gradient = `facade-${id.replace(/[^a-zA-Z0-9_-]/g, "")}`;
  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      role={title ? "img" : undefined}
      aria-hidden={title ? undefined : true}
      aria-label={title}
      className={cn("shrink-0", dim && "opacity-45", className)}
    >
      <defs>
        <linearGradient id={gradient} x1="5" y1="27" x2="27" y2="3" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor={dim ? "var(--faint)" : "var(--ink)"} />
          <stop offset="1" stopColor={dim ? "var(--faint)" : "var(--ink)"} />
        </linearGradient>
      </defs>
      <g stroke={`url(#${gradient})`} strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
        {/* depth that is not there */}
        <path d="M13.5 7.5 18.5 4.5 25.5 10.5V23.5L20.5 26.5M20.5 13.5 25.5 10.5" strokeDasharray="1.5 2.25" opacity="0.55" />
        {/* the front */}
        <path d="M5.5 13.5 13 7.5 20.5 13.5V26.5H5.5Z" />
        <path d="M8.5 16.5h3v3h-3zM14.5 16.5h3v3h-3zM11.5 26.5v-3.5h3v3.5" />
      </g>
    </svg>
  );
}

/** An empty state that looks intentional: the dim facade and one plain sentence. */
export function EmptyState({ title, children, className }: { title?: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={cn("flex flex-col items-start gap-3 px-5 py-8", className)}>
      <FacadeMark dim className="size-9" />
      <div className="flex flex-col gap-1 text-sm">
        {title ? <p className="font-medium text-ink">{title}</p> : null}
        <p className="max-w-prose text-muted-foreground">{children}</p>
      </div>
    </div>
  );
}
