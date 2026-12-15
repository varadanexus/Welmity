-- PROPOSAL ONLY. Review and approve before applying to the hosted project.
-- Project: gokdkwtgudroxvkmibmn. Public editorial content only; no patient data.
create table public.welmity_care_guides (
  slug text primary key check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name text not null,
  category text not null check (category in ('Medical','Surgical','Wellness')),
  icon text not null check (icon in ('heart','shield','bone','digest','brain','eye','spark','people')),
  description text not null,
  questions text not null,
  sort_order integer not null default 0,
  published boolean not null default false
);
create table public.welmity_providers (
  slug text primary key check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name text not null,
  kind text not null check (kind in ('hospital','doctor')),
  country text not null default 'India' check (country = 'India'),
  city text not null,
  description text not null,
  specialty_slugs text[] not null default '{}',
  website text check (website is null or website ~ '^https://'),
  verified_at timestamptz,
  published boolean not null default false,
  constraint published_provider_requires_verification check (not published or verified_at is not null)
);
alter table public.welmity_care_guides enable row level security;
alter table public.welmity_providers enable row level security;
revoke all on table public.welmity_care_guides, public.welmity_providers from public, anon, authenticated;
grant select on table public.welmity_care_guides, public.welmity_providers to anon, authenticated;
create policy "Public read published care guides" on public.welmity_care_guides for select to anon, authenticated using (published);
create policy "Public read verified published providers" on public.welmity_providers for select to anon, authenticated using (published and verified_at is not null);
create index welmity_care_guides_published_sort on public.welmity_care_guides (sort_order) where published;
create index welmity_providers_published_kind on public.welmity_providers (kind, name) where published and verified_at is not null;
-- Only editorial guides are seeded. No fictional doctors or hospitals.
insert into public.welmity_care_guides (slug,name,category,icon,description,questions,sort_order,published) values
('cardiac-care','Cardiac care','Medical','heart','Heart health, cardiac evaluations and surgical treatment pathways.','Ask about the treating team, required investigations and recovery monitoring.',10,true),
('cancer-care','Cancer care','Medical','shield','Oncology assessments, treatment planning and multidisciplinary opinions.','Ask whether pathology review, staging and multidisciplinary discussion are required.',20,true),
('orthopaedics','Orthopaedics','Surgical','bone','Joint, bone and musculoskeletal treatment and rehabilitation.','Ask about non-surgical alternatives, implant options where relevant, and rehabilitation.',30,true),
('gastroenterology','Gastroenterology','Medical','digest','Digestive health, liver care and specialist endoscopic pathways.','Ask which prior reports are needed and whether additional investigations are expected.',40,true),
('neurosciences','Neurosciences','Surgical','brain','Neurology and neurosurgery assessment and treatment pathways.','Ask about specialist review, imaging requirements and follow-up arrangements.',50,true),
('eye-care','Eye care','Surgical','eye','Ophthalmology assessments and specialist eye care options.','Ask about diagnostic testing, procedure eligibility and follow-up.',60,true),
('dermatology-aesthetics','Dermatology & aesthetics','Wellness','spark','Skin health and elective aesthetic consultation pathways.','Ask about practitioner qualifications, risks, expected recovery and alternatives.',70,true),
('rehabilitation','Rehabilitation','Wellness','people','Recovery planning, mobility and continued care after treatment.','Ask about individual rehabilitation goals, support needs and continuity of care.',80,true),
('urology','Urology','Surgical','shield','Urinary tract and specialist urological assessment pathways.','Ask about required evaluations, treatment alternatives and follow-up.',90,true),
('nephrology','Nephrology','Medical','heart','Kidney health and specialist medical review pathways.','Ask about previous investigations, continuity of treatment and travel suitability.',100,true),
('dental-care','Dental care','Wellness','spark','Oral health and specialist dental consultation pathways.','Ask about examination requirements, proposed procedures, recovery and aftercare.',110,true),
('fertility-care','Fertility care','Medical','people','Reproductive healthcare assessments and specialist consultation pathways.','Ask about eligibility, legal requirements, consent, evaluation and follow-up.',120,true);
