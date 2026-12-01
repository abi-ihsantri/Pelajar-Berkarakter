/**
 * Google Apps Script untuk Pelajar Berkarakter
 * - Form submit (PENDING) → email konfirmasi + notifikasi admin
 * - Webhook Midtrans (PAID) → email sukses + notifikasi admin
 * - Email HTML + link WhatsApp bisa diklik dengan pesan otomatis
 *
 * Cara pakai:
 * 1. Copy seluruh kode ini ke Apps Script project kamu
 * 2. Deploy ulang sebagai Web App (Execute as: Me, Who has access: Anyone)
 * 3. Pastikan URL deploy sama dengan yang di public/bayar.html
 */

const SPREADSHEET_ID = "1WpKGqy9ARtilUnpN7rOMf3t6ZdT_titIBj2Rmk6F5Eg";
const SHEET_NAME = "Pembeli";
const MIDTRANS_SERVER_KEY = "";
const SEND_EMAIL_ON_PENDING = true;
const SEND_EMAIL_ON_PAID = true;
const ADMIN_EMAIL = "pelajarkuberkarakter@gmail.com";

// === Konfigurasi Produk & Kontak ===
const DEFAULT_PRODUK = "Aplikasi BOS-Len (Belajar Online Super) Lengkap";
const ADMIN_WA = "087771245600";           // tanpa strip, untuk link wa.me
const ADMIN_WA_DISPLAY = "08-777-124-5600"; // tampilan di email

function doPost(e) {
  try {
    const raw = e.postData ? e.postData.contents : "{}";
    let data;
    try {
      data = JSON.parse(raw);
    } catch (err) {
      data = e.parameter || {};
    }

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

/** Form submit → simpan + email PENDING */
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
  const produk = (data.produk || data.product || DEFAULT_PRODUK).toString();

  if (!nama || !wa || !email) {
    return jsonResponse({ ok: false, error: "Data tidak lengkap (nama, wa, email wajib)" });
  }

  sheet.appendRow([timestamp, orderId, nama, wa, email, "PENDING", produk, ""]);

  if (SEND_EMAIL_ON_PENDING) {
    sendPendingEmail({ orderId, nama, wa, email, produk });
  }

  return jsonResponse({ ok: true, order_id: orderId, message: "Data tersimpan & email konfirmasi dikirim" });
}

/** Webhook Midtrans → update status + email PAID */
function handleMidtransNotification(notif) {
  const orderId = notif.order_id;
  const trxStatus = (notif.transaction_status || "").toLowerCase();

  let newStatus = "PENDING";
  if (trxStatus === "settlement" || trxStatus === "capture") newStatus = "PAID";
  else if (trxStatus === "expire" || trxStatus === "deny" || trxStatus === "cancel") newStatus = "EXPIRED";

  const ss = SpreadsheetApp.openById(SPREADSHEET_ID);
  const sheet = ss.getSheetByName(SHEET_NAME);
  if (!sheet) return jsonResponse({ ok: false, error: "Sheet Pembeli tidak ditemukan" });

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
    sendPaidEmail({
      orderId: orderId,
      nama: rowData[2],
      wa: rowData[3],
      email: rowData[4],
      produk: rowData[6] || DEFAULT_PRODUK
    });
  }

  return jsonResponse({ ok: true, status: newStatus });
}

/** Buat link WhatsApp dengan pesan otomatis (CTA) */
function makeWaLink(orderId) {
  const text = encodeURIComponent(
    "Assalamu'alaikum, saya ingin menanyakan pesanan Order ID: " + orderId
  );
  return "https://wa.me/62" + ADMIN_WA.substring(1) + "?text=" + text;
}

/** Email PENDING (HTML) */
function sendPendingEmail(info) {
  const waLink = makeWaLink(info.orderId);
  const subject = "Pesanan Diterima - " + info.orderId + " | Pelajar Berkarakter";

  const html =
    "<div style='font-family:Arial,sans-serif;font-size:15px;line-height:1.6;color:#1e293b;'>" +
    "<p>Assalamu'alaikum <b>" + info.nama + "</b>,</p>" +
    "<p>Terima kasih! Data pesanan Anda sudah kami terima.</p>" +
    "<table style='border-collapse:collapse;margin:16px 0;'>" +
    "<tr><td style='padding:4px 12px 4px 0;color:#64748b;'>Order ID</td><td><b>" + info.orderId + "</b></td></tr>" +
    "<tr><td style='padding:4px 12px 4px 0;color:#64748b;'>Produk</td><td>" + info.produk + "</td></tr>" +
    "<tr><td style='padding:4px 12px 4px 0;color:#64748b;'>Status</td><td><b style='color:#d97706;'>Menunggu Pembayaran</b></td></tr>" +
    "</table>" +
    "<p>Silakan selesaikan pembayaran dalam <b>24 jam</b>.<br>" +
    "Setelah pembayaran berhasil, Anda akan menerima email konfirmasi berikutnya.</p>" +
    "<p>Jika ada pertanyaan, silakan hubungi kami via WhatsApp:<br>" +
    "<a href='" + waLink + "' style='color:#0d9488;font-weight:bold;text-decoration:none;'>" + ADMIN_WA_DISPLAY + "</a></p>" +
    "<p>Jazakumullahu khairan.<br>" +
    "Tim Pelajar Berkarakter<br>" +
    "<a href='https://pelajarberkarakter.vercel.app'>pelajarberkarakter.vercel.app</a></p>" +
    "</div>";

  if (info.email) {
    MailApp.sendEmail({
      to: info.email,
      subject: subject,
      htmlBody: html,
      name: "Pelajar Berkarakter"
    });
  }

  // Notifikasi admin (plain text cukup)
  if (ADMIN_EMAIL) {
    MailApp.sendEmail({
      to: ADMIN_EMAIL,
      subject: "[Admin] Pesanan Baru PENDING - " + info.orderId,
      body:
        "Pembeli : " + info.nama + "\n" +
        "WA      : " + info.wa + "\n" +
        "Email   : " + info.email + "\n" +
        "Order   : " + info.orderId + "\n" +
        "Produk  : " + info.produk,
      name: "Sistem PB"
    });
  }
}

/** Email PAID (HTML) */
function sendPaidEmail(info) {
  const waLink = makeWaLink(info.orderId);
  const subject = "✅ Pembayaran Berhasil - " + info.orderId + " | Pelajar Berkarakter";

  const html =
    "<div style='font-family:Arial,sans-serif;font-size:15px;line-height:1.6;color:#1e293b;'>" +
    "<p>Assalamu'alaikum <b>" + info.nama + "</b>,</p>" +
    "<p>Alhamdulillah, pembayaran Anda telah kami terima.</p>" +
    "<table style='border-collapse:collapse;margin:16px 0;'>" +
    "<tr><td style='padding:4px 12px 4px 0;color:#64748b;'>Order ID</td><td><b>" + info.orderId + "</b></td></tr>" +
    "<tr><td style='padding:4px 12px 4px 0;color:#64748b;'>Produk</td><td>" + info.produk + "</td></tr>" +
    "<tr><td style='padding:4px 12px 4px 0;color:#64748b;'>Status</td><td><b style='color:#059669;'>LUNAS</b></td></tr>" +
    "</table>" +
    "<p>Akses aplikasi BOS-Len Anda akan segera dikirimkan via WA dan email kamu.</p>" +
    "<p>Jika dalam 1×24 jam belum menerima akses, silakan hubungi kami via WhatsApp:<br>" +
    "<a href='" + waLink + "' style='color:#0d9488;font-weight:bold;text-decoration:none;'>" + ADMIN_WA_DISPLAY + "</a></p>" +
    "<p>Jazakumullahu khairan.<br>" +
    "Tim Pelajar Berkarakter<br>" +
    "<a href='https://pelajarberkarakter.vercel.app'>pelajarberkarakter.vercel.app</a></p>" +
    "</div>";

  if (info.email) {
    MailApp.sendEmail({
      to: info.email,
      subject: subject,
      htmlBody: html,
      name: "Pelajar Berkarakter"
    });
  }

  if (ADMIN_EMAIL) {
    MailApp.sendEmail({
      to: ADMIN_EMAIL,
      subject: "[Admin] Pembayaran PAID - " + info.orderId,
      body:
        "Pembeli : " + info.nama + "\n" +
        "WA      : " + info.wa + "\n" +
        "Email   : " + info.email + "\n" +
        "Order   : " + info.orderId + "\n" +
        "Produk  : " + info.produk,
      name: "Sistem PB"
    });
  }
}

function jsonResponse(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

/** ===================== FUNGSI TEST ===================== */

function testPendingEmail() {
  sendPendingEmail({
    orderId: "PB-TEST-PENDING",
    nama: "Budi Santoso",
    wa: "081234567890",
    email: ADMIN_EMAIL,
    produk: DEFAULT_PRODUK
  });
  Logger.log("testPendingEmail selesai → cek inbox: " + ADMIN_EMAIL);
}

function testPaidEmail() {
  sendPaidEmail({
    orderId: "PB-TEST-PAID",
    nama: "Budi Santoso",
    wa: "081234567890",
    email: ADMIN_EMAIL,
    produk: DEFAULT_PRODUK
  });
  Logger.log("testPaidEmail selesai → cek inbox: " + ADMIN_EMAIL);
}

function testAllEmails() {
  testPendingEmail();
  Utilities.sleep(2000);
  testPaidEmail();
  Logger.log("Semua test email selesai.");
}
