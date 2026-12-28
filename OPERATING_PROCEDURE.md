# Standard Operating Procedure (SOP) — Job Fair Registration Portal

यह फ़ाइल इस Registration Portal को चलाने, बंद/चालू करने, नाम-तारीख बदलने और नए Event (जैसे **Mega Job Fair** या **Pradhan Mantri National Apprenticeship Mela**) के लिए सेटअप करने की पूरी मार्गदर्शिका (Operating Procedure) है।

---

## 1. कौन-सी फ़ाइल क्या काम करती है? (Quick Overview)

| फ़ाइल का नाम | उपयोग |
| --- | --- |
| `event/eventConfig.ts` | **मुख्य Control File (सिर्फ़ यहीं बदलना है)** — Institute का नाम, Event का नाम, Date, Registration Open/Close status और Google Sheet का `/exec` URL यहीं से बदलते हैं। |
| `event/Code.gs` | **Google Sheets Backend Script** — डेटा Save करने, पहले सबमिट पर शीट को अपने-आप सेटअप (`setupSheet()`) करने, Registration ID (`R0001`, `R0002`...) बनाने और Form को तुरंत बंद/चालू (`closeRegistration` / `openRegistration`) करने का कोड। |
| `index.html` | **Link Preview / Meta Tags (अपने-आप सिंक)** — बिल्ड के समय `event/eventConfig.ts` से WhatsApp/Facebook पर दिखने वाला Title/Description अपने-आप अपडेट हो जाता है। |

> **Active Live URL:** सुरक्षा और साफ़-सफ़ाई के लिए यहाँ कोई Live URL नहीं लिखा गया है — वर्तमान URL हमेशा केवल **`event/eventConfig.ts`** में देखें।

---

## 2. रजिस्ट्रेशन चालू, बंद और वन-शॉट ऑटो-क्लोज़ (GitHub Control + Exact 6:00 PM IST Lock)

यह फ़ॉर्म **बाय डिफ़ॉल्ट हमेशा CLOSED (बंद)** रहता है — `event/eventConfig.ts` में `REGISTRATION_OPEN = false` है।  
पेज खोलते समय Google Apps Script को **कोई भी ऑटोमैटिक स्टेटस कॉल नहीं भेजी जाती**।

- **चालू करने के लिए (GitHub पर सिर्फ़ 1 कदम):**
  `event/eventConfig.ts` में `EVENT_NAME`, `EVENT_DATE`, `SCRIPT_URL` अपडेट करके **`REGISTRATION_OPEN = true`** करें और commit & push कर दें।
  - अगर **`AUTO_CLOSE_DATE_TIME`** खाली (`''`) है, तो `deploy.yml` बिल्ड होते ही उस दिन की **शाम 6:00 बजे IST** (अगर 6:00 बजे के बाद push किया तो अगले दिन शाम 6:00 बजे IST) को वेबसाइट के अंदर ही लॉक कर देता है और **`auto-close.yml` को ON (enable)** कर देता है।
  - अगर आपने **`AUTO_CLOSE_DATE_TIME`** में कोई भविष्य की तारीख़ व समय दिया है (जैसे `'2026-12-30 18:00'`, 24-घंटे IST फ़ॉर्मेट), तो रजिस्ट्रेशन **उसी तारीख़ व समय तक खुला रहेगा** (बीच की शाम 6:00 बजे बंद नहीं होगा)।
  - अगर **`AUTO_CLOSE_DATE_TIME`** में गलत फ़ॉर्मेट हो, बीती हुई तारीख़/समय हो, या पिछली बार की पुरानी तारीख़ छूटी रह जाए — तो सिस्टम उसे अनदेखा कर देगा और **अगले शाम 6:00 बजे IST** पर ही अपने-आप बंद करेगा।
