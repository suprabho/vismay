-- HTML story formats: + mystery.
--
-- A mystery is a story played as a guessing game: a card of real data (a
-- planet, a country, a club) is drawn in secret, its numbers and where they
-- rank come out one clue at a time, then the author's written clues, and
-- naming it from the line-up on fewer clues scores more (runtime: mystery@1
-- in packages/html-stories/formats). The page declares it as
-- <meta name="vizmaya:format" content="mystery">, and saveHtmlStory writes it
-- to html_stories.format like the other formats. Until this constraint
-- allows it, saving a mystery page fails.
--
-- Lists every format, like 113 (duel). Self-contained: adds the format
-- column if 089 never ran, widens its check, and backfills from the stored
-- documents. Safe to run again.

alter table html_stories add column if not exists format text not null default 'scroll';

alter table html_stories drop constraint if exists html_stories_format_check;
alter table html_stories
  add constraint html_stories_format_check check (format in ('scroll', 'book', 'board', 'deck', 'diorama', 'collage', 'quiz', 'trail', 'duel', 'mystery', 'recap'));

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
  and d.format in ('book', 'board', 'deck', 'diorama', 'collage', 'quiz', 'trail', 'duel', 'mystery', 'recap')
  and h.format = 'scroll';

notify pgrst, 'reload schema';
