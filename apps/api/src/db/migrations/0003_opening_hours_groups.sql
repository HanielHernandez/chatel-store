-- Convert store opening hours from one entry per day
--   { "monday": { "open": "08:00", "close": "17:00" }, "sunday": null }
-- to groups of days that share the same hours
--   [{ "days": ["monday", ...], "open": "08:00", "close": "17:00" }].
-- Closed (null) days are left out of every group. A store with no open day
-- ends up with NULL, meaning the hours were never given.
UPDATE "store" AS s
SET "opening_hours" = (
  SELECT jsonb_agg(
    jsonb_build_object('days', grp.days, 'open', grp.open, 'close', grp.close)
    ORDER BY grp.first_day
  )
  FROM (
    SELECT
      entry.value ->> 'open' AS open,
      entry.value ->> 'close' AS close,
      jsonb_agg(entry.key ORDER BY w.idx) AS days,
      min(w.idx) AS first_day
    FROM jsonb_each(s."opening_hours") AS entry
    JOIN (
      VALUES
        ('monday', 1),
        ('tuesday', 2),
        ('wednesday', 3),
        ('thursday', 4),
        ('friday', 5),
        ('saturday', 6),
        ('sunday', 7)
    ) AS w(day, idx) ON w.day = entry.key
    WHERE jsonb_typeof(entry.value) = 'object'
    GROUP BY 1, 2
  ) AS grp
)
WHERE jsonb_typeof(s."opening_hours") = 'object';
