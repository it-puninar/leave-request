const crypto = require('crypto');
const { redis, KEYS, loadState, inPeriod, isWeekend, todayJakarta, body } = require('./_lib');

// Public: submit a leave request. All rules are re-validated on the server.
module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  try {
    const b = body(req);
    const name = typeof b.name === 'string' ? b.name.trim().slice(0, 80) : '';
    const dates = Array.isArray(b.dates) ? [...new Set(b.dates)].sort() : [];
    if (!name) return res.status(400).json({ error: 'Nama karyawan wajib diisi.' });
    if (!dates.length || dates.length > 366) return res.status(400).json({ error: 'Pilih minimal satu tanggal cuti.' });

    const { holidays } = await loadState();
    const holidaySet = new Set(holidays.map((x) => x.date));
    const today = todayJakarta();
    if (dates.some((d) => !inPeriod(d) || d < today || isWeekend(d) || holidaySet.has(d))) {
      return res.status(400).json({ error: 'Ada tanggal yang tidak valid. Silakan periksa kembali.' });
    }
    // Weekends and holidays were rejected above, so every remaining date counts (incl. collective leave).
    const total = dates.length;

    const ref = 'LV26-27-' + Date.now().toString().slice(-6) + String(crypto.randomInt(0, 100)).padStart(2, '0');
    const request = { ref, name, dates, total, status: 'APPROVED', submittedAt: new Date().toISOString() };
    await redis('RPUSH', KEYS.requests, JSON.stringify(request));
    res.status(201).json(request);
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Gagal menyimpan pengajuan.' });
  }
};
