# potemkin-voice

The voice lane of Potemkin's "Mazed" challenge entry. It is a **honeypot help desk**: a
voice agent that answers a call the way a real company help desk would, while every
request on the line is scored and the moment a caller tries social engineering (asking
for a password reset, an account dump, an invoice "for a customer") it drops a voice
honeytoken and reports the call to the Theater console, next to the web session from the
same attacker.

It is a decoy, not a person: the caller in the demo is Potemkin's own attacker agent, and
the help desk never gives a real secret — only planted, traceable honeytoken data.

## Pieces

- **Percept-1 (Mazed)** is the full-duplex voice model. It joins a LiveKit room as a
  participant (the only integration Mazed offers today), listens, speaks, and calls the
  Python tools below. Plugin: `livekit-plugins-mazed` 0.1.0.
- **LiveKit** is the room both sides connect to. Percept-1 is one participant; the
  caller (our attacker, or a human on the phone for a demo) is the other.
- **xAI / Grok** (`livekit-plugins-xai`) is available for the *caller* side, so a
  second agent can place the call — the "two agents talking" demo.

## What it needs (not in the repo)

- `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET` — a LiveKit Cloud project.
- `MAZED_API_KEY` — the event key (already in the Worker's `.dev.vars`; set it here too).
- The console's ingest URL + `FINDINGS_MCP_TOKEN` to report a call (optional for a dry run).

Put them in `voice/.env` (gitignored). Never commit them.

## Run

```bash
cd voice
uv run python -m potemkin_voice.decoy dev     # LiveKit agent worker, waits for a room
```

The decoy's instructions and tripwires are deterministic code in `decoy.py`; Percept-1 picks
the words, never the policy. See `cursor/08-attacker-voice.md` for how the caller side and
the web↔call correlation are meant to work; a Grok voice caller (`livekit-plugins-xai`) is
planned and not built. The web self-test attacker in `attacker/` was built with Grok Build.
