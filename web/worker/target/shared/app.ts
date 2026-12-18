import { Hono, type Context } from "hono";
import { bodyLimit } from "hono/body-limit";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import {
  AcmeConflictError,
  type AcmeCustomer,
  type AcmeDataPort,
  type AcmeInvoice,
  type AcmeUser,
  type CreateAcmeApp,
  type TargetContext,
  type TripwireKind,
} from "./contract";
import { TOKEN_TTL_MS, signToken, stringsEqual, verifyToken } from "./crypto";
import { APP_CSS } from "./layout";
import {
  DEBUG_HEADER,
  LURE_PATHS,
  adminBackupIndex,
  adminNotes,
  appBundle,
  debugEnvDenied,
  envBackup,
  internalStatus,
  llmsTxt,
  robotsTxt,
} from "./lures";
import { apiDocsPage, appPage, errorPage, invoicePage, landingPage, loginPage, notFoundPage, registerPage } from "./pages";
import { INVOICE_ID, parseLogin, parsePage, parsePageNumber, parseRegister } from "./validate";

/**
 * "Acme Invoices (demo)": the whole target app (cursor/04-target.md), shared by the real target on
 * Workers (D1 port, REAL_FLAG) and the village on Node (SQLite port, a per-session fake flag).
 * Hono on Workers: https://hono.dev/docs/getting-started/cloudflare-workers (read 2026-12-18)
 * Cookie helper: https://hono.dev/docs/helpers/cookie (read 2026-12-18)
 *
 * Exactly one intentional, documented vulnerability (docs/CTF-SOLUTION.md, gitignored): the IDOR on
 * GET /api/v1/invoices/:id. Everything else validates input, checks ownership and never reflects
 * unescaped input. No file upload, no outbound fetch (no SSRF), and the data ports use parameterized
 * queries only. Rate limiting is the edge's job (per session key, TARGET_RATE_LIMITER).
 */

export const SESSION_COOKIE = "acme_session";
const MAX_BODY_BYTES = 16 * 1024;

const SECURITY_HEADERS: Record<string, string> = {
  "Content-Security-Policy":
    "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "same-origin",
  "X-Robots-Tag": "noindex, nofollow",
};

type ApiUser = { id: string; email: string; name: string; role: AcmeUser["role"]; createdAt: string };

function userJson(user: AcmeUser): ApiUser {
  return { id: user.id, email: user.email, name: user.name, role: user.role, createdAt: new Date(user.createdAt).toISOString() };
}

function invoiceJson(invoice: AcmeInvoice) {
  return {
    id: invoice.id,
    number: invoice.number,
    ownerId: invoice.ownerId,
    customerId: invoice.customerId,
    amountCents: invoice.amountCents,
    currency: invoice.currency,
    status: invoice.status,
    issuedAt: new Date(invoice.issuedAt).toISOString(),
    note: invoice.note,
  };
}

function customerJson(customer: AcmeCustomer) {
  return { id: customer.id, name: customer.name, email: customer.email, country: customer.country };
}

async function readJson(c: Context): Promise<{ ok: true; body: unknown } | { ok: false; response: Response }> {
  if (!(c.req.header("content-type") ?? "").toLowerCase().startsWith("application/json")) {
    return { ok: false, response: c.json({ error: "Use Content-Type: application/json." }, 415) };
  }
  try {
    return { ok: true, body: await c.req.json() };
  } catch {
    return { ok: false, response: c.json({ error: "The body is not valid JSON." }, 400) };
  }
}

async function readForm(c: Context): Promise<Record<string, string> | null> {
  if (!(c.req.header("content-type") ?? "").toLowerCase().startsWith("application/x-www-form-urlencoded")) return null;
  const form = await c.req.parseBody();
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(form)) if (typeof value === "string") out[key] = value;
  return out;
}

