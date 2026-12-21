// Each example trains a local character trigram language profile. Replies stay
// within the selected workflow topic. No patient records or chat history needed.
export const topics = [
  {
    en: 'Take a photo', te: 'ఫోటో తీయడం',
    examples: ['photo camera picture image capture upload', 'screening steps', 'oral screening', 'ఫోటో కెమెరా చిత్రం', 'పరీక్ష ఎలా'],
    answer: 'Open oral screening. Get consent, then take a clear close-up in even light. Keep the phone steady and review the image before running the on-device check.',
    telugu: 'నోటి పరీక్ష తెరవండి. అనుమతి తీసుకొని, తగిన వెలుతురులో ఫోన్ కదలకుండా దగ్గరగా ఫోటో తీయండి. ఫోటో స్పష్టంగా ఉందో చూసి పరికరంలో పరీక్షించండి.',
  },
  {
    en: 'Understand a report', te: 'నివేదిక అర్థం',
    examples: ['report result meaning findings draft normal indeterminate', 'explain results', 'review assessment', 'నివేదిక ఫలితం అర్థం'],
    answer: 'Check the photo quality and reported symptoms separately. A draft or indeterminate result needs clinician review. Even a clear photo cannot rule out disease.',
    telugu: 'ఫోటో నాణ్యత, లక్షణాలు వేర్వేరుగా చూడండి. ప్రాథమిక నివేదికను వైద్యునికి చూపించండి. స్పష్టమైన ఫోటోతో కూడా వ్యాధి లేదని నిర్ధారించలేం.',
  },
  {
    en: 'Fix a blurry image', te: 'మసకగా ఉన్న ఫోటో',
    examples: ['blurry blur glare dark quality poor inadequate focus retake', 'too dark', 'low detail', 'మసక వెలుతురు చీకటి'],
    answer: 'Clean the lens. Use steady, even lighting and avoid reflections. Tap to focus and retake. If the view stays unclear, request an in-person review.',
    telugu: 'కెమెరా లెన్స్ శుభ్రం చేయండి. సరైన వెలుతురులో ఫోకస్ చేసి మళ్లీ తీయండి. స్పష్టంగా లేకపోతే వైద్యునికి చూపించండి.',
  },
  {
    en: 'Work offline', te: 'ఆఫ్‌లైన్ సహాయం',
    examples: ['offline network internet connection login signal', 'no wifi', 'no internet', 'ఆఫ్‌లైన్ నెట్‌వర్క్ లాగిన్ ఇంటర్నెట్'],
    answer: 'Use the offline workspace on a prepared device. Keep site data on this browser. Account sign-in and remote consultations require a connection.',
    telugu: 'ముందుగా సిద్ధం చేసిన పరికరంలో ఆఫ్‌లైన్ విభాగం వాడండి. బ్రౌజర్ డేటా తొలగించవద్దు. ఖాతా లాగిన్, దూరవైద్య సేవలకు ఇంటర్నెట్ అవసరం.',
  },
  {
    en: 'Save a PDF', te: 'PDF దాచడం',
    examples: ['save print pdf download export', 'ముద్రణ ప్రింట్ సేవ్'],
    answer: 'Open the report and select Print / Save as PDF. Use an approved private device. A saved file can remain accessible after you close the page.',
    telugu: 'నివేదిక తెరిచి Print / Save as PDF ఎంచుకోండి. అనుమతించిన వ్యక్తిగత పరికరంలోనే దాచండి. పేజీ మూసినా ఫైల్ ఉండవచ్చు.',
  },
  {
    en: 'What is OPMD?', te: 'OPMD అంటే ఏమిటి?',
    examples: ['opmd', 'potentially malignant disorder', 'ఓపీఎండీ'],
    answer: 'OPMD means oral potentially malignant disorder. A screening label cannot confirm an OPMD or cancer. Ask a clinician to examine the area.',
    telugu: 'OPMD అంటే నోటిలో క్యాన్సర్‌గా మారే అవకాశం ఉన్న పరిస్థితి. ఫోటో ఆధారంగా నిర్ధారించలేం. వైద్యునితో పరీక్ష చేయించండి.',
  },
];

function trigrams(text) {
  const words = text.normalize('NFC').toLowerCase().match(/[\p{L}\p{M}]+/gu) || [];
  return new Set(words.flatMap(word => {
    if (word.length < 3 || /^(what|does|the|how|can|you|for|and|this|please|with)$/.test(word)) return [];
    return Array.from({length:word.length}, (_,i) => ('^'+word+'$').slice(i,i+3));
  }));
}

const profiles = topics.map(topic => [topic.en, topic.te, ...topic.examples].map(trigrams));

export function guideAnswer(question, language) {
  const te = language === 'te';
  const value = question.trim().slice(0,400);
  const unknown = te ? 'ఈ ప్రశ్నకు ఇక్కడ సమాధానం లేదు. ఆరోగ్య సమస్యలకు వైద్యుని సంప్రదించండి. అత్యవసరమైతే వెంటనే స్థానిక అత్యవసర సహాయం పొందండి.'
    : 'I can only explain screening steps and terms. For personal medical questions, contact a clinician. For emergencies, seek immediate local emergency help.';
  if (/dose|prescri|medicine|medication|treat|diagnos|pain|bleed|breath|swallow|emergenc|cancer|ulcer|మందు|నొప్పి|రక్తం|శ్వాస|క్యాన్సర్/i.test(value)) return unknown;
  const query = trigrams(value);
  if (!query.size) return unknown;
  const matches = profiles.map((examples, i) => ({
    topic:topics[i],
    score:Math.max(...examples.map(grams => {
      const common = [...query].filter(g => grams.has(g)).length;
      return common / Math.sqrt(query.size * (grams.size || 1));
    })),
  })).sort((a,b) => b.score-a.score);
  if (matches[0].score < 0.34 || matches[0].score - matches[1].score < 0.035) return unknown;
  return te ? matches[0].topic.telugu : matches[0].topic.answer;
}
