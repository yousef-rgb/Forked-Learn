-- Forked Learn — reject obviously made-up phone numbers. SAFE TO RE-RUN.
-- Same rules as isFakeNumber() in src/utils/phone.ts, judged on the last 8 digits.
create or replace function public.is_valid_phone(p_phone text)
returns boolean language sql immutable set search_path = '' as $$
  select p_phone ~ '^\+[1-9][0-9]{7,14}$'
     and (p_phone not like '+20%' or p_phone ~ '^\+201[0125][0-9]{8}$')
     and right(p_phone, 8) !~ '(\d)\1{6}'
     and right(p_phone, 8) !~ '^(\d\d)\1{3}$'
     and right(p_phone, 8) !~ '^(\d{4})\1$'
     and position(right(p_phone, 8) in '012345678901234567') = 0
     and position(right(p_phone, 8) in '987654321098765432') = 0
$$;
