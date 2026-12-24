// Search vocabulary, never risk factors or clinical labels. Keep input unchanged.
const concepts = [
  ['QA01', /reverse smok|chutta|chut(t)?a|చుట్ట/],
  ['QA02', /gut[tk]h?a|khaini|smokeless tobacco|chew\w* tobacco|గుట్క|ఖైన|నమిలే పొగాకు/],
  ['QA03', /areca|betel|supari|paan|వక్క|తాంబూల|పాన్/],
  ['QA04', /ulcer|mouth sore|non.healing|pundu|పుండ|పుం[డట]|పుళ్/],
  ['QA05', /(?:red|white) (?:patch|spot|area|mark)|leukoplakia|erythroplakia|మచ్చ|తెల్లటి పొర/],
  ['QA06', /trismus|osmf|jaw stiff|open\w* (?:my |the )?mouth|నోరు తెర|దవడ బిగ/],
  ['QA07', /biops|బయాప్స|బయోప్స/],
  ['QA08', /(?:biops.*prepar|prepar.*biops|before (?:a |my )?biops)|బయా[పో].*(?:సిద్ధ|ముందు)/],
  ['QA09', /neck (?:lump|mass|swelling)|(?:bump|lump|swelling).*neck|మెడ.*(?:గడ్డ|వాపు)/],
  ['QA10', /swallow|dysphagia|మింగ|minga/],
  ['QA11', /quit|cessation|stop (?:smoking|tobacco)|మానేయ|మానాల|మానడం/],
  ['QA12', /follow[ -]?up|after treatment.*(?:check|return|visit)|చికిత్స.*(?:మళ్లీ|మళ్ళీ|తదుపరి)/],
  ['QA13', /oral screening|visual (?:screen|exam)|నోటి.*(?:పరీక్ష|స్క్రీనింగ్)/],
  ['QA14', /photograph|\bphoto\b|picture|camera|ఫోటో|బొమ్మ/],
  ['QA15', /alcohol|heavy drink|మద్యం|మందు తాగ/],
  ['QA16', /numb|loss of (?:feeling|sensation)|tingling|తిమ్మి|స్పర్శ/],
  ['QA17', /denture|false teeth|కట్టుడు|కృత్రిమ దంత/],
  ['QA18', /anatomic|sites? (?:of|inside)|parts? of (?:the )?mouth|భాగాల్లో/],
];

export function conceptMatches(phrase) {
  const oral = /\b(?:oral|mouth|tongue|tooth|teeth|gum|dental|cancer|lip|palate|cheek|dentist|lesion)\b|నోటి|నోట్లో|నోరు|నాలుక|దంత|క్యాన్స|చిగుర|పెదవ|బుగ్గ|noti |notlo /u.test(phrase);
  const found = new Set();
  for (const [id, pattern] of concepts) {
    if (!pattern.test(phrase)) continue;
    if (['QA14','QA18','QA16'].includes(id) && !oral) continue;
    if (id === 'QA05' && !oral && !/patch$|మచ్చ$|plakia/.test(phrase)) continue;
    found.add(id);
  }
  if (found.has('QA08')) found.delete('QA07');
  return {found,oral};
}
