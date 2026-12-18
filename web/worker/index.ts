import handler from "vinext/server/fetch-handler";
import { edgePipeline } from "./edge";

/**
 * Custom Worker entry (DECISIONS D1): routes by host. TARGET_HOST (the CTF target) goes to the edge
 * pipeline (Hono, full control of headers, status codes and lures); everything else is the console,
 * served by vinext. `potemkin-ctf.localhost` reaches the target in local dev (browsers resolve
 * *.localhost to loopback). The Durable Objects are declared in cloudflare.config.ts `exports`.
 * https://github.com/cloudflare/vinext/blob/main/docs/getting-started/migrating-from-opennext.mdx#custom-worker-entry
 */
export { ChainWriter } from "./chain-writer";
export { Room } from "./room";
export { Session } from "./session";
export { Theater } from "./theater";

export default {
  fetch(request, env, ctx) {
    const host = new URL(request.url).hostname;
    if (host === env.TARGET_HOST || host === "potemkin-ctf.localhost") return edgePipeline(request, env, ctx);
    return handler.fetch(request, env, ctx);
  },
} satisfies ExportedHandler<Env>;
