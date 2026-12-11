-- Youth guidelines survey v3 (19 questions).
-- Adds the politics questions and the political party guided response (Q12-14),
-- removes "Unable to assess" options, and takes the response counter off the page.
--
-- Run once in the Supabase SQL editor, after 006_youth_guidelines_survey.sql.
-- Existing rows are kept; new submissions must be survey version v3.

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
  if coalesce(payload->>'surveyVersion', '') <> 'youth-guidelines-review-v3' then
    raise exception 'This survey version is no longer accepting responses.' using errcode = '22023';
  end if;
  if coalesce(payload->>'complete', 'false') <> 'true' then
    raise exception 'Please complete all 19 questions.' using errcode = '22023';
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
  if v_responses is null or jsonb_typeof(v_responses) <> 'array' or jsonb_array_length(v_responses) <> 19 then
    raise exception 'Please complete all 19 questions.' using errcode = '22023';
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
      raise exception 'Please complete all 19 questions.' using errcode = '22023';
    end if;
    if jsonb_typeof(v_answer) = 'string' and (btrim(v_answer #>> '{}') = '' or char_length(v_answer #>> '{}') > 2000) then
      raise exception 'Please complete all 19 questions.' using errcode = '22023';
    end if;
    if v_item->>'type' = 'party' and not (
         jsonb_typeof(v_answer) = 'object'
         and v_answer->>'member' in ('Yes', 'No', 'Prefer not to say')
         and (v_answer->>'member' <> 'Yes' or (
               jsonb_typeof(v_answer->'decisions') = 'array'
               and jsonb_array_length(v_answer->'decisions') between 1 and 5
               and char_length(coalesce(v_answer->>'voice', '')) between 1 and 200))) then
      raise exception 'Please complete the political party question.' using errcode = '22023';
    end if;
    if jsonb_typeof(v_answer) = 'array' and (jsonb_array_length(v_answer) < 1 or jsonb_array_length(v_answer) > 3) then
      raise exception 'Choose between one and three options.' using errcode = '22023';
    end if;
  end loop;

  if (select array_agg(x order by x) from unnest(v_ids) x) <> (select array_agg(g) from generate_series(1, 19) g) then
    raise exception 'Please complete all 19 questions.' using errcode = '22023';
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

-- The response count is no longer public: remove the function anon could call.
drop function if exists public.youth_guidelines_response_count(text);

revoke all on function public.submit_youth_guidelines_response(jsonb) from public;
grant execute on function public.submit_youth_guidelines_response(jsonb) to anon, authenticated;

-- Count responses yourself (dashboard SQL editor):
-- select survey_version, count(*) from public.youth_guidelines_responses group by 1;