- **तय समय पर अपने-आप क्या होगा:**
  1. **ठीक तय समय IST** पर लाइव वेबसाइट तुरंत `Registration Closed` दिखाने लगेगी (कोई देरी नहीं, कोई स्क्रिप्ट कॉल नहीं) और सबमिट बटन भी ब्लॉक हो जाएगा।
  2. GitHub का **`auto-close.yml`** तय समय के बाद अगले शाम 6:00 बजे IST रन पर `event/eventConfig.ts` में **`REGISTRATION_OPEN = false`** सेव करेगा, साइट redeploy करेगा, और **खुद को OFF (disable)** कर लेगा — इसलिए बंद होने के बाद यह बार-बार नहीं चलेगा।
- **समय से पहले मैन्युअल बंद करने के लिए:** `event/eventConfig.ts` में `REGISTRATION_OPEN = false` करके commit & push करें (`deploy.yml` खुद `auto-close.yml` को भी OFF कर देगा)।
- डिफ़ॉल्ट (खाली `AUTO_CLOSE_DATE_TIME` होने पर) ऑटो-क्लोज़ का समय बदलने के लिए `event/eventConfig.ts` में `AUTO_CLOSE_TIME` (24-घंटे `HH:mm` IST) बदलें।

---

## 3. Event का नाम और Date कैसे बदलें?

जब सिर्फ़ नाम, तारीख या संदेश बदलना हो (और **उसी** Google Sheet का उपयोग करना हो), तो नीचे दी गई जगहों पर अपडेट करें:

### (A) `event/eventConfig.ts` (मुख्य React / GitHub Pages ऐप के लिए)

```ts
// 1) जॉब फेयर / इवेंट का नाम:
const EVENT_NAME = 'Mega Job Fair';

// 2) जॉब फेयर / इवेंट की तारीख़:
const EVENT_DATE = '28 December 2026';

// 3) नई Google Sheet के Apps Script से मिला /exec URL:
const SCRIPT_URL = 'https://script.google.com/macros/s/YOUR_EXEC_URL/exec';

// 4) (वैकल्पिक) ऑटो-क्लोज़ तारीख़ और समय — IST ('YYYY-MM-DD HH:mm', 24-घंटे फ़ॉर्मेट)
//    पुरानी/ग़लत/ख़ाली वैल्यू होने पर अगले शाम 6:00 बजे IST अपने-आप बंद हो जाएगा:
const AUTO_CLOSE_DATE_TIME = '2026-12-20 18:00';
```

*(आमतौर पर न बदलने वाली सेटिंग्स जैसे `INSTITUTE_NAME`, `REG_PREFIX`, `REGISTRATION_OPEN` और `REGISTRATION_CLOSED_MESSAGE` ठीक इनके नीचे अलग से साफ़ दी गई हैं।)*

- **लंबे नाम की सुविधा:** अगर `EVENT_NAME` 26 characters से लंबा है (जैसे `Pradhan Mantri National Apprenticeship Mela`), तो Header का फ़ॉन्ट साइज़ अपने-आप छोटा होकर सुंदर सेट हो जाता है।

### (B) `event/Code.gs` (कोई बदलाव ज़रूरी नहीं!)

नए Event के लिए **`Code.gs` में नाम या डेट बदलने की कोई ज़रूरत नहीं है** — बस पूरा कोड सीधा Copy → Paste → Deploy कर दें। `/exec` URL खोलने पर अपने-आप `"Registration API is active. Status: OPEN"` (या बंद होने पर `CLOSED`) दिखेगा।

*(केवल तभी **Save → Deploy → Manage deployments → Edit → New version → Deploy** करें जब आपने `Code.gs` का कोड या `REGISTRATION_CLOSED_MESSAGE` बदला हो।)*

### (C) `index.html` (WhatsApp / Facebook Link Preview — अपने-आप अपडेट)

अब `vite.config.ts` बिल्ड के समय `event/eventConfig.ts` से `<title>`, `description`, `og:title` और `og:description` **अपने-आप** अपडेट कर देता है — इसलिए `index.html` को अलग से एडिट करने की ज़रूरत नहीं पड़ती।

