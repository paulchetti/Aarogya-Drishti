import {displayAiLabel} from './aiDisplay';
import { onlineClinicalAi, researchTools } from './clinicalAiPolicy';
/**
 * Aarogya Drishti - Gemini AI-assisted Oral Image Screening Service
 *
 * Grounded in peer-reviewed clinical literature and international oncology standards:
 * - ScienceDirect (AI in Oral Cancer Diagnosis & Screening Meta-Analysis)
 * - American Cancer Society (Oral Cavity & Oropharyngeal Cancer Causes & Prevention)
 * - Cleveland Clinic (Oral Cancer Clinical Presentation & Pathways)
 * - National Oral Cancer Registry of India (NOCR - Risk Factors, Areca Nut, Reverse Smoking)
 * - PubMed Central PMC8000242 (Risk Factors of Oral Cancer: Comprehensive Review)
 * - DPU Dental & Penn Dental Medicine (Symptomatology, Staging & Early Detection)
 */

import { apiRequest } from './apiClient.js';
import { requestBudget } from './serverWake.js';
import { normalizeOralScreeningReport } from '../../shared/oralScreening.js';

// Strip data URL header to get raw base64 string
export function cleanBase64(dataUrl) {
  if (!dataUrl) return '';
  const commaIdx = dataUrl.indexOf(',');
  return commaIdx !== -1 ? dataUrl.slice(commaIdx + 1) : dataUrl;
}

// Extract MIME type from data URL
export function getMimeType(dataUrl) {
  if (!dataUrl) return 'image/jpeg';
  const match = dataUrl.match(/^data:([^;]+);base64,/);
  return match ? match[1] : 'image/jpeg';
}

// Convert local/relative sample URL into Data URL so backend AI proxy receives real image bytes
async function resolveImageDataUrl(input) {
  if (!input || typeof input !== 'string') return input;
  if (input.startsWith('data:')) return input;
  if (typeof fetch !== 'undefined' && (input.startsWith('/') || input.startsWith('http'))) {
    const resp = await fetch(input);
    if (!resp.ok) throw new Error(`The selected image could not be loaded (HTTP ${resp.status}).`);
    if (typeof FileReader === 'undefined') throw new Error('This browser cannot prepare the image for analysis.');
    const blob = await resp.blob();
    return await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(reader.result);
      reader.onerror = () => reject(new Error('The selected image could not be read.'));
      reader.readAsDataURL(blob);
    });
  }
  return input;
}

