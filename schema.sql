-- ============================================================
--  قريب — جداول قاعدة البيانات (Supabase)
--  شغّل الملف ده كله مرة واحدة من SQL Editor في Supabase.
-- ============================================================

-- 1) البروفايلات: صف واحد لكل مستخدم
create table if not exists public.profiles (
  id         uuid primary key references auth.users on delete cascade,
  name       text not null,
  email      text,
  year       text,
  reason     text,
  interests  text[] not null default '{}',
  faculty    text not null default 'cai-menoufia',
  created_at timestamptz not null default now()
);

-- 2) الـWaves: طلب تعارف من واحد لواحد
create table if not exists public.waves (
  id         uuid primary key default gen_random_uuid(),
  from_id    uuid not null references public.profiles(id) on delete cascade,
  to_id      uuid not null references public.profiles(id) on delete cascade,
  status     text not null default 'pending'
             check (status in ('pending', 'accepted', 'declined')),
  created_at timestamptz not null default now(),
  unique (from_id, to_id)
);

-- 3) الرسائل: جوه الشات المفتوح بس
create table if not exists public.messages (
  id         uuid primary key default gen_random_uuid(),
  wave_id    uuid not null references public.waves(id) on delete cascade,
  from_id    uuid not null references public.profiles(id) on delete cascade,
  text       text not null,
  created_at timestamptz not null default now()
);

create index if not exists waves_to_idx on public.waves (to_id, status);
create index if not exists waves_from_idx on public.waves (from_id, status);
create index if not exists messages_wave_idx on public.messages (wave_id, created_at);

-- ============================================================
--  الحماية (Row Level Security): كل واحد يشوف اللي يخصه بس
-- ============================================================
alter table public.profiles enable row level security;
alter table public.waves    enable row level security;
alter table public.messages enable row level security;

-- عمود الظهور: الطالب يقدر يخفي نفسه من اكتشف
alter table public.profiles add column if not exists visible boolean not null default true;

-- هل المستخدم شاف مقدمة التطبيق؟ بيخليها تظهر مرة واحدة بس.
alter table public.profiles add column if not exists onboarded boolean not null default false;

-- دالة صغيرة ترجع كلية وسبب اللي داخل (security definer عشان نتجنب الـrecursion)
create or replace function public.my_scope()
returns table(faculty text, reason text)
language sql stable security definer set search_path = public
as $$
  select p.faculty, p.reason from public.profiles p where p.id = auth.uid();
$$;

-- البروفايلات: تشوف نفسك دايمًا، وغيرك بس لو في نفس الكلية ونفس السبب وهو ظاهر
drop policy if exists "profiles readable" on public.profiles;
create policy "profiles readable" on public.profiles
  for select to authenticated using (
    id = auth.uid()
    or (
      visible
      and faculty = (select s.faculty from public.my_scope() s)
      and reason is not distinct from (select s.reason from public.my_scope() s)
      -- المحظور مايشوفش اللي حظره (ولا العكس)، حتى لو نفس الكلية ونفس السبب
      and not exists (
        select 1 from public.blocks b
        where (b.blocker_id = auth.uid() and b.blocked_id = profiles.id)
           or (b.blocker_id = profiles.id and b.blocked_id = auth.uid())
      )
    )
  );

drop policy if exists "profiles update own" on public.profiles;
create policy "profiles update own" on public.profiles
  for update to authenticated using (auth.uid() = id) with check (auth.uid() = id);

-- الـWaves: اللي بعتها أو اللي جاتله بس
drop policy if exists "waves read mine" on public.waves;
create policy "waves read mine" on public.waves
  for select to authenticated
  using (auth.uid() = from_id or auth.uid() = to_id);

drop policy if exists "waves insert mine" on public.waves;
create policy "waves insert mine" on public.waves
  for insert to authenticated with check (auth.uid() = from_id);

-- الرد على الطلب من صاحب الطلب بس (قبول أو رفض)
drop policy if exists "waves answer mine" on public.waves;
create policy "waves answer mine" on public.waves
  for update to authenticated
  using (auth.uid() = to_id) with check (auth.uid() = to_id);

