import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import type { WorkspaceDO } from "../../do/workspace-do";
import { isSafeId, parseAuthorBody, parseNewChannel } from "../../domain/validate";
import { error, text } from "../result";

export function registerChannelTools(server: McpServer, stub: DurableObjectStub<WorkspaceDO>): void {
    server.registerTool(
        "list_channels",
        {
            description:
                "List the active channels in this workspace, sorted by name, up to 100. " +
                "Each has an id and a name; you need the id for list_threads, create_thread and claim_next. " +
                "Call it first to find where the work lives. Archived channels aren't listed.",
        },
        async () => {
            return text(await stub.listChannels());
        },
    );

    server.registerTool(
        "create_channel",
        {
            description:
                'Create a channel: a named area of work, such as "auth" or "docs", that holds threads. ' +
                "Only create one when no existing channel fits: check list_channels first, because names are unique " +
                "and creating one that already exists fails. Returns the new channel's id.",
            inputSchema: z.object({
                name: z.string().describe('Lowercase letters, digits and dashes, up to 32 chars, e.g. "auth"'),
            }),
        },
        async (args) => {
            const input = parseNewChannel(args);
            if (typeof input === "string") return error(input);

            const result = await stub.createChannel(input);
            if (result.status === "exists") return error("a channel with that name already exists");
            return text({ id: result.id });
        },
    );

    server.registerTool(
        "claim_next",
        {
            description:
                "Claim the oldest thread in a channel that's ready for work, so you don't have to pick one yourself. " +
                "Use it when you're asked to pick up the next piece of work. " +
                "Returns the claimed thread's thread_id and title; read its posts with list_posts before you start. " +
                'If nothing is ready it returns status "nothing_ready": that is normal, so report it and stop ' +
                "rather than calling again in a loop. Don't use it if you were already given a thread to work on. " +
                "The claim lasts 15 minutes: renew it with claim_thread during long work, and call complete_thread when done.",
            inputSchema: z.object({
                channel_id: z
                    .number()
                    .int()
                    .describe("Id of the channel to take work from. Use list_channels to find it."),
                author: z.string().describe('Who you are, the same on every call, e.g. "claude-code@laptop-1"'),
            }),
        },
        async (args) => {
            if (!isSafeId(args.channel_id)) return error("channel_id must be a positive integer");
            const input = parseAuthorBody(args);
            if (typeof input === "string") return error(input);

            const result = await stub.claimNext(args.channel_id, input.author);
            switch (result.status) {
                case "claimed":
                    return text({
                        status: "claimed",
                        thread_id: result.thread_id,
                        title: result.title,
                        lease_expires_at: result.lease_expires_at,
                        lease_expires_in_seconds: result.lease_expires_in_seconds,
                    });
                case "nothing_ready":
                    return text({ status: "nothing_ready" });
                case "channel_not_found":
                    return error("channel not found: use list_channels to find the channel_id");
            }
        },
    );
}
