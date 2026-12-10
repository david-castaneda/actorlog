import { DurableObject } from "cloudflare:workers";
import { Channel, NewChannel, NewPost, Post } from "../domain/types";

export class WorkspaceDO extends DurableObject<Env> {
    constructor(ctx: DurableObjectState, env: Env) {
        super(ctx, env);

        this.ctx.storage.sql.exec(`
            CREATE TABLE IF NOT EXISTS channels(
                id          INTEGER PRIMARY KEY AUTOINCREMENT,    
                name        TEXT NOT NULL UNIQUE,
                archived_at INTEGER -- null=active, a timestamp=when it was archived
            )    
        `);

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

    // exists=true means the name was already taken and nothing was inserted.
    createChannel(channel: NewChannel): { exists: false; id: number } | { exists: true } {
        // ON CONFLICT DO NOTHING: a duplicate name inserts nothing and returns no row,
        // instead of throwing on the UNIQUE constraint.
        const row = this.ctx.storage.sql.exec<{ id: number }>(
            `INSERT INTO channels(name)
             VALUES(?)
             ON CONFLICT(name) DO NOTHING
             RETURNING id`,
            channel.name
        ).toArray()[0];

        return row ? { exists: false, id: row.id } : { exists: true };
    }

    listChannels(): Channel[] {
        return this.ctx.storage.sql.exec<Channel>(
            `SELECT * FROM channels WHERE archived_at is NULL ORDER by name asc LIMIT 100;`
        ).toArray();
    }
}