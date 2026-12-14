CREATE TABLE `known_devices` (
	`account_id` text NOT NULL,
	`device_id` text NOT NULL,
	`first_seen_at` integer NOT NULL,
	PRIMARY KEY(`account_id`, `device_id`)
);
--> statement-breakpoint
INSERT INTO `known_devices` (`account_id`, `device_id`, `first_seen_at`) SELECT `account_id`, `device_id`, min(`created_at`) FROM `device_sessions` GROUP BY `account_id`, `device_id`;--> statement-breakpoint
UPDATE `notification_prefs` SET `prefs` = json_insert(`prefs`, '$.push[#]', 'new-device') WHERE json_type(`prefs`, '$.push') = 'array';
