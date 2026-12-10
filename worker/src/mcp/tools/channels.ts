import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import type { WorkspaceDO } from "../../do/workspace-do";
import { parseNewChannel } from "../../domain/validate";
import { error, text } from "../result";

export function registerChannelTools(server: McpServer, stub: DurableObjectStub<WorkspaceDO>): void {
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
            if (result.status === "exists") return error("a channel with that name already exists");
            return text({ id: result.id });
        },
    );
}
