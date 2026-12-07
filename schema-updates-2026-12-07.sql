-- قريب — تحديثات الداتابيز النهاردة (2026-12-07)
-- كل اللي تحت ده مطبَّق فعلاً على مشروع Supabase (hmdplcyrzlsabqtlhwnz) ومطابق للحالة اللايف.
-- السكربت آمن يتنفذ تاني (if not exists / create or replace / drop policy if exists).

-- =========================================================
-- 1) أعمدة الحساب: الحالة، الحذف الناعم، آخر ظهور
-- =========================================================
alter table public.profiles add column if not exists is_admin boolean not null default false;
alter table public.profiles add column if not exists deleted_at timestamptz;
alter table public.profiles add column if not exists last_seen_at timestamptz;
alter table public.profiles add column if not exists status text not null default 'pending';

-- الحسابات القديمة بتتعتبر مقبولة
update public.profiles set status = 'approved' where status is null;

-- =========================================================
-- 2) الحماية: أي حساب جديد يبدأ pending ومخفي ومش أدمن
-- =========================================================
create or replace function public.force_pending_on_insert() returns trigger
language plpgsql set search_path to 'public' as $$
begin
  if current_user not in ('postgres','service_role','supabase_admin') and not public.is_admin() then
    new.status := 'pending';
    new.is_admin := false;
    new.deleted_at := null;
    new.visible := false;
  end if;
  return new;
end $$;

drop trigger if exists force_pending_ins on public.profiles;
create trigger force_pending_ins before insert on public.profiles
for each row execute function public.force_pending_on_insert();

create or replace function public.protect_admin_flag() returns trigger
language plpgsql set search_path to 'public' as $$
begin
  if new.is_admin is distinct from old.is_admin
     or new.deleted_at is distinct from old.deleted_at
     or new.status is distinct from old.status then
    if current_user not in ('postgres','service_role','supabase_admin') and not public.is_admin() then
      raise exception 'NOT_ALLOWED';
    end if;
  end if;
  return new;
end $$;

drop trigger if exists protect_admin_flag on public.profiles;
create trigger protect_admin_flag before update on public.profiles
for each row execute function public.protect_admin_flag();

-- =========================================================
-- 3) دوال الحالة
-- =========================================================
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path to 'public' as $$
  select coalesce((select p.is_admin from public.profiles p where p.id = auth.uid()), false);
$$;

create or replace function public.is_active() returns boolean
language sql stable security definer set search_path to 'public' as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.status = 'approved' and p.deleted_at is null
  );
$$;

-- =========================================================
-- 4) RLS: الحساب غير المقبول أو المشال ميقدرش يقرا أو يكتب أي حاجة
--    (profiles ليها استثناء: كل واحد يقدر يقرا صفه هو)
-- =========================================================
drop policy if exists active_only on public.profiles;
create policy active_only on public.profiles as restrictive for all to authenticated
using (public.is_active() or id = auth.uid())
with check (public.is_active() or id = auth.uid());

do $$
declare t text;
begin
  foreach t in array array['waves','messages','stories','story_views','story_hides','reactions','blocks','reports','chat_hides','message_hides','push_subs','story_likes']
  loop
    execute format('drop policy if exists active_only on public.%I', t);
    execute format('create policy active_only on public.%I as restrictive for all to authenticated using (public.is_active()) with check (public.is_active())', t);
  end loop;
end $$;

-- =========================================================
-- 5) جداول الاستوري: المشاهدات، الإخفاء، الإعجابات
-- =========================================================
create table if not exists public.story_views (
  story_id uuid not null references public.stories(id) on delete cascade,
  viewer_id uuid not null references public.profiles(id) on delete cascade,
  viewed_at timestamptz not null default now(),
  primary key (story_id, viewer_id)
);
alter table public.story_views enable row level security;

