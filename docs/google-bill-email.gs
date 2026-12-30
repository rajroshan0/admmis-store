/**
 * Sends the shop's bills from its own Gmail account. Lives at script.google.com, not on the website.
 * How to set it up: docs/bill-email.md
 */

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

/** The website calls this with one bill. Without the secret nothing happens. */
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
      attachments: [Utilities.newBlob(Utilities.base64Decode(bill.pdf), "application/pdf", bill.fileName)],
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
