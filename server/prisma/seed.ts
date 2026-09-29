import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  await prisma.conversationReadCursor.deleteMany();
  await prisma.message.deleteMany();
  await prisma.conversationMember.deleteMany();
  await prisma.conversation.deleteMany();
  await prisma.user.deleteMany();

  const maya = await prisma.user.create({ data: { id: "u1", email: "maya@example.com", name: "Maya" } });
  const leo = await prisma.user.create({ data: { id: "u2", email: "leo@example.com", name: "Leo" } });

  const channel = await prisma.conversation.create({
    data: {
      type: "CHANNEL",
      name: "product",
      members: { create: [{ userId: maya.id }, { userId: leo.id }] },
      messages: {
        create: [
          { senderId: maya.id, body: "Morning. I posted the rollout notes." },
          { senderId: leo.id, body: "Reading now. The migration plan looks solid." }
        ]
      }
    }
  });

  console.log({ channelId: channel.id });
}

main().finally(async () => prisma.$disconnect());
