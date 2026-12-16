-- =============================================================
-- 밀양 워케이션 모드 추가 SQL (v1, 2026-12-16)
-- Supabase 대시보드 > SQL Editor 에 전체 붙여넣고 1회 Run 하세요.
-- 기존 인더스트립 테이블·함수는 바꾸지 않고, 칸 2개와 함수 2개만 더합니다.
-- =============================================================
alter table participants add column if not exists program text not null default 'industrip';
alter table participants add column if not exists wk jsonb;

-- 워케이션 정보 읽기
create or replace function fn_w_get(p_token uuid)
returns json language plpgsql security definer as $$
declare v participants;
begin
  select * into v from participants where session_token = p_token and session_token is not null;
  if v.id is null then return json_build_object('error','bad_token'); end if;
  return json_build_object('program', v.program, 'wk', coalesce(v.wk, '{}'::jsonb));
end $$;

-- 워케이션 정보 저장 (행사 정보·지출·발급일·설문 임시저장) + 워케이션 참가자로 표시
create or replace function fn_w_save(p_token uuid, p_wk jsonb)
returns json language plpgsql security definer as $$
declare v participants;
begin
  select * into v from participants where session_token = p_token and session_token is not null;
  if v.id is null then return json_build_object('error','bad_token'); end if;
  if length(p_wk::text) > 200000 then return json_build_object('error','too_large'); end if;
  update participants set program = 'workation', wk = p_wk where id = v.id;
  return json_build_object('ok', true);
end $$;

grant execute on function fn_w_get(uuid) to anon;
grant execute on function fn_w_save(uuid, jsonb) to anon;
