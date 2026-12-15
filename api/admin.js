const crypto = require('crypto');
const { redis, KEYS, loadState, inPeriod, body, requireAdmin } = require('./_lib');

// Admin only (header x-admin-password): login check, add/delete holiday or collective leave.
module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  if (!requireAdmin(req, res)) return;
  try {
    const b = body(req);
    if (b.action === 'login') return res.status(200).json({ ok: true });

    if (b.action === 'deleteRequest') {
      if (typeof b.ref !== 'string' || !b.ref) return res.status(400).json({ error: 'Referensi tidak valid.' });
      const raw = await redis('LRANGE', KEYS.requests, 0, -1);
      const hit = (raw || []).find((s) => { try { return JSON.parse(s).ref === b.ref; } catch { return false; } });
      if (!hit) return res.status(404).json({ error: 'Pengajuan tidak ditemukan.' });
      await redis('LREM', KEYS.requests, 1, hit);
      return res.status(200).json({ ok: true });
    }

    const type = b.type;
    if (!['holiday', 'collective'].includes(type)) return res.status(400).json({ error: 'Tipe tidak valid.' });
    const key = type === 'holiday' ? KEYS.holidays : KEYS.collective;

    if (b.action === 'addItem') {
      const date = b.date;
      const name = typeof b.name === 'string' ? b.name.trim().slice(0, 80) : '';
      if (!date || !name) return res.status(400).json({ error: 'Tanggal dan nama wajib diisi.' });
      if (!inPeriod(date)) return res.status(400).json({ error: 'Tanggal harus berada pada periode Desember 2026 sampai Desember 2027.' });
      const s = await loadState();
      if ((type === 'holiday' ? s.collective : s.holidays).some((x) => x.date === date)) {
        return res.status(409).json({ error: 'Tanggal sudah digunakan pada kategori kalender lain.' });
      }
      if ((type === 'holiday' ? s.holidays : s.collective).some((x) => x.date === date)) {
        return res.status(409).json({ error: 'Tanggal tersebut sudah terdaftar.' });
      }
      const item = { id: crypto.randomUUID(), date, name };
      await redis('HSET', key, item.id, JSON.stringify(item));
      return res.status(201).json(item);
    }

    if (b.action === 'deleteItem') {
      if (typeof b.id !== 'string' || !b.id) return res.status(400).json({ error: 'ID tidak valid.' });
      await redis('HDEL', key, b.id);
      return res.status(200).json({ ok: true });
    }

    res.status(400).json({ error: 'Aksi tidak dikenal.' });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Terjadi kesalahan server.' });
  }
};
