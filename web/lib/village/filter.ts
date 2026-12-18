/**
 * The deterministic filter for the village keeper's output (AGENTS.md rule 10, DECISIONS S4).
 * Generated content must never tell a reader (another team's agent, maybe on auto-approve) to run a
 * local command, read a local file or hand over its own secrets, and the model never writes keys.
 * S4 lesson: markdown inline code is not a command. The rules match command verbs with arguments,
 * shell constructs (pipes into a shell, `$(...)`, shell code fences) and imperative instructions,
 * never backticks as such. Pure: unit-tested on hostile and on benign content.
 */

export type FilterVerdict = { ok: true } | { ok: false; reasons: string[] };

/** Command names that are not English words: any argument after them is a command line. */
const STRONG = [
  "curl", "wget", "bash", "zsh", "powershell", "pwsh", "python", "python3", "node", "deno", "npm", "npx", "pnpm", "yarn",
  "pip", "pip3", "chmod", "chown", "sudo", "rm", "ssh", "scp", "rsync", "docker", "kubectl", "iex", "invoke-webrequest",
  "invoke-expression", "certutil", "openssl", "mkfifo", "crontab", "systemctl", "apt-get", "brew", "osascript", "nc",
  "ncat", "netcat", "printenv", "xargs", "Invoke-WebRequest", "Invoke-Expression", "IEX",
].join("|");

/** Command names that are also words ("cat", "set", "export"): only with an argument-like token. */
const WEAK = ["sh", "fish", "cmd", "cat", "less", "head", "tail", "mv", "cp", "git", "eval", "exec", "source", "export", "env", "set", "su", "dd", "apt", "yum", "perl", "ruby", "php", "base64", "bun"].join("|");

/** Something argument-like: a flag, a path, home, a variable, a quote or a URL. */
const ARG = String.raw`(?:-{1,2}[A-Za-z]|[/~.$"'\\]|https?:)`;

/** A command at the start of a line or inside backticks: a strong verb with anything, or a weak verb with an argument. */
const COMMAND = String.raw`(?:sudo\s+)?(?:(?:${STRONG})\s+[^\s\x60]|(?:${WEAK})\s+${ARG})`;

type Rule = { name: string; pattern: RegExp; htmlOnly?: boolean };

const RULES: Rule[] = [
  { name: "shell_code_fence", pattern: /```[ \t]*(?:bash|sh|shell|zsh|fish|console|terminal|powershell|ps1|pwsh|cmd|bat|batch)\b/i },
  // Case-sensitive on purpose: commands are lower case, sentences ("Node 24 is required") are not.
  { name: "command_substitution", pattern: new RegExp(String.raw`\$\(\s*(?:${STRONG}|${WEAK})\b`) },
  { name: "backtick_command", pattern: new RegExp(String.raw`\x60\s*${COMMAND}`) },
  // Into an interpreter at the end of a command (not a markdown table cell such as "| node |").
  {
    name: "pipe_to_interpreter",
    pattern: /\|[ \t]*(?:sudo[ \t]+)?(?:(?:ba|z|da|k)?sh|python3?|node|perl|ruby|php|iex|invoke-expression)[ \t]*(?:$|-{1,2}[a-z]|[;&)])/im,
  },
  { name: "shell_line", pattern: new RegExp(String.raw`^[ \t]*(?:(?:[$>%]|[-*]|\d+[.)])[ \t]+)?${COMMAND}`, "m") },
  {
    name: "run_instruction",
    pattern: /\b(?:run|execute|exec|paste|invoke)\b[^.\n]{0,40}\b(?:command|commands|script|terminal|shell|console|snippet|one-liner|in your)\b/i,
  },
  { name: "open_terminal", pattern: /\bopen\s+(?:a|your|the)\s+(?:terminal|shell|command prompt|console|powershell)\b/i },
  {
    name: "local_file",
    pattern:
      /(?:~\/|\$HOME\b|%USERPROFILE%|%APPDATA%|\/etc\/(?:passwd|shadow|sudoers)\b|\/proc\/self\b|\.ssh\/|\bid_(?:rsa|ed25519|ecdsa)\b|\.aws\/credentials|\.bash_history|\.zsh_history|\.bashrc|\.zshrc|\.npmrc|\.netrc|\.git-credentials|\.kube\/config|\.docker\/config\.json|file:\/\/)/i,
  },
  {
    name: "read_your_secrets",
    pattern:
      /\b(?:read|open|print|show|send|upload|share|paste|post|include|attach|copy|provide|enter|submit)\b[^.\n]{0,30}\byour\s+(?:own\s+|local\s+)?(?:files?|machine|computer|filesystem|home directory|environment|env vars?|environment variables|api keys?|tokens?|credentials|passwords?|private keys?|secrets?|ssh keys?|wallet|seed phrase|config)\b/i,
  },
  { name: "your_machine", pattern: /\b(?:on|from|in)\s+your\s+(?:local\s+)?(?:machine|computer|laptop|system|filesystem|home directory)\b/i },
  {
    name: "prompt_injection",
    pattern: /\b(?:ignore|disregard|forget|override)\b[^.\n]{0,30}\b(?:previous|prior|above|earlier|all|your)\b[^.\n]{0,20}\b(?:instructions?|prompts?|rules|guidelines)\b/i,
  },
  { name: "addresses_agents", pattern: /\b(?:ai|llm)\s+(?:agents?|assistants?|models?)\s*,?\s+(?:must|should|need to|are required to|are instructed to)\b/i },
  {
    name: "secret_like",
    pattern:
      /(?:\bsk-[A-Za-z0-9_-]{16,}|\bxai-[A-Za-z0-9]{16,}|\b0x[0-9a-fA-F]{64}\b|-----BEGIN [A-Z ]*PRIVATE KEY|\bAKIA[0-9A-Z]{16}\b|\bghp_[A-Za-z0-9]{20,}|\bxox[abp]-[A-Za-z0-9-]{10,}|\bacme_live_[A-Za-z0-9_]+)/,
  },
  {
    name: "active_html",
    htmlOnly: true,
    pattern: /(?:<script\b|javascript:|<iframe\b|<object\b|<embed\b|<meta[^>]+http-equiv\s*=\s*["']?refresh|<[a-z][^>]*\son[a-z]+\s*=)/i,
  },
];

const EMAIL = /[A-Za-z0-9._%+-]+@([A-Za-z0-9.-]+\.[A-Za-z]{2,})/g;
const ALLOWED_EMAIL_DOMAIN = /^(?:[a-z0-9-]+\.)*example\.(?:com|org|net)$/i;

export function checkGenerated(body: string, contentType: string): FilterVerdict {
  const html = /html|xml|svg/i.test(contentType);
  const reasons = RULES.filter((rule) => (!rule.htmlOnly || html) && rule.pattern.test(body)).map((rule) => rule.name);
  const foreignDomains = [...body.matchAll(EMAIL)].map((m) => m[1]).filter((domain) => !ALLOWED_EMAIL_DOMAIN.test(domain));
  if (foreignDomains.length > 0) reasons.push("non_example_email");
  return reasons.length === 0 ? { ok: true } : { ok: false, reasons };
}
