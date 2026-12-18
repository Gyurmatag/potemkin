/** The plain-text part of the login code email (some clients show only text; it also helps spam scores). */
export function loginCodeText(code: string, minutes: number): string {
  return `Your Potemkin login code is ${code}\n\nEnter it on the Potemkin login page. It works once and expires in ${minutes} minutes.\n\nIf you did not try to log in, you can ignore this email.`;
}
