import type { Metadata } from "next";
import { LoginForm } from "@/components/login-form";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export const metadata: Metadata = { title: "Sign in" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  return (
    <main className="page-shell grid place-items-center py-20">
      <Card className="w-full max-w-sm">
        <CardHeader>
          <CardTitle className="text-xl">Console</CardTitle>
          <CardDescription>Enter the console passcode.</CardDescription>
        </CardHeader>
        <CardContent>
          <LoginForm next={next} />
        </CardContent>
      </Card>
    </main>
  );
}
