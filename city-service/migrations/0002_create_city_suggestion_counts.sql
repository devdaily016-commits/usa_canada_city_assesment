-- How often each city has appeared in a /suggestions response. Kept apart from
-- cities so that frequent counter updates never lock or bloat city rows.
CREATE TABLE city_suggestion_counts (
  -- A permanent delete removes the count too. A soft delete keeps it.
  city_id          bigint PRIMARY KEY REFERENCES cities (id) ON DELETE CASCADE,
  suggestion_count bigint NOT NULL CHECK (suggestion_count > 0)
);

-- Serves "most suggested first".
CREATE INDEX city_suggestion_counts_top_idx
  ON city_suggestion_counts (suggestion_count DESC, city_id);
