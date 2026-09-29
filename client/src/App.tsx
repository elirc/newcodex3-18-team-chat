import { useMemo, useState } from "react";

type Message = {
  id: string;
  sender: string;
  body: string;
  optimistic?: boolean;
};

const initialMessages: Message[] = [
  { id: "m1", sender: "Maya", body: "Morning. I posted the rollout notes." },
  { id: "m2", sender: "Leo", body: "Reading now. The migration plan looks solid." }
];

export default function App() {
  const [messages, setMessages] = useState(initialMessages);
  const [draft, setDraft] = useState("");
  const [typingUsers, setTypingUsers] = useState(["Nina"]);
  const unreadCount = useMemo(() => messages.filter((message) => message.sender !== "Maya").length, [messages]);

  function sendMessage() {
    if (!draft.trim()) return;
    const nonce = crypto.randomUUID();
    setMessages((current) => [...current, { id: nonce, sender: "Maya", body: draft, optimistic: true }]);
    setDraft("");

    window.setTimeout(() => {
      setMessages((current) => current.map((message) => (message.id === nonce ? { ...message, id: `server-${nonce}`, optimistic: false } : message)));
    }, 700);
  }

  return (
    <main className="chat-shell">
      <aside>
        <h1>Team Chat</h1>
        <button className="channel active"># product <span>{unreadCount}</span></button>
        <button className="channel"># engineering</button>
        <button className="channel">Maya and Leo</button>
      </aside>

      <section className="conversation">
        <header>
          <h2># product</h2>
          <button>Load older</button>
        </header>

        <div className="messages">
          {messages.map((message) => (
            <article className={message.optimistic ? "message pending" : "message"} key={message.id}>
              <strong>{message.sender}</strong>
              <p>{message.body}</p>
            </article>
          ))}
        </div>

        <footer>
          <div className="typing">{typingUsers.join(", ")} typing</div>
          <div className="composer">
            <input value={draft} onChange={(event) => { setDraft(event.target.value); setTypingUsers(["Maya"]); }} placeholder="Message #product" />
            <button onClick={sendMessage}>Send</button>
          </div>
        </footer>
      </section>
    </main>
  );
}
