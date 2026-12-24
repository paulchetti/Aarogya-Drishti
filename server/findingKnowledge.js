import {IMAGE_QUALITY_LEVELS, ORAL_SCREENING_CLASSIFICATIONS} from '../shared/oralScreening.js';

const calendar=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'});
export function findingKnowledge(sqlite,trial){
  const scope=trial?'trial':'live';
  sqlite.exec(`CREATE TABLE IF NOT EXISTS knowledge_daily_findings (
    scope TEXT NOT NULL, day TEXT NOT NULL, provider TEXT NOT NULL,
    classification TEXT NOT NULL, quality TEXT NOT NULL, total INTEGER NOT NULL,
    PRIMARY KEY(scope, day, provider, classification, quality)
  ) WITHOUT ROWID`);
  const increment=sqlite.prepare(`INSERT INTO knowledge_daily_findings VALUES(?,?,?,?,?,1)
    ON CONFLICT(scope,day,provider,classification,quality) DO UPDATE SET total=total+1`);
  const recent=sqlite.prepare(`SELECT day,provider,classification,quality,total FROM knowledge_daily_findings
    WHERE scope=? AND day BETWEEN date(?,'-29 days') AND ? ORDER BY day DESC, total DESC, provider,classification,quality`);
  return {
    record(provider,result,now=new Date()){
      if(!['gemini','local'].includes(provider) || typeof result?.isOralCavityImage!=='boolean' ||
         !IMAGE_QUALITY_LEVELS.includes(result.imageQuality) ||
         !ORAL_SCREENING_CLASSIFICATIONS.includes(result.classification)) return false;
      const label=result.isOralCavityImage ? result.classification : 'UNSUITABLE_ORAL_IMAGE';
      increment.run(scope,calendar.format(now),provider,label,result.imageQuality);
      return true;
    },
    read(now=new Date()){
      const day=calendar.format(now);
      return {trial,rows:recent.all(scope,day,day)};
    }
  };
}
