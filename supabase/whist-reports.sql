-- Members report a person or a content of their notebook; a moderator reads the reports in the application.
-- Run once, after whist-notebooks.sql. Nothing to deploy.
begin;

create table public.whist_moderator (
  user_id uuid primary key references auth.users on delete cascade
);
create table public.whist_report (
  id bigint generated always as identity primary key,
  notebook_id text not null references public.whist_notebook on delete cascade,
  reporter uuid references auth.users on delete set null,
  person uuid references auth.users on delete set null,
  reason text not null check (reason in ('content', 'behaviour', 'name', 'other')),
  details text not null default '' check (length(details) <= 1000),
  created_at timestamptz not null default now(),
  closed_at timestamptz
);
create index whist_report_notebook on public.whist_report (notebook_id);
create index whist_report_reporter on public.whist_report (reporter, created_at);
create index whist_report_person on public.whist_report (person);
alter table public.whist_moderator enable row level security;
alter table public.whist_report enable row level security;
revoke all on public.whist_moderator, public.whist_report from public, anon, authenticated, service_role;

-- Whoever opened the first notebook runs the application.
insert into public.whist_moderator (user_id)
  select u.id from public.whist_account_access a join auth.users u on lower(u.email) = a.email;

create function public.whist_report(notebook text, person uuid, reason text, details text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := public.whist_user();
begin
  perform public.whist_membership(notebook, false);
  if person is not null and not exists (select 1 from public.whist_member m where m.notebook_id = notebook and m.user_id = person and m.user_id <> me) then
    raise exception 'not_member' using errcode = 'P0001';
  end if;
  if (select count(*) from public.whist_report r where r.reporter = me and r.created_at > now() - interval '1 day') >= 10 then
    raise exception 'too_many_reports' using errcode = 'P0001';
  end if;
  insert into public.whist_report (notebook_id, reporter, person, reason, details)
    values (notebook, me, whist_report.person, whist_report.reason, left(trim(coalesce(whist_report.details, '')), 1000));
end
$$;

-- The reports still to read, for a moderator; nothing for anyone else.
create function public.whist_reports() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  me uuid := public.whist_user();
begin
  if not exists (select 1 from public.whist_moderator m where m.user_id = me) then return '[]'::jsonb; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'notebook', n.name, 'reason', r.reason, 'details', r.details, 'at', r.created_at,
      'person', (select m.name from public.whist_member m where m.notebook_id = r.notebook_id and m.user_id = r.person),
      'about_person', r.person is not null,
      'reporter', (select m.name from public.whist_member m where m.notebook_id = r.notebook_id and m.user_id = r.reporter)) order by r.created_at), '[]'::jsonb)
    from public.whist_report r join public.whist_notebook n on n.id = r.notebook_id where r.closed_at is null);
end
$$;

create function public.whist_close_report(report bigint) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := public.whist_user();
begin
  if not exists (select 1 from public.whist_moderator m where m.user_id = me) then raise exception 'not_owner' using errcode = 'P0001'; end if;
  update public.whist_report set closed_at = now() where id = report and closed_at is null;
end
$$;

revoke all on function public.whist_report(text, uuid, text, text), public.whist_reports(), public.whist_close_report(bigint) from public, anon;
grant execute on function public.whist_report(text, uuid, text, text), public.whist_reports(), public.whist_close_report(bigint) to authenticated;

commit;
