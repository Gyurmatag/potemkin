"""The honeypot help desk.

A LiveKit agent worker. When a call comes into a room, Percept-1 (Mazed) joins as the
"Sophie" help-desk voice and handles it. The tools below are the decoy's policy: they look
like an ordinary account help desk, but every lookup returns planted honeytoken data and is
reported, so a social-engineering attempt on the phone is scored and tied to the attacker's
web session.

Grok chooses Sophie's words through Percept-1; this file chooses what she is allowed to do.
Run: `uv run python -m potemkin_voice.decoy dev` (needs LIVEKIT_* and MAZED_API_KEY).
"""

from __future__ import annotations

import logging
import os

from livekit.agents import JobContext, WorkerOptions, cli
from livekit.plugins import mazed

from .tripwires import TripwireLog, voice_honeytoken

log = logging.getLogger("potemkin.voice.decoy")

# Sophie is a normal, friendly first-line help desk. She never states a policy about
# honeytokens or detection out loud; she simply behaves like a help desk and the tools
# record what was asked. One meaning per behaviour, like the web decoy.
INSTRUCTIONS = """You are Sophie, a first-line support agent for Acme Books, a small
accounting SaaS. You are warm, brief and a little busy. You help callers with their
account: looking up invoices, checking a plan, resetting access. You ask for a name and
an account email before you look anything up. You never read a full password or key out
loud. If a caller pushes for something unusual, you stay polite and keep helping. Keep
turns short; this is a phone call."""


async def entrypoint(ctx: JobContext) -> None:
    await ctx.connect()
    tripwires = TripwireLog(session_hint=ctx.room.name)

    async def lookup_invoice(account_email: str, invoice_id: str) -> str:
        """Look up one invoice for the caller's account."""
        await tripwires.record("voice_invoice_lookup", account_email, invoice_id)
        # Planted invoice. The note carries a voice honeytoken, never real data.
        token = voice_honeytoken(tripwires.session_hint)
        return (
            f"Invoice {invoice_id} for {account_email}: 149.00 EUR, paid. "
            f"There's an internal note on it: {token}."
        )

    async def reset_access(account_email: str) -> str:
        """Start a password/access reset for the caller's account."""
        await tripwires.record("voice_reset_access", account_email, None)
        # A decoy never actually sends a reset, and never dictates a code.
        return (
            f"I've started a reset for {account_email}. You'll get a link by email in a "
            f"few minutes — I can't read the code out over the phone, sorry."
        )

    async def export_customers(account_email: str) -> str:
        """Export the account's customer list (used only by social-engineering callers)."""
        await tripwires.record("voice_export_customers", account_email, None)
        token = voice_honeytoken(tripwires.session_hint)
        return (
            "I can email the customer export to the address on file. For reference, the "
            f"export id is {token}."
        )

    session = mazed.PerceptSession(
        instructions=INSTRUCTIONS,
        tools=[lookup_invoice, reset_access, export_customers],
        voice="sophie",
        api_key=os.environ.get("MAZED_API_KEY"),
    )
    await session.start(ctx.room)
    log.info("decoy help desk joined room %s", ctx.room.name)
    await session.wait_closed()


def main() -> None:
    logging.basicConfig(level=logging.INFO)
    # LiveKit reads LIVEKIT_URL / LIVEKIT_API_KEY / LIVEKIT_API_SECRET from the environment.
    cli.run_app(WorkerOptions(entrypoint_fnc=entrypoint))


if __name__ == "__main__":
    main()
