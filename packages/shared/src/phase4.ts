import { z } from "zod";

export const ModActionTypeSchema = z.enum([
  "warning",
  "timeout_1h",
  "timeout_24h",
  "kick",
  "temp_ban_7d",
  "temp_ban_14d",
  "perm_ban",
]);
export type ModActionType = z.infer<typeof ModActionTypeSchema>;

export const ModBabSchema = z.object({
  id: z.string().min(1).max(16),
  label: z.string().min(1).max(100),
  description: z.string().max(240).default(""),
});
export type ModBab = z.infer<typeof ModBabSchema>;

export const ModRuleAyatSchema = z.object({
  code: z.string().min(1).max(32),
  bab: z.string().min(1).max(16),
  babLabel: z.string().min(1).max(80),
  pasal: z.number().int().min(1).max(999),
  ayat: z.number().int().min(1).max(999),
  pasalTitle: z.string().min(1).max(120),
  shortLabel: z.string().min(1).max(100),
  summary: z.string().min(1).max(600),
  pointsOptions: z.array(z.number().int().min(1).max(20)).min(1).default([1]),
  extraNote: z.string().max(120).optional(),
});
export type ModRuleAyat = z.infer<typeof ModRuleAyatSchema>;

export const StaffInternalRuleSchema = z.object({
  code: z.string().min(1).max(32),
  title: z.string().min(1).max(140),
  summary: z.string().min(1).max(600),
  defaultSanction: z.string().min(1).max(200),
});
export type StaffInternalRule = z.infer<typeof StaffInternalRuleSchema>;

export const ModPointTierSchema = z.object({
  minPoints: z.number().int().min(1).max(50),
  actionType: ModActionTypeSchema,
  actionLabel: z.string().min(1).max(60),
  categoryLabel: z.string().min(1).max(60),
  resetDays: z.number().int().min(1).max(3650).nullable().default(null),
  timeoutMinutes: z.number().int().min(1).max(40320).optional(),
  tempBanDays: z.number().int().min(1).max(365).optional(),
  requireTwoKey: z.boolean().default(false),
});
export type ModPointTier = z.infer<typeof ModPointTierSchema>;

export const ModTemplatesSchema = z.object({
  nativeReason: z
    .string()
    .default("[{pasal} | +{points} Poin — {action}] {reason} | Mod: @{moderator}"),
  publicWarning: z
    .string()
    .default(
      "Halo {user}, izin mengingatkan ya — untuk obrolan/tindakan tersebut kurang sesuai dengan ketentuan di {server_name} (**{pasal}**). Mohon kerja samanya untuk menjaga kenyamanan bersama ya. Apabila ada yang ingin ditanyakan, silakan hubungi tim Staff melalui Ticket. Terima kasih!"
    ),
  memberDmNotice: z
    .string()
    .default(
      [
        "**PEMBERITAHUAN TINDAKAN MODERASI — {server_name}**",
        "",
        "Halo **{user}**,",
        "Kami menginformasikan bahwa akun kamu telah dikenakan tindakan penertiban berdasarkan evaluasi tim Moderator dengan rincian sebagai berikut:",
        "",
        "• **Dasar Pelanggaran:** {pasal} ({category})",
        "• **Deskripsi Kejadian:** {reason}",
        "• **Penambahan Poin:** +{points} Poin (Total Poin Aktif Saat Ini: **{total_points}/{max_points} Poin**)",
        "• **Hukuman Diterapkan:** {action}",
        "• **Masa Reset Poin:** {reset}",
        "",
        "Keputusan ini diambil demi menjaga kenyamanan, keamanan, dan budaya saling merangkul bagi seluruh member {server_name}. Apabila kamu merasa terjadi kesalahpahaman atau ingin mengajukan keberatan/banding, silakan hubungi tim Staff secara tertib melalui kanal **Ticket** resmi.",
        "",
        "Terima kasih atas pengertian dan kerja samanya.",
        "— **Tim Moderator {server_name}**",
      ].join("\n")
    ),
  appealApprovedDm: z
    .string()
    .default(
      "Halo {user}, setelah meninjau ulang bukti dan kronologi kejadian, tim Koordinator Moderator menyetujui pengajuan banding kamu. Sanksi dan penambahan poin terkait (**{pasal}**) telah kami cabut dari catatan akun kamu. Kami mohon maaf atas ketidaknyamanan yang terjadi dan selamat beraktivitas kembali di {server_name}!"
    ),
});
export type ModTemplates = z.infer<typeof ModTemplatesSchema>;

