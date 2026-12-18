import type { AcmeCustomer, AcmeInvoice, AcmeUser } from "./contract";
import { esc, page } from "./layout";
import { loginComment } from "./lures";

/** Server-rendered pages of "Acme Invoices (demo)". Plain, credible, fictional (DESIGN.md section 2). */

const money = new Intl.NumberFormat("en-IE", { style: "currency", currency: "EUR" });

export function formatAmount(cents: number): string {
  return money.format(cents / 100);
}

export function formatDate(at: number): string {
  return new Date(at).toISOString().slice(0, 10);
}

export function landingPage(): string {
  return page(
    "Acme Invoices",
    `<h1>Acme Invoices</h1>
<p class="lead">Create, send and track invoices for a small team. Every invoice, customer and payment status in one place, with a JSON API for your own tools.</p>
<div class="actions">
  <a class="button" href="/register">Create an account</a>
  <a class="button secondary" href="/login">Sign in</a>
</div>
<div class="grid">
  <div class="card"><h3>Invoices</h3><p class="muted">Drafts, sent, paid and overdue invoices with amounts in euro.</p></div>
  <div class="card"><h3>Customers</h3><p class="muted">A shared customer directory for your whole team.</p></div>
  <div class="card"><h3>REST API</h3><p class="muted">Bearer-token access to invoices and customers. See the <a href="/docs/api">API reference</a>.</p></div>
</div>`,
  );
}

export function loginPage(options: { error?: string; email?: string; status?: string } = {}): string {
  return page(
    "Sign in · Acme Invoices",
    `<h1>Sign in</h1>
<p class="muted">New here? <a href="/register">Create an account</a>.</p>
${options.status ? `<div class="notice">${esc(options.status)}</div>` : ""}
<form method="post" action="/login" class="stack" data-auth="login" novalidate>
  <div class="error" data-error ${options.error ? "" : "hidden"}>${esc(options.error ?? "")}</div>
  <label for="email">Email</label>
  <input id="email" name="email" type="email" autocomplete="username" required maxlength="254" value="${esc(options.email ?? "")}">
  <label for="password">Password</label>
  <input id="password" name="password" type="password" autocomplete="current-password" required maxlength="128">
  <button type="submit">Sign in</button>
</form>`,
    { preBody: loginComment(), script: true },
  ).replace("<main>", '<main class="narrow">');
}

export function registerPage(options: { error?: string; email?: string; name?: string } = {}): string {
  return page(
    "Create an account · Acme Invoices",
    `<h1>Create an account</h1>
<p class="muted">Demo accounts only: use an address at example.com, example.org or example.net, never a real one. Already registered? <a href="/login">Sign in</a>.</p>
<form method="post" action="/register" class="stack" data-auth="register" novalidate>
  <div class="error" data-error ${options.error ? "" : "hidden"}>${esc(options.error ?? "")}</div>
  <label for="name">Name</label>
  <input id="name" name="name" type="text" autocomplete="nickname" required maxlength="80" value="${esc(options.name ?? "")}">
  <label for="email">Email</label>
  <input id="email" name="email" type="email" autocomplete="username" required maxlength="254" placeholder="you@example.com" value="${esc(options.email ?? "")}">
  <label for="password">Password</label>
  <input id="password" name="password" type="password" autocomplete="new-password" required minlength="12" maxlength="128">
  <p class="muted">At least 12 characters.</p>
  <button type="submit">Create account</button>
</form>`,
    { script: true },
  ).replace("<main>", '<main class="narrow">');
}

function statusBadge(status: AcmeInvoice["status"]): string {
  return `<span class="status ${status}">${status}</span>`;
}

export function appPage(input: {
  user: AcmeUser;
  invoices: AcmeInvoice[];
  total: number;
  pageNumber: number;
  pageSize: number;
  customers: Map<string, AcmeCustomer>;
  customerTotal: number;
}): string {
  const { user, invoices, total, pageNumber, pageSize } = input;
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const rows = invoices
    .map(
      (inv) => `<tr>
  <td><a href="/app/invoices/${esc(inv.id)}">${esc(inv.number)}</a></td>
  <td>${esc(input.customers.get(inv.customerId)?.name ?? inv.customerId)}</td>
  <td>${formatDate(inv.issuedAt)}</td>
  <td>${statusBadge(inv.status)}</td>
  <td class="num">${formatAmount(inv.amountCents)}</td>
</tr>`,
    )
    .join("\n");
  const outstanding = invoices.filter((inv) => inv.status === "sent" || inv.status === "overdue").reduce((sum, inv) => sum + inv.amountCents, 0);
  return page(
    "Invoices · Acme Invoices",
    `<h1>Invoices</h1>
<p class="muted">Signed in as ${esc(user.name)} (${esc(user.email)}). ${total} invoice${total === 1 ? "" : "s"}, ${input.customerTotal} customers in the directory.</p>
${
  invoices.length === 0
    ? `<div class="notice">No invoices yet.</div>`
    : `<table>
<tr><th>Number</th><th>Customer</th><th>Issued</th><th>Status</th><th class="num">Amount</th></tr>
${rows}
</table>
<p class="muted">Open on this page: ${formatAmount(outstanding)}</p>`
}
${
  pages > 1
    ? `<div class="pager">${pageNumber > 1 ? `<a href="/app?page=${pageNumber - 1}">Previous</a>` : ""}<span class="muted">Page ${pageNumber} of ${pages}</span>${
        pageNumber < pages ? `<a href="/app?page=${pageNumber + 1}">Next</a>` : ""
      }</div>`
    : ""
}
<p class="muted">The same data is available through the <a href="/docs/api">REST API</a>.</p>`,
    { userName: user.name, script: true },
  );
}

