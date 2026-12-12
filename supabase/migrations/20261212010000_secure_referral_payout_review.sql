create or replace function public.review_referral_payout(
  p_payout_id uuid,
  p_action text,
  p_admin_id uuid,
  p_admin_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_payout public.referral_payout_requests%rowtype;
  v_action text := lower(btrim(coalesce(p_action, '')));
  v_note text := nullif(btrim(coalesce(p_admin_note, '')), '');
  v_next_status text;
begin
  if coalesce(current_setting('request.jwt.claim.role', true), '') <> 'service_role'
     and session_user not in ('postgres', 'supabase_admin') then
    raise exception 'Not authorized';
  end if;

  if p_payout_id is null or p_admin_id is null then
    raise exception 'Invalid payout review request';
  end if;

  if v_action not in ('under_review', 'approve', 'reject', 'paid') then
    raise exception 'Unsupported payout review action';
  end if;

  if length(coalesce(v_note, '')) > 1000 then
    raise exception 'Payout review note is too long';
  end if;

  if not exists (
    select 1
    from public.admin_master a
    where a.admin_id = p_admin_id
      and a.admin_role = 'super_admin'
      and a.is_active = true
      and coalesce(a.is_locked, false) = false
  ) then
    raise exception 'Active super administrator required';
  end if;

  select *
  into v_payout
  from public.referral_payout_requests
  where id = p_payout_id
  for update;

  if not found then
    raise exception 'Payout request not found';
  end if;

  if v_action = 'under_review' then
    if v_payout.status <> 'requested' then
      raise exception 'Only requested payouts can enter review';
    end if;
    v_next_status := 'under_review';
  elsif v_action = 'approve' then
    if v_payout.status not in ('requested', 'under_review') then
      raise exception 'Only requested or reviewed payouts can be approved';
    end if;
    v_next_status := 'approved';
  elsif v_action = 'reject' then
    if v_payout.status not in ('requested', 'under_review') then
      raise exception 'Only requested or reviewed payouts can be rejected';
    end if;
    v_next_status := 'rejected';
  else
    if v_payout.status <> 'approved' then
      raise exception 'Only approved payouts can be marked as paid';
    end if;
    v_next_status := 'paid';
  end if;

  update public.referral_payout_requests
  set status = v_next_status,
      reviewed_by = p_admin_id,
      reviewed_at = now(),
      paid_at = case when v_next_status = 'paid' then now() else paid_at end,
      admin_note = v_note
  where id = p_payout_id
  returning * into v_payout;

  return jsonb_build_object(
    'id', v_payout.id,
    'user_id', v_payout.user_id,
    'amount', v_payout.amount,
    'currency', v_payout.currency,
    'payout_method', v_payout.payout_method,
    'status', v_payout.status,
    'reviewed_by', v_payout.reviewed_by,
    'reviewed_at', v_payout.reviewed_at,
    'paid_at', v_payout.paid_at,
    'admin_note', v_payout.admin_note,
    'created_at', v_payout.created_at
  );
end;
$$;

revoke all on function public.review_referral_payout(uuid, text, uuid, text)
  from public, anon, authenticated;
grant execute on function public.review_referral_payout(uuid, text, uuid, text)
  to service_role;
