# Google Sheet and Telegram

Both are free and use the script from `docs/bill-email.md`. Do that page first, up to and including the two settings in Render.
The newest version of the website must be live.

Already have the script? Paste the newest `docs/google-bill-email.gs` over the old one, save, and run **startSheet** again.
Your Sheet, secret and Telegram settings stay as they are.

## Google Sheet: all sales and all products

1. In the script, choose **startSheet** at the top and press **Run**. Google asks for more permissions: **Advanced**, **Go to Bill email**, **Allow**.
2. The log shows the link to your new Sheet, "Admmis.fashion sales". It is also in the Google Drive of the shop's Gmail.

New sales are added every 15 minutes, and a sale is corrected when it is cancelled or returned (up to 60 days back).
You can sort the Sheet and write your own notes, but only to the right of the last column. Don't move columns or change the first one.
The second page, **Products**, lists every product with its code, size, colour, price, old price and stock.
It is written anew every 15 minutes, so don't write there. Changing **Sales** or **Products** changes nothing on the website.

The Sheet holds no names, phone numbers or addresses of customers, only the city.
To add up sales like the Reports page does, use the last column, **Counts in the report**.

### Change a price

1. On the page **Change prices**, find the product. The white cells show what the website has now.
2. Fill in only what should change, in the yellow cells: **New price**, **New old price** (0 removes it), **New cost**, **Show**.
3. Under **Status**, choose **Update**. After a few seconds it says **Saved**, and customers see the new price.

If it says **Not saved**, the reason is next to it. Until you choose Update, nothing on the website changes.

### Cost, price and new products

The page **Cost and price** is your record of what you bought, at what cost, and what you sell it for.
Write **one line for each size**. Lines with the same name are one product on the website.

| Fill in (yellow) | Example |
|---|---|
| Name, Size, Colour, Pieces | Blue jeans, 32, Blue, 3 |
| Bought from, Buy price | China, 58 (in yuan; rupees for India and Nepal) |
| Expenses per piece | 800: transport, customs, tax and the like together, in Nepali rupees |
| Selling price | 3270 |
| Category | Optional |

**Total cost**, **Profit per piece** and **Profit margin** calculate by themselves. **Stock now** comes from the website every 15 minutes. The value of a yuan and an Indian rupee is on the page **Rates**.

Then choose a **Status**. It counts for all lines with that name:

- **Create** makes a new product. Customers can't see it yet: open the link under **Add photos here**, add photos, tick **Visible in shop** and save.
- **Update** gives a product that is already on the website this price and cost. It never changes the stock.

Bought a new size later? Add a line with the same name and choose **Create** again: only the new size is added.
Bought more of the same size? Add a line for your record, choose **Update**, and raise the stock in **Admin → Stock and prices**.
The website keeps one cost per product: the average of your lines, counted by pieces.

### Who may open the Sheet

Everybody who can **edit** the Sheet can change prices on the website, and sees your sales and cost prices.
Share it only with people you trust with that. Staff who only sell need the Telegram bot, not the Sheet.

## Telegram: a summary every evening

1. In Telegram, open **@BotFather** (with the blue tick), send `/newbot`, and choose a name and a username. It answers with a token. Keep it private, like a password.
2. In the script, open **Project Settings** (the gear), then **Script Properties**, **Add script property**: name `TELEGRAM_TOKEN`, value the token. Save.
3. Open your new bot in Telegram and press **Start**. For your whole team, add the bot to a group and write `/start` there instead.
4. In the script, choose **connectTelegram** and press **Run**. Your bot writes "Connected".
5. Choose **testSummary** and press **Run** to see today's summary now.

It comes around 9 pm, Nepal time. Orders after that are in the next message, under "Yesterday in full".

## Telegram: prices and selling for staff

Staff send the code from the price tag and get the price and the stock. They can also sell with a discount.
The website, its stock, the reports and the Sheet all count these sales like those of the Sell page.

1. In Supabase → SQL Editor, run `supabase/migrations/014_telegram_staff.sql`.
2. In the script, choose **startStaffBot** and press **Run**. The log shows the link to your bot.
   Connect the summary (above) first. The bot must not be used by another program.
3. Each seller needs an account on the website and your permission: **Admin → Customers → the person → Let this person sell**.
4. The seller opens the website's **Sell** page, presses **Get my code** and sends that code to the bot. This is needed once.

| Send | What happens |
|---|---|
| `A1011` | Price and stock |
| `A1011 x2` | A sale of 2 pieces to check |
| `A1011 -100` | Rs. 100 off |
| `A1011 A1020 -5%` | Two items, 5% off |

Nothing is sold until the seller taps how the customer paid. Pressing twice never sells twice.
The discount limit of the Sell page applies here too. Admins have no limit. Only admins can cancel a sale, on the website.

Somebody leaves? Press **Stop selling** on their page in Admin. The bot stops working for them at once.
**stopStaffBot** in the script switches the bot off for everybody.

## Last step

If you use the bill emails, choose **Deploy → Manage deployments → Edit → New version**, so they use the new script too.

## If something stops

Google emails the shop's Gmail when the script fails, and says why. In the script, **Executions** shows every run.
To stop it, open **Triggers** (the clock) in the script and delete the line.
