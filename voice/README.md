# potemkin-voice

The voice lane of Potemkin: a **honeypot help desk**. Sophie, a Mazed Percept-1 voice agent in a
LiveKit room, answers a call the way a first-line help desk would. She says in her first sentence
that she is an AI. Each step of the call is reported to the console, and the two requests a
social engineer wants (an invoice on someone's account, a customer export) get a voice honeytoken
that the Worker mints by code. If that token is replayed on the web target, the edge confirms the
attacker and links the web session to the call.

```mermaid
flowchart LR
  caller["Caller (person or AI agent)"] -->|audio| room["LiveKit room"]
  room --- sophie["Sophie: Mazed Percept-1 (voice/)"]
  sophie -->|"tool call"| tools["decoy.py tools"]
  tools -->|"POST /api/voice/event (runner token)"| worker["Potemkin Worker"]
  worker -->|"call-tag-mac honeytoken"| tools
  worker --> theater["Theater: call session, suspect on export or invoice request"]
  caller -. "replays the token on the web target" .-> edge["Edge"]
  edge -->|"honeytoken used: confirmed"| theater
```

## Pieces

- **Percept-1 (Mazed)**: full-duplex voice model; joins the LiveKit room as a participant and calls
  the Python tools in `src/potemkin_voice/decoy.py` (`livekit-plugins-mazed` 0.1.0, `PerceptSession`).
- **LiveKit Cloud**: the room the caller and Sophie share.
- **`tripwires.py`**: reports each step to `POST /api/voice/event` with `ATTACKER_RUNNER_TOKEN`.
  The Worker (`web/lib/tag/store.ts`, `voiceEvent`) keeps one session per room, marks it suspect on
  an invoice or export request (never confirmed: only a used honeytoken or an exploit payload
  confirms), and returns the honeytoken. Without the console the help desk gives no reference.

Percept-1 picks Sophie's words; the tools and the classification are deterministic code.

## Run and test

`voice/.env` (gitignored): `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`. `MAZED_API_KEY`
and `ATTACKER_RUNNER_TOKEN` are read from the root `.dev.vars`. Never commit them.

```bash
cd voice
uv sync
uv run python -m potemkin_voice.decoy dev
```

To place a test call without a microphone, run the scripted caller (macOS `say` voice, not an
AI; it joins a fresh room and prints Sophie's transcript):

```bash
uv run python -m potemkin_voice.caller
```

Or open the LiveKit Cloud project's **Agent Console** (or https://agents-playground.livekit.io),
start a session and talk. Ask for a customer export or an invoice: the call appears in the Theater
as site `voice-help-desk` and turns suspect.
