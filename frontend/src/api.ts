import type { ChatMessage, SSEEvent } from "./types";

const API_BASE = "http://localhost:8000";

export async function* streamChat(
  message: string,
  history: ChatMessage[]
): AsyncGenerator<SSEEvent> {
  const historyPayload = history.map((m) => ({
    role: m.role,
    content: m.content,
  }));

  const response = await fetch(`${API_BASE}/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ message, history: historyPayload }),
  });

  if (!response.ok) {
    throw new Error(`Server error: ${response.status}`);
  }

  const reader = response.body!.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    buffer += decoder.decode(value, { stream: true });
    const parts = buffer.split("\n\n");
    buffer = parts.pop() ?? "";

    for (const part of parts) {
      const line = part.trim();
      if (!line.startsWith("data: ")) continue;
      try {
        const event: SSEEvent = JSON.parse(line.slice(6));
        yield event;
      } catch {
        // malformed chunk — skip
      }
    }
  }
}
