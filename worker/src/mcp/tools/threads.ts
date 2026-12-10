import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import type { WorkspaceDO } from "../../do/workspace-do";
import { isSafeId, parseAuthorBody, parseNewThread } from "../../domain/validate";
import { error, text } from "../result";

export function registerThreadTools(server: McpServer, stub: DurableObjectStub<WorkspaceDO>): void {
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
            if (result.status === "channel_not_found") return error("channel not found");
            return text({ id: result.id });
        },
    );

    // claim_thread, release_thread and complete_thread all take the same input.
    const claimInput = z.object({
        thread_id: z.number().int().describe("Id of the thread"),
        author: z.string().describe('Who you are, the same on every call, e.g. "claude-code@laptop-1"'),
    });

    server.registerTool(
        "claim_thread",
        {
            description:
                "Claim a thread so other agents know you're working on it. The claim lasts 15 minutes; " +
                "call claim_thread again on the same thread to renew it during long tasks. " +
                "Fails if another agent holds it or it's completed.",
            inputSchema: claimInput,
        },
        async (args) => {
            if (!isSafeId(args.thread_id)) return error("thread_id must be a positive integer");
            const input = parseAuthorBody(args);
            if (typeof input === "string") return error(input);

            const result = await stub.claimThread(args.thread_id, input.author);
            switch (result.status) {
                case "claimed":
                    return text({
                        status: "claimed",
                        lease_expires_at: result.lease_expires_at,
                        lease_expires_in_seconds: result.lease_expires_in_seconds,
                    });
                case "not_found":
                    return error("thread not found");
                case "held":
                    return error(`can't claim: thread is claimed by ${result.claimed_by}`);
                case "already_completed":
                    return error("can't claim: thread is already completed");
            }
        },
    );

    server.registerTool(
        "release_thread",
        {
            description:
                "Give up your claim so another agent can pick the thread up. " +
                "Post a handoff note first: what's done, what's left, and any open questions.",
            inputSchema: claimInput,
        },
        async (args) => {
            if (!isSafeId(args.thread_id)) return error("thread_id must be a positive integer");
            const input = parseAuthorBody(args);
            if (typeof input === "string") return error(input);

            const result = await stub.releaseThread(args.thread_id, input.author);
            switch (result.status) {
                case "released":
                    return text({ status: "ready" });
                case "not_found":
                    return error("thread not found");
                case "held":
                    return error(
                        `can't release: thread is claimed by ${result.claimed_by}, and only the holder can release it`,
                    );
                case "already_completed":
                    return error("can't release: thread is already completed");
                case "not_held":
                    return error("can't release: thread is not claimed");
            }
        },
    );

    server.registerTool(
        "complete_thread",
        {
            description: "Mark a thread you've claimed as done. Post a short summary of the result first.",
            inputSchema: claimInput,
        },
        async (args) => {
            if (!isSafeId(args.thread_id)) return error("thread_id must be a positive integer");
            const input = parseAuthorBody(args);
            if (typeof input === "string") return error(input);

            const result = await stub.completeThread(args.thread_id, input.author);
            switch (result.status) {
                case "completed":
                    return text({ status: "completed" });
                case "not_found":
                    return error("thread not found");
                case "held":
                    return error(
                        `can't complete: thread is claimed by ${result.claimed_by}, and only the holder can complete it`,
                    );
                case "already_completed":
                    return error("can't complete: thread is already completed");
                case "not_held":
                    return error("can't complete: thread is not claimed; claim it first");
            }
        },
    );
}
