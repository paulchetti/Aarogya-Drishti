import React, { createContext, useContext, useState, useEffect } from 'react';

const LanguageContext = createContext();
const translatedNodeOriginals = new WeakMap();

// Shared phrase dictionary for visible text, labels, placeholders, and tooltips.
export const MASTER_TELUGU_DICTIONARY = {
  // Brand & Header
  'AAROGYA DRISHTI': 'ఆరోగ్య దృష్టి',
  'Arogya Drishti': 'ఆరోగ్య దృష్టి',
  'Aarogya Drishti': 'ఆరోగ్య దృష్టి',
  'EARLY CARE. BETTER TOMORROWS.': 'ముందస్తు సంరక్షణ • మెరుగైన రేపు.',
  'Early Care. Better Tomorrows.': 'ముందస్తు సంరక్షణ • మెరుగైన రేపు.',
  'CITIZEN CARE PORTAL': 'పౌర సంరక్షణ పోర్టల్',
  'Citizen Care Portal': 'పౌర సంరక్షణ పోర్టల్',
  'Citizen Portal': 'పౌర పోర్టల్',
  'PHC Dashboard': 'ప్రాథమిక ఆరోగ్య కేంద్రం (PHC) డాష్‌బోర్డ్',
  'Specialist Dashboard': 'స్పెషలిస్ట్ డాష్‌బోర్డ్',
  'District Administrator Dashboard': 'జిల్లా అడ్మినిస్ట్రేటర్ డాష్‌బోర్డ్',
  'System Administrator Dashboard': 'సిస్టమ్ అడ్మినిస్ట్రేటర్ డాష్‌బోర్డ్',
  'ANM Portal': 'ఏఎన్‌ఎం (ANM) పోర్టల్',
  'Doctor Portal': 'వైద్యుల పోర్టల్',
  'ITDA Paderu • Alluri Sitharama Raju District': 'ఐటీడీఏ పాడేరు • అల్లూరి సీతారామరాజు జిల్లా',
  'Online (ABDM Cloud)': 'ఆన్‌లైన్ (ABDM క్లౌడ్)',
  'Offline Mode (Edge Storage)': 'ఆఫ్‌లైన్ మోడ్ (ఎడ్జ్ స్టోరేజ్)',
  'Sync Queue: 0 Pending': 'సమకాలీకరణ క్యూ: 0 పెండింగ్',
  'Open Dashboard': 'డాష్‌బోర్డ్ తెరవండి',
  'Select Dashboard / Portal': 'డాష్‌బోర్డ్ / పోర్టల్ ఎంచుకోండి',
  'Quick Access': 'శీఘ్ర ప్రవేశం',
  'Menu': 'మెనూ',
  'Logout': 'లాగౌట్',
  'Log out of citizen portal': 'పౌర పోర్టల్ నుండి లాగౌట్ అవ్వండి',
  'Need help?': 'సహాయం కావాలా?',
  'Your information is protected': 'మీ సమాచారం భద్రంగా రక్షించబడింది',
  'Accessibility': 'యాక్సెసిబిలిటీ',
  'Text Size': 'అక్షరాల పరిమాణం',

  // Auth & Login
  'WELCOME BACK': 'తిరిగి స్వాగతం',
  'Good to see you again.': 'మిమ్మల్ని మళ్ళీ కలవడం ఆనందంగా ఉంది.',
  'Good to see': 'మిమ్మల్ని మళ్ళీ కలవడం',
  'you again.': 'ఆనందంగా ఉంది.',
  'Sign in to continue to your secure healthcare workspace.': 'మీ సురక్షిత ఆరోగ్య కార్యస్థలానికి లాగిన్ అవ్వండి.',
  'Email address': 'ఈమెయిల్ చిరునామా',
  'Enter your email': 'మీ ఈమెయిల్ నమోదు చేయండి',
  'Password': 'పాస్‌వర్డ్',
  'Enter your password': 'మీ పాస్‌వర్డ్ నమోదు చేయండి',
  'Show': 'చూపించు',
  'Hide': 'దాచు',
  'Forgot password?': 'పాస్‌వర్డ్ మర్చిపోయారా?',
  'Remember me': 'నన్ను గుర్తుంచుకో',
  'Remember me (7d session)': 'నన్ను గుర్తుంచుకో (7 రోజుల సెషన్)',
  'Log in securely': 'సురక్షితంగా లాగిన్ అవ్వండి',
  'Log in securely →': 'సురక్షితంగా లాగిన్ అవ్వండి →',
  'Designation': 'హోదా',
  'Select your designation': 'మీ హోదాను ఎంచుకోండి',
  'Username': 'వినియోగదారు పేరు',
  'Enter your assigned staff username': 'మీకు కేటాయించిన సిబ్బంది యూజర్‌నేమ్ నమోదు చేయండి',
  'Enter your assigned username or work email': 'మీకు కేటాయించిన యూజర్‌నేమ్ లేదా కార్యాలయ ఇమెయిల్ నమోదు చేయండి',
  'Use your full assigned username. Demo accounts are disabled.': 'మీకు కేటాయించిన పూర్తి యూజర్‌నేమ్ ఉపయోగించండి. డెమో ఖాతాలు నిలిపివేయబడ్డాయి.',
  'Open the latest staff sign-in page': 'తాజా సిబ్బంది లాగిన్ పేజీని తెరవండి',
  'Connecting to the staff server…': 'సిబ్బంది సర్వర్‌కు కనెక్ట్ అవుతోంది…',
  'Temporary password verified.': 'తాత్కాలిక పాస్‌వర్డ్ ధృవీకరించబడింది.',
  'Choose a private password of at least 16 characters to continue.': 'కొనసాగడానికి కనీసం 16 అక్షరాల కొత్త పాస్‌వర్డ్ ఎంచుకోండి.',
  'Sign-in is temporarily limited. Wait a minute and try again.': 'లాగిన్ తాత్కాలికంగా పరిమితం చేయబడింది. ఒక నిమిషం ఆగి మళ్లీ ప్రయత్నించండి.',
  'The staff server could not verify your login. Check your connection and try again.': 'సిబ్బంది సర్వర్ మీ లాగిన్‌ను ధృవీకరించలేకపోయింది. మీ కనెక్షన్‌ను తనిఖీ చేసి మళ్లీ ప్రయత్నించండి.',
  'Prefix:': 'ఉపసర్గ:',
  'Enter your unique departmental username': 'మీ ప్రత్యేక శాఖ వినియోగదారు పేరును నమోదు చేయండి',
  'Format:': 'నమూనా:',
  'Authentication Failed:': 'ప్రామాణీకరణ విఫలమైంది:',
  'SET PERSONAL': 'వ్యక్తిగత పాస్‌వర్డ్‌ను సెట్ చేయండి',
  'NEW PASSWORD': 'కొత్త పాస్‌వర్డ్',
  'Security Policy:': 'భద్రతా విధానం:',
  'Temporary Credential Verified:': 'తాత్కాలిక ఆధారాలు ధృవీకరించబడ్డాయి:',
  'Please choose a private password (min 6 chars) before entering': 'లోనికి వెళ్లే ముందు కనీసం 6 అక్షరాల వ్యక్తిగత పాస్‌వర్డ్‌ను ఎంచుకోండి',
  'New Personal Password': 'కొత్త వ్యక్తిగత పాస్‌వర్డ్',
  'Confirm Personal Password': 'వ్యక్తిగత పాస్‌వర్డ్‌ను నిర్ధారించండి',
  'Minimum 6 characters': 'కనీసం 6 అక్షరాలు',
  'Re-enter your new password': 'మీ కొత్త పాస్‌వర్డ్‌ను మళ్లీ నమోదు చేయండి',
  'Save Password & Enter Portal →': 'పాస్‌వర్డ్‌ను భద్రపరచి పోర్టల్‌లోకి వెళ్లండి →',
  '← Cancel & Return to Login': '← రద్దు చేసి లాగిన్‌కు తిరిగి వెళ్లండి',
  'PASSWORD': 'పాస్‌వర్డ్',
  'RECOVERY CODE': 'రికవరీ కోడ్',
  'Enter your departmental username or registered email address to generate a recovery verification code.':
    'రికవరీ ధృవీకరణ కోడ్ పొందడానికి మీ శాఖ వినియోగదారు పేరు లేదా నమోదిత ఇమెయిల్‌ను నమోదు చేయండి.',
  'Recovery Error:': 'రికవరీ లోపం:',
  'Departmental Username or Registered Email': 'శాఖ వినియోగదారు పేరు లేదా నమోదిత ఇమెయిల్',
  'e.g. phc.mo.paderu.sandeep or dr.sandeep.phc@gmail.com': 'ఉదా. phc.mo.paderu.sandeep లేదా dr.sandeep.phc@gmail.com',
  'In-App Recovery Verification:': 'యాప్‌లో రికవరీ ధృవీకరణ:',
  'Generates a server-signed 6-digit recovery code directly in the portal (no external email gateway required).':
    'పోర్టల్‌లోనే సర్వర్ ధృవీకరించిన 6 అంకెల రికవరీ కోడ్‌ను రూపొందిస్తుంది (బాహ్య ఇమెయిల్ అవసరం లేదు).',
  'Generate Recovery Code →': 'రికవరీ కోడ్ రూపొందించండి →',
  'In-App Verification Code Preview': 'యాప్‌లో ధృవీకరణ కోడ్ ముందుచూపు',
  'Fill Code': 'కోడ్ నింపండి',
  'Account:': 'ఖాతా:',
  '6-Digit Recovery Code:': '6 అంకెల రికవరీ కోడ్:',
  '6-Digit Recovery Code': '6 అంకెల రికవరీ కోడ్',
  'Enter 6-digit OTP': '6 అంకెల OTP నమోదు చేయండి',
  'Verify Recovery Code & Reset Password →': 'రికవరీ కోడ్‌ను ధృవీకరించి పాస్‌వర్డ్ రీసెట్ చేయండి →',
  '← Back to Employee Sign In': '← ఉద్యోగి లాగిన్‌కు తిరిగి వెళ్లండి',
  'Demo Credentials Guide ▼': 'డెమோ ఆధారాల మార్గదర్శిని ▼',
  'Hide Sample Credentials ▲': 'నమూనా ఆధారాలను దాచండి ▲',
  '🔑 Pre-Configured Departmental Accounts (SHA-256 Protected):': '🔑 ముందుగా అమర్చిన శాఖ ఖాతాలు (SHA-256 రక్షణ):',
  'Fill': 'నింపండి',
  'Confirm New Password': 'కొత్త పాస్‌వర్డ్‌ను నిర్ధారించండి',
  'Update Password': 'పాస్‌వర్డ్‌ను నవీకరించండి',
  'Cancel': 'రద్దు చేయండి',
  'Tip:': 'సూచన:',
  'Accounts created or reset by System Admin prompt personal password setup on first login.':
    'సిస్టమ్ అడ్మిన్ సృష్టించిన లేదా రీసెట్ చేసిన ఖాతాలు మొదటి లాగిన్‌లో వ్యక్తిగత పాస్‌వర్డ్‌ను సెట్ చేయాలి.',
  'New personal password must be at least 6 characters.': 'కొత్త వ్యక్తిగత పాస్‌వర్డ్ కనీసం 6 అక్షరాలు ఉండాలి.',
  'Passwords do not match. Please confirm carefully.': 'పాస్‌వర్డ్‌లు సరిపోలడం లేదు. దయచేసి సరిచూసుకోండి.',
  'New password and confirmation do not match.': 'కొత్త పాస్‌వర్డ్ మరియు నిర్ధారణ సరిపోలడం లేదు.',
  '⚡ Demo Citizen Login': '⚡ పౌర డెమో లాగిన్',
  '⚡ Demo Doctor Login': '⚡ వైద్యుల డెమో లాగిన్',
  'or continue with': 'లేదా వీటితో లాగిన్ అవ్వండి',
  'A HEALTHIER TOMORROW STARTS HERE': 'ఆరోగ్యవంతమైన రేపటి ప్రయాణం ఇక్కడే ప్రారంభం',
  'Hello, there!': 'నమస్కారం, హలో!',
  'Hello,': 'నమస్కారం,',
  'there!': 'హలో!',
  'New to Aarogya Drishti? Create an account to get started.': 'ఆరోగ్య దృష్టికి కొత్తవారా? ఖాతా సృష్టించండి.',
  'Citizen login': 'పౌర లాగిన్',
  'Employee login': 'సిబ్బంది లాగిన్',
  'Welcome back!': 'తిరిగి స్వాగతం!',
  'Welcome': 'స్వాగతం',
  'back!': 'తిరిగి!',
  'YOUR HEALTH, IN FOCUS': 'మీ ఆరోగ్యం, మా దృష్టి',
  'Sign in and stay connected to your care journey.': 'మీ ఆరోగ్య సంరక్షణ ప్రయాణంతో అనుసంధానమై ఉండండి.',
  'Compassionate care. Connected communities.': 'ఆత్మీయ సంరక్షణ • అనుసంధానిత గిరిజన సమాజాలు.',
  'CREATE YOUR ACCOUNT': 'మీ ఖాతాను సృష్టించండి',
  'Join our care community.': 'మా సంరక్షణ సంఘంలో చేరండి.',
  'Create a secure account to access your healthcare journey.': 'మీ ఆరోగ్య సంరక్షణ ప్రయాణాన్ని ప్రారంభించడానికి సురక్షితమైన ఖాతాను సృష్టించండి.',
  'Full name': 'పూర్తి పేరు',
  'Enter your full name': 'మీ పూర్తి పేరును నమోదు చేయండి',
  'Create password': 'పాస్‌వర్డ్ సృష్టించండి',
  'At least 8 characters': 'కనీసం 8 అక్షరాలు',
  'Create account': 'ఖాతా సృష్టించండి',
  'Create account →': 'ఖాతా సృష్టించండి →',
  'Already have an account?': 'ఇప్పటికే ఖాతా ఉందా?',
  'Log in': 'లాగిన్ అవ్వండి',
  "Don't have an account?": 'ఖాతా లేదా?',

  // Citizen Portal
  'Select an Aarogya Drishti citizen healthcare service:': 'ఆరోగ్య దృష్టి పౌర ఆరోగ్య సంరక్షణ సేవను ఎంచుకోండి:',
  'Patient Intake & Registration': 'రోగి నమోదు & ప్రవేశం',
  'Patient Intake &': 'రోగి నమోదు &',
  'Registration': 'ప్రవేశం (రిజిస్ట్రేషన్)',
  'ABHA Registration & Citizen Intake': 'ఆభా (ABHA) నమోదు & పౌర వివరాలు',
  'EHR History & Active Prescriptions': 'ఈహెచ్ఆర్ (EHR) చరిత్ర & మందుల చీటీలు',
  'EHR History &': 'ఈహెచ్ఆర్ చరిత్ర &',
  'Active Prescriptions': 'మందుల చీటీలు',
  'Health Records & Active Medications': 'ఆరోగ్య రికార్డులు & క్రియాశీల మందులు',
  'Scheduled Consultations': 'షెడ్యూల్ చేసిన సంప్రదింపులు',
  'Scheduled': 'షెడ్యూల్ చేసిన',
  'Consultations': 'సంప్రదింపులు',
  'Doctor Appointments & Booking': 'వైద్యుల అపాయింట్‌మెంట్లు & బుకింగ్',
  'Clinical Intake Questionnaire & Triage': 'క్లినికల్ ప్రశ్నాపత్రం & ట్రయాజ్',
  'Clinical Intake': 'క్లినికల్ ప్రవేశం',
  'Questionnaire & Triage': 'ప్రశ్నాపత్రం & ట్రయాజ్',
  'Pre-Consultation Symptom Assessment': 'సంప్రదింపుల పూర్వ లక్షణాల అంచనా',
  'Teleconsultation Suite': 'టెలికన్సల్టేషన్ విభాగం',
  'Encrypted WebRTC Telehealth': 'సురక్షిత వీడియో వైద్య సంప్రదింపులు',
  'AI Oral Screening': 'ఏఐ నోటి స్క్రీనింగ్',
  'AI Oral Health & Oral Cancer Screening': 'ఏఐ నోటి ఆరోగ్యం & నోటి క్యాన్సర్ స్క్రీనింగ్',
  'Back to Dashboard': 'డాష్‌బోర్డ్‌కు తిరిగి వెళ్ళండి',
  'Citizen Rahul': 'పౌరుడు రాహుల్',

  // Dashboard Common & Banners
  'Welcome Back,': 'నమస్కారం, స్వాగతం,',
  'Welcome Back': 'నమస్కారం, స్వాగతం',
  'Early Detection Saves Lives': 'ముందస్తు గుర్తింపు ప్రాణాలను కాపాడుతుంది',
  'Connecting Rural Communities to Specialist Care': 'గ్రామీణ ప్రజలను స్పెషలిస్ట్ వైద్యంతో అనుసంధానించడం',
  'Recent Admissions / Registrations': 'ఇటీవలి నమోదులు / రిజిస్ట్రేషన్లు',
  'Total Outbound Referrals': 'మొత్తం రెఫరల్స్ (బయటకు పంపినవి)',
  'Pending Follow-ups': 'పెండింగ్‌లో ఉన్న ఫాలో-అప్‌లు',
  'Completed Follow-ups': 'పూర్తయిన ఫాలో-అప్‌లు',
  'vs. last month': 'గత నెలతో పోలిస్తే',
  'vs. last week': 'గత వారంతో పోలిస్తే',
  'this month': 'ఈ నెలలో',
  'View All Admissions / Registrations': 'అన్ని నమోదులు చూడండి',
  'Patient ID': 'రోగి ఐడి',
  'Name': 'పేరు',
  'Age / Sex': 'వయస్సు / లింగం',
  'Village': 'గ్రామం',
  'Screening Date': 'స్క్రీనింగ్ తేదీ',
  'Status': 'స్థితి',
  'Normal': 'సాధారణం (Normal)',
  'Under Review': 'సమీక్షలో ఉంది (Review)',
  'Suspicious': 'అనుమానాస్పదం (Suspicious)',
  'Follow-up': 'ఫాలో-అప్ (Follow-up)',
  'Urgent': 'అత్యవసరం (Urgent)',

  // Sidebar Menu Items
  'Direct / Walk-in Registration': 'ప్రత్యక్ష రోగి నమోదు (వాక్-ఇన్)',
  'EHR Clinical Documentation': 'ఈహెచ్ఆర్ క్లినికల్ రికార్డులు',
  'Diagnostic & Triage Assessment': 'నోటి పరీక్ష & ఏఐ ట్రయాజ్ అంచనా',
  'Care Continuity Tracking': 'నిరంతర సంరక్షణ & ఫాలో-అప్',
  'Appointment Scheduling & Slot Management': 'అపాయింట్‌మెంట్లు & షెడ్యూలింగ్',
  'Facility Utilization & Clinical Reports': 'క్లినికల్ వినియోగం & నివేదికలు',
  'Virtual Consultation Queue': 'వీడియో టెలికన్సల్టేషన్ క్యూ',
  'Clinician Profile & Credentials': 'వైద్యుల ప్రొఫైల్ & వివరాలు',
  'Initiate Referral Request': 'రెఫరల్ అభ్యర్థన ప్రారంభించండి',
  'Quick Links': 'శీఘ్ర లింకులు',

  // Specialist Dashboard Items
  'Inbound Referral Triage Queue': 'ఇన్‌బౌండ్ రెఫరల్ ట్రయాజ్ క్యూ',
  'High-Acuity Priority Cases': 'అత్యవసర ప్రాధాన్యత కేసులు (హై-అక్యూటీ)',
  'Longitudinal EMR Records': 'దీర్ఘకాలిక ఈఎంఆర్ (EMR) రికార్డులు',
  'Clinical Encounter Notes': 'క్లినికల్ సంప్రదింపు నోట్స్',
  'Diagnostic Orders & Lab Workups': 'రోగనిర్ధారణ ఆదేశాలు & ల్యాబ్ వర్కప్స్',
  'Inter-Provider Clinical Feedback': 'వైద్యుల మధ్య క్లినికల్ ఫీడ్‌బ్యాక్',
  'Specialist Consultation Schedule': 'స్పెషలిస్ట్ సంప్రదింపుల షెడ్యూల్',
  'Diagnostic Summary Report': 'రోగనిర్ధారణ సారాంశ నివేదిక',
  'Telehealth Video Gateway': 'టెలిహెల్త్ వీడియో గేట్‌వే',
  'Specialist Directory & Availability Settings': 'స్పెషలిస్ట్ డైరెక్టరీ & లభ్యత సెట్టింగ్‌లు',
  'Specialist Referral Triage & Teleconsults': 'స్పెషలిస్ట్ రెఫరల్ ట్రయాజ్ & టెలికన్సల్ట్స్',
  'Weekly referrals triaged from 11 ITDA Paderu PHCs': '11 ఐటీడీఏ పాడేరు పీహెచ్‌సీల నుండి వచ్చిన వారపు రెఫరల్స్',
  'Monthly Inflow': 'నెలవారీ రాక',
  'Histopathological Case Distribution': 'హిస్టోపాథాలజీ కేసుల పంపిణీ',
  'Confirmed lesion stages from punch biopsy workups': 'పంచ్ బయాప్సీ ద్వారా నిర్ధారించబడిన లెసియన్ దశలు',

  // District Admin Dashboard Items
  'Jurisdictional Macro-Analytics & Surveillance Dashboard': 'అధికార పరిధి స్థూల-విశ్లేషణలు & నిఘా డాష్‌బోర్డ్',
  'Jurisdictional Macro-Analytics, Screening Quotas & Backlog Tracker': 'అధికార పరిధి స్థూల-విశ్లేషణలు, స్క్రీనింగ్ కోటాలు & బ్యాక్‌లాగ్ ట్రాకర్',
  'Mobile Van GPS Fleet Status': 'మొబైల్ వ్యాన్ జీపీఎస్ ఫ్లీట్ స్థితి',
  'District DMHO Administrative Options': 'జిల్లా డీఎంహెచ్‌ఓ పరిపాలనా ఆప్షన్స్',
  'Mandal-wise Screening Target vs Achievement': 'మండలాల వారీ స్క్రీనింగ్ లక్ష్యం vs సాధన',
  'Habit & Etiological Prevalence': 'అలవాట్లు & కారణాల ప్రాబల్యం',
  'Adda Poga (Reverse Smoking) Hotspots': 'అడ్డ పొగ (రివర్స్ స్మోకింగ్) ప్రభావిత ప్రాంతాలు',
  'Tribal Agency Population Coverage': 'గిరిజన ప్రాంత జనాభా కవరేజ్',

  // System Admin Dashboard Items
  'Identity and Access Management (IAM) & Provisioning Console': 'ఐడెంటిటీ అండ్ యాక్సెస్ మేనేజ్‌మెంట్ (IAM) & కేటాయింపు కన్సోల్',
  'Identity and Access Management (IAM) & System Audit Event Log': 'ఐడెంటిటీ & యాక్సెస్ మేనేజ్‌మెంట్ (IAM) & సిస్టమ్ ఆడిట్ ఈవెంట్ లాగ్',
  'System Admin Operations Console': 'సిస్టమ్ అడ్మిన్ ఆపరేషన్స్ కన్సోల్',
  'Edge-to-Cloud Sync Status': 'ఎడ్జ్-టు-క్లౌడ్ సమకాలీకరణ స్థితి',
  'ABHA RSA Cryptographic Health': 'ఆభా (ABHA) ఆర్‌ఎస్ఏ క్రిప్టోగ్రాఫిక్ భద్రత',
  'Zero-Trust Access Gateway': 'జీరో-ట్రస్ట్ యాక్సెస్ గేట్‌వే',
  'AI Multi-Model Inference Health': 'ఏఐ మల్టీ-మోడల్ ఇన్ఫరెన్స్ ఆరోగ్యం',

  // Screening & Clinical Terms
  'Select Oral Cavity Anatomical Site for Examination:': 'పరీక్ష కోసం నోటిలోని భాగాన్ని ఎంచుకోండి:',
  'Reported High-Risk Habit (NOCR / ACS):': 'రోగి నివేదించిన అధిక-ప్రమాదకర అలవాటు:',
  'Oral Symptoms Under Assessment:': 'పరిశీలనలో ఉన్న నోటి లక్షణాలు:',
  'Persistent Ulcer > 14 Days': '14 రోజులకు పైగా తగ్గని పుండు',
  'White or Red Mucosal Patch': 'తెలుపు లేదా ఎరుపు రంగు పాచ్',
  'Restricted Mouth Opening (Trismus)': 'నోరు తెరవడంలో ఇబ్బంది (ట్రిస్మస్)',
  'Burning Sensation with Spices': 'కారంతో మంట మండే అనుభూతి',
  'Local Pain or Unprovoked Bleeding': 'నోటి నొప్పి లేదా రక్తస్రావం',
  'Difficulty in Swallowing / Dysphagia': 'మింగడంలో ఇబ్బంది',
  'Buccal Mucosa (Cheek)': 'బుగ్గ లోపలి భాగం (బుక్కల్ మ్యూకోసా)',
  'Lateral Tongue': 'నాలుక పక్క భాగం',
  'Gingiva / Gums': 'చిగుళ్ళు (గమ్స్)',
  'Hard & Soft Palate': 'అంగిలి (గట్టి & మెత్తటి అంగిలి)',
  'Floor of Mouth': 'నాలుక కింద భాగం (ఫ్లోర్ ఆఫ్ మౌత్)',
  'Labial Mucosa / Lower Lip': 'పెదవి లోపలి భాగం / క్రింది పెదవి',
  'Tobacco Chewing (Gutkha/Khaini/Paan)': 'పొగాకు నమలడం (గుట్కా/ఖైనీ/పాన్)',
  'Areca Nut / Betel Quid without Tobacco (OSMF Etiology)': 'వక్క / తమలపాకులు (OSMF కారణం)',
  'Reverse Smoking (Adda Poga / Chutta - Tribal Agency)': 'రివర్స్ స్మోకింగ్ (అడ్డ పొగ / చుట్ట - గిరిజన ప్రాంతం)',
  'Bidi / Cigarette Smoking': 'బీడీ / సిగరెట్ తాగడం',
  'Alcohol + Tobacco (High Synergistic Risk)': 'మద్యం + పొగాకు (అత్యంత ప్రమాదకరం)',
  'Non-User / No Known Habits': 'ఏ అలవాట్లు లేని వ్యక్తి',
  'ALIGN LESION IN FOCUS': 'లెసియన్‌ను కెమెరా ఫోకస్‌లో ఉంచండి',
  'LIVE FEED': 'లైవ్ కెమెరా',
  'Start Camera': 'కెమెరా ప్రారంభించండి',
  'Capture Oral Photo': 'నోటి ఫోటో తీయండి',
  'Retake Photo': 'మళ్ళీ ఫోటో తీయండి',
  'Switch Camera': 'కెమెరా మార్చండి',
  'Upload Photo from Device': 'డివైజ్ నుండి ఫోటో అప్‌లోడ్ చేయండి',
  'Use Clinical Sample': 'క్లినికల్ నమూనాను ఉపయోగించండి',
  'Analyze Oral Lesion with AI →': 'ఏఐతో నోటి లెసియన్‌ను విశ్లేషించండి →',
  'Analyzing with AI...': 'ఏఐతో విశ్లేషిస్తోంది...',
  'Initiate Urgent Referral Request →': 'అత్యవసర రెఫరల్ అభ్యర్థన ప్రారంభించండి →',
  'Log Routine Follow-up': 'సాధారణ ఫాలో-అప్‌గా నమోదు చేయండి',
  'Print Clinical Summary': 'క్లినికల్ సారాంశాన్ని ముద్రించండి',
  '🎯 Load Demo Case (G. Madugula)': '🎯 డెమో కేస్ లోడ్ చేయండి (జి. మాడుగుల)',
  'Load Demo Case (G. Madugula)': 'డెమో కేస్ లోడ్ చేయండి (జి. మాడుగుల)',
  'Listen to Clinical Advice (Audio)': 'సలహాను తెలుగులో వినండి (ఆడియో)',
  'TRIAGE CLASSIFICATION': 'ట్రయాజ్ వర్గీకరణ',
  'CLINICAL IMPRESSION': 'క్లినికల్ నిర్ధారణ / అభిప్రాయం',
  'DIAGNOSTIC CONCORDANCE': 'రోగనిర్ధారణ కచ్చితత్వం (ఏఐ స్కోరు)',
  'Multimodal Visual Biomarkers': 'గుర్తించిన దృశ్య బయోమార్కర్లు',
  'Habit & Epidemiological Risk Correlation (NOCR)': 'అలవాట్లు మరియు మహమ్మారి శాస్త్ర ప్రమాదం (NOCR)',
  'Malignant Progression Assessment (ScienceDirect / ACS)': 'కేన్సర్‌గా మారే ప్రమాద అంచనా (సైన్స్‌డైరెక్ట్ / ACS)',
  'Recommended Clinical Action Plan': 'సిఫార్సు చేసిన వైద్య కార్యాచరణ ప్రణాళిక',
  'Differential Diagnoses Considered': 'పరిశీలించిన ఇతర రోగనిర్ధారణలు',
  'Camera Access Notice': 'కెమెరా యాక్సెస్ నోటీసు',
  'Clear Focus': 'స్పష్టమైన ఫోకస్',
  'Controlled': 'నియంత్రిత కాంతి',
  'Optimal': 'అనుకూలమైన కాంతి',
  'Low Light': 'తక్కువ కాంతి',

  // AI Assistant (Source Image 2 Mascot)
  'Drishti AI Copilot': 'దృష్టి ఏఐ అసిస్టెంట్',
  'Drishti AI Assistant': 'దృష్టి ఏఐ అసిస్టెంట్',
  'Ask Drishti AI clinical copilot...': 'దృష్టి ఏఐ క్లినికల్ అసిస్టెంట్‌ను అడగండి...',
  'Ask Drishti AI assistant...': 'దృష్టి ఏఐ క్లినికల్ అసిస్టెంట్‌ను అడగండి...',
  'Ask Drishti AI...': 'దృష్టి ఏఐని అడగండి...',
  'Send': 'పంపండి',
  'Offline Ready': 'ఆఫ్‌లైన్ సిద్ధంగా ఉంది',
  'AI Engine: Online analysis': 'ఏఐ ఇంజిన్: ఆన్‌లైన్ విశ్లేషణ',
  'How can I assist you today?': 'ఈరోజు నేను మీకు ఎలా సహాయపడగలను?',
  'Just now': 'ఇప్పుడే',
  'Online': 'ఆన్‌లైన్',
  'Active': 'యాక్టివ్',
  'Options': 'ఎంపికలు',
  // Specialist Additional Dictionary
  'Incoming PHC Referrals': 'వచ్చిన పీహెచ్‌సీ రిఫరల్స్',
  'Teleconsultations Scheduled': 'షెడ్యూల్ చేసిన టెలికన్సల్టేషన్లు',
  'Biopsy Recommendations Pending': 'పెండింగ్‌లో ఉన్న బయాప్సీ సిఫార్సులు',
  'Confirmed Case Closures': 'ధృవీకరించబడిన కేసు పరిష్కారాలు',
  'Inbound Referral Triage Queue (High-Acuity Cases)': 'వచ్చిన రిఫరల్ ట్రయాజ్ క్యూ (తీవ్రమైన అత్యవసర కేసులు)',
  'Triaged high-acuity priority cases awaiting oncological diagnosis, lab workups & clinical encounter notes': 'ఆంకాలజీ నిర్ధారణ, ల్యాబ్ వర్కప్స్ & క్లినికల్ నోట్స్ కోసం వేచి ఉన్న ప్రాధాన్యత కేసులు',
  'View Longitudinal EMR Records': 'నిరంతర ఈఎంఆర్ రికార్డులు చూడండి',
  'Ref ID': 'రిఫరల్ ఐడీ',
  'Patient Name': 'రోగి పేరు',
  'Referring PHC': 'రిఫర్ చేసిన పీహెచ్‌సీ',
  'Suspected Lesion': 'అనుమానిత గాయం / లెసియన్',
  'AI Confidence': 'ఏఐ కచ్చితత్వం',
  'Triage Status': 'ట్రయాజ్ స్థితి',
  'Specialist Action': 'స్పెషలిస్ట్ చర్య',
  'Urgent Review': 'అత్యవసర సమీక్ష',
  'Biopsy Scheduled': 'బయాప్సీ షెడ్యూల్ చేయబడింది',
  'Tele-Consult Set': 'టెలికన్సల్ట్ నిర్ణయించబడింది',
  'Pending Review': 'సమీక్ష పెండింగ్‌లో ఉంది',
  'High Suspicion': 'అధిక అనుమానం',
  'Malignancy Alert': 'క్యాన్సర్ ప్రమాద హెచ్చరిక',
  'Moderate Risk': 'మధ్యస్థ ప్రమాదం',
  'Pre-Cancerous': 'క్యాన్సర్ పూర్వ దశ',
  'Tertiary Review Saves Lives': 'స్పెషలిస్ట్ సమీక్ష ప్రాణాలను కాపాడుతుంది',
  'Connecting Tribal PHCs to Advanced Oncology Care': 'గిరిజన పీహెచ్‌సీలను ఆధునిక ఆంకాలజీ సంరక్షణతో అనుసంధానించడం',
  'Specialist Clinical Options': 'స్పెషలిస్ట్ క్లినికల్ ఆప్షన్స్',
  'Specialist Dashboard • Area Hospital Paderu Tele-Review Center': 'స్పెషలిస్ట్ డాష్‌బోర్డ్ • ఏరియా ఆసుపత్రి పాడేరు టెలి-రివ్యూ కేంద్రం',
  'Specialist Dashboard • Head of Oral Oncology & Tertiary Review': 'స్పెషలిస్ట్ డాష్‌బోర్డ్ • ఓరల్ ఆంకాలజీ విభాగం & టెర్షియరీ రివ్యూ',
  'Dr. Ananya Varma, MD': 'డాక్టర్ అనన్య వర్మ, MD',
  'Teleconsultation Reviews': 'టెలికన్సల్టేషన్ సమీక్షలు',
  'Confirmed High-Risk Interventions': 'ధృవీకరించబడిన హై-రిస్క్ జోక్యాలు',
  'Lesion Staging & Histopathology Distribution': 'లెసియన్ దశలు & హిస్టోపాథాలజీ పంపిణీ',
  'Current active referred cohort breakdown': 'ప్రస్తుతం రిఫర్ చేయబడిన కేసుల విభజన',
  'Cases': 'కేసులు',
  'Stage I Leukoplakia (41%)': 'స్టేజ్ I ల్యూకోప్లాకియా (41%)',
  'Stage II Erythroplakia (28%)': 'స్టేజ్ II ఎరిత్రోప్లాకియా (28%)',
  'OSMF Grade II/III (19%)': 'ఓఎస్ఎంఎఫ్ గ్రేడ్ II/III (19%)',
  'Malignant SCC (12%)': 'మాలిగ్నెంట్ ఎస్‌సీసీ (12%)',
  'Review': 'సమీక్షించండి',
  '3-Way Video': '3-వే వీడియో',

  // District Admin Additional Dictionary
  'Total District Screenings': 'మొత్తం జిల్లా స్క్రీనింగ్‌లు',
  'Active Outbound Referrals': 'క్రియాశీల రిఫరల్స్',
  'High-Risk Habit Screening Rate': 'హై-రిస్క్ అలవాట్ల స్క్రీనింగ్ రేటు',
  'Care Continuity Adherence': 'నిరంతర సంరక్షణ అనుసరణ',
  'District Epidemiological Heatmap': 'జిల్లా ఎపిడెమియోలాజికల్ హీట్‌మ్యాప్',
  'Mandal-Wise Screening Penetration': 'మండలాల వారీగా స్క్రీనింగ్ వివరాలు',
  'Mobile Screening Van Fleet Deployment': 'మొబైల్ స్క్రీనింగ్ వ్యాన్ డిప్లాయ్‌మెంట్',
  'Tertiary Referral Transit Monitoring': 'టెర్షియరీ రిఫరల్ ట్రాన్సిట్ పర్యవేక్షణ',
  'ASHA & ANM Incentive & Screening Tracker': 'ఆశా & ఏఎన్‌ఎం ప్రోత్సాహకాలు & ట్రాకర్',
  'Health Ministry & ABDM Compliance Reports': 'ఆరోగ్య మంత్రిత్వ శాఖ & ABDM నివేదికలు',
  'District Epidemiological Oral Cancer Surveillance': 'జిల్లా నోటి క్యాన్సర్ ఎపిడెమియోలాజికల్ నిఘా',
  'Real-time cluster tracking across 11 Mandals in ITDA Paderu': 'ఐటీడీఏ పాడేరులోని 11 మండలాల రియల్-టైమ్ క్లస్టర్ ట్రాకింగ్',
  'Camp Complete': 'క్యాంప్ పూర్తయింది',
  'Van #01 Active': 'వ్యాన్ #01 తిరుగుతోంది',
  'Van #02 En Route': 'వ్యాన్ #02 ప్రయాణంలో ఉంది',
  'Scheduled Next': 'తదుపరి షెడ్యూల్ చేయబడింది',
  'District Administrator Dashboard • DMHO ITDA Paderu': 'జిల్లా అడ్మినిస్ట్రేటర్ డాష్‌బోర్డ్ • డీఎంహెచ్‌ఓ ఐటీడీఏ పాడేరు',
  'Dr. K. Venkateswara Rao, MBBS, MD': 'డాక్టర్ కె. వెంకటేశ్వరరావు, MBBS, MD',
  'District Medical & Health Officer (DMHO) • Tribal Agency Health Command': 'జిల్లా వైద్య & ఆరోగ్య అధికారి (DMHO) • గిరిజన ప్రాంత ఆరోగ్య కమాండ్',
  'Mandal Name': 'మండలం పేరు',
  'Catchment PHC': 'ప్రాథమిక ఆరోగ్య కేంద్రం',
  'Medical In-Charge': 'ఇన్-ఛార్జ్ వైద్యుడు',
  'Citizens Screened': 'స్క్రీనింగ్ చేసిన పౌరులు',
  'Target': 'లక్ష్యం',
  'Coverage %': 'కవరేజ్ %',
  'High-Risk Alert Lesions': 'హై-రిస్క్ అలర్ట్ గాయాలు',
  'Outbound Referrals': 'స్పెషలిస్ట్ రిఫరల్స్',
  'Mobile Van Status': 'మొబైల్ వ్యాన్ స్థితి',

  // System Admin Additional Dictionary
  'Active Authenticated Clinicians': 'క్రియాశీల వైద్యులు & సిబ్బంది',
  'Edge Cache Offline Batches': 'ఆఫ్‌లైన్ ఎడ్జ్ సింక్ బ్యాచ్‌లు',
  'AI Model Inferences Today': 'నేటి AI మోడల్ విశ్లేషణలు',
  'Security Compliance Index': 'భద్రతా సమ్మతి సూచిక',
  'FHIR & ABDM Milestones API Health': 'FHIR & ABDM API ఆరోగ్య పర్యవేక్షణ',
  'Edge Node & Offline Sync Mesh': 'ఎడ్జ్ నోడ్ & ఆఫ్‌లైన్ సింక్ మెష్',
  'RBAC & IAM Identity Governance': 'RBAC & IAM గుర్తింపు పాలన',
  'AI Pipeline Latency & Model Drift': 'AI పైప్‌లైన్ లేటెన్సీ & డ్రిఫ్ట్',
  'End-to-End Encryption Key Rotation': 'ఎన్‌క్రిప్షన్ కీ రొటేషన్',
  'Database Sharding & Backup Snapshots': 'డేటాబేస్ షార్డింగ్ & బ్యాకప్ స్నాప్‌షాట్లు',
  'Server Telemetry & System Diagnostics': 'సర్వర్ టెలిమెట్రీ & సిస్టమ్ డయాగ్నోస్టిక్స్',
  'System Administrator Dashboard • ITDA Cyber Ops & AI Infrastructure': 'సిస్టమ్ అడ్మినిస్ట్రేటర్ డాష్‌బోర్డ్ • ఐటీడీఏ సైబర్ ఆప్స్ & AI మౌలిక సదుపాయాలు',
  'S. Ramakrishna, M.Tech': 'ఎస్. రామకృష్ణ, ఎం.టెక్',
  'Lead Systems Architect • Cyber Security, Cloud Infrastructure & ABDM Hub': 'ప్రధాన సిస్టమ్స్ ఆర్కిటెక్ట్ • సైబర్ భద్రత, క్లౌడ్ & ABDM హబ్',
  'Audit ID': 'ఆడిట్ ఐడీ',
  'Timestamp': 'సమయం',
  'Clinician / Actor': 'వైద్యుడు / వినియోగదారు',
  'Clinical Role': 'పాత్ర',
  'Access Event': 'యాక్సెస్ ఈవెంట్',
  'Target Resource': 'లక్ష్య వనరు',
  'Network IP / Facility': 'నెట్‌వర్క్ ఐపీ / కేంద్రం',
  'Security Verification': 'భద్రతా ధృవీకరణ',
  'VERIFIED': 'ధృవీకరించబడింది',
  'SYNCED': 'సమకాలీకరించబడింది',

  // ANM Portal Additional Dictionary
  'ANM & VILLAGE HEALTH WORKER PORTAL': 'ఏఎన్‌ఎం & గ్రామ ఆరోగ్య కార్యకర్త పోర్టల్',
  'ANM Field Worker | Paderu': 'ఏఎన్‌ఎం ఫీల్డ్ వర్కర్ | పాడేరు',
  'ANM Lakshmi Devi': 'ఏఎన్‌ఎం లక్ష్మీ దేవి',
  'Select an Aarogya Drishti frontline village health service:': 'ఆరోగ్య దృష్టి గ్రామ ఆరోగ్య సేవను ఎంచుకోండి:',
  'Catchment Population': 'కేటాయించిన జనాభా',
  'Registered Citizens (81.7%)': 'నమోదైన పౌరులు (81.7%)',
  '5 Alerts': '5 హెచ్చరికలు',
  '52 Cases': '52 కేసులు',
  'Resolved This Quarter': 'ఈ త్రైమాసికంలో పరిష్కరించబడినవి',
  'Patient Enrollment & Demographics Intake': 'రోగి నమోదు & వివరాల నమోదు',
  'Citizen Intake & ABHA Generation': 'పౌరుల వివరాలు & ఆభా ఐడీ సృష్టి',
  'Patient Directory & Longitudinal Search': 'గ్రామ రోగుల డైరెక్టరీ & శోధన',
  'Roster of 3,940 Village Citizens': '3,940 మంది గ్రామ పౌరుల జాబితా',
  'Assigned Catchment Population': 'కేటాయించిన జనాభా వివరాలు',
  '5 Wards, Demographics & ASHA Links': '5 వార్డులు, జనాభా & ఆశా లింకులు',
  'Visit & Screening Daily Schedule': 'గ్రామ పర్యటన & స్క్రీనింగ్ రోజువారీ షెడ్యూల్',
  'VHND, NCD Itinerary & Camps': 'గ్రామ ఆరోగ్య పోషకాహార దినం & క్యాంపులు',
  'Pending Follow-ups & Overdue Alerts': 'పెండింగ్ ఫాలో-అప్‌లు & ఫీల్డ్ అలర్ట్‌లు',
  'Vitals Rechecks, ANC & Vaccines Due': 'రక్తపోటు, గర్భిణుల & టీకాల తనిఖీ',
  'Resolved Cases & Treatment Outcomes': 'పరిష్కరించబడిన కేసులు & చికిత్స ఫలితాలు',
  'Cured Infections & Stabilized NCDs': 'నయమైన ఇన్ఫెక్షన్లు & నియంత్రిత వ్యాధులు',
  'Epidemiological Morbidity Trends': 'వ్యాధి పోకడలు & సర్వైలెన్స్',
  'Surveillance Curves & Outbreak Rates': 'వ్యాధి వ్యాప్తి గ్రాఫ్‌లు & హెచ్చరికలు',
  'Field Analytics & Progress Reports': 'ఫీల్డ్ హెల్త్ అనలిటిక్స్ & పురోగతి నివేదికలు',
  'Monthly MPR, KPIs & CSV Export': 'నెలవారీ MPR నివేదిక, లక్ష్యాలు & ఎగుమతి',
  '← Back to ANM Portal': '← ఏఎన్‌ఎం పోర్టల్‌కు తిరిగి వెళ్ళండి',
  '● Active Session • Sub-Centre Paderu': '● యాక్టివ్ సెషన్ • సబ్-సెంటర్ పాడేరు',

};

