import { cn } from "@/lib/utils";

/** A screen's title row: compact, one line of plain description, the screen's actions on the right. */
export function PageHeader({
  title,
  description,
  actions,
  titleClassName,
  children,
}: {
  title: React.ReactNode;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  titleClassName?: string;
  children?: React.ReactNode;
}) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
      <div className="flex min-w-0 flex-col gap-1">
        <div className="flex min-w-0 flex-wrap items-center gap-2.5">
          <h1 className={cn("truncate text-[1.375rem] leading-7 font-semibold tracking-[-0.02em] text-ink", titleClassName)}>{title}</h1>
          {children}
        </div>
        {description ? <p className="max-w-3xl text-[0.8125rem] leading-5 text-muted-foreground">{description}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </header>
  );
}

export type Stat = { label: string; value: React.ReactNode; className?: string };

/** A row of facts in one glass panel, divided by hairlines: the header strip of a detail screen. */
export function StatStrip({ stats, className }: { stats: Stat[]; className?: string }) {
  return (
    <dl className={cn("glass flex flex-wrap divide-x divide-line overflow-hidden rounded-lg", className)}>
      {stats.map((stat) => (
        <div key={stat.label} className={cn("flex min-w-[9rem] flex-1 flex-col justify-center gap-0.5 px-4 py-2", stat.className)}>
          <dt className="text-[0.6875rem] leading-4 text-muted-foreground">{stat.label}</dt>
          <dd className="flex min-h-5 min-w-0 items-center text-[0.8125rem] leading-5 font-semibold text-ink tabular-nums">{stat.value}</dd>
        </div>
      ))}
    </dl>
  );
}
