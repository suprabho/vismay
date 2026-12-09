-- HTML story formats: + quiz.
--
-- A quiz is a story played one question at a time: each answer is marked and
-- explained, and a score at the end says how well the reader knows the topic
-- (runtime: quiz@1 in packages/html-stories/formats). The page declares it as
-- <meta name="vizmaya:format" content="quiz">, and saveHtmlStory writes it to
-- html_stories.format like the other formats. Until this constraint allows
-- it, saving a quiz page fails.
--
-- Lists every format, like 095 (collage). Self-contained: adds the format
-- column if 089 never ran, widens its check, and backfills from the stored
-- documents. Safe to run again.

alter table html_stories add column if not exists format text not null default 'scroll';

alter table html_stories drop constraint if exists html_stories_format_check;
alter table html_stories
  add constraint html_stories_format_check check (format in ('scroll', 'book', 'board', 'deck', 'diorama', 'collage', 'quiz', 'recap'));

with declared as (
  select slug, lower(trim(coalesce(
    substring(html from '<meta[^>]*name\s*=\s*["'']vizmaya:format["''][^>]*content\s*=\s*["'']([^"'']*)["'']'),
    substring(html from '<meta[^>]*content\s*=\s*["'']([^"'']*)["''][^>]*name\s*=\s*["'']vizmaya:format["'']')
  ))) as format
  from html_stories
)
update html_stories h
set format = d.format
from declared d
where h.slug = d.slug
  and d.format in ('book', 'board', 'deck', 'diorama', 'collage', 'quiz', 'recap')
  and h.format = 'scroll';

notify pgrst, 'reload schema';
