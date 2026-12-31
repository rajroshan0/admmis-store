/**
 * The shop's helper at Google. It lives at script.google.com, not on the website, and does three things:
 *  1. sends bills and new-order emails from the shop's Gmail   (docs/bill-email.md)
 *  2. copies all sales and products into a Google Sheet, every 15 minutes (docs/sheet-and-telegram.md)
 *  3. brings new prices and new products from that Sheet to the website   (docs/sheet-and-telegram.md)
 *  4. sends a summary of the day to Telegram, around 9 pm                 (docs/sheet-and-telegram.md)
 *  5. switches on the Telegram bot for staff: prices and selling          (docs/sheet-and-telegram.md)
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

/** Run this once. It makes the Sheet, fills it, and copies new sales every 15 minutes from then on. It is fine to run it again. */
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
  everyTime("copySales").everyMinutes(15).create();
  removeTimers("onSheetEdit");
  ScriptApp.newTrigger("onSheetEdit").forSpreadsheet(store.getProperty("SHEET_ID")).onEdit().create();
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
    copyPrices(book, data.products);
    prepareCosts(book, data.products.categories);
    copyStock(book.getSheetByName(COSTS), data.products.rows);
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

// ─── From the Sheet to the website ──────────────────────────────────────────

var PRICES = "Change prices", COSTS = "Cost and price", RATES = "Rates", OLD_NEW = "New products", YELLOW = "#fff9db";
var PRICE_HEAD = ["ID", "Product", "Category", "Price now", "Old price now", "Cost now", "Profit now", "On the website", "New price", "New old price", "New cost", "Show (Yes / Hidden)", "Status", "Answer"];
var COST_HEAD = ["Name", "Size", "Colour", "Pieces", "Bought from", "Buy price (their money)", "Expenses per piece (Rs.)", "Total cost (Rs.)", "Selling price (Rs.)", "Profit per piece (Rs.)", "Profit margin", "Stock now", "Category (optional)", "Status", "Answer", "Add photos here", "ID"];

/** One line per product. The white cells are what the website has now; the yellow ones are left alone. */
function copyPrices(book, products) {
  var sheet = book.getSheetByName(PRICES) || book.insertSheet(PRICES);
  if (sheet.getLastRow() === 0) {
    head(sheet, PRICE_HEAD);
    sheet.hideColumns(1);
    choices(sheet, 12, ["Yes", "Hidden"]);
    choices(sheet, 13, ["Update"]);
    sheet.getRange(2, 9, sheet.getMaxRows() - 1, 5).setBackground(YELLOW);
  }
  var wanted = {}, seen = {};
  products.prices.forEach(function (line) { wanted[line[0]] = line; });
  var last = sheet.getLastRow();
  var now = last > 1 ? sheet.getRange(2, 1, last - 1, 8).getValues() : [];
  // From the bottom up, so that removing a line doesn't move the ones still to come.
  for (var i = now.length - 1; i >= 0; i--) {
    if (!now[i][0]) continue;
    var line = wanted[now[i][0]];
    if (!line || seen[line[0]]) sheet.deleteRow(i + 2);
    else {
      seen[line[0]] = true;
      if (now[i].join("|") !== line.join("|")) sheet.getRange(i + 2, 1, 1, 8).setValues([line.map(asText)]);
    }
  }
  var fresh = products.prices.filter(function (line) { return !seen[line[0]]; });
  if (fresh.length) {
    var at = sheet.getLastRow() + 1, rows = sheet.getMaxRows();
    if (rows < at + fresh.length - 1) sheet.insertRowsAfter(rows, at + fresh.length - 1 - rows);
    sheet.getRange(at, 1, fresh.length, 8).setValues(fresh.map(function (line) { return line.map(asText); }));
  }
}