---

## 4. नए Job Fair / Event के लिए आसान 3-Step Guide (अलग Google Sheet)

जब कोई **नया Event** आए और आप उसका डेटा एक **नई Google Sheet** में लेना चाहते हों (Registration ID अपने-आप **`R0001`** से शुरू होगा), तो सिर्फ़ ये **3 स्टेप** करें:

### Step 1: नई Google Sheet बनाएं, `Code.gs` पेस्ट करें और Deploy करें
1. Google Sheets में एक **Blank Spreadsheet** बनाएं और उसे नया नाम दें (जैसे: `ITI Hansi - Apprenticeship Mela - Jan 2027`)। *(नीचे वाली टैब का नाम `Sheet1` ही रहने दें।)*
2. **Extensions → Apps Script** खोलें, पुराना कोड हटाकर **`event/Code.gs`** का पूरा कोड **सीधा Copy-Paste** करें और **Save** (`Ctrl+S`) करें। *(इसमें एक भी लाइन बदलने की ज़रूरत नहीं है!)*
3. **`setupSheet()` अलग से Run करने की ज़रूरत नहीं है** — पहला फ़ॉर्म सबमिट होते ही `Code.gs` अपने-आप **20 हेडिंग, 3,000 rows और `@` plain-text फ़ॉर्मेट** बना देगा।
4. ऊपर **Deploy → New deployment → Web app** चुनें, **Execute as:** **`Me`** और **Who has access:** **`Anyone`** रखकर **Deploy** करें *(पहली बार Permission माँगे तो Allow करें)* और मिला हुआ **`.../exec`** URL कॉपी कर लें।

### Step 2: केवल `event/eventConfig.ts` अपडेट करें
1. **`event/eventConfig.ts`** खोलें — सबसे ऊपर ही साफ़-साफ़ लिखी ये **4 लाइनें** देखें:
   - `EVENT_NAME` (नया नाम)
   - `EVENT_DATE` (नई तारीख़)
   - `SCRIPT_URL` (Step 1 से कॉपी किया गया नया `/exec` URL)
   - `AUTO_CLOSE_DATE_TIME` (वैकल्पिक: `'YYYY-MM-DD HH:mm'` IST; खाली `''` छोड़ें तो अगले शाम 6:00 बजे IST बंद होगा)
2. नीचे वाली सेटिंग्स (`REGISTRATION_OPEN = true` आदि) को आवश्यकतानुसार सेट करके सेव करें।

### Step 3: GitHub पर Publish करें और 1 टेस्ट एंट्री करें
1. बदलाव **`main`** branch में **Commit & Push** करें (1–2 मिनट में GitHub Pages पर लाइव हो जाएगा)।
2. लाइव साइट खोलकर `Ctrl+Shift+R` करें और **1 Test Registration** भरकर Submit करें:
   - इसी पहले सबमिट से नई Google Sheet में अपने-आप **20 हेडिंग + 3,000 rows + `@` फ़ॉर्मेट** तैयार हो जाएंगे।
   - डाउनलोड हुई PNG स्लिप में नया नाम/तारीख व कैंडिडेट की डिटेल और Sheet में नई row जाँच लें।
3. टेस्ट row (Row 2) delete कर दें। *(अगर पहला असली नंबर **`R0001`** ही रखना हो, तो Apps Script में **`resetRegistrationCounter`** एक बार Run कर दें — वरना `R0002` से आगे चलना भी सुरक्षित है।)*

---

## 5. Registration Number (`R0001`, `R0002`...) कैसे काम करता है?

- हर नई सबमिशन पर सीधे नई row जुड़ती है और अगला नंबर (`R0001`, `R0002`, ...) मिलता है।
- **नई या खाली Sheet पर:** अगर Sheet में सिर्फ़ Header row (`Row 1`) है और नीचे कोई डेटा नहीं है, तो `Code.gs` अपने-आप गिनती **`R0001`** से शुरू करता है।
- **अगर आप पुरानी Sheet से डेटा मिटाकर उसी को फिर से इस्तेमाल करें:** तो डेटा row delete करने के बाद Apps Script में **`resetRegistrationCounter`** function एक बार **Run** कर दें।

