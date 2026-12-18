/**
 * Bring your own key (DECISIONS S26): one encrypted provider key per owner. The owner id is the Better Auth
 * user id, or PASSCODE_OWNER for the console operator, so there is no foreign key to auth_user.
 * The key itself is never stored in the clear: AES-GCM ciphertext and IV (lib/keys/crypto.ts), and the last
 * four characters for the UI. Times are epoch milliseconds, like the rest of D1.
 */
import { integer, primaryKey, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const accountKeys = sqliteTable(
  "account_keys",
  {
    ownerId: text("owner_id").notNull(),
    provider: text("provider", { enum: ["xai"] }).notNull(),
    ciphertext: text("ciphertext").notNull(),
    iv: text("iv").notNull(),
    last4: text("last4").notNull(),
    createdAt: integer("created_at").notNull(),
    verifiedAt: integer("verified_at").notNull(),
  },
  (t) => [primaryKey({ columns: [t.ownerId, t.provider] })],
);
