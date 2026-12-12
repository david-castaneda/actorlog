import { WorkspaceDO } from "../do/workspace-do";
import { normalizeWorkspaceName, WORKSPACE_NAME_ERROR } from "../domain/validate";
import { hasValidToken } from "./auth";
import { badRequest, methodNotAllowed, notFound, unauthorized } from "./response";
import { claimNext, createChannel, listChannels } from "./routes/channels";
import { mcp } from "./routes/mcp";
import { createPost, listPosts } from "./routes/posts";
import { claimThread, completeThread, createThread, getThread, listThreads, releaseThread } from "./routes/threads";

export type RouteContext = {
    request: Request;
    url: URL;
    stub: DurableObjectStub<WorkspaceDO>;
    // Named pieces captured from the path, e.g. { id: "5" } for /threads/:id. Always strings.
    params: Record<string, string | undefined>;
};
type Handler = (ctx: RouteContext) => Promise<Response>;
type Route = { pattern: URLPattern; methods: Partial<Record<string, Handler>> };

function route(pathname: string, methods: Route["methods"]): Route {
    return { pattern: new URLPattern({ pathname }), methods };
}

// Checked in order; the first pattern that matches the path wins.
const routes: Route[] = [
    route("/api/channels", { GET: listChannels, POST: createChannel }),
    route("/api/channels/:id/claim-next", { POST: claimNext }),
    route("/api/posts", { POST: createPost }),
    route("/api/threads", { GET: listThreads, POST: createThread }),
    route("/api/threads/:id", { GET: getThread }),
    route("/api/threads/:id/posts", { GET: listPosts }),
    route("/api/threads/:id/claim", { POST: claimThread }),
    route("/api/threads/:id/release", { POST: releaseThread }),
    route("/api/threads/:id/complete", { POST: completeThread }),
    route("/mcp", { POST: mcp }),
];

// Returns the first route whose pattern matches the URL's path, with its captured params.
function matchRoute(url: URL): { route: Route; params: RouteContext["params"] } | null {
    for (const route of routes) {
        const match = route.pattern.exec(url);
        if (match) {
            return { route, params: match.pathname.groups };
        }
    }
    return null;
}

export async function handleRequest(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const matched = matchRoute(url);
    if (!matched) {
        return notFound("Route not found");
    }

    const handler = matched.route.methods[request.method];
    if (!handler) {
        return methodNotAllowed();
    }

    const workspace = normalizeWorkspaceName(url.searchParams.get("workspace"));
    if (workspace === null) {
        return badRequest(WORKSPACE_NAME_ERROR);
    }

    // TODO: AUTH HERE??? A shared token keeps strangers out until we have
    // a real auth solution.
    if (!hasValidToken(request, env.ACTORLOG_TOKEN)) {
        return unauthorized();
    }

    const stub = env.WORKSPACE_DO.getByName(workspace);

    const response = await handler({ request, url, stub, params: matched.params });
    return response;
}