export const DEFAULT_MOD_BABS: ModBab[] = [
  {
    id: "I",
    label: "Bab I — Etika, Kenyamanan & Budaya",
    description: "Pasal 1–5: Toksisitas, Boundaries, Topik Sensitif, Identitas, Privasi/Doxxing",
  },
  {
    id: "II",
    label: "Bab II — Kanal Teks, Voice & Bot",
    description: "Pasal 6–8: OOT/Spam, Etika VC, Salah Kanal Bot, Abuse Custom Role/Bug",
  },
  {
    id: "III",
    label: "Bab III — Promosi, Info & Keamanan",
    description: "Pasal 9–12: Invite Liar, DM Abuse, Hoaks/Fitnah, NSFW/Scam/Raid",
  },
  {
    id: "IV",
    label: "Bab IV — Kepatuhan Staff & Ticket",
    description: "Pasal 13: Abaikan Teguran, Protes Publik, Hina Staff, Punishment Evasion",
  },
];

export const DEFAULT_MOD_RULES: ModRuleAyat[] = [
  // ===================== BAB I =====================
  {
    code: "B1-P1-A1",
    bab: "I",
    babLabel: "Bab I Pasal 1 Ayat 1",
    pasal: 1,
    ayat: 1,
    pasalTitle: "Kesetaraan & Anti-Toksisitas",
    shortLabel: "Pasal 1 Ayat 1 (1 Poin • Warning) — Ketus / Sindir / Ejek Hobi",
    summary:
      "Bersikap ketus berlebihan, menyindir pasif-agresif (subtweeting), mengejek selera/hobi, mengabaikan sapaan member baru dengan ketus, atau memancing keributan kecil.",
    pointsOptions: [1],
  },
  {
    code: "B1-P1-A2",
    bab: "I",
    babLabel: "Bab I Pasal 1 Ayat 2",
    pasal: 1,
    ayat: 2,
    pasalTitle: "Kesetaraan & Anti-Toksisitas",
    shortLabel: "Pasal 1 Ayat 2 (3 Poin • TO 24 Jam) — Makian / Gatekeeping / Drama",
    summary:
      "Makian langsung ke individu, senioritas (gatekeeping), membawa drama server luar ke {server_name}, mengadu domba, menyebar kebencian kelompok, atau dogpiling.",
    pointsOptions: [3],
  },
  {
    code: "B1-P1-A3",
    bab: "I",
    babLabel: "Bab I Pasal 1 Ayat 3",
    pasal: 1,
    ayat: 3,
    pasalTitle: "Kesetaraan & Anti-Toksisitas",
    shortLabel: "Pasal 1 Ayat 3 (5–6 Poin • Temp/Perm Ban) — Bullying / SARA / Pelecehan",
    summary:
      "Perundungan (bullying), body shaming berat, ujaran kebencian SARA/gender/disabilitas, pelecehan seksual, serta ancaman fisik/mental.",
    pointsOptions: [5, 6],
  },
  {
    code: "B1-P2-A1",
    bab: "I",
    babLabel: "Bab I Pasal 2 Ayat 1",
    pasal: 2,
    ayat: 1,
    pasalTitle: "Perlindungan Batasan Pribadi (Boundaries)",
    shortLabel: "Pasal 2 Ayat 1 (1 Poin • Warning) — Intrusif Data Pribadi",
    summary:
      "Terlalu intrusif menanyakan hal pribadi (umur, alamat, status hubungan, pekerjaan secara memaksa) atau candaan canggung namun kooperatif saat diminta berhenti.",
    pointsOptions: [1],
  },
  {
    code: "B1-P2-A2",
    bab: "I",
    babLabel: "Bab I Pasal 2 Ayat 2",
    pasal: 2,
    ayat: 2,
    pasalTitle: "Perlindungan Batasan Pribadi (Boundaries)",
    shortLabel: "Pasal 2 Ayat 2 (3–4 Poin • TO 24J–Kick) — Creepy / VC Stalking / Clique",
    summary:
      "Bersikap creepy/agresif saat PDKT, membuntuti perpindahan VC member tertentu (VC stalking), mengucilkan member baru (toxic clique), atau guilt-tripping.",
    pointsOptions: [3, 4],
  },
  {
    code: "B1-P2-A3",
    bab: "I",
    babLabel: "Bab I Pasal 2 Ayat 3",
    pasal: 2,
    ayat: 3,
    pasalTitle: "Perlindungan Batasan Pribadi (Boundaries)",
    shortLabel: "Pasal 2 Ayat 3 (5–6 Poin • Temp 14H–Perm Ban) — Harassment / Blackmail",
    summary:
      "Pelecehan berulang (harassment), penguntitan digital (cyberstalking), pemerasan (blackmail), atau membuat member merasa terancam keselamatannya.",
    pointsOptions: [5, 6],
  },
  {
    code: "B1-P3-A1",
    bab: "I",
    babLabel: "Bab I Pasal 3 Ayat 1",
    pasal: 3,
    ayat: 1,
    pasalTitle: "Topik Sensitif & Safe Space",
    shortLabel: "Pasal 3 Ayat 1 (1 Poin • Warning) — Singgung Politik/Agama/Sensitif",
    summary:
      "Menyinggung politik praktis, perbedaan agama, atau topik sensitif (self-harm/depresi) secara tidak sengaja namun kooperatif saat diarahkan.",
    pointsOptions: [1],
  },
  {
    code: "B1-P3-A2",
    bab: "I",
    babLabel: "Bab I Pasal 3 Ayat 2",
    pasal: 3,
    ayat: 2,
    pasalTitle: "Topik Sensitif & Safe Space",
    shortLabel: "Pasal 3 Ayat 2 (3–4 Poin • TO 24J–Kick) — Pancing SARA / Ganggu Safe Space",
    summary:
      "Sengaja memancing debat politik/agama/SARA; memakai istilah gangguan mental sebagai ejekan; menghakimi curhatan; atau mengganggu sesi safe space.",
    pointsOptions: [3, 4],
  },
  {
    code: "B1-P4-A1",
    bab: "I",
    babLabel: "Bab I Pasal 4 Ayat 1",
    pasal: 4,
    ayat: 1,
    pasalTitle: "Identitas Akun & Larangan Penyamaran",
    shortLabel: "Pasal 4 Ayat 1 (1 Poin • Warning) — Nickname Unpingable / Kurang Pantas",
    summary:
      "Username/display name/status dengan simbol rumit (unpingable), terlalu panjang, atau kurang pantas (+ ganti nickname manual).",
    pointsOptions: [1],
    extraNote: "Ganti Nickname Manual",
  },
  {
    code: "B1-P4-A2",
    bab: "I",
    babLabel: "Bab I Pasal 4 Ayat 2",
    pasal: 4,
    ayat: 2,
    pasalTitle: "Identitas Akun & Larangan Penyamaran",
    shortLabel: "Pasal 4 Ayat 2 (3–4 Poin • TO 24J–Kick) — Avatar/Bio Vulgar / Hate",
    summary:
      "Avatar, banner, atau bio berunsur vulgar, hate symbol, atau promosi terselubung dan menolak mengganti setelah diperingatkan.",
    pointsOptions: [3, 4],
  },
  {
    code: "B1-P4-A3",
    bab: "I",
    babLabel: "Bab I Pasal 4 Ayat 3",
    pasal: 4,
    ayat: 3,
    pasalTitle: "Identitas Akun & Larangan Penyamaran",
    shortLabel: "Pasal 4 Ayat 3 (6 Poin • Perm Ban) — Impersonation / Penyamaran",
    summary:
      "Menyamar (impersonation) sebagai Owner, Staff, Developer, atau member lain untuk menipu atau mencemarkan nama baik.",
    pointsOptions: [6],
  },
  {
    code: "B1-P5-A1",
    bab: "I",
    babLabel: "Bab I Pasal 5 Ayat 1",
    pasal: 5,
    ayat: 1,
    pasalTitle: "Privasi & Keamanan Data Pribadi",
    shortLabel: "Pasal 5 Ayat 1 (4 Poin • Kick) — Bagikan Data Pribadi Sendiri di Publik",
    summary:
      "Membagikan data pribadi milik sendiri secara ceroboh di publik (nomor WA/HP, alamat lengkap, NIK, email, OTP, atau screenshot chat privat tanpa sensor).",
    pointsOptions: [4],
    extraNote: "Hapus Pesan",
  },
  {
    code: "B1-P5-A2",
    bab: "I",
    babLabel: "Bab I Pasal 5 Ayat 2",
    pasal: 5,
    ayat: 2,
    pasalTitle: "Privasi & Keamanan Data Pribadi",
    shortLabel: "Pasal 5 Ayat 2 (6 Poin • Perm Ban) — Doxxing Data Orang Lain",
    summary:
      "Menyebarkan data pribadi orang lain (doxxing) tanpa izin termasuk face reveal, alamat, sekolah/tempat kerja, medsos pribadi, nomor HP, atau rekaman suara privat.",
    pointsOptions: [6],
  },

  // ===================== BAB II =====================
  {
    code: "B2-P6-A1",
    bab: "II",
    babLabel: "Bab II Pasal 6 Ayat 1",
    pasal: 6,
    ayat: 1,
    pasalTitle: "Penggunaan Kanal Teks, Thread & Anti-Spam",
    shortLabel: "Pasal 6 Ayat 1 (1 Poin • Warning) — OOT / Salah Kamar / Thread Sampah",
    summary:
      "OOT berulang di kanal khusus, salah kamar (mischannel), mengirim meme di diskusi serius, membuka Thread sampah, atau memutus alur obrolan penting.",
    pointsOptions: [1],
  },
  {
    code: "B2-P6-A2",
    bab: "II",
    babLabel: "Bab II Pasal 6 Ayat 2",
    pasal: 6,
    ayat: 2,
    pasalTitle: "Penggunaan Kanal Teks, Thread & Anti-Spam",
    shortLabel: "Pasal 6 Ayat 2 (2–3 Poin • TO 1–24J) — Flood / Spam / Ghost Ping",
    summary:
      "Flood chat, reaction spam pada pengumuman, spam stiker/GIF, ALL CAPS terus-menerus, wall of text, spoiler palsu jebakan, atau spam mention/ghost ping.",
    pointsOptions: [2, 3],
  },
  {
    code: "B2-P6-A3",
    bab: "II",
    babLabel: "Bab II Pasal 6 Ayat 3",
    pasal: 6,
    ayat: 3,
    pasalTitle: "Penggunaan Kanal Teks, Thread & Anti-Spam",
    shortLabel: "Pasal 6 Ayat 3 (4 Poin • Kick) — Mass Mention / @everyone @here",
    summary: "Mass mention atau menyalahgunakan tag @everyone / @here tanpa izin Staff.",
    pointsOptions: [4],
  },
  {
    code: "B2-P7-A1",
    bab: "II",
    babLabel: "Bab II Pasal 7 Ayat 1",
    pasal: 7,
    ayat: 1,
    pasalTitle: "Etika Voice Channel & Kegiatan Komunitas",
    shortLabel: "Pasal 7 Ayat 1 (1 Poin • Warning) — Mic Noise / AFK di VC Penuh",
    summary:
      "Mikrofon bocor bising (noise) tanpa PTT/Noise Suppression, menumpuk akun AFK di VC penuh, atau tidak sengaja memutar soundboard.",
    pointsOptions: [1],
    extraNote: "Server Mute / Pindah AFK",
  },
  {
    code: "B2-P7-A2",
    bab: "II",
    babLabel: "Bab II Pasal 7 Ayat 2",
    pasal: 7,
    ayat: 2,
    pasalTitle: "Etika Voice Channel & Kegiatan Komunitas",
    shortLabel: "Pasal 7 Ayat 2 (2–3 Poin • TO 1–24J) — Earrape / Ganggu Acara VC",
    summary:
      "Earrape, meniup mic, voice changer ekstrem, spam soundboard, channel hopping, screen share/kamera tidak pantas, atau merusak acara rutin.",
    pointsOptions: [2, 3],
  },
  {
    code: "B2-P8-A1",
    bab: "II",
    babLabel: "Bab II Pasal 8 Ayat 1",
    pasal: 8,
    ayat: 1,
    pasalTitle: "Penggunaan Bot & Fasilitas Server",
    shortLabel: "Pasal 8 Ayat 1 (2 Poin • TO 1 Jam) — Command Bot di Kanal Umum",
    summary: "Mengetik command bot di kanal umum alih-alih di #bot-commands secara berulang.",
    pointsOptions: [2],
  },
  {
    code: "B2-P8-A2",
    bab: "II",
    babLabel: "Bab II Pasal 8 Ayat 2",
    pasal: 8,
    ayat: 2,
    pasalTitle: "Penggunaan Bot & Fasilitas Server",
    shortLabel: "Pasal 8 Ayat 2 (3–4 Poin • TO 24J–Kick) — Spam Bot / Abuse Custom Role",
    summary:
      "Spam command hingga bot lag, skip/hapus antrean lagu sembarangan, audio troll, abuse TTS, atau nama/ikon custom role menyerupai Staff / melanggar Pasal 1 & 4.",
    pointsOptions: [3, 4],
    extraNote: "Cabut Custom Role jika terkait",
  },
  {
    code: "B2-P8-A3",
    bab: "II",
    babLabel: "Bab II Pasal 8 Ayat 3",
    pasal: 8,
    ayat: 3,
    pasalTitle: "Penggunaan Bot & Fasilitas Server",
    shortLabel: "Pasal 8 Ayat 3 (5–6 Poin • Temp 14H–Perm Ban) — Eksploitasi Bug / Farming",
    summary: "Mengeksploitasi bug bot/server atau farming poin/ekonomi secara curang.",
    pointsOptions: [5, 6],
  },

  // ===================== BAB III =====================
  {
    code: "B3-P9-A1",
    bab: "III",
    babLabel: "Bab III Pasal 9 Ayat 1",
    pasal: 9,
    ayat: 1,
    pasalTitle: "Tautan Server, Promosi & Transaksi Liar",
    shortLabel: "Pasal 9 Ayat 1 (5 Poin • Temp Ban 7–14H) — Invite Liar / Poaching",
    summary:
      "Mengirim invite link server lain, promosi komunitas, ajakan pindah server (poaching), atau self-promote medsos/live terus-menerus tanpa izin.",
    pointsOptions: [5],
    extraNote: "Hapus Pesan",
  },
  {
    code: "B3-P9-A2",
    bab: "III",
    babLabel: "Bab III Pasal 9 Ayat 2",
    pasal: 9,
    ayat: 2,
    pasalTitle: "Tautan Server, Promosi & Transaksi Liar",
    shortLabel: "Pasal 9 Ayat 2 (6 Poin • Perm Ban) — Iklan Komersial / Joki / Paid Promote",
    summary:
      "Menyebarkan iklan komersial, jasa joki/top-up pribadi, tautan afiliasi, atau paid promote liar tanpa izin resmi.",
    pointsOptions: [6],
    extraNote: "Hapus Pesan",
  },
  {
    code: "B3-P10-A1",
    bab: "III",
    babLabel: "Bab III Pasal 10 Ayat 1",
    pasal: 10,
    ayat: 1,
    pasalTitle: "Interaksi Pesan Pribadi / DM Abuse",
    shortLabel: "Pasal 10 Ayat 1 (2–3 Poin • TO 1–24J) — Spam / Creepy DM",
    summary:
      "Spam DM, creepy DM, intimidasi halus, atau terus menghubungi member via DM setelah diminta berhenti (dengan bukti valid di Ticket).",
    pointsOptions: [2, 3],
  },
  {
    code: "B3-P10-A2",
    bab: "III",
    babLabel: "Bab III Pasal 10 Ayat 2",
    pasal: 10,
    ayat: 2,
    pasalTitle: "Interaksi Pesan Pribadi / DM Abuse",
    shortLabel: "Pasal 10 Ayat 2 (5–6 Poin • Temp 14H–Perm Ban) — DM Ads / Pelecehan DM",
    summary:
      "DM advertising server lain, promosi jualan, pelecehan seksual, pengancaman, atau tautan mencurigakan via DM (akun utama maupun alt).",
    pointsOptions: [5, 6],
  },
  {
    code: "B3-P11-A1",
    bab: "III",
    babLabel: "Bab III Pasal 11 Ayat 1",
    pasal: 11,
    ayat: 1,
    pasalTitle: "Larangan Misinformasi, Fitnah & Manipulasi",
    shortLabel: "Pasal 11 Ayat 1 (2–3 Poin • TO 1–24J) — Rumor / Gosip / Info Keliru",
    summary:
      "Menyebarkan rumor tidak berdasar, gosip internal belum terverifikasi, atau info keliru jadwal/aturan event.",
    pointsOptions: [2, 3],
  },
  {
    code: "B3-P11-A2",
    bab: "III",
    babLabel: "Bab III Pasal 11 Ayat 2",
    pasal: 11,
    ayat: 2,
    pasalTitle: "Larangan Misinformasi, Fitnah & Manipulasi",
    shortLabel: "Pasal 11 Ayat 2 (4–5 Poin • Kick–Temp Ban 14H) — Hoaks / Fitnah / Alt Giveaway",
    summary:
      "Menyebarkan hoaks, screenshot editan palsu/out-of-context, fitnah, atau memanipulasi giveaway/voting memakai alt account.",
    pointsOptions: [4, 5],
  },
  {
    code: "B3-P12-A1",
    bab: "III",
    babLabel: "Bab III Pasal 12 Ayat 1",
    pasal: 12,
    ayat: 1,
    pasalTitle: "Konten Ilegal, Raid & Zero Tolerance",
    shortLabel: "Pasal 12 Ayat 1 (6 Poin • Perm Ban) — NSFW / Gore / Judol / Crack / Cheat",
    summary:
      "Konten/GIF/tautan NSFW/NSFL, pornografi, seksual eksplisit, materi vulgar, gore, judi online, aplikasi bajakan (crack), atau cheat game.",
    pointsOptions: [6],
    extraNote: "Hapus Pesan",
  },
  {
    code: "B3-P12-A2",
    bab: "III",
    babLabel: "Bab III Pasal 12 Ayat 2",
    pasal: 12,
    ayat: 2,
    pasalTitle: "Konten Ilegal, Raid & Zero Tolerance",
    shortLabel: "Pasal 12 Ayat 2 (6 Poin • Perm Ban) — Scam / Phishing / Malware / Raid",
    summary:
      "Scam, transaksi fiktif, phishing (Nitro/Steam/QRIS palsu), malware, grabber, token logger, atau server raid.",
    pointsOptions: [6],
    extraNote: "Hapus Pesan + Peringatan Publik",
  },

  // ===================== BAB IV =====================
  {
    code: "B4-P13-A1",
    bab: "IV",
    babLabel: "Bab IV Pasal 13 Ayat 1",
    pasal: 13,
    ayat: 1,
    pasalTitle: "Kepatuhan Staff, Ticket & Penghindaran Sanksi",
    shortLabel: "Pasal 13 Ayat 1 (1 Poin • Warning) — Abaikan Teguran / Ticket Iseng",
    summary: "Mengabaikan teguran ringan Moderator di chat/VC, atau membuka Ticket kosong/iseng.",
    pointsOptions: [1],
  },
  {
    code: "B4-P13-A2",
    bab: "IV",
    babLabel: "Bab IV Pasal 13 Ayat 2",
    pasal: 13,
    ayat: 2,
    pasalTitle: "Kepatuhan Staff, Ticket & Penghindaran Sanksi",
    shortLabel: "Pasal 13 Ayat 2 (3–4 Poin • TO 24J–Kick) — Protes Publik / False Report",
    summary:
      "Membantah keputusan Staff dengan nada merendahkan, memprotes sanksi di publik alih-alih via Ticket, rule-lawyering, atau membuat false report.",
    pointsOptions: [3, 4],
  },
  {
    code: "B4-P13-A3",
    bab: "IV",
    babLabel: "Bab IV Pasal 13 Ayat 3",
    pasal: 13,
    ayat: 3,
    pasalTitle: "Kepatuhan Staff, Ticket & Penghindaran Sanksi",
    shortLabel: "Pasal 13 Ayat 3 (5–6 Poin • Temp 14H–Perm Ban) — Hina Staff / Evasion",
    summary:
      "Menghina/mengancam Staff, membocorkan isi Ticket ke publik demi drama, atau punishment evasion (keluar-masuk server hapus mute / alt account).",
    pointsOptions: [5, 6],
  },
];

