# Google Sheet and Telegram summary

Both are free and use the script from `docs/bill-email.md`. Do that page first, up to and including the two settings in Render.
The newest version of the website must be live.

Already have the script? Paste the newest `docs/google-bill-email.gs` over the old one and save.

## Google Sheet: all sales and all products

1. In the script, choose **startSheet** at the top and press **Run**. Google asks for more permissions: **Advanced**, **Go to Bill email**, **Allow**.
2. The log shows the link to your new Sheet, "Admmis.fashion sales". It is also in the Google Drive of the shop's Gmail.

New sales are added every hour, and a sale is corrected when it is cancelled or returned (up to 60 days back).
You can sort the Sheet and write your own notes, but only to the right of the last column. Don't move columns or change the first one.
The second page, **Products**, lists every product with its code, size, colour, price, old price and stock.
It is written anew every hour, so don't write notes there. Change prices in the admin area, not in the Sheet.

The Sheet is a copy: changing it changes nothing on the website. It holds no names, phone numbers or addresses of customers, only the city.
To add up sales like the Reports page does, use the last column, **Counts in the report**.

## Telegram: a summary every evening

1. In Telegram, open **@BotFather** (with the blue tick), send `/newbot`, and choose a name and a username. It answers with a token. Keep it private, like a password.
2. In the script, open **Project Settings** (the gear), then **Script Properties**, **Add script property**: name `TELEGRAM_TOKEN`, value the token. Save.
3. Open your new bot in Telegram and press **Start**. For your whole team, add the bot to a group and write `/start` there instead.
4. In the script, choose **connectTelegram** and press **Run**. Your bot writes "Connected".
5. Choose **testSummary** and press **Run** to see today's summary now.

It comes around 9 pm, Nepal time. Orders after that are in the next message, under "Yesterday in full".

## Last step

If you use the bill emails, choose **Deploy → Manage deployments → Edit → New version**, so they use the new script too.

## If something stops

Google emails the shop's Gmail when the script fails, and says why. In the script, **Executions** shows every run.
To stop it, open **Triggers** (the clock) in the script and delete the line.
