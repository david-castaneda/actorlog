import { DurableObject } from "cloudflare:workers";
import { Channel, NewChannel, NewPost, NewThread, Post, Thread, ThreadStatus } from "../domain/types";
import { migrate } from "./schema";

export class WorkspaceDO extends DurableObject<Env> {
    // How long a claim lasts before another agent can take the thread. Claiming again renews it.
    readonly #leaseMs = 15 * 60 * 1000;

    constructor(ctx: DurableObjectState, env: Env) {
        super(ctx, env);
        migrate(this.ctx.storage);
    }

    // A Durable Object has a single alarm, shared by every kind of scheduled work. Each job does whatever is
    // due (and nothing if it isn't), then #scheduleAlarm points the alarm at the next time any job needs it.
    // To add a job: call it here, and add its next time to #scheduleAlarm.
    async alarm(): Promise<void> {
        const now = Date.now();
        this.#expireLeases(now);
        await this.#scheduleAlarm();
    }

    // "exists" means the name was already taken and nothing was inserted.
    createChannel(channel: NewChannel): { status: "created"; id: number } | { status: "exists" } {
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

        return row ? { status: "created", id: row.id } : { status: "exists" };
    }

    listChannels(): Channel[] {
        return this.ctx.storage.sql
            .exec<Channel>(`SELECT * FROM channels WHERE archived_at is NULL ORDER by name asc LIMIT 100; `)
            .toArray();
    }

