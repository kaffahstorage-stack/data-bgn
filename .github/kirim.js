// Pengirim notifikasi SPPG. Jangan console.log nama atau data: log Actions di repo publik bisa dibaca siapa saja.
const ZONA = "Asia/Makassar"; // WITA
const HARI = 864e5;

function tanggal(ms) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: ZONA }).format(ms);
}

function daftar(arr) {
  const nama = arr.slice(0, 3).map(d => d.nama).join(", ");
  return arr.length > 3 ? `${nama}, +${arr.length - 3} lainnya` : nama;
}

// target yang sudah tercapai: HP (nilai proyek & uang masuk) dan semua tagihan lunas
function targetTercapai(doc) {
  const all = doc.data || [], g = doc.gaji || {}, t = Number(g.uang) || 200000000, hasil = [];
  const bayar = d => (d.bayar || []).reduce((a, b) => a + (Number(b.amt) || 0), 0);
  const nilai = all.reduce((a, d) => a + (Number(d.harga) || 0), 0), terima = all.reduce((a, d) => a + bayar(d), 0);
  const rp = n => "Rp " + Math.round(n).toLocaleString("id-ID");
  // nilai proyek dan uang masuk harus sama-sama mencapai target
  if (all.length && nilai >= t && terima >= t)
    hasil.push({ k: `uang:${t}`, tag: "target-hp", title: `📱 ${g.hp || "iPhone 15 / 15 Pro"}`, body: `🏆 Target ${rp(t)} tercapai! Uang masuk sudah ${rp(terima)}. Saatnya ambil HP-nya 🎉`, url: "./index.html#dashboard" });
  if (all.length && all.every(d => Number(d.harga) > 0 && bayar(d) >= Number(d.harga)))
    hasil.push({ k: `lunas:${all.length}`, tag: "target-lunas", title: "🏆 Semua tagihan lunas!", body: `Pembayaran dari ${all.length} SPPG sudah diterima penuh 💰`, url: "./index.html#keuangan" });
  return hasil;
}

function susun(data, mode, now) {
  const hariIni = tanggal(now), besok = tanggal(now + HARI);
  const belum = data.filter(d => d.status !== "selesai");
  const pesan = [];
  const tambah = (tag, title, arr, body, url) => {
    if (arr.length) pesan.push({ tag, title, body: body || daftar(arr), url: "./index.html#" + url });
  };

  if (mode === "sore") {
    const b = belum.filter(d => d.jadwal === besok);
    tambah("besok", `Besok ada ${b.length} pemasangan`, b, `${daftar(b)}. Siapkan alatnya ya`, "jadwal");
    return pesan;
  }

  const h = belum.filter(d => d.jadwal === hariIni);
  tambah("hari-ini", `Hari ini ada ${h.length} pemasangan`, h, null, "jadwal");

  const l = belum.filter(d => d.jadwal && d.jadwal < hariIni);
  tambah("terlewat", `${l.length} jadwal terlewat`, l, null, "monitoring");

  const m = data.filter(d => d.status === "proses" && now - (d.upd || d.id) > 3 * HARI);
  tambah("mandek", `${m.length} pekerjaan belum diperbarui 3 hari`, m, null, "monitoring");

  // tagihan: hanya hari Senin, tanpa nominal
  const senin = new Date(hariIni + "T00:00:00Z").getUTCDay() === 1;
  const t = data.filter(d => (+d.harga || 0) > (d.bayar || []).reduce((a, b) => a + b.amt, 0));
  if (senin) tambah("tagihan", `${t.length} SPPG belum lunas`, t, "Buka Keuangan untuk detailnya", "keuangan");

  return pesan;
}

