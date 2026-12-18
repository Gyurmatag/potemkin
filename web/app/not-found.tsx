import type { Metadata } from "next";
import Link from "next/link";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = { title: "Not found" };

export default function NotFound() {
  return (
    <main className="page-shell flex flex-col items-start gap-5 py-24">
      <h1 className="text-3xl font-semibold tracking-tight">This page does not exist</h1>
      <p className="text-muted-foreground">Check the address, or go back to the start.</p>
      <Button asChild size="lg" className="h-11 px-5">
        <Link href="/">Home</Link>
      </Button>
    </main>
  );
}
