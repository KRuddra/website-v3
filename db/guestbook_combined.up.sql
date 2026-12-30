-- Guestbook: one kind of post. A post may now hold a note, a drawing, or both.
-- Drops the `kind` column and the either/or constraint, and requires only that a row has a note or a drawing.
-- Run this in the Supabase SQL editor BEFORE the new code is deployed or used: until it has run, the new code
-- cannot save posts (its inserts carry no `kind`, which the old column requires).
-- Undo with db/guestbook_combined.down.sql.
begin;
alter table public.guestbook_entries drop constraint guestbook_entries_body;
alter table public.guestbook_entries drop column kind;
alter table public.guestbook_entries
  add constraint guestbook_entries_body check (note is not null or strokes is not null);
commit;
