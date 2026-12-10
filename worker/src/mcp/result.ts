// Tool results. MCP returns content blocks rather than plain JSON.

export function text(value: unknown) {
    return { content: [{ type: "text" as const, text: JSON.stringify(value) }] };
}

// isError tells the agent the call failed, so it can read the message and retry.
export function error(message: string) {
    return { content: [{ type: "text" as const, text: message }], isError: true };
}
