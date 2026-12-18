import { cn } from "@/lib/utils";

/** A titled glass panel of the Status page: heading, one line of description, an optional action. */
export function Panel({
  title,
  description,
  action,
  className,
  children,
}: {
  title: string;
  description?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <section className={cn("glass overflow-hidden rounded-lg", className)}>
      <div className="flex items-start justify-between gap-4 border-b border-line px-4 py-2.5">
        <div className="flex min-w-0 flex-col gap-0.5">
          <h2 className="text-[0.875rem] font-semibold tracking-[-0.01em] text-ink">{title}</h2>
          {description ? <p className="text-[0.75rem] leading-[1.125rem] text-muted-foreground">{description}</p> : null}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}