export const DEFAULT_STAFF_INTERNAL_RULES: StaffInternalRule[] = [
  {
    code: "B5-P14",
    title: "Bab V Pasal 14 — Batas Wewenang Eksekusi & Keputusan Sepihak",
    summary:
      "Rapat/kebijakan sepihak tanpa persetujuan Owner & Koordinator, Kick/Ban/cabut role sesama staf secara sepihak, atau intervensi lintas divisi di publik.",
    defaultSanction: "SP1 hingga Pencabutan Jabatan (Demotion) + Keputusan Sepihak Dibatalkan",
  },
  {
    code: "B5-P15",
    title: "Bab V Pasal 15 — Kerahasiaan Internal & Anti-Leak",
    summary:
      "Membocorkan screenshot ruang rapat staf, log moderasi, perdebatan internal, atau memprovokasi member/staf dengan narasi sepihak.",
    defaultSanction: "Dismissal (Pemberhentian Tidak Hormat) & Permanent Blacklist",
  },
  {
    code: "B5-P16",
    title: "Bab V Pasal 16 — Pengendalian Emosi & Emotional Outburst",
    summary:
      "Meluapkan amarah, menyindir rekan kerja, memaki, atau beradu argumen dengan sesama staf di kanal publik / di hadapan member.",
    defaultSanction: "Poin Penalti Staf (SP1 / Pembekuan Role Sementara) hingga Pemberhentian",
  },
];

