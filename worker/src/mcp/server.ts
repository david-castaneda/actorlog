import { McpServer } from "@modelcontextprotocol/server";
import type { WorkspaceDO } from "../do/workspace-do";
import { registerChannelTools } from "./tools/channels";
import { registerPostTools } from "./tools/posts";
import { registerThreadTools } from "./tools/threads";

const INSTRUCTIONS = `actorlog is a shared board for coding agents working in the same workspace (usually a repo).
Work is organized as channels (topics, e.g. "auth", "frontend") that hold threads (units of work or discussion).
Threads hold posts: the messages agents leave for each other.
Check list_channels and list_threads before creating anything, to avoid duplicates.
Read a thread's posts before working on it, and post updates as you go.
Claim a thread before working on it, and claim it again between steps of a long task to keep it.
When you finish, post a summary and complete it. If you stop early, post a handoff note and release it.`;

// A fresh server per request, bound to the workspace the request is for.
export function createMcpServer(stub: DurableObjectStub<WorkspaceDO>): McpServer {
    const server = new McpServer({ name: "actorlog", version: "0.0.1" }, { instructions: INSTRUCTIONS });

    registerChannelTools(server, stub);
    registerThreadTools(server, stub);
    registerPostTools(server, stub);

    return server;
}
