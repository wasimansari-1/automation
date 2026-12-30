# AI Office (Chimney Solutions)

3D office jisme aap CEO hain. Bolkar kisi ko cabin mein bulayein, kaam dein, manager team se karwakar lautkar batati hai. Boli hui baat screen par nahi likhi jati.

| Employee | Kaam | Data |
|---|---|---|
| Prerna, Manager | report, meeting, kaam baantna, tasks | sab |
| Wasim, Marketer | Meta Ads: report, budget, chalu/band, achhe ad ki copy | Meta |
| Varun, Accountant | collection, kharche, munafa, baaki payment | CRM + kharcha register |
| Pratham, CRM aur Dispatch | calls, technician, route, notification | CRM |
| Saloni, Data Manager | galat phone, adhoore pate, latki calls, repeat customers | CRM |

## Apne computer par chalana
```
npm install
npm run voices           # optional: bina key wali computer awaz (~350 MB download)
npm run dev              # http://localhost:4100 Chrome mein kholein
npm test
```

## Mac par hamesha chalu
`~/Library/LaunchAgents/com.chimney.office.plist` login par office chalu karta hai, band ho to dobara uthata hai, aur Mac ko sone nahi deta. Log: `~/Library/Logs/chimney-office.log`.
```
launchctl kickstart -k gui/$(id -u)/com.chimney.office   # dobara chalu (code badalne par)
launchctl bootout gui/$(id -u)/com.chimney.office        # band
```

## Keys jodna
Office mein **Setup** kholein aur key paste karein. Key `data/keys.json` mein rehti hai (sirf aapka user padh sakta hai). `.env` mein bhi rakh sakte hain; dono jagah ho to Setup wali chalti hai.

| Kya | Kis liye | Kahan se |
|---|---|---|
| Claude | sabka dimaag, har jawab live | Apne computer par: Setup > Mere Claude plan se jodein (Claude Code mein login ho, alag paisa nahi). VPS par: platform.claude.com ki API key (alag billing) |
| ElevenLabs (ya Sarvam) | har employee ki apni awaz | elevenlabs.io / dashboard.sarvam.ai |
| CRM | taaza calls, collection | Setup > CRM mein login karein (key nahi chahiye) |
| Meta | ads ka data aur control | Meta Business Settings > System users |
| Recall.ai + Meet link | team ka Google Meet mein aana | recall.ai |

## Kaam kaise hota hai
- Asli team `.claude/agents/` mein hai aur Claude ke apne CRM aur Meta connection se kaam karti hai. Claude Code mein is folder ki nayi chat mein `/team` likhne se poori team chalti hai. Office ke order aur roz ke kaam bhi isi team ko jate hain (`askAgent` in `server/plan.js`), jab Claude plan juda ho.
- Office mein aamne-saamne ki baat `server/agents.js` se. Claude juda na ho to team aati-jaati hai aur kuch seedhe sawalon ka hi jawab deti hai.
- Number CRM aur Meta se nikalte hain (`server/facts.js`). 90 second se purana data baat karte waqt dobara laya jata hai.
- Ad, call ya notification badalne wala har kaam pehle manzoori maangta hai (`server/actions.js`). Setup mein kisi kaam ko "bina pooche" par rakh sakte hain. Ad budget ki limit tab bhi lagu rehti hai.
- Manager roz 10:00 aur 19:00 par team meeting karti hai (`server/scheduler.js`). Meeting mein bane kaam employee turant khud uthate hain.
- Roz ke baaki kaam (calls, ads, hisaab, purane customer) bhi har employee Claude se khud karta hai (`workQueue` in `server/agents.js`). Bahar kuch badalna ho to manzoori lagti hai. Roz ki seema: `MAX_AUTO_TASKS_PER_DAY` (30).

### Naya campaign, roz ke kaam, kharcha
- **Campaign:** "वसीम, रोहिणी और द्वारका में लीड ऐड बनाओ, रोज़ 300". Wasim purane ads ke nateeje dekhkar plan banata hai, "haan" par Meta mein draft banta hai (kharcha nahi). Live karne ki alag "haan" lagti hai. Sab ads ka roz ka total `MAX_DAILY_AD_BUDGET` se upar nahi jata.
- **Roz ke kaam:** "वरुण, रोज़ रात 9 बजे मुझे दिन का हिसाब देना". Samay par apne aap hota hai, nateeja office ke TV par. List aur band karna: Setup. Office chalu hona chahiye; band tha to 4 ghante tak ka chhoota kaam kar leta hai.
- **Kharcha:** Varun ko bolte jaiye, wo likhta hai. CRM ka collection, kharcha aur bacha paisa saath mein batata hai.

