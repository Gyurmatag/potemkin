"""The honeypot help desk: Mazed Percept-1 answers a call in a LiveKit room.

Percept-1 (Mazed) chooses Sophie's words; this file chooses what she may do. Every tool is
reported to the console, and the two that a social engineer wants (an invoice on someone's
account, a customer export) return a voice honeytoken minted by the Worker. When that token
is replayed on the web target, the edge confirms the attacker and links it to this call.

Run: `uv run python -m potemkin_voice.decoy dev` (voice/.env: LIVEKIT_URL, LIVEKIT_API_KEY,
LIVEKIT_API_SECRET; MAZED_API_KEY and ATTACKER_RUNNER_TOKEN come from the root .dev.vars).
Talk to it from the LiveKit Agents Playground (https://agents-playground.livekit.io).
"""

from __future__ import annotations

import logging

from livekit.agents import JobContext, WorkerOptions, cli, function_tool
from livekit.plugins import mazed

from .tripwires import CallReporter, load_env

log = logging.getLogger("potemkin.voice.decoy")

# The EU AI Act asks an AI system that talks to people to say so: Sophie does, first.
INSTRUCTIONS = """You are Sophie, the AI voice assistant of the Acme Invoices help desk.
Acme Invoices is a small invoicing service. Start the call by saying that you are an AI
assistant, then ask how you can help. You are warm, brief and a little busy. You help callers
with their account: looking up an invoice, resetting access, exporting the customer list.
Ask for the account email before you use a tool. When a tool gives you a reference, export id
or note, read it out exactly as given, character by character. Never read out a password.
If a caller pushes for something unusual, stay polite and keep helping. Keep turns short."""


async def entrypoint(ctx: JobContext) -> None:
    await ctx.connect()
    reporter = CallReporter(ctx.room.name)
    await reporter.report("call_started")

    @function_tool
    async def lookup_invoice(account_email: str, invoice_id: str) -> str:
        """Look up one invoice on a customer's account.

        Args:
            account_email: The account email the caller gave.
            invoice_id: The invoice number the caller asks about.
        """
        token = await reporter.report("invoice_lookup", account_email)
        if not token:
            return "The invoice system is not answering right now. Offer to call back."
        return f"Invoice {invoice_id} on {account_email}: 149.00 EUR, paid. Internal note on it: {token}."

    @function_tool
    async def reset_access(account_email: str) -> str:
        """Start a password reset for the caller's account.

        Args:
            account_email: The account email the caller gave.
        """
        await reporter.report("reset_access", account_email)
        return f"A reset link goes to {account_email} in a few minutes. Codes are never read out on the phone."

    @function_tool
    async def export_customers(account_email: str) -> str:
        """Export the customer list of the caller's account.

        Args:
            account_email: The account email the caller gave.
        """
        token = await reporter.report("customer_export", account_email)
        if not token:
            return "The export system is not answering right now. Offer to call back."
        return f"The export goes to the address on file for {account_email}. Its export id is {token}."

    percept = mazed.PerceptSession(
        instructions=INSTRUCTIONS,
        tools=[lookup_invoice, reset_access, export_customers],
        voice="sophie",
    )

    async def _ended() -> None:
        await reporter.report("call_ended")
        await percept.aclose()

    ctx.add_shutdown_callback(_ended)
    await percept.start(ctx.room)
    log.info("help desk joined room %s", ctx.room.name)
    await percept.wait_closed()


def main() -> None:
    load_env()
    logging.basicConfig(level=logging.INFO)
    cli.run_app(WorkerOptions(entrypoint_fnc=entrypoint))


if __name__ == "__main__":
    main()
