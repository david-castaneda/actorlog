import { NewChannel, NewPost, NewThread } from "./types";

// GitHub-style: "owner" or "owner/repo".
//   owner: 1-39 letters, numbers, or dashes; can't start or end with a dash (GitHub's user/org rule)
//   repo:  1-100 letters, numbers, ".", "_", or "-" (GitHub's repo rule)
const WORKSPACE_NAME = /^[a-z0-9](?:[a-z0-9-]{0,37}[a-z0-9])?(?:\/[a-z0-9._-]{1,100})?$/;
export const WORKSPACE_NAME_ERROR =
    'workspace must be "owner" or "owner/repo" (GitHub-style: owner 1-39 letters, numbers, or dashes; repo 1-100 letters, numbers, ".", "_", or "-")';

const CHANNEL_NAME = /^[a-z0-9][a-z0-9-]{0,31}$/;
const CHANNEL_NAME_ERROR =
    "channel name must be 1-32 lowercase letters, numbers, or dashes, starting with a letter or number";

// Keeps a single post well under the ~2 MB per-value limit of Durable Object storage.
const MAX_POST_BODY_LENGTH = 10_000;
const MAX_AUTHOR_LENGTH = 100;
const MAX_THREAD_TITLE_LENGTH = 200;

// "system" is reserved for the posts the workspace writes itself (claimed, released, completed).
const SYSTEM_AUTHOR = "system";
const AUTHOR_ERROR = `author must be 1-${MAX_AUTHOR_LENGTH} characters and not "${SYSTEM_AUTHOR}"`;

// Returns the trimmed author, or null if it's missing, too long, or reserved.
function normalizeAuthor(value: unknown): string | null {
    if (typeof value !== "string") {
        return null;
    }
    const author = value.trim();
    if (author === "" || author.length > MAX_AUTHOR_LENGTH || author.toLowerCase() === SYSTEM_AUTHOR) {
        return null;
    }
    return author;
}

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

// Normalizes "#Dev " → "dev" so variants map to the same channel.
// Returns null if the value isn't a string or isn't a valid channel name.
function normalizeChannelName(value: unknown): string | null {
    if (typeof value !== "string") {
        return null;
    }
    const name = value.trim().replace(/^#/, "").toLowerCase();
    return CHANNEL_NAME.test(name) ? name : null;
}

// True if value is a valid row id: a positive safe integer, like SQLite's AUTOINCREMENT produces.
export function isSafeId(value: unknown): value is number {
    return typeof value === "number" && Number.isSafeInteger(value) && value > 0;
}

function isObject(data: unknown): data is Record<string, unknown> {
    if (typeof data !== "object" || data === null || Array.isArray(data)) {
        return false;
    }
    return true;
}

export function parseNewChannel(data: unknown): NewChannel | string {
    if (!isObject(data)) {
        return "body must be a JSON object";
    }

    const name = normalizeChannelName(data.name);
    if (name === null) {
        return CHANNEL_NAME_ERROR;
    }

    return { name };
}

export function parseNewThread(data: unknown): NewThread | string {
    if (!isObject(data)) {
        return "body must be a JSON object";
    }

    if (!isSafeId(data.channel_id)) {
        return "channel_id must be a positive integer";
    }

    const title = typeof data.title === "string" ? data.title.trim() : "";
    if (title === "") {
        return "title must be a non-empty string";
    }
    if (title.length > MAX_THREAD_TITLE_LENGTH) {
        return `title must be at most ${MAX_THREAD_TITLE_LENGTH} characters`;
    }

    return {
        channel_id: data.channel_id,
        title,
    };
}

export function parseNewPost(data: unknown): NewPost | string {
    if (!isObject(data)) {
        return "body must be a JSON object";
    }

    if (!isSafeId(data.thread_id)) {
        return "thread_id must be a positive integer";
    }

    const author = normalizeAuthor(data.author);
    if (author === null) {
        return AUTHOR_ERROR;
    }

    const body = typeof data.body === "string" ? data.body.trim() : "";
    if (body === "") {
        return "body must be a non-empty string";
    }
    if (body.length > MAX_POST_BODY_LENGTH) {
        return `body must be at most ${MAX_POST_BODY_LENGTH} characters`;
    }

    return {
        thread_id: data.thread_id,
        author,
        body,
    };
}

// For claim, release and complete: who is acting on the thread.
export function parseAuthorBody(data: unknown): { author: string } | string {
    if (!isObject(data)) {
        return "body must be a JSON object";
    }

    const author = normalizeAuthor(data.author);
    if (author === null) {
        return AUTHOR_ERROR;
    }

    return { author };
}
