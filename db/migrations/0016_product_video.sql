-- 0016_product_video: an optional video for a product, shown under its photos (an uploaded file under /api/media/, or a YouTube or Vimeo link).
ALTER TABLE products ADD COLUMN video_url TEXT;