---

## 6. महत्वपूर्ण सावधानियां (Important Precautions)

1. **Row 1 (Headers) को कभी न छेड़ें:**  
   Google Sheet के `Row 1` के नाम (`Serial_No`, `Registration_ID`, `Mobile_No` आदि) या columns का क्रम न बदलें और न बीच का कोई column delete करें—वरना डेटा गलत column में जाएगा।
2. **Deploy Access हमेशा `Anyone` रखें:**  
   Web App deploy करते समय **Execute as: `Me`** और **Who has access: `Anyone`** ही चुनें। अगर `Only myself` रहा तो उम्मीदवारों का फ़ॉर्म Submit नहीं होगा।
3. **`Code.gs` में बदलाव के बाद `New version` Deploy ज़रूर करें:**  
   Apps Script में केवल **Save** करने से लाइव Web App अपडेट नहीं होता। कोड बदलने पर हमेशा **Deploy → Manage deployments → Edit → New version → Deploy** करें।  
   *(अपवाद: `closeRegistration()`, `openRegistration()`, `setupSheet()` और `resetRegistrationCounter()` चलाने के लिए redeploy की ज़रूरत नहीं होती।)*
4. **हमेशा `/exec` वाला URL लगाएं:**  
   `SCRIPT_URL` में केवल वही URL डालें जो `/exec` पर खत्म होता है। `/dev` या Apps Script editor का URL काम नहीं करेगा।
5. **दोनों जगह Settings Match रखें:**  
   - `event/eventConfig.ts` का `REG_PREFIX` और `event/Code.gs` का `REG_PREFIX` एक जैसा रखें।
   - `REGISTRATION_CLOSED_MESSAGE` भी चाहें तो दोनों जगह एक जैसा रखें।
6. **`VITE_SCRIPT_URL` का ध्यान रखें:**  
   `src/App.tsx` में पहले `VITE_SCRIPT_URL` environment variable चेक होता है और उसके न होने पर `event/eventConfig.ts` का `SCRIPT_URL` उपयोग होता है। अगर GitHub या hosting में कहीं पुराना `VITE_SCRIPT_URL` सेट किया हुआ है, तो उसे हटा दें या अपडेट करें—वरना नया `SCRIPT_URL` काम नहीं करेगा।
7. **चल रहे Event के दौरान `resetRegistrationCounter()` न चलाएं:**  
   अगर Sheet में पहले से उम्मीदवार दर्ज हैं और आपने `resetRegistrationCounter()` चला दिया, तो दोबारा **`R0001`** से नंबर बनने लगेंगे और duplicate IDs हो जाएंगी।
8. **Duplicate Mobile Number Check जानबूझकर हटाया गया है:**  
   तेज़ और सरल सबमिशन के लिए यह पोर्टल append-only तरीके से काम करता है। यदि कोई एक ही मोबाइल नंबर से दोबारा फ़ॉर्म भरता है, तो उसका पुराना डेटा overwrite नहीं होता बल्कि उसे एक नया Registration ID मिल जाता है।
9. **Passout Year की अधिकतम सीमा (अब अपने-आप अपडेट):**  
   `2000` से लेकर **`वर्तमान वर्ष + 1`** (न्यूनतम `2027`) तक के Passout Year अपने-आप मान्य होते हैं — इसलिए भविष्य में `Code.gs` या ऐप में साल manually बदलने की ज़रूरत नहीं है।
10. **Plain Text Format (`@`) बचाकर रखें:**  
    `setupSheet()` फ़ंक्शन Column F (`DOB`) और Column I (`Mobile_No`) को Plain Text रखता है ताकि मोबाइल नंबर scientific format (`9.8E+09`) या Date format में खराब न हो। `setupSheet()` चलाने से `LAST_REG_NO` counter reset नहीं होता।
