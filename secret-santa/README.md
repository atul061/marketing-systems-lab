# Office Secret Santa

**Live page:** https://atul061.github.io/marketing-systems-lab/secret-santa/

**Problem:** running a Secret Santa from WhatsApp and paper chits is messy, and someone always draws themselves.
**What it does:** people add their own name with a 4-digit PIN, the organiser runs one lucky draw, and each person sees only their own giftee.
**Metric:** number of people who join, and nobody left without a gift on the day.

## How it works

1. **Join**: name, team (optional), a gift hint (optional), a 4-digit PIN.
2. **Lucky draw** (organiser): open the page → footer → *Organiser* → enter the key → *Run the lucky draw*. It plays a shuffle animation for the big screen and never shows who got whom. Registrations close once it runs.
3. **My giftee**: pick your name, enter your PIN, see who you're gifting and their hint.

The draw matches everyone at random: nobody gets themselves, and two people never get each other.


Entries close at the time set in `config.js` and in `Code.gs` (`ENTRIES_CLOSE`). Organiser tools: remove someone before the draw, reset a person's forgotten PIN, and undo the draw (type `UNDO`) to reopen registrations if someone joins late.

## Setup (about 5 minutes)

The page is static, so names are kept in a Google Sheet through a small Apps Script.

1. Open (or create) the Google Sheet. `setup()` adds the *Participants* and *Draw* tabs.
2. **Extensions → Apps Script**. Delete what's there and paste in [`apps-script/Code.gs`](apps-script/Code.gs).
3. Save, pick `setup` in the function menu and click **Run**. Approve the permissions (Google warns about unverified apps because it's your own script: *Advanced → Go to project*). Setup creates an organiser key and prints it in the log; it is also under *Project Settings → Script properties*.
4. **Deploy → New deployment →** type *Web app*. *Execute as:* **Me**. *Who has access:* **Anyone**. Deploy and copy the URL ending in `/exec`.
5. Paste that URL into `apiUrl` in [`config.js`](config.js) and commit. The live page switches from demo mode within a minute or two.

Changed the script later? Use **Deploy → Manage deployments → Edit → New version** so the same URL keeps working.

## Files

- `index.html`: the page (festive green and gold redesign).
- `assets/`: logo, favicon and the Santa sleigh illustration.
- `config.js`: backend URL, draw date, gift date, budget text.
- `apps-script/Code.gs`: the backend that goes in the Google Sheet.

**Privacy:** the *Draw* tab in the Sheet lists every pairing, so don't open it on a shared screen. PINs are stored as SHA-256 hashes, not as digits. This is for an office game, not for anything sensitive.
