-- Allow users to delete their partner images
CREATE POLICY "Users can delete images of their partners"
ON partner_images
FOR DELETE
USING (
  EXISTS (
    SELECT 1 FROM virtual_partners
    WHERE virtual_partners.id = partner_images.partner_id
    AND virtual_partners.user_id = auth.uid()
  )
);