/** What was bought, at what cost, and the price to sell it for. One line for each size. The timer changes only "Stock now". */
function prepareCosts(book, categories) {
  var rates = book.getSheetByName(RATES);
  if (!rates) {
    rates = book.insertSheet(RATES);
    head(rates, ["Bought from", "Money", "1 of it in Rs."]);
    rates.getRange(2, 1, 3, 3).setValues([["China", "CNY", 24], ["India", "INR", 1.6], ["Nepal", "NPR", 1]]);
    rates.getRange(2, 3, 3, 1).setBackground(YELLOW);
  }
  var sheet = book.getSheetByName(COSTS);
  if (!sheet) {
    sheet = book.insertSheet(COSTS);
    head(sheet, COST_HEAD);
    sheet.hideColumns(17);
    var count = sheet.getMaxRows() - 1, total = [], profit = [];
    // Sizes like 4-5 stay text. Google would make a date of them.
    sheet.getRange(2, 2, count, 2).setNumberFormat("@");
    for (var row = 2; row <= count + 1; row++) {
      total.push(["=IF(OR(E" + row + '="",F' + row + '=""),"",ROUND(F' + row + "*VLOOKUP(E" + row + "," + RATES + "!$A$2:$C$4,3,0)+G" + row + ",0))"]);
      profit.push(["=IF(OR(H" + row + '="",I' + row + '=""),"",I' + row + "-H" + row + ")", "=IF(OR(J" + row + '="",I' + row + '=0),"",J' + row + "/I" + row + ")"]);
    }
    sheet.getRange(2, 8, count, 1).setFormulas(total);
    sheet.getRange(2, 10, count, 2).setFormulas(profit);
    sheet.getRange(2, 11, count, 1).setNumberFormat("0%");
    choices(sheet, 5, ["China", "India", "Nepal"]);
    choices(sheet, 14, ["Create", "Update"]);
    [[1, 7], [9, 1], [13, 2]].forEach(function (part) { sheet.getRange(2, part[0], count, part[1]).setBackground(YELLOW); });
  }
  choices(sheet, 13, categories);
  // The page this one replaces, unless somebody wrote on it.
  var old = book.getSheetByName(OLD_NEW);
  if (old && old.getLastRow() < 2) book.deleteSheet(old);
}

function head(sheet, names) {
  sheet.getRange(1, 1, 1, names.length).setValues([names]).setFontWeight("bold");
  sheet.setFrozenRows(1);
}

function choices(sheet, column, list) {
  var rule = SpreadsheetApp.newDataValidation().requireValueInList(list, true).setAllowInvalid(true).build();
  sheet.getRange(2, column, sheet.getMaxRows() - 1, 1).setDataValidation(rule);
}

/** Google runs this after every change in the Sheet. Only the words Update and Create under Status do something. */
function onSheetEdit(e) {
  var sheet = e.range.getSheet(), page = sheet.getName();
  if (page !== PRICES && page !== COSTS && page !== OLD_NEW) return;
  var status = page === PRICES ? 13 : page === COSTS ? 14 : 10;
  if (e.range.getColumn() > status || e.range.getLastColumn() < status || e.range.getLastRow() < 2) return;
  var lock = LockService.getScriptLock();
  lock.waitLock(60000);
  try {
    // Several lines at once also work, for example after filling down.
    for (var row = Math.max(2, e.range.getRow()); row <= e.range.getLastRow(); row++) {
      var word = String(sheet.getRange(row, status, 1, 1).getValues()[0][0]).trim().toLowerCase();
      if (page === PRICES && word === "update") sendPrice(sheet, row);
      if (page === COSTS && (word === "create" || word === "update")) sendCosts(sheet, row, word);
      if (page === OLD_NEW && word === "create") tellRow(sheet, row, status, "Not created", "Use the page " + COSTS + " now.");
    }
  } finally {
    lock.releaseLock();
  }
}

