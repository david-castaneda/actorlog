import { parseNewChannel } from "../../domain/validate";
import { readJson } from "../request";
import { badRequest, conflict, created, success } from "../response";
import type { RouteContext } from "../router";

export async function listChannels(ctx: RouteContext): Promise<Response> {
    const result = await ctx.stub.listChannels();
    return success({ channels: result });
}

export async function createChannel(ctx: RouteContext): Promise<Response> {
    const parsed = parseNewChannel(await readJson(ctx.request));
    if (typeof parsed === "string") {
        return badRequest(parsed);
    }

    const result = await ctx.stub.createChannel(parsed);
    if (result.status === "exists") {
        return conflict("a channel with that name already exists");
    }
    return created({ id: result.id });
}
