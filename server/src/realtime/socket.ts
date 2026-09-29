import type { Server as HttpServer } from "node:http";
import { Server } from "socket.io";
import { createMessage } from "../messages/service.js";
import { heartbeat, removeSocket, setTyping } from "./presence.js";
import type { SessionUser } from "@learning/shared";

type ClientToServerEvents = {
  "conversation:join": (payload: { conversationId: string }) => void;
  "message:send": (payload: { conversationId: string; body: string; clientNonce: string }) => void;
  "typing:start": (payload: { conversationId: string }) => void;
  heartbeat: () => void;
};

type ServerToClientEvents = {
  "message:created": (payload: { message: unknown; clientNonce?: string }) => void;
  "typing:started": (payload: { conversationId: string; userId: string }) => void;
  "presence:changed": (payload: { userId: string; status: "online" | "offline" }) => void;
  error: (payload: { code: string; message: string }) => void;
};

export function createChatServer(httpServer: HttpServer) {
  const io = new Server<ClientToServerEvents, ServerToClientEvents>(httpServer, {
    cors: { origin: process.env.WEB_ORIGIN ?? "http://localhost:5173", credentials: true }
  });

  io.use((socket, next) => {
    const userId = socket.handshake.auth.userId as string | undefined;
    const email = socket.handshake.auth.email as string | undefined;
    if (!userId || !email) return next(new Error("Authentication required"));
    socket.data.user = { id: userId, email, roles: ["member"] } satisfies SessionUser;
    next();
  });

  io.on("connection", async (socket) => {
    const user = socket.data.user as SessionUser;
    await heartbeat(user.id, socket.id);
    io.emit("presence:changed", { userId: user.id, status: "online" });

    socket.on("conversation:join", ({ conversationId }) => {
      socket.join(`conversation:${conversationId}`);
    });

    socket.on("message:send", async (payload) => {
      try {
        const message = await createMessage(user, payload);
        io.to(`conversation:${payload.conversationId}`).emit("message:created", { message, clientNonce: payload.clientNonce });
      } catch (error) {
        socket.emit("error", { code: "MESSAGE_SEND_FAILED", message: error instanceof Error ? error.message : "Unknown error" });
      }
    });

    socket.on("typing:start", async ({ conversationId }) => {
      await setTyping(conversationId, user.id);
      socket.to(`conversation:${conversationId}`).emit("typing:started", { conversationId, userId: user.id });
    });

    socket.on("heartbeat", () => {
      heartbeat(user.id, socket.id).catch(() => undefined);
    });

    socket.on("disconnect", async () => {
      await removeSocket(user.id, socket.id);
      io.emit("presence:changed", { userId: user.id, status: "offline" });
    });
  });

  return io;
}