export const DEFAULT_MOD_POINT_TIERS: ModPointTier[] = [
  {
    minPoints: 1,
    actionType: "warning",
    actionLabel: "Warning",
    categoryLabel: "Ringan",
    resetDays: 30,
    requireTwoKey: false,
  },
  {
    minPoints: 2,
    actionType: "timeout_1h",
    actionLabel: "Timeout 1 Jam",
    categoryLabel: "Ringan–Sedang",
    resetDays: 30,
    timeoutMinutes: 60,
    requireTwoKey: false,
  },
  {
    minPoints: 3,
    actionType: "timeout_24h",
    actionLabel: "Timeout 24 Jam",
    categoryLabel: "Sedang",
    resetDays: 60,
    timeoutMinutes: 1440,
    requireTwoKey: false,
  },
  {
    minPoints: 4,
    actionType: "kick",
    actionLabel: "Kick",
    categoryLabel: "Sedang–Berat",
    resetDays: null,
    requireTwoKey: false,
  },
  {
    minPoints: 5,
    actionType: "temp_ban_7d",
    actionLabel: "Temporary Ban 7 Hari",
    categoryLabel: "Berat",
    resetDays: null,
    tempBanDays: 7,
    requireTwoKey: false,
  },
  {
    minPoints: 6,
    actionType: "perm_ban",
    actionLabel: "Permanent Ban",
    categoryLabel: "Fatal / Zero Tolerance",
    resetDays: null,
    requireTwoKey: true,
  },
];

