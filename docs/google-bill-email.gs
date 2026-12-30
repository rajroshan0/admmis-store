/**
 * The shop's helper at Google. It lives at script.google.com, not on the website, and does three things:
 *  1. sends bills and new-order emails from the shop's Gmail   (docs/bill-email.md)
 *  2. copies all sales and products into a Google Sheet, every hour (docs/sheet-and-telegram.md)
 *  3. sends a summary of the day to Telegram, around 9 pm (docs/sheet-and-telegram.md)
 */
var SITE = "https://fashion.admmis.org";
var NEPAL = "Asia/Kathmandu";

/** Run this once. It asks for permission to send email, and shows the secret for the website. */
function setup() {
  var store = PropertiesService.getScriptProperties();
  var secret = store.getProperty("SECRET");
  if (!secret) {
    secret = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, "");
    store.setProperty("SECRET", secret);
  }
  Logger.log("Emails left today: " + MailApp.getRemainingDailyQuota());
  Logger.log("BILL_EMAIL_SECRET=" + secret);
}

/** The website calls this with one email, with or without a PDF. Without the secret nothing happens. */
function doPost(e) {
  var lock = LockService.getScriptLock();
  try {
    var bill = JSON.parse(e.postData.contents);
    var secret = PropertiesService.getScriptProperties().getProperty("SECRET");
    if (!secret || bill.secret !== secret) return answer("wrong_secret");
    if (!/^[^\s@,;<>"]+@[^\s@,;<>"]+\.[a-z]{2,}$/i.test(bill.to)) return answer("bad_address");
    lock.waitLock(20000);
    // The website may ask again when the internet was slow. The same request is sent once only.
    var sent = CacheService.getScriptCache();
    if (sent.get(bill.request)) return answer("sent");
    if (MailApp.getRemainingDailyQuota() < 1) return answer("daily_limit");
    MailApp.sendEmail({
      to: bill.to,
      subject: bill.subject,
      body: bill.text,
      name: bill.from,
      attachments: bill.pdf ? [Utilities.newBlob(Utilities.base64Decode(bill.pdf), "application/pdf", bill.fileName)] : [],
    });
    sent.put(bill.request, "1", 21600);
    return answer("sent");
  } catch (error) {
    console.error(error);
    return answer("failed");
  } finally {
    lock.releaseLock();
  }
}

function answer(result) {
  return ContentService.createTextOutput(JSON.stringify({ result: result })).setMimeType(ContentService.MimeType.JSON);
}

// ─── Google Sheet ───────────────────────────────────────────────────────────

/** Run this once. It makes the Sheet, fills it, and copies new sales every hour from then on. */
function startSheet() {
  var store = PropertiesService.getScriptProperties();
  if (!store.getProperty("SHEET_ID")) {
    var book = SpreadsheetApp.create("Admmis.fashion sales");
    book.setSpreadsheetTimeZone(NEPAL);
    book.getSheets()[0].setName("Sales");
    store.setProperty("SHEET_ID", book.getId());
  }
  store.deleteProperty("SHEET_FULL");
  copySales();
  everyTime("copySales").everyHours(1).create();
  Logger.log("Your Sheet: " + SpreadsheetApp.openById(store.getProperty("SHEET_ID")).getUrl());
}

/** Adds new sales and corrects the ones that changed, for example after a return. The first time it takes everything. */
function copySales() {
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    var store = PropertiesService.getScriptProperties();
    var data = askSite(store.getProperty("SHEET_FULL") ? 60 : 3660);
    var book = SpreadsheetApp.openById(store.getProperty("SHEET_ID"));
    var sheet = book.getSheetByName("Sales") || book.insertSheet("Sales");
    var width = data.header.length;
    if (sheet.getLastRow() === 0) {
      sheet.getRange(1, 1, 1, width).setValues([data.header]).setFontWeight("bold");
      sheet.setFrozenRows(1);
    }
    // A sale is found by its name in the first column, so sorting the Sheet by hand is fine.
    var have = {}, last = sheet.getLastRow();
    if (last > 1) {
      sheet.getRange(2, 1, last - 1, width).getValues().forEach(function (row, i) {
        have[row[0]] = { at: i + 2, state: state(row) };
      });
    }
    var fresh = [];
    data.rows.forEach(function (row) {
      var old = have[row[0]];
      if (!old) fresh.push(row.map(plain));
      else if (old.state !== state(row)) sheet.getRange(old.at, 1, 1, width).setValues([row.map(plain)]);
    });
    if (fresh.length) {
      var room = sheet.getMaxRows() - last;
      if (room < fresh.length) sheet.insertRowsAfter(sheet.getMaxRows(), fresh.length - room);
      sheet.getRange(last + 1, 1, fresh.length, width).setValues(fresh);
    }
    store.setProperty("SHEET_FULL", "1");
    copyProducts(book, data.products);
  } finally {
    lock.releaseLock();
  }
}

