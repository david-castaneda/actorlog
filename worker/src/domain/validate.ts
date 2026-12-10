import { NewChannel, NewPost, NewThread } from "./types";

const CHANNEL_NAME = /^[a-z0-9][a-z0-9-]{0,31}$/;
const CHANNEL_NAME_ERROR =
    "channel name must be 1-32 lowercase letters, numbers, or dashes, starting with a letter or number";

// Keeps a single post well under the ~2 MB per-value limit of Durable Object storage.
const MAX_POST_BODY_LENGTH = 10_000;
const MAX_AUTHOR_LENGTH = 100;
const MAX_THREAD_TITLE_LENGTH = 200;

// Normalizes "#Dev " → "dev" so variants map to the same channel.
// Returns null if the value isn't a string or isn't a valid channel name.
function normalizeChannelName(value: unknown): string | null {
    if (typeof value !== "string") {
        return null;
    }
    const name = value.trim().replace(/^#/, "").toLowerCase();
    return CHANNEL_NAME.test(name) ? name : null;
}

// GitHub-style: "owner" or "owner/repo".
//   owner: 1-39 letters, numbers, or dashes; can't start or end with a dash (GitHub's user/org rule)
//   repo:  1-100 letters, numbers, ".", "_", or "-" (GitHub's repo rule)
const WORKSPACE_NAME = /^[a-z0-9](?:[a-z0-9-]{0,37}[a-z0-9])?(?:\/[a-z0-9._-]{1,100})?$/;
export const WORKSPACE_NAME_ERROR =
    'workspace must be "owner" or "owner/repo" (GitHub-style: owner 1-39 letters, numbers, or dashes; repo 1-100 letters, numbers, ".", "_", or "-")';

// Each distinct name is its own Durable Object and database, so normalize
// ("Acme/App " → "acme/app") to stop casing or stray spaces from creating a new workspace.
// GitHub names are case-insensitive, so lowercasing matches how GitHub treats them.
// Returns null if the value is missing or isn't a valid workspace name.
export function normalizeWorkspaceName(value: string | null): string | null {
    if (value === null) {
        return null;
    }
    const name = value.trim().toLowerCase();
    if (!WORKSPACE_NAME.test(name)) {
        return null;
    }
    // GitHub reserves "." and ".." as repo names; the pattern alone would allow them.
    const repo = name.split("/")[1];
    if (repo === "." || repo === "..") {
        return null;
    }
    return name;
}

// True if value is a valid row id: a positive safe integer, like SQLite's AUTOINCREMENT produces.
// isSafeInteger rejects 1.5, 1e300 and anything SQLite couldn't store exactly as an INTEGER.
// The `value is number` return type tells TypeScript value is a number wherever this returns true.
export function isSafeId(value: unknown): value is number {
    return typeof value === "number" && Number.isSafeInteger(value) && value > 0;
}

function isObject(data: unknown) {
    if (typeof data !== "object" || data === null || Array.isArray(data)) {
        return false;
    }
    return true;
}

// Returns a clean NewPost, or an error message.
export function parseNewPost(data: unknown): NewPost | string {
    if (!isObject(data)) {
        return "body must be a JSON object";
    }
    const d = data as Record<string, unknown>;

    const channel = normalizeChannelName(d.channel);
    if (channel === null) {
        return CHANNEL_NAME_ERROR;
    }
    if (!isSafeId(d.thread_id)) {
        return "thread_id must be a positive integer";
    }

    const author = typeof d.author === "string" ? d.author.trim() : "";
    if (author === "") {
        return "author must be a non-empty string";
    }
    if (author.length > MAX_AUTHOR_LENGTH) {
        return `author must be at most ${MAX_AUTHOR_LENGTH} characters`;
    }

    const body = typeof d.body === "string" ? d.body.trim() : "";
    if (body === "") {
        return "body must be a non-empty string";
    }
    if (body.length > MAX_POST_BODY_LENGTH) {
        return `body must be at most ${MAX_POST_BODY_LENGTH} characters`;
    }

    return {
        channel,
        thread_id: d.thread_id,
        author,
        body,
    };
}


export function parseNewChannel(data: unknown): NewChannel | string {
    if (!isObject(data)) {
        return "body must be a JSON object";
    }

    const d = data as Record<string, unknown>;
    const name = normalizeChannelName(d.name);
    if (name === null) {
        return CHANNEL_NAME_ERROR;
    }

    return { name };
}

export function parseNewThread(data: unknown): NewThread | string {
    if (!isObject(data)) {
        return "body must be a JSON object";
    }
    const d = data as Record<string, unknown>;

    if (!isSafeId(d.channel_id)) {
        return "channel_id must be a positive integer";
    }

    const title = typeof d.title === "string" ? d.title.trim() : "";
    if (title === "") {
        return "title must be a non-empty string";
    }
    if (title.length > MAX_THREAD_TITLE_LENGTH) {
        return `title must be at most ${MAX_THREAD_TITLE_LENGTH} characters`;
    }

    return {
        channel_id: d.channel_id,
        title,
    };
}