    // "channel_not_found" means there's no active channel with that id and nothing was inserted.
    createThread(thread: NewThread): { status: "created"; id: number } | { status: "channel_not_found" } {
        if (!this.#channelExists(thread.channel_id)) {
            return { status: "channel_not_found" };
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

        return { status: "created", id: row.id };
    }

    // Returns null if no thread has that id.
    // lease_expires_in_seconds is worked out at read time; it's null when there's no lease.
    getThread(threadId: number): Thread | null {
        return (
            this.ctx.storage.sql
                .exec<Thread>(
                    `SELECT *, MAX(0, CAST((lease_expires_at - ?) / 1000 AS INTEGER)) AS lease_expires_in_seconds
                     FROM threads WHERE id = ?`,
                    Date.now(),
                    threadId,
                )
                .toArray()[0] ?? null
        );
    }

    // A filter left undefined matches everything: (NULL IS NULL) is true.
    listThreads(filter: { channel_id?: number } = {}): Thread[] {
        const channelId = filter.channel_id ?? null;
        return this.ctx.storage.sql
            .exec<Thread>(
                `SELECT *, MAX(0, CAST((lease_expires_at - ?) / 1000 AS INTEGER)) AS lease_expires_in_seconds
                 FROM threads
                 WHERE (? IS NULL OR channel_id = ?)
                 ORDER BY id desc LIMIT 50`,
                Date.now(),
                channelId,
                channelId,
            )
            .toArray();
    }

    async claimThread(
        threadId: number,
        author: string,
    ): Promise<
        | { status: "claimed"; lease_expires_at: number; lease_expires_in_seconds: number }
        | { status: "not_found" }
        | { status: "held"; claimed_by: string }
        | { status: "already_completed" }
    > {
        const now = Date.now();

        // Read before the UPDATE: tells a renewal apart from a new claim, and explains a failed claim.
        const before = this.#claimState(threadId);
        if (!before) {
            return { status: "not_found" };
        }

        const leaseExpiresAt = now + this.#leaseMs;

        // Succeeds on a free thread, a claim whose lease has run out, or a renewal by the same holder.
        const row = this.ctx.storage.sql
            .exec<{ lease_expires_at: number }>(
                `
            UPDATE threads
            SET status = 'claimed', claimed_by = ?, lease_expires_at = ?, updated_at = ?
            WHERE id = ?
                AND (status = 'ready'
                    OR (status = 'claimed' AND (lease_expires_at <= ? OR claimed_by = ?)))
            RETURNING lease_expires_at`,
                author,
                leaseExpiresAt,
                now,
                threadId,
                now,
                author,
            )
            .toArray()[0];

        if (row) {
            // A renewal (same holder) extends the lease quietly; only a change of holder is recorded.
            const renewal = before.status === "claimed" && before.claimed_by === author;
            if (!renewal) {
                await this.#recordClaim(threadId, author, now);
            }
            return {
                status: "claimed",
                lease_expires_at: leaseExpiresAt,
                lease_expires_in_seconds: this.#leaseMs / 1000,
            };
        }

        if (before.status === "completed") {
            return { status: "already_completed" };
        }
        // A ready thread always matches the UPDATE, so this is a live claim by someone else.
        return { status: "held", claimed_by: before.claimed_by ?? "" };
    }

    async claimNext(
        channelId: number,
        author: string,
    ): Promise<
        | {
              status: "claimed";
              thread_id: number;
              title: string;
              lease_expires_at: number;
              lease_expires_in_seconds: number;
          }
        | { status: "nothing_ready" }
        | { status: "channel_not_found" }
    > {
        if (!this.#channelExists(channelId)) {
            return { status: "channel_not_found" };
        }

        const now = Date.now();

        // Picks and claims the oldest thread in the channel that's ready or whose lease has run out.
        const next = this.ctx.storage.sql
            .exec<{ id: number; title: string; lease_expires_at: number }>(
                `
            UPDATE threads
            SET status = 'claimed', claimed_by = ?, lease_expires_at = ?, updated_at = ?
            WHERE id = (SELECT id FROM threads
                        WHERE channel_id = ?
                            AND (status = 'ready' OR (status = 'claimed' AND lease_expires_at <= ?))
                        ORDER BY id ASC LIMIT 1)
            RETURNING id, title, lease_expires_at`,
                author,
                now + this.#leaseMs,
                now,
                channelId,
                now,
            )
            .toArray()[0];
        if (!next) {
            return { status: "nothing_ready" };
        }

        await this.#recordClaim(next.id, author, now);
        return {
            status: "claimed",
            thread_id: next.id,
            title: next.title,
            lease_expires_at: next.lease_expires_at,
            lease_expires_in_seconds: this.#leaseMs / 1000,
        };
    }

    // Only the agent holding the claim can release it.
    releaseThread(
        threadId: number,
        author: string,
    ):
        | { status: "released" }
        | { status: "not_found" }
        | { status: "already_completed" }
        | { status: "not_held" }
        | { status: "held"; claimed_by: string } {
        const now = Date.now();

        // Read before the UPDATE: explains a failed release.
        const before = this.#claimState(threadId);
        if (!before) {
            return { status: "not_found" };
        }

        const row = this.ctx.storage.sql
            .exec<{ id: number }>(
                `
            UPDATE threads
            SET status = 'ready', claimed_by = NULL, lease_expires_at = NULL, updated_at = ?
            WHERE id = ? AND status = 'claimed' AND claimed_by = ?
            RETURNING id`,
                now,
                threadId,
                author,
            )
            .toArray()[0];

        if (row) {
            this.#addSystemPost(threadId, `released by ${author}`, now);
            return { status: "released" };
        }

        if (before.status === "completed") {
            return { status: "already_completed" };
        }
        // Claimed by someone else; otherwise it's ready, so there's nothing to release.
        if (before.status === "claimed" && before.claimed_by !== null) {
            return { status: "held", claimed_by: before.claimed_by };
        }
        return { status: "not_held" };
    }

    // Only the agent holding the claim can complete it. claimed_by is kept as a record of who finished it.
    completeThread(
        threadId: number,
        author: string,
    ):
        | { status: "completed" }
        | { status: "not_found" }
        | { status: "already_completed" }
        | { status: "not_held" }
        | { status: "held"; claimed_by: string } {
        const now = Date.now();

        // Read before the UPDATE: explains a failed complete.
        const before = this.#claimState(threadId);
        if (!before) {
            return { status: "not_found" };
        }

        const row = this.ctx.storage.sql
            .exec<{ id: number }>(
                `
            UPDATE threads
            SET status = 'completed', lease_expires_at = NULL, updated_at = ?
            WHERE id = ? AND status = 'claimed' AND claimed_by = ?
            RETURNING id`,
                now,
                threadId,
                author,
            )
            .toArray()[0];

        if (row) {
            this.#addSystemPost(threadId, `completed by ${author}`, now);
            return { status: "completed" };
        }

        if (before.status === "completed") {
            return { status: "already_completed" };
        }
        // Claimed by someone else; otherwise it's ready, so there's no claim to complete.
        if (before.status === "claimed" && before.claimed_by !== null) {
            return { status: "held", claimed_by: before.claimed_by };
        }
        return { status: "not_held" };
    }

    // "thread_not_found" means there's no thread with that id and nothing was inserted.
    createPost(input: NewPost): { status: "created"; id: number } | { status: "thread_not_found" } {
        if (!this.#threadExists(input.thread_id)) {
            return { status: "thread_not_found" };
        }
        const row = this.#insertPost(input.thread_id, input.author, input.body, Date.now());
        return { status: "created", id: row.id };
    }

    // Oldest first, so a thread reads like a conversation. Returns null if no thread has that id.
    // Up to 100 at a time: pass the last id you've seen as afterId to get the ones after it.
    listPosts(threadId: number, afterId = 0): Post[] | null {
        if (!this.#threadExists(threadId)) {
            return null;
        }

        return this.ctx.storage.sql
            .exec<Post>(
                `SELECT * FROM posts WHERE thread_id = ? AND id > ? ORDER BY id ASC LIMIT 100`,
                threadId,
                afterId,
            )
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

    // A thread's claim fields, or undefined if no thread has that id.
    #claimState(id: number): { status: ThreadStatus; claimed_by: string | null } | undefined {
        return this.ctx.storage.sql
            .exec<{ status: ThreadStatus; claimed_by: string | null }>(
                `SELECT status, claimed_by FROM threads WHERE id = ?`,
                id,
            )
            .toArray()[0];
    }

    // Points the alarm at the earliest time any job needs to run, or clears it if none do.
    async #scheduleAlarm(): Promise<void> {
        const times = [this.#nextLeaseExpiry()].filter((time) => time !== null);
        if (times.length === 0) {
            await this.ctx.storage.deleteAlarm();
        } else {
            await this.ctx.storage.setAlarm(Math.min(...times));
        }
    }

    // Lease job: puts every claim whose lease has ended back to 'ready', with a system post on its thread.
    #expireLeases(now: number): void {
        const expired = this.ctx.storage.sql
            .exec<{ id: number; claimed_by: string }>(
                `SELECT id, claimed_by FROM threads WHERE status = 'claimed' AND lease_expires_at <= ?`,
                now,
            )
            .toArray();

        for (const thread of expired) {
            this.ctx.storage.sql.exec(
                `UPDATE threads SET status = 'ready', claimed_by = NULL, lease_expires_at = NULL, updated_at = ?
                 WHERE id = ?`,
                now,
                thread.id,
            );
            this.#addSystemPost(thread.id, `lease expired for ${thread.claimed_by}`, now);
        }
    }

