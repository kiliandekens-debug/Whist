-- Recent versions of each notebook, so that its owner can go back after a mistake.
-- Run once, after whist-notebooks.sql. Nothing to deploy: the storage function does not change.
begin;

create table public.whist_backup (
  owner_id text not null references public.whist_state on delete cascade,
  revision integer not null,
  saved_at timestamptz not null default clock_timestamp(),
  snapshot jsonb not null,
  primary key (owner_id, revision)
);
alter table public.whist_backup enable row level security;
revoke all on public.whist_backup from public, anon, authenticated, service_role;

create function public.whist_games(snapshot jsonb) returns integer
language sql immutable set search_path = '' as $$
  select case when jsonb_typeof(snapshot -> 'history') = 'array' then jsonb_array_length(snapshot -> 'history') else 0 end
$$;
create function public.whist_playing(snapshot jsonb) returns boolean
language sql immutable set search_path = '' as $$
  select coalesce(jsonb_typeof(snapshot -> 'active') = 'object', false)
$$;

-- Keeps the ten latest versions and the first one of each of the last fourteen days with changes,
-- so that many changes on one day never push out what the notebook held before it.
create function public.whist_prune_backups(notebook text) returns void
language sql security definer set search_path = '' as $$
  delete from public.whist_backup b where b.owner_id = notebook
    and b.revision not in (select l.revision from public.whist_backup l where l.owner_id = notebook order by l.revision desc limit 10)
    and b.revision not in (select min(d.revision) from public.whist_backup d where d.owner_id = notebook
      group by (d.saved_at at time zone 'UTC')::date order by (d.saved_at at time zone 'UTC')::date desc limit 14)
$$;

-- Before a change: at most one version an hour, and always one when a game is about to disappear.
create function public.whist_keep_backup() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.whist_backup b where b.owner_id = old.owner_id and b.saved_at > clock_timestamp() - interval '1 hour')
    or public.whist_games(new.snapshot) + public.whist_playing(new.snapshot)::integer
      < public.whist_games(old.snapshot) + public.whist_playing(old.snapshot)::integer then
    insert into public.whist_backup (owner_id, revision, snapshot) values (old.owner_id, old.revision, old.snapshot) on conflict do nothing;
    perform public.whist_prune_backups(old.owner_id);
  end if;
  return null;
end
$$;
create trigger whist_keep_backup after update on public.whist_state
  for each row when (old.snapshot is distinct from new.snapshot) execute function public.whist_keep_backup();

-- What the application calls. Only the owner of the notebook may go back.
create function public.whist_backups(notebook text) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform public.whist_membership(notebook, true);
  return (select coalesce(jsonb_agg(jsonb_build_object('revision', b.revision, 'saved_at', b.saved_at,
    'games', public.whist_games(b.snapshot), 'playing', public.whist_playing(b.snapshot)) order by b.revision desc), '[]'::jsonb)
    from public.whist_backup b where b.owner_id = notebook);
end
$$;

-- The version being replaced is kept first, so going back can itself be undone.
create function public.whist_restore_backup(notebook text, backup integer) returns void
language plpgsql security definer set search_path = '' as $$
declare
  wanted jsonb;
begin
  perform public.whist_membership(notebook, true);
  perform 1 from public.whist_state s where s.owner_id = notebook for update;
  select b.snapshot into wanted from public.whist_backup b where b.owner_id = notebook and b.revision = backup;
  if wanted is null then raise exception 'backup' using errcode = 'P0001'; end if;
  insert into public.whist_backup (owner_id, revision, snapshot)
    select s.owner_id, s.revision, s.snapshot from public.whist_state s where s.owner_id = notebook on conflict do nothing;
  update public.whist_state set revision = revision + 1, snapshot = wanted where owner_id = notebook;
  perform public.whist_prune_backups(notebook);
end
$$;

revoke all on function public.whist_games(jsonb), public.whist_playing(jsonb), public.whist_prune_backups(text),
  public.whist_keep_backup() from public, anon, authenticated;
revoke all on function public.whist_backups(text), public.whist_restore_backup(text, integer) from public, anon;
grant execute on function public.whist_backups(text), public.whist_restore_backup(text, integer) to authenticated;

commit;
