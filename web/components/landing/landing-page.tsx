import { ArrowRight, Check } from "lucide-react";
import Link from "next/link";
import { FacadeMark } from "@/components/brand-mark";
import { Button } from "@/components/ui/button";
import { CopySnippet } from "./copy-snippet";
import { Showcase } from "./showcase";

const REPO_URL = "https://github.com/Gyurmatag/potemkin";

/**
 * The public face of Potemkin: what it is, how it works, the one line that installs it. Light and
 * quiet; every claim on it is something the running system does.
 */
export function LandingPage({ origin, ledgerAddress }: { origin: string; ledgerAddress: string | null }) {
  const snippet = `<script src="${origin}/tag.js" data-site="your-site" defer></script>`;
  return (
    <main className="flex flex-col">
      {/* hero */}
      <section className="mx-auto w-full max-w-[1440px] px-5 pt-20 pb-14 sm:px-8 lg:pt-32 lg:pb-20">
        <div className="grid items-end gap-8 lg:grid-cols-2 lg:gap-16">
          <h1 className="display text-[clamp(2.75rem,6.2vw,5.5rem)]">
            <span className="accent-serif">Deception</span> for the AI agents that attack your app
          </h1>
          <p className="max-w-[38rem] text-[1.1875rem] leading-[1.6] text-ink-2 lg:pb-3">
            Potemkin runs your app on the edge and plants per-session keys that only an automated client picks up. People and AI
            agents get your real app. The ones that use a planted key or send an exploit are moved into their own decoy copy, and the
            address that drains a planted wallet is recorded on-chain.
          </p>
        </div>
        <div className="mt-10 flex flex-wrap gap-3">
          <Button asChild size="lg" className="h-12 px-6 text-base">
            <Link href="/signup?next=/onboarding">Get started</Link>
          </Button>
          <Button asChild variant="outline" size="lg" className="h-12 px-6 text-base">
            <Link href="/demo">Try the live demo</Link>
          </Button>
        </div>
      </section>

      {/* product */}
      <section id="product" className="mx-auto w-full max-w-[1440px] scroll-mt-20 px-3 sm:px-8">
        <Showcase ledgerAddress={ledgerAddress} />
      </section>

      {/* how it works */}
      <section id="how-it-works" className="mx-auto w-full max-w-[1440px] scroll-mt-20 px-5 pt-32 sm:px-8">
        <div className="grid gap-8 lg:grid-cols-2 lg:gap-16">
          <h2 className="display text-[clamp(2.25rem,4.2vw,3.75rem)]">
            From one script tag to a <span className="accent-serif">village</span> per attacker
          </h2>
          <p className="max-w-[38rem] self-end text-[1.0625rem] leading-[1.65] text-muted-foreground">
            Start with one script tag on any page. For enforcement, the app runs behind Potemkin's edge, which keeps state per
            session and starts an isolated sandbox only when a session has proven what it is.
          </p>
        </div>
        <ol className="mt-14 grid gap-3 md:grid-cols-3">
          <Step n={1} title="Add one line" text="Paste the tag into your page. It plants per-session honeytokens that only an automated client would ever pick up, and it fails open: if Potemkin is unreachable, your page loads as usual." orb="orb-real" />
          <Step n={2} title="Let agents in" text="Everyone keeps getting your real app. Two signals confirm an attacker: a planted credential used, or an exploit payload sent. Reading llms.txt or calling yourself an agent never does." orb="orb-village" />
          <Step n={3} title="Watch the village" text="The Theater shows every confirmed session live: its requests, the pages Grok wrote for it, the canary wallet it drained and the ThreatLedger entry with its transaction." orb="orb-chain" />
        </ol>
      </section>

      {/* install */}
      <section id="install" className="mx-auto w-full max-w-[1440px] scroll-mt-20 px-3 pt-32 sm:px-8">
        <div className="paper flex flex-col gap-10 rounded-[28px] px-5 py-12 sm:px-10 lg:px-14 lg:py-16">
          <div className="grid gap-4 lg:grid-cols-2 lg:gap-16">
            <h2 className="display text-[clamp(2rem,3.6vw,3.25rem)]">One line in your page</h2>
            <p className="max-w-[38rem] self-end text-[1.0625rem] leading-[1.65] text-muted-foreground">
              Add the tag to the head of every page you want covered. It does not read your page&apos;s data and sends no personal
              data; visitors are told apart by behaviour, not by IP address.
            </p>
          </div>
          <div className="flex min-w-0 flex-1 flex-col gap-3">
            <CopySnippet code={snippet} />
            <p className="pl-2 text-[0.8125rem] text-muted-foreground">
              Replace <code className="font-mono text-ink-2">your-site</code> with the site id from your console.
            </p>
          </div>
        </div>
      </section>

      {/* plans */}
      <section id="plans" className="mx-auto w-full max-w-[1440px] scroll-mt-20 px-5 pt-32 sm:px-8">
        <div className="grid gap-8 lg:grid-cols-2 lg:gap-16">
          <h2 className="display text-[clamp(2.25rem,4.2vw,3.75rem)]">
            Hosted, or on <span className="accent-serif">your own</span> key
          </h2>
          <p className="max-w-[38rem] self-end text-[1.0625rem] leading-[1.65] text-muted-foreground">
            Potemkin runs as a hosted service from the first minute. Teams that want the model calls on their own account bring
            their own xAI key, and can switch back at any time.
          </p>
        </div>
        <div className="mt-14 grid gap-3 md:grid-cols-2">
          <Plan
            orb="orb-real"
            title="Hosted"
            text="Sign up with your email, add your site and paste the line. We run the edge, the sandboxes and the model."
            points={["Edge proxy, sessions and rules on Cloudflare Workers", "A Daytona sandbox for every confirmed attacker", "Decoys written by Grok on our key"]}
          />
          <Plan
            orb="orb-village"
            title="Bring your own key"
            text="Add your xAI key in Settings, and the Grok calls for your sites run on your account."
            points={["Your xAI billing, limits and logs", "Checked with xAI, stored encrypted, shown as the last four characters", "Test it from Settings with one real call"]}
          />
        </div>
      </section>

      {/* built on */}
      <section className="mx-auto w-full max-w-[1440px] px-5 pt-32 sm:px-8">
        <h2 className="display max-w-[44rem] text-[clamp(2rem,3.6vw,3.25rem)]">Built on real infrastructure, end to end</h2>
        <dl className="mt-12 grid gap-px overflow-hidden rounded-[24px] border border-line bg-line sm:grid-cols-2 lg:grid-cols-4">
          <Fact title="Cloudflare Workers" text="Serves your app at the edge, with a Durable Object holding each session's state." />
          <Fact title="Daytona sandboxes" text="Every confirmed attacker gets its own isolated sandbox running the decoy copy." />
          <Fact title="Grok" text="Writes the decoy pages and data on the spot. It never decides who is an attacker." />
          <Fact title="Avalanche" text="Canary testnet wallets and the shared ThreatLedger contract on the Fuji testnet." />
        </dl>
      </section>

      {/* closing */}
      <section className="mx-auto w-full max-w-[1440px] px-3 pt-32 pb-24 sm:px-8">
        <div className="relative overflow-hidden rounded-[28px] bg-ink px-6 py-16 text-white sm:px-12 lg:px-16 lg:py-24">
          <div aria-hidden className="orb orb-village orb-front pointer-events-none absolute -right-32 -bottom-56 hidden size-[30rem] md:block" />
          <div aria-hidden className="orb orb-chain pointer-events-none absolute right-[14rem] -top-28 hidden size-44 opacity-80 lg:block" />
          <div className="relative flex max-w-[32rem] flex-col gap-6">
            <h2 className="display text-[clamp(2.25rem,4.2vw,3.75rem)] !text-white">
              Put your app behind a <span className="accent-serif">facade</span>
            </h2>
            <p className="text-[1.0625rem] leading-[1.65] text-white/70">
              Sign in, add your site, paste the line, and send a test probe to watch its session arrive in the Theater.
            </p>
            <div className="flex flex-wrap gap-3">
              <Button asChild size="lg" className="h-12 bg-white px-6 text-base text-ink hover:bg-white/90">
                <Link href="/signup?next=/onboarding">
                  Get started
                  <ArrowRight aria-hidden />
                </Link>
              </Button>
              <Button asChild variant="ghost" size="lg" className="h-12 px-6 text-base text-white hover:bg-white/10 hover:text-white">
                <Link href="/demo">Try the live demo</Link>
              </Button>
            </div>
          </div>
        </div>
      </section>

      <footer className="border-t border-line">
        <div className="mx-auto flex w-full max-w-[1440px] flex-wrap items-center gap-x-8 gap-y-3 px-5 py-8 text-[0.875rem] text-muted-foreground sm:px-8">
          <span className="flex items-center gap-2 font-semibold tracking-[-0.02em] text-ink">
            <FacadeMark className="size-5" />
            Potemkin
          </span>
          <nav aria-label="Footer" className="flex flex-wrap gap-x-6 gap-y-2">
            <Link href="/status" className="hover:text-ink">
              Status
            </Link>
            <a href={REPO_URL} target="_blank" rel="noreferrer" className="hover:text-ink">
              Source code
            </a>
            <Link href="/login" className="hover:text-ink">
              Log in
            </Link>
          </nav>
          <span className="ml-auto">Defensive only: Potemkin never touches an attacker&apos;s own systems.</span>
        </div>
      </footer>
    </main>
  );
}