    // Lease job: when the earliest running lease ends, or null if nothing is claimed.
    // Releases, completions and renewals can leave the alarm early; #expireLeases then finds nothing to do.
    #nextLeaseExpiry(): number | null {
        return this.ctx.storage.sql
            .exec<{
                next: number | null;
            }>(`SELECT MIN(lease_expires_at) AS next FROM threads WHERE status = 'claimed'`)
            .one().next;
    }

    // Every post bumps its thread's updated_at, so list_threads shows which threads have new activity.
    #insertPost(threadId: number, author: string, body: string, now: number): { id: number } {
        this.ctx.storage.sql.exec(`UPDATE threads SET updated_at = ? WHERE id = ?`, now, threadId);
        return this.ctx.storage.sql
            .exec<{ id: number }>(
                `INSERT INTO posts(thread_id, author, body, created_at)
             VALUES(?, ?, ?, ?)
             RETURNING id`,
                threadId,
                author,
                body,
                now,
            )
            .one();
    }

    #addSystemPost(threadId: number, body: string, now: number): void {
        this.#insertPost(threadId, "system", body, now);
    }

    // A new claim gets a system post, and the alarm is pointed at its lease.
    async #recordClaim(threadId: number, author: string, now: number): Promise<void> {
        this.#addSystemPost(threadId, `claimed by ${author}`, now);
        await this.#scheduleAlarm();
    }
}
