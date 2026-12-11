-- Youth Engagement Guidelines review survey (hidden /youth-guidelines-review-2026/ page)
-- Backs app/public/youth-guidelines-review-2026/app.js.
--
-- Run once in the Supabase SQL editor.
--
-- Access rules: anonymous visitors cannot read or write the table directly.
-- They may only call two functions:
--   submit_youth_guidelines_response(payload) : validates and stores one completed response
--   youth_guidelines_response_count(p_version): returns the number of completed responses
-- Responses are read from the Supabase dashboard (service role bypasses RLS).

create table if not exists public.youth_guidelines_responses (
  id uuid primary key,                       -- receipt id generated in the browser
  survey_version text not null,
  document text,
  started_at timestamptz,
  completed_at timestamptz,
  responses jsonb not null,                  -- array of 16 { questionId, question, type, references, answer, context }
  received_at timestamptz not null default now(),
  constraint ygr_version_length check (char_length(survey_version) <= 80),
  constraint ygr_document_length check (document is null or char_length(document) <= 200),
  constraint ygr_responses_array check (jsonb_typeof(responses) = 'array'),
  constraint ygr_responses_size check (pg_column_size(responses) <= 98304)
);

create index if not exists youth_guidelines_responses_version_idx
  on public.youth_guidelines_responses (survey_version);

alter table public.youth_guidelines_responses enable row level security;
-- No policies on purpose: anon/authenticated have no direct table access.
revoke all on public.youth_guidelines_responses from anon, authenticated;

create or replace function public.submit_youth_guidelines_response(payload jsonb)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
  v_responses jsonb;
  v_item jsonb;
  v_answer jsonb;
  v_existing jsonb;
  v_ids int[] := '{}';
begin
  if payload is null or jsonb_typeof(payload) <> 'object' then
    raise exception 'Invalid response.' using errcode = '22023';
  end if;
  if pg_column_size(payload) > 98304 then
    raise exception 'Response too large.' using errcode = '22023';
  end if;
  if coalesce(payload->>'surveyVersion', '') <> 'youth-guidelines-review-v2' then
    raise exception 'This survey version is no longer accepting responses.' using errcode = '22023';
  end if;
  if coalesce(payload->>'complete', 'false') <> 'true' then
    raise exception 'Please complete all 16 questions.' using errcode = '22023';
  end if;

  begin
    v_id := (payload->>'id')::uuid;
  exception when others then
    raise exception 'Invalid receipt id.' using errcode = '22023';
  end;
  if v_id is null then
    raise exception 'Invalid receipt id.' using errcode = '22023';
  end if;

  v_responses := payload->'responses';
  if v_responses is null or jsonb_typeof(v_responses) <> 'array' or jsonb_array_length(v_responses) <> 16 then
    raise exception 'Please complete all 16 questions.' using errcode = '22023';
  end if;

  for v_item in select value from jsonb_array_elements(v_responses) loop
    if jsonb_typeof(v_item) <> 'object' or jsonb_typeof(v_item->'questionId') <> 'number' then
      raise exception 'Invalid question.' using errcode = '22023';
    end if;
    v_ids := v_ids || (v_item->>'questionId')::int;
    if char_length(coalesce(v_item->>'context', '')) > 2000 then
      raise exception 'Comments are limited to 2,000 characters.' using errcode = '22023';
    end if;
    v_answer := v_item->'answer';
    if v_answer is null or jsonb_typeof(v_answer) = 'null' then
      raise exception 'Please complete all 16 questions.' using errcode = '22023';
    end if;
    if jsonb_typeof(v_answer) = 'string' and (btrim(v_answer #>> '{}') = '' or char_length(v_answer #>> '{}') > 2000) then
      raise exception 'Please complete all 16 questions.' using errcode = '22023';
    end if;
    if jsonb_typeof(v_answer) = 'array' and (jsonb_array_length(v_answer) < 1 or jsonb_array_length(v_answer) > 3) then
      raise exception 'Choose between one and three options.' using errcode = '22023';
    end if;
  end loop;

  if (select array_agg(x order by x) from unnest(v_ids) x) <> (select array_agg(g) from generate_series(1, 16) g) then
    raise exception 'Please complete all 16 questions.' using errcode = '22023';
  end if;

  insert into public.youth_guidelines_responses (id, survey_version, document, started_at, completed_at, responses)
  values (
    v_id,
    payload->>'surveyVersion',
    left(payload->>'document', 200),
    case when payload->>'startedAt' ~ '^\d{4}-\d{2}-\d{2}T' then (payload->>'startedAt')::timestamptz end,
    case when payload->>'completedAt' ~ '^\d{4}-\d{2}-\d{2}T' then (payload->>'completedAt')::timestamptz end,
    v_responses
  )
  on conflict (id) do nothing;

  if not found then
    -- Same receipt submitted again: accept an identical retry, reject a different response.
    select responses into v_existing from public.youth_guidelines_responses where id = v_id;
    if v_existing is distinct from v_responses then
      raise exception 'A different response already uses this receipt. Download your answers and start a new draft.' using errcode = '23505';
    end if;
  end if;

  return v_id;
end;
$$;

create or replace function public.youth_guidelines_response_count(p_version text)
returns integer
language sql
stable
security definer
set search_path = public
as $$
  select count(*)::int from public.youth_guidelines_responses where survey_version = p_version;
$$;

revoke all on function public.submit_youth_guidelines_response(jsonb) from public;
revoke all on function public.youth_guidelines_response_count(text) from public;
grant execute on function public.submit_youth_guidelines_response(jsonb) to anon, authenticated;
grant execute on function public.youth_guidelines_response_count(text) to anon, authenticated;

-- Reading responses (dashboard SQL editor):
-- select id, received_at, r->>'questionId' as q, r->>'question' as question, r->'answer' as answer, r->>'context' as context
--   from public.youth_guidelines_responses, jsonb_array_elements(responses) r
--  order by received_at, (r->>'questionId')::int;
