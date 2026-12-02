-- 018: production hotfix (2026-12-02). Supabase loads the `safeupdate` extension in every REST API (PostgREST) session; it
-- rejects UPDATE/DELETE statements without a WHERE clause ("UPDATE requires a WHERE clause", SQLSTATE 21000 -> HTTP 400),
-- also inside SECURITY DEFINER functions. aml._generate (012) updates its own temporary candidate table with six
-- unqualified UPDATEs, so every exam/practice generation failed for real users while local tests, the Management-API
-- checks and the stress runs (none of which load safeupdate) passed. Identical function, with `where true` added to
-- those six statements (same semantics). Regression check: tools/check_safeupdate.py (run by the pytest suite).

create or replace function aml._generate(p_user uuid, p_chapter text, p_mode text, p_seed bigint, p_n int, p_filters jsonb default '{}'::jsonb)
returns jsonb language plpgsql as $$
declare
  ch aml.chapters; v_unlocked text[]; v_passed text[]; v_now timestamptz := now();
  v_recent interval := make_interval(days => coalesce((aml._cfg('selection')->>'recent_days')::int, 7));
  v_mix jsonb; v_theory int; v_use_mix boolean := true;
  n_prev int := 0; n_cur int := p_n;
  tE int; tM int; tA int; tT int; tP int;
  cE int := 0; cM int := 0; cA int := 0; cT int := 0; cP int := 0;
  v_first boolean; phases jsonb := '[]'::jsonb; ph jsonb; want int; got int;
  v_topics text[] := '{}'; v_fams text[] := '{}'; v_excl text[] := '{}'; v_ids text[] := '{}';
  pick record; v_pos int := 0; v_fallbacks text[] := '{}'; v_phase_log jsonb := '[]'::jsonb;
  v_cap int := null; v_minmod int; v_last_ch text;
  v_related text[]; v_topic_bonus int := 25;
  v_cats text[]; v_chcount jsonb := '{}'::jsonb; v_prevcount jsonb := '{}'::jsonb; v_curtopics text[] := '{}';
