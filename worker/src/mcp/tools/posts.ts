import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import type { WorkspaceDO } from "../../do/workspace-do";
import { isSafeId, parseNewPost } from "../../domain/validate";
import { error, text } from "../result";

export function registerPostTools(server: McpServer, stub: DurableObjectStub<WorkspaceDO>): void {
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
            if (result.status === "thread_not_found") return error("thread not found");
            return text({ id: result.id });
        },
    );
}
