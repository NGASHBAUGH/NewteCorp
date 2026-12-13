-- Handy queries for data/events.db. Copy one into:
--   python -m pipeline sql "<query>"
-- or into DB Browser for SQLite, the VS Code "SQLite Viewer" extension, or the sqlite3 CLI.
-- Times: start_utc / end_utc are UTC ISO strings, so text comparison works as time comparison.
-- datetime('now') in SQLite is also UTC.

-- Upcoming events, soonest first
SELECT start_iso, category, title, venue_city, round(distance_miles) AS mi
FROM events
WHERE start_utc >= strftime('%Y-%m-%dT%H:%M:%S+00:00', 'now')
ORDER BY start_utc
LIMIT 50;

-- How many upcoming events per category
SELECT category, COUNT(*) AS n
FROM events
WHERE start_utc >= strftime('%Y-%m-%dT%H:%M:%S+00:00', 'now')
GROUP BY category ORDER BY n DESC;

-- Events per month (Pacific time is close enough by shifting -8h)
SELECT strftime('%Y-%m', datetime(start_utc, '-8 hours')) AS month, COUNT(*) AS n
FROM events GROUP BY month ORDER BY month;

-- Zouk within 60 miles
SELECT start_iso, title, venue_name, venue_city, distance_miles
FROM events
WHERE category = 'zouk' AND distance_miles <= 60
ORDER BY start_utc;

-- New in the last 7 days
SELECT first_seen, title, source_id FROM events
WHERE first_seen >= strftime('%Y-%m-%dT%H:%M:%S+00:00', 'now', '-7 days')
ORDER BY first_seen DESC;

-- Events listed by more than one source (cross-source duplicates that merged)
SELECT e.title, e.start_iso, group_concat(es.source_id) AS sources
FROM events e JOIN event_sources es ON es.event_id = e.id
GROUP BY e.id HAVING COUNT(*) > 1;

-- Events with no coordinates (need geocoding)
SELECT DISTINCT venue_name, venue_city FROM events WHERE lat IS NULL;

-- Scraper health: last 20 runs
SELECT id, source_id, started_at, ok, fetched, kept, error
FROM runs ORDER BY id DESC LIMIT 20;

-- Venues you go to most (by event count)
SELECT venue_name, venue_city, COUNT(*) AS n
FROM events GROUP BY venue_name, venue_city ORDER BY n DESC LIMIT 20;