-- الرسائل: طرفين الشات المفتوح بس
drop policy if exists "messages read chat" on public.messages;
create policy "messages read chat" on public.messages
  for select to authenticated using (
    exists (
      select 1 from public.waves w
      where w.id = wave_id
        and w.status = 'accepted'
        and (w.from_id = auth.uid() or w.to_id = auth.uid())
    )
  );

drop policy if exists "messages insert chat" on public.messages;
create policy "messages insert chat" on public.messages
  for insert to authenticated with check (
    from_id = auth.uid()
    and exists (
      select 1 from public.waves w
      where w.id = wave_id
        and w.status = 'accepted'
        and (w.from_id = auth.uid() or w.to_id = auth.uid())
    )
  );

-- ============================================================
--  أول ما حد يعمل حساب، نعمل له بروفايل أوتوماتيك
-- ============================================================
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  insert into public.profiles (id, name, email, year, reason, interests, faculty, onboarded)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'name', ''),
    new.email,
    new.raw_user_meta_data->>'year',
    new.raw_user_meta_data->>'reason',
    coalesce((select array_agg(value) from jsonb_array_elements_text(new.raw_user_meta_data->'interests')), '{}'),
    coalesce(new.raw_user_meta_data->>'faculty', 'cai-menoufia'),
    true
  );
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- مؤشر القراءة: عمود واحد على الرسالة + سياسة بتسمح للطرف التاني يعلّمها مقروءة
alter table public.messages add column if not exists seen boolean not null default false;

drop policy if exists "messages mark seen" on public.messages;
create policy "messages mark seen" on public.messages
  for update to authenticated using (
    from_id <> auth.uid()
    and exists (
      select 1 from public.waves w
      where w.id = wave_id
        and w.status = 'accepted'
        and (w.from_id = auth.uid() or w.to_id = auth.uid())
    )
  ) with check (
    from_id <> auth.uid()
    and exists (
      select 1 from public.waves w
      where w.id = wave_id
        and w.status = 'accepted'
        and (w.from_id = auth.uid() or w.to_id = auth.uid())
    )
  );

-- ============================================================
-- إشعارات الويب: اشتراكات الأجهزة + الدوال اللي السيرفر بيستخدمها
-- ============================================================
-- اشتراكات الإشعارات
create table if not exists public.push_subs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now()
);

alter table public.push_subs enable row level security;

drop policy if exists "push subs own" on public.push_subs;
create policy "push subs own" on public.push_subs
  for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- حفظ اشتراك الجهاز (وبيتنقل للمستخدم الحالي لو نفس الجهاز)
