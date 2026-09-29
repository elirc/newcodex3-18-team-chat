# Team Chat Upskill Lab

This guide turns the chat app into a training lab for WebSocket lifecycle, cursor pagination, Redis presence, optimistic UI, unread counts, and interview-ready full-stack reasoning.

## Fast Track

**Inferred commands:** from [server/package.json](../server/package.json) and [client/package.json](../client/package.json).

| Goal | Command | Status |
| --- | --- | --- |
| Install | `npm install` from repo root | Inferred, not run |
| Run API/socket server | `npm run dev -w @learning/team-chat-server` | Inferred, not run |
| Run UI | `npm run dev -w @learning/team-chat-client` | Inferred, not run |
| Seed | `npm run seed -w @learning/team-chat-server` | Inferred, not run |
| Typecheck | `npm run typecheck -w @learning/team-chat-server` | Inferred, not run |

First files to open:

1. [schema.prisma](../server/prisma/schema.prisma#L10-L72) - conversations, messages, read cursors.
2. [messages/service.ts](../server/src/messages/service.ts#L12-L96) - pagination, membership, idempotent sends, unread counts.
3. [socket.ts](../server/src/realtime/socket.ts#L21-L68) - Socket.IO lifecycle.
4. [presence.ts](../server/src/realtime/presence.ts#L1-L20) - Redis TTL state.
5. [App.tsx](../client/src/App.tsx#L15-L66) - optimistic message UI.

Fast win: add a "failed to send" state to the optimistic UI mock. Teach-back: explain how `clientNonce` links [App.tsx](../client/src/App.tsx#L21-L29), [socket.ts](../server/src/realtime/socket.ts#L43-L49), and [messages/service.ts](../server/src/messages/service.ts#L49-L65).

## System Map

```text
HTTP history API       Socket.IO events
      |                      |
 messages/service.ts <-------+
      |
 Prisma/Postgres durable state

 presence.ts -> Redis TTL ephemeral state
```

| Layer | Owns | Anchors | Must not own |
| --- | --- | --- | --- |
| UI | optimistic sends, unread display, typing display | [App.tsx](../client/src/App.tsx#L15-L66) | Durable message identity |
| Socket transport | connection, join, send, typing, heartbeat | [socket.ts](../server/src/realtime/socket.ts#L21-L68) | Message persistence rules |
| Message service | membership, pagination, idempotency, read cursors | [messages/service.ts](../server/src/messages/service.ts#L12-L96) | Socket room mechanics |
| Redis presence | short-lived online/typing state | [presence.ts](../server/src/realtime/presence.ts#L3-L20) | Durable messages |
| Postgres | conversations, messages, read cursors | [schema.prisma](../server/prisma/schema.prisma#L25-L72) | Typing indicators |

## Domain Glossary

| Term | Meaning | Where |
| --- | --- | --- |
| Conversation | Channel or DM container | [schema.prisma](../server/prisma/schema.prisma#L25-L34) |
| ConversationMember | Access boundary for messages | [schema.prisma](../server/prisma/schema.prisma#L36-L45), [messages/service.ts](../server/src/messages/service.ts#L12-L15) |
| Message | Durable chat event | [schema.prisma](../server/prisma/schema.prisma#L47-L61) |
| Client nonce | Client-generated idempotency/reconciliation key | [messages/service.ts](../server/src/messages/service.ts#L49-L65) |
| Read cursor | Last-read timestamp per user/conversation | [schema.prisma](../server/prisma/schema.prisma#L63-L72), [messages/service.ts](../server/src/messages/service.ts#L67-L74) |
| Presence | Redis TTL heartbeat state | [presence.ts](../server/src/realtime/presence.ts#L6-L20) |

## Key Flows

### Flow: Paginate Message History

| Step | Owner | File | What happens | Risk |
| --- | --- | --- | --- | --- |
| Membership | Service | [messages/service.ts](../server/src/messages/service.ts#L12-L18) | Rejects non-members | IDOR |
| Cursor decode | Shared/service | [messages/service.ts](../server/src/messages/service.ts#L20-L35) | Applies createdAt/id cursor | Cursor tampering |
| Fetch | Prisma | [messages/service.ts](../server/src/messages/service.ts#L21-L37) | Desc order, limit plus one, sender include | Wrong ordering on equal timestamps |
| Return | Service | [messages/service.ts](../server/src/messages/service.ts#L39-L46) | Reverse for display, encode next cursor | Off-by-one |

Drill: explain why the cursor uses both `createdAt` and `id`.

### Flow: Send Optimistic Message

| Step | Owner | File | What happens | Data shape | Risk |
| --- | --- | --- | --- | --- | --- |
| UI | Client | [App.tsx](../client/src/App.tsx#L21-L29) | Creates nonce and optimistic row | `{ id, sender, body, optimistic }` | Stale draft closure if async changes expand |
| Socket | Server | [socket.ts](../server/src/realtime/socket.ts#L43-L49) | Calls service and emits created event | `{ message, clientNonce }` | Error handling must map to client state |
| Service | DB | [messages/service.ts](../server/src/messages/service.ts#L49-L65) | Upserts by sender/nonce | `Message` | Unique nullable nonce semantics |
| Schema | DB | [schema.prisma](../server/prisma/schema.prisma#L47-L60) | Enforces message index/idempotency | row | Provider-specific nullable unique behavior |

Senior noticing: `clientNonce` is optional in the schema but always generated in service when missing. That is a useful invariant to test.

### Flow: Presence And Typing

| Step | Owner | File | What happens | Risk |
| --- | --- | --- | --- | --- |
| Connect | Socket | [socket.ts](../server/src/realtime/socket.ts#L34-L38) | Heartbeat and broadcast online | False offline on disconnect with multiple tabs |
| Heartbeat | Redis | [presence.ts](../server/src/realtime/presence.ts#L6-L8) | Sets TTL key | Redis outage |
| Typing | Redis/socket | [socket.ts](../server/src/realtime/socket.ts#L52-L55), [presence.ts](../server/src/realtime/presence.ts#L19-L20) | Stores 5s typing TTL and broadcasts | Typing noise |

## Stack Mastery

**Event loop and async:** [socket.ts](../server/src/realtime/socket.ts#L43-L49) handles async message creation inside an event callback. Strong interview answer includes error propagation to socket clients, backpressure, and avoiding unhandled promise rejections.

**Cursor pagination:** [messages/service.ts](../server/src/messages/service.ts#L20-L46) is a classic stable pagination pattern. Explain why offset pagination fails under new inserts.

**React optimistic UI:** [App.tsx](../client/src/App.tsx#L21-L29) shows optimistic insert then reconciliation. Mid-level answer adds failure state and retry.

**Redis TTL:** [presence.ts](../server/src/realtime/presence.ts#L6-L20) stores ephemeral facts. Senior answer: Redis is not the source of truth for messages.

## Pattern Cards

### Pattern: Membership As Access Boundary

**Problem:** Prevent non-members from reading/sending in a conversation.
**Real example:** [messages/service.ts](../server/src/messages/service.ts#L12-L18).
**Second example:** read cursor also asserts membership at [messages/service.ts](../server/src/messages/service.ts#L67-L74).
**Failure modes:** joining a socket room without membership verification.
**Drill:** Add membership validation before [socket join](../server/src/realtime/socket.ts#L39-L41) on paper.

### Pattern: Idempotent Create By Client Nonce

**Problem:** Retry-safe optimistic sends.
**Real example:** [messages/service.ts](../server/src/messages/service.ts#L49-L65).
**Second example:** schema unique at [schema.prisma](../server/prisma/schema.prisma#L59-L60).
**Failure modes:** duplicate sends, nullable unique quirks, reusing nonce across users.

### Pattern: Durable vs Ephemeral State Split

**Problem:** Keep messages reliable and presence cheap.
**Real example:** messages in Postgres at [schema.prisma](../server/prisma/schema.prisma#L47-L61); presence in Redis at [presence.ts](../server/src/realtime/presence.ts#L6-L20).
**Failure modes:** storing business-critical messages only in Redis.

## Code Reading Gym

Annotation drills:

1. [messages/service.ts](../server/src/messages/service.ts#L17-L46): annotate pagination invariants.
2. [messages/service.ts](../server/src/messages/service.ts#L49-L65): annotate idempotency key and data ownership.
3. [socket.ts](../server/src/realtime/socket.ts#L26-L32): annotate auth handshake assumptions.
4. [presence.ts](../server/src/realtime/presence.ts#L14-L16): annotate why `keys` is risky at scale.
5. [App.tsx](../client/src/App.tsx#L21-L29): annotate optimistic lifecycle.

Fake-code contrast:

```ts
// Illustrative fake code: not from this repo.
socket.on("message:send", (payload) => {
  io.emit("message:created", payload);
});
```

Better shape: persist via [createMessage](../server/src/messages/service.ts#L49-L65), then emit server truth with `clientNonce` from [socket.ts](../server/src/realtime/socket.ts#L43-L47).

Review kata: a PR removes [assertMember](../server/src/messages/service.ts#L12-L15) from `listMessages`. Blocking finding: conversation IDOR.

## Quality Engineering

Testing recipes:

- Pagination returns stable `nextCursor` from [messages/service.ts](../server/src/messages/service.ts#L39-L46).
- Non-member cannot list messages due to [assertMember](../server/src/messages/service.ts#L12-L15).
- Duplicate `clientNonce` returns same message due to [messages/service.ts](../server/src/messages/service.ts#L54-L64).
- Socket `message:send` emits error payload on service failure at [socket.ts](../server/src/realtime/socket.ts#L47-L49).
- Presence TTL is set with `EX` in [presence.ts](../server/src/realtime/presence.ts#L6-L8).

Debug scenarios:

1. Duplicate messages after reconnect: inspect client nonce handling and [upsert](../server/src/messages/service.ts#L54-L64).
2. Unread count incorrect: inspect [listUnreadCounts](../server/src/messages/service.ts#L77-L96).
3. User appears offline with two tabs: inspect [removeSocket](../server/src/realtime/presence.ts#L10-L12) and broadcast at [socket.ts](../server/src/realtime/socket.ts#L61-L64).
4. Older messages repeat: inspect cursor comparison at [messages/service.ts](../server/src/messages/service.ts#L27-L35).
5. Socket can join any room: investigate [socket.ts](../server/src/realtime/socket.ts#L39-L41); membership check is missing there.

Security checklist:

- HTTP reads must assert conversation membership.
- Socket joins should assert membership before `socket.join`.
- Handshake auth at [socket.ts](../server/src/realtime/socket.ts#L26-L32) is a demo boundary; production needs token verification.
- Validate message length and content.
- Rate-limit sends and typing events.

## Contribution Practice

Good first tickets:

1. Add max message length validation. Anchor: [messages/service.ts](../server/src/messages/service.ts#L49-L52).
2. Add UI failed-send state. Anchor: [App.tsx](../client/src/App.tsx#L21-L29).
3. Add unread count display per conversation. Anchor: [App.tsx](../client/src/App.tsx#L34-L39), [messages/service.ts](../server/src/messages/service.ts#L77-L96).
4. Replace Redis `keys` with scan. Anchor: [presence.ts](../server/src/realtime/presence.ts#L14-L16).
5. Add pagination unit/integration test plan. Anchor: [messages/service.ts](../server/src/messages/service.ts#L17-L46).

Mid-level tickets:

1. Verify socket room join membership.
2. Add message edit/delete with audit implications.
3. Add unread counts over socket events.
4. Add typing debounce on the client and server throttling.

Senior projects:

1. Design horizontal Socket.IO scaling with Redis adapter.
2. Design durable event delivery and missed-message recovery.
3. Design observability for latency, socket churn, and dropped sends.

## Interview Prep From This App

Language/runtime:

- What happens when an async Socket.IO handler throws? Use [socket.ts](../server/src/realtime/socket.ts#L43-L49).
- Explain serial vs parallel DB calls in [listUnreadCounts](../server/src/messages/service.ts#L77-L96).

Framework:

- Why is `key={message.id}` important in [App.tsx](../client/src/App.tsx#L48-L52)?

System design:

- Design Slack-lite. Junior: channels and messages. Mid-level: pagination, unread, sockets, presence. Senior: fanout, ordering, retries, multi-region, backpressure, observability.

Code review:

- What is the highest-severity finding if a PR trusts `conversationId` from the socket without membership checks?

Behavioral:

- "Tell me about debugging a race." Discuss optimistic UI reconciliation using client nonce.

## Risk Register

| Risk | Evidence | Impact | Confidence | Suggested fix |
| --- | --- | --- | --- | --- |
| Socket join lacks membership check | [socket.ts](../server/src/realtime/socket.ts#L39-L41) | Unauthorized room events | High | Call membership guard before join |
| Redis `keys` can block at scale | [presence.ts](../server/src/realtime/presence.ts#L14-L16) | Latency spike | High | Use scan or per-user set |
| Demo auth trusts handshake | [socket.ts](../server/src/realtime/socket.ts#L26-L32) | Spoofing | High | Verify JWT/session |

## Verification Notes

Inspected on 2026-07-04: message service, socket lifecycle, Redis presence, Prisma schema, React app. Commands were limited to line-numbered reads; no install/build/test was run. Security risks are based on scaffold code and should be validated before productionizing.
