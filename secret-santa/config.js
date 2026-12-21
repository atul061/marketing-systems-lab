// Secret Santa settings. Edit these, commit, and the live page updates in about a minute.
window.SANTA_CONFIG = {
  // Paste the Apps Script web app URL here (it ends in /exec).
  // While this is empty the page runs in demo mode: data stays in your own browser only.
  apiUrl: 'https://script.google.com/macros/s/AKfycbwZ2bVKwCEN0RYkmQDu5Z7M_M2TlmHWUO3ctmXTE87_3HDL7-wDvnQtzKl5MuujfFJrFg/exec',

  drawDate: '2026-12-21',                 // lucky draw day
  drawTimeText: '5:45 PM',
  closesAt: '2026-12-21T17:14:00+05:30',  // entries close (the backend enforces its own copy of this)
  closesText: '5:14 PM',
  giftDate: '2026-12-24',                 // gift exchange day, in office
  budgetText: '₹500–600',
};
