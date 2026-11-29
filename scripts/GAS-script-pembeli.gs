/**
 * Google Apps Script untuk Pelajar Berkarakter
 * - Menerima data form dari bayar.html (status PENDING)
 * - Menerima webhook Midtrans (update status PAID / EXPIRED)
 * - Mengirim email otomatis saat status jadi PAID
 */

const SPREADSHEET_ID = "1WpKGqy9ARtilUnpN7rOMf3t6ZdT_titIBj2Rmk6F5Eg";
const SHEET_NAME = "Pembeli";
const MIDTRANS_SERVER_KEY = "";
const SEND_EMAIL_ON_PAID = true;
const ADMIN_EMAIL = "pelajarkuberkarakter@gmail.com";

function doPost(e) {
  try {
    const raw = e.postData ? e.postData.contents : "{}";
    let data;
    try { data = JSON.parse(raw); } catch (err) { data = e.parameter || {}; }

    if (data.transaction_status || (data.order_id && data.signature_key)) {
      return handleMidtransNotification(data);
    }
    return handleBuyerForm(data);
  } catch (err) {
    return jsonResponse({ ok: false, error: err.toString() });
  }
}

function doGet(e) {
  return jsonResponse({ ok: true, message: "Pelajar Berkarakter Apps Script aktif" });
}

function handleBuyerForm(data) {
  const ss = SpreadsheetApp.openById(SPREADSHEET_ID);
  let sheet = ss.getSheetByName(SHEET_NAME);
  if (!sheet) {
    sheet = ss.insertSheet(SHEET_NAME);
    sheet.appendRow(["Timestamp", "Order ID", "Nama", "WA", "Email", "Status", "Produk", "Catatan"]);
  }

  const orderId = data.order_id || ("PB-" + Utilities.getUuid().substring(0, 8).toUpperCase());
  const timestamp = data.timestamp || new Date().toISOString();
  const nama = (data.nama || data.name || "").toString().trim();
  const wa = (data.wa || data.phone || "").toString().trim();
  const email = (data.email || "").toString().trim();
  const produk = (data.produk || data.product || "Produk Digital").toString();

  if (!nama || !wa || !email) {
    return jsonResponse({ ok: false, error: "Data tidak lengkap" });
  }

  sheet.appendRow([timestamp, orderId, nama, wa, email, "PENDING", produk, ""]);
  return jsonResponse({ ok: true, order_id: orderId, message: "Data tersimpan" });
}

function handleMidtransNotification(notif) {
  const orderId = notif.order_id;
  const trxStatus = (notif.transaction_status || "").toLowerCase();
  let newStatus = "PENDING";
  if (trxStatus === "settlement" || trxStatus === "capture") newStatus = "PAID";
  else if (trxStatus === "expire" || trxStatus === "deny" || trxStatus === "cancel") newStatus = "EXPIRED";

  const ss = SpreadsheetApp.openById(SPREADSHEET_ID);
  const sheet = ss.getSheetByName(SHEET_NAME);
  if (!sheet) return jsonResponse({ ok: false, error: "Sheet tidak ditemukan" });

  const data = sheet.getDataRange().getValues();
  let foundRow = -1;
  let rowData = null;
  for (let i = 1; i < data.length; i++) {
    if (String(data[i][1]) === String(orderId)) {
      foundRow = i + 1;
      rowData = data[i];
      break;
    }
  }

  if (foundRow === -1) {
    sheet.appendRow([new Date().toISOString(), orderId, "", "", "", newStatus, "", "Dari webhook Midtrans"]);
  } else {
    sheet.getRange(foundRow, 6).setValue(newStatus);
  }

  if (newStatus === "PAID" && SEND_EMAIL_ON_PAID && rowData) {
    sendPaidEmail({ orderId, nama: rowData[2], wa: rowData[3], email: rowData[4], produk: rowData[6] || "Produk Digital" });
  }
  return jsonResponse({ ok: true, status: newStatus });
}

function sendPaidEmail(info) {
  const subject = "✅ Pembayaran Berhasil - " + info.orderId + " | Pelajar Berkarakter";
  const body = `Assalamu'alaikum ${info.nama},\n\nAlhamdulillah, pembayaran Anda telah kami terima.\n\nOrder ID : ${info.orderId}\nProduk   : ${info.produk}\n\nAkses produk digital Anda akan segera dikirimkan.\n\nJazakumullahu khairan.\nTim Pelajar Berkarakter\nhttps://pelajarberkarakter.vercel.app`;

  if (info.email) {
    MailApp.sendEmail({ to: info.email, subject, body, name: "Pelajar Berkarakter" });
  }
  if (ADMIN_EMAIL) {
    MailApp.sendEmail({ to: ADMIN_EMAIL, subject: "[Admin] Pembayaran PAID - " + info.orderId, body: `Pembeli: ${info.nama}\nWA: ${info.wa}\nEmail: ${info.email}\nOrder: ${info.orderId}`, name: "Sistem PB" });
  }
}

function jsonResponse(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function testEmail() {
  sendPaidEmail({ orderId: "PB-TEST123", nama: "Budi Santoso", wa: "08123456789", email: ADMIN_EMAIL, produk: "Ebook Kenali Dulu" });
}
