-- Shared notebooks: anyone with an account creates one for their group and invites the others.
-- Run once, after whist-storage.sql, whist-auth.sql and whist-share.sql, then deploy whist-state.ts.
-- The notebooks that already exist keep their identifier, and with it their games and follow link.
begin;

create table public.whist_notebook (
  id text primary key default replace(gen_random_uuid()::text, '-', '') check (id ~ '^[A-Za-z0-9_-]{1,200}$'),
  name text not null check (name = btrim(name) and char_length(name) between 1 and 40),
  invitation text unique check (invitation ~ '^[A-HJ-NP-Z2-9]{8}$'),
  created_at timestamptz not null default now()
);
create table public.whist_member (
  notebook_id text not null references public.whist_notebook on delete cascade,
  user_id uuid not null references auth.users on delete cascade,
  name text check (name = btrim(name) and char_length(name) between 1 and 30),
  owner boolean not null default false,
  joined_at timestamptz not null default clock_timestamp(),
  primary key (notebook_id, user_id)
);
create index whist_member_user on public.whist_member (user_id, joined_at);
create unique index whist_member_owner on public.whist_member (notebook_id) where owner;
-- People removed for good: a new invitation does not let them back in.
create table public.whist_blocked (
  notebook_id text not null references public.whist_notebook on delete cascade,
  user_id uuid not null references auth.users on delete cascade,
  primary key (notebook_id, user_id)
);
create index whist_blocked_user on public.whist_blocked (user_id);

alter table public.whist_notebook enable row level security;
alter table public.whist_member enable row level security;
alter table public.whist_blocked enable row level security;
revoke all on public.whist_notebook, public.whist_member, public.whist_blocked from public, anon, authenticated, service_role;
-- The storage function only checks who belongs to a notebook. Everything else goes through the functions below.
grant select on public.whist_member to service_role;

insert into public.whist_notebook (id, name) select owner_id, 'Mon carnet' from public.whist_account_access;
insert into public.whist_member (notebook_id, user_id, owner)
  select a.owner_id, u.id, true
  from public.whist_account_access a join auth.users u on lower(u.email) = a.email;

-- Internal helpers, never callable from outside.
create function public.whist_user() returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare
  found_id uuid;
begin
  select u.id into found_id from auth.users u
  where u.id = auth.uid() and u.email_confirmed_at is not null and not coalesce(u.is_anonymous, false);
  if found_id is null then raise exception 'session' using errcode = '42501'; end if;
  return found_id;
end
$$;

-- Checks the membership and locks the notebook, so two changes to its members never cross.
create function public.whist_membership(notebook text, must_own boolean) returns public.whist_member
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := public.whist_user();
  membership public.whist_member;
begin
  perform 1 from public.whist_notebook n where n.id = notebook for update;
  select m.* into membership from public.whist_member m where m.notebook_id = notebook and m.user_id = me;
  if membership.user_id is null then raise exception 'not_member' using errcode = 'P0001'; end if;
  if must_own and not membership.owner then raise exception 'not_owner' using errcode = 'P0001'; end if;
  return membership;
end
$$;

create function public.whist_new_invitation() returns text
language sql volatile security definer set search_path = '' as $$
  -- Eight characters out of 32, without the ones that look alike. Each comes from a byte of its own.
  select string_agg(substr('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', 1 + get_byte(bytes, place) % 32, 1), '')
  from (select decode(replace(gen_random_uuid()::text, '-', ''), 'hex') as bytes) source,
    -- Bytes 6 and 8 carry the version of the identifier and are not random.
    unnest(array[0, 1, 2, 3, 4, 5, 10, 11]) place
$$;

create function public.whist_drop_notebook(notebook text) returns void
language sql security definer set search_path = '' as $$
  delete from public.whist_share where owner_id = notebook;
  delete from public.whist_state where owner_id in (notebook, notebook || '_preview');
  delete from public.whist_notebook where id = notebook;
$$;

-- The last one out deletes the notebook; an owner who leaves hands it to the longest-standing member.
create function public.whist_remove_from(notebook text, person uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  was_owner boolean;
begin
  perform 1 from public.whist_notebook n where n.id = notebook for update;
  delete from public.whist_member m where m.notebook_id = notebook and m.user_id = person returning m.owner into was_owner;
  if not exists (select 1 from public.whist_member m where m.notebook_id = notebook) then
    perform public.whist_drop_notebook(notebook);
  elsif was_owner then
    update public.whist_member m set owner = true where m.notebook_id = notebook and m.user_id =
      (select o.user_id from public.whist_member o where o.notebook_id = notebook order by o.joined_at, o.user_id limit 1);
  end if;
end
$$;

-- What the application calls.
create function public.whist_notebooks() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', n.id, 'name', n.name, 'owner', m.owner,
    'members', (select count(*) from public.whist_member o where o.notebook_id = n.id)) order by m.joined_at, n.id), '[]'::jsonb)
  from public.whist_member m join public.whist_notebook n on n.id = m.notebook_id
  where m.user_id = public.whist_user()
$$;