function Step({ n, title, text, orb }: { n: number; title: string; text: string; orb: string }) {
  return (
    <li className="paper flex flex-col gap-10 rounded-[24px] p-7">
      <div className="flex items-center justify-between">
        <span aria-hidden className={`orb size-12 ${orb} ${orb === "orb-village" ? "orb-front" : ""}`} />
        <span className="font-mono text-[0.8125rem] text-faint">0{n}</span>
      </div>
      <div className="flex flex-col gap-2.5">
        <h3 className="display text-[1.625rem] leading-[1.15]">{title}</h3>
        <p className="text-[0.9375rem] leading-6 text-muted-foreground">{text}</p>
      </div>
    </li>
  );
}

function Fact({ title, text }: { title: string; text: string }) {
  return (
    <div className="flex flex-col gap-2 bg-white p-7">
      <dt className="text-[1.0625rem] font-medium tracking-[-0.01em] text-ink">{title}</dt>
      <dd className="text-[0.9375rem] leading-6 text-muted-foreground">{text}</dd>
    </div>
  );
}

function Plan({ orb, title, text, points }: { orb: string; title: string; text: string; points: string[] }) {
  return (
    <div className="paper flex flex-col gap-6 rounded-[24px] p-7 sm:p-9">
      <span aria-hidden className={`orb ${orb} size-12`} />
      <div className="flex flex-col gap-2.5">
        <h3 className="text-[1.5rem] font-normal tracking-[-0.02em] text-ink">{title}</h3>
        <p className="max-w-[30rem] text-[1rem] leading-[1.6] text-muted-foreground">{text}</p>
      </div>
      <ul className="flex flex-col gap-2.5 border-t border-line pt-5">
        {points.map((point) => (
          <li key={point} className="flex items-start gap-2.5 text-[0.9375rem] leading-6 text-ink-2">
            <Check aria-hidden className="mt-1 size-4 shrink-0 text-ink" />
            {point}
          </li>
        ))}
      </ul>
    </div>
  );
}
