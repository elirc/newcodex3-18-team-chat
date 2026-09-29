import http from "node:http";
import cors from "cors";
import express from "express";
import helmet from "helmet";
import { errorHandler } from "@learning/shared";
import messageRoutes from "./messages/routes.js";
import { createChatServer } from "./realtime/socket.js";

const app = express();

app.use(helmet());
app.use(cors({ origin: process.env.WEB_ORIGIN ?? "http://localhost:5173", credentials: true }));
app.use(express.json());
app.use((req, _res, next) => {
  req.user = { id: req.header("x-user-id") ?? "u1", email: req.header("x-user-email") ?? "maya@example.com", roles: ["member"] };
  next();
});

app.get("/health", (_req, res) => res.json({ ok: true, service: "team-chat" }));
app.use("/api", messageRoutes);
app.use(errorHandler);

const server = http.createServer(app);
createChatServer(server);

server.listen(process.env.PORT ?? 4018, () => {
  console.log("Team chat API listening");
});
