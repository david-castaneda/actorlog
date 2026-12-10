import { isSafeId, parseNewPost } from "../../domain/validate";
import { badRequest, created, notFound, success } from "../response";
import type { RouteContext } from "../router";

export async function listPosts(ctx: RouteContext): Promise<Response> {
    const threadId = Number(ctx.params.id);
    if (!isSafeId(threadId)) {
        return badRequest("thread id must be a positive integer");
    }

    const posts = await ctx.stub.listPosts(threadId);
    if (!posts) {
        return notFound("thread not found");
    }
    return success({ posts });
}

export async function createPost(ctx: RouteContext): Promise<Response> {
    let data: unknown;
    try {
        data = await ctx.request.json();
    } catch {
        return badRequest("body must be valid JSON");
    }

    const parsed = parseNewPost(data);
    if (typeof parsed === "string") {
        return badRequest(parsed);
    }

    const result = await ctx.stub.createPost(parsed);
    if (!result.threadExists) {
        return notFound("thread not found");
    }
    return created({ id: result.id });
}
