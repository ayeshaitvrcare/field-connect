-- The only data a new installation contains, besides the Admin account.
insert into public.organisation (name) values ('Thyrocare');
insert into public.app_settings default values;
insert into public.questionnaire_questions (label, kind, options, is_required, sort) values
  ('What was covered?', 'checkbox', array[
    'Introduced diagnostic services', 'Discussed available investigations', 'Shared contact details',
    'Shared referral link or QR code', 'Shared promotional material', 'Discussed sample collection',
    'Discussed previous patient feedback', 'Identified service concerns', 'Received referral enquiry',
    'Discussed future referral opportunities'], true, 1),
  ('Doctor''s response', 'dropdown', array['Positive', 'Neutral', 'Needs more information', 'Not interested'], false, 2);
