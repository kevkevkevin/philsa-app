CREATE TABLE `philsa_court_directory` (
	`id` text PRIMARY KEY NOT NULL,
	`details` text NOT NULL,
	`archived_at` text
);
--> statement-breakpoint
ALTER TABLE `philsa_accounts` ADD `email` text;--> statement-breakpoint
ALTER TABLE `philsa_accounts` ADD `moderation_status` text DEFAULT 'approved' NOT NULL;--> statement-breakpoint
ALTER TABLE `philsa_guest_clubs` ADD `moderation_status` text DEFAULT 'approved' NOT NULL;
--> statement-breakpoint
INSERT INTO philsa_court_directory (id, details) VALUES
('red-sea', '{"name":"Red Sea Pickleball","neighborhood":"Al Muhammadiyah","address":"JEMB7681, Naim Bin Malik Al Jathami Street, Jeddah","type":"Outdoor","description":"An outdoor pickleball venue in north Jeddah. Call the venue about court times and rates.","phone":"+966 50 565 1588","telephone":"+966505651588","link":"https://maps.yango.com/en-sa/org/red_sea_pickleball/53259337491/","sourceLabel":"Venue listing","city":"Jeddah"}'),
('pursuit', '{"name":"Padel Pursuit","neighborhood":"Al Khalidiyyah","address":"Mohammed Melibari, Al Khalidiyyah, Jeddah 23421","type":"Multi-sport venue","description":"Padel Pursuit advertises both padel and pickleball. Ask the booking team for a pickleball court.","phone":"+966 58 108 0272","telephone":"+966581080272","whatsapp":"https://wa.me/966581080272","link":"https://padelpursuit.com/","sourceLabel":"Venue website","coordinates":"21.5485625,39.1329375","city":"Jeddah"}');
