import { DurableObject } from "cloudflare:workers";
import { Channel, NewChannel, NewPost, NewThread, Post, Thread } from "../domain/types";

export class WorkspaceDO extends DurableObject<Env> {
    constructor(ctx: DurableObjectState, env: Env) {
        super(ctx, env);

        this.ctx.storage.sql.exec(`
            CREATE TABLE IF NOT EXISTS channels(
                id          INTEGER PRIMARY KEY AUTOINCREMENT,    
                name        TEXT NOT NULL UNIQUE,
                archived_at INTEGER
            )    
        `);

        this.ctx.storage.sql.exec(`
            CREATE TABLE IF NOT EXISTS threads(
                id INTEGER  PRIMARY KEY AUTOINCREMENT,
                channel_id  INTEGER NOT NULL REFERENCES channels(id),
                title       TEXT    NOT NULL,
                created_at  INTEGER NOT NULL,
                updated_at  INTEGER NOT NULL
            )
        `);

        this.ctx.storage.sql.exec(`
            CREATE TABLE IF NOT EXISTS posts (
                id         INTEGER PRIMARY KEY AUTOINCREMENT,
                thread_id  INTEGER NOT NULL REFERENCES threads(id),
                author     TEXT    NOT NULL,
                body       TEXT    NOT NULL,
                created_at INTEGER NOT NULL
            )
        `);
    }

    // exists=true means the name was already taken and nothing was inserted.
    createChannel(channel: NewChannel): { exists: false; id: number } | { exists: true } {
        // ON CONFLICT DO NOTHING: a duplicate name inserts nothing and returns no row,
        // instead of throwing on the UNIQUE constraint.
        const row = this.ctx.storage.sql
            .exec<{ id: number }>(
                `INSERT INTO channels(name)
             VALUES(?)
             ON CONFLICT(name) DO NOTHING
             RETURNING id`,
                channel.name,
            )
            .toArray()[0];

        return row ? { exists: false, id: row.id } : { exists: true };
    }

    listChannels(): Channel[] {
        return this.ctx.storage.sql
            .exec<Channel>(`SELECT * FROM channels WHERE archived_at is NULL ORDER by name asc LIMIT 100; `)
            .toArray();
    }

    // channelExists=false means there's no active channel with that id and nothing was inserted.
    createThread(thread: NewThread): { channelExists: false } | { channelExists: true; id: number } {
        if (!this.#channelExists(thread.channel_id)) {
            return { channelExists: false };
        }

        const now = Date.now();
        const row = this.ctx.storage.sql
            .exec<{ id: number }>(
                `INSERT INTO threads(channel_id, title, created_at, updated_at)
             VALUES(?, ?, ?, ?)
             RETURNING id`,
                thread.channel_id,
                thread.title,
                now,
                now,
            )
            .one();

        return { channelExists: true, id: row.id };
    }

    // Returns null if no thread has that id.
    getThread(threadId: number): Thread | null {
        return this.ctx.storage.sql.exec<Thread>(`SELECT * FROM threads WHERE id = ?`, threadId).toArray()[0] ?? null;
    }

    // A filter left undefined matches everything: (NULL IS NULL) is true.
    listThreads(filter: { channel_id?: number } = {}): Thread[] {
        const channelId = filter.channel_id ?? null;
        return this.ctx.storage.sql
            .exec<Thread>(
                `SELECT * FROM threads
             WHERE (? IS NULL OR channel_id = ?)
             ORDER BY id desc LIMIT 50`,
                channelId,
                channelId,
            )
            .toArray();
    }

    // threadExists=false means there's no thread with that id and nothing was inserted.
    createPost(input: NewPost): { threadExists: false } | { threadExists: true; id: number } {
        if (!this.#threadExists(input.thread_id)) {
            return { threadExists: false };
        }

        const row = this.ctx.storage.sql
            .exec<{ id: number }>(
                `INSERT INTO posts(thread_id, author, body, created_at)
             VALUES(?, ?, ?, ?)
             RETURNING id`,
                input.thread_id,
                input.author,
                input.body,
                Date.now(),
            )
            .one();

        return { threadExists: true, id: row.id };
    }

    // Oldest first, so a thread reads like a conversation. Returns null if no thread has that id.
    listPosts(threadId: number): Post[] | null {
        if (!this.#threadExists(threadId)) {
            return null;
        }

        return this.ctx.storage.sql
            .exec<Post>(`SELECT * FROM posts WHERE thread_id = ? ORDER BY id ASC LIMIT 100`, threadId)
            .toArray();
    }

    // Archived channels count as missing: nothing new should be created in them.
    #channelExists(id: number): boolean {
        return (
            this.ctx.storage.sql.exec(`SELECT 1 FROM channels WHERE id = ? AND archived_at IS NULL`, id).toArray()
                .length > 0
        );
    }

    #threadExists(id: number): boolean {
        return this.ctx.storage.sql.exec(`SELECT 1 FROM threads WHERE id = ?`, id).toArray().length > 0;
    }
}
