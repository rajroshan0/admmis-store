# Colour photos and the front page

Needs `supabase/migrations/017_colour_photos_front_page.sql`. Until it is run, the shop works as before.

## A photo for each colour

1. Admin → Products → open the product → Photos. Add all photos at once.
2. Under each photo, choose the colour it shows. The choice appears when the product has two or more colours.
3. Save.

When a customer taps a colour, the first photo with that colour is shown, also in the cart. A colour without a photo leaves the picture as it is.
Products → filter "Colour without a photo" lists what is still missing.

## Clothes on the front page

Admin → Front page. Choose up to 6 for the woman and 6 for the man.

- The model wears the first one that has a "Landing page, worn by" photo and is in stock.
- The others hang at the front of the rail, in the same order.
- Sold-out or hidden clothes are skipped by themselves and come back when they are in stock.
- Nothing chosen: the website decides, as before.