async function main() {
  const admin = require("firebase-admin");
  admin.initializeApp({ credential: admin.credential.cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT)) });

  // statistik publik untuk website Wiracom: angka, nama PC, dan nama SPPG + status saja (tanpa kepala/alamat/telepon/harga)
  try {
    const doc = (await admin.firestore().doc("tim/sppg-data").get()).data() || {};
    const semua = doc.data || [];
    const selesai = semua.filter(d => d.status === "selesai");
    const tersambung = selesai.length;
    // Status PC sama seperti di aplikasi (pcSt): dari SPPG yang memilih PC itu (pcId).
    // Cadangan untuk data lama: cocokkan nama kepala / nama PC di BAST dengan SPPG yang sudah selesai.
    // Yang dikirim ke publik HANYA nama PC + status, tanpa nama kepala/alamat/SPPG.
    const low = v => String(v || "").trim().toLowerCase();
    const kepalaSelesai = new Set(selesai.map(d => low(d.kepala)).filter(Boolean));
    const pcDiBast = new Set(selesai.map(d => low((d.bast || {}).sn)).filter(Boolean));
    const statusPc = p => {
      const u = semua.find(x => x.pcId && String(x.pcId) === String(p.id));
      if (u) return u.status === "selesai" ? "done" : u.status === "proses" ? "work" : "wait";
      return kepalaSelesai.has(low(p.kepala)) || pcDiBast.has(low(p.pc)) ? "done" : "free";
    };
    const pcs = (doc.pc || [])
      .map(p => { const st = statusPc(p); return { nama: String(p.pc || "").trim(), st, on: st === "done" }; })
      .filter(p => p.nama)
      .sort((a, b) => a.nama.localeCompare(b.nama, "id", { numeric: true }));
    // Daftar dapur untuk website: nama SPPG, status, WILAYAH (disimpulkan dari alamat, alamatnya sendiri tidak dikirim)
    // dan tanggal selesai. Tanpa kepala, alamat, telepon, harga.
    const WILAYAH = [
      ["Banjarbaru", /banjarbaru|landasan ulin|liang anggang|cempaka|guntung|\bgt\.? ?(manggis|payung)|syamsudin noor|loktabat|mentaos|sungai besar|kemuning|sungai ulin/],
      ["Banjarmasin", /banjarmasin|kelayan|pekapuran|alalak|teluk tiram|sungai jingah|\bkuin\b|kertak baru|surgi mufti/],
      ["Tanah Laut", /tanah laut|pelaihari|pleihari|bati[- ]?bati|takisung|jorong|kurau|panyipatan|kintap|tambang ulang|batu ampar|sungai jelai|martadah/],
      ["Hulu Sungai Selatan", /hulu sungai selatan|\bhss\b|kandangan|angkinang|\bdaha\b|telaga langsat/],
      ["Hulu Sungai Tengah", /hulu sungai tengah|\bhst\b|barabai|batu benawa|pagat|haruyan|pandawan/],
      ["Hulu Sungai Utara", /hulu sungai utara|\bhsu\b|amuntai|alabio|babirik|sungai pandan/],
      ["Tapin", /tapin|rantau|candi laras|margasari|baringin/],
      ["Barito Kuala", /barito kuala|batola|marabahan|anjir|tamban|wanaraya|belawang|mandastana|kuripan|rantau badauh/],
      ["Tanah Bumbu", /tanah bumbu|tanbu|batulicin|satui|kusan|simpang empat batulicin|angsana|sungai loban/],
      ["Kotabaru", /kotabaru|kota baru|pulau laut|sebuku|sampanahan|kelumpang|pamukan/],
      ["Balangan", /balangan|paringin|juai|halong|awayan/],
      ["Tabalong", /tabalong|murung pudak|kelua|muara uya|haruai|upau/],
      ["Banjar", /kab(upaten|\.)? ?banjar\b|\bbanjar\b|martapura|gambut|sungai tabuk|astambul|kertak hanyar|karang intan|mataraman|simpang empat|pengaron|aluh/],
    ];
    // Dapur yang wilayahnya tidak bisa dibaca dari nama/alamat (nama tempatnya ada di lebih dari satu kabupaten),
    // dipastikan langsung di sini. Kunci: nama SPPG huruf kecil.
    const WILAYAH_PASTI = {
      "sppg sungai pinang": "Tanah Laut",   // Desa Sungai Pinang, Kec. Tambang Ulang (bukan Kec. Sungai Pinang, Kab. Banjar)
      "sppg jilatan": "Tanah Laut",         // arah Pelaihari
      "tbs": "Banjarbaru",                  // sekitar Sungai Ulin
      "batara": "Banjarbaru",               // sekitar Sungai Ulin
    };
    const wilayahOf = d => {
      const pasti = WILAYAH_PASTI[low(d.nama).trim()];
      if (pasti) return pasti;
      const t = [d.nama, d.alamat, (d.bast || {}).kota].map(low).join(" ");
      const hit = WILAYAH.find(([, re]) => re.test(t));
      return hit ? hit[0] : "Lainnya";
    };
    const tglSelesai = d => {
      const b = (d.bast || {}).tgl;
      if (b && /^\d{4}-\d{2}-\d{2}$/.test(b)) return Date.parse(b + "T12:00:00+08:00");
      return d.doneAt && d.doneAt !== d.id ? Number(d.doneAt) : 0;   // doneAt yang sama dengan id hanyalah isian lama, bukan tanggal selesai
    };
    const sppg = semua
      .map(d => {
        const st = d.status === "selesai" ? "done" : d.status === "proses" ? "work" : "wait";
        const o = { nama: String(d.nama || "").trim(), st, wil: wilayahOf(d) };
        const t = st === "done" ? tglSelesai(d) : 0;
        if (t > 0) o.done = t;
        return o;
      })
      .filter(d => d.nama);
    await admin.firestore().doc("publik/statistik").set({ tersambung, pcs, sppg, diperbarui: Date.now() });
    console.log("Statistik publik diperbarui");
  } catch (e) { console.log("Statistik publik gagal:", e.message); }
  // token dari secret + perangkat yang mendaftar sendiri lewat website
  const devRef = admin.firestore().doc("tim/perangkat");
  const dev = ((await devRef.get()).data() || {}).tokens || [];
  const tokens = [...new Set([...(process.env.FCM_TOKENS || "").split(/[\s,]+/), ...dev].filter(Boolean))];
  if (!tokens.length) throw new Error("Belum ada perangkat terdaftar");
  const basi = new Set();

  const mode = process.env.MODE || "pagi";
  let pesan = [];
  const ekstra = [];
  if (mode === "ai") {
    // perayaan: SPPG yang baru berubah jadi "selesai" sejak pengecekan terakhir
    const isi = (await admin.firestore().doc("tim/sppg-data").get()).data() || {};
    const all = isi.data || [];
    const done = all.filter(d => d.status === "selesai").map(d => String(d.id));
    const catatan = (await devRef.get()).data() || {};
    const lama = catatan.selesaiIds;
    if (Array.isArray(lama)) {
      const baru = all.filter(d => d.status === "selesai" && !lama.includes(String(d.id)));
      const sisa = all.length - done.length;
      const ekor = sisa ? `Tinggal ${sisa} lagi, ayo!` : "Semua SPPG sudah selesai! 🏆";
      for (const d of baru) ekstra.push({ tag: "raya", title: `🎉 ${d.nama} selesai!`, body: ekor, url: "./index.html#sppg" });
    }
    // target: kirim sekali saat tercapai
    const capai = targetTercapai(isi), sudah = catatan.targetIds || [];
    for (const { k, ...p } of capai) if (!sudah.includes(k)) ekstra.push(p);
    await devRef.set({ selesaiIds: done, targetIds: capai.map(x => x.k) }, { merge: true });

    // rapor mingguan baru dari asisten
    const rpRef = admin.firestore().doc("tim/rapor-mingguan");
    const rp = (await rpRef.get()).data();
    if (rp && rp.terkirim === false) {
      let judul = "Rapor minggu ini sudah siap";
      try { judul = JSON.parse(rp.daftar)[0].judul || judul; } catch (e) {}
      ekstra.push({ tag: "rapor", title: "📊 Rapor mingguan siap", body: String(judul).slice(0, 140), url: "./index.html#rapor" });
      await rpRef.update({ terkirim: true });
    }

    // laporan dari asisten Claude: kirim sekali, hanya kalau masih baru (< 6 jam)
    const ref = admin.firestore().doc("tim/laporan-ai");
    const d = (await ref.get()).data();
    if (d && !d.terkirim && d.waktu && Date.now() - d.waktu < 6 * 36e5) pesan = [{ tag: "ai-" + (d.sesi || "laporan"), title: String(d.judul || "Laporan Asisten"), body: String(d.ringkas || "Ketuk untuk membaca laporan"), url: "./index.html#dashboard" }];
    if (pesan.length) await ref.update({ terkirim: true });
  } else if (mode === "target") {
    // kirim ulang manual: hanya target yang memang sudah tercapai
    const isi = (await admin.firestore().doc("tim/sppg-data").get()).data() || {};
    pesan = targetTercapai(isi).map(({ k, ...p }) => p);
  } else if (mode === "tes") {
    pesan = [{ tag: "tes", title: "Tes notifikasi", body: "Kalau ini muncul, notifikasimu sudah jalan", url: "./index.html" }];
  } else {
    const snap = await admin.firestore().doc("tim/sppg-data").get();
    pesan = susun((snap.data() || {}).data || [], mode, Date.now());
  }

  pesan = [...ekstra, ...pesan];
  if (!pesan.length) { console.log(`Mode ${mode}: tidak ada yang perlu dikirim`); return; }
  let gagal = 0;
  for (const p of pesan) {
    const r = await admin.messaging().sendEachForMulticast({ tokens, data: p, webpush: { headers: { Urgency: "high", TTL: "43200" } } });
    r.responses.forEach((x, i) => {
      if (x.success) { console.log("OK perangkat", i); return; }
      console.log("Error perangkat", i, x.error.code);
      // token kedaluwarsa (aplikasi dihapus/data dibersihkan): buang, bukan dianggap gagal
      if (/not-registered|invalid-registration-token|invalid-argument/.test(x.error.code)) basi.add(tokens[i]);
      else { gagal++; console.log("Gagal kirim:", x.error.code); }
    });
  }
  const buang = [...basi].filter(t => dev.includes(t));
  if (buang.length) await devRef.update({ tokens: admin.firestore.FieldValue.arrayRemove(...buang) });
  if (basi.size) console.log(`${basi.size} perangkat kedaluwarsa dilewati`);
  console.log(`Mode ${mode}: ${pesan.length} notifikasi ke ${tokens.length} perangkat, ${gagal} gagal`);
  if (gagal) process.exit(1);
}

module.exports = { susun, targetTercapai };
if (require.main === module) main().catch(e => { console.error(e.message); process.exit(1); });