/** All products with today's prices and stock. This page is written anew every time. */
function copyProducts(book, products) {
  var sheet = book.getSheetByName("Products") || book.insertSheet("Products");
  var width = products.header.length, count = products.rows.length + 1, last = sheet.getLastRow();
  if (sheet.getMaxRows() < count) sheet.insertRowsAfter(sheet.getMaxRows(), count - sheet.getMaxRows());
  sheet.getRange(1, 1, count, width).setValues([products.header].concat(products.rows.map(function (row) { return row.map(asText); })));
  // Lines left over from products that were deleted.
  if (last > count) sheet.getRange(count + 1, 1, last - count, width).clearContent();
  sheet.getRange(1, 1, 1, width).setFontWeight("bold");
  sheet.setFrozenRows(1);
}

/** The only parts of a sale that can change later: the last four columns. */
function state(row) {
  return row.slice(-4).join("|");
}

/** Customers type their city themselves. The ' stops Google from running such text as a formula. */
function plain(value) {
  return typeof value === "string" && /^[=+\-@\t\r]/.test(value) ? "'" + value : value;
}

/** Also keeps a size like 4-5 as it is. Google would make a date of it. */
function asText(value) {
  return typeof value === "string" && /^\d/.test(value) ? "'" + value : plain(value);
}

// ─── Telegram ───────────────────────────────────────────────────────────────

/** Run this once, after you pressed Start in the chat with your bot. The summary then goes to that chat. */
function connectTelegram() {
  var chats = telegram("getUpdates", {}).filter(function (u) { return u.message; }).map(function (u) { return u.message.chat; });
  if (!chats.length) throw new Error("Open your bot in Telegram, press Start or write it a message, then run this again.");
  var chat = chats[chats.length - 1];
  PropertiesService.getScriptProperties().setProperty("TELEGRAM_CHAT", String(chat.id));
  everyTime("dailySummary").inTimezone(NEPAL).atHour(21).nearMinute(0).everyDays(1).create();
  tell("Connected. The summary of the day comes here every evening, around 9 pm.");
  Logger.log("Connected to: " + (chat.title || [chat.first_name, chat.last_name].filter(String).join(" ")) + ". If this is not you, write to your bot and run this again.");
}

/** Google runs this every evening. */
function dailySummary() {
  var store = PropertiesService.getScriptProperties();
  var today = Utilities.formatDate(new Date(), NEPAL, "yyyy-MM-dd");
  if (store.getProperty("LAST_SUMMARY") === today) return;
  var text;
  try {
    text = askSite(1).summary;
  } catch (error) {
    tell("There is no summary today, because the website did not answer. Look in the admin area under Shop sales.");
    throw error;
  }
  tell(text);
  store.setProperty("LAST_SUMMARY", today);
}

/** Run this to see today's summary in Telegram right now. */
function testSummary() {
  tell(askSite(1).summary);
}

function tell(text) {
  var chat = PropertiesService.getScriptProperties().getProperty("TELEGRAM_CHAT");
  if (!chat) throw new Error("Run connectTelegram first.");
  telegram("sendMessage", { chat_id: chat, text: text.slice(0, 4000), link_preview_options: { is_disabled: true } });
}

function telegram(method, body) {
  var token = PropertiesService.getScriptProperties().getProperty("TELEGRAM_TOKEN");
  if (!token) throw new Error("Add TELEGRAM_TOKEN under Project Settings, Script Properties.");
  var response = UrlFetchApp.fetch("https://api.telegram.org/bot" + token.trim() + "/" + method, {
    method: "post", contentType: "application/json", payload: JSON.stringify(body), muteHttpExceptions: true,
  });
  var result = JSON.parse(response.getContentText());
  if (!result.ok) throw new Error("Telegram said: " + result.description);
  return result.result;
}

// ─── Used by both ───────────────────────────────────────────────────────────

/** Sales of the last days from the website. It may be asleep, so it gets a few tries. */
function askSite(days) {
  var secret = PropertiesService.getScriptProperties().getProperty("SECRET");
  if (!secret) throw new Error("Run setup first.");
  var problem;
  for (var i = 0; i < 4; i++) {
    if (i) Utilities.sleep(15000);
    try {
      var response = UrlFetchApp.fetch(SITE + "/api/shop/sales-feed", {
        method: "post", contentType: "application/json", payload: JSON.stringify({ secret: secret, days: days }), muteHttpExceptions: true,
      });
      var code = response.getResponseCode();
      if (code === 200) return JSON.parse(response.getContentText());
      problem = "the website answered " + code;
    } catch (error) {
      code = 0;
      problem = String(error);
    }
    if (code === 401) throw new Error("BILL_EMAIL_SECRET in Render is not the secret of this script. Run setup to see it.");
    if (code === 404) throw new Error("The website does not have this part yet. Push the newest version first.");
  }
  throw new Error("No sales received: " + problem);
}

/** A new timer for one function, in place of its old one. */
function everyTime(name) {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === name) ScriptApp.deleteTrigger(t);
  });
  return ScriptApp.newTrigger(name).timeBased();
}
