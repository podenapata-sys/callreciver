-- Milestone 2: pipeline stages for the Numbers screen, and outreach ordering.
-- contacted_at / replied_at / won_at record when a lead first reached each stage.
-- Moving a lead back below a stage clears that stage; moving it to `lost` keeps them,
-- so a lead lost after replying still counts as contacted and replied.

alter table leads
  add column contacted_at timestamptz,
  add column replied_at   timestamptz,
  add column won_at       timestamptz;

alter table outreach
  add column created_at timestamptz not null default now();

create index outreach_lead_created_idx on outreach (lead_id, created_at desc);

-- Deal values can't be negative; currency is a 3-letter code like BDT or USD.
alter table leads
  add constraint leads_deal_upfront_nonneg check (deal_upfront is null or deal_upfront >= 0),
  add constraint leads_deal_monthly_nonneg check (deal_monthly is null or deal_monthly >= 0),
  add constraint leads_currency_code check (currency is null or currency ~ '^[A-Z]{3}$');