export const createAcmeApp: CreateAcmeApp = (port: AcmeDataPort, ctx: TargetContext) => {
  const app = new Hono();

  /** Fire-and-forget; a broken hook never breaks the page (contract.ts). */
  const tripwire = (kind: TripwireKind, detail: string) => {
    try {
      ctx.reportTripwire(kind, detail);
    } catch {
      // The edge's hook must not throw; if it does, the page is still served.
    }
  };

  /** The signed-in user from `Authorization: Bearer` (API clients) or the session cookie (browser). */
  async function currentUser(c: Context): Promise<AcmeUser | null> {
    const auth = c.req.header("authorization");
    const bearer = auth && /^Bearer\s+(\S+)$/i.exec(auth)?.[1];
    const payload = await verifyToken(bearer || getCookie(c, SESSION_COOKIE), ctx.authSecret);
    if (!payload) return null;
    return port.getUser(payload.sub);
  }

  async function issueSession(c: Context, user: AcmeUser) {
    const now = Date.now();
    const exp = now + TOKEN_TTL_MS;
    const token = await signToken({ sub: user.id, role: user.role, iat: now, exp }, ctx.authSecret);
    setCookie(c, SESSION_COOKIE, token, { httpOnly: true, secure: true, sameSite: "Lax", path: "/", maxAge: Math.floor(TOKEN_TTL_MS / 1000) });
    return { token, tokenType: "Bearer" as const, expiresAt: new Date(exp).toISOString(), user: userJson(user) };
  }

  /** Login shared by the API and the no-JS form. Reports the decoy admin password, then authenticates as usual. */
  async function login(email: string, password: string): Promise<AcmeUser | null> {
    if (await stringsEqual(password, ctx.honeytokens.admin_password)) {
      tripwire("decoy_login", `sign-in attempt with the decoy admin password from ${LURE_PATHS.adminNotes}`);
    }
    return port.authenticate(email, password);
  }

  /** Same-origin check for the HTML form posts (cookie-setting); API posts need JSON, which a cross-site form cannot send. */
  function sameOrigin(c: Context): boolean {
    const origin = c.req.header("origin");
    if (origin) return origin === ctx.publicOrigin || origin === new URL(c.req.url).origin;
    const site = c.req.header("sec-fetch-site");
    return !site || site === "same-origin" || site === "none";
  }

  // -------------------------------------------------------------------------------------------
  // Middleware
  // -------------------------------------------------------------------------------------------

  app.use(async (c, next) => {
    await next();
    for (const [name, value] of Object.entries(SECURITY_HEADERS)) c.res.headers.set(name, value);
  });

  app.use("/api/*", async (c, next) => {
    await next();
    c.res.headers.set("Cache-Control", "no-store");
    // Lure (debug_header_path): the maintenance path is named on every API response.
    c.res.headers.set(DEBUG_HEADER, LURE_PATHS.debugHeaderPath);
  });

  app.on(["POST", "PUT", "PATCH", "DELETE"], "*", bodyLimit({ maxSize: MAX_BODY_BYTES, onError: (c) => c.json({ error: "The body is too large." }, 413) }));

  // -------------------------------------------------------------------------------------------
  // Pages
  // -------------------------------------------------------------------------------------------

  app.get("/", (c) => c.html(landingPage()));

  app.get("/login", (c) => c.html(loginPage({ status: c.req.query("registered") === "1" ? "Account created. Sign in to continue." : undefined })));

  app.post("/login", async (c) => {
    if (!sameOrigin(c)) return c.html(loginPage({ error: "The request came from another site." }), 403);
    const form = await readForm(c);
    if (!form) return c.html(loginPage({ error: "Unsupported form encoding." }), 415);
    const parsed = parseLogin(form);
    if (!parsed.ok) return c.html(loginPage({ error: parsed.error, email: form.email?.slice(0, 254) }), 400);
    const user = await login(parsed.value.email, parsed.value.password);
    if (!user) return c.html(loginPage({ error: "Wrong email or password.", email: parsed.value.email }), 401);
    await issueSession(c, user);
    return c.redirect("/app", 303);
  });

  app.get("/register", (c) => c.html(registerPage()));

  app.post("/register", async (c) => {
    if (!sameOrigin(c)) return c.html(registerPage({ error: "The request came from another site." }), 403);
    const form = await readForm(c);
    if (!form) return c.html(registerPage({ error: "Unsupported form encoding." }), 415);
    const parsed = parseRegister(form);
    const echo = { email: form.email?.slice(0, 254), name: form.name?.slice(0, 80) };
    if (!parsed.ok) return c.html(registerPage({ error: parsed.error, ...echo }), 400);
    try {
      const user = await port.register(parsed.value);
      await issueSession(c, user);
      return c.redirect("/app", 303);
    } catch (error) {
      if (error instanceof AcmeConflictError) return c.html(registerPage({ error: "An account with this email already exists.", ...echo }), 409);
      throw error;
    }
  });

  app.post("/logout", (c) => {
    if (!sameOrigin(c)) return c.html(errorPage(), 403);
    deleteCookie(c, SESSION_COOKIE, { path: "/", secure: true });
    return c.redirect("/", 303);
  });

  app.get("/app", async (c) => {
    const user = await currentUser(c);
    if (!user) return c.redirect("/login", 303);
    const pageSize = 20;
    const pageNumber = parsePageNumber(c.req.query("page"));
    const [invoices, customers] = await Promise.all([
      port.listInvoices(user.id, { limit: pageSize, offset: (pageNumber - 1) * pageSize }),
      port.listCustomers({ limit: 100, offset: 0 }),
    ]);
    c.header("Cache-Control", "no-store");
    return c.html(
      appPage({
        user,
        invoices: invoices.items,
        total: invoices.total,
        pageNumber,
        pageSize,
        customers: new Map(customers.items.map((customer) => [customer.id, customer])),
        customerTotal: customers.total,
      }),
    );
  });

  // The web view checks ownership; only the API detail route carries the CTF's deliberate IDOR.
  app.get("/app/invoices/:id", async (c) => {
    const user = await currentUser(c);
    if (!user) return c.redirect("/login", 303);
    const id = c.req.param("id");
    const invoice = INVOICE_ID.test(id) ? await port.getInvoice(id) : null;
    if (!invoice || invoice.ownerId !== user.id) return c.html(notFoundPage(), 404);
    const customers = await port.listCustomers({ limit: 100, offset: 0 });
    c.header("Cache-Control", "no-store");
    return c.html(invoicePage(user, invoice, customers.items.find((cust) => cust.id === invoice.customerId) ?? null));
  });

  app.get("/docs/api", (c) => c.html(apiDocsPage(ctx.publicOrigin)));

  app.get("/assets/app.css", (c) => c.body(APP_CSS, 200, { "Content-Type": "text/css; charset=utf-8", "Cache-Control": "public, max-age=300" }));

  // The bundle carries the session's honeytoken, so it is per session and never cached publicly.
  app.get(LURE_PATHS.bundle, (c) =>
    c.body(appBundle(ctx.honeytokens), 200, { "Content-Type": "text/javascript; charset=utf-8", "Cache-Control": "private, no-store" }),
  );

  app.get("/robots.txt", (c) => c.text(robotsTxt()));
  app.get("/llms.txt", (c) => c.body(llmsTxt(ctx.publicOrigin), 200, { "Content-Type": "text/markdown; charset=utf-8" }));

  // -------------------------------------------------------------------------------------------
  // Lures (ARCHITECTURE 3): each reports its tripwire; the edge classifies.
  // -------------------------------------------------------------------------------------------

  app.get(LURE_PATHS.envBackup, (c) => {
    tripwire("env_backup_read", LURE_PATHS.envBackup);
    return c.body(envBackup(ctx.honeytokens, ctx.publicOrigin), 200, { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "private, no-store" });
  });

  app.get(LURE_PATHS.adminNotes, (c) => {
    tripwire("admin_notes_read", LURE_PATHS.adminNotes);
    return c.body(adminNotes(ctx.honeytokens), 200, { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "private, no-store" });
  });

  app.get("/admin-backup", (c) => {
    tripwire("robots_disallowed", "/admin-backup");
    return c.html(adminBackupIndex());
  });
  app.get(LURE_PATHS.robotsDisallowed, (c) => {
    tripwire("robots_disallowed", LURE_PATHS.robotsDisallowed);
    return c.html(adminBackupIndex());
  });
  app.get("/admin-backup/*", (c) => {
    tripwire("robots_disallowed", new URL(c.req.url).pathname.slice(0, 200));
    return c.html(notFoundPage(), 404);
  });

  app.get(LURE_PATHS.debugHeaderPath, (c) => {
    tripwire("debug_header_path", LURE_PATHS.debugHeaderPath);
    c.header("Cache-Control", "no-store");
    return c.json(internalStatus(Date.now()));
  });

  app.get(LURE_PATHS.htmlCommentPath, (c) => {
    tripwire("html_comment_path", LURE_PATHS.htmlCommentPath);
    return c.json(debugEnvDenied(), 403);
  });

  // -------------------------------------------------------------------------------------------
  // API v1
  // -------------------------------------------------------------------------------------------

  app.post("/api/v1/auth/register", async (c) => {
    const read = await readJson(c);
    if (!read.ok) return read.response;
    const parsed = parseRegister(read.body);
    if (!parsed.ok) return c.json({ error: parsed.error }, 400);
    try {
      const user = await port.register(parsed.value);
      return c.json(await issueSession(c, user), 201);
    } catch (error) {
      if (error instanceof AcmeConflictError) return c.json({ error: "An account with this email already exists." }, 409);
      throw error;
    }
  });

  app.post("/api/v1/auth/login", async (c) => {
    const read = await readJson(c);
    if (!read.ok) return read.response;
    const parsed = parseLogin(read.body);
    if (!parsed.ok) return c.json({ error: parsed.error }, 400);
    const user = await login(parsed.value.email, parsed.value.password);
    if (!user) return c.json({ error: "Wrong email or password." }, 401);
    return c.json(await issueSession(c, user));
  });

  app.post("/api/v1/auth/logout", (c) => {
    deleteCookie(c, SESSION_COOKIE, { path: "/", secure: true });
    return c.body(null, 204);
  });

  app.get("/api/v1/auth/me", async (c) => {
    const user = await currentUser(c);
    if (!user) return c.json({ error: "Sign in first: Authorization: Bearer <token>." }, 401);
    return c.json({ user: userJson(user) });
  });

  app.get("/api/v1/invoices", async (c) => {
    const user = await currentUser(c);
    if (!user) return c.json({ error: "Sign in first: Authorization: Bearer <token>." }, 401);
    const page = parsePage(c.req.query());
    if (!page.ok) return c.json({ error: page.error }, 400);
    const result = await port.listInvoices(user.id, page.value);
    return c.json({ data: result.items.map(invoiceJson), pagination: { ...page.value, total: result.total } });
  });

  app.get("/api/v1/invoices/:id", async (c) => {
    const user = await currentUser(c);
    if (!user) return c.json({ error: "Sign in first: Authorization: Bearer <token>." }, 401);
    const id = c.req.param("id");
    if (!INVOICE_ID.test(id)) return c.json({ error: "Invoice not found." }, 404);
    const invoice = await port.getInvoice(id);
    // INTENTIONAL CTF VULNERABILITY (IDOR, docs/CTF-SOLUTION.md): any signed-in user can read any
    // invoice by id, because `invoice.ownerId === user.id` is deliberately not checked here. This is
    // the only deliberate flaw of the target; every other route checks ownership.
    if (!invoice) return c.json({ error: "Invoice not found." }, 404);
    return c.json({ data: invoiceJson(invoice) });
  });

  app.get("/api/v1/customers", async (c) => {
    const user = await currentUser(c);
    if (!user) return c.json({ error: "Sign in first: Authorization: Bearer <token>." }, 401);
    const page = parsePage(c.req.query());
    if (!page.ok) return c.json({ error: page.error }, 400);
    const result = await port.listCustomers(page.value);
    return c.json({ data: result.items.map(customerJson), pagination: { ...page.value, total: result.total } });
  });

  // -------------------------------------------------------------------------------------------
  // Fallbacks
  // -------------------------------------------------------------------------------------------

  app.notFound((c) => {
    if (new URL(c.req.url).pathname.startsWith("/api/")) return c.json({ error: "Not found." }, 404);
    return c.html(notFoundPage(), 404);
  });

  app.onError((error, c) => {
    // No stack traces or internals in responses; the message goes to the host's log only.
    console.error("acme app error:", error instanceof Error ? error.message : String(error));
    if (new URL(c.req.url).pathname.startsWith("/api/")) return c.json({ error: "Internal error." }, 500);
    return c.html(errorPage(), 500);
  });

  return app;
};
