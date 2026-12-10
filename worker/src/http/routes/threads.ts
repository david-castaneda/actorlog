import { isSafeId, parseAuthorBody, parseNewThread } from "../../domain/validate";
import { readJson } from "../request";
import { badRequest, conflict, created, notFound, success } from "../response";
import type { RouteContext } from "../router";

export async function listThreads(ctx: RouteContext): Promise<Response> {
    const param = ctx.url.searchParams.get("channel_id");
    const channelId = param === null ? undefined : Number(param);
    if (channelId !== undefined && !isSafeId(channelId)) {
        return badRequest("channel_id must be a positive integer");
    }

    const result = await ctx.stub.listThreads({ channel_id: channelId });
    return success({ threads: result });
}

export async function getThread(ctx: RouteContext): Promise<Response> {
    const id = Number(ctx.params.id);
    if (!isSafeId(id)) {
        return badRequest("thread id must be a positive integer");
    }

    const thread = await ctx.stub.getThread(id);
    if (!thread) {
        return notFound("thread not found");
    }
    return success({ thread });
}

export async function createThread(ctx: RouteContext): Promise<Response> {
    const parsed = parseNewThread(await readJson(ctx.request));
    if (typeof parsed === "string") {
        return badRequest(parsed);
    }

    const result = await ctx.stub.createThread(parsed);
    if (result.status === "channel_not_found") {
        return notFound("channel not found");
    }
    return created({ id: result.id });
}

export async function claimThread(ctx: RouteContext): Promise<Response> {
    const id = Number(ctx.params.id);
    if (!isSafeId(id)) {
        return badRequest("thread id must be a positive integer");
    }
    const parsed = parseAuthorBody(await readJson(ctx.request));
    if (typeof parsed === "string") {
        return badRequest(parsed);
    }

    const result = await ctx.stub.claimThread(id, parsed.author);
    switch (result.status) {
        case "claimed":
            return success({
                status: "claimed",
                lease_expires_at: result.lease_expires_at,
                lease_expires_in_seconds: result.lease_expires_in_seconds,
            });
        case "not_found":
            return notFound("thread not found");
        case "held":
            return conflict(`can't claim: thread is claimed by ${result.claimed_by}`);
        case "already_completed":
            return conflict("can't claim: thread is already completed");
    }
}

export async function releaseThread(ctx: RouteContext): Promise<Response> {
    const id = Number(ctx.params.id);
    if (!isSafeId(id)) {
        return badRequest("thread id must be a positive integer");
    }
    const parsed = parseAuthorBody(await readJson(ctx.request));
    if (typeof parsed === "string") {
        return badRequest(parsed);
    }

    const result = await ctx.stub.releaseThread(id, parsed.author);
    switch (result.status) {
        case "released":
            return success({ status: "ready" });
        case "not_found":
            return notFound("thread not found");
        case "held":
            return conflict(
                `can't release: thread is claimed by ${result.claimed_by}, and only the holder can release it`,
            );
        case "already_completed":
            return conflict("can't release: thread is already completed");
        case "not_held":
            return conflict("can't release: thread is not claimed");
    }
}

export async function completeThread(ctx: RouteContext): Promise<Response> {
    const id = Number(ctx.params.id);
    if (!isSafeId(id)) {
        return badRequest("thread id must be a positive integer");
    }
    const parsed = parseAuthorBody(await readJson(ctx.request));
    if (typeof parsed === "string") {
        return badRequest(parsed);
    }

    const result = await ctx.stub.completeThread(id, parsed.author);
    switch (result.status) {
        case "completed":
            return success({ status: "completed" });
        case "not_found":
            return notFound("thread not found");
        case "held":
            return conflict(
                `can't complete: thread is claimed by ${result.claimed_by}, and only the holder can complete it`,
            );
        case "already_completed":
            return conflict("can't complete: thread is already completed");
        case "not_held":
            return conflict("can't complete: thread is not claimed; claim it first");
    }
}
