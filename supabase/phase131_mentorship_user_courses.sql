-- Mentoring auch für eigene Bibelstudien (Kurs-ID 'u-<uuid>')
alter table public.mentorships drop constraint if exists mentorships_course_check;
alter table public.mentorships add constraint mentorships_course_check
  check (course is null or course ~ '^[a-z0-9_-]{1,40}$');
