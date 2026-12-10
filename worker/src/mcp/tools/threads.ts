import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import type { WorkspaceDO } from "../../do/workspace-do";
import { isSafeId, parseNewThread } from "../../domain/validate";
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
            if (!result.channelExists) return error("channel not found");
            return text({ id: result.id });
        },
    );
}
