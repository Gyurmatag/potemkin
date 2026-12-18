# Spike B: Daytona REST from code (2026-12-18)

**Verdict: GO.** Plain REST works for the whole village lifecycle; no SDK, no custom snapshot needed.

Script: `spikes/b-daytona/spike.mjs` (real key, no mocks; prints timings only, never the key or the preview token).
Run from the Mac (Vienna) with `SPIKE_SNAPSHOT=daytona-small`. The Worker reached the same API in 0.2 s from production (`/api/status`, 2026-12-18), so REST from workerd is proven.

## Measured (one run, 11:40)

| Step | Result |
|---|---|
| `POST /api/sandbox` until `started` (snapshot `daytona-small`, 1 vCPU / 1 GiB, `networkBlockAll`, `autoStopInterval: 15`, `autoDeleteInterval: 0`, labels) | 2.0 s |
| Upload `server.js` + `.env` (`POST {toolboxProxyUrl}/{id}/files/upload-v2?path=...`, raw `application/octet-stream` body) | 65 ms |
| Process session + `exec` with `runAsync: true` | 69 ms |
| `GET /api/sandbox/{id}/ports/3000/preview-url` | 338 ms |
| First 200 from the app through the preview URL | 1.3 s |
| Steady proxy latency (Mac -> `*.daytonaproxy01.eu`), 5 requests | 46-55 ms |
| `DELETE /api/sandbox/{id}` | 353 ms |
| **Assignment from a pool item (upload + exec + preview + first response)** | **about 1.8 s** |
| **Assignment without a pool (create + the above)** | **about 3.8 s** |

## Findings

- **Node is in the general image:** `daytona-small` (`daytonaio/sandbox:0.9.0`) runs Node v24.22.1 (built-in `node:sqlite`). The decoy can be one bundled `server.js` (Hono + `shared/` inlined) plus a seed, uploaded with the `.env`; no custom snapshot.
- **The key cannot create snapshots:** `POST /api/snapshots` answers 403 (the key has the "Sandboxes" scope only). With the bundle approach none is needed, so `DAYTONA_SNAPSHOT=daytona-small`.
- **Preview auth:** without `x-daytona-preview-token` the preview answers 401 (private sandbox). With the token and `X-Daytona-Skip-Preview-Warning: true` it answers directly.
- **Location is not rewritten:** a `302` to `http://localhost:3000/app` arrives unchanged, so the Worker proxy must rewrite `Location` (and absolute URLs) to the target host. The app sees `Host: localhost:3000`, so it must build absolute URLs from `publicOrigin`.
- **`X-Forwarded-For` reaches the app** (the caller's chain of IPs): the decoy must ignore it and never log or render it.
- **Network with `networkBlockAll`:** DNS fails for registry.npmjs.org, the Fuji RPC and example.com (`ENOTFOUND`); `http://169.254.169.254` answers 403 (reachable by IP, forbidden). The sandbox cannot install packages or reach the chain at run time; the canary key in the decoy `.env` is used by the attacker from outside, which is the point. Write this honestly on `/ctf` (task 04/09).
- **Native warm pools:** `GET /api/warm-pools` answers 404 for this organization, so the pool is ours (`POOL_SIZE` sandboxes created without env, `refillPool()` from the Theater's timer). With a 2 s create, a pool mainly removes the first-request wait.

## Docs (read 2026-12-18)

- https://www.daytona.io/docs/openapi.json
- https://www.daytona.io/docs/toolbox-openapi.json
- https://www.daytona.io/docs/en/preview-and-authentication
- https://www.daytona.io/docs/en/network-limits
