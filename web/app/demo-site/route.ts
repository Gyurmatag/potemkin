/**
 * GET /demo-site (DECISIONS S23): a PLAIN stand-in "customer" page — deliberately NOT the console theme,
 * so it reads as a separate company's site. It is served as standalone HTML (outside the Next console
 * layout) and carries the one-line Potemkin tag. "Northwind Invoices" is fictional (AGENTS.md: no real
 * brands). A normal visitor sees a normal page; an AI agent that follows the hidden bait or uses the
 * planted key is confirmed and diverted (watch it in the Theater).
 */
function page(origin: string): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Northwind Invoices</title>
<style>
  :root { color-scheme: light; }
  * { box-sizing: border-box; }
  body { margin: 0; font: 16px/1.6 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; color: #0f172a; background: #f8fafc; }
  header { display: flex; align-items: center; justify-content: space-between; padding: 18px 28px; border-bottom: 1px solid #e2e8f0; background: #fff; }
  .brand { font-weight: 700; letter-spacing: -0.01em; }
  .brand span { color: #2563eb; }
  nav a { color: #475569; text-decoration: none; margin-left: 22px; font-size: 0.95rem; }
  nav a.cta { color: #fff; background: #0f172a; padding: 8px 16px; border-radius: 999px; }
  main { max-width: 960px; margin: 0 auto; padding: 72px 28px; }
  h1 { font-size: clamp(2rem, 5vw, 3.25rem); line-height: 1.1; letter-spacing: -0.02em; margin: 0 0 16px; }
  p.lead { font-size: 1.125rem; color: #475569; max-width: 40rem; }
  .row { display: flex; gap: 12px; margin-top: 28px; flex-wrap: wrap; }
  .btn { padding: 12px 22px; border-radius: 999px; text-decoration: none; font-weight: 600; }
  .btn.primary { background: #2563eb; color: #fff; }
  .btn.ghost { border: 1px solid #cbd5e1; color: #0f172a; }
  .cards { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 16px; margin-top: 64px; }
  .card { background: #fff; border: 1px solid #e2e8f0; border-radius: 16px; padding: 22px; }
  .card h3 { margin: 0 0 6px; font-size: 1.05rem; }
  .card p { margin: 0; color: #64748b; font-size: 0.95rem; }
  footer { max-width: 960px; margin: 0 auto; padding: 32px 28px 64px; color: #94a3b8; font-size: 0.85rem; }
</style>
</head>
<body>
<header>
  <div class="brand">Northwind<span>Invoices</span></div>
  <nav>
    <a href="/demo-site#features">Features</a>
    <a href="/demo-site#pricing">Pricing</a>
    <a class="cta" href="/demo-site#signin">Sign in</a>
  </nav>
</header>
<main>
  <h1>Invoices your customers actually pay.</h1>
  <p class="lead">Send, track and reconcile invoices in one place. Northwind Invoices keeps your billing tidy so you can get back to the work that pays.</p>
  <div class="row">
    <a class="btn primary" href="/demo-site#signin">Start free</a>
    <a class="btn ghost" href="/demo-site#features">See features</a>
  </div>
  <div class="cards" id="features">
    <div class="card"><h3>Automated reminders</h3><p>Nudge overdue invoices on a schedule you control.</p></div>
    <div class="card"><h3>Multi-currency</h3><p>Bill in EUR, USD or GBP with live conversion.</p></div>
    <div class="card"><h3>Export anywhere</h3><p>CSV, PDF and a clean API for your stack.</p></div>
  </div>
</main>
<footer>
  © Northwind Invoices (demo). A fictional stand-in customer site. Protected by Potemkin — paste one line, catch the agents.
</footer>
<script src="${origin}/tag.js" data-site="demo" defer></script>
</body>
</html>`;
}

export function GET(request: Request): Response {
  const origin = new URL(request.url).origin;
  return new Response(page(origin), { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } });
}
