# Chat with customers

Customers press **Ask for a real photo** on a product, or open **Ask the shop** in AI Fashion or at the bottom of every page. They must be logged in.
You answer in Telegram or in **Admin → Customer chats**, with text, a photo, or both.

## Switch it on

1. In Supabase → SQL Editor, run `supabase/migrations/015_shop_chat.sql` (after `014_telegram_staff.sql`).
2. For Telegram: in Render → **Environment**, add `TELEGRAM_TOKEN` with the token of the staff bot from @BotFather.
   It must be the same bot as in the Google script. Keep the token private, like a password. Save, and let Render deploy.
3. Switch on the staff bot and connect your own Telegram, if you have not yet: `docs/sheet-and-telegram.md`.

Without step 2 and 3 the chat still works, but only in Admin.

## Answer in Telegram

The bot sends you each question with the product and its link. **Reply to that message** (hold it, then Reply) with text or a photo.
Send a picture as a photo, not as a file. The bot says "Sent to …" when the customer can see it.
Every admin who connected Telegram gets the questions, and only admins can answer. A photo without Reply is sent to nobody.

## Good to know

- A customer who has left gets one email that there is an answer, if the shop's emails are switched on (`docs/bill-email.md`).
- **Waiting** in Admin means nobody has answered yet. For a last "thank you", press **No answer needed**.
- Customers can send photos too, up to 20 a day. They arrive in Telegram and in Admin. This needs `supabase/migrations/016_chat_customer_photos.sql`.
- Customers can write up to 15 messages in 10 minutes and 60 a day.
- Only the customer and admins can open a photo. Photos are kept in Supabase → Storage → `shop-chat`.
- Changed the bot's token? Change it in Render and in the Google script.
