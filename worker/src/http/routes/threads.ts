import { isSafeId, parseNewThread } from "../../domain/validate";
import { badRequest, created, notFound, success } from "../response";
import type { RouteContext } from "../router";

export async function listThreads(ctx: RouteContext): Promise<Response> {
    const param = ctx.url.searchParams.get("channel_id");
    const channelId = param === null ? undefined : Number(param);
    if (channelId !== undefined && !isSafeId(channelId)) {
        return badRequest("channel_id must be a positive integer");
    }

    const result = await ctx.stub.listThreads({ channel_id: channelId });
    return success({ "threads": result });
}

export async function getThread(ctx: RouteContext): Promise<Response> {
    const id = Number(ctx.params.id);
    if (!Number.isSafeInteger(id) || id <= 0) {
        return badRequest("thread id must be a positive integer");
    }

    const thread = await ctx.stub.getThread(id);
    if (!thread) {
        return notFound("thread not found");
    }
    return success({ thread });
}

export async function createThread(ctx: RouteContext): Promise<Response> {
    let data: unknown;
    try {
        data = await ctx.request.json();
    } catch {
        return badRequest("body must be valid JSON");
    }

    const parsed = parseNewThread(data);
    if (typeof parsed === "string") {
        return badRequest(parsed);
    }

    const result = await ctx.stub.createThread(parsed);
    if (!result.channelExists) {
        return notFound("channel not found");
    }
    return created({ id: result.id });
}