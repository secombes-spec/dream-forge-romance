-- Create table to store all generated partner images
CREATE TABLE public.partner_images (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  partner_id UUID NOT NULL REFERENCES public.virtual_partners(id) ON DELETE CASCADE,
  image_url TEXT NOT NULL,
  love_level INTEGER NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

-- Enable RLS
ALTER TABLE public.partner_images ENABLE ROW LEVEL SECURITY;

-- Create policy for users to view images of their partners
CREATE POLICY "Users can view images of their partners"
ON public.partner_images
FOR SELECT
USING (
  EXISTS (
    SELECT 1 FROM public.virtual_partners
    WHERE virtual_partners.id = partner_images.partner_id
    AND virtual_partners.user_id = auth.uid()
  )
);

-- Create policy for users to insert images for their partners
CREATE POLICY "Users can insert images for their partners"
ON public.partner_images
FOR INSERT
WITH CHECK (
  EXISTS (
    SELECT 1 FROM public.virtual_partners
    WHERE virtual_partners.id = partner_images.partner_id
    AND virtual_partners.user_id = auth.uid()
  )
);

-- Create index for faster queries
CREATE INDEX idx_partner_images_partner_id ON public.partner_images(partner_id);
CREATE INDEX idx_partner_images_love_level ON public.partner_images(love_level);