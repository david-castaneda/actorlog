import addModule from "../../build/wasm/add.wasm";
import { serverError } from "./http/response";
import { handleRequest } from "./http/router";

// C++ exports
interface CoreExports {
    add(a: number, b: number): number;
    _initialize(): void;
}

const instance = new WebAssembly.Instance(addModule);
const wasm = instance.exports as unknown as CoreExports;
wasm._initialize();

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