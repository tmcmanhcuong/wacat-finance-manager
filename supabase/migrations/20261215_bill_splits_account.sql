-- Link a split bill to the account that paid it, and the category of your own share
alter table bill_splits add column if not exists account_id uuid references accounts(id) on delete set null;
alter table bill_splits add column if not exists my_category text;
