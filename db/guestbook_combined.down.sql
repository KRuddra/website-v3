-- Guestbook: undo guestbook_combined.up.sql. Restores the `kind` column and the old either/or constraint.
--
-- DATA LOSS: a row that holds both a note and a drawing cannot satisfy the old constraint. For those rows
-- this script KEEPS THE DRAWING AND SETS THE NOTE TO NULL, so their written notes are permanently erased.
-- Back up the table first if those notes matter.
--
-- Run this only once the code that saves combined posts is no longer deployed.
begin;
alter table public.guestbook_entries drop constraint guestbook_entries_body;
alter table public.guestbook_entries add column kind text;
update public.guestbook_entries set kind = 'drawing', note = null where strokes is not null;
update public.guestbook_entries set kind = 'note' where strokes is null;
alter table public.guestbook_entries
  alter column kind set not null,
  add constraint guestbook_entries_kind_check check (kind in ('note', 'drawing'));
alter table public.guestbook_entries
  add constraint guestbook_entries_body check (
    (kind = 'note' and note is not null and strokes is null)
    or (kind = 'drawing' and strokes is not null and note is null)
  );
commit;
