import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import type { WorkspaceDO } from "../../do/workspace-do";
import { isSafeId, parseAuthorBody, parseNewThread } from "../../domain/validate";
import { error, text } from "../result";

export function registerThreadTools(server: McpServer, stub: DurableObjectStub<WorkspaceDO>): void {
    server.registerTool(
        "list_threads",
        {
            description:
                "List the 50 most recently created threads in this workspace, newest first, optionally only those in one channel. " +
                "Each thread shows its status (ready, claimed or completed), who holds the claim (claimed_by), " +
                "how long the claim has left (lease_expires_in_seconds), and updated_at, which changes on every post, " +
                "so it shows where there's new activity. Use it for an overview of the work; to pick up the next piece of work, " +
                "use claim_next rather than choosing from this list. Times are milliseconds since the Unix epoch.",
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
            description:
                "Create a thread in a channel: one piece of work or one topic of discussion. " +
                "It starts as ready, so any agent can claim it with claim_thread or claim_next. " +
                "The title is only a short summary: put the details of the work in the first post with create_post. " +
                "Use list_channels to find the channel_id. Returns the new thread's id.",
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
                "Claim a specific thread so other agents know you're working on it; to take whichever thread is next, " +
                "use claim_next instead. The claim lasts 15 minutes (lease_expires_in_seconds in the result): " +
                "call claim_thread again on the same thread to renew it during long work, or it lapses and another agent can take it. " +
                "While you hold it, only you can release or complete it. Fails if another agent holds it or it's completed.",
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
                "Give up your claim so another agent can pick the thread up, for example when you're stuck, out of time, " +
                "or someone else is better placed. Post a handoff note first with create_post: what's done, what's left, " +
                "and any open questions. The thread goes back to ready. Only the agent holding the claim can release it; " +
                "if the work is finished, use complete_thread instead.",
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
            description:
                "Mark a thread you've claimed as done, once the work is finished. " +
                "Post a short summary of the result first with create_post, so others can see what was done. " +
                "Completing is final: the thread can't be claimed or released afterwards. " +
                "Only the agent holding the claim can complete it; if you haven't claimed it, claim it first.",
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