create or replace function public.save_push_sub(p_endpoint text, p_p256dh text, p_auth text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return; end if;
  insert into public.push_subs (user_id, endpoint, p256dh, auth)
  values (auth.uid(), p_endpoint, p_p256dh, p_auth)
  on conflict (endpoint) do update
    set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth;
end $$;

-- مين المفروض يوصله إشعار الشات ده
create or replace function public.push_targets(p_wave uuid)
returns table(endpoint text, p256dh text, auth text, from_name text, preview text)
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  w public.waves;
  other uuid;
  sname text;
  prev text;
begin
  if me is null then return; end if;
  select * into w from public.waves where id = p_wave;
  if w.id is null then return; end if;
  if w.from_id <> me and w.to_id <> me then return; end if;
  if w.status = 'accepted' then
    other := case when w.from_id = me then w.to_id else w.from_id end;
  elsif w.status = 'pending' and w.from_id = me then
    other := w.to_id;
  else
    return;
  end if;
  select p.name into sname from public.profiles p where p.id = me;
  select m.text into prev from public.messages m where m.wave_id = p_wave order by m.created_at desc limit 1;
  return query
    select ps.endpoint, ps.p256dh, ps.auth, coalesce(sname, 'حد'), coalesce(prev, '')
    from public.push_subs ps
    where ps.user_id = other;
end $$;

-- ============================================================
-- ريأكشنز الشات: صف واحد لكل (رسالة + مستخدم)
-- ============================================================
create table if not exists public.reactions (
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null references public.messages(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  emoji text not null check (char_length(emoji) between 1 and 8),
  created_at timestamptz not null default now(),
  unique (message_id, user_id)
);
create index if not exists reactions_message_idx on public.reactions (message_id);
alter table public.reactions enable row level security;

drop policy if exists "reactions read" on public.reactions;
create policy "reactions read" on public.reactions for select to authenticated using (
  exists (
    select 1 from public.messages m join public.waves w on w.id = m.wave_id
    where m.id = message_id and w.status = 'accepted' and (w.from_id = auth.uid() or w.to_id = auth.uid())
  )
);

drop policy if exists "reactions insert own" on public.reactions;
create policy "reactions insert own" on public.reactions for insert to authenticated with check (
  user_id = auth.uid() and exists (
    select 1 from public.messages m join public.waves w on w.id = m.wave_id
    where m.id = message_id and w.status = 'accepted' and (w.from_id = auth.uid() or w.to_id = auth.uid())
  )
);

drop policy if exists "reactions update own" on public.reactions;
create policy "reactions update own" on public.reactions for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists "reactions delete own" on public.reactions;
create policy "reactions delete own" on public.reactions for delete to authenticated using (user_id = auth.uid());

-- حذف الرسايل والمحادثات
alter table public.messages add column if not exists deleted_at timestamptz;

drop policy if exists "messages delete own" on public.messages;
create policy "messages delete own" on public.messages
 for update to authenticated using (from_id = auth.uid()) with check (from_id = auth.uid());

create table if not exists public.message_hides (
  message_id uuid not null references public.messages(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (message_id, user_id)
);
alter table public.message_hides enable row level security;
drop policy if exists "message hides own" on public.message_hides;
create policy "message hides own" on public.message_hides for all to authenticated
 using (user_id = auth.uid()) with check (user_id = auth.uid());

create table if not exists public.chat_hides (
  wave_id uuid not null references public.waves(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  hidden_at timestamptz not null default now(),
  primary key (wave_id, user_id)
);
alter table public.chat_hides enable row level security;
drop policy if exists "chat hides own" on public.chat_hides;
create policy "chat hides own" on public.chat_hides for all to authenticated
 using (user_id = auth.uid()) with check (user_id = auth.uid());

-- اللي عنده اتصال مقبول يقدر يقرا بروفايل التاني حتى لو مخفي من اكتشف
drop policy if exists "profiles read connected" on public.profiles;
create policy "profiles read connected" on public.profiles for select to authenticated using (
  exists (
    select 1 from public.waves w
    where w.status = 'accepted'
      and ((w.from_id = auth.uid() and w.to_id = profiles.id) or (w.to_id = auth.uid() and w.from_id = profiles.id))
  )
);

-- ============================================================
--  الحظر والإبلاغ
-- ============================================================

create table if not exists public.blocks (
  blocker_id uuid not null references public.profiles(id) on delete cascade,
  blocked_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id)
);
alter table public.blocks enable row level security;

drop policy if exists "blocks add" on public.blocks;
create policy "blocks add" on public.blocks for insert to authenticated
  with check (auth.uid() = blocker_id and blocker_id <> blocked_id);

drop policy if exists "blocks read" on public.blocks;
create policy "blocks read" on public.blocks for select to authenticated
  using (auth.uid() = blocker_id or auth.uid() = blocked_id);

drop policy if exists "blocks remove" on public.blocks;
create policy "blocks remove" on public.blocks for delete to authenticated
  using (auth.uid() = blocker_id);

-- اللي حظر حد لازم يقدر يقرا اسمه عشان يشيله من قايمة المحظورين
drop policy if exists "profiles read blocked" on public.profiles;
create policy "profiles read blocked" on public.profiles for select to authenticated using (
  exists (select 1 from public.blocks b where b.blocker_id = auth.uid() and b.blocked_id = profiles.id)
);

create table if not exists public.reports (
  id uuid not null default gen_random_uuid() primary key,
  reporter_id uuid not null references public.profiles(id) on delete cascade,
  reported_id uuid not null references public.profiles(id) on delete cascade,
  reason text not null,
  note text,
  created_at timestamptz not null default now()
);
alter table public.reports enable row level security;

drop policy if exists "reports add" on public.reports;
create policy "reports add" on public.reports for insert to authenticated
  with check (auth.uid() = reporter_id and reporter_id <> reported_id);
