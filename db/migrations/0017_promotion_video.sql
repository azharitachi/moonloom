-- 0017_promotion_video: an optional video for a promotion or bundle, shown on the Offers page (an uploaded file under /api/media/, or a YouTube or Vimeo link).
ALTER TABLE discounts ADD COLUMN video_url TEXT;
