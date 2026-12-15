-- HTML story formats: + duel.
--
-- A duel is a story played as a stat-card game: each card is one row of data
-- (a player, a driver, a country), whoever has the call picks the stat they
-- think their card wins on, and the best number takes every card played
-- (runtime: duel@1 in packages/html-stories/formats). The page declares it as
-- <meta name="vizmaya:format" content="duel">, and saveHtmlStory writes it
-- to html_stories.format like the other formats. Until this constraint
-- allows it, saving a duel page fails.
--
-- Lists every format, like 112 (trail). Self-contained: adds the format
-- column if 089 never ran, widens its check, and backfills from the stored
-- documents. Safe to run again.

alter table html_stories add column if not exists format text not null default 'scroll';

alter table html_stories drop constraint if exists html_stories_format_check;
alter table html_stories
  add constraint html_stories_format_check check (format in ('scroll', 'book', 'board', 'deck', 'diorama', 'collage', 'quiz', 'trail', 'duel', 'recap'));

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
  and d.format in ('book', 'board', 'deck', 'diorama', 'collage', 'quiz', 'trail', 'duel', 'recap')
  and h.format = 'scroll';

notify pgrst, 'reload schema';
