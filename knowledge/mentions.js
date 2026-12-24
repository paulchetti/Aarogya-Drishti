// Dictionary matching only. A mention is never a diagnosis or a positive label.
import lexicon from './retrieved/clinicalLexicon.json' with {type:'json'};
// Only the literal glossary name and selected unambiguous variants are
// patterns. Broader search aliases are unsuitable for assertion extraction.
const variations={
  LEX01:'OSCC|SCC|స్క్వామస్ సెల్ కార్సినోమా', LEX04:'metastases',
  LEX05:'biopsies|బయాప్సీ|బయోప్సీ', LEX08:'fine needle aspiration biopsy|FNAB',
  LEX09:'SLNB',LEX12:'tumour grade',LEX14:'TNM staging',
  LEX15:'lymph nodes',LEX16:'sentinel lymph nodes',LEX22:'salivary glands',
  LEX23:'HPV',LEX25:'chemoradiotherapy'
};
const terms={
  ...Object.fromEntries(lexicon.map(({id,title})=>[id,
    [title.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'),variations[id]].filter(Boolean).join('|')])),
  EXT01:'stomatitis',
  EXT02:'dysgeusia|parageusia',
  EXT03:'mucositis',
  EXT04:'lympho?edema|లింఫ్ ద్రవం వాపు',
  EXT05:'para?esthesia',
  EXT06:'glossectomy',
  EXT07:'neck dissection',
  EXT08:'radiation therapy|radiotherapy|కిరణ చికిత్స|రేడియేషన్',
  EXT09:'chemotherapy|కీమోథెరపీ',
  EXT10:'immunotherapy|ఇమ్యూనోథెరపీ',
  EXT11:'adjuvant therapy',
  EXT12:'neoadjuvant therapy',
  EXT13:'brachytherapy|బ్రాకీథెరపీ',
  EXT14:'reconstructive surgery|పునర్నిర్మాణ శస్త్రచికిత్స',
  MORPH01:'induration|indurated|గట్టిదనం|గట్టిపడటం',
  MORPH02:'ulcers?|ulceration|పుండు|పుండ్లు',
  MORPH03:'exophytic|పైకి పెరిగిన భాగం',
  MORPH04:'leukoplakia|white patch(?:es)?|తెల్ల మచ్చ|తెల్లటి మచ్చ',
  MORPH05:'erythroplakia|red patch(?:es)?|ఎర్ర మచ్చ|ఎర్రటి మచ్చ',
  MORPH06:'erythroleukoplakia|mixed red and white patch(?:es)?|ఎర్ర తెల్ల మచ్చ',
  MORPH08:'oral submucous fibrosis|OSMF|నోరు తెరవడంలో ఇబ్బంది',
  MORPH09:'Wickham striae|వలలాంటి గీతలు',
  MORPH10:'papillary projections?|పాపిలోమా',
  MORPH11:'rolled ulcer margins?|పైకి లేచిన పుండు అంచులు',
  MORPH12:'fissured tongue|నాలుకపై చీలికలు',
  MORPH13:'dysphagia|difficulty swallowing|మింగడంలో ఇబ్బంది|మింగడం కష్టం',
  MORPH14:'xerostomia|dry mouth|నోరు ఎండిపోవడం',
  PATH01:'dysplasia|OED|డిస్ప్లాసియా',
  PATH02:'surgical margins?|resection margins?|శస్త్రచికిత్స అంచులు',
  PATH03:'perineural invasion|PNI|నరాల వెంట వ్యాప్తి',
  PATH04:'lymphovascular invasion|LVI|శోషరస నాళాల్లోకి వ్యాప్తి',
  PATH05:'depth of invasion|DOI|కణితి చొచ్చుకుపోయిన లోతు',
  PATH06:'extranodal extension|ENE|లింఫ్ నోడ్ వెలుపల వ్యాప్తి'
};
const boundary='[\\p{L}\\p{M}\\p{N}]';
const patterns=Object.entries(terms).map(([id,pattern])=>[id,new RegExp('(?<!'+boundary+')(?:'+pattern+')(?!'+boundary+')','giu')]);
const uncertain=/\b(?:cannot exclude|cannot be excluded|not excluded|not ruled out|not clear|not assessed|not evaluated|not known|no definite|no clear|possible|possibly|probable|suspected|suspicious|uncertain|rule out|unlikely|may|might|equivocal)\b|అనుమానం|ఉండవచ్చు|కావచ్చు|తెలియదు|స్పష్టంగా లేదు|\?/iu;
const negative=/\b(?:no|without|denies|absent|negative for|not seen|not identified|not detected|not present|ruled out)\b|లేవు|లేదు|కనిపించలేదు/iu;
const context=/\b(?:history|previous|prior|father|mother|family|if|resolved|past)\b|గతంలో|కుటుంబ|చరిత్ర/iu;

export function extractMentions(text){
  const result=[];
  for(const part of text.normalize('NFC').split(/[.;!\n।]|\b(?:but|however|yet|whereas)\b|కానీ|అయితే/iu)){
    const clause=part.trim();
    const hits=patterns.flatMap(([id,re])=>[...clause.matchAll(re)].map(m=>({id,phrase:m[0],at:m.index})))
      .sort((a,b)=>a.at-b.at||b.phrase.length-a.phrase.length);
    const unique=[];
    for(const h of hits){
      const last=unique.at(-1);
      if(!last||h.at>=last.at+last.phrase.length)unique.push(h);
    }
    const ambiguous=unique.length>1 || clause.length>180 || /\b(?:not only|neither|except)\b/iu.test(clause);
    const status=ambiguous?'Review scope':context.test(clause)?'History or context':
      uncertain.test(clause)?'Uncertain':negative.test(clause)?'Negated':'Mention only';
    for(const {id,phrase} of unique)result.push({id,phrase,clause,status});
  }
  return result;
}
