/** The quiet backdrop behind the log in and sign up cards: two soft orbs, far out of focus. */
export function AuthShell({ children }: { children: React.ReactNode }) {
  return (
    <main className="relative isolate grid min-h-[calc(100dvh-var(--header-h))] place-items-center overflow-hidden px-5 py-16">
      <div aria-hidden className="pointer-events-none absolute inset-0 -z-10">
        <div className="orb orb-village absolute -top-40 -left-40 size-[28rem] opacity-25 blur-2xl" />
        <div className="orb orb-chain absolute -right-32 -bottom-48 size-[26rem] opacity-20 blur-2xl" />
      </div>
      {children}
    </main>
  );
}