function sendPrice(sheet, row) {
  var v = sheet.getRange(row, 1, 1, 12).getValues()[0];
  if (!v[0]) return tellRow(sheet, row, 13, "Not saved", "This line has no product.");
  var result = change({ action: "update", id: v[0], price: v[8], old_price: v[9], cost: v[10], show: v[11] });
  if (result.ok) {
    sheet.getRange(row, 1, 1, 8).setValues([result.line.map(asText)]);
    sheet.getRange(row, 9, 1, 4).clearContent();
  }
  tellRow(sheet, row, 13, result.ok ? "Saved" : "Not saved", result.ok ? "On the website since " + clock() : result.message);
}

/** Writes next to each line how many pieces the website has now. */
function copyStock(sheet, rows) {
  var last = sheet.getLastRow(), stock = {};
  if (last < 2) return;
  var key = function (name, size, colour) { return [name, size, colour].map(function (x) { return String(x).trim().toLowerCase(); }).join("|"); };
  rows.forEach(function (row) { stock[key(row[1], row[3], row[4])] = (stock[key(row[1], row[3], row[4])] || 0) + row[7]; });
  var lines = sheet.getRange(2, 1, last - 1, 12).getValues();
  var now = lines.map(function (v) { var n = stock[key(v[0], v[1], v[2])]; return [v[0] === "" || n === undefined ? "" : n]; });
  if (now.some(function (n, i) { return n[0] !== lines[i][11]; })) sheet.getRange(2, 12, last - 1, 1).setValues(now);
}

/** All lines with the same name are one product. Create makes it, Update changes its price and cost. */
function sendCosts(sheet, row, word) {
  var all = sheet.getRange(2, 1, sheet.getLastRow() - 1, 17).getValues();
  var key = function (value) { return String(value).trim().toLowerCase(); };
  var line = all[row - 2], name = key(line[0]), same = [];
  if (!name) return tellRow(sheet, row, 14, "Not saved", "Write a name.");
  all.forEach(function (v, i) { if (key(v[0]) === name) same.push({ row: i + 2, v: v }); });
  var id = line[16] || same.map(function (x) { return x.v[16]; }).filter(String)[0] || "";

  // One product has one cost on the website: the average, counted by pieces.
  var money = 0, pieces = 0, wrong = "";
  same.forEach(function (x) {
    if (x.v[7] === "") return;
    if (typeof x.v[7] !== "number") wrong = "Line " + x.row + ": choose China, India or Nepal, and write prices as plain numbers.";
    var n = Number(x.v[3]) || 1;
    money += x.v[7] * n;
    pieces += n;
  });
  same.forEach(function (x) {
    if (Object.prototype.toString.call(x.v[1]) === "[object Date]") wrong = "Line " + x.row + ": Google made a date of the size. Write it with a ' in front, like '4-5.";
  });
  var prices = same.map(function (x) { return x.v[8]; }).filter(String);
  var price = line[8] === "" && word === "create" ? prices[0] : line[8];
  if (word === "create" && prices.some(function (p) { return String(p) !== String(price); })) {
    wrong = "The lines called " + line[0] + " have different selling prices. Use one price, or different names, for example Jeans 261 and Jeans 268.";
  }
  var result = { ok: false, message: wrong };
  if (!wrong) {
    // The number of a new product is written down first. When the internet stops, asking again doesn't make a second one.
    if (!id && word === "create") {
      id = Utilities.getUuid();
      same.forEach(function (x) { sheet.getRange(x.row, 17, 1, 1).setValues([[id]]); });
      SpreadsheetApp.flush();
    }
    var body = { action: word, name: line[0], price: price, cost: pieces ? Math.round(money / pieces) : "" };
    if (id) body.id = id;
    if (word === "create") {
      body.category = line[12] || same.map(function (x) { return x.v[12]; }).filter(String)[0] || "";
      body.lines = same.map(function (x) { return { size: x.v[1], colour: x.v[2], pieces: x.v[3] }; });
    }
    result = change(body);
  }
  if (word === "update") {
    if (result.ok) sheet.getRange(row, 17, 1, 1).setValues([[result.line[0]]]);
    return tellRow(sheet, row, 14, result.ok ? "Saved" : "Not saved", result.ok ? "Price and cost are on the website since " + clock() + ". Stock is not changed." : result.message);
  }
  same.forEach(function (x) {
    if (result.ok) sheet.getRange(x.row, 16, 1, 2).setValues([[result.link, id]]);
    tellRow(sheet, x.row, 14, result.ok ? "Created" : "Not created", result.ok ? result.message + " " + clock() : result.message);
  });
}