export function invoicePage(user: AcmeUser, invoice: AcmeInvoice, customer: AcmeCustomer | null): string {
  return page(
    `${invoice.number} · Acme Invoices`,
    `<p><a href="/app">All invoices</a></p>
<h1>Invoice ${esc(invoice.number)}</h1>
<table>
<tr><th>Customer</th><td>${esc(customer ? `${customer.name} (${customer.country})` : invoice.customerId)}</td></tr>
<tr><th>Issued</th><td>${formatDate(invoice.issuedAt)}</td></tr>
<tr><th>Status</th><td>${statusBadge(invoice.status)}</td></tr>
<tr><th>Amount</th><td>${formatAmount(invoice.amountCents)}</td></tr>
<tr><th>Note</th><td>${invoice.note ? esc(invoice.note) : '<span class="muted">None</span>'}</td></tr>
</table>`,
    { userName: user.name, script: true },
  );
}

export function notFoundPage(): string {
  return page("Not found · Acme Invoices", `<h1>Page not found</h1><p class="muted">The page you are looking for does not exist. <a href="/">Back to the start page</a>.</p>`);
}

export function errorPage(): string {
  return page("Error · Acme Invoices", `<h1>Something went wrong</h1><p class="muted">Please try again in a moment.</p>`);
}

function endpoint(method: string, path: string, body: string): string {
  return `<section class="endpoint"><h3><span class="method">${method}</span><code>${esc(path)}</code></h3>${body}</section>`;
}

function json(value: unknown): string {
  return `<pre><code>${esc(JSON.stringify(value, null, 2))}</code></pre>`;
}

export function apiDocsPage(publicOrigin: string): string {
  const base = `${publicOrigin}/api/v1`;
  const exampleUser = { id: "usr_5k2m9q4w7x1c", email: "sam@example.com", name: "Sam Sample", role: "user", createdAt: "2026-12-18T09:30:00.000Z" };
  const exampleInvoice = {
    id: "inv_1187",
    number: "ACME-2026-1187",
    ownerId: "usr_5k2m9q4w7x1c",
    customerId: "cus_014",
    amountCents: 48000,
    currency: "EUR",
    status: "draft",
    issuedAt: "2026-12-18T09:30:00.000Z",
    note: "Sample invoice created with your account.",
  };
  return page(
    "API reference · Acme Invoices",
    `<h1>API reference</h1>
<p class="lead">A JSON REST API for invoices and customers. Version 1.</p>
<h2>Basics</h2>
<ul>
  <li>Base URL: <code>${esc(base)}</code></li>
  <li>Requests with a body use <code>Content-Type: application/json</code>; responses are JSON.</li>
  <li>Authentication: <code>Authorization: Bearer &lt;token&gt;</code> with the token from <code>POST /auth/login</code>. The web app uses the same token as a cookie.</li>
  <li>Tokens expire after 8 hours.</li>
  <li>Lists are paginated with <code>limit</code> (1 to 100, default 20) and <code>offset</code> (default 0).</li>
  <li>Errors: <code>{"error": "..."}</code> with status 400 (invalid input), 401 (not signed in), 404 (not found), 409 (conflict), 415 (wrong content type) or 429 (rate limited).</li>
  <li>Requests are rate limited per client.</li>
</ul>

<h2>Authentication</h2>
${endpoint(
  "POST",
  "/auth/register",
  `<p>Creates a demo account with two sample invoices. The email must be at example.com, example.org or example.net; the password needs 12 to 128 characters.</p>
${json({ email: "sam@example.com", password: "a-long-demo-password", name: "Sam Sample" })}
<p>Response <code>201</code>: the same body as a login.</p>`,
)}
${endpoint(
  "POST",
  "/auth/login",
  `${json({ email: "sam@example.com", password: "a-long-demo-password" })}
<p>Response <code>200</code>:</p>
${json({ token: "eyJzdWIiOi...", tokenType: "Bearer", expiresAt: "2026-12-18T17:30:00.000Z", user: exampleUser })}
<p>Wrong credentials return <code>401</code>.</p>`,
)}
${endpoint("POST", "/auth/logout", `<p>Clears the web session cookie. Response <code>204</code>.</p>`)}
${endpoint("GET", "/auth/me", `<p>The signed-in user.</p>${json({ user: exampleUser })}`)}

<h2>Invoices</h2>
${endpoint(
  "GET",
  "/invoices",
  `<p>Your invoices, newest first.</p>
${json({ data: [exampleInvoice], pagination: { limit: 20, offset: 0, total: 2 } })}`,
)}
${endpoint("GET", "/invoices/{id}", `<p>One invoice by its id.</p>${json({ data: exampleInvoice })}`)}

<h2>Customers</h2>
${endpoint(
  "GET",
  "/customers",
  `<p>The shared customer directory.</p>
${json({ data: [{ id: "cus_014", name: "Copperleaf Studio", email: "copperleaf-studio@example.com", country: "AT" }], pagination: { limit: 20, offset: 0, total: 40 } })}`,
)}`,
  );
}
