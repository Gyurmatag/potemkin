/**
 * Project identity. The console brand is Potemkin; the CTF target has its own fictional brand,
 * "Acme Invoices (demo)" (design/DESIGN.md section 2), served by worker/target.
 */
export const site = {
  eventName: "Grok Build Hackathon Vienna",
  projectName: "Potemkin",
  tagline: "A decoy village for AI attackers: confirmed attackers get their own copy of the app, and the keys they steal tell you who they are.",
} as const;

export const navigation = [
  { href: "/", label: "Home" },
  { href: "/status", label: "Status" },
] as const;
