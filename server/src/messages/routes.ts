import { Router } from "express";
import { z } from "zod";
import { asyncRoute, requireAuth, type AuthedRequest } from "@learning/shared";
import { listMessages, listUnreadCounts, markRead } from "./service.js";

const router = Router();

const querySchema = z.object({
  cursor: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(30)
});

router.get("/conversations/:conversationId/messages", requireAuth, asyncRoute(async (req: AuthedRequest, res) => {
  const query = querySchema.parse(req.query);
  res.json(await listMessages(req.user!, { conversationId: req.params.conversationId, ...query }));
}));

router.post("/conversations/:conversationId/read", requireAuth, asyncRoute(async (req: AuthedRequest, res) => {
  res.json({ readCursor: await markRead(req.user!, req.params.conversationId) });
}));

router.get("/unread-counts", requireAuth, asyncRoute(async (req: AuthedRequest, res) => {
  res.json({ counts: await listUnreadCounts(req.user!) });
}));

export default router;
