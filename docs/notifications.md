# Notifications on customers' phones

Customers can turn on notifications. They get offers, news about their order and answers from the shop, also when the shop is closed on their phone.

## One step before it works

1. Supabase → SQL Editor → paste all of `supabase/migrations/018_notifications.sql` → Run.

There are no keys or settings to add. The website makes its own pair of keys in the table `push_keys` the first time. Don't delete that row: every customer would have to open the shop once more before notifications reach them again.

## How customers turn it on

- A small card after they have looked at three pages. "Not now" hides it for 30 days.
- On their order page and in the chat with the shop.
- Account → Settings → Notifications. They can also turn off only the offers there.

iPhone: Apple allows this only after Share → Add to Home Screen. The shop explains it.

Somebody without an account gets offers only. After logging out, a phone gets no news about that person's orders or chat.

## What is sent

| When | Who gets it |
| --- | --- |
| An admin saves the status Confirmed, Shipped, Delivered or Cancelled | The customer of that order |
| An admin saves the courier while the order is Shipped | The customer of that order |
| The shop answers in the chat and the customer has left | That customer. The answer itself is not shown |
| Admin → Notifications → Send | Everybody who wants offers |

Offers: at most 3 in 24 hours. Use "Try it on my phone" first.

## For developers

- `src/lib/pushServer.ts` sends (package `web-push`), `src/lib/pushClient.ts` runs in the browser, `public/sw.js` shows them. Words: `src/lib/pushCopy.ts`.
- The service worker runs only in the production build, so nothing is shown with `npm run dev`. Use `npm run build && npm start`.
- Only addresses of Google, Mozilla, Apple and Microsoft are accepted. A device that answers 404 or 410 is removed.
