import React, {
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { streamChat } from "./api";
import type { ChatMessage, ToolCall } from "./types";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function uid() {
  return Math.random().toString(36).slice(2);
}

const SUGGESTED_QUERIES = [
  "What phase 3 trials are recruiting for obesity?",
  "Show me completed trials for type 2 diabetes comparing semaglutide to placebo",
  "Find early-phase oncology trials sponsored by academic institutions",
];

function toolLabel(tool: string, input: Record<string, unknown>): string {
  if (tool === "search_clinical_trials") {
    const parts: string[] = [];
    if (input.condition) parts.push(`"${input.condition}"`);
    if (input.phase) parts.push(String(input.phase));
    if (input.status) parts.push(String(input.status));
    if (input.intervention) parts.push(`intervention: ${input.intervention}`);
    return `Searching ClinicalTrials.gov${parts.length ? " — " + parts.join(", ") : ""}`;
  }
  if (tool === "get_trial_details") {
    return `Looking up trial ${input.nct_id ?? ""}`;
  }
  return `Running ${tool}`;
}

// ---------------------------------------------------------------------------
// Sub-components
// ---------------------------------------------------------------------------

function ToolBadge({ call }: { call: ToolCall }) {
  return (
    <div
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 6,
        background: "var(--tool-bg)",
        border: "1px solid var(--tool-border)",
        borderRadius: 20,
        padding: "4px 12px",
        fontSize: 12,
        color: "var(--tool-text)",
        fontWeight: 500,
        marginBottom: 8,
      }}
    >
      {!call.done && (
        <span
          style={{
            width: 8,
            height: 8,
            borderRadius: "50%",
            background: "var(--accent)",
            animation: "pulse 1.2s infinite",
            flexShrink: 0,
          }}
        />
      )}
      {call.done && <span style={{ fontSize: 11 }}>✓</span>}
      {toolLabel(call.tool, call.input)}
    </div>
  );
}

function MessageBubble({ msg }: { msg: ChatMessage }) {
  const isUser = msg.role === "user";

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: isUser ? "flex-end" : "flex-start",
        marginBottom: 20,
      }}
    >
      {/* Tool call badges (assistant only) */}
      {!isUser && msg.toolCalls && msg.toolCalls.length > 0 && (
        <div style={{ marginBottom: 6, display: "flex", flexDirection: "column", gap: 4 }}>
          {msg.toolCalls.map((tc, i) => (
            <ToolBadge key={i} call={tc} />
          ))}
        </div>
      )}

      {/* Message bubble */}
      {(msg.content || isUser) && (
        <div
          style={{
            maxWidth: "75%",
            background: isUser ? "var(--user-bg)" : "var(--assistant-bg)",
            color: isUser ? "var(--user-text)" : "var(--text)",
            borderRadius: isUser
              ? "18px 18px 4px 18px"
              : "18px 18px 18px 4px",
            padding: "12px 16px",
            boxShadow: "var(--shadow-sm)",
            border: isUser ? "none" : "1px solid var(--border)",
            lineHeight: 1.6,
          }}
        >
          {isUser ? (
            <span style={{ whiteSpace: "pre-wrap" }}>{msg.content}</span>
          ) : (
            <div className="markdown-body">
              <ReactMarkdown remarkPlugins={[remarkGfm]}>
                {msg.content}
              </ReactMarkdown>
            </div>
          )}
        </div>
      )}

      {/* Cursor while streaming empty assistant message */}
      {!isUser && !msg.content && (!msg.toolCalls || msg.toolCalls.every((t) => t.done)) && (
        <div
          style={{
            width: 8,
            height: 20,
            background: "var(--accent)",
            borderRadius: 2,
            animation: "blink 1s infinite",
          }}
        />
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Main App
// ---------------------------------------------------------------------------

export default function App() {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [streaming, setStreaming] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // Auto-scroll on new content
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  // Auto-resize textarea
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = Math.min(el.scrollHeight, 160) + "px";
  }, [input]);

  const send = useCallback(
    async (text: string) => {
      const trimmed = text.trim();
      if (!trimmed || streaming) return;

      setInput("");

      const userMsg: ChatMessage = { id: uid(), role: "user", content: trimmed };
      const assistantId = uid();
      const assistantMsg: ChatMessage = {
        id: assistantId,
        role: "assistant",
        content: "",
        toolCalls: [],
      };

      setMessages((prev) => [...prev, userMsg, assistantMsg]);
      setStreaming(true);

      try {
        // Build history (exclude the pending assistant message)
        const history = [...messages, userMsg];

        for await (const event of streamChat(trimmed, history)) {
          if (event.type === "text") {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantId
                  ? { ...m, content: m.content + event.content }
                  : m
              )
            );
          } else if (event.type === "tool_start") {
            const newCall: ToolCall = {
              tool: event.tool,
              input: event.input,
              done: false,
            };
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantId
                  ? { ...m, toolCalls: [...(m.toolCalls ?? []), newCall] }
                  : m
              )
            );
          } else if (event.type === "tool_end") {
            setMessages((prev) =>
              prev.map((m) => {
                if (m.id !== assistantId) return m;
                const calls = (m.toolCalls ?? []).map((tc) =>
                  tc.tool === event.tool && !tc.done ? { ...tc, done: true } : tc
                );
                return { ...m, toolCalls: calls };
              })
            );
          } else if (event.type === "error") {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantId
                  ? {
                      ...m,
                      content:
                        m.content ||
                        `Sorry, something went wrong: ${event.content}`,
                    }
                  : m
              )
            );
          }
        }
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : "Unknown error";
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantId && !m.content
              ? { ...m, content: `Connection error: ${msg}` }
              : m
          )
        );
      } finally {
        setStreaming(false);
      }
    },
    [messages, streaming]
  );

  const handleKey = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      send(input);
    }
  };

  const isEmpty = messages.length === 0;

  return (
    <>
      <style>{`
        @keyframes pulse {
          0%, 100% { opacity: 1; }
          50% { opacity: 0.3; }
        }
        @keyframes blink {
          0%, 100% { opacity: 1; }
          50% { opacity: 0; }
        }
        .markdown-body p { margin-bottom: 8px; }
        .markdown-body p:last-child { margin-bottom: 0; }
        .markdown-body h2 { font-size: 16px; font-weight: 600; margin: 12px 0 6px; }
        .markdown-body h3 { font-size: 14px; font-weight: 600; margin: 10px 0 4px; }
        .markdown-body ul, .markdown-body ol { padding-left: 18px; margin-bottom: 8px; }
        .markdown-body li { margin-bottom: 2px; }
        .markdown-body code {
          background: #f3f4f6;
          padding: 1px 5px;
          border-radius: 4px;
          font-size: 12px;
          font-family: "SF Mono", "Fira Code", monospace;
          color: #111827;
        }
        .markdown-body a { color: var(--accent); text-decoration: none; }
        .markdown-body a:hover { text-decoration: underline; }
        .markdown-body strong { font-weight: 600; }
        .markdown-body hr { border: none; border-top: 1px solid var(--border); margin: 10px 0; }
        textarea:focus { outline: none; }
        textarea { font-family: inherit; }
      `}</style>

      <div
        style={{
          display: "flex",
          flexDirection: "column",
          height: "100vh",
          maxWidth: 860,
          margin: "0 auto",
        }}
      >
        {/* Header */}
        <header
          style={{
            display: "flex",
            alignItems: "center",
            gap: 10,
            padding: "14px 24px",
            borderBottom: "1px solid var(--border)",
            background: "var(--surface)",
            flexShrink: 0,
          }}
        >
          <div
            style={{
              width: 32,
              height: 32,
              borderRadius: 8,
              background: "var(--accent)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              color: "#fff",
              fontSize: 16,
              fontWeight: 700,
            }}
          >
            P
          </div>
          <div>
            <div style={{ fontWeight: 600, fontSize: 15 }}>Pharosyn</div>
            <div style={{ fontSize: 11, color: "var(--text-secondary)" }}>
              Clinical Trials Research Assistant
            </div>
          </div>
          <div
            style={{
              marginLeft: "auto",
              display: "flex",
              alignItems: "center",
              gap: 6,
              fontSize: 12,
              color: "var(--text-secondary)",
            }}
          >
            <span
              style={{
                width: 7,
                height: 7,
                borderRadius: "50%",
                background: "#22c55e",
                display: "inline-block",
              }}
            />
            ClinicalTrials.gov v2
          </div>
        </header>

        {/* Messages */}
        <main
          style={{
            flex: 1,
            overflowY: "auto",
            padding: "24px 24px 0",
          }}
        >
          {isEmpty ? (
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                justifyContent: "center",
                height: "100%",
                gap: 24,
                textAlign: "center",
              }}
            >
              <div>
                <h1 style={{ fontSize: 22, fontWeight: 600, marginBottom: 6 }}>
                  Clinical Trials Research
                </h1>
                <p style={{ color: "var(--text-secondary)", maxWidth: 440, lineHeight: 1.6 }}>
                  Search and explore real trial data from ClinicalTrials.gov.
                  Ask in plain English — I'll find the right trials for you.
                </p>
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 8, width: "100%", maxWidth: 500 }}>
                {SUGGESTED_QUERIES.map((q) => (
                  <button
                    key={q}
                    onClick={() => send(q)}
                    style={{
                      textAlign: "left",
                      padding: "10px 16px",
                      borderRadius: "var(--radius-sm)",
                      border: "1px solid var(--border)",
                      background: "var(--surface)",
                      cursor: "pointer",
                      fontSize: 13,
                      color: "var(--text)",
                      transition: "border-color 0.15s, box-shadow 0.15s",
                      boxShadow: "var(--shadow-sm)",
                    }}
                    onMouseEnter={(e) => {
                      (e.currentTarget as HTMLButtonElement).style.borderColor = "var(--accent)";
                    }}
                    onMouseLeave={(e) => {
                      (e.currentTarget as HTMLButtonElement).style.borderColor = "var(--border)";
                    }}
                  >
                    {q}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((msg) => <MessageBubble key={msg.id} msg={msg} />)
          )}
          <div ref={bottomRef} style={{ height: 24 }} />
        </main>

        {/* Input */}
        <div
          style={{
            padding: "16px 24px 24px",
            background: "var(--bg)",
            flexShrink: 0,
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "flex-end",
              gap: 10,
              background: "var(--surface)",
              border: "1px solid var(--border)",
              borderRadius: "var(--radius)",
              padding: "10px 12px",
              boxShadow: "var(--shadow-sm)",
            }}
          >
            <textarea
              ref={textareaRef}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKey}
              placeholder="Ask about clinical trials…"
              rows={1}
              disabled={streaming}
              style={{
                flex: 1,
                border: "none",
                background: "transparent",
                resize: "none",
                fontSize: 14,
                color: "var(--text)",
                lineHeight: 1.6,
                maxHeight: 160,
                overflow: "auto",
              }}
            />
            <button
              onClick={() => send(input)}
              disabled={streaming || !input.trim()}
              style={{
                flexShrink: 0,
                width: 36,
                height: 36,
                borderRadius: 8,
                border: "none",
                background:
                  streaming || !input.trim() ? "var(--border)" : "var(--accent)",
                color: "#fff",
                cursor: streaming || !input.trim() ? "default" : "pointer",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: 16,
                transition: "background 0.15s",
              }}
            >
              {streaming ? (
                <span
                  style={{
                    width: 14,
                    height: 14,
                    border: "2px solid rgba(255,255,255,0.3)",
                    borderTopColor: "#fff",
                    borderRadius: "50%",
                    display: "inline-block",
                    animation: "spin 0.7s linear infinite",
                  }}
                />
              ) : (
                "↑"
              )}
            </button>
          </div>
          <p
            style={{
              textAlign: "center",
              marginTop: 8,
              fontSize: 11,
              color: "var(--text-secondary)",
            }}
          >
            Powered by Claude · Data from ClinicalTrials.gov · Press Shift+Enter for new line
          </p>
        </div>
      </div>

      <style>{`
        @keyframes spin {
          to { transform: rotate(360deg); }
        }
      `}</style>
    </>
  );
}
