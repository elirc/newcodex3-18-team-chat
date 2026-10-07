# Team Chat Upskill Lab

This guide turns the chat app into a training lab for WebSocket lifecycle, cursor pagination, Redis presence, optimistic UI, unread counts, and interview-ready full-stack reasoning.

## Before You Start: This Repo Is Not Runnable On Its Own

This repo is a standalone copy of `apps/18-team-chat` from the parent monorepo [elirc/newcodex3](https://github.com/elirc/newcodex3). It imports `@learning/shared` (`requireAuth`, `asyncRoute`, `errorHandler`, `NotFoundError`, `ValidationError`, and the cursor helpers `encodeCursor` / `decodeCursor` / `takePlusOne`), and both `tsconfig.json` files extend `../../../tsconfig.base.json`. Those live only in the parent repo, and the `-w` commands need its root `package.json`. Running it also needs Postgres (`DATABASE_URL`) and Redis (`REDIS_URL`, default `redis://localhost:6379`). There are no tests or migrations.

**Inferred commands (not run; only work from the newcodex3 root):**

| Goal | Command |
| --- | --- |
| Install | `npm install` |
| Run API + Socket.IO (port 4018 by default) | `npm run dev -w @learning/team-chat-server` |
| Run UI | `npm run dev -w @learning/team-chat-client` |
| Seed | `npm run seed -w @learning/team-chat-server` |
| Typecheck | `npm run typecheck -w @learning/team-chat-server` |

The cursor helpers are short enough to copy into `node -e`; several exercises below do that. Their source is [pagination.ts](https://github.com/elirc/newcodex3/blob/main/packages/shared/src/pagination.ts) in the parent repo.

First files to open:

1. [schema.prisma](../server/prisma/schema.prisma#L10-L72) - conversations, members, messages, read cursors.
2. [messages/service.ts](../server/src/messages/service.ts#L12-L96) - membership, pagination, idempotent sends, read cursors, unread counts.
3. [messages/routes.ts](../server/src/messages/routes.ts) - the three HTTP routes (history, mark read, unread counts).
4. [socket.ts](../server/src/realtime/socket.ts#L21-L68) - Socket.IO handshake and event handlers.
5. [presence.ts](../server/src/realtime/presence.ts#L1-L21) - Redis TTL keys.
6. [App.tsx](../client/src/App.tsx#L15-L66) - optimistic message mock (no socket or HTTP calls).

## System Map

```text
HTTP: GET history, POST read, GET unread     Socket.IO: join, send, typing, heartbeat
              |                                        |
        messages/service.ts  <-------------------------+ (send only)
              |
        Prisma / Postgres  (durable)

        presence.ts -> Redis keys with TTL  (ephemeral)
```

| Layer | Owns | Anchors | Must not own |
| --- | --- | --- | --- |
| UI | Optimistic sends, unread badge, typing display | [App.tsx](../client/src/App.tsx#L15-L66) | Durable message identity |
| HTTP identity | Demo user from `x-user-id` (default `u1`) | [index.ts](../server/src/index.ts#L14-L17) | |
| Socket transport | Handshake, rooms, send, typing, heartbeat | [socket.ts](../server/src/realtime/socket.ts#L21-L68) | Message persistence rules |
| Message service | Membership, pagination, idempotency, read cursors | [messages/service.ts](../server/src/messages/service.ts#L12-L96) | Socket room mechanics |
| Redis presence | Online and typing keys | [presence.ts](../server/src/realtime/presence.ts#L6-L21) | Durable messages |
| Postgres | Conversations, messages, read cursors | [schema.prisma](../server/prisma/schema.prisma#L25-L72) | Typing indicators |

## Domain Glossary

| Term | Meaning | Where |
| --- | --- | --- |
| Conversation | `CHANNEL` or `DM` container | [schema.prisma](../server/prisma/schema.prisma#L25-L34) |
| ConversationMember | Access boundary for messages | [schema.prisma](../server/prisma/schema.prisma#L36-L45), [assertMember](../server/src/messages/service.ts#L12-L15) |
| Message | Durable chat event with soft-delete `deletedAt` | [schema.prisma](../server/prisma/schema.prisma#L47-L61) |
| Client nonce | Idempotency key, unique per sender | [schema.prisma](../server/prisma/schema.prisma#L59), [messages/service.ts](../server/src/messages/service.ts#L52-L64) |
| Read cursor | Last-read timestamp per user and conversation | [schema.prisma](../server/prisma/schema.prisma#L63-L72), [markRead](../server/src/messages/service.ts#L67-L75) |
| Presence key | `presence:{userId}:{socketId}`, 45-second TTL | [presence.ts](../server/src/realtime/presence.ts#L4-L8) |

## Key Flows

### Flow: Paginate Message History

| Step | File | What happens | Risk |
| --- | --- | --- | --- |
| Validate | [messages/routes.ts](../server/src/messages/routes.ts#L8-L15) | `limit` coerced to an int 1-100, default 30 | A zod failure becomes a 500 (shared `errorHandler` only knows `AppError`) |
| Membership | [messages/service.ts](../server/src/messages/service.ts#L18) | Non-members get 404 | |
| Cursor | [messages/service.ts](../server/src/messages/service.ts#L20-L32) | Decodes `{ createdAt, id }`; rows strictly older, ties broken by `id` | A malformed cursor makes `JSON.parse` throw, which is a 500 |
| Fetch | [messages/service.ts](../server/src/messages/service.ts#L21-L37) | Newest first, `take: limit + 1`, sender included | Index `[conversationId, createdAt, id]` matches this order |
| Return | [messages/service.ts](../server/src/messages/service.ts#L39-L46) | Extra row means `hasMore`; next cursor is the oldest returned row; items reversed to oldest-first | |

### Flow: Send Message Over The Socket

| Step | File | What happens | Risk |
| --- | --- | --- | --- |
| Handshake | [socket.ts](../server/src/realtime/socket.ts#L26-L32) | Trusts `auth.userId` and `auth.email` from the client | Anyone can claim any user |
| Join | [socket.ts](../server/src/realtime/socket.ts#L39-L41) | Joins `conversation:{id}` with **no membership check** | Non-members receive every message and typing event in that room |
| Send | [socket.ts](../server/src/realtime/socket.ts#L43-L50) | `createMessage`, then broadcast with `clientNonce`; errors go back as an `error` event | |
| Persist | [messages/service.ts](../server/src/messages/service.ts#L49-L65) | Body must be non-blank; membership checked; upsert on `(senderId, clientNonce)` with `update: {}` | A retried nonce returns the original row even if body or conversation differ |

The nonce is generated server-side when missing ([line 52](../server/src/messages/service.ts#L52)), so every stored message has one and the nullable-unique question does not arise for rows written by this service.

### Flow: Presence And Typing

| Step | File | What happens | Risk |
| --- | --- | --- | --- |
| Connect | [socket.ts](../server/src/realtime/socket.ts#L34-L37) | `await heartbeat(...)`, then broadcast online | Listeners are registered only after that `await` (see findings) |
| Heartbeat | [socket.ts](../server/src/realtime/socket.ts#L57-L59) | Refreshes the 45 s key; errors swallowed | |
| Typing | [socket.ts](../server/src/realtime/socket.ts#L52-L55) | Sets a 5 s Redis key, broadcasts to the room | No membership check; no try/catch |
| Disconnect | [socket.ts](../server/src/realtime/socket.ts#L61-L64) | Deletes this socket's key, broadcasts **offline** | Wrong with two tabs open |

## Findings From Reading The Code

1. **Listeners after `await`.** The connection handler awaits Redis on [line 36](../server/src/realtime/socket.ts#L36) before calling any `socket.on`. Events the client emits right after connecting (typically `conversation:join`) can arrive before a listener exists and be dropped. If Redis is down, the `await` rejects inside an async handler nobody catches.
2. **Read-side data that nothing reads.** `isOnline` ([presence.ts](../server/src/realtime/presence.ts#L14-L17)) is never imported, and the `typing:*` keys are written but never read. Presence is only ever pushed as events.
3. **Unread counts are N+1.** [listUnreadCounts](../server/src/messages/service.ts#L77-L96) runs two queries per conversation (in parallel via `Promise.all`). Fine for a handful of conversations, not for hundreds.
4. **Client mock vs server.** The UI badge counts every message not from Maya and never resets ([App.tsx](../client/src/App.tsx#L19)); the server counts messages newer than the read cursor. Typing a draft shows "Maya typing" to Maya herself (line 59). "Load older" and the channel buttons have no handlers. Seed data has 2 users, 1 channel, 2 messages; the UI also shows Nina, `#engineering`, and a DM that do not exist on the server.

## Exercises

1. **Decode a cursor.** Goal: show exactly what a client sees in `nextCursor`.
   **Check:** `node -e "const enc=i=>Buffer.from(JSON.stringify(i)).toString('base64url');const c=enc({createdAt:new Date('2026-05-01T10:00:00Z'),id:'m2'});console.log(c);console.log(JSON.parse(Buffer.from(c,'base64url').toString('utf8')))"` prints `eyJjcmVhdGVkQXQiOiIyMDI2LTA1LTAxVDEwOjAwOjAwLjAwMFoiLCJpZCI6Im0yIn0` and `{ createdAt: '2026-05-01T10:00:00.000Z', id: 'm2' }`. The cursor is readable and forgeable by the client; explain why that is acceptable here (membership is still checked) and when it would not be.

2. **Tamper with a cursor.** Goal: predict the HTTP status for `?cursor=hello`.
   **Check:** `node -e "try{JSON.parse(Buffer.from('hello','base64url').toString('utf8'))}catch(e){console.log(e.name)}"` prints `SyntaxError`. That is not an `AppError`, so the client gets 500. Write the guard you would add.

3. **Limit math.** Goal: predict `take` for limits 30, 0, and 500.
   **Check:** `node -e "const t=l=>Math.min(Math.max(l,1),100)+1;console.log(t(30),t(0),t(500))"` prints `31 2 101`. Then explain why 0 and 500 never reach the service from HTTP (the zod schema rejects them first).

4. **Why both fields?** Goal: explain why the cursor stores `createdAt` **and** `id`.
   **Check:** the two `OR` branches at [messages/service.ts](../server/src/messages/service.ts#L27-L30) and the matching `orderBy` on line 34. Construct two messages with the same `createdAt` and show which page each lands on.

5. **Audit the socket handlers.** Goal: list which events check conversation membership.
   **Check:** `grep -n "socket.on(" server/src/realtime/socket.ts` prints 5 handlers (lines 39, 43, 52, 57, 61). Only `message:send` checks membership, and only indirectly through `createMessage`.

6. **Find dead presence code.** Goal: confirm finding 2.
   **Check:** `grep -rn "isOnline" server/src` prints only its definition in `presence.ts`.

7. **Idempotency edge.** Goal: describe what happens when the same `clientNonce` is sent twice with different bodies.
   **Check:** [messages/service.ts](../server/src/messages/service.ts#L54-L64) upserts with `update: {}`, so the second call returns the first message unchanged and the socket rebroadcasts it to `payload.conversationId`. Decide whether a mismatch should be a 409.

## Stack Mastery

**Event loop and async:** socket handlers at [socket.ts](../server/src/realtime/socket.ts#L43-L55) are async callbacks Socket.IO does not await. `message:send` catches its own errors; `typing:start` does not, so a Redis failure becomes an unhandled rejection.

**Cursor pagination:** explain why offset pagination repeats or skips rows when new messages arrive while you page backwards.

**React optimistic UI:** [App.tsx](../client/src/App.tsx#L21-L30) inserts a row keyed by the nonce, then swaps the id after a fake 700 ms delay. A real version would match on `clientNonce` from `message:created` and needs a failure state.

**Redis TTL:** presence keys expire on their own if a process dies, which is why TTL beats an explicit "offline" write for ephemeral state.

## Pattern Cards

### Pattern: Membership As Access Boundary

**Real example:** [assertMember](../server/src/messages/service.ts#L12-L15) in `listMessages`, `createMessage`, `markRead`.
**Gap:** room joins and typing events skip it.

### Pattern: Idempotent Create By Client Nonce

**Real example:** [messages/service.ts](../server/src/messages/service.ts#L49-L65) plus `@@unique([senderId, clientNonce])`.
**Failure modes:** reusing a nonce with different content; nonces scoped per sender only, so two users can share one safely.

### Pattern: Durable vs Ephemeral State Split

Messages and read cursors in Postgres; presence and typing in Redis with TTLs.

## Code Reading Gym

1. [messages/service.ts](../server/src/messages/service.ts#L17-L47): annotate pagination invariants.
2. [socket.ts](../server/src/realtime/socket.ts#L26-L32): annotate the handshake assumptions.
3. [socket.ts](../server/src/realtime/socket.ts#L34-L65): mark every line that runs before listeners exist.
4. [presence.ts](../server/src/realtime/presence.ts#L14-L17): why `KEYS` is risky at scale.

Fake-code contrast:

```ts
// Illustrative fake code: not from this repo.
socket.on("message:send", (payload) => {
  io.emit("message:created", payload);
});
```

Better shape: persist via `createMessage`, then emit server truth to the conversation room with `clientNonce`, as [socket.ts](../server/src/realtime/socket.ts#L43-L50) does.

## Quality Engineering

No tests exist. Proposed:

- Pagination: two pages with tied timestamps never repeat or skip a row.
- Membership: non-member gets 404 on history and mark-read.
- Idempotency: same nonce twice yields one row.
- Socket: non-member `conversation:join` is rejected (fails today).

Debug scenarios:

1. Duplicate messages after reconnect: is the client re-sending with a new nonce?
2. Unread count wrong: compare `lastReadAt` with message `createdAt` (strict `gt`).
3. User shows offline with two tabs open: [socket.ts](../server/src/realtime/socket.ts#L61-L64) broadcasts offline without checking other sockets.
4. First room events missing after connect: finding 1.

## Contribution Practice

Good first tickets:

1. Add a max message length (route schema or service).
2. Map invalid cursors and `ZodError` to 400.
3. Replace `KEYS` with `SCAN` or a per-user set.
4. Register socket listeners before awaiting the heartbeat.

Mid-level tickets:

1. Membership check on `conversation:join` and `typing:start`.
2. Only broadcast offline when the user has no remaining presence keys (this is what `isOnline` is for).
3. One grouped query for unread counts.

Senior projects:

1. Horizontal Socket.IO scaling with the Redis adapter.
2. Missed-message recovery after reconnect using the history cursor.
3. Real authentication shared by HTTP and the socket handshake.

## Interview Prep From This App

- What happens when an async Socket.IO handler throws? Compare `message:send` and `typing:start`.
- Why is `key={message.id}` important in [App.tsx](../client/src/App.tsx#L49), and what happens to React state when the optimistic id changes?
- Design Slack-lite. Junior: channels and messages. Mid-level: pagination, unread, sockets, presence. Senior: fanout, ordering, retries, backpressure, observability.
- What is the highest-severity finding if a PR trusts `conversationId` on `conversation:join`? (It already does.)

## Risk Register

| Risk | Evidence | Impact | Confidence | Suggested fix |
| --- | --- | --- | --- | --- |
| Socket join lacks membership check | [socket.ts](../server/src/realtime/socket.ts#L39-L41) | Eavesdropping on any conversation | Confirmed by reading | Call `assertMember` before join |
| Handshake trusts client | [socket.ts](../server/src/realtime/socket.ts#L26-L32) | Impersonation | Confirmed | Verify a token |
| Listeners after `await` | [socket.ts](../server/src/realtime/socket.ts#L36-L39) | Dropped early events | High | Register first, then await |
| Redis `KEYS` | [presence.ts](../server/src/realtime/presence.ts#L15) | Latency spikes at scale | High | `SCAN` or sets |
| Bad cursor is a 500 | Shared `decodeCursor` | Noisy errors | Confirmed | Validate cursor |

## Verification Notes

Re-verified on 2026-10-06 by reading every file in this repo plus `packages/shared` in the parent repo. The `node -e` and grep checks above were executed and their output is quoted. Nothing was installed or served.
