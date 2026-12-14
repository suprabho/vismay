-- HTML story formats: + trail.
--
-- A trail is a story played as a board game: a dice race along numbered
-- squares for two to four players on one device, or one reader against the
-- computer. Each square is a moment of the story that moves a player forward
-- or back, costs a turn, gives another roll or asks a question (runtime:
-- trail@1 in packages/html-stories/formats). The page declares it as
-- <meta name="vizmaya:format" content="trail">, and saveHtmlStory writes it
-- to html_stories.format like the other formats. Until this constraint
-- allows it, saving a trail page fails.
--
-- Lists every format, like 110 (quiz). Self-contained: adds the format
-- column if 089 never ran, widens its check, and backfills from the stored
-- documents. Safe to run again.

alter table html_stories add column if not exists format text not null default 'scroll';

alter table html_stories drop constraint if exists html_stories_format_check;
alter table html_stories
  add constraint html_stories_format_check check (format in ('scroll', 'book', 'board', 'deck', 'diorama', 'collage', 'quiz', 'trail', 'recap'));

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
  and d.format in ('book', 'board', 'deck', 'diorama', 'collage', 'quiz', 'trail', 'recap')
  and h.format = 'scroll';

notify pgrst, 'reload schema';