function change(body) {
  try {
    return callSite("sheet", body);
  } catch (error) {
    return { ok: false, message: String(error.message || error) + " Choose the status again to retry." };
  }
}

function tellRow(sheet, row, status, word, answer) {
  sheet.getRange(row, status, 1, 2).setValues([[word, answer]]);
}

function clock() {
  return Utilities.formatDate(new Date(), NEPAL, "d MMM, HH:mm");
}

// ─── Telegram ───────────────────────────────────────────────────────────────

/** Run this once, after you pressed Start in the chat with your bot. The summary then goes to that chat. */
function connectTelegram() {
  var store = PropertiesService.getScriptProperties(), staffBot = store.getProperty("STAFF_BOT");
  // Telegram brings messages either to the website or to this function, not to both.
  if (staffBot) telegram("deleteWebhook", {});
  var chats = telegram("getUpdates", {}).filter(function (u) { return u.message; }).map(function (u) { return u.message.chat; });
  if (!chats.length) throw new Error("Open your bot in Telegram, press Start or write it a message, then run this again.");
  var chat = chats[chats.length - 1];
  store.setProperty("TELEGRAM_CHAT", String(chat.id));
  if (staffBot) startStaffBot();
  everyTime("dailySummary").inTimezone(NEPAL).atHour(21).nearMinute(0).everyDays(1).create();
  tell("Connected. The summary of the day comes here every evening, around 9 pm.");
  Logger.log("Connected to: " + (chat.title || [chat.first_name, chat.last_name].filter(String).join(" ")) + ". If this is not you, write to your bot and run this again.");
}

/** Run this once. After that the website answers your staff in the bot: prices, stock and sales. */
function startStaffBot() {
  var store = PropertiesService.getScriptProperties(), secret = store.getProperty("SECRET");
  if (!secret) throw new Error("Run setup first.");
  telegram("setWebhook", {
    url: SITE + "/api/telegram", secret_token: sha256("telegram:" + secret), allowed_updates: ["message", "callback_query"], max_connections: 5, drop_pending_updates: true,
  });
  store.setProperty("STAFF_BOT", "1");
  Logger.log("The staff bot is on: https://t.me/" + telegram("getMe", {}).username);
}

/** Run this to switch the staff bot off. The summary of the day still comes. */
function stopStaffBot() {
  telegram("deleteWebhook", { drop_pending_updates: true });
  PropertiesService.getScriptProperties().deleteProperty("STAFF_BOT");
  Logger.log("The staff bot is off.");
}

function sha256(text) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, text).map(function (b) { return ("0" + (b & 255).toString(16)).slice(-2); }).join("");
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

/** Sales of the last days from the website. */
function askSite(days) {
  return callSite("sales-feed", { days: days });
}

/** The website may be asleep, so it gets a few tries. Asking twice never changes anything twice. */
function callSite(path, body) {
  var secret = PropertiesService.getScriptProperties().getProperty("SECRET");
  if (!secret) throw new Error("Run setup first.");
  body.secret = secret;
  var problem;
  for (var i = 0; i < 4; i++) {
    if (i) Utilities.sleep(15000);
    try {
      var response = UrlFetchApp.fetch(SITE + "/api/shop/" + path, {
        method: "post", contentType: "application/json", payload: JSON.stringify(body), muteHttpExceptions: true,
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
  throw new Error("No answer from the website: " + problem);
}

/** A new timer for one function, in place of its old one. */
function everyTime(name) {
  removeTimers(name);
  return ScriptApp.newTrigger(name).timeBased();
}

function removeTimers(name) {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === name) ScriptApp.deleteTrigger(t);
  });
}
