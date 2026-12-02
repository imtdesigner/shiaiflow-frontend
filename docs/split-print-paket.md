# Paket za print, Dario (Umi-no-bushi, Split, 5.12.)

Popis je otvoren: Ivan Marko dodaje stavke. Šalje se Dariju kad su draw i pravila zaključani.

| # | Što | Tko priprema | Stanje |
|---|---|---|---|
| 1 | Paper backup po shiaijou: lista borbi s praznim stupcima za rezultat, round robin list po poolu, KO bracketi | aplikacija (stranica Paper backup), nakon drawa | čeka draw |
| 2 | Upute za stol, jedna stranica: Confirm poena, Hansoku, Time up, Finish, Start category, postave timova, Offline badge, korekcija vremena. **Na vrhu: samo Google Chrome (ne Safari, ne Edge)**, i kad nešto ne štima: reload. **Redoslijed:** *Start fight* kad oba borca stoje spremna za ulazak u borilište; *Hajime* tek na sučev znak | Claude | napravljeno 2.12.: `docs/split-table-instructions.pdf` (2 stranice: pojedinačne borbe, timske borbe; izvor `scripts/print/table-instructions.html`) |
| 3 | Pravila po kategorijama, za opening ceremony: vrijeme borbe (pool / KO / finale), encho (do prvog poena ili N min), hantei da / ne, ippon-shobu od kojeg kola, 3. mjesto (dijeljeno ili borba), timovi (veličina, daihyosen) | Claude, iz postavki kategorija u aplikaciji | čeka zaključana pravila |
| 4 | QR kod na javnu stranicu turnira (app.shiaiflow.com/uminobushi): A4 plakat, 1. stranica `docs/split-qr-posters.pdf` (QR i zasebno: `split-qr-uminobushi.png/.svg`) | Claude | napravljeno 2.12. |
| 5 | QR kod na anketu (Google Form, EN, https://forms.gle/c456trSjVuRoT8W39): A4 plakat, 2. stranica `docs/split-qr-posters.pdf` (QR i zasebno: `split-qr-anketa.png/.svg`) | Claude | napravljeno 2.12. |
| 6 | Listići za predaju postave timova (`docs/split-team-lineup-sheets.pdf`): po timu jedna A4 stranica s 4 listića (Round of 16, Quarterfinal, Semifinal, Final), ime tima i članovi već upisani; polja Fight no., Opponent, Senpo / Chuken / Taisho, kapetan. Plus 2 prazne stranice za izmjene / walk-in timove. Rezati po isprekidanoj liniji. **Ako se timovi promijene prije printa, Claude generira ponovno** | Claude | napravljeno 1.12. |
| 7 | Plakati po kategoriji za zid (`docs/split-category-posters.pdf`, 9 × A4): poolovi gore (s praznim stupcima W / L / D / Ip / Pl), KO bracket dolje s linijama za upis pobjednika, broj borbe i shiaijo uz svaku borbu, QR na live stranicu; Open Dan Men na dvije stranice (poolovi, bracket). Stanje drawa 2.12.; **ponovno generiranje:** `python3 scripts/print/fetch-draw.py .env.local /tmp/draw.json`, pa `python3 scripts/print/category-posters.py /tmp/draw.json out.html file://$PWD/docs/split-qr-uminobushi.svg <datum>` i Chrome headless u PDF | Claude | napravljeno 2.12. |
| 8 | (nije print) Glavni TV u dvorani: laptop u Chromeu na **app.shiaiflow.com/uminobushi/hall** (Hall screen, link i u Manage), klik ⛶ Full screen. Prikazuje oba shiaijoa, poolove i bracket kategorije koja se bori, faze (warmup, ceremonije) kao ekrani uz shiaijo. Rezerva: javna stranica → tab Live, F11. Ne prijavljivati se na tom laptopu | Dario | uputa (vrijedi nakon deploya) |
| … | | | |
