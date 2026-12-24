// Search synonyms only. Never assign diagnoses or change clinical rules.
const groups=[
  'kualalumpur కౌలాలంపూర్','sudan సూడాన్','toombak తూంబాక్','camiguin కమిగ్విన్',
  'school పాఠశాల','dental దంత దంతాల','care సంరక్షణ','child children పిల్లలు పిల్లల పిల్లలకు',
  'pain నొప్పి','adolescent adolescents teenagers కౌమార','exam examination పరీక్ష పరీక్షించే',
  'palate అంగిలి అంగిలిని','hard గట్టి','lichen లైకెన్','planus ప్లానస్',
  'gum gums gingival చిగుళ్ళు చిగుళ్లు','teeth tooth పళ్ళు పళ్లు','biomarker biomarkers',
  'radiotherapy radiation రేడియేషన్','chemotherapy కీమోథెరపీ','palliative ఉపశమన',
  'survival మనుగడ','mortality మరణాల','diagnosis diagnostic నిర్ధారణ',
  'kenya కెన్యా','egypt ఈజిప్ట్','brazil బ్రెజిల్',
  'training శిక్షణ','risk ప్రమాదం ముప్పు',
  'tamilnadu తమిళనాడు','kerala కేరళ','varanasi వారణాసి','karnataka కర్ణాటక','namibia నమీబియా',
  'peradeniya పెరడెనియా','asia asian ఆసియా','taiwan తైవాన్','thailand థాయిలాండ్',
  'pathology పాథాలజీ','specimen specimens నమూనా','surgery surgical శస్త్రచికిత్స',
  'clinical క్లినికల్','referral referrals రిఫరల్',
  'camera కెమెరా','optical ఆప్టికల్','imaging ఇమేజింగ్','thesis dissertation థీసిస్',
  'cessation quit మానడం మానడానికి','study studies trial trials అధ్యయనం అధ్యయనాలు',
  'head తల','neck మెడ','lip పెదవి','white తెల్ల తెల్లటి','red ఎర్ర ఎరుపు',
  'case cases కేసు కేసులు కేసుల','incidence rate రేటు','death deaths మరణాలు',
  'smokeless పొగలేని','betel తమలపాకు','areca వక్క','alcohol మద్యం',
  'permission access అనుమతి','report reports నివేదిక నివేదికలు','university విశ్వవిద్యాలయం',
  'link linkage linked linking','detection detect గుర్తింపు గుర్తించే','sensitivity సున్నితత్వం',
  'data డేటా','collection సేకరణ',
  'image images photo photos photograph photographs photography pictures ఫోటో ఫోటోలు చిత్రాలు చిత్రం',
  'oral mouth నోటి నోటిలో నోరు నోటిని', 'tongue నాలుక నాలుకపై', 'cancer క్యాన్సర్ క్యాన్సరు కాన్సర్',
  'biopsy biopsies బయాప్సీ బయాప్సి బయోప్సీ', 'histology histological histopathology histopathological',
  'dataset datasets డేటాసెట్ డేటాసెట్లు', 'patient patients రోగి రోగులు రోగుల',
  'hospital hospitals ఆసుపత్రి ఆస్పత్రి', 'screening స్క్రీనింగ్', 'treatment చికిత్స',
  'tobacco పొగాకు', 'ulcer ulcers పుండు పుండ్లు', 'lesion lesions', 'validation validating',
  'research పరిశోధన', 'guideline guidelines మార్గదర్శకాలు',
  'india indian భారతదేశం భారత భారత్', 'china chinese చైనా', 'japan japanese జపాన్',
  'korea korean కొరియా', 'south దక్షిణ', 'africa african ఆఫ్రికా',
  'philippines ఫిలిప్పీన్స్', 'bangladesh బంగ్లాదేశ్', 'malaysia మలేషియా',
  'srilanka శ్రీలంక', 'quality నాణ్యత', 'prevention నివారణ', 'smoking ధూమపానం'
];
const aliases=new Map();
for(const group of groups){
  const words=group.split(' ');
  for(const word of words) aliases.set(word,words[0]);
}
const ignore=new Set('a an the and for from of on to about what which where is are show find me in with లో కోసం గురించి ఇవ్వండి చూపించు'.split(' '));
function tokens(text){
  const raw=text.normalize('NFC').toLowerCase().replace(/[\u200c\u200d]/g,'')
    .replace(/kuala\s+lumpur/g,'kualalumpur').replace(/ప్రపంచ ఆరోగ్య సంస్థ/g,'who')
    .replace(/sri\s+lanka/g,'srilanka').replace(/tamil\s+nadu/g,'tamilnadu')
    .replace(/(లోని|లో|పై|తో|కి|కు|ని)(?![\p{L}\p{M}])/gu,(suffix,match,index,input)=>{
      const word=input.slice(0,index).match(/[\p{L}\p{M}\p{N}]+$/u)?.[0]||'';
      return aliases.has(word)||/^[a-z0-9]+$/.test(word)?'':suffix;
    })
    .replace(/ఫోటోల[\p{M}\p{L}]*/gu,'ఫోటోలు').replace(/చిత్రాల[\p{M}\p{L}]*/gu,'చిత్రాలు')
    .match(/[\p{L}\p{M}\p{N}]+/gu)||[];
  return new Set(raw.filter(w=>!ignore.has(w)).map(w=>aliases.get(w)||w));
}
export function buildSearch(library){
  const subject=new Set(('oral cancer lesion ulcer biopsy tongue histology pathology screening dental tobacco '+
    'surgery treatment imaging dataset guideline prevention referral clinical diagnosis alcohol smoking '+
    'death mortality incidence pain therapy health patient thesis leukoplakia opmd research '+
    'chemotherapy radiotherapy palliative carcinoma disease hygiene exam palate lichen').split(' '));
  const frequency=new Map();
  const docs=library.map(row=>{
    const title=tokens([row.id,row.title,row.country,row.aliases].join(' '));
    const terms=tokens([row.kind,row.source,row.year,row.summary,row.en,row.te,row.relatedIds,row.access,row.limitations].join(' '));
    for(const term of new Set([...title,...terms]))frequency.set(term,(frequency.get(term)||0)+1);
    return {row,title,terms};
  });
  return (query,kind,links)=>{
    const words=[...tokens(query)];
    const known=words.filter(w=>frequency.has(w)).length;
    const topical=words.some(w=>subject.has(w));
    const related=new Set(links.map(r=>r.id));
    const ranked=[];
    for(const {row,title,terms} of docs){
      if(kind && row.kind!==kind)continue;
      const exact=row.id.toLowerCase()===query.trim().toLowerCase();
      let score=0, matched=0;
      for(const w of words){
        if(!title.has(w)&&!terms.has(w))continue;
        matched++;
        score+=(title.has(w)?3:1)*Math.log(1+library.length/frequency.get(w));
      }
      const linked=related.has(row.id);
      // Unknown inflections are frequent in conversational queries. Require
      // multiple corroborating terms when relaxing the literal match.
      const enough=matched===words.length || (topical && matched>=2 && matched>=known*.5 && score>=3);
      if(!exact && !linked && (!matched || !enough))continue;
      ranked.push({row,score:score*(matched===words.length?2:1)+(linked?3:0),exact});
    }
    return ranked.sort((a,b)=>Number(b.exact)-Number(a.exact)||b.score-a.score).map(r=>r.row);
  };
}
