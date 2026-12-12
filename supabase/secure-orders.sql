-- العنابي للعطور: حماية النقاط والأسعار
-- شغّل الملف ده مرة واحدة من Supabase → SQL Editor → New query → Run.
-- بعده الموقع بيبعت الطلب للدالة place_order، والدالة هي اللي بتحسب الأسعار والنقاط جوه Supabase،
-- فمحدش يقدر يغيّر رصيد نقاطه أو سعر العطر من المتصفح.

create or replace function public.place_order(
  p_name text,
  p_phone text,
  p_address text,
  p_items jsonb,
  p_points_used int default 0
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_item jsonb;
  v_items jsonb := '[]'::jsonb;
  v_slug text;
  v_size int;
  v_qty int;
  v_price int;
  v_subtotal int := 0;
  v_balance int := 0;
  v_used int := 0;
  v_discount numeric := 0;
  v_total numeric;
  v_earned int;
  v_order record;
  v_slugs text[] := array['khamrah','faris','bleu','qahwa','midnight','million','her','afgano','lexus','swy','swyi','wanted','freesexy','imperial','pink','thaer','georgina','aventus','yara','rouge','patchouli','sauvage','sauvext','dh','oudwood','mudawi','tobacco','n9pm','bianco'];
begin
  if coalesce(length(trim(p_name)), 0) < 2 or p_phone !~ '^01[0125][0-9]{8}$' then
    raise exception 'invalid customer data';
  end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 or jsonb_array_length(p_items) > 30 then
    raise exception 'invalid items';
  end if;

  -- الأسعار بتتحسب هنا مش من المتصفح (لو غيّرت الأسعار في src/data.js غيّرها هنا كمان)
  for v_item in select * from jsonb_array_elements(p_items) loop
    v_qty := least(greatest(coalesce((v_item->>'qty')::int, 1), 1), 20);
    if v_item ? 'offerId' then
      v_price := case v_item->>'offerId' when 'bundle3' then 500 when 'gift' then 450 else null end;
    else
      v_slug := v_item->>'slug';
      v_size := nullif(regexp_replace(coalesce(v_item->>'chosenSize', ''), '\D', '', 'g'), '')::int;
      if not (v_slug = any(v_slugs)) then raise exception 'unknown perfume %', v_slug; end if;
      v_price := case
        when v_slug = 'mudawi' then case v_size when 30 then 300 when 50 then 400 when 100 then 500 end
        else case v_size when 30 then 200 when 50 then 300 when 100 then 400 end
      end;
    end if;
    if v_price is null then raise exception 'invalid item'; end if;
    v_subtotal := v_subtotal + v_price * v_qty;
    v_items := v_items || jsonb_build_array(v_item || jsonb_build_object('price', v_price, 'qty', v_qty));
  end loop;

  -- النقاط: نص جنيه للنقطة، و١٠٪ من قيمة الطلب بتتحول نقاط
  if v_uid is not null then
    select coalesce(points_balance, 0) into v_balance from profiles where id = v_uid for update;
    v_used := greatest(0, least(coalesce(p_points_used, 0), coalesce(v_balance, 0), floor(v_subtotal / 0.5)::int));
  end if;
  v_discount := v_used * 0.5;
  v_total := greatest(0, v_subtotal - v_discount);
  v_earned := case when v_uid is null then 0 else round(v_subtotal * 0.1) end;

  insert into orders (user_id, customer_name, customer_phone, shipping_address, items, subtotal, discount, points_used, total, status)
  values (v_uid, trim(p_name), p_phone, trim(p_address), v_items, v_subtotal, v_discount, v_used, v_total, 'قيد التنفيذ')
  returning * into v_order;

  if v_uid is not null then
    update profiles set points_balance = coalesce(v_balance, 0) - v_used + v_earned where id = v_uid;
    if v_used > 0 then
      insert into points_ledger (user_id, amount, description) values (v_uid, -v_used, 'استبدال نقاط لطلب بقيمة ' || v_discount || ' جنيه');
    end if;
    if v_earned > 0 then
      insert into points_ledger (user_id, amount, description) values (v_uid, v_earned, 'نقاط مكتسبة من طلب');
    end if;
  end if;

  return to_jsonb(v_order) || jsonb_build_object('balance', coalesce(v_balance, 0) - v_used + v_earned, 'earned', v_earned);
end;
$$;

revoke all on function public.place_order(text, text, text, jsonb, int) from public;
grant execute on function public.place_order(text, text, text, jsonb, int) to anon, authenticated;

-- اقفل التعديل المباشر من المتصفح على الرصيد والطلبات والسجل
revoke update on public.profiles from anon, authenticated;
revoke insert, update, delete on public.points_ledger from anon, authenticated;
revoke insert, update, delete on public.orders from anon, authenticated;
