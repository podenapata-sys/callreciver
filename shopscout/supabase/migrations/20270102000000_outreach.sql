-- Milestone 4: outreach drafts and "Do not contact".
-- do_not_contact hides a lead from all outreach; the server refuses drafts and sends for it.

alter table leads
  add column do_not_contact boolean not null default false;

alter table outreach
  add constraint outreach_draft_length check (char_length(draft) between 1 and 5000);

-- Sent messages can't move to a different lead (sent_at may only be set, not the lead).
create or replace function outreach_keep_lead() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.lead_id <> old.lead_id then
    raise exception 'outreach cannot move to another lead';
  end if;
  return new;
end;
$$;
create trigger outreach_keep_lead before update on outreach
  for each row execute function outreach_keep_lead();
