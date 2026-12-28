const HTML_ENTITIES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => HTML_ENTITIES[char]);
}

/**
 * JSON for an inline <script>. Station names are user-submitted, so "<" must be
 * escaped or a name containing "</script>" could inject markup.
 */
export function toInlineJson(data: unknown): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}