// Fast lookup helper
export function getTeluguTranslation(englishText) {
  if (!englishText || typeof englishText !== 'string') return englishText;
  const trimmed = englishText.trim();
  if (MASTER_TELUGU_DICTIONARY[trimmed]) {
    return MASTER_TELUGU_DICTIONARY[trimmed];
  }
  // Try case-insensitive lookup
  const lower = trimmed.toLowerCase();
  for (const [key, val] of Object.entries(MASTER_TELUGU_DICTIONARY)) {
    if (key.toLowerCase() === lower) {
      return val;
    }
  }
  return englishText;
}

export function LanguageProvider({ children }) {
  const [language, setLanguage] = useState(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('aarogya_language');
      if (saved === 'te' || saved === 'en') return saved;
    }
    return 'te'; // Default to Telugu so every user gets seamless vernacular experience!
  });

  const [isOffline, setIsOffline] = useState(
    typeof navigator !== 'undefined' ? !navigator.onLine : false
  );
  const [fontSize, setFontSize] = useState('normal');

  useEffect(() => {
    if (typeof window !== 'undefined') {
      localStorage.setItem('aarogya_language', language);
    }
  }, [language]);

  useEffect(() => {
    const handleOnline = () => setIsOffline(false);
    const handleOffline = () => setIsOffline(true);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  const toggleLanguage = () => {
    setLanguage((prev) => (prev === 'en' ? 'te' : 'en'));
  };

  // The universal translation function
  const t = (keyOrText, fallback = '') => {
    if (language === 'te') {
      if (MASTER_TELUGU_DICTIONARY[keyOrText]) {
        return MASTER_TELUGU_DICTIONARY[keyOrText];
      }
      const match = getTeluguTranslation(keyOrText);
      if (match !== keyOrText) return match;
    }
    return fallback || keyOrText;
  };

  // Text to Speech in Telugu/English
  const speakText = (text) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    try {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = language === 'te' ? 'te-IN' : 'en-IN';
      utterance.rate = 0.9;
      window.speechSynthesis.speak(utterance);
    } catch (e) {
      console.warn('Speech synthesis unavailable:', e);
    }
  };

  // UNIVERSAL DOM TRANSLATION ENGINE
  // Translates recognized dictionary phrases in visible text nodes and input labels.
  useEffect(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;

    let isTranslating = false;

    // Sort dictionary keys by descending length so full sentences match first
    const sortedDictionaryKeys = Object.keys(MASTER_TELUGU_DICTIONARY).sort(
      (a, b) => b.length - a.length
    );

    const translateNode = (node) => {
      if (!node) return;

      if (node.nodeType === Node.TEXT_NODE) {
        const raw = node.nodeValue;
        if (!raw || !raw.trim()) return;
        const trimmed = raw.trim();
        const previous = translatedNodeOriginals.get(node);

        if (language === 'te') {
          if (previous?.translated === raw) return;
          // Direct phrase check
          if (MASTER_TELUGU_DICTIONARY[trimmed]) {
            const translated = raw.replace(trimmed, MASTER_TELUGU_DICTIONARY[trimmed]);
            translatedNodeOriginals.set(node, { original: raw, translated });
            node.nodeValue = translated;
            return;
          }

          // Substring sentence replacement
          let replaced = raw;
          let changed = false;
          for (const phrase of sortedDictionaryKeys) {
            if (replaced.includes(phrase)) {
              replaced = replaced.replaceAll(phrase, MASTER_TELUGU_DICTIONARY[phrase]);
              changed = true;
            }
          }
          if (changed) {
            translatedNodeOriginals.set(node, { original: raw, translated: replaced });
            node.nodeValue = replaced;
          } else {
            translatedNodeOriginals.set(node, { original: raw, translated: raw });
          }
        } else if (language === 'en') {
          if (previous?.translated === raw && previous.original !== raw) {
            node.nodeValue = previous.original;
          }
          translatedNodeOriginals.delete(node);
        }
      } else if (node.nodeType === Node.ELEMENT_NODE) {
        // Skip scripts, styles, pre, code
        if (['SCRIPT', 'STYLE', 'CODE', 'PRE', 'NOSCRIPT'].includes(node.tagName)) return;

        // Input Placeholders
        if (node.placeholder) {
          const pTrim = node.placeholder.trim();
          if (language === 'te') {
            const te = getTeluguTranslation(pTrim);
            if (te && te !== pTrim) {
              if (!node.dataset.origPlaceholder) {
                node.dataset.origPlaceholder = node.placeholder;
              }
              node.placeholder = te;
            }
          } else if (node.dataset.origPlaceholder) {
            node.placeholder = node.dataset.origPlaceholder;
          }
        }

        // Title tooltips
        if (node.title) {
          const tTrim = node.title.trim();
          if (language === 'te') {
            const te = getTeluguTranslation(tTrim);
            if (te && te !== tTrim) {
              if (!node.dataset.origTitle) {
                node.dataset.origTitle = node.title;
              }
              node.title = te;
            }
          } else if (node.dataset.origTitle) {
            node.title = node.dataset.origTitle;
          }
        }

        // Traverse children
        node.childNodes.forEach(translateNode);
      }
    };

    // Perform translation on entire document body
    translateNode(document.body);

    // Live MutationObserver for dynamically injected modals, cards, tabs, and tables
    const observer = new MutationObserver((mutations) => {
      if (isTranslating) return;
      isTranslating = true;
      try {
        for (const mutation of mutations) {
          if (mutation.type === 'childList') {
            mutation.addedNodes.forEach(translateNode);
          } else if (mutation.type === 'characterData') {
            translateNode(mutation.target);
          }
        }
      } finally {
        isTranslating = false;
      }
    });

    observer.observe(document.body, {
      childList: true,
      characterData: true,
      subtree: true,
    });

    return () => {
      observer.disconnect();
    };
  }, [language]);

  return (
    <LanguageContext.Provider
      value={{
        language,
        setLanguage,
        toggleLanguage,
        t,
        isOffline,
        fontSize,
        setFontSize,
        speakText,
      }}
    >
      <div className={`app-root-lang app-font-${fontSize}`}>{children}</div>
    </LanguageContext.Provider>
  );
}

export function useLanguage() {
  const context = useContext(LanguageContext);
  if (!context) {
    return {
      language: 'te',
      setLanguage: () => {},
      toggleLanguage: () => {},
      t: (key, fallback = '') => getTeluguTranslation(key) || fallback || key,
      isOffline: false,
      fontSize: 'normal',
      setFontSize: () => {},
      speakText: () => {},
    };
  }
  return context;
}
