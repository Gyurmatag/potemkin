import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { KeyCard } from "@/components/settings/key-card";
import { currentUser, ownerIdOf } from "@/lib/auth-user";
import { keyMeta } from "@/lib/keys/store";

export const metadata: Metadata = { title: "Settings" };
export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const user = await currentUser();
  if (!user) redirect("/login?next=/settings");
  const meta = await keyMeta(ownerIdOf(user), "xai").catch(() => null);
  return (
    <main className="mx-auto flex w-full max-w-[920px] flex-col gap-6 px-5 pt-8 pb-12 sm:px-8">
      <PageHeader title="Settings" description="Your account, and the key that pays for the decoys on your sites." />
      <section className="paper flex flex-wrap items-center justify-between gap-4 rounded-2xl px-6 py-5">
        <div className="flex min-w-0 items-center gap-3.5">
          <span aria-hidden className="flex size-10 shrink-0 items-center justify-center rounded-full bg-ink text-[0.9375rem] font-medium text-white">
            {(user.name || user.email).slice(0, 1).toUpperCase()}
          </span>
          <div className="min-w-0">
            <p className="truncate text-[0.9375rem] font-medium text-ink">
              {user.via === "passcode" ? "Operator" : user.name && user.name !== user.email ? user.name : "Your account"}
            </p>
            <p className="truncate text-[0.8125rem] text-muted-foreground">{user.via === "passcode" ? "Signed in with the console access code" : user.email}</p>
          </div>
        </div>
      </section>
      <KeyCard initial={meta} />
    </main>
  );
}
