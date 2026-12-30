-- Milestone 3: preview sites.
-- previews already exist (owner-only RLS). Here: timestamps, one preview per lead,
-- uploaded images, and the only public read path: functions that return ONE live
-- preview by slug (or "expired") and nothing else.

alter table previews
  add column created_at timestamptz not null default now(),
  add column updated_at timestamptz not null default now(),
  add constraint previews_template_check check (template in ('clinic', 'restaurant', 'service')),
  add constraint previews_slug_format check (slug ~ '^[A-Za-z0-9_-]{16,64}$');

create unique index previews_one_per_lead on previews (lead_id);
create trigger previews_updated_at before update on previews
  for each row execute function set_updated_at();

-- Uploaded images (my own photos). Stock images are referenced by URL in previews.content.
create table preview_images (
  id         uuid primary key default gen_random_uuid(),
  owner_id   uuid not null default auth.uid() references auth.users (id) on delete cascade,
  preview_id uuid not null references previews (id) on delete cascade,
  mime       text not null check (mime in ('image/webp', 'image/jpeg', 'image/png')),
  bytes      bytea not null check (octet_length(bytes) between 1 and 700000),
  created_at timestamptz not null default now()
);
create index preview_images_preview_idx on preview_images (preview_id);

alter table preview_images enable row level security;
create policy "preview_images owner select" on preview_images for select to authenticated using ((select auth.uid()) = owner_id);
create policy "preview_images owner insert" on preview_images for insert to authenticated with check ((select auth.uid()) = owner_id);
create policy "preview_images owner update" on preview_images for update to authenticated using ((select auth.uid()) = owner_id) with check ((select auth.uid()) = owner_id);
create policy "preview_images owner delete" on preview_images for delete to authenticated using ((select auth.uid()) = owner_id);

-- Public read: one preview by slug. Returns {"state":"live", template, content}
-- while live, {"state":"expired"} after expires_at, and null for drafts or unknown slugs.
-- Runs as the function owner so anon visitors never touch the tables directly.
create or replace function get_public_preview(p_slug text)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select case
    when p.status = 'live' and p.expires_at > now()
      then jsonb_build_object('state', 'live', 'template', p.template, 'content', p.content)
    when p.status in ('live', 'expired')
      then jsonb_build_object('state', 'expired')
    else null
  end
  from previews p
  where p.slug = p_slug
  limit 1;
$$;

-- Public image read: only images that belong to a live preview with this slug.
create or replace function get_public_preview_image(p_slug text, p_image_id uuid)
returns table (mime text, bytes bytea)
language sql
stable
security definer
set search_path = public
as $$
  select i.mime, i.bytes
  from preview_images i
  join previews p on p.id = i.preview_id
  where p.slug = p_slug and i.id = p_image_id and p.status = 'live' and p.expires_at > now();
$$;

-- Counts a view of a live preview. Returns nothing, changes nothing else.
create or replace function record_preview_view(p_slug text)
returns void
language sql
volatile
security definer
set search_path = public
as $$
  update previews set view_count = view_count + 1, last_viewed_at = now()
  where slug = p_slug and status = 'live' and expires_at > now();
$$;

revoke all on function get_public_preview(text) from public;
revoke all on function get_public_preview_image(text, uuid) from public;
revoke all on function record_preview_view(text) from public;
grant execute on function get_public_preview(text) to anon, authenticated;
grant execute on function get_public_preview_image(text, uuid) to anon, authenticated;
grant execute on function record_preview_view(text) to anon, authenticated;