// Downscale large camera/uploaded photos to <=640px JPEG so upload + Gemini Vision stays under 5s
async function optimizeImageForAnalysis(dataUrl) {
  if (
    typeof dataUrl !== 'string' ||
    dataUrl.length <= 90_000 ||
    typeof document === 'undefined' ||
    typeof Image === 'undefined'
  ) {
    return dataUrl;
  }
  return await new Promise((resolve) => {
    let settled = false;
    const finish = (val) => {
      if (settled) return;
      settled = true;
      resolve(val);
    };
    const guard = setTimeout(() => finish(dataUrl), 400);
    const img = new Image();
    img.onload = () => {
      clearTimeout(guard);
      try {
        const maxSide = 640;
        const w = img.naturalWidth || img.width;
        const h = img.naturalHeight || img.height;
        if (!w || !h || (w <= maxSide && h <= maxSide)) {
          finish(dataUrl);
          return;
        }
        const scale = Math.min(maxSide / w, maxSide / h);
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(w * scale));
        canvas.height = Math.max(1, Math.round(h * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          finish(dataUrl);
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const compressed = canvas.toDataURL('image/jpeg', 0.78);
        finish(compressed && compressed.length < dataUrl.length ? compressed : dataUrl);
      } catch {
        finish(dataUrl);
      }
    };
    img.onerror = () => {
      clearTimeout(guard);
      finish(dataUrl);
    };
    img.src = dataUrl;
  });
}

/**
 * Perform live AI-assisted visual screening using the supplied image.
 *
 * @param {string} imageBase64 - Base64 or DataURL of an oral-cavity image
 * @param {object} patientMeta - Optional reported habits and legacy site context
 * @returns {Promise<object>} Validated image-screening report, not a diagnosis
 */
export async function analyzeOralLesionWithGemini(imageBase64, patientMeta = {}) {
  if (!onlineClinicalAi) throw Object.assign(new Error('Online AI is disabled.'), {code:'AI_REVIEW_REQUIRED'});
  const resolvedDataUrl = await resolveImageDataUrl(imageBase64);
  if (typeof resolvedDataUrl !== 'string' || !/^data:image\/(jpeg|png|webp);base64,/i.test(resolvedDataUrl)) {
    throw new Error('Please provide a valid JPEG, PNG, or WebP oral-cavity image.');
  }
  const normalizedDataUrl = await optimizeImageForAnalysis(resolvedDataUrl);
  const mimeType = getMimeType(normalizedDataUrl);

  const site = patientMeta.site || '';
  const habits = patientMeta.habits || '';

  const proxyRes = await apiRequest('/ai/analyze', {
    method: 'POST',
    timeoutMs: requestBudget(60_000),
    body: {
      imageBase64: normalizedDataUrl,
      ...(patientMeta.imagingConsent === true ? {imagingConsent:true} : {}),
      ...(patientMeta.sampleImage===true ? {sampleImage:true} : {}),
      mimeType,
      patientContext: { site, habits },
    },
  });
  if (proxyRes.ok && proxyRes.data?.success && proxyRes.data.result) {
    const report = normalizeOralScreeningReport(proxyRes.data.result);
    if (!report) {
      const err = new Error('The screening service returned an incomplete report. Please retry or request a clinician review.');
      err.code = 'INVALID_REPORT';
      throw err;
    }
    return { ...report, status: 'pending_clinician_review', modelUsed: proxyRes.data.result.modelUsed, timestamp: proxyRes.data.result.timestamp };
  }
  const err = new Error(
    proxyRes.data?.message ||
      proxyRes.errorMessage ||
      'Live image analysis is unavailable. Please retry later.'
  );
  err.status = proxyRes.status || 0;
  err.code =
    proxyRes.data?.code ||
    (proxyRes.timedOut || proxyRes.status === 504
      ? 'AI_TIMEOUT'
      : proxyRes.networkOffline
        ? 'NETWORK_OFFLINE'
        : proxyRes.status === 401 || proxyRes.status === 403
          ? 'AUTH_REQUIRED'
          : proxyRes.status === 422
            ? 'UNSUITABLE_ORAL_IMAGE'
            : proxyRes.status === 429
              ? 'AI_RATE_LIMITED'
              : 'AI_UNAVAILABLE');
  throw err;
}

/**
 * Built-in Comprehensive Clinical & Operational Intelligence Engine
 * Provides instant, authoritative answers for:
 * - Where to go for oral testing (In-app camera, Village Sub-Centre, PHC across 11 mandals, Mobile Van, Area Hospital Paderu, KGH)
 * - How to get work done (Patient Registration, AI Oral Screening, Specialist Referral, Teleconsultation, EHR)
 * - Medications & Prescriptions (OSMF, Leukoplakia, Erythroplakia, Mouth Ulcers, Thrush, Tobacco/Reverse Smoking Cessation)
 * - Alluri Sitharama Raju 11-mandal jurisdiction details
 * - Bilingual support (English & Telugu)
 */
export function getOfflineClinicalChatResponse(query = '', dashboardType = 'phc_dashboard', language = 'en') {
  if (!researchTools) return { text: 'Automated guidance is disabled. Request clinician review.', mode:'unavailable' };
  const q = String(query).toLowerCase().trim();
  const isTe = language === 'te' || /[\u0C00-\u0C7F]/.test(query);

  // --------------------------------------------------------------------------
  // 1. WHERE TO GO FOR ORAL TESTING / CHECK ORAL TEST
  // --------------------------------------------------------------------------
  if (
    q.includes('where') ||
    q.includes('check my oral') ||
    q.includes('oral test') ||
    q.includes('where should i go') ||
    q.includes('where can i go') ||
    q.includes('where to go') ||
    q.includes('where to test') ||
    q.includes('testing center') ||
    q.includes('testing centre') ||
    q.includes('test location') ||
    q.includes('screening center') ||
    q.includes('hospital') ||
    q.includes('clinic') ||
    q.includes('sub centre') ||
    q.includes('sub center') ||
    q.includes('ekkadiki') ||
    q.includes('ekkada') ||
    q.includes('pariksha') ||
    q.includes('velli') ||
    q.includes('ఎక్కడ') ||
    q.includes('ఎక్కడికి') ||
    q.includes('పరీక్ష') ||
    q.includes('వెళ్ళాలి') ||
    q.includes('ఆసుపత్రి')
  ) {
    if (isTe) {
      return {
        text: `**📍 నోటి పరీక్ష కోసం మీరు ఎక్కడికి వెళ్ళాలి (Where to Go for Oral Testing):**

మీ స్థానం మరియు సౌకర్యాన్ని బట్టి మీకు ఈ క్రింది సేవలు అందుబాటులో ఉన్నాయి:

**1. 📱 యాప్‌లోనే తక్షణ ఏఐ స్క్రీనింగ్ (ఇక్కడే చేయవచ్చు!):**
• మీరు ఎక్కడికీ వెళ్లకుండానే ఇప్పుడే మీ నోటిని పరీక్షించుకోవచ్చు!
• రోగి నమోదు ఫారమ్ (Patient Registration Form) తెరిచి అందులోని **AI Oral Cavity Screening** విభాగంలో లేదా దిగువ ఉన్న **📷 కెమెరా బటన్** ద్వారా ఫోటో తీయండి.
• మీ నోటి లోపలి భాగం (బుగ్గ, నాలుక, అంగిలి లేదా చిగుళ్ళు) ఫోటో తీసి అప్‌లోడ్ చేయండి. మా ఏఐ ఇంజిన్ తక్షణమే మచ్చలు, రంగు మార్పులు మరియు క్యాన్సర్ రిస్క్‌ను విశ్లేషించి రిపోర్ట్ ఇస్తుంది.

**2. 👩‍⚕️ గ్రామ స్థాయి (ఏఎన్‌ఎం & ఆశా వర్కర్):**
• మీ గ్రామ **ఆరోగ్య ఉప కేంద్రం (Village Health Sub-Centre) / ఆయుష్మాన్ ఆరోగ్య మందిర్** వద్ద స్థానిక **ఏఎన్‌ఎం (ANM) లేదా ఆశా (ASHA) కార్యకర్త**ను సంప్రదించండి.
• వారు ఆరోగ్య దృష్టి యాప్ ద్వారా ఉచితంగా గడపగడపకు నోటి స్క్రీనింగ్ నిర్వహిస్తారు.

**3. 🏥 ప్రాథమిక ఆరోగ్య కేంద్రం (PHC):**
• అల్లూరి సీతారామరాజు (ASR) జిల్లాలోని 11 మండలాల పి.హెచ్.సి.ని సందర్శించండి:
  - *మండలాలు:* పాడేరు, అరకు వ్యాలీ, చింతపల్లి, అనంతగిరి, డుంబ్రిగుడ, హుకుంపేట, జి.మాడుగుల, పెదబయలు, ముంచంగిపుట్టు, కొయ్యూరు, జి.కె.వీధి.
  - పీహెచ్‌సీ మెడికల్ ఆఫీసర్ నోటిని క్షుణ్ణంగా పరిశీలించి, మందులు ఇవ్వడం లేదా స్పెషలిస్ట్ రిఫరల్ చేస్తారు.

**4. 🚐 మొబైల్ స్క్రీనింగ్ హెల్త్ వ్యాన్లు:**
• గిరిజన వారపు సంతలు (షండీలు) మరియు మారుమూల గ్రామాలలో తిరిగే **Aarogya Drishti Mobile Screening Vans** ద్వారా అధునాతన ఇంట్రారల్ కెమెరా పరీక్షలు ఉచితంగా పొందవచ్చు.

**5. 🔬 స్పెషలిస్ట్ ఆసుపత్రులు & బయాప్సీ (అధిక ప్రమాదం ఉన్నప్పుడు):**
• 14 రోజుల కంటే ఎక్కువ కాలం తగ్గని పుండు, ఎర్రటి మచ్చ లేదా నోరు తెరవడం కష్టంగా ఉంటే:
  - **ఏరియా ఆసుపత్రి, పాడేరు** (జిల్లా క్యాన్సర్ స్క్రీనింగ్ & ఆంకాలజీ విభాగం)
  - **కేజీహెచ్ (KGH) ఆసుపత్రి / ప్రభుత్వ ఈఎన్‌టీ ఆసుపత్రి**, విశాఖపట్నం.`,
        citation: 'ఆరోగ్య దృష్టి క్లినికల్ గైడ్‌లైన్స్ & ASR జిల్లా HMIS నెట్‌వర్క్',
      };
    }

    return {
      text: `**📍 Where to Get Your Oral Test & Examination:**

You have several convenient options depending on your location and immediate need:

**1. 📱 Instant In-App AI Screening (Right Here in This App!):**
• You don't have to travel anywhere to get a preliminary screening!
• Open the **Patient Registration Form** (**Register New Patient** / **My Details & Registration**) and use its built-in **AI Oral Cavity Screening** section, or click the **📷 camera icon** at the bottom of this chat window.
• Take or upload a clear, well-lit photo of the inside of your mouth (cheek, tongue, palate, or gums). The online AI service will analyze the mucosal texture, margins, and lesion risk within seconds.

**2. 👩‍⚕️ Village Level (Frontline Doorstep Care):**
• Visit your local **Village Health Sub-Centre / Ayushman Arogya Mandir** or meet your village **ANM (Auxiliary Nurse Midwife)** or **ASHA worker**.
• Frontline workers are equipped with the Aarogya Drishti screening tablet to perform free community-level oral examinations.

**3. 🏥 Nearest Primary Health Centre (PHC):**
• Visit the Primary Health Centre in any of the 11 Mandals of Alluri Sitharama Raju (ASR) District:
  - *Mandals:* Paderu, Araku Valley, Chintapalli, Ananthagiri, Dumbriguda, Hukumpeta, G.Madugula, Pedabayalu, Munchingi Puttu, Koyyuru, and G.K.Veedhi.
  - The Medical Officer will perform a clinical oral cavity inspection, provide medications, or issue an expedited digital specialist referral.

**4. 🚐 Mobile Health Screening Vans:**
• Dedicated Aarogya Drishti Mobile Vans equipped with high-resolution intraoral cameras visit **Tribal Weekly Shandies (Haats)** and remote agency habitations.

**5. 🔬 Specialist Cancer Care & Biopsy (High-Risk Cases):**
• If you have an ulcer lasting **more than 14 days**, persistent red/white patch, or restricted mouth opening:
  - **Area Hospital Paderu** (District Cancer Screening Unit & Biopsy Center).
  - **King George Hospital (KGH)** / Government ENT Hospital, Visakhapatnam (Tertiary Head & Neck Oncology).`,
      citation: 'Aarogya Drishti Referral Pathway & ITDA Paderu Healthcare Directory',
    };
  }

  // --------------------------------------------------------------------------
  // 2. REGISTRATION / HOW TO REGISTER / ADD PATIENT
  // --------------------------------------------------------------------------
  if (
    q.includes('register') ||
    q.includes('registration') ||
    q.includes('new patient') ||
    q.includes('add patient') ||
    q.includes('sign up') ||
    q.includes('signup') ||
    q.includes('enroll') ||
    q.includes('namodu') ||
    q.includes('patram') ||
    q.includes('నమోదు') ||
    q.includes('రిజిస్ట్రేషన్') ||
    q.includes('చేరడం')
  ) {
    if (isTe) {
      return {
        text: `**📋 రోగి & పౌరుల నమోదు (రిజిస్ట్రేషన్) మార్గదర్శకం:**

మీరు ఎంచుకున్న విభాగం ప్రకారం నమోదు సులభంగా పూర్తి చేయవచ్చు:

**1. పీహెచ్‌సీ డ్యాష్‌బోర్డ్‌లో రోగి నమోదు (PHC Staff & Doctors):**
• మీ డ్యాష్‌బోర్డ్ పైన కుడి వైపున ఉన్న **"+ Register Patient"** బటన్ క్లిక్ చేయండి.
• రోగి వివరాలు నమోదు చేయండి:
  - **వ్యక్తిగత వివరాలు:** పూర్తి పేరు, వయస్సు, లింగం, మొబైల్ నంబర్ మరియు ఆభా ఐడీ (ABHA ID - ఐచ్ఛికం).
  - **ప్రాంతం:** అల్లూరి జిల్లాలోని 11 మండలాల జాబితా నుండి మండలం మరియు గ్రామాన్ని ఎంచుకోండి.
  - **అలవాట్ల సర్వే:** పొగాకు నమలడం, వక్కపొడి, గుట్కా, ఖైనీ, మద్యం లేదా అడ్డపొగ/చుట్ట అలవాట్లను నమోదు చేయండి.
• **"Save Patient & Proceed to Screening"** పై క్లిక్ చేస్తే కొత్త ఈహెచ్‌ఆర్ (EHR) ఐడీ కేటాయించబడుతుంది.

**2. ఏఎన్‌ఎం పోర్టల్ ద్వారా గ్రామస్థుల నమోదు (ANM Workers):**
• మొబైల్ లేదా టాబ్లెట్‌లో **ANM Portal** ఓపెన్ చేయండి.
• హోమ్ స్క్రీన్‌పై **"Register Citizen"** బటన్ నొక్కండి.
• గ్రామస్థుని వివరాలు నమోదు చేయండి. ఇది ఇంటర్నెట్ లేని మారుమూల గ్రామాల్లో కూడా **ఆఫ్‌లైన్‌లో** పనిచేస్తుంది; నెట్‌వర్క్ రాగానే సర్వర్‌కు సింక్ అవుతుంది.

**3. పౌరుల స్వయం నమోదు (Citizen Portal Self-Registration):**
• లాగిన్ పేజీలో **"Citizen Portal"** ట్యాబ్‌ను ఎంచుకోండి.
• మీ **10 అంకెల మొబైల్ నంబర్** లేదా **14 అంకెల ఆభా (ABHA) నంబర్** నమోదు చేయండి.
• ఫోన్‌కు వచ్చే ఓటీపీ (OTP) ద్వారా లాగిన్ అయి మీ స్క్రీనింగ్ రికార్డులను ఎప్పుడైనా చూసుకోవచ్చు.`,
        citation: 'ఆరోగ్య దృష్టి పేషెంట్ రిజిస్ట్రేషన్ & ABDM ఇంటిగ్రేషన్ మాన్యువల్',
      };
    }

    return {
      text: `**📋 How to Complete Patient & Citizen Registration:**

Follow the steps based on your active portal and role:

**1. For PHC Doctors & Healthcare Staff:**
• On your Primary Health Centre Dashboard, click the prominent **"+ Register Patient"** button at the top right.
• Complete the 3-step registration form:
  - **Demographics:** Patient Full Name, Age, Gender, 10-digit Mobile Number, and ABHA ID (optional).
  - **Jurisdiction:** Select from the 11 ASR Mandals (e.g. Paderu, Araku Valley, Chintapalli) and village habitation.
  - **Habit Survey:** Record tobacco chewing (gutkha, khaini, zarda), areca nut/betel quid, alcohol, or reverse smoking (*Adda Poga*).
• Click **"Save Patient & Proceed to Screening"** to generate the digital Electronic Health Record (EHR).

**2. For ANMs & Frontline Health Workers:**
• Open the **ANM Portal** on your mobile phone or tablet.
• Tap **"Register Citizen"** on the home screen.
• Fill in basic citizen demographics and screening history. *(Note: Works 100% offline in remote tribal villages; automatically synchronizes with the central database when connected to Wi-Fi/4G).*

**3. For Citizens (Self-Registration):**
• On the main Aarogya Drishti Login screen, select **"Citizen Portal"**.
• Enter your **10-digit Mobile Number** or **14-digit ABHA Number** and verify with the SMS OTP.
• Instantly access your personal Health Locker, screening timeline, and doctor recommendations.`,
      citation: 'Aarogya Drishti Patient Management & ABDM Standard Operating Procedure',
    };
  }

  // --------------------------------------------------------------------------
  // 3. MEDICATIONS & CLINICAL TREATMENTS
  // --------------------------------------------------------------------------
  if (
    q.includes('medication') ||
    q.includes('medicine') ||
    q.includes('tablet') ||
    q.includes('ointment') ||
    q.includes('gel') ||
    q.includes('drug') ||
    q.includes('prescription') ||
    q.includes('treatment') ||
    q.includes('cure') ||
    q.includes('remedy') ||
    q.includes('mandulu') ||
    q.includes('mande') ||
    q.includes('aushadham') ||
    q.includes('osmf') ||
    q.includes('submucous fibrosis') ||
    q.includes('leukoplakia') ||
    q.includes('erythroplakia') ||
    q.includes('ulcer') ||
    q.includes('aphthous') ||
    q.includes('candidiasis') ||
    q.includes('thrush') ||
    q.includes('stiff mouth') ||
    q.includes('burning mouth') ||
    q.includes('reverse smoking') ||
    q.includes('adda poga') ||
    q.includes('మందులు') ||
    q.includes('మందు') ||
    q.includes('ఔషధం') ||
    q.includes('చికిత్స') ||
    q.includes('పుండు') ||
    q.includes('మంట')
  ) {
    if (isTe) {
      return {
        text: `**💊 నోటి వ్యాధుల మందులు మరియు చికిత్సా మార్గదర్శకాలు (Medications & Treatment Guide):**

*గమనిక: ఈ మందులు ప్రాథమిక వైద్య మార్గదర్శకత్వానికి మాత్రమే. అర్హత కలిగిన డాక్టర్ లేదా దంత వైద్యుల పర్యవేక్షణలోనే వాడాలి.*

**1. నోరు తెరవలేకపోవడం & మంట (Oral Submucous Fibrosis - OSMF):**
• **యాంటీఆక్సిడెంట్ క్యాప్సూల్స్:** **Lycopene (లైకోపీన్ 4–8 mg)** + Alpha Lipoic Acid + విటమిన్ A, C, E క్యాప్సూల్స్ రోజుకు ఒకటి చొప్పున 3 నుండి 6 నెలలు వాడాలి.
• **మంట నివారణ పేస్ట్:** **Triamcinolone Acetonide 0.1%** ఓరల్ పేస్ట్ (Kenacort 0.1%) భోజనం తర్వాత బుగ్గ లోపల రోజుకు 3 సార్లు రాయాలి.
• **క్లినికల్ ఇంజెక్షన్లు (డాక్టర్ పర్యవేక్షణలో):** నోటి లోపలి ఫైబరస్ బ్యాండ్లలోకి **హయాలురోనిడేస్ (Hyaluronidase 1500 IU)** + **డెక్సామెథాసోన్ (Dexamethasone 4mg)** ఇంజెక్షన్లు వారానికి రెండుసార్లు ఇస్తారు.
• **నోటి వ్యాయామాలు:** నోరు తెరిచేందుకు ఐస్ పుల్లలు (Tongue Spatulas) పెట్టి రోజూ క్రమం తప్పకుండా వ్యాయామం చేయాలి.
• **తప్పనిసరి నియమం:** వక్కపొడి, గుట్కా, ఖైనీ పూర్తిగా నిలిపివేయాలి.

**2. నోటి పుండ్లు (Mouth Ulcers / Aphthous Stomatitis):**
• **నొప్పి నివారణ:** Lignocaine 2% జెల్ లేదా Choline Salicylate జెల్ భోజనానికి 10 నిమిషాల ముందు రాయాలి.
• **పుండు త్వరగా మానడానికి:** Triamcinolone Acetonide 0.1% పేస్ట్ రాత్రి పడుకునే ముందు రాయాలి.
• **విటమిన్ సప్లిమెంట్లు:** B-Complex with B12, Folic Acid మరియు Zinc మాత్రలు 10–14 రోజులు వేసుకోవాలి.
• ⚠️ **ముఖ్య హెచ్చరిక:** నోటి పుండు **14 రోజుల కంటే ఎక్కువ కాలం** తగ్గకపోతే తక్షణమే బయాప్సీ (క్యాన్సర్ పరీక్ష) చేయించాలి!

**3. తెల్లటి మచ్చ (ల్యూకోప్లాకియా) & ఎర్రటి మచ్చ (ఎరిత్రోప్లాకియా):**
• **మౌత్‌వాష్:** Chlorhexidine Gluconate 0.2% మౌత్‌వాష్‌తో రోజుకు 2 సార్లు పుక్కిలించాలి.
• ⚠️ **ఎరిత్రోప్లాకియా హెచ్చరిక:** ఎర్రటి వెల్వెట్ మచ్చలో **85% నుండి 90% వరకు క్యాన్సర్‌గా మారే ప్రమాదం** ఉంటుంది. దీనికి కేవలం మందులతో సరిపోదు; పాడేరు ఏరియా ఆసుపత్రి లేదా కేజీహెచ్‌లో **పంచ్ బయాప్సీ (Punch Biopsy)** తప్పనిసరి.

**4. నోటి ఫంగల్ ఇన్ఫెక్షన్ (Oral Candidiasis / Thrush):**
• Clotrimazole 10 mg టాబ్లెట్లు నోట్లో వేసుకుని చప్పరించాలి లేదా Nystatin ఓరల్ డ్రాప్స్ వాడాలి. తీవ్రంగా ఉంటే Fluconazole 100 mg మాత్రలు డాక్టర్ సలహా మేరకు వాడాలి.

**5. పొగాకు, చుట్ట & అడ్డపొగ మానేయడానికి (Cessation):**
• నికోటిన్ నమలే గమ్స్ (**Nicotine Gums 2mg / 4mg**) లేదా నికోటిన్ ప్యాచెస్ వాడవచ్చు.
• పీహెచ్‌సీ టొబాకో సెసేషన్ క్లినిక్‌లో డాక్టర్ సంప్రదింపులు పొందండి.`,
        citation: 'ICMR ఓరల్ క్యాన్సర్ క్లినికల్ ప్రోటోకాల్ & ఎయిమ్స్ న్యూఢిల్లీ ఆంకాలజీ గైడ్‌లైన్స్',
      };
    }

    return {
      text: `**💊 Oral Health Medications & Clinical Treatment Protocols:**

*Important Medical Disclaimer: All prescription pharmaceuticals must be evaluated and approved by a registered Medical Officer or Dental Specialist.*

**1. Oral Submucous Fibrosis (OSMF) - Burning Mouth & Restricted Trismus:**
• **Antioxidant Micronutrient Therapy:**
  - Capsule **Lycopene (4 mg to 8 mg daily)** + Alpha Lipoic Acid (100 mg) + Vitamin A, E, C, and Zinc for 3 to 6 months to reverse collagen cross-linking.
• **Topical Corticosteroid Paste:**
  - **Triamcinolone Acetonide 0.1%** oral mucosal paste (e.g., Kenacort 0.1%) applied to blanched buccal mucosa 3 times daily after food for burning sensation.
• **Intralesional Injections (In-Clinic Procedure):**
  - Bi-weekly submucosal infiltration of **Hyaluronidase (1500 IU)** + **Dexamethasone (4 mg)** directly into palpable fibrous bands to restore mouth opening.
• **Physiotherapy:**
  - Daily active mouth-opening exercises using stacked wooden tongue spatulas or Therabite expanders 5 times a day.
  - *Strict Rule:* Complete and permanent cessation of areca nut, betel quid, and gutkha.

**2. Mouth Ulcers & Aphthous Stomatitis:**
• **Local Anesthetic & Pain Relief:**
  - Choline Salicylate + Lignocaine 2% gel applied topically 10 minutes prior to meals.
• **Anti-inflammatory Healing:**
  - Triamcinolone Acetonide 0.1% paste applied directly over ulcers at bedtime.
• **Nutritional Restorative Therapy:**
  - Vitamin B-Complex with B12, Folic Acid, and Zinc for 10–14 days.
  - ⚠️ **Critical Red Flag:** Any oral ulcer persisting for **more than 14 days** without an obvious traumatic cause requires an urgent punch biopsy to rule out Squamous Cell Carcinoma (OSCC)!

**3. Leukoplakia (White Patch) & Erythroplakia (Fiery Red Patch):**
• **Topical/Systemic Care:** Beta-carotene, Lycopene, and Chlorhexidine Gluconate 0.2% mouthwash (10 ml twice daily for 14 days).
• ⚠️ **Erythroplakia High Acuity Warning:** Erythroplakia carries an **85%–90% malignant transformation rate**. Medical therapy alone is NEVER a curative substitute — immediate incisional punch biopsy and specialist oncological referral to Area Hospital Paderu / KGH is mandatory!

**4. Oral Candidiasis / Fungal Thrush:**
• Clotrimazole 10 mg oral lozenges (dissolved slowly 5 times daily) or Nystatin oral suspension (100,000 units/ml, swish and swallow) for 7–14 days.
• For stubborn or immunocompromised cases: Tablet Fluconazole 100 mg orally once daily for 7–10 days.

**5. Tobacco, Gutkha & Reverse Smoking (*Adda Poga*) Cessation:**
• **Nicotine Replacement Therapy (NRT):** Nicotine chewing gums (2 mg or 4 mg based on Fagerström addiction score) or Nicotine 24-hour transdermal patches.
• **Prescription Pharmacotherapy:** Tablet Bupropion Hydrochloride SR 150 mg under clinical supervision.`,
      citation: 'WHO Classification of Head & Neck Tumours & NOCR India Clinical Therapeutics',
    };
  }

  // --------------------------------------------------------------------------
  // 4. HOW TO GET WORK DONE / APP WORKFLOW / SCREENING PROCESS
  // --------------------------------------------------------------------------
  if (
    q.includes('work done') ||
    q.includes('how to get work done') ||
    q.includes('how to use') ||
    q.includes('how do i use') ||
    q.includes('what can i do') ||
    q.includes('features') ||
    q.includes('guide') ||
    q.includes('steps') ||
    q.includes('workflow') ||
    q.includes('how to test') ||
    q.includes('examine') ||
    q.includes('photo') ||
    q.includes('camera') ||
    q.includes('screening') ||
    q.includes('pani ela') ||
    q.includes('ela vadali')
  ) {
    if (isTe) {
      return {
        text: `**⚙️ ఆరోగ్య దృష్టి పోర్టల్‌లో పనులు ఎలా పూర్తి చేయాలి (How to Get Work Done):**

ఈ ప్లాట్‌ఫారమ్‌లో మీరు సులభంగా చేయగలిగే 5 ప్రధాన పనులు ఇక్కడ వివరించబడ్డాయి:

**1. నోటి పరీక్ష (AI Oral Screening) చేయడం ఎలా:**
• **స్టెప్ 1:** **రోగి నమోదు (Patient Registration)** ఫారమ్ తెరిచి అందులో ఉన్న **"AI Oral Cavity Screening"** విభాగానికి వెళ్ళండి (లేదా ఈ చాట్ బాట్ కింద ఉన్న **📷 కెమెరా ఐకాన్** నొక్కండి).
• **స్టెప్ 2:** నోటి భాగం (కుడి/ఎడమ బుగ్గ, నాలుక, అంగిలి, లేదా చిగుళ్ళు) ఎంచుకోండి.
• **స్టెప్ 3:** ఫోన్ కెమెరా లేదా ఇంట్రారల్ కెమెరాతో మంచి వెలుతురులో స్పష్టమైన ఫోటో తీయండి.
• **స్టెప్ 4:** మా డ్యూయల్ ఏఐ ఇంజిన్ వెంటనే మచ్చలు, రంగు మరియు గాయాలను పరిశీలించి రిస్క్ స్కోర్ (సాధారణం, OPMD, లేదా అనుమానిత క్యాన్సర్) రిపోర్ట్ అందిస్తుంది.

**2. రోగిని స్పెషలిస్ట్‌కు రిఫర్ చేయడం (Specialist Referral):**
• స్క్రీనింగ్ రిపోర్ట్‌లో అధిక ప్రమాదం ఉంటే, **"Refer to Specialist"** బటన్ క్లిక్ చేయండి.
• ప్రాధాన్యతను ఎంచుకోండి: **అత్యవసరం (48 గంటల్లో)** లేదా **సాధారణం (14 రోజుల్లో)**.
• గమ్యస్థానం: **పాడేరు ఏరియా ఆసుపత్రి** లేదా **విశాఖపట్నం కేజీహెచ్**.
• రోగి ఫోటోలు మరియు పూర్తి సమాచారం స్పెషలిస్ట్ డాక్టర్ డ్యాష్‌బోర్డ్‌కు డిజిటల్‌గా చేరుతుంది.

**3. టెలికన్సల్టేషన్ వీడియో కాల్ ప్రారంభించడం (Teleconsultation):**
• ఎగువ నావిగేషన్‌లోని **"Teleconsultation"** ట్యాబ్‌ను క్లిక్ చేయండి.
• రోగి అపాయింట్‌మెంట్‌ను ఎంచుకుని **"Join Video Call"** నొక్కండి.
• డాక్టర్ మరియు రోగి మధ్య సురక్షితమైన వీడియో కాల్, కెమెరా ఫ్లిప్ మరియు ఆన్‌లైన్ ప్రిస్క్రిప్షన్ సౌకర్యం ఉంటుంది.

**4. రోగి రికార్డులను శోధించడం (EHR Search):**
• పైన ఉన్న సెర్చ్ బార్‌లో రోగి పేరు, ఫోన్ నంబర్ లేదా ఆభా ఐడీ టైప్ చేసి గత స్క్రీనింగ్ ఫోటోలు మరియు మందుల వివరాలు చూడవచ్చు.`,
        citation: 'ఆరోగ్య దృష్టి క్లినికల్ వర్క్‌ఫ్లో & స్టాండర్డ్ ఆపరేటింగ్ ప్రొసీజర్',
      };
    }

    return {
      text: `**⚙️ How to Get Work Done in Aarogya Drishti (Operational Guide):**

Here is a step-by-step breakdown of how to accomplish all key clinical tasks:

**1. Conducting an AI Oral Screening Test:**
• **Step 1:** Open the **Patient Registration** form (**Register New Patient** / **My Details & Registration**) and scroll to its built-in **AI Oral Cavity Screening** section (or use the **📷 camera icon** at the bottom of this chat).
• **Step 2:** Use a bright torch or intraoral probe to capture a sharp, well-lit close-up photo of the inside of the mouth.
• **Step 3:** Run AI Oral Screening; the AI will identify the visible mouth area where possible and provide image observations alongside clinician follow-up guidance.
• **Step 4:** Submit the registration form to attach the photo and screening result to the patient record.

**2. Registering a Patient or Citizen:**
• Click **"Register New Patient"** (PHC), **"Register New Person"** (ANM), or **"My Details & Registration"** (Citizen).
• Enter demographics, mobile number, ABHA ID, Mandal, and habit exposures (betel quid, gutkha, reverse smoking), and optionally complete AI Oral Cavity Screening in the same form.
• Submit the form to save the patient record and oral screening photo to their digital health folder.

**3. Referring a High-Risk Case to an Oncologist:**
• On any flagged screening record, click **"Refer to Specialist"**.
• Set urgency: **Immediate (Within 48 hours)**, **Urgent (7 days)**, or **Routine (14 days)**.
• Destination: **Area Hospital Paderu** (District Cancer Unit) or **King George Hospital (KGH) Visakhapatnam**.
• The complete image packet, habit score, and preliminary AI classification are transmitted directly to the tertiary oncologist queue.

**4. Conducting a WebRTC Teleconsultation:**
• Click the **"Teleconsultation"** tab on the top navigation bar.
• Select the patient appointment and click **"Join Video Call"**.
• Utilize high-definition WebRTC video with camera flip (switching between face and intraoral close-up), microphone mute/unmute, and live prescription charting.

**5. Searching Longitudinal Patient Records:**
• Use the top global search bar (\`Search patients, EHR, doctors...\`) to instantly pull up complete patient screening histories by Name, Contact, or ABHA Number.`,
      citation: 'Aarogya Drishti Clinical Workflow & Platform User Manual v3.2',
    };
  }

  // --------------------------------------------------------------------------
  // 5. MANDALS & JURISDICTION (ALLURI SITHARAMA RAJU DISTRICT)
  // --------------------------------------------------------------------------
  if (
    q.includes('mandal') ||
    q.includes('asr') ||
    q.includes('alluri') ||
    q.includes('district') ||
    q.includes('paderu') ||
    q.includes('araku') ||
    q.includes('chintapalli') ||
    q.includes('jurisdiction')
  ) {
    if (isTe) {
      return {
        text: `**🏛️ అల్లూరి సీతారామరాజు (ASR) జిల్లా - 11 మండలాలు & ఆరోగ్య కేంద్రాలు:**

ఆరోగ్య దృష్టి ప్రాజెక్ట్ కింద జిల్లాలోని మొత్తం 11 ఏజెన్సీ మండలాల్లో ముమ్మర నోటి స్క్రీనింగ్ అమలులో ఉంది:

1. **పాడేరు (Paderu)** - జిల్లా ఆసుపత్రి & ఐటీడీఏ ప్రధాన కేంద్రం
2. **అరకు వ్యాలీ (Araku Valley)** - ఏరియా హెల్త్ సెంటర్ & స్క్రీనింగ్ హబ్
3. **చింతపల్లి (Chintapalli)** - కమ్యూనిటీ హెల్త్ సెంటర్ (CHC)
4. **అనంతగిరి (Ananthagiri)** - ప్రాథమిక ఆరోగ్య కేంద్రం (PHC)
5. **డుంబ్రిగుడ (Dumbriguda)** - ప్రాథమిక ఆరోగ్య కేంద్రం (PHC)
6. **హుకుంపేట (Hukumpeta)** - ప్రాథమిక ఆరోగ్య కేంద్రం (PHC)
7. **జి.మాడుగుల (G.Madugula)** - ప్రాథమిక ఆరోగ్య కేంద్రం (PHC)
8. **పెదబయలు (Pedabayalu)** - ప్రాథమిక ఆరోగ్య కేంద్రం (PHC)
9. **ముంచంగిపుట్టు (Munchingi Puttu)** - ప్రాథమిక ఆరోగ్య కేంద్రం (PHC)
10. **కొయ్యూరు (Koyyuru)** - ప్రాథమిక ఆరోగ్య కేంద్రం (PHC)
11. **జి.కె.వీధి (G.K.Veedhi)** - ప్రాథమిక ఆరోగ్య కేంద్రం (PHC)

ఈ అన్ని మండలాల్లో ఏఎన్‌ఎంలు, పీహెచ్‌సీ వైద్యులు మరియు మొబైల్ స్క్రీనింగ్ వ్యాన్లు సమన్వయంతో పనిచేస్తున్నాయి.`,
        citation: 'ITDA పాడేరు & అల్లూరి సీతారామరాజు జిల్లా వైద్య ఆరోగ్య శాఖ (DM&HO)',
      };
    }

    return {
      text: `**🏛️ Alluri Sitharama Raju (ASR) District - Mandals & Health Coverage:**

Aarogya Drishti coordinates oral oncology screening and referral routing across all **11 Mandals** under ITDA Paderu:

1. **Paderu** - District Headquarters, Area Hospital & Oncology Screening Hub
2. **Araku Valley** - Agency Healthcare Centre & Screening Unit
3. **Chintapalli** - Community Health Centre (CHC)
4. **Ananthagiri** - Primary Health Centre (PHC)
5. **Dumbriguda** - Primary Health Centre (PHC)
6. **Hukumpeta** - Primary Health Centre (PHC)
7. **G.Madugula** - Primary Health Centre (PHC)
8. **Pedabayalu** - Primary Health Centre (PHC)
9. **Munchingi Puttu** - Primary Health Centre (PHC)
10. **Koyyuru** - Primary Health Centre (PHC)
11. **G.K.Veedhi (Gudem Kotha Veedhi)** - Primary Health Centre (PHC)

All 11 Mandals are linked to centralized epidemiological monitoring, Mobile Screening Vans, and seamless electronic referral routing to Area Hospital Paderu and King George Hospital (KGH) Visakhapatnam.`,
      citation: 'ITDA Paderu & District Medical & Health Officer (DMHO) ASR District',
    };
  }

  // --------------------------------------------------------------------------
  // 6. SYMPTOMS & EARLY WARNING SIGNS
  // --------------------------------------------------------------------------
  if (
    q.includes('symptom') ||
    q.includes('sign') ||
    q.includes('early sign') ||
    q.includes('warning') ||
    q.includes('cancer symptom') ||
    q.includes('pain') ||
    q.includes('burning') ||
    q.includes('swelling') ||
    q.includes('lump') ||
    q.includes('lakshanalu')
  ) {
    if (isTe) {
      return {
        text: `**⚠️ నోటి క్యాన్సర్ ప్రారంభ లక్షణాలు & హెచ్చరిక గుర్తులు (Symptoms & Warning Signs):**

ఈ క్రింది లక్షణాలు కనిపిస్తే ఆలస్యం చేయకుండా వెంటనే డాక్టర్‌ను సంప్రదించాలి:

1. **14 రోజుల కంటే ఎక్కువ కాలం తగ్గని పుండు:** నోటిలో పుండు వచ్చి రెండు వారాలు దాటినా తగ్గకపోవడం ప్రధాన హెచ్చరిక గుర్తు.
2. **ఎర్రటి లేదా తెల్లటి మచ్చలు:** బుగ్గ లోపల, నాలుకపై లేదా అంగిలిపై ఎర్రటి మచ్చ (Erythroplakia) లేదా తెల్లటి మచ్చ (Leukoplakia) రావడం.
3. **నోరు సరిగా తెరవలేకపోవడం (Trismus):** గుట్కా లేదా వక్కపొడి వల్ల నోటి లోపలి చర్మం బిగుసుకుపోయి 3 వేళ్ళు కూడా నోట్లోకి వెళ్లకపోవడం (OSMF).
4. **కారం తిన్నప్పుడు తీవ్రమైన మంట:** మసాలా లేదా కారపు వస్తువులు తిన్నప్పుడు నోరు భరించలేనంతగా మండడం.
5. **మెడలో గడ్డలు లేదా వాపు:** దవడ కింద లేదా మెడ భాగంలో నొప్పిలేని గట్టి గడ్డలు కనిపించడం.
6. **నమిలేటప్పుడు లేదా మింగేటప్పుడు నొప్పి:** దంతాలు అకారణంగా వదులు కావడం లేదా మాట్లాడటం కష్టమవడం.`,
        citation: 'WHO & జాతీయ నోటి క్యాన్సర్ రిజిస్ట్రీ (NOCR) ప్రమాణాలు',
      };
    }

    return {
      text: `**⚠️ Early Warning Signs & Symptoms of Oral Cancer & OPMD:**

If you or a patient experience any of the following, clinical evaluation is urgently recommended:

1. **Persistent Non-Healing Ulcer (> 14 Days):** Any mouth sore or ulcer that does not heal within two weeks is the number one early warning sign of Oral Squamous Cell Carcinoma (OSCC).
2. **Erythroplakia (Fiery Red Patch):** A smooth or velvety red patch on the mucosal surface. Carries an 85%–90% premalignant/malignant potential.
3. **Leukoplakia (White Patch):** A persistent white plaque or keratinized patch that cannot be wiped off with gauze.
4. **Progressive Trismus (Restricted Mouth Opening):** Inability to insert 3 fingers vertically between the front teeth; hallmark of Oral Submucous Fibrosis (OSMF).
5. **Intense Burning Sensation:** Inability to tolerate mild spices, chilies, or warm food due to mucosal thinning.
6. **Painless Induration or Hard Neck Node:** Firm, fixed swelling under the jaw or in the cervical lymph nodes.
7. **Difficulty Swallowing or Tongue Immobility:** Pain radiating to the ear or restricted lateral tongue motion.`,
      citation: 'American Cancer Society (ACS) & NOCR India Clinical Red Flags',
    };
  }

  // --------------------------------------------------------------------------
  // 7. DEFAULT CONTEXTUAL CLINICAL FALLBACK
  // --------------------------------------------------------------------------
  if (isTe) {
    return {
      text: `**నమస్కారం! నేను దృష్టి ఏఐ (Drishti AI) క్లినికల్ మరియు ఆపరేషనల్ అసిస్టెంట్‌ను.**

మీ ప్రశ్నకు సమాధానం ఇవ్వడానికి నేను సిద్ధంగా ఉన్నాను:
• **నోటి పరీక్ష ఎక్కడ చేయించుకోవాలి?** దిగువన ఉన్న 📷 కెమెరా బటన్ నొక్కి ఇప్పుడే మీ నోటిని పరీక్షించుకోవచ్చు, లేదా మీ గ్రామ ఏఎన్‌ఎం, మండల పీహెచ్‌సీ, మరియు పాడేరు ఏరియా ఆసుపత్రికి వెళ్ళవచ్చు.
• **మందుల వివరాలు:** నోరు తెరవలేకపోవడం (OSMF), పుండ్లు, తెల్లటి/ఎర్రటి మచ్చలకు అవసరమైన లైకోపీన్, ట్రయామ్‌సినోలోన్ మరియు యాంటీఆక్సిడెంట్ చికిత్సల వివరాలు నేను చెప్పగలను.
• **పోర్టల్‌లో పనులు ఎలా చేయాలి?** రోగి నమోదు (+ Register Patient), ఏఐ స్క్రీనింగ్, టెలికన్సల్టేషన్ మరియు స్పెషలిస్ట్ రిఫరల్ ఎలా చేయాలో నన్ను అడగండి!

*మీకు అవసరమైన సమాచారాన్ని క్రింద అడగండి లేదా దిగువన ఉన్న సూచనలను క్లిక్ చేయండి.*`,
      citation: 'ఆరోగ్య దృష్టి క్లినికల్ సపోర్ట్ గేట్‌వే v3.2',
    };
  }

  return {
    text: isTe
      ? `ఈ ప్రశ్నకు సరైన సమాధానం ఇవ్వడానికి ప్రస్తుతం ఆఫ్‌లైన్ మార్గదర్శక సమాచారం సరిపోవడం లేదు. మీ ప్రశ్నను యాప్ పని విధానం గురించి మరింత వివరంగా అడగండి (ఉదా: రోగిని నమోదు చేయడం, ఫాలో-అప్, లేదా వీడియో కాల్ ప్రారంభించడం).`
      : `I don't have a matching offline answer for “${String(query).slice(0, 180)}”. Try asking about a specific app task—such as registering a patient, recording a screening, handling a follow-up, or starting a video consultation. For open-ended questions, the live AI connection must be enabled.`,
    citation: 'Offline workflow guidance',
  };
}

/**
 * Universal Drishti AI Chat Invocation:
 * 1. Checks Backend Proxy (/api/ai/chat)
 * 2. Falls back to comprehensive offline clinical intelligence engine
 */
export async function askDrishtiClinicalAssistant(
  prompt,
  { dashboardType = 'phc_dashboard', language = 'en', chatHistory = [], patientContext = null } = {}
) {
  let connectionIssue = 'Online AI is not configured on the backend.';
  if (!onlineClinicalAi) return {text:'Online AI is disabled. Request clinician review.',mode:'unavailable'};
  const conversationMessages = Array.isArray(chatHistory)
    ? chatHistory.filter((message) => message?.sender === 'user' || message?.sender === 'bot')
    : [];
  const firstUserIndex = conversationMessages.findIndex((message) => message.sender === 'user');
  const conversation = firstUserIndex === -1
    ? []
    : conversationMessages.slice(firstUserIndex);
  const history = conversation
    .slice(-6)
    .map((message) => ({
      role: message.sender === 'bot' ? 'model' : 'user',
      text: String(message.text || '').slice(0, 600),
    }));

  // 1. Try Backend Proxy (fast model first, generous 15s ceiling for cold starts/network)
  try {
    const proxyRes = navigator.onLine === false ? { networkOffline: true } : await apiRequest('/ai/chat', {
      method: 'POST',
      timeoutMs: 15000,
      body: { prompt, chatHistory: history, dashboardType, language, patientContext: patientContext?.id ? {id:patientContext.id} : null },
    });
    if (proxyRes.ok && proxyRes.data?.success && (proxyRes.data.answer || proxyRes.data.reply)) {
      return {
        text: proxyRes.data.answer || proxyRes.data.reply,
        citation: proxyRes.data.references?.length
          ? 'Retrieved references · '+proxyRes.data.references.map(r=>r.id+' ('+r.source+')').join(', ')
          : proxyRes.data.citation || 'Drishti AI · Online',
        mode: 'gemini',
      };
    }
    connectionIssue = proxyRes.data?.message ||
      (proxyRes.networkOffline
        ? 'The AI server could not be reached.'
        : `The AI server returned HTTP ${proxyRes.status}.`);
  } catch (error) {
    connectionIssue = `The AI server request failed: ${error.message}`;
  }

  if (!researchTools) return {text:'AI is unavailable. Request clinician review.',mode:'unavailable'};
  const isTreatmentQuestion =
    /\b(medicine|medication|tablet|dose|dosage|prescription|treatment|cure|osmf|leukoplakia|erythroplakia|candidiasis|ulcer|thrush)\b/i.test(prompt) ||
    /మందు|మందులు|ఔషధం|చికిత్స|పుండు|మంట/.test(prompt);
  const offlineResponse = isTreatmentQuestion
    ? {
        text: language === 'te'
          ? 'ఈ ఆరోగ్య ప్రశ్నకు వ్యక్తిగత వైద్య సలహా లేదా మందుల మోతాదు ఇవ్వలేను. రిజిస్టర్డ్ వైద్యుడు లేదా దంత వైద్యుడిని సంప్రదించండి. నోటిలో పుండు రెండు వారాలకు మించి ఉంటే త్వరగా ప్రత్యక్ష పరీక్ష చేయించండి.'
          : 'I can’t provide a diagnosis, prescription, or medicine dose while the live AI is unavailable. Please consult a registered medical or dental clinician. A mouth ulcer lasting more than two weeks should be examined in person promptly.',
        citation: 'General safety guidance · clinician assessment required',
      }
    : getOfflineClinicalChatResponse(prompt, dashboardType, language);
  return {
    ...offlineResponse,
    text: navigator.onLine === false ? offlineResponse.text : `${offlineResponse.text}\n\n**AI connection:** ${displayAiLabel(connectionIssue)} Please try again later.`,
    citation: `${offlineResponse.citation} · Offline workflow guidance`,
    mode: 'offline',
  };
}
