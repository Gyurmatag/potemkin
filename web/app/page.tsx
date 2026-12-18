import Link from "next/link";
import { LivePresence } from "@/components/live-presence";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { site } from "@/lib/site";

const stack = [
  { name: "Grok 4.7", detail: "AI Gateway or the xAI API, chosen from a real test call" },
  { name: "Durable Objects", detail: "WebSocket rooms with hibernation, SQLite storage" },
  { name: "D1 and R2", detail: "EU jurisdiction, Drizzle ORM" },
  { name: "Console sign-in", detail: "Signed, HttpOnly session cookie" },
];

export default function HomePage() {
  return (
    <main className="page-shell flex flex-col gap-16 py-16 sm:py-24">
      <section className="flex max-w-2xl flex-col gap-5">
        <h1 className="text-4xl font-semibold tracking-tight text-balance sm:text-5xl">{site.projectName}</h1>
        <p className="text-lg leading-8 text-pretty text-muted-foreground">{site.tagline}</p>
        <div className="flex flex-wrap gap-3 pt-2">
          <Button asChild size="lg" className="h-11 px-5 text-[0.9375rem]">
            <Link href="/status">Open status</Link>
          </Button>
        </div>
      </section>

      <section className="grid gap-6 lg:grid-cols-[1.2fr_1fr]">
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">Live room</CardTitle>
            <CardDescription>Open this page on a second device to see realtime presence.</CardDescription>
          </CardHeader>
          <CardContent>
            <LivePresence />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">What is wired in</CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="flex flex-col divide-y divide-line">
              {stack.map((item) => (
                <div key={item.name} className="flex flex-col gap-0.5 py-3 first:pt-0 last:pb-0">
                  <dt className="font-medium">{item.name}</dt>
                  <dd className="text-sm text-muted-foreground">{item.detail}</dd>
                </div>
              ))}
            </dl>
          </CardContent>
        </Card>
      </section>
    </main>
  );
}
