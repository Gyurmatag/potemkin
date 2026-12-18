import type { Metadata } from "next";
import Link from "next/link";
import { FacadeMark } from "@/components/brand-mark";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = { title: "Not found" };

export default function NotFound() {
  return (
    <main className="page-shell flex flex-col items-start gap-5 py-24">
      <FacadeMark dim className="size-12" />
      <h1 className="text-[2rem] leading-10 font-semibold tracking-[-0.025em] text-ink">This page does not exist</h1>
      <p className="text-muted-foreground">Check the address, or go back to the start.</p>
      <Button asChild size="lg" className="h-11 px-5">
        <Link href="/">Theater</Link>
      </Button>
    </main>
  );
}