drop policy if exists "story_views insert own" on public.story_views;
create policy "story_views insert own" on public.story_views for insert to authenticated
with check (
  viewer_id = auth.uid()
  and exists (
    select 1 from public.stories s
    where s.id = story_id and s.expires_at > now()
      and (
        s.user_id = auth.uid()
        or exists (
          select 1 from public.waves w
          where w.status = 'accepted'
            and ((w.from_id = auth.uid() and w.to_id = s.user_id) or (w.to_id = auth.uid() and w.from_id = s.user_id))
        )
      )
  )
);

drop policy if exists "story_views select own" on public.story_views;
create policy "story_views select own" on public.story_views for select to authenticated
using (
  viewer_id = auth.uid()
  or exists (select 1 from public.stories s where s.id = story_id and s.user_id = auth.uid())
);

create table if not exists public.story_hides (
  story_id uuid not null references public.stories(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (story_id, user_id)
);
alter table public.story_hides enable row level security;

drop policy if exists "story hides own" on public.story_hides;
create policy "story hides own" on public.story_hides for all to authenticated
using (user_id = auth.uid()) with check (user_id = auth.uid());

create table if not exists public.story_likes (
  story_id uuid not null references public.stories(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (story_id, user_id)
);
alter table public.story_likes enable row level security;

drop policy if exists "story_likes insert own" on public.story_likes;
create policy "story_likes insert own" on public.story_likes for insert to authenticated
with check (user_id = auth.uid());

drop policy if exists "story_likes delete own" on public.story_likes;
create policy "story_likes delete own" on public.story_likes for delete to authenticated
using (user_id = auth.uid());

drop policy if exists "story_likes select" on public.story_likes;
create policy "story_likes select" on public.story_likes for select to authenticated
using (
  user_id = auth.uid()
  or exists (select 1 from public.stories s where s.id = story_id and s.user_id = auth.uid())
);

-- =========================================================
-- 6) دوال الإدارة
-- =========================================================
create or replace function public.admin_list_users()
returns table (id uuid, name text, email text, created_at timestamptz, is_admin boolean, status text, deleted_at timestamptz, stories_count integer, reports_count integer)
language plpgsql security definer set search_path to 'public' as $$
begin
  if not public.is_admin() then raise exception 'NOT_ADMIN'; end if;
  return query
  select p.id, p.name, p.email, p.created_at, p.is_admin, p.status, p.deleted_at,
    (select count(*)::int from public.stories s where s.user_id = p.id),
    (select count(*)::int from public.reports r where r.reported_id = p.id)
  from public.profiles p
  order by (p.deleted_at is null) desc, (p.status = 'pending') desc, p.created_at desc;
end $$;

create or replace function public.admin_set_status(target uuid, new_status text)
returns text language plpgsql security definer set search_path to 'public' as $$
begin
  if not public.is_admin() then raise exception 'NOT_ADMIN'; end if;
  if new_status not in ('approved','rejected','pending') then raise exception 'BAD_STATUS'; end if;
  if target = auth.uid() then raise exception 'SELF'; end if;
  update public.profiles set status = new_status, visible = (new_status = 'approved') where id = target;
  return new_status;
end $$;

create or replace function public.admin_restore_account(target uuid)
returns text language plpgsql security definer set search_path to 'public' as $$
begin
  if not public.is_admin() then raise exception 'NOT_ADMIN'; end if;
  if target = auth.uid() then raise exception 'SELF'; end if;
  update public.profiles set deleted_at = null, visible = true, status = 'approved' where id = target;
  update auth.users set banned_until = null where id = target;
  return 'restored';
end $$;

create or replace function public.admin_remove_account(target uuid)
returns text language plpgsql security definer set search_path to 'public' as $$
declare admin_id uuid := auth.uid();
begin
  if not public.is_admin() then raise exception 'NOT_ADMIN'; end if;
  if target = admin_id then raise exception 'SELF'; end if;
  if not exists (select 1 from public.profiles where id = target) then raise exception 'NOT_FOUND'; end if;

  delete from public.story_views where viewer_id = target or story_id in (select id from public.stories where user_id = target);
  delete from public.story_hides where user_id = target or story_id in (select id from public.stories where user_id = target);
  delete from public.stories where user_id = target;

  delete from public.chat_hides where wave_id in (
    select id from public.waves w where (w.from_id = target or w.to_id = target)
      and not (w.from_id = admin_id or w.to_id = admin_id));
  delete from public.messages where wave_id in (
    select id from public.waves w where (w.from_id = target or w.to_id = target)
      and not (w.from_id = admin_id or w.to_id = admin_id));
  delete from public.waves w where (w.from_id = target or w.to_id = target)
      and not (w.from_id = admin_id or w.to_id = admin_id);

  delete from public.push_subs where user_id = target;

  update public.profiles set visible = false, deleted_at = now() where id = target;
  update auth.users set banned_until = 'infinity' where id = target;
  return 'removed';
end $$;

create or replace function public.admin_reports()
returns table (id uuid, created_at timestamptz, reason text, note text, reporter_name text, reported_name text, reported_id uuid)
language plpgsql security definer set search_path to 'public' as $$
begin
  if not public.is_admin() then raise exception 'NOT_ADMIN'; end if;
  return query
  select r.id, r.created_at, r.reason, r.note, coalesce(rp.name, ''), coalesce(dp.name, ''), r.reported_id
  from public.reports r
  left join public.profiles rp on rp.id = r.reporter_id
  left join public.profiles dp on dp.id = r.reported_id
  order by r.created_at desc
  limit 200;
end $$;

-- =========================================================
-- 7) حذف الحساب من صاحبه
-- =========================================================
create or replace function public.delete_my_account()
returns text language plpgsql security definer set search_path to 'public' as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'NO_SESSION'; end if;

  delete from public.story_views where viewer_id = me or story_id in (select id from public.stories where user_id = me);
  delete from public.story_hides where user_id = me or story_id in (select id from public.stories where user_id = me);
  delete from public.stories where user_id = me;

  delete from public.chat_hides where user_id = me or wave_id in (select id from public.waves where from_id = me or to_id = me);
  delete from public.message_hides where user_id = me or message_id in (select id from public.messages where from_id = me);
  delete from public.reactions where user_id = me or message_id in (select id from public.messages where from_id = me);
  delete from public.messages where from_id = me or wave_id in (select id from public.waves where from_id = me or to_id = me);
  delete from public.waves where from_id = me or to_id = me;

  delete from public.blocks where blocker_id = me or blocked_id = me;
  delete from public.reports where reporter_id = me or reported_id = me;
  delete from public.push_subs where user_id = me;

  delete from public.profiles where id = me;
  delete from auth.users where id = me;
  return 'deleted';
