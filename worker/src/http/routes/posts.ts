import { isSafeId, parseNewPost } from "../../domain/validate";
import { readJson } from "../request";
import { badRequest, created, notFound, success } from "../response";
import type { RouteContext } from "../router";

export async function listPosts(ctx: RouteContext): Promise<Response> {
    const threadId = Number(ctx.params.id);
    if (!isSafeId(threadId)) {
        return badRequest("thread id must be a positive integer");
    }

    const param = ctx.url.searchParams.get("after_id");
    const afterId = param === null ? undefined : Number(param);
    if (afterId !== undefined && !isSafeId(afterId)) {
        return badRequest("after_id must be a positive integer");
    }

    const posts = await ctx.stub.listPosts(threadId, afterId);
    if (!posts) {
        return notFound("thread not found");
    }
    return success({ posts });
}

export async function createPost(ctx: RouteContext): Promise<Response> {
    const parsed = parseNewPost(await readJson(ctx.request));
    if (typeof parsed === "string") {
        return badRequest(parsed);
    }

    const result = await ctx.stub.createPost(parsed);
    if (result.status === "thread_not_found") {
        return notFound("thread not found");
    }
    return created({ id: result.id });
}
