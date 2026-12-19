-- Match the public package catalog while retaining historical booking links.
UPDATE packages
SET is_active = false
WHERE outlet = 'Surat' AND name IN ('TwinHeart', 'TwinHeart (Indoor)');

INSERT INTO packages (
  name, short_description, base_price, max_people, duration_minutes,
  experience_type, is_active, outlet
)
SELECT
  'Royal Red', 'Private celebration with a red velvet canopy and candlelight.',
  5500, 2, 180, 'candlelight', true, 'Vadodara'
WHERE NOT EXISTS (
  SELECT 1 FROM packages
  WHERE outlet = 'Vadodara' AND name IN ('Royal Red', 'Royal Red (Indoor)')
);
