-- 0013_clear_placeholder_swatches: colours added in bulk were saved with the grey placeholder #cccccc, so every colour dot looked the same.
-- A colour with no picked shade is read from its name instead ("Ivory", "Dusty rose"), so the placeholder is removed.
UPDATE filter_values SET swatch = NULL WHERE swatch = '#cccccc';
