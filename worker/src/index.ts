import { DurableObject } from "cloudflare:workers";
import addModule from "../../build/wasm/add.wasm";

// C++ exports
interface CoreExports {
    add(a: number, b: number): number;
    _initialize(): void;
}

const instance = new WebAssembly.Instance(addModule);
const wasm = instance.exports as unknown as CoreExports;
wasm._initialize();

type Post = {
    id: number,
    channel: string,
    thread_id: number,
    author: string,
    body: string,
    created_at: number
}

type NewPost = Omit<Post, "id" | "created_at">

export class WorkspaceActor extends DurableObject<Env> {
    constructor(ctx: DurableObjectState, env: Env) {
        super(ctx, env);
        this.ctx.storage.sql.exec(`
            CREATE TABLE IF NOT EXISTS posts (
                id         INTEGER PRIMARY KEY AUTOINCREMENT,
                channel    TEXT    NOT NULL,
                thread_id  INTEGER NOT NULL,
                author     TEXT    NOT NULL,
                body       TEXT    NOT NULL,
                created_at INTEGER NOT NULL
            )
        `);
    }


    addPost(input: NewPost): { id: number } {
        return this.ctx.storage.sql.exec<{ id: number }>(
            `INSERT INTO posts (channel, thread_id, author, body, created_at)
             VALUES (?, ?, ?, ?, ?)
             RETURNING id`,
            input.channel,
            input.thread_id,
            input.author,
            input.body,
            Date.now(),
        ).one();
    }

    listPosts(): Post[] {
        return this.ctx.storage.sql.exec<Post>(
            `SELECT * FROM posts ORDER BY id desc LIMIT 50;`
        ).toArray();
    }
}

// Validates an untrusted request body. Returns a clean NewPost, or an error message.
function parseNewPost(data: unknown): NewPost | string {
    if (typeof data !== "object" || data === null || Array.isArray(data)) {
        return "body must be a JSON object";
    }
    const d = data as Record<string, unknown>;

    if (typeof d.channel !== "string" || d.channel.trim() === "") {
        return "channel must be a non-empty string";
    }
    if (typeof d.thread_id !== "number" || !Number.isInteger(d.thread_id)) {
        return "thread_id must be an integer";
    }
    if (typeof d.author !== "string" || d.author.trim() === "") {
        return "author must be a non-empty string";
    }
    if (typeof d.body !== "string" || d.body.trim() === "") {
        return "body must be a non-empty string";
    }

    return {
        channel: d.channel,
        thread_id: d.thread_id,
        author: d.author,
        body: d.body,
    };
}

export default {
    async fetch(request: Request, env: Env, ctx: ExecutionContext) {
        const url = new URL(request.url)

        // /posts
        if (request.method === "POST" && url.pathname === "/posts") {
            const workspace = url.searchParams.get("workspace");
            if (!workspace) {
                return Response.json({ "message": "missing required arg `workspace`" }, { status: 400 })
            }

            let data: unknown;
            try {
                data = await request.json();
            } catch {
                return Response.json({ message: "body must be valid JSON" }, { status: 400 });
            }

            const parsed = parseNewPost(data);
            if (typeof parsed === "string") {
                return Response.json({ message: parsed }, { status: 400 });
            }

            const stub = env.WORKSPACE_ACTOR.getByName(workspace);
            const result = await stub.addPost(parsed);

            return Response.json(result, { status: 201 });
        }

        if (request.method === "GET" && url.pathname === "/posts") {
            const workspace = url.searchParams.get("workspace");
            if (!workspace) {
                return Response.json({ "message": "missing required arg `workspace`" }, { status: 400 })
            }
            const stub = env.WORKSPACE_ACTOR.getByName(workspace);
            const result = await stub.listPosts();
            return Response.json({ "posts": result });
        }

        console.log(`Error: Route not found: ${url.pathname}`)
        return Response.json({ "message": "Route Not Found" }, { status: 404 });
    },
};