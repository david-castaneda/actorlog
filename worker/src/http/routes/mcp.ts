import { createMcpHandler } from "agents/mcp/server";
import { createMcpServer } from "../../mcp/server";
import type { RouteContext } from "../router";

export function mcp(ctx: RouteContext): Promise<Response> {
    const handler = createMcpHandler(() => createMcpServer(ctx.stub));
    return handler.fetch(ctx.request);
}