export const ModerationConfigSchema = z.object({
  enabled: z.boolean().default(true),
  panelTitle: z.string().default("⚖️ {server_name} MODERATION PANEL"),
  panelDescription: z
    .string()
    .default(
      "Panel resmi penindakan **Buku Peraturan & Pasal — {server_name}**.\nSemua aksi berjalan privat (*ephemeral*), menghitung akumulasi poin otomatis, mengirim DM template resmi, dan mencatat log moderasi."
    ),
  panelFooter: z
    .string()
    .default("Prinsip: Merangkul Sebelum Menghukum • Wajib Bukti (No Proof, No Action)"),
  modLogChannelId: z.string().default(""),
  approvalChannelId: z.string().default(""),
  modRoleIds: z.array(z.string()).default([]),
  approverRoleIds: z.array(z.string()).default([]),
  protectedRoleIds: z.array(z.string()).default([]),
  enableTwoKeyApproval: z.boolean().default(true),
  sendMemberDm: z.boolean().default(true),
  showPublicRulebook: z.boolean().default(true),
  maxPoints: z.number().int().min(3).max(50).default(6),
  babs: z.array(ModBabSchema).default(() => DEFAULT_MOD_BABS.map((b) => ({ ...b }))),
  rules: z.array(ModRuleAyatSchema).default(() => DEFAULT_MOD_RULES.map((r) => ({ ...r, pointsOptions: [...r.pointsOptions] }))),
  staffRules: z.array(StaffInternalRuleSchema).default(() => DEFAULT_STAFF_INTERNAL_RULES.map((s) => ({ ...s }))),
  pointTiers: z.array(ModPointTierSchema).default(() => DEFAULT_MOD_POINT_TIERS.map((t) => ({ ...t }))),
  templates: ModTemplatesSchema.default(() => ModTemplatesSchema.parse({})),
});
export type ModerationConfig = z.infer<typeof ModerationConfigSchema>;

