/** Thrown by skeleton RPCs and interface stubs until the owning task implements them. */
export class NotImplementedError extends Error {
  override name = "NotImplementedError";
  constructor(what: string, owner: string) {
    super(`${what} is not implemented yet (owner: ${owner}).`);
  }
}