end $$;

-- =========================================================
-- 8) النشاط: «نشط الآن» و«كان نشط …»
-- =========================================================
create or replace function public.touch_presence() returns void
language sql security definer set search_path to 'public' as $$
  update public.profiles set last_seen_at = now() where id = auth.uid();
$$;

-- =========================================================
-- 9) الصلاحيات
-- =========================================================
revoke all on function public.admin_list_users() from public;
revoke all on function public.admin_set_status(uuid, text) from public;
revoke all on function public.admin_restore_account(uuid) from public;
revoke all on function public.admin_remove_account(uuid) from public;
revoke all on function public.admin_reports() from public;
revoke all on function public.delete_my_account() from public;

grant execute on function public.admin_list_users() to authenticated;
grant execute on function public.admin_set_status(uuid, text) to authenticated;
grant execute on function public.admin_restore_account(uuid) to authenticated;
grant execute on function public.admin_remove_account(uuid) to authenticated;
grant execute on function public.admin_reports() to authenticated;
grant execute on function public.delete_my_account() to authenticated;
grant execute on function public.touch_presence() to authenticated;

-- ملاحظة: الصور في Storage بتاعت الحساب المحذوف لازم تتمسح من الـStorage API أو من لوحة Supabase،
-- لأن SQL مبيوصلش لملفات الـStorage.
