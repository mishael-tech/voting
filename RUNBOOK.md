# Committee Runbook

Everything below works from a phone. Admin sign-in: **`<your-domain>/admin`**.
All times are WAT (Lagos).

---

## 0. Committee test run (before going live)

The developer runs `pnpm db:seed:demo --votes 40` and shares what it prints: the vote link, a demo admin login, and one test code per person. The demo shows the **real** names, and its votes don't count.

Ask each tester to:
1. Vote with their code on their own phone, and note anything confusing or slow.
2. Check every name's spelling on the ballot. Report fixes for the seed file, so the real list is right from the start.
3. With the demo admin login, try the Admin tabs: Categories, Codes (print a page), Overview.
4. For the night itself: the developer runs `pnpm db:seed:demo --reset --votes 40 --closed`, so you can practise Results, resolving a tie and the Reveal.

When feedback is in, the developer updates `seed/nominees.seed.json` if needed, then runs `pnpm db:seed:nominees`. That deletes the demo and its test votes automatically, then loads the real list.

## 1. Pre-voting checklist

Work through **Overview → Pre-flight checklist** until every line is green:

1. **Categories:** the official list (20 categories, 51 nominees) is loaded by the developer with `pnpm db:seed:nominees`. Fix any spelling on the **Categories** tab: tap a category, then **Edit** on a nominee. Each category has at least 2 nominees. Use **Preview ballot** to see exactly what voters see (preview never saves votes).
2. **Photos:** optional. Nominees without one show their initials.
3. **Voting window** (owner): **Settings → Access & voting window**. Set *Closes*; *Opens* can be left empty to open immediately.
4. **Access mode:** keep **One-time codes** for fair results.
5. **Codes generated** (see section 2).
6. **Branding:** name, accent colour, logo and the closing line on the "done" screen.
7. Test with **Preview ballot**, not a real code. A real test vote would be counted in the results and can't be removed.

> The first real ballot locks the category list (typo fixes and photos are still allowed), so finish adding categories and nominees before voting opens.

## 2. Generating and distributing codes

1. **Codes → Generate a batch:** give it a label ("Sunday fellowship") and a quantity. You can make more batches at any time, even during voting.
2. Then choose one of:
   - **Print slips:** A4, 21 per page, with cut lines. Print in black and white, then cut along the dashed lines. Make sure the final domain is set first (QR codes contain the URL).
   - **Copy for WhatsApp:** copies a numbered list of unused codes with links. Send **one code per person** in private messages, never to a group.
   - **CSV:** a spreadsheet of the batch.
3. Hand out one slip per youth. Codes carry no names; nobody can tell who voted for whom.
4. Watch turnout on **Overview**. It updates every 15 seconds and shows ballots only, never tallies.

## 3. Lost slips

1. Find the code: **Codes → All codes** (search the code, or filter by batch).
2. If it's still **unused**, select it and **Void selected**. Voiding is permanent.
   If a whole stack was lost, use **Void unused** on that batch.
3. Issue a replacement from an existing batch or a new small "Replacements" batch.
4. A **used** code can't be voided or reset. That ballot is already counted.

## 4. Emergency pause

Use this if something looks wrong (for example, codes leaked to a group chat):

1. **Overview → Pause → Pause voting.** Voters immediately see "Voting is paused". Their picks stay saved on their phones.
2. Fix the problem (for example, void the leaked codes).
3. **Resume voting.** Voters tap *Try again* and continue where they left off.

## 5. Closing voting and resolving ties

- Voting closes automatically at the closing time. To end early: **Overview → Close voting now** (this can only be undone by the owner changing the window).
- **Results** unlock the moment voting closes. Every view is logged.
- A category with a **TIE** badge needs a committee decision. Pick the winner from the tied nominees and write a note ("Committee vote 4–2", "Coin toss witnessed by …"). The reveal screen blocks that category until this is done.
- **Export CSV** straight away (see the backup plan below).

## 6. Running the reveal on the night

**Setup (before guests arrive)**
1. Laptop connected to the projector, on the venue network (or a phone hotspot).
2. Sign in, open **Results → Reveal screen**.
3. Untick categories you're not revealing and use ↑/↓ to set the order. This is saved on that laptop only.
4. Press **Start reveal**. It goes full screen (or press **F**).

**Controls**
- **Space**, **→** or **click**: next step
- **←**: back
- **F**: full screen on/off
- **Exit** (bottom right): back to setup

**Sequence per category:** title card → nominees appear one at a time → a short suspense beat (it advances by itself) → the winner with photo and name. Vote counts appear only if *Show vote counts on the reveal screen* is on in Settings.

**Backup plan (venue internet fails)**
- Right after voting closes, **Results → Export CSV** on two devices and keep the file offline. Also screenshot each category's result.
- The reveal screen loads all results when it opens. Once it's open, it keeps working without internet, so **open it before the event starts** and don't refresh.
- Worst case: read winners from the CSV (the `Winner` column).

## Accounts

- The **owner** invites members (**Settings → Committee admins**) with a temporary password. Members must change it at first sign-in.
- Members can do everything **except** change the access mode or voting window, or manage admins.
- Forgotten password: the owner presses **Reset password** for that member and shares the new temporary password privately.
