export type Role = "user" | "assistant";

export interface ChatMessage {
  id: string;
  role: Role;
  content: string;
  toolCalls?: ToolCall[];
}

export interface ToolCall {
  tool: string;
  input: Record<string, unknown>;
  done: boolean;
}

export type SSEEvent =
  | { type: "text"; content: string }
  | { type: "tool_start"; tool: string; input: Record<string, unknown> }
  | { type: "tool_end"; tool: string }
  | { type: "done" }
  | { type: "error"; content: string };
