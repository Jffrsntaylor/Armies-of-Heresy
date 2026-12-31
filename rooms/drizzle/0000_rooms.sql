CREATE TABLE rooms (
  id TEXT PRIMARY KEY,
  owner TEXT NOT NULL,
  seats TEXT NOT NULL,
  turn INTEGER NOT NULL,
  locked INTEGER NOT NULL,
  revision INTEGER NOT NULL,
  snapshot TEXT NOT NULL,
  expires INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX rooms_expiry ON rooms(expires);
