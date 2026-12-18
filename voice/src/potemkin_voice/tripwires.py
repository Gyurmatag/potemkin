"""Voice tripwires and honeytokens.

Deterministic code, never the model: a honeytoken is generated here and handed to Percept-1
to read out; when it later shows up (an attacker replays it on the web target, or submits it)
the edge recognises the `call-` prefix and links the call to the web session. Each tripwire
is logged and, when the console ingest is configured, reported to the Theater.
"""

from __future__ import annotations

import logging
import os
import secrets

import aiohttp

log = logging.getLogger("potemkin.voice.tripwires")

# The edge issues and detects web honeytokens as `call-<tag>-<6 hex>` for the voice lane
# (cursor/05-edge.DONE.md, "Voice passwords"). Match that shape so a token read out on the
# phone is recognised if it is replayed on the web target.
_TAG = os.environ.get("POTEMKIN_CALL_TAG", "demo")


def voice_honeytoken(session_hint: str | None = None) -> str:
    return f"call-{_TAG}-{secrets.token_hex(3)}"


class TripwireLog:
    """Logs each voice tripwire, and POSTs it to the console when CONSOLE_INGEST_URL is set."""

    def __init__(self, session_hint: str | None = None) -> None:
        self.session_hint = session_hint
        self._url = os.environ.get("CONSOLE_INGEST_URL")
        self._token = os.environ.get("FINDINGS_MCP_TOKEN")

    async def record(self, kind: str, account_email: str | None, detail: str | None) -> None:
        log.info("tripwire %s room=%s", kind, self.session_hint)
        if not self._url or not self._token:
            return
        try:
            async with aiohttp.ClientSession() as http:
                await http.post(
                    self._url,
                    headers={"Authorization": f"Bearer {self._token}"},
                    json={
                        "kind": kind,
                        "room": self.session_hint,
                        # account_email is caller-supplied; the console treats it as data.
                        "account": account_email,
                        "detail": detail,
                    },
                    timeout=aiohttp.ClientTimeout(total=5),
                )
        except Exception as exc:  # a decoy never fails the call because reporting failed
            log.warning("tripwire report failed: %s", exc)