## Meta mein paisa dalna
"वसीम, ₹100 का क्यूआर दो": `server/metapay.js` CEO ke apne khule Chrome mein ("Claude in Chrome" extension, `server/chrome.js`) chhupi window mein Meta ke QR tak jata hai (macOS ek baar Chrome chalane ki ijazat poochta hai) aur QR office mein dikhata hai. Alag login nahi. Paisa CEO phone se dalta hai. Card se payment code mein band hai. Meta khud login ya two-factor maange to wo CEO ko karna hota hai. Chrome aur extension on hone chahiye.

## Google Meet
Setup mein Meet link aur Recall key daalein, Meet mein khud jayein, phir office mein bolein: "sabko Google Meet par bulao". Meet mein unhe Admit karein.
- Office ka page khula rakhein: team aapko isi page ke mic se sunti hai. Meet ke baaki logon ko nahi sunti.
- Naam "Prerna (AI Manager)" jaisa dikhta hai, taaki baaki log jaan sakein.
- Har employee ka Recall bill alag chalta hai. 1 ghante baad sab khud nikal jate hain. "Meet band karo" bolne par turant.

## Awaz
ElevenLabs, phir Sarvam, phir `npm run voices` wali awaz (Kokoro, Apache-2.0), phir browser ki awaz. Office Microsoft Edge mein kholein aur wahan Hindi "Natural" awazein hon to computer wali awaz ki jagah wahi chalti hain (free). Kiski kaunsi ElevenLabs awaz ho: Setup > Kiski kaunsi awaz.
Koi naam galat bole to `server/pronounce.js` mein uska Hindi roop jodein.

## Credits
Log aur unki chaal: Microsoft Rocketbox Avatar Library (MIT, licence `web/public/people/` mein).

## Password
`.env` mein `OFFICE_PASSWORD`. Browser band karne ya 12 ghante baad dobara lagta hai. 5 galat koshish par 15 minute ka taala.

## Net par khoj aur photo
"प्रेरणा, चिमनी की फोटो लाओ", "सोने का भाव देखो", "competitor की रिसर्च करो": `server/web.js`. Nateeja cabin ke TV par aata hai (`web/src/tv.js`): pehli photo ya report aate hi nazar TV par jati hai, "Bada karein" par link aur Save milte hain, phone par bada apne aap khulta hai. Research na ho to TV par team ka chalta aur aaj ka kaam dikhta hai. Photo ke saath uska source link hai; ad mein lagane se pehle ijazat dekhein.

## VPS par daalna (Ubuntu / Debian)
Doosre project wale VPS par bhi: system ka Node, unki website ki file, swap nahi chhedta. Office ka sab kuch `/opt/office` mein, port 4100 bhara ho to agla khaali. 80/443 par nginx ya Caddy ho to usi mein apni alag file jodta hai; kuch aur (Docker, panel) ho to bina badle ruk jata hai.
```
bash deploy/vps.sh dekho root@VPS_IP                                  # pehle ye: sirf jaanch
bash deploy/vps.sh full root@VPS_IP office.aapkadomain.com            # sabse chhota: ~200 MB + awaz ki yaad 40 MB tak. Claude API key se
bash deploy/vps.sh full root@VPS_IP office.aapkadomain.com awaz plan  # computer wali awaz aur Claude Code bhi (~500 MB zyada)
bash deploy/vps.sh mac  root@VPS_IP office.aapkadomain.com            # office Mac par hi, VPS sirf darwaza
bash deploy/vps.sh mac-band
```
`full` se pehle domain ka A record VPS ke IP par karein. Client ka password `.env.vps` mein (warna `.env` wala jata hai). Code badalne par wahi command dobara. Log: `journalctl -u office -f`. Backup: `/opt/office/data`.
Hatana: `systemctl disable --now office`, phir `/opt/office` aur nginx/Caddy ki office wali file.
