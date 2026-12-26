/** Davet ve Katıl sayfalarına bakan kişi: giriş yapmışsa hesabı. Hesaba ulaşılamazsa sayfa girişsizmiş gibi açılır. */

import { accountById, type Account } from "./accounts.js";
import { db } from "./db.js";
import { sessionByToken } from "./logins.js";

export async function viewerOf(req: Request): Promise<Account | null> {
  const token = /(?:^|;\s*)sid=([^;]+)/.exec(req.headers.get("cookie") ?? "")?.[1];
  if (!token) return null;
  try {
    const session = await sessionByToken(db(), decodeURIComponent(token));
    return session ? await accountById(db(), session.accountId) : null;
  } catch {
    return null;
  }
}