11. **पुराने Event का डेटा Backup रखें:**  
    हर Event के बाद उसकी Google Sheet का Excel/CSV download करके सुरक्षित रख लें और उसे हटाने के बजाय अगले Event के लिए हमेशा नई Sheet बनाएं।
12. **WhatsApp/Browser Cache:**  
    GitHub Pages पर push करने के 1–2 मिनट बाद टेस्ट करें। पुराना पेज दिखे तो **`Ctrl+Shift+R`** (मोबाइल पर Incognito/Private tab) से चेक करें।

---

## 7. आम समस्याएं और समाधान (Quick Troubleshooting)

| समस्या | संभावित कारण | समाधान |
| --- | --- | --- |
| फ़ॉर्म Submit नहीं हो रहा / Error आ रहा है | Apps Script URL गलत है या access `Anyone` नहीं है | `/exec` URL जाँचें और Apps Script deployment में **Who has access: Anyone** करके Deploy करें। |
| `closeRegistration` चलाने पर वेबसाइट बंद नहीं हो रही | पुराना `Code.gs` अभी live है (redeploy नहीं हुआ) | एक बार **Deploy → Manage deployments → Edit → New version → Deploy** करें, फिर `closeRegistration` चलाएं। |
| नए Event में भी डेटा पुरानी Sheet में जा रहा है | `event/eventConfig.ts` अपडेट नहीं हुई या पुराना `VITE_SCRIPT_URL` सेट है | नया `/exec` URL `event/eventConfig.ts` में डालें, `VITE_SCRIPT_URL` जाँचें और GitHub पर push करें। |
| Registration ID `R0001` के बजाय पुराने नंबर से शुरू हो रही है | पुरानी Sheet की `PropertiesService` counter में पुराना नंबर सेव है | Test/old rows हटाने के बाद Apps Script में **`resetRegistrationCounter`** चलाएं (या नई Sheet बनाएं)। |
| WhatsApp पर लिंक भेजने पर पुराना नाम दिख रहा है | पुराना build या WhatsApp cache है | `event/eventConfig.ts` अपडेट करके GitHub push करें (बिल्ड में `index.html` अपने-आप सिंक होता है); फिर नया लिंक शेयर करें। |
| Website पर Header का नाम/Date नहीं बदला | GitHub Pages build अभी चल रहा है या browser cache है | GitHub **Actions** में हरा टिक देखें और `Ctrl+Shift+R` करें। |

---

## 8. त्वरित चेकलिस्ट (One-Minute Summary)

- **तुरंत चालू करें:** GitHub → `event/eventConfig.ts` में `REGISTRATION_OPEN = true` करके commit & push करें (`auto-close.yml` खुद ON हो जाएगा)
- **तुरंत बंद करें:** GitHub → `event/eventConfig.ts` में `REGISTRATION_OPEN = false` करके commit & push करें (`auto-close.yml` खुद OFF हो जाएगा)
- **ऑटो-क्लोज़ समय:** `AUTO_CLOSE_DATE_TIME` में `'YYYY-MM-DD HH:mm'` IST डालें (पुरानी/ग़लत/ख़ाली वैल्यू होने पर अपने-आप अगले शाम 6:00 बजे IST बंद होगा)
- **सिर्फ़ नाम/Date बदलें:** केवल **`event/eventConfig.ts`** अपडेट करें (`event/Code.gs` में कुछ भी बदलने की ज़रूरत नहीं)
- **नया Event शुरू करें (3 Step):** नई Google Sheet → `event/Code.gs` सीधा Copy-Paste + Deploy (`Me` + `Anyone`) → **`event/eventConfig.ts`** में `EVENT_NAME`, `EVENT_DATE`, नया `SCRIPT_URL` डालकर GitHub push → 1 Test Entry (`setupSheet` अपने-आप चल जाएगा!)
