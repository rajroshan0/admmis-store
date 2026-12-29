# Clothes, pictures and texts: where everything goes

## Add clothes to the shop
Add the product in the admin dashboard as usual: photo, colour, size, stock.
It then appears in the shop by itself. Products in the **Women** and **Men** categories also appear on the
landing-page rail and in try-on, as a photo card on a hanger. No code needed. (Kids and other categories
are left out of try-on on purpose.)
For good try-on pictures, make the first photo a clear front view of the whole garment.

## Hang the real garment on the rail, and dress the model in it
Optional: this replaces the photo card with a cut-out.

1. Save the pictures (WebP, transparent background):

   | Folder in `public/images/studio/` | What goes in it |
   | --- | --- |
   | `rail/` | the garment alone, front view, for the hanger |
   | `worn/` | the model wearing it: same pose, size and canvas as `models/woman.webp` or `models/man.webp` |
   | `models/` | the everyday woman and man (also used by the try-on) |

2. Add one line to `GARMENTS` in `src/lib/looks.ts`:
   `{ slug: "product-slug", rail: "/images/studio/rail/name.webp", width: 8, height: 12, worn: "/images/studio/worn/woman-name.webp" }`
   `slug` is the end of the product's web address. `width` and `height` are the size on the rail.
   Leave out `worn` until you have that picture. Name and price come from the shop.

Background: `public/images/studio/background-janaki-mandir.webp`, set by `STUDIO_IMAGE` in `src/lib/looks.ts`.

## Texts (English and Nepali)
- Landing page: `src/lib/looks.ts`
- Try-on: `src/lib/tryonCopy.ts`

## Women, Men, Couple and Try on
The top section is `src/components/StudioHero.tsx`. Visitors choose who they shop for and dress the models from
the rail. **Try on** opens the same studio with their own photo (a couple can add one or two photos) or the shop models.
A link to `/?try=woman`, `/?try=man` or `/?try=couple` opens try-on straight away.

## Switch the AI try-on on
1. Back up the database, then run `supabase/migrations/004_personal_tryon.sql` in the Supabase SQL editor.
   It only adds new things: `personal_tryon_photos` (customers' photos), `personal_tryon_jobs` (pictures made)
   and `personal_tryon_global_usage` (daily total), plus a private image folder.
2. Set these on the server (see `.env.example`): `PERSONAL_TRYON_ENABLED=true`, `ANYAIGC_API_KEY`,
   `SUPABASE_SERVICE_ROLE_KEY`.
3. Restart the site and make one picture with your own account before telling customers.

Limits: `TRYON_DAILY_USER_LIMIT` (2 per customer) and `TRYON_DAILY_GLOBAL_LIMIT` (100 for the whole shop).
Failed pictures are not counted, but a customer is stopped after several failures in one day.
Set `PERSONAL_TRYON_ENABLED=false` to hide the section again.

Customer photos and finished pictures are in the private `personal-tryon` bucket, never in `public/`.

## AI Fashion
The page `/ai-fashion`: a stylist to chat with, and "Create my look" with the customer's own photo.
It only suggests products that are active and in stock. Prices, names and stock always come from the shop.

1. Back up the database, then run `supabase/migrations/009_ai_fashion.sql` in the Supabase SQL editor.
2. At anyaigc.ai, allow the model `gemini-3.5-flash-lite` on your key (or make a second key for it and set
   `ANYAIGC_CHAT_API_KEY`).
3. Set `AI_FASHION_ENABLED=true` on the server and restart.
4. Ask one question with your own account before telling customers.

Until then the AI Fashion menu item opens the studio's try-on on the live site.
Daily limits are in `.env.example`. Set `AI_FASHION_ENABLED=false` to hide the page again. Texts: `src/lib/aiFashionCopy.ts`.

## Account page
Run `supabase/migrations/005_account_profile.sql` to let customers save a profile photo and delivery address.
Then back up and run `supabase/migrations/010_profile_page.sql` for the cover picture, username, about me, date of birth and style choices.
Until then the page works without those parts. The details are in their own table, which only the customer can read, not shop admins.
Page: `src/app/account/page.tsx`, parts in `src/components/account/`. Texts: `src/lib/profileCopy.ts` and `src/lib/accountCopy.ts`.

"Tap to detect location" uses OpenStreetMap's free address service (`src/app/api/locate/route.ts`), at most one request a second for the
whole shop. It needs no key. For a very busy shop, change to a paid address service there.

| Private or public | Supabase folder | What is in it |
| --- | --- | --- |
| Public | `product-images` | product photos |
| Private | `profile-images` | customers' profile photos and covers |
| Private | `personal-tryon` | try-on photos and finished pictures |

## Background of try-on pictures
The AI uses `public/images/studio/background-tryon.webp` (3:4, 1056x1408). It is the middle of `background-janaki-mandir.webp`.
If you change the showroom image, make a new cut of it in the same size and save it under the same name.

## Product cards

- **Try on button:** shows on women's and men's products that have a photo and a colour in stock, once try-on is switched on.
- **Colour dots:** the dot colours are listed in `src/lib/card.ts`. A colour name that isn't in the list is shown as a word.
- **Second photo:** the second photo you upload appears when a mouse points at the card. Put the best photo of the full item first.
- **"Only 5 left":** shows when 5 or fewer pieces are left in total (`LOW_STOCK` in `src/lib/card.ts`).
- **Landing page:** products without a photo are left out, and sold-out products go last. The Featured row appears once there are at least 4 featured products and 4 others, all with a photo and in stock.
