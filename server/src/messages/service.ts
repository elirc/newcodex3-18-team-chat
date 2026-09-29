import crypto from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { decodeCursor, encodeCursor, NotFoundError, takePlusOne, ValidationError, type CursorPage, type SessionUser } from "@learning/shared";

const prisma = new PrismaClient();

type MessageCursor = {
  createdAt: string;
  id: string;
};

async function assertMember(conversationId: string, userId: string) {
  const member = await prisma.conversationMember.findUnique({ where: { conversationId_userId: { conversationId, userId } } });
  if (!member) throw new NotFoundError("Conversation membership");
}

export async function listMessages(actor: SessionUser, input: { conversationId: string; cursor?: string; limit: number }): Promise<CursorPage<unknown>> {
  await assertMember(input.conversationId, actor.id);

  const cursor = decodeCursor<MessageCursor>(input.cursor);
  const rows = await prisma.message.findMany({
    where: {
      conversationId: input.conversationId,
      deletedAt: null,
      ...(cursor
        ? {
            OR: [
              { createdAt: { lt: new Date(cursor.createdAt) } },
              { createdAt: new Date(cursor.createdAt), id: { lt: cursor.id } }
            ]
          }
        : {})
    },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: takePlusOne(input.limit),
    include: { sender: { select: { id: true, name: true } } }
  });

  const hasMore = rows.length > input.limit;
  const items = hasMore ? rows.slice(0, input.limit) : rows;
  const last = items.at(-1);

  return {
    items: items.reverse(),
    nextCursor: hasMore && last ? encodeCursor({ createdAt: last.createdAt, id: last.id }) : null
  };
}

export async function createMessage(actor: SessionUser, input: { conversationId: string; body: string; clientNonce?: string }) {
  if (!input.body.trim()) throw new ValidationError("Message body is required");
  await assertMember(input.conversationId, actor.id);
  const clientNonce = input.clientNonce ?? `server-${crypto.randomUUID()}`;

  return prisma.message.upsert({
    where: { senderId_clientNonce: { senderId: actor.id, clientNonce } },
    create: {
      conversationId: input.conversationId,
      senderId: actor.id,
      body: input.body,
      clientNonce
    },
    update: {},
    include: { sender: { select: { id: true, name: true } } }
  });
}

export async function markRead(actor: SessionUser, conversationId: string) {
  await assertMember(conversationId, actor.id);

  return prisma.conversationReadCursor.upsert({
    where: { conversationId_userId: { conversationId, userId: actor.id } },
    create: { conversationId, userId: actor.id, lastReadAt: new Date() },
    update: { lastReadAt: new Date() }
  });
}

export async function listUnreadCounts(actor: SessionUser) {
  const conversations = await prisma.conversationMember.findMany({
    where: { userId: actor.id },
    select: { conversationId: true }
  });

  return Promise.all(conversations.map(async ({ conversationId }) => {
    const readCursor = await prisma.conversationReadCursor.findUnique({ where: { conversationId_userId: { conversationId, userId: actor.id } } });
    const count = await prisma.message.count({
      where: {
        conversationId,
        senderId: { not: actor.id },
        createdAt: { gt: readCursor?.lastReadAt ?? new Date(0) },
        deletedAt: null
      }
    });

    return { conversationId, count };
  }));
}
