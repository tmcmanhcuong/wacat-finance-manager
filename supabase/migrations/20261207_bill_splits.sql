-- BILL SPLITS: track bills you paid for a group and who has paid you back
create table if not exists bill_splits (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade,
  title text not null,
  date date not null,
  total_amount numeric not null check (total_amount > 0),
  my_share numeric not null default 0 check (my_share >= 0),
  -- [{ "id": "...", "name": "An", "amount": 150000, "paid": false, "paidDate": null }]
  participants jsonb not null default '[]'::jsonb,
  note text,
  created_at timestamptz default now()
);

alter table bill_splits enable row level security;
create policy "bill_splits: select own" on bill_splits for select using (auth.uid() = user_id);
create policy "bill_splits: insert own" on bill_splits for insert with check (auth.uid() = user_id);
create policy "bill_splits: update own" on bill_splits for update using (auth.uid() = user_id);
create policy "bill_splits: delete own" on bill_splits for delete using (auth.uid() = user_id);
