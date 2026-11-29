ALTER TABLE `tracks` ADD `track_total` integer;--> statement-breakpoint
ALTER TABLE `tracks` ADD `disc_total` integer;--> statement-breakpoint
-- Read every song again so the totals are filled in.
UPDATE `tracks` SET `mtime_ms` = 0;