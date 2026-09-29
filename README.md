# 18. Real-Time Team Chat

Enterprise patterns demonstrated:

- Channels and direct-message conversations.
- Cursor-based message history backed by Postgres.
- Socket.IO lifecycle for joining rooms, sending messages, typing indicators, and receipts.
- Redis-backed online presence with short TTL heartbeats.
- Optimistic client messages reconciled with server-confirmed message IDs.
- Unread count model separated from message storage.

Redis stores volatile state only; Postgres remains the source of truth for users, conversations, messages, and read cursors.
