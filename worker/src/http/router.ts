import { WorkspaceDO } from "../do/workspace-do";
import { normalizeWorkspaceName, WORKSPACE_NAME_ERROR } from "../domain/validate";
import { badRequest, methodNotAllowed, notFound } from "./response";
import { createChannel, getChannels } from "./routes/channels";
import { createPost, getPosts } from "./routes/posts";

export type RouteContext = { request: Request; url: URL; stub: DurableObjectStub<WorkspaceDO> }
type Handler = (ctx: RouteContext) => Promise<Response>

const routes: Record<string, Partial<Record<string, Handler>>> = {
    "/channels": { GET: getChannels, POST: createChannel },
    "/posts": { GET: getPosts, POST: createPost },
}

export async function handleRequest(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url)
    const methods = routes[url.pathname];
    if (!methods) {
        return notFound("Route not found")
    }

    const handler = methods[request.method];
    if (!handler) {
        return methodNotAllowed()
    }

    const workspace = normalizeWorkspaceName(url.searchParams.get("workspace"));
    if (workspace === null) {
        return badRequest(WORKSPACE_NAME_ERROR);
    }

    // TODO: AUTH HERE???

    const stub = env.WORKSPACE_DO.getByName(workspace);

    const response = await handler({ request, url, stub });
    return response;
}