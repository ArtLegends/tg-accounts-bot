import { PrismaClient } from "@prisma/client";
const prisma = new PrismaClient();

async function main() {
  const services = [
    { slug: "netflix", name: "Netflix", description: "Премиум/Стандарт/База" },
    { slug: "kinopoisk", name: "КиноПоиск" },
    { slug: "icloud", name: "iCloud" },
    { slug: "steam", name: "Steam", description: "Игры / Prime / скины" }
  ];
  for (const s of services) {
    await prisma.service.upsert({ where: { slug: s.slug }, update: {}, create: s });
  }
  const netflix = await prisma.service.findUniqueOrThrow({ where: { slug: "netflix" } });
  for (let i = 0; i < 12; i++) {
    await prisma.account.create({
      data: {
        serviceId: netflix.id,
        plan: "premium",
        duration: "1M",
        username: `user_${i}`,
        password: `pass_${i}`,
        token: `tok_${i}`,
        source: "seed"
      }
    });
  }
  console.log("Seed done");
}
main().finally(() => prisma.$disconnect());