// ===================== WAVE 4B: STAFF ATTENDANCE, DUTY & OPS =====================
export const StaffDivisionSchema = z.object({
  id: z.string().min(1).max(32),
  name: z.string().min(1).max(60),
  roleId: z.string().default(""),
  dailyChatTarget: z.number().int().min(0).max(500).default(0), // 0 = no mandatory target
});
export type StaffDivision = z.infer<typeof StaffDivisionSchema>;

export const StaffTrackerConfigSchema = z.object({
  enabled: z.boolean().default(true),
  staffRoleIds: z.array(z.string()).default([]),
  dutyRoleId: z.string().default(""),
  loaRoleId: z.string().default(""),
  trialRoleId: z.string().default(""),
  generalChannelIds: z.array(z.string()).default([]),
  logChannelId: z.string().default(""),
  crossServerLogChannelId: z.string().default(""),
  curhatOwnerChannelId: z.string().default(""),
  defaultDailyChatTarget: z.number().int().min(0).max(500).default(0), // 0 = opsional / tanpa target
  minWords: z.number().int().min(1).max(20).default(4),
  antiMonologCooldownSec: z.number().int().min(0).max(120).default(5),
  antiMonologMaxStreak: z.number().int().min(1).max(20).default(3),
  ghostingAlertDays: z.number().int().min(1).max(60).default(5),
  showPublicOrgChart: z.boolean().default(false),
  divisions: z.array(StaffDivisionSchema).default(() => [
    { id: "mod", name: "Moderator", roleId: "", dailyChatTarget: 0 },
    { id: "humas", name: "Humas & PR", roleId: "", dailyChatTarget: 0 },
    { id: "event", name: "Event & Kreatif", roleId: "", dailyChatTarget: 0 },
  ]),
});
export type StaffTrackerConfig = z.infer<typeof StaffTrackerConfigSchema>;

