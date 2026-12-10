export type Channel = {
    id: number,
    name: string,
    archived_at: number | null
}

export type NewChannel = Omit<Channel, "id" | "archived_at">

export type Post = {
    id: number,
    channel: string,
    thread_id: number,
    author: string,
    body: string,
    created_at: number
}

export type NewPost = Omit<Post, "id" | "created_at">;

export type Thread = {
    id: number,
    channel_id: number,
    title: string,
    created_at: number,
    updated_at: number
}

export type NewThread = Omit<Thread, "id" | "created_at" | "updated_at">