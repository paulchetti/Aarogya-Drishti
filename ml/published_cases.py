"""Literature discovery only. No clinical labels inferred from article text."""
import json, re, time
from concurrent.futures import ThreadPoolExecutor
import urllib.parse as parse
import urllib.request as http
from pathlib import Path
from xml.etree import ElementTree as ET

base='https://www.ebi.ac.uk/europepmc/webservices/rest/'
out=Path('/cases')

def fetch(url,timeout=20):
    with http.urlopen(url, timeout=timeout) as response:
        data=response.read(8000001)
        if len(data)>8000000: raise ValueError('Large response')
        return data

def discover():
    query='TITLE_ABS:("oral squamous cell carcinoma" OR "oral epithelial dysplasia" OR "oral leukoplakia") AND TITLE:("case report" OR "case series") AND OPEN_ACCESS:Y AND LICENSE:cc-by AND HAS_FT:Y'
    search=json.loads(fetch(base+'search?'+parse.urlencode(dict(query=query,format='json',pageSize=100))))
    print('search hits',search['hitCount'])
    queue=out/'review-queue.json'
    previous=json.loads(queue.read_text()) if queue.exists() else {}
    retry={pmc for pmc,_ in previous.get('failures',[])} if previous.get('query')==query else set()
    found=previous['figures'] if retry else []
    errors=[]
    def inspect(item):
        pmc=item.get('pmcid','')
        if not re.fullmatch('PMC[0-9]+',pmc) or (retry and pmc not in retry): return
        try:
            time.sleep(1)
            root=ET.fromstring(fetch(base+pmc+'/fullTextXML',45 if retry else 20))
            href='{http://www.w3.org/1999/xlink}href'
            license_url=next((l.get(href,'') for meta in root.findall('./front/article-meta/permissions')
                              for l in meta.iter() if re.fullmatch(r'https?://creativecommons\.org/licenses/by/4\.0/?',l.get(href,''))),None)
            if not license_url: return
            body=' '.join(root.find('body').itertext())
            if not re.search('biops',body,re.I): return
            for fig in root.findall('.//body//fig'):
                caption=' '.join(fig.itertext()).strip()
                if not re.search(r'intra.?oral|clinical (photo|image|appearance|view|presentation)|lateral border|buccal mucosa',caption,re.I): continue
                if re.search('adapted|reprinted|courtesy|permission from',caption,re.I): continue
                for image in fig.iter('graphic'):
                    record=dict(pmc=pmc,doi=item.get('doi'),title=item['title'],authors=item.get('authorString'),
                                figure=fig.get('id'),file=image.get(href),license=license_url,
                                status='candidate_only',training=False,clinicalUse=False)
                    found.append(record)
        except Exception as error:
            errors.append([pmc,type(error).__name__])
    with ThreadPoolExecutor(4) as workers:
        list(workers.map(inspect, search['resultList']['result']))
    found.sort(key=lambda r:r['pmc'])
    (out/'review-queue.json').write_text(json.dumps(dict(query=query,hits=search['hitCount'],
        failures=errors,figures=found),indent=2))
    print('candidate figures',len(found),'articles',len(set(r['pmc'] for r in found)),'errors',len(errors))

if __name__=='__main__':
    discover()
