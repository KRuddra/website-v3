-- Guestbook entries for the in-phone Safari app. Run once in the Supabase SQL editor.
-- Undo with db/guestbook.down.sql.

create table public.guestbook_entries (
  id uuid primary key default gen_random_uuid(),
  -- The "No. 12" shown on the wall. Never reused; a failed insert may leave a gap.
  number bigint generated always as identity unique,
  name text not null check (char_length(name) between 1 and 40),
  kind text not null check (kind in ('note', 'drawing')),
  note text check (note is null or char_length(note) between 1 and 280),
  -- [{ "pen": "black" | "blue" | "red", "points": [x0, y0, x1, y1, ...] }] in a 1000 x 750 space.
  strokes jsonb,
  created_at timestamptz not null default now(),
  -- Set to true in the table editor to take an entry off the wall without deleting it.
  hidden boolean not null default false,

  -- About the signer. Never sent to the browser.
  ip text,
  country text,
  region text,
  city text,
  user_agent text,
  referer text,
  accept_language text,

  constraint guestbook_entries_body check (
    (kind = 'note' and note is not null and strokes is null)
    or (kind = 'drawing' and strokes is not null and note is null)
  )
);

create index guestbook_entries_wall on public.guestbook_entries (created_at desc) where not hidden;

-- Row level security on with no policies: the public (anon) key can read and write nothing.
-- Only the site's server, which uses the secret key, can reach this table.
alter table public.guestbook_entries enable row level security;
revoke all on public.guestbook_entries from anon, authenticated;
grant select, insert on public.guestbook_entries to service_role;
