const { loadState } = require('./_lib');

// Public read: everything the calendar needs (holidays, collective leave, all requests).
module.exports = async (req, res) => {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });
  try {
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).json(await loadState());
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Gagal membaca data.' });
  }
};
