import { PrismaClient } from "@prisma/client";
import { encryptMaybe } from "../src/utils/crypto";
const prisma = new PrismaClient();

async function run() {
  const items = await prisma.account.findMany({ take: 10000 });
  let updated = 0;
  for (const a of items) {
    const u = encryptMaybe(a.username);
    const p = encryptMaybe(a.password);
    const t = encryptMaybe(a.token);
    if (u !== a.username || p !== a.password || t !== a.token) {
      await prisma.account.update({
        where: { id: a.id },
        data: { username: u, password: p, token: t },
      });
      updated++;
    }
  }
  console.log("updated:", updated);
}
run().finally(() => prisma.$disconnect());
