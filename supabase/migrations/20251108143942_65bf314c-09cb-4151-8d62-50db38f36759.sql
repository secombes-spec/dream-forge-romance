-- Add image_url column to conversations table to support images in messages
ALTER TABLE public.conversations
ADD COLUMN IF NOT EXISTS image_url TEXT;