/**
 * Google Apps Script untuk Pelajar Berkarakter
 * - Menerima data form dari bayar.html (status PENDING) → kirim email konfirmasi
 * - Menerima webhook Midtrans (update status PAID / EXPIRED) → kirim email sukses
 * - Fungsi testEmail() untuk uji coba
 *
 * Cara pakai:
 * 1. Copy seluruh kode ini ke Apps Script project kamu
 * 2. Deploy ulang sebagai Web App (Execute as: Me, Who has access: Anyone)
 * 3. Pastikan URL deploy sama dengan yang di public/bayar.html
 */

const SPREADSHEET_ID = "1WpKGqy9ARtilUnpN7rOMf3t6ZdT_titIBj2Rmk6F5Eg";
const SHEET_NAME = "Pembeli";
const MIDTRANS_SERVER_KEY = ""; // isi nanti kalau pakai signature verification
const SEND_EMAIL_ON_PENDING = true;  // email konfirmasi saat form disubmit
const SEND_EMAIL_ON_PAID = true;     // email sukses saat status PAID
const ADMIN_EMAIL = "pelajarkuberkarakter@gmail.com";

function doPost(e) {
  try {
    const raw = e.postData ? e.postData.contents : "{}";
    let data;
    try {
      data = JSON.parse(raw);
    } catch (err) {
      data = e.parameter || {};
    }

    // Deteksi webhook Midtrans
    if (data.transaction_status || (data.order_id && data.signature_key)) {
      return handleMidtransNotification(data);
    }

    // Data dari form bayar.html
    return handleBuyerForm(data);
  } catch (err) {
    return jsonResponse({ ok: false, error: err.toString() });
  }
}

function doGet(e) {
  return jsonResponse({ ok: true, message: "Pelajar Berkarakter Apps Script aktif" });
}

/** Menyimpan data pembeli + kirim email konfirmasi PENDING */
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
    return jsonResponse({ ok: false, error: "Data tidak lengkap (nama, wa, email wajib)" });
  }

  sheet.appendRow([timestamp, orderId, nama, wa, email, "PENDING", produk, ""]);

  // Kirim email konfirmasi segera setelah form disubmit
  if (SEND_EMAIL_ON_PENDING) {
    sendPendingEmail({
      orderId: orderId,
      nama: nama,
      wa: wa,
      email: email,
      produk: produk
    });
  }

  return jsonResponse({ ok: true, order_id: orderId, message: "Data tersimpan & email konfirmasi dikirim" });
}

/** Update status dari Midtrans + kirim email PAID */
function handleMidtransNotification(notif) {
  const orderId = notif.order_id;
  const trxStatus = (notif.transaction_status || "").toLowerCase();

  let newStatus = "PENDING";
  if (trxStatus === "settlement" || trxStatus === "capture") {
    newStatus = "PAID";
  } else if (trxStatus === "expire" || trxStatus === "deny" || trxStatus === "cancel") {
    newStatus = "EXPIRED";
  }

  const ss = SpreadsheetApp.openById(SPREADSHEET_ID);
  const sheet = ss.getSheetByName(SHEET_NAME);
  if (!sheet) {
    return jsonResponse({ ok: false, error: "Sheet Pembeli tidak ditemukan" });
  }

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
    // Order belum ada di sheet → catat saja
    sheet.appendRow([
      new Date().toISOString(),
      orderId,
      "",
      "",
      "",
      newStatus,
      "",
      "Dari webhook Midtrans"
    ]);
  } else {
    // Update status
    sheet.getRange(foundRow, 6).setValue(newStatus);

    // Optional: isi kolom Paid At kalau ada (kolom I di sheet lama)
    // sheet.getRange(foundRow, 9).setValue(new Date().toISOString());
  }

  // Kirim email sukses hanya jika status jadi PAID dan data pembeli ada
  if (newStatus === "PAID" && SEND_EMAIL_ON_PAID && rowData) {
    sendPaidEmail({
      orderId: orderId,
      nama: rowData[2],
      wa: rowData[3],
      email: rowData[4],
      produk: rowData[6] || "Produk Digital"
    });
  }

  return jsonResponse({ ok: true, status: newStatus });
}

/** Email konfirmasi saat form disubmit (status PENDING) */
function sendPendingEmail(info) {
  const subject = "Pesanan Diterima - " + info.orderId + " | Pelajar Berkarakter";
  const body =
    "Assalamu'alaikum " + info.nama + ",\n\n" +
    "Terima kasih! Data pesanan Anda sudah kami terima.\n\n" +
    "Order ID  : " + info.orderId + "\n" +
    "Produk    : " + info.produk + "\n" +
    "Status    : Menunggu Pembayaran\n\n" +
    "Silakan selesaikan pembayaran dalam 24 jam.\n" +
    "Setelah pembayaran berhasil, Anda akan menerima email konfirmasi berikutnya.\n\n" +
    "Jika ada pertanyaan, hubungi kami via WhatsApp.\n\n" +
    "Jazakumullahu khairan.\n" +
    "Tim Pelajar Berkarakter\n" +
    "https://pelajarberkarakter.vercel.app";

  if (info.email) {
    MailApp.sendEmail({
      to: info.email,
      subject: subject,
      body: body,
      name: "Pelajar Berkarakter"
    });
  }

  // Notifikasi ke admin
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

/** Email sukses saat status jadi PAID */
function sendPaidEmail(info) {
  const subject = "✅ Pembayaran Berhasil - " + info.orderId + " | Pelajar Berkarakter";
  const body =
    "Assalamu'alaikum " + info.nama + ",\n\n" +
    "Alhamdulillah, pembayaran Anda telah kami terima.\n\n" +
    "Order ID  : " + info.orderId + "\n" +
    "Produk    : " + info.produk + "\n" +
    "Status    : LUNAS\n\n" +
    "Akses produk digital Anda akan segera dikirimkan.\n\n" +
    "Jazakumullahu khairan.\n" +
    "Tim Pelajar Berkarakter\n" +
    "https://pelajarberkarakter.vercel.app";

  if (info.email) {
    MailApp.sendEmail({
      to: info.email,
      subject: subject,
      body: body,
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

/**
 * ===================== FUNGSI TEST =====================
 * Jalankan dari editor Apps Script (pilih fungsi → Run)
 */

/** Test email PENDING (konfirmasi pesanan) */
function testPendingEmail() {
  sendPendingEmail({
    orderId: "PB-TEST-PENDING",
    nama: "Budi Santoso",
    wa: "081234567890",
    email: ADMIN_EMAIL, // ganti ke email pribadi kalau mau tes ke inbox sendiri
    produk: "Ebook Kenali Dulu"
  });
  Logger.log("testPendingEmail selesai. Cek inbox: " + ADMIN_EMAIL);
}

/** Test email PAID (pembayaran berhasil) */
function testPaidEmail() {
  sendPaidEmail({
    orderId: "PB-TEST-PAID",
    nama: "Budi Santoso",
    wa: "081234567890",
    email: ADMIN_EMAIL,
    produk: "Ebook Kenali Dulu"
  });
  Logger.log("testPaidEmail selesai. Cek inbox: " + ADMIN_EMAIL);
}

/** Test keduanya sekaligus */
function testAllEmails() {
  testPendingEmail();
  Utilities.sleep(2000);
  testPaidEmail();
  Logger.log("Semua test email selesai.");
}
