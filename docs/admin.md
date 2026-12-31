# The admin area

Open `/admin` on the website while logged in as an admin. Every admin can do everything.
To make someone an admin, set `role` to `admin` in their row of the `profiles` table in Supabase.

## First time

Run `supabase/migrations/006_admin_area.sql` in Supabase → SQL Editor. Until then the pages open, but tasks,
approvals, notes, tracking, cost prices and AI photos can't be saved. Running it twice does no harm.

Then run `007_favourites_reviews.sql` the same way. Until then hearts and reviews can't be saved.

| Page | Use it for |
| --- | --- |
| Overview | What needs attention today |
| Orders | Status, payment, delivery tracking and private notes. The customer sees the courier and tracking number |
| Customers | What each person bought, call or WhatsApp, private notes |
| Reviews | Show or hide what customers write; look at reports |
| Promo codes | Discounts |
| Products | Add and edit clothes, as pictures or a list. Tap sizes, colours and pieces; one box for every photo |
| Stock and prices | Every price, cost price and stock number on one page |
| Tasks, Approvals | Share work, ask before spending, keep a record of the answer |
| Reports | Online and shop sales together or apart: sales, profit, best sellers, download for Excel |

## Photos

On a product's page, under Photos, there is one box for each place. Every box takes your own picture or one made by AI.

- **Photos of the product**: real photos, many at once. The AI copies the clothes from the first three.
- **Card, worn by the woman / the man**: for shop cards and the product page. "Make main" puts it on the card.
- **Landing page, worn**: the model from head to shoes. The background is removed and the person is placed where the shop's model stands.
- **Landing page, on the rail**: the garment alone.

For the landing page, a see-through (PNG) or plain green background gives the cleanest edge. Plain white works, but gaps
between the arms and the body stay white. "Making the picture in another AI app?" gives instructions and pictures to copy.

Each AI photo uses the `ANYAIGC_API_KEY` balance. The team can make 40 per day; `ADMIN_DAILY_PHOTO_LIMIT` changes that.
Compare every result with the real garment before using it. Models don't wear children's or home products.

## Reviews

Only customers whose order is marked **delivered** can review a product, once each, with up to 4 photos and one video of 60 seconds.
A review waits under Reviews until someone presses "Show in shop". When a customer changes it, it waits again.
Any logged-in customer can like and comment. Comments show at once; customers can report them. Your own comments show the shop's name.
Photos and videos use Supabase storage and traffic. Check the usage page there when videos become popular.

## Order steps customers see

Customers see their orders on the cart page. Each order has one status for everything in it.

Ordered, Confirmed, Being packed, Out for delivery, Delivered, Completed. You set the first five on the order's page.
**Completed** shows when a delivered order is paid. **Returned** shows when a delivered order's payment is refunded.

## Returns and exchanges

Run `supabase/migrations/013_returns.sql` in Supabase → SQL Editor first. Only admins can do this.

- **Website order:** open it under Online orders. It must be delivered and paid. Press **Return or exchange** below the items.
- **Shop sale:** open it under Shop sales, or from the bill number, and press the same button.

Choose what came back and, for an exchange, what you give instead. The page counts the money after the discount of that sale.
Another size or colour of the same product costs what the customer paid for it; anything else costs today's price.
Stock changes by itself. The money you give back or take yourself. **Undo** is for mistakes.
Reports take the money given back off the day of the sale it belongs to. Shop sales takes it off the day it was given back.

## Changing products from Google Sheets, selling in Telegram

See `docs/sheet-and-telegram.md`. Customers see a new price at once when it was changed in the admin area or with the Sheet.
A change made directly in Supabase shows after a minute or two, because pages remember products for a short time to be fast.

## Chat with customers

See `docs/shop-chat.md`. Questions wait under **Customer chats**.
