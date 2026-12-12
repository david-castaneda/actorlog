import { isSafeId, parseAuthorBody, parseNewChannel } from "../../domain/validate";
import { readJson } from "../request";
import { badRequest, conflict, created, notFound, success } from "../response";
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

export async function claimNext(ctx: RouteContext): Promise<Response> {
    const channelId = Number(ctx.params.id);
    if (!isSafeId(channelId)) {
        return badRequest("channel id must be a positive integer");
    }
    const parsed = parseAuthorBody(await readJson(ctx.request));
    if (typeof parsed === "string") {
        return badRequest(parsed);
    }

    const result = await ctx.stub.claimNext(channelId, parsed.author);
    switch (result.status) {
        case "claimed":
            return success({
                status: "claimed",
                title: result.title,
                thread_id: result.thread_id,
                lease_expires_at: result.lease_expires_at,
                lease_expires_in_seconds: result.lease_expires_in_seconds,
            });
        case "nothing_ready":
            return success({ status: "nothing_ready" });
        case "channel_not_found":
            return notFound("can't claim: channel not found");
    }
}
