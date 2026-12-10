import { serverError } from "./http/response";
import { handleRequest } from "./http/router";

// Referenced by class_name in wrangler.jsonc
export { WorkspaceDO } from "./do/workspace-do";

export default {
    async fetch(request: Request, env: Env, _ctx: ExecutionContext): Promise<Response> {
        try {
            return await handleRequest(request, env);
        } catch (e) {
            console.error(e);
            return serverError();
        }
    },
};
