import { parseNewPost } from "../../domain/validate";
import { badRequest, created, success } from "../response";
import type { RouteContext } from "../router";

export async function getPosts(ctx: RouteContext): Promise<Response> {
    const result = await ctx.stub.listPosts();
    return success({ "posts": result });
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

    const result = await ctx.stub.addPost(parsed);
    return created(result);
}
