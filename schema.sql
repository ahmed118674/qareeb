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