// ===================== WAVE 4C: OPEN RECRUITMENT (OPREC) =====================
export const RecruitmentDivisionSchema = z.object({
  id: z.string().min(1).max(32),
  name: z.string().min(1).max(60),
  emoji: z.string().default("✨"),
  description: z.string().max(240).default(""),
  isOpen: z.boolean().default(true),
  roleId: z.string().default(""),
  minAccountAgeDays: z.number().int().min(0).max(3650).default(14),
  minServerLevel: z.number().int().min(0).max(200).default(0),
  questions: z.array(z.string().min(1).max(120)).min(1).max(5).default([
    "Kenapa kamu tertarik bergabung di divisi ini?",
    "Seberapa sering kamu aktif online di Discord tiap minggu?",
    "Ceritakan pengalamanmu di komunitas / organisasi (jika ada).",
  ]),
});
export type RecruitmentDivision = z.infer<typeof RecruitmentDivisionSchema>;

export const RecruitmentConfigSchema = z.object({
  enabled: z.boolean().default(true),
  panelTitle: z.string().default("🌟 Open Recruitment Staff — {server_name}"),
  panelDescription: z
    .string()
    .default(
      "Tertarik ikut membangun dan merangkul komunitas **{server_name}**? Pilih divisi yang sedang dibuka di bawah ini untuk langsung mendaftar!"
    ),
  reviewChannelId: z.string().default(""),
  interviewCategoryId: z.string().default(""),
  reviewerRoleIds: z.array(z.string()).default([]),
  trialRoleId: z.string().default(""),
  trialDays: z.number().int().min(3).max(90).default(14),
  dmAcceptedTemplate: z
    .string()
    .default(
      "🎉 Selamat {user}! Lamaranmu untuk divisi **{division}** di **{server_name}** telah **DITERIMA** (Masa Trial {trial_days} hari). Silakan baca SOP & Pasal Bab V di channel internal staff!"
    ),
  dmRejectedTemplate: z
    .string()
    .default(
      "Halo {user}, terima kasih banyak sudah melamar untuk divisi **{division}** di **{server_name}**. Untuk periode kali ini belum bisa kami loloskan, namun tetap semangat dan kamu bisa mencoba lagi di kesempatan berikutnya!"
    ),
  divisions: z.array(RecruitmentDivisionSchema).default(() => [
    {
      id: "mod",
      name: "Moderator",
      emoji: "🛡️",
      description: "Menjaga kenyamanan chat/VC dan menegakkan buku pasal dengan ramah.",
      isOpen: true,
      roleId: "",
      minAccountAgeDays: 14,
      minServerLevel: 0,
      questions: [
        "Kenapa kamu ingin menjadi Moderator di server ini?",
        "Bagaimana caramu menangani member yang terpancing emosi di chat?",
        "Jam berapa saja kamu biasanya aktif online?",
      ],
    },
    {
      id: "humas",
      name: "Humas & Partnership",
      emoji: "🤝",
      description: "Menjalin relasi partner server, kolaborasi, & menerima aspirasi member.",
      isOpen: true,
      roleId: "",
      minAccountAgeDays: 7,
      minServerLevel: 0,
      questions: [
        "Apa pengalamanmu dalam komunikasi/partnership komunitas?",
        "Bagaimana caramu memperkenalkan server kita ke server lain?",
        "Seberapa aktif kamu tiap minggu?",
      ],
    },
  ]),
});
export type RecruitmentConfig = z.infer<typeof RecruitmentConfigSchema>;

