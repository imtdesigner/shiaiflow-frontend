# Umi-no-bushi, Split, subota 5.12.2026: rizici

Stanje 28.11.:
- 2 shiaijoa, jedan dan, prijave se zatvaraju u nedjelju 29.11. u 22:59.
- Kategorije: Junior A 4, Junior B M 2, Junior B Ž 5, Kyu Ž 10, Dan Ž 8, Kyu M 8, Dan M 19, Team 14 timova (direktni KO). U timskoj kategoriji su 4 ronina.

Ocjena: **V** = visok, **S** = srednji, **N** = nizak (vjerojatnost × šteta).

## A. Prije drawa (rok: nedjelja / ponedjeljak)

| # | Rizik | Ocjena | Što napraviti |
|---|---|---|---|
| 1 | **Junior B M ima samo 2 prijave.** Za 2 natjecatelja aplikacija nema poseban format: s jednim poolom i 2 koja prolaze dalje, njih dvoje se sretnu dvaput (pool + finale). | V | Odluči prije drawa: samo pool (Advancing 0 = jedna borba, kod 1:1 ipponshobu), ili ih spoji s drugom kategorijom. Spajanje kategorija nije ugrađeno, ide preko "move all" u Drawings. |
| 2 | **4 ronina u timskoj kategoriji.** Ronin ne ulazi u draw. | V | U Registration → Team ih rasporedi u timove ili napravi novi tim, ili ih javi kao "ne bore se". Drawings upozorava. |
| 3 | **Junior A, 4 prijave:** round robin ili direktni KO. | S | Odluči i odaberi u Drawings. |
| 4 | **Raspored ne stane u dan.** Na 2 shiaijoa su 7 kategorija + 14 timova po 3 bouta. | S | Nakon drawa Fight plan: završno vrijeme po shiaijou mora biti prije kraja termina dvorane, s rezervom ~45 min. Ako ne stane: kraća vremena borbi, ili timovi na oba shiaijoa. |
| 5 | **Pravila po kategoriji krivo postavljena:** vrijeme, encho, hantei, 3. mjesto (dijeljeno ili borba), ippon-shobu od finala. | S | Prođi Edit tournament → Categories za svaku kategoriju, posebno Team (daihyosen). |
| 6 | **Prijave poslije roka / greške u podacima** (ime, klub, kategorija). | S | Edit u Registration. Nakon Draws confirmed mijenjaju se samo prijave, ne postavke. |

## B. Mreža i tehnika u dvorani

| # | Rizik | Ocjena | Što napraviti |
|---|---|---|---|
| 7 | **Slab mobilni signal u dvorani:** hotspot s mobitela je jedina veza. | V | Pitaj Darija za signal (koja mreža). Ponesi drugi mobitel s **drugim operaterom** kao rezervni hotspot. Stol radi i offline (klikovi čekaju, badge "Offline — N clicks waiting"), ali Start / Finish / ispravci trebaju vezu. |
| 8 | **Court screen na pravom TV-u nije isproban u dvorani:** veličina, HDMI, timska ploča, gašenje ekrana. | S | Dođi ranije i spoji oba TV-a. Full screen gumb, Wake Lock, ali i postavka laptopa "ne spavaj". |
| 9 | **Prazna baterija ili gašenje laptopa / mobitela-hotspota.** | S | Punjači i produžni kabeli za svaki stol i za hotspot. |
| 10 | **Supabase se pauzira** (free tier, ~tjedan bez korištenja). | N | Keep-alive Action radi. Svejedno otvori aplikaciju dan prije. |
| 11 | **Opterećenje / limiti free plana.** | N | Procjena: ~1–2,5 GB od 5 GB, a veza za 200 je dovoljno. Ako si nesiguran, javni link dijeli samo uži krug. |
| 12 | **Hotfix deploy usred turnira.** Novi kod uživo je novi rizik. | S | Deploy samo za blokere. Sitnice zapiši i popravi poslije. |

## C. Ljudi i proces

| # | Rizik | Ocjena | Što napraviti |
|---|---|---|---|
| 13 | **Ljudi za stolom ne znaju aplikaciju** (lekcija s testa: krivo shvaćena skripta). | V | **Upute za stol (1 stranica) priprema Claude → ide u paket za print Dariju.** Sadržaj: Confirm poena, Hansoku, Time up, Finish, Start category, postave timova, Offline badge. Plus 10 min briefinga prije starta. Najbolje da za stolom budu ljudi s testa. |
| 14 | **Manager preopterećen.** | S | **Odlučeno: Manage vodi Ivan Marko.** Organizacijske poslove u dvorani preuzima netko drugi, da manager ne bude razvučen. |
| 15 | **Ispravci pod pritiskom:** Edit result, Correct, Fight again, sukobi u KO-u. Novi alati, isprobani samo jednom. | S | Sutrašnji test. U Splitu prvo pogledaj prozor s provjerom, pa tek onda odluči. |
| 16 | **Postave timova:** papir → stol, a prefill uzima postavu iz prošlog meča (npr. ozlijeđeni član ostane u postavi). | S | Stol uvijek uspoređuje s papirom prije Confirm lineups. |
| 17 | **Prijava na dan:** no-show, walk-in, zamjena (Adjust the draw). | S | Sutrašnji test (ŠARIĆ withdraw). Check-in u Registration → All. |

## D. Softver

| # | Rizik | Ocjena | Što napraviti |
|---|---|---|---|
| 18 | **Puno novog koda u zadnjih 7 dana:** ronin, zahtjevi, Start category, faze ekrana, All, ispravci. Uživo je zajedno odrađen samo jedan test. | S | **Nakon sutrašnjeg testa: zamrzavanje funkcija do Splita**, samo popravci. Nove ideje se zapisuju. |
| 19 | **Situacije koje nisu isprobane uživo:** ponavljanje poola (dva izjednačenja), daihyosen u KO-u, borba za 3. mjesto, više ipponshobu borbi u jednom poolu, sosai. | S | Ako se dogode, papir pa Edit result. Logika je pokrivena testovima (163), ali nije isprobana za stolom. |
| 20 | **Aplikacija potpuno nedostupna** (Netlify, Supabase ili internet duže od ~15 min). | N | Paper backup: ispiši **Paper backup** za oba shiaijoa dan prije. Excel na Mac miniju. Kad veza dođe, rezultate upiše manager (Edit result). |

## E. Dan prije (petak) — checklist

- [ ] Draw confirmed, Fight plan pregledan (završno vrijeme)
- [ ] Paket za print Dariju poslan: Paper backup po shiaijou, **upute za stol (Claude)**, QR na javnu stranicu
- [ ] PIN napravljen i podijeljen ljudima za stolom
- [ ] Aplikacija otvorena (Supabase budan)
- [ ] Punjači, HDMI kabeli, drugi hotspot
- [ ] Javni link: kome se dijeli (svima / uži krug)

## Poslije Splita (nije rizik za Split)

- Repo prebaciti u private, pa provjeriti da Netlify i dalje deploya
- 0.3.0 / 0.4.0 verzije, anketa, donacije, ideje iz memorije
