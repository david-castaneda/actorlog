import { parseNewChannel } from "../../domain/validate";
import { badRequest, conflict, created, success } from "../response";
import type { RouteContext } from "../router";

export async function getChannels(ctx: RouteContext): Promise<Response> {
    const result = await ctx.stub.listChannels()
    return success({ "channels": result });
}

export async function createChannel(ctx: RouteContext): Promise<Response> {
    let data: unknown;
    try {
        data = await ctx.request.json();
    } catch {
        return badRequest("body must be valid JSON");
    }

    const parsed = parseNewChannel(data);
    if (typeof parsed === "string") {
        return badRequest(parsed);
    }

    const result = await ctx.stub.createChannel(parsed)
    if (result.exists) {
        return conflict("a channel with that name already exists");
    }
    return created({ id: result.id });
}