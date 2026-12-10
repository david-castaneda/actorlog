// Each workspace database records the migrations it has run in its own `migrations` table.
// Append new migrations to the end; never edit or reorder one that has shipped.
const MIGRATIONS: string[] = [
    // 1: channels, threads, posts.
    `
    CREATE TABLE IF NOT EXISTS channels(
        id          INTEGER PRIMARY KEY AUTOINCREMENT,
        name        TEXT    NOT NULL UNIQUE,
        archived_at INTEGER
    );
    CREATE TABLE IF NOT EXISTS threads(
        id          INTEGER PRIMARY KEY AUTOINCREMENT,
        channel_id  INTEGER NOT NULL REFERENCES channels(id),
        title       TEXT    NOT NULL,
        created_at  INTEGER NOT NULL,
        updated_at  INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS posts(
        id          INTEGER PRIMARY KEY AUTOINCREMENT,
        thread_id   INTEGER NOT NULL REFERENCES threads(id),
        author      TEXT    NOT NULL,
        body        TEXT    NOT NULL,
        created_at  INTEGER NOT NULL
    );
    `,

    // 2: claiming. Existing threads start as 'ready' (unclaimed).
    `
    ALTER TABLE threads 
    ADD COLUMN status TEXT NOT NULL DEFAULT 'ready' 
        CHECK (status IN ('ready', 'claimed', 'completed'));
    ALTER TABLE threads ADD COLUMN claimed_by TEXT;
    ALTER TABLE threads ADD COLUMN lease_expires_at INTEGER;
    `,

    // 3: indexes, so reading one thread's posts or one channel's threads doesn't scan the whole table.
    `
    CREATE INDEX posts_thread_id ON posts(thread_id, id);
    CREATE INDEX threads_channel_id ON threads(channel_id, id);
    `,
];

// Runs every migration this database hasn't run yet, each one all-or-nothing.
export function migrate(storage: DurableObjectStorage): void {
    storage.sql.exec(`
        CREATE TABLE IF NOT EXISTS migrations(
            version    INTEGER PRIMARY KEY,
            applied_at INTEGER NOT NULL
        )
    `);
    const { current } = storage.sql
        .exec<{ current: number }>(`SELECT COALESCE(MAX(version), 0) AS current FROM migrations`)
        .one();

    for (let version = current + 1; version <= MIGRATIONS.length; version++) {
        storage.transactionSync(() => {
            storage.sql.exec(MIGRATIONS[version - 1]);
            storage.sql.exec(`INSERT INTO migrations(version, applied_at) VALUES(?, ?)`, version, Date.now());
        });
    }
}
