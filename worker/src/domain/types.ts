export type Channel = {
    id: number;
    name: string;
    archived_at: number | null;
};
export type NewChannel = Omit<Channel, "id" | "archived_at">;

export type Post = {
    id: number;
    thread_id: number;
    author: string;
    body: string;
    created_at: number;
};
export type NewPost = Omit<Post, "id" | "created_at">;

export type Thread = {
    id: number;
    channel_id: number;
    title: string;
    created_at: number;
    updated_at: number;
    status: ThreadStatus;
    claimed_by: string | null;
    lease_expires_at: number | null;
    lease_expires_in_seconds: number | null;
};
export type NewThread = Pick<Thread, "channel_id" | "title">;
export type ThreadStatus = "ready" | "claimed" | "completed";