create function public.whist_members(notebook text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  membership public.whist_member := public.whist_membership(notebook, false);
begin
  return (select jsonb_agg(jsonb_build_object('id', m.user_id, 'name', m.name, 'owner', m.owner,
    'me', m.user_id = membership.user_id) order by m.owner desc, m.joined_at)
    from public.whist_member m where m.notebook_id = notebook);
end
$$;

create function public.whist_create_notebook(notebook_name text, member_name text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := public.whist_user();
  created text;
begin
  perform 1 from auth.users u where u.id = me for update;
  if (select count(*) from public.whist_member m where m.user_id = me) >= 20 then raise exception 'too_many' using errcode = 'P0001'; end if;
  insert into public.whist_notebook (name) values (btrim(notebook_name)) returning id into created;
  insert into public.whist_member (notebook_id, user_id, name, owner) values (created, me, btrim(member_name), true);
  return created;
end
$$;

create function public.whist_rename_notebook(notebook text, notebook_name text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.whist_membership(notebook, true);
  update public.whist_notebook set name = btrim(notebook_name) where id = notebook;
end
$$;

-- Any member may pass the invitation on; only the owner replaces it, which cancels the previous one.
create function public.whist_invite(notebook text, renew boolean default false) returns text
language plpgsql security definer set search_path = '' as $$
begin
  perform public.whist_membership(notebook, renew);
  update public.whist_notebook set invitation = public.whist_new_invitation()
  where id = notebook and (renew or invitation is null);
  return (select n.invitation from public.whist_notebook n where n.id = notebook);
end
$$;

-- The name behind an invitation, shown before signing in.
create function public.whist_invitation(code text) returns text
language sql stable security definer set search_path = '' as $$
  select n.name from public.whist_notebook n where n.invitation = upper(code)
$$;

create function public.whist_join(code text, member_name text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := public.whist_user();
  target text;
begin
  perform 1 from auth.users u where u.id = me for update;
  select n.id into target from public.whist_notebook n where n.invitation = upper(code) for update;
  if target is null then raise exception 'invitation' using errcode = 'P0001'; end if;
  if exists (select 1 from public.whist_member m where m.notebook_id = target and m.user_id = me) then return target; end if;
  if exists (select 1 from public.whist_blocked b where b.notebook_id = target and b.user_id = me) then raise exception 'invitation' using errcode = 'P0001'; end if;
  if (select count(*) from public.whist_member m where m.notebook_id = target) >= 50 then raise exception 'full' using errcode = 'P0001'; end if;
  if (select count(*) from public.whist_member m where m.user_id = me) >= 20 then raise exception 'too_many' using errcode = 'P0001'; end if;
  insert into public.whist_member (notebook_id, user_id, name) values (target, me, btrim(member_name));
  return target;
end
$$;

-- Removing someone also replaces the invitation they know.
create function public.whist_remove_member(notebook text, person uuid, block boolean default false) returns void
language plpgsql security definer set search_path = '' as $$
declare
  membership public.whist_member := public.whist_membership(notebook, true);
begin
  if person = membership.user_id then raise exception 'self' using errcode = 'P0001'; end if;
  delete from public.whist_member m where m.notebook_id = notebook and m.user_id = person;
  if not found then return; end if;
  if block then insert into public.whist_blocked values (notebook, person) on conflict do nothing; end if;
  update public.whist_notebook set invitation = public.whist_new_invitation() where id = notebook;
  delete from public.whist_share where owner_id = notebook;
end
$$;

create function public.whist_leave(notebook text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  membership public.whist_member := public.whist_membership(notebook, false);
begin
  perform public.whist_remove_from(notebook, membership.user_id);
end
$$;

create function public.whist_delete_notebook(notebook text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.whist_membership(notebook, true);
  perform public.whist_drop_notebook(notebook);
end
$$;

create function public.whist_delete_account() returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := public.whist_user();
  notebook text;
begin
  for notebook in select m.notebook_id from public.whist_member m where m.user_id = me order by m.notebook_id loop
    perform public.whist_remove_from(notebook, me);
  end loop;
  delete from public.whist_account_access a using auth.users u where u.id = me and a.email = lower(u.email);
  delete from auth.users where id = me;
end
$$;

-- The read-only follow link now belongs to a notebook, and every member may manage it.
create function public.whist_follow_link(notebook text, action text default 'get') returns text
language plpgsql security definer set search_path = '' as $$
begin
  perform public.whist_membership(notebook, false);
  if action = 'revoke' then
    delete from public.whist_share where owner_id = notebook;
    return null;
  end if;
  if action = 'create' then
    insert into public.whist_share (owner_id, token)
    values (notebook, replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''))
    on conflict (owner_id) do nothing;
  end if;
  return (select s.token from public.whist_share s where s.owner_id = notebook);
end
$$;

revoke all on function public.whist_user(), public.whist_membership(text, boolean), public.whist_new_invitation(),
  public.whist_drop_notebook(text), public.whist_remove_from(text, uuid) from public, anon, authenticated;
revoke all on function public.whist_notebooks(), public.whist_members(text), public.whist_create_notebook(text, text),
  public.whist_rename_notebook(text, text), public.whist_invite(text, boolean), public.whist_invitation(text),
  public.whist_join(text, text), public.whist_remove_member(text, uuid, boolean), public.whist_leave(text),
  public.whist_delete_notebook(text), public.whist_delete_account(), public.whist_follow_link(text, text) from public, anon;
grant execute on function public.whist_notebooks(), public.whist_members(text), public.whist_create_notebook(text, text),
  public.whist_rename_notebook(text, text), public.whist_invite(text, boolean), public.whist_invitation(text),
  public.whist_join(text, text), public.whist_remove_member(text, uuid, boolean), public.whist_leave(text),
  public.whist_delete_notebook(text), public.whist_delete_account(), public.whist_follow_link(text, text) to authenticated;
grant execute on function public.whist_invitation(text) to anon;

commit;
