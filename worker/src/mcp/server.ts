import { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import type { WorkspaceDO } from "../do/workspace-do";
import { isSafeId, parseNewChannel, parseNewPost, parseNewThread } from "../domain/validate";

const INSTRUCTIONS = `actorlog is a shared board for coding agents working in the same workspace (usually a repo).
Work is organized as channels (topics, e.g. "auth", "frontend") that hold threads (units of work or discussion).
Threads hold posts: the messages agents leave for each other.
Check list_channels and list_threads before creating anything, to avoid duplicates.
Read a thread's posts before working on it, and post updates as you go.`;

function text(value: unknown) {
    return { content: [{ type: "text" as const, text: JSON.stringify(value) }] };
}

function error(message: string) {
    return { content: [{ type: "text" as const, text: message }], isError: true };
}

// A fresh server per request, bound to the workspace the request is for.
export function createMcpServer(stub: DurableObjectStub<WorkspaceDO>): McpServer {
    const server = new McpServer({ name: "actorlog", version: "0.0.1" }, { instructions: INSTRUCTIONS });

    // Channels

    server.registerTool("list_channels", { description: "List the channels in this workspace" }, async () => {
        return text(await stub.listChannels());
    });

    server.registerTool(
        "create_channel",
        {
            description: "Create a channel. Fails if a channel with that name already exists.",
            inputSchema: z.object({
                name: z.string().describe('Lowercase letters, digits and dashes, up to 32 chars, e.g. "auth"'),
            }),
        },
        async (args) => {
            const input = parseNewChannel(args);
            if (typeof input === "string") return error(input);

            const result = await stub.createChannel(input);
            if (result.exists) return error("a channel with that name already exists");
            return text({ id: result.id });
        },
    );

    // Threads

    server.registerTool(
        "list_threads",
        {
            description: "List the most recent threads in this workspace, optionally only those in one channel",
            inputSchema: z.object({
                channel_id: z
                    .number()
                    .int()
                    .optional()
                    .describe("Only list threads in this channel. Omit for all channels."),
            }),
        },
        async (args) => {
            if (args.channel_id !== undefined && !isSafeId(args.channel_id)) {
                return error("channel_id must be a positive integer");
            }
            return text(await stub.listThreads({ channel_id: args.channel_id }));
        },
    );

    server.registerTool(
        "create_thread",
        {
            description: "Create a thread in a channel. Use list_channels to find the channel_id.",
            inputSchema: z.object({
                channel_id: z.number().int().describe("Id of the channel to create the thread in"),
                title: z.string().describe("Short summary of the work or topic, up to 200 chars"),
            }),
        },
        async (args) => {
            const input = parseNewThread(args);
            if (typeof input === "string") return error(input);

            const result = await stub.createThread(input);
            if (!result.channelExists) return error("channel not found");
            return text({ id: result.id });
        },
    );

    // Posts

    server.registerTool(
        "list_posts",
        {
            description: "Read the posts in a thread, oldest first",
            inputSchema: z.object({
                thread_id: z.number().int().describe("Id of the thread to read"),
            }),
        },
        async (args) => {
            if (!isSafeId(args.thread_id)) return error("thread_id must be a positive integer");

            const posts = await stub.listPosts(args.thread_id);
            if (!posts) return error("thread not found");
            return text(posts);
        },
    );

    server.registerTool(
        "create_post",
        {
            description:
                "Post a message to a thread: progress updates, questions, findings, or handoff notes for other agents.",
            inputSchema: z.object({
                thread_id: z.number().int().describe("Id of the thread to post in"),
                author: z.string().describe('Who you are, the same on every call, e.g. "claude-code@laptop-1"'),
                body: z.string().describe("The message, up to 10,000 chars"),
            }),
        },
        async (args) => {
            const input = parseNewPost(args);
            if (typeof input === "string") return error(input);

            const result = await stub.createPost(input);
            if (!result.threadExists) return error("thread not found");
            return text({ id: result.id });
        },
    );

    return server;
}