begin
  select * into ch from aml.chapters where id = p_chapter;
  v_unlocked := aml._unlocked(p_user);
  v_passed := aml._passed(p_user);

  -- ---------------- targets
  if p_mode = 'exam' then
    v_mix := aml._cfg('difficulty_mix')->ch.stage;
    v_theory := (aml._cfg('theory_pct')->>ch.stage)::int;
    if p_chapter <> 'FINAL' then
      n_prev := round(p_n * (1 - ch.current_share));     -- round half away from zero; n_cur gets the remainder
      n_cur := p_n - n_prev;
    end if;
  else
    v_use_mix := false;
  end if;
  if v_use_mix then
    tE := round(p_n * (v_mix->>0)::numeric / 100); tM := round(p_n * (v_mix->>1)::numeric / 100); tA := p_n - tE - tM;
    tT := round(p_n * v_theory::numeric / 100); tP := p_n - tT;
  end if;

  select array_agg(distinct r) into v_related from aml.concepts c, unnest(c.related) r where c.chapter_id = p_chapter;
  select ex.chapter_id into v_last_ch from aml.exam_attempts ex
   where ex.user_id = p_user and ex.chapter_id <> 'FINAL' order by ex.last_activity_at desc limit 1;

  -- ---------------- candidate pool
  drop table if exists _aml_cand;
  create temp table _aml_cand on commit drop as
  select s.question_id qid, s.version ver, s.chapter_id, c.ord ch_ord, (s.chapter_id = p_chapter) is_cur, s.family_id, s.concept_id,
         s.topic_id, aml._band(s.difficulty) band, s.kind, s.importance, s.qtype, s.article, s.difficulty, s.cross_chapter,
         (h.exposures > 0) is not true as q_unseen, h.last_seen_at q_last_seen, h.last_result q_last_result,
         coalesce(m.exposures, 0) c_exp,
         (coalesce(m.incorrect, 0) + coalesce(m.timeouts, 0) > 0 and coalesce(m.consec_correct, 0) = 0) c_failed,
         (coalesce(m.incorrect, 0) + coalesce(m.timeouts, 0) > 0) c_ever_failed,
         aml._mastery_value(m.ewma, cardinality(m.distinct_correct_questions), m.max_difficulty_correct, m.last_correct_at, m.sr_stage, m.exposures, v_now) c_mastery,
         (m.next_review_at is not null and m.next_review_at <= v_now) c_due,
         (s.concept_id = any(coalesce(v_related, '{}'))) related,
         s.exclusive_with excl, ''::text cat, 0::numeric prio, (aml._h(p_seed, s.question_id) % 40)::int jitter, null::int chosen
  from aml.servable_questions s
  join aml.chapters c on c.id = s.chapter_id
  left join aml.student_question_history h on h.user_id = p_user and h.question_id = s.question_id
  left join aml.student_concept_mastery m on m.user_id = p_user and m.concept_id = s.concept_id
  where s.required_chapters <@ v_unlocked
    and case
      when p_mode = 'exam' and p_chapter = 'FINAL' then s.chapter_id <> 'FINAL'
      when p_mode = 'exam' then s.chapter_id = p_chapter or (s.chapter_id = any(v_passed) and c.ord < ch.ord)
      else s.chapter_id = any(v_unlocked)
        and (p_filters->'chapters' is null or s.chapter_id in (select jsonb_array_elements_text(p_filters->'chapters')))
        and (p_filters->'articles' is null or s.article in (select jsonb_array_elements_text(p_filters->'articles')))
        and (p_filters->'topics' is null or s.topic_id in (select jsonb_array_elements_text(p_filters->'topics')))
        and (p_filters->'difficulties' is null or s.difficulty in (select (jsonb_array_elements_text(p_filters->'difficulties'))::int))
        and (p_filters->'types' is null or s.qtype in (select jsonb_array_elements_text(p_filters->'types')))
        and (p_filters->'kinds' is null or s.kind in (select jsonb_array_elements_text(p_filters->'kinds')))
    end;

  if p_mode = 'mistakes' then delete from _aml_cand where not c_ever_failed; end if;

  -- ---------------- categories and base priorities
  if p_mode = 'exam' and p_chapter <> 'FINAL' then
    update _aml_cand set cat = case when not is_cur then 'previous' when c_failed then 'failed' when c_exp > 0 then 'reinforce' else 'new' end where true;
    update _aml_cand set prio = case cat
      when 'new' then 100 + importance * 5
      when 'failed' then (case when q_unseen then 100 when q_last_seen < v_now - v_recent then 40 else -50 end)
      when 'reinforce' then (case when q_unseen then 100 when q_last_seen < v_now - v_recent then 40 else -50 end) + (100 - coalesce(c_mastery, 0)) * 0.2
      else 40 * c_failed::int + 30 * c_due::int + (100 - coalesce(c_mastery, 50)) * 0.3 + importance * 5 + 15 * related::int
           + 20 * q_unseen::int - 40 * (not q_unseen and q_last_seen > v_now - v_recent)::int
      end where true;
  elsif p_mode = 'exam' then  -- FINAL
    update _aml_cand set cat = 'final',
      prio = 30 * c_failed::int + 20 * c_due::int + (100 - coalesce(c_mastery, 50)) * 0.3 + importance * 5 + 25 * q_unseen::int
             - 40 * (not q_unseen and q_last_seen > v_now - v_recent)::int + 10 * cross_chapter::int where true;
  elsif p_mode = 'review' then
    update _aml_cand set cat = 'review',
      prio = 50 * c_due::int + 40 * c_failed::int + (100 - coalesce(c_mastery, 50)) * 0.4 + 15 * (chapter_id = v_last_ch)::int
             + 10 * q_unseen::int - 30 * (not q_unseen and q_last_seen > v_now - interval '1 day')::int where true;
  elsif p_mode = 'mistakes' then
    update _aml_cand set cat = 'mistakes',
      prio = 60 * q_unseen::int + 40 * c_failed::int + 20 * (q_last_result in ('incorrect', 'timeout'))::int
             - 40 * (not q_unseen and q_last_seen > v_now - interval '1 day')::int where true;
  else
    update _aml_cand set cat = 'practice', prio = 50 * q_unseen::int + (100 - coalesce(c_mastery, 50)) * 0.2 where true;
  end if;

  -- ---------------- phases
  if p_mode = 'exam' and p_chapter <> 'FINAL' then
    v_first := not exists (select 1 from aml.exam_attempts a where a.user_id = p_user and a.chapter_id = p_chapter and a.mode = 'exam'
                           and a.status in ('completed','passed','failed','abandoned'));
    if v_first then
      phases := jsonb_build_array(jsonb_build_object('label','new','cats',jsonb_build_array('new'),'n',n_cur,'cur',true));
    else
      phases := jsonb_build_array(
        jsonb_build_object('label','failed','cats',jsonb_build_array('failed'),'n',round(n_cur * (aml._cfg('retry_mix')->>'failed')::numeric / 100),'cur',true),
        jsonb_build_object('label','reinforce','cats',jsonb_build_array('reinforce'),'n',round(n_cur * (aml._cfg('retry_mix')->>'reinforce')::numeric / 100),'cur',true));
      phases := phases || jsonb_build_object('label','new','cats',jsonb_build_array('new'),
        'n', n_cur - (phases->0->>'n')::int - (phases->1->>'n')::int,'cur',true);
    end if;
    -- documented fallback chain for the current chapter (only consumes what the phases above could not fill)
    phases := phases || jsonb_build_object('label','fallback_unseen','cats',jsonb_build_array('new','failed','reinforce'),'n',0,'cur',true,'fill',true,'unseen_only',true)
                     || jsonb_build_object('label','fallback_not_recent','cats',jsonb_build_array('new','failed','reinforce'),'n',0,'cur',true,'fill',true,'not_recent',true)
                     || jsonb_build_object('label','fallback_any','cats',jsonb_build_array('new','failed','reinforce'),'n',0,'cur',true,'fill',true);
    if n_prev > 0 then
      phases := phases || jsonb_build_object('label','previous','cats',jsonb_build_array('previous'),'n',n_prev,'cur',false);
    end if;
  elsif p_mode = 'exam' then
    v_minmod := coalesce((aml._cfg('final_exam')->>'min_per_module')::int, 4);
    v_cap := ceil(p_n * coalesce((aml._cfg('final_exam')->>'max_share_per_module')::numeric, 0.2));
    for ph in select jsonb_build_object('label','coverage_' || id,'cats',jsonb_build_array('final'),'n',v_minmod,'module',id)
              from aml.chapters where id <> 'FINAL' order by ord loop
      phases := phases || ph;
    end loop;
    phases := phases || jsonb_build_object('label','final_fill','cats',jsonb_build_array('final'),'n',p_n - 9 * v_minmod);
  else
    phases := jsonb_build_array(jsonb_build_object('label',p_mode,'cats',jsonb_build_array(p_mode),'n',p_n));
  end if;

  -- ---------------- greedy selection
  for ph in select value from jsonb_array_elements(phases) loop
    want := case when (ph->>'fill')::boolean then n_cur - (select count(*) from _aml_cand where chosen is not null and is_cur)
                 else (ph->>'n')::int end;
    got := 0;
    v_cats := array(select jsonb_array_elements_text(ph->'cats'));
    while got < want loop
      -- strong preference for new topics until the current-chapter coverage target is met
      v_topic_bonus := case when cardinality(v_curtopics) < ceil(n_cur / 3.0) then 70 else 15 end;
      select * into pick from _aml_cand c
      where c.chosen is null and c.cat = any(v_cats)
        and (ph->>'module' is null or c.chapter_id = ph->>'module')
        and (ph->>'cur' is null or c.is_cur = (ph->>'cur')::boolean)
        and (not coalesce((ph->>'unseen_only')::boolean, false) or c.q_unseen)
        and (not coalesce((ph->>'not_recent')::boolean, false) or c.q_unseen or c.q_last_seen < v_now - v_recent)
        and not (c.family_id = any(v_fams))
        and not (c.qid = any(v_excl)) and not (c.excl && v_ids)
        and (v_cap is null or coalesce((v_chcount->>c.chapter_id)::int, 0) < v_cap)
      order by c.prio
        + case when not v_use_mix then 0
               when (c.band = 'E' and cE < tE) or (c.band = 'M' and cM < tM) or (c.band = 'A' and cA < tA) then 35 else -35 end
        + case when not v_use_mix then 0
               when (c.kind = 'theory' and cT < tT) or (c.kind = 'practice' and cP < tP) then 30 else -30 end
        + case when c.topic_id = any(v_topics) then 0 else v_topic_bonus end
        - case when c.is_cur then 0 else 12 * coalesce((v_prevcount->>c.chapter_id)::int, 0) end
        + c.jitter desc, c.qid
      limit 1;
      if not found then
        -- last resort inside this phase: allow a second question from an already used family
        select * into pick from _aml_cand c
        where c.chosen is null and c.cat = any(v_cats)
          and (ph->>'module' is null or c.chapter_id = ph->>'module')
          and (ph->>'cur' is null or c.is_cur = (ph->>'cur')::boolean)
          and not (c.qid = any(v_excl)) and not (c.excl && v_ids)
          and coalesce((ph->>'fill')::boolean, false) and (ph->>'label') = 'fallback_any'
        order by c.prio + c.jitter desc, c.qid limit 1;
        if found then v_fallbacks := array_append(v_fallbacks, 'family_repeat'); else exit; end if;
      end if;
      update _aml_cand set chosen = v_pos where qid = pick.qid;
      v_pos := v_pos + 1; got := got + 1;
      v_topics := array_append(v_topics, pick.topic_id); v_fams := array_append(v_fams, pick.family_id);
      v_ids := array_append(v_ids, pick.qid); v_excl := v_excl || pick.excl;
      v_chcount := jsonb_set(v_chcount, array[pick.chapter_id], to_jsonb(coalesce((v_chcount->>pick.chapter_id)::int, 0) + 1));
      if not pick.is_cur then v_prevcount := jsonb_set(v_prevcount, array[pick.chapter_id], to_jsonb(coalesce((v_prevcount->>pick.chapter_id)::int, 0) + 1));
      elsif not (pick.topic_id = any(v_curtopics)) then v_curtopics := array_append(v_curtopics, pick.topic_id); end if;
      if pick.band = 'E' then cE := cE + 1; elsif pick.band = 'M' then cM := cM + 1; else cA := cA + 1; end if;
      if pick.kind = 'theory' then cT := cT + 1; else cP := cP + 1; end if;
    end loop;
    v_phase_log := v_phase_log || jsonb_build_object('phase', ph->>'label', 'wanted', want, 'got', got);
    if got < want and not coalesce((ph->>'fill')::boolean, false) then v_fallbacks := array_append(v_fallbacks, 'shortage_' || (ph->>'label')); end if;
  end loop;

  -- previous-chapter shortage: fill with current-chapter questions so the exam keeps its length (documented)
  if p_mode = 'exam' and p_chapter <> 'FINAL' and (select count(*) from _aml_cand where chosen is not null) < p_n then
    for pick in select * from _aml_cand c where c.chosen is null and c.is_cur and not (c.family_id = any(v_fams))
                and not (c.qid = any(v_excl)) and not (c.excl && v_ids)
                order by c.q_unseen desc, c.prio + c.jitter desc, c.qid
                limit p_n - (select count(*) from _aml_cand where chosen is not null) loop
      continue when pick.qid = any(v_excl) or pick.excl && v_ids;
      update _aml_cand set chosen = v_pos where qid = pick.qid; v_pos := v_pos + 1;
      v_fams := array_append(v_fams, pick.family_id); v_ids := array_append(v_ids, pick.qid); v_excl := v_excl || pick.excl;
      if pick.band = 'E' then cE := cE + 1; elsif pick.band = 'M' then cM := cM + 1; else cA := cA + 1; end if;
      if pick.kind = 'theory' then cT := cT + 1; else cP := cP + 1; end if;
      v_fallbacks := array_append(v_fallbacks, 'previous_replaced_by_current');
    end loop;
  end if;

  return jsonb_build_object(
    'items', coalesce((select jsonb_agg(jsonb_build_object('qid', qid, 'version', ver, 'is_current', is_cur, 'category',
                 case when cat = 'previous' then 'previous' else cat end, 'band', band, 'kind', kind, 'chapter_id', chapter_id,
                 'family_id', family_id, 'topic_id', topic_id)
               -- presentation order: gentle difficulty ramp, deterministic shuffle inside each band
               order by case band when 'E' then 0 when 'M' then 1 else 2 end, aml._h(p_seed, 'pos/' || qid))
               from _aml_cand where chosen is not null), '[]'::jsonb),
    'meta', jsonb_build_object('n', p_n, 'n_current', n_cur, 'n_previous', n_prev, 'first_attempt', v_first,
            'targets', case when v_use_mix then jsonb_build_object('E',tE,'M',tM,'A',tA,'theory',tT,'practice',tP) end,
            'achieved', jsonb_build_object('E',cE,'M',cM,'A',cA,'theory',cT,'practice',cP),
            -- supply = candidates usable without repeating a question seen within recent_days
            'supply', (select jsonb_build_object('E', count(*) filter (where band='E' and fresh), 'M', count(*) filter (where band='M' and fresh),
                        'A', count(*) filter (where band='A' and fresh), 'theory', count(*) filter (where kind='theory' and fresh),
                        'practice', count(*) filter (where kind='practice' and fresh), 'current', count(*) filter (where is_cur),
                        'previous', count(*) filter (where not is_cur), 'current_topics', count(distinct topic_id) filter (where is_cur and fresh))
                       from (select *, (q_unseen or q_last_seen < v_now - v_recent) fresh from _aml_cand) fc),
            'phases', v_phase_log, 'fallbacks', to_jsonb(v_fallbacks), 'unlocked', to_jsonb(v_unlocked), 'passed', to_jsonb(v_passed)));
end $$;
