"use client";

import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { useRoom } from "@/hooks/use-room";
import { cn } from "@/lib/utils";

/**
 * Live presence in the "lobby" room (Durable Object over WebSocket). Open the page on a phone and
 * a laptop: both show up here within a second.
 */
export function LivePresence() {
  // Client only (null during server rendering); the first render is identical on both sides.
  const [name] = useState<string | null>(() => {
    if (typeof navigator === "undefined") return null;
    const device = /Mobi|Android|iPhone/i.test(navigator.userAgent) ? "Phone" : "Laptop";
    return `${device} ${Math.floor(100 + Math.random() * 900)}`;
  });
  const { status, self, members } = useRoom("lobby", name);
  const live = status === "open";

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-3">
        <span
          aria-hidden
          className={cn("size-2.5 rounded-full transition-colors duration-200", live ? "bg-ok" : "bg-warn")}
        />
        <p className="text-sm text-muted-foreground">
          {live ? `${members.length} connected now` : status === "reconnecting" ? "Reconnecting…" : "Connecting…"}
        </p>
      </div>
      <ul className="flex flex-wrap gap-2" aria-label="Connected devices">
        {members.map((member) => (
          <li key={member.id}>
            <Badge variant={member.id === self?.id ? "default" : "secondary"} className="h-7 px-3 text-[0.8125rem]">
              {member.name}
              {member.id === self?.id ? " (you)" : ""}
            </Badge>
          </li>
        ))}
      </ul>
    </div>
  );
}
