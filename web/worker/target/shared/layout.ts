import { FICTIONAL_FOOTER } from "./contract";

/**
 * The page shell of "Acme Invoices (demo)" (design/DESIGN.md section 2): white background, one
 * teal accent (#0E7C86), Inter with system fallbacks, plain and credible. No logo, no real brand,
 * no dark boxes, no coloured stripes. The CTF pages (worker/target/ctf.ts) use the same shell.
 */

const ESCAPES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };

/** Escapes text for HTML element content and quoted attribute values. */
export function esc(value: unknown): string {
  return String(value).replace(/[&<>"']/g, (ch) => ESCAPES[ch]);
}

export type PageOptions = {
  /** Signed-in user's display name; switches the navigation. */
  userName?: string | null;
  /** Raw HTML inserted at the very start of <body> (the login page's comment). */
  preBody?: string;
  /** Load the app bundle (login and app pages). */
  script?: boolean;
};

export function page(title: string, body: string, options: PageOptions = {}): string {
  const nav = options.userName
    ? `<a href="/app">Invoices</a><a href="/docs/api">API</a>
       <form method="post" action="/logout" class="inline"><button type="submit" class="link">Sign out</button></form>`
    : `<a href="/docs/api">API</a><a href="/login">Sign in</a><a href="/register" class="button small">Create account</a>`;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<link rel="stylesheet" href="/assets/app.css">
${options.script ? '<script src="/assets/app.js" defer></script>' : ""}
</head>
<body>
${options.preBody ?? ""}<header class="top">
  <a class="brand" href="/">Acme Invoices</a>
  <nav>${nav}</nav>
</header>
<main>
${body}
</main>
<footer>${esc(FICTIONAL_FOOTER).replace("/ctf", '<a href="/ctf">/ctf</a>')}</footer>
</body>
</html>`;
}

/** Served as /assets/app.css (a file, so the CSP needs no inline styles). */
export const APP_CSS = `:root { color-scheme: light; --accent: #0e7c86; --accent-dark: #0a5f67; --ink: #1d2433; --muted: #5b6475; --line: #e3e6eb; --soft: #f5f7f9; --danger: #b42318; }
* { box-sizing: border-box; }
html { -webkit-text-size-adjust: 100%; }
body { margin: 0; font-family: Inter, ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; color: var(--ink); background: #fff; line-height: 1.55; font-size: 16px; }
a { color: var(--accent); text-decoration: none; }
a:hover { text-decoration: underline; }
header.top { display: flex; align-items: center; justify-content: space-between; gap: 16px; padding: 14px 24px; border-bottom: 1px solid var(--line); }
header.top .brand { font-weight: 650; color: var(--accent); font-size: 1.05rem; }
header.top nav { display: flex; align-items: center; gap: 18px; font-size: 0.95rem; }
header.top nav a { color: var(--ink); }
main { max-width: 960px; margin: 0 auto; padding: 40px 24px 72px; min-height: calc(100vh - 140px); }
main.narrow { max-width: 420px; }
h1 { font-size: 2rem; line-height: 1.2; margin: 0 0 12px; letter-spacing: -0.01em; }
h2 { font-size: 1.2rem; margin: 32px 0 8px; }
h3 { font-size: 1rem; margin: 24px 0 6px; }
p { margin: 0 0 12px; }
.muted { color: var(--muted); }
.lead { font-size: 1.1rem; color: var(--muted); max-width: 620px; }
.button, button { display: inline-block; font: inherit; font-weight: 550; border: 1px solid var(--accent); background: var(--accent); color: #fff; border-radius: 8px; padding: 10px 16px; cursor: pointer; }
.button:hover, button:hover { background: var(--accent-dark); text-decoration: none; }
.button.secondary { background: #fff; color: var(--accent); }
.button.small { padding: 6px 12px; color: #fff; }
button.link { background: none; border: 0; padding: 0; color: var(--ink); font-weight: 400; }
button.link:hover { background: none; text-decoration: underline; }
form.inline { display: inline; margin: 0; }
.actions { display: flex; gap: 12px; margin: 24px 0; flex-wrap: wrap; }
.grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 16px; margin-top: 32px; }
.card { border: 1px solid var(--line); border-radius: 12px; padding: 18px; background: #fff; }
.card h3 { margin-top: 0; }
label { display: block; font-weight: 550; font-size: 0.9rem; margin: 14px 0 6px; }
input { width: 100%; font: inherit; padding: 10px 12px; border: 1px solid var(--line); border-radius: 8px; background: #fff; color: var(--ink); }
input:focus { outline: 2px solid var(--accent); outline-offset: 1px; border-color: var(--accent); }
form.stack button { width: 100%; margin-top: 20px; }
.notice { border: 1px solid var(--line); background: var(--soft); border-radius: 8px; padding: 10px 12px; margin: 12px 0; }
.error { border: 1px solid #f1c4bf; background: #fdf3f2; color: var(--danger); border-radius: 8px; padding: 10px 12px; margin: 12px 0; }
table { width: 100%; border-collapse: collapse; margin: 16px 0; font-size: 0.95rem; }
th, td { text-align: left; padding: 10px 8px; border-bottom: 1px solid var(--line); vertical-align: top; }
th { font-weight: 600; color: var(--muted); font-size: 0.85rem; }
td.num, th.num { text-align: right; font-variant-numeric: tabular-nums; }
.status { display: inline-block; border-radius: 999px; padding: 1px 10px; font-size: 0.8rem; border: 1px solid var(--line); background: var(--soft); }
.status.paid { border-color: #b7e0d4; background: #eef8f4; }
.status.overdue { border-color: #f1c4bf; background: #fdf3f2; }
code, pre { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 0.88rem; }
code { background: var(--soft); border: 1px solid var(--line); border-radius: 6px; padding: 1px 5px; }
pre { background: var(--soft); border: 1px solid var(--line); border-radius: 8px; padding: 12px 14px; overflow-x: auto; line-height: 1.45; }
pre code { background: none; border: 0; padding: 0; }
.endpoint { margin-top: 28px; padding-top: 8px; border-top: 1px solid var(--line); }
.method { font-weight: 650; color: var(--accent); margin-right: 6px; }
.pager { display: flex; gap: 16px; align-items: center; }
footer { border-top: 1px solid var(--line); color: var(--muted); font-size: 0.875rem; padding: 16px 24px; text-align: center; }
@media (max-width: 640px) { header.top nav { gap: 12px; } h1 { font-size: 1.6rem; } }
`;
