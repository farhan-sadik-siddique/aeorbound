-- ============================================================
-- AEORBOUND: STAGE 2.6.2 BUCKET LIST CRDT (HLC + POSITION_KEY)
-- File: supabase/v2_6_crdt.sql
--
-- Additive and idempotent: safe to run once or re-run.
-- Does NOT modify frozen Stage 2.0 SQL files.
--
-- Rules:
--   - public.bucket_merge(p_ops jsonb) derives couple_id exclusively from
--     public.my_couple_id() and never trusts client-supplied couple_id.
--   - Applies highest HLC per field (title, notes, status, position_key)
--     with add-wins semantics (added_hlc vs deleted_hlc).
--   - Updates deleted_at on tombstone delete so existing search_embeddings
--     cleanup trigger trg_bucket_items_soft_delete_embedding fires.
-- ============================================================

begin;

-- ------------------------------------------------------------
-- 1. ADD CRDT METADATA COLUMNS TO public.bucket_items
-- ------------------------------------------------------------
alter table public.bucket_items
  add column if not exists position_key text;

alter table public.bucket_items
  add column if not exists title_hlc text;

alter table public.bucket_items
  add column if not exists notes_hlc text;

alter table public.bucket_items
  add column if not exists status_hlc text;

alter table public.bucket_items
  add column if not exists position_hlc text;

alter table public.bucket_items
  add column if not exists added_hlc text;

alter table public.bucket_items
  add column if not exists deleted_hlc text;

-- Backfill position_key deterministically for pre-existing rows
update public.bucket_items
set position_key = lpad(greatest(0, least(999999, floor(position)::int))::text, 6, '0')
where position_key is null;

-- Backfill HLC columns for pre-existing rows using created_at/updated_at epoch ms
update public.bucket_items
set
  title_hlc = coalesce(title_hlc, lpad(greatest(0, floor(extract(epoch from updated_at) * 1000)::bigint)::text, 15, '0') || ':00000:server'),
  notes_hlc = coalesce(notes_hlc, lpad(greatest(0, floor(extract(epoch from updated_at) * 1000)::bigint)::text, 15, '0') || ':00000:server'),
  status_hlc = coalesce(status_hlc, lpad(greatest(0, floor(extract(epoch from updated_at) * 1000)::bigint)::text, 15, '0') || ':00000:server'),
  position_hlc = coalesce(position_hlc, lpad(greatest(0, floor(extract(epoch from updated_at) * 1000)::bigint)::text, 15, '0') || ':00000:server'),
  added_hlc = coalesce(added_hlc, lpad(greatest(0, floor(extract(epoch from created_at) * 1000)::bigint)::text, 15, '0') || ':00000:server'),
  deleted_hlc = case
    when deleted_hlc is not null then deleted_hlc
    when deleted_at is not null then lpad(greatest(0, floor(extract(epoch from deleted_at) * 1000)::bigint)::text, 15, '0') || ':00001:server'
    else null
  end
where title_hlc is null
   or notes_hlc is null
   or status_hlc is null
   or position_hlc is null
   or added_hlc is null;

create index if not exists idx_bucket_items_couple_pos_key
  on public.bucket_items (couple_id, position_key asc, id asc)
  where deleted_at is null;

-- ------------------------------------------------------------
-- 2. RPC: public.bucket_merge(p_ops jsonb)
-- ------------------------------------------------------------
create or replace function public.bucket_merge(p_ops jsonb)
returns setof public.bucket_items
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := auth.uid();
  v_couple uuid := public.my_couple_id();
  v_hlc_re constant text := '^[0-9]{15}:[0-9]{5}:[A-Za-z0-9_-]{1,64}$';
  v_uuid_re constant text := '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$';
  v_op jsonb;
  v_id uuid;
  v_title text;
  v_title_hlc text;
  v_notes text;
  v_notes_hlc text;
  v_status text;
  v_status_hlc text;
  v_pos_key text;
  v_pos_hlc text;
  v_added_hlc text;
  v_deleted_hlc text;
  v_existing public.bucket_items;
  v_next_title text;
  v_next_title_hlc text;
  v_next_notes text;
  v_next_notes_hlc text;
  v_next_status text;
  v_next_status_hlc text;
  v_next_pos_key text;
  v_next_pos_hlc text;
  v_next_added_hlc text;
  v_next_deleted_hlc text;
  v_next_deleted_at timestamptz;
  v_touched_ids uuid[] := '{}';
