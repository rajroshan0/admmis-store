# Emails from the shop: bills and new orders

The Sell page can email the PDF bill by itself, from the shop's own Gmail. It is free: a normal Gmail account can send to 100 people a day this way.
The same setup also emails **you** when a customer orders on the website: cash orders when they are placed, eSewa orders when they are paid.
Until it is set up, no new-order emails are sent, and the Email button opens Gmail with the message ready, and staff press send there.

## Set it up once

1. Sign in to the shop's Gmail account, then open <https://script.google.com> and choose **New project**.
2. Delete what is in the box, paste everything from `docs/google-bill-email.gs`, and save. Name it "Bill email".
3. At the top, choose **setup** next to **Run**, and press **Run**. Google asks for permission to send email as you.
   It says the app isn't verified, because you made it yourself: choose **Advanced**, then **Go to Bill email**, then **Allow**.
4. The log at the bottom now shows a line that starts with `BILL_EMAIL_SECRET=`. Keep it private, like a password.
5. Press **Deploy → New deployment**, and choose the type **Web app**. Set **Execute as** to **Me**, and **Who has access** to **Anyone**.
   "Anyone" lets the website reach it. Without the secret it sends nothing.
6. Copy the **Web app URL**. It ends in `/exec`.
7. Add both to the website's settings: in Render under **Environment**, and in `.env.local` on your computer.

   ```
   BILL_EMAIL_URL=the web app URL
   BILL_EMAIL_SECRET=the secret from step 4
   ```

New-order emails go to the shop's address in `src/lib/shop.ts`. To send them somewhere else, add `ORDER_EMAIL_TO=` with one address.

**Set it up before 1 January 2027?** The script has changed since. Paste the new `docs/google-bill-email.gs` over the old one and save it, then follow the next line, or new-order emails won't arrive.

The same script can also fill a Google Sheet and send a daily summary to Telegram: `docs/sheet-and-telegram.md`.

If the script is changed later: **Deploy → Manage deployments → Edit → New version**. The URL stays the same.

## If it doesn't send

Staff see a message and can still open Gmail by hand. The website's log says why: `wrong_secret`, `daily_limit`, or `no_answer` (check the URL and that access is **Anyone**).
Sent bills are in the shop's Gmail, under Sent.
