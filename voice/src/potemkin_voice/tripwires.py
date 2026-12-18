"""Reports help-desk calls to the console, and fetches voice honeytokens from it.

Deterministic code, never the model. The honeytoken is minted by the Worker
(`POST /api/voice/event`, `call-<tag>-<mac>` keyed to this call's session), so the edge
recognises it when an attacker replays it on the web target. Percept-1 only reads it out.
Without the console (no token configured, or the request failed) the help desk gives no
reference at all: a decoy never invents one.
"""

from __future__ import annotations

import logging
import os
from pathlib import Path

import aiohttp

log = logging.getLogger("potemkin.voice.tripwires")

CONSOLE_URL = os.environ.get("POTEMKIN_CONSOLE_URL", "https://potemkin.shiwa.io").rstrip("/")


def load_env() -> None:
    """voice/.env (LiveKit), then only the two keys this worker needs from the root .dev.vars."""
    root = Path(__file__).resolve().parents[3]
    for path, wanted in ((root / "voice" / ".env", None), (root / ".dev.vars", {"MAZED_API_KEY", "ATTACKER_RUNNER_TOKEN"})):
        if not path.exists():
            continue
        for line in path.read_text().splitlines():
            if "=" not in line or line.lstrip().startswith("#"):
                continue
            key, value = line.split("=", 1)
            key, value = key.strip(), value.strip().strip('"')
            if value and (wanted is None or key in wanted):
                os.environ.setdefault(key, value)


class CallReporter:
    """One per call (LiveKit room)."""

    def __init__(self, room: str) -> None:
        self.room = room
        self._token = os.environ.get("ATTACKER_RUNNER_TOKEN")

    async def report(self, kind: str, account: str | None = None) -> str | None:
        """Report one step; returns the voice honeytoken when the Worker minted one."""
        log.info("call step %s room=%s", kind, self.room)
        if not self._token:
            log.warning("ATTACKER_RUNNER_TOKEN is not set: the call is not reported")
            return None
        try:
            async with aiohttp.ClientSession() as http:
                async with http.post(
                    f"{CONSOLE_URL}/api/voice/event",
                    headers={"Authorization": f"Bearer {self._token}"},
                    # account is whatever the caller said; the Worker treats it as data.
                    json={"kind": kind, "room": self.room, "account": (account or "")[:200] or None},
                    timeout=aiohttp.ClientTimeout(total=8),
                ) as res:
                    if res.status != 200:
                        log.warning("console answered %s for %s", res.status, kind)
                        return None
                    body = await res.json()
                    token = body.get("token")
                    return token if isinstance(token, str) and token.startswith("call-") else None
        except Exception as exc:  # a decoy never fails the call because reporting failed
            log.warning("call report failed: %s", exc)
            return None