begin
  if v_user is null or v_couple is null then
    raise exception 'Authentication and couple membership required';
  end if;

  if p_ops is null or jsonb_typeof(p_ops) <> 'array' then
    raise exception 'p_ops must be a JSON array';
  end if;

  if jsonb_array_length(p_ops) > 200 then
    raise exception 'p_ops exceeds maximum batch size of 200';
  end if;

  for v_op in select * from jsonb_array_elements(p_ops)
  loop
    if jsonb_typeof(v_op) <> 'object' then
      raise exception 'Each CRDT op must be a JSON object';
    end if;

    if coalesce(v_op->>'id', '') !~ v_uuid_re then
      raise exception 'Invalid bucket item id in CRDT op';
    end if;
    v_id := (v_op->>'id')::uuid;

    v_title := trim(coalesce(v_op->>'title', ''));
    v_title_hlc := coalesce(v_op->>'title_hlc', '');
    if char_length(v_title) < 1 or char_length(v_title) > 120 then
      raise exception 'Bucket item title must be between 1 and 120 characters';
    end if;
    if v_title_hlc !~ v_hlc_re then
      raise exception 'Invalid title_hlc format';
    end if;

    v_notes := case when v_op ? 'notes' and jsonb_typeof(v_op->'notes') <> 'null' then v_op->>'notes' else null end;
    v_notes_hlc := coalesce(v_op->>'notes_hlc', '');
    if v_notes is not null and char_length(v_notes) > 500 then
      raise exception 'Bucket item notes exceed 500 characters';
    end if;
    if v_notes_hlc !~ v_hlc_re then
      raise exception 'Invalid notes_hlc format';
    end if;

    v_status := coalesce(v_op->>'status', '');
    v_status_hlc := coalesce(v_op->>'status_hlc', '');
    if v_status not in ('open', 'done') then
      raise exception 'Invalid bucket item status: %', v_status;
    end if;
    if v_status_hlc !~ v_hlc_re then
      raise exception 'Invalid status_hlc format';
    end if;

    v_pos_key := coalesce(v_op->>'position_key', '');
    v_pos_hlc := coalesce(v_op->>'position_hlc', '');
    if char_length(v_pos_key) < 1 or char_length(v_pos_key) > 128 or v_pos_key !~ '^[0-9a-z]+$' then
      raise exception 'Invalid position_key format';
    end if;
    if v_pos_hlc !~ v_hlc_re then
      raise exception 'Invalid position_hlc format';
    end if;

    v_added_hlc := coalesce(v_op->>'added_hlc', '');
    if v_added_hlc !~ v_hlc_re then
      raise exception 'Invalid added_hlc format';
    end if;

    v_deleted_hlc := case
      when v_op ? 'deleted_hlc' and jsonb_typeof(v_op->'deleted_hlc') <> 'null'
      then v_op->>'deleted_hlc'
      else null
    end;
    if v_deleted_hlc is not null and v_deleted_hlc !~ v_hlc_re then
      raise exception 'Invalid deleted_hlc format';
    end if;

    select * into v_existing
    from public.bucket_items
    where id = v_id
    for update;

    if v_existing.id is not null and v_existing.couple_id <> v_couple then
      raise exception 'Cross-couple bucket item overwrite rejected';
    end if;

    if v_existing.id is null then
      v_next_deleted_at := case
        when v_deleted_hlc is not null and v_deleted_hlc > v_added_hlc then now()
        else null
      end;

      insert into public.bucket_items (
        id, couple_id, title, notes, status, done_at, position, position_key,
        created_by, title_hlc, notes_hlc, status_hlc, position_hlc,
        added_hlc, deleted_hlc, deleted_at
      ) values (
        v_id, v_couple, v_title, v_notes, v_status,
        case when v_status = 'done' then now() else null end,
        0, v_pos_key, v_user,
        v_title_hlc, v_notes_hlc, v_status_hlc, v_pos_hlc,
        v_added_hlc, v_deleted_hlc, v_next_deleted_at
      );
    else
      if v_title_hlc > coalesce(v_existing.title_hlc, '')
         or (v_title_hlc = coalesce(v_existing.title_hlc, '') and v_title > coalesce(v_existing.title, '')) then
        v_next_title := v_title;
        v_next_title_hlc := v_title_hlc;
      else
        v_next_title := v_existing.title;
        v_next_title_hlc := v_existing.title_hlc;
      end if;

      if v_notes_hlc > coalesce(v_existing.notes_hlc, '')
         or (v_notes_hlc = coalesce(v_existing.notes_hlc, '') and coalesce(v_notes, '') > coalesce(v_existing.notes, '')) then
        v_next_notes := v_notes;
        v_next_notes_hlc := v_notes_hlc;
      else
        v_next_notes := v_existing.notes;
        v_next_notes_hlc := v_existing.notes_hlc;
      end if;

      if v_status_hlc > coalesce(v_existing.status_hlc, '')
         or (v_status_hlc = coalesce(v_existing.status_hlc, '') and v_status > coalesce(v_existing.status, '')) then
        v_next_status := v_status;
        v_next_status_hlc := v_status_hlc;
      else
        v_next_status := v_existing.status;
        v_next_status_hlc := v_existing.status_hlc;
      end if;

      if v_pos_hlc > coalesce(v_existing.position_hlc, '')
         or (v_pos_hlc = coalesce(v_existing.position_hlc, '') and v_pos_key > coalesce(v_existing.position_key, '')) then
        v_next_pos_key := v_pos_key;
        v_next_pos_hlc := v_pos_hlc;
      else
        v_next_pos_key := v_existing.position_key;
        v_next_pos_hlc := v_existing.position_hlc;
      end if;

      v_next_added_hlc := greatest(coalesce(v_existing.added_hlc, ''), v_added_hlc);
      if v_existing.deleted_hlc is null then
        v_next_deleted_hlc := v_deleted_hlc;
      elsif v_deleted_hlc is null then
        v_next_deleted_hlc := v_existing.deleted_hlc;
      else
        v_next_deleted_hlc := greatest(v_existing.deleted_hlc, v_deleted_hlc);
      end if;

      v_next_deleted_at := case
        when v_next_deleted_hlc is not null and v_next_deleted_hlc > v_next_added_hlc
        then coalesce(v_existing.deleted_at, now())
        else null
      end;

      update public.bucket_items
      set
        title = v_next_title,
        title_hlc = v_next_title_hlc,
        notes = v_next_notes,
        notes_hlc = v_next_notes_hlc,
        status = v_next_status,
        status_hlc = v_next_status_hlc,
        done_at = case
          when v_next_status = 'done' then coalesce(v_existing.done_at, now())
          else null
        end,
        position_key = v_next_pos_key,
        position_hlc = v_next_pos_hlc,
        added_hlc = v_next_added_hlc,
        deleted_hlc = v_next_deleted_hlc,
        deleted_at = v_next_deleted_at
      where id = v_id;
    end if;

    v_touched_ids := array_append(v_touched_ids, v_id);
  end loop;

  return query
  select *
  from public.bucket_items
  where couple_id = v_couple
    and id = any(v_touched_ids);
end;
$$;

-- ------------------------------------------------------------
-- 3. EXPLICIT GRANTS
-- ------------------------------------------------------------
revoke execute on function public.bucket_merge(jsonb) from public, anon, authenticated;
grant execute on function public.bucket_merge(jsonb) to authenticated;

commit;
