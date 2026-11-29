CREATE TABLE `track_artists` (
	`track_id` text NOT NULL,
	`artist_id` text NOT NULL,
	`position` integer NOT NULL,
	PRIMARY KEY(`track_id`, `artist_id`),
	FOREIGN KEY (`track_id`) REFERENCES `tracks`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`artist_id`) REFERENCES `artists`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `track_artists_artist_idx` ON `track_artists` (`artist_id`);--> statement-breakpoint
ALTER TABLE `tracks` ADD `artist_credit` text;--> statement-breakpoint
INSERT INTO `track_artists` (`track_id`, `artist_id`, `position`) SELECT `id`, `artist_id`, 0 FROM `tracks`;--> statement-breakpoint
UPDATE `tracks` SET `artist_credit` = (SELECT `name` FROM `artists` WHERE `artists`.`id` = `tracks`.`artist_id`);--> statement-breakpoint
-- Every song is read again once, so artists held as separate tag values are picked up.
UPDATE `tracks` SET `mtime_ms` = 0;
--> statement-breakpoint
-- Search finds a song by everyone in its credit ("Pharrell" in "Daft Punk feat. Pharrell Williams"), not just its main artist.
DROP VIEW `search_source`;
--> statement-breakpoint
CREATE VIEW `search_source` AS
SELECT 'book' AS kind, b.id AS ref, COALESCE(o.title, b.title) AS name,
  concat_ws(' ', COALESCE(o.author, b.author), COALESCE(o.narrator, b.narrator), COALESCE(o.series, b.series)) AS people
FROM books b LEFT JOIN book_overrides o ON o.book_id = b.id
UNION ALL
SELECT 'podcast', p.id, p.title, p.author FROM podcasts p
UNION ALL
SELECT 'episode', e.id, e.title, p.title FROM episodes e JOIN podcasts p ON p.id = e.podcast_id
UNION ALL
SELECT 'artist', a.id, a.name, NULL FROM artists a
UNION ALL
SELECT 'album', al.id, COALESCE(ao.title, al.title), ar.name
FROM albums al JOIN artists ar ON ar.id = al.artist_id LEFT JOIN album_overrides ao ON ao.album_id = al.id
UNION ALL
SELECT 'track', t.id, COALESCE(tov.title, t.title), concat_ws(' ', COALESCE(t.artist_credit, ar.name), COALESCE(ao.title, al.title))
FROM tracks t JOIN artists ar ON ar.id = t.artist_id JOIN albums al ON al.id = t.album_id
LEFT JOIN album_overrides ao ON ao.album_id = al.id LEFT JOIN track_overrides tov ON tov.track_id = t.id
UNION ALL
SELECT 'movie', m.id, m.title, NULL FROM movies m
UNION ALL
SELECT 'show', s.id, s.title, NULL FROM shows s
UNION ALL
SELECT 'video', v.id, COALESCE(te.title, v.title), s.title
FROM videos v JOIN shows s ON s.id = v.show_id
LEFT JOIN tmdb_episodes te ON te.show_id = v.show_id AND te.season = v.season AND te.episode = v.episode
WHERE v.kind = 'episode';
--> statement-breakpoint
DROP TRIGGER `search_tracks_au`;
--> statement-breakpoint
CREATE TRIGGER `search_tracks_au` AFTER UPDATE OF title, album_id, artist_id, artist_credit ON `tracks` BEGIN INSERT INTO search_dirty VALUES ('track', NEW.id); END;