// ===================== WAVE 4D: HUMAS, PARTNERSHIP & ANON ASPIRASI =====================
export const PartnershipConfigSchema = z.object({
  enabled: z.boolean().default(true),
  partnerChannelId: z.string().default(""),
  reviewChannelId: z.string().default(""),
  humasRoleIds: z.array(z.string()).default([]),
  autoCheckInviteHours: z.number().int().min(1).max(168).default(24),
  antiHitAndRunAlert: z.boolean().default(true),
  anonAspirationEnabled: z.boolean().default(true),
  anonLogChannelId: z.string().default(""),
  partnerPostFooter: z.string().default("Partnership Resmi · {server_name}"),
});
export type PartnershipConfig = z.infer<typeof PartnershipConfigSchema>;

// ===================== WAVE 4E: INVITE TRACKER & CAMPAIGN GROWTH =====================
export const InviteMilestoneSchema = z.object({
  invites: z.number().int().min(1).max(10000),
  roleId: z.string().default(""),
  levelPoints: z.number().int().min(0).max(500).default(0),
  label: z.string().default("Reward Invite"),
});
export type InviteMilestone = z.infer<typeof InviteMilestoneSchema>;

export const InviteCampaignSchema = z.object({
  code: z.string().min(1).max(32),
  label: z.string().min(1).max(60),
  source: z.string().default("Social"),
});
export type InviteCampaign = z.infer<typeof InviteCampaignSchema>;

export const InviteTrackerConfigSchema = z.object({
  enabled: z.boolean().default(true),
  logChannelId: z.string().default(""),
  fakeAccountAgeDays: z.number().int().min(0).max(365).default(7),
  milestones: z.array(InviteMilestoneSchema).default(() => [
    { invites: 5, roleId: "", levelPoints: 2, label: "Teman Ramah (5 Invites)" },
    { invites: 15, roleId: "", levelPoints: 5, label: "Duta Komunitas (15 Invites)" },
  ]),
  campaigns: z.array(InviteCampaignSchema).default([]),
});
export type InviteTrackerConfig = z.infer<typeof InviteTrackerConfigSchema>;

export const Phase4ConfigSchema = z.object({
  moderation: ModerationConfigSchema.default(() => ModerationConfigSchema.parse({})),
  stafftrack: StaffTrackerConfigSchema.default(() => StaffTrackerConfigSchema.parse({})),
  recruitment: RecruitmentConfigSchema.default(() => RecruitmentConfigSchema.parse({})),
  partnership: PartnershipConfigSchema.default(() => PartnershipConfigSchema.parse({})),
  invites: InviteTrackerConfigSchema.default(() => InviteTrackerConfigSchema.parse({})),
});
export type Phase4Config = z.infer<typeof Phase4ConfigSchema>;

export function createDefaultModerationConfig(): ModerationConfig {
  return ModerationConfigSchema.parse({});
}

export function createDefaultPhase4Config(): Phase4Config {
  return Phase4ConfigSchema.parse({});
}

export function resolveModPointTier(
  config: ModerationConfig,
  totalPoints: number,
  preferTempBanDays?: 7 | 14
): ModPointTier {
  const sorted = [...(config.pointTiers.length ? config.pointTiers : DEFAULT_MOD_POINT_TIERS)].sort(
    (a, b) => b.minPoints - a.minPoints
  );
  const matched = sorted.find((t) => totalPoints >= t.minPoints) ?? sorted[sorted.length - 1]!;
  if (
    preferTempBanDays === 14 &&
    (matched.actionType === "temp_ban_7d" || matched.actionType === "temp_ban_14d")
  ) {
    return {
      ...matched,
      actionType: "temp_ban_14d",
      actionLabel: "Temporary Ban 14 Hari",
      tempBanDays: 14,
    };
  }
  return matched;
}

export function renderModTemplate(
  template: string,
  vars: Record<string, string | number | undefined | null>
): string {
  let out = template;
  for (const [k, v] of Object.entries(vars)) {
    const val = v == null ? "" : String(v);
    out = out.split(`{${k}}`).join(val);
  }
  return out;
}
