"""Local latent semantic index. Fit exclusively on publication titles."""
import json, hashlib, re
from pathlib import Path
import numpy as np
from sklearn.feature_extraction.text import TfidfVectorizer, ENGLISH_STOP_WORDS
from scipy.sparse import hstack
from sklearn.decomposition import TruncatedSVD

source=Path('/catalog/literature.jsonl')
titles=[json.loads(line)['title'] for line in source.read_text(encoding='utf8').splitlines()]
vectorizer=TfidfVectorizer(stop_words='english',min_df=4,max_df=.55,max_features=15000,
                           token_pattern=r'(?u)\b[a-z]{3,}\b',sublinear_tf=True)
def phrases(title):
    # Only adjacent words in a title. Do not join words across punctuation.
    for part in re.split('[^a-z -]',title.lower()):
        words=part.replace('-',' ').split()
        for a,b in zip(words,words[1:]):
            if min(len(a),len(b))>=3 and a not in ENGLISH_STOP_WORDS and b not in ENGLISH_STOP_WORDS:
                yield a+' '+b

pairs=TfidfVectorizer(analyzer=phrases,min_df=12,max_features=12000,sublinear_tf=True)
matrix=hstack([vectorizer.fit_transform(titles),pairs.fit_transform(titles)*.75],format='csr')
names=np.concatenate([vectorizer.get_feature_names_out(),pairs.get_feature_names_out()])
model=TruncatedSVD(n_components=64,n_iter=7,random_state=19).fit(matrix)
vectors=model.components_.T
vectors/=np.maximum(np.linalg.norm(vectors,axis=1,keepdims=True),1e-10)
weights=np.rint(vectors*100).astype(int)
terms={word:v.tolist() for word,v in zip(names,weights) if np.any(v)}
index=dict(titles=len(titles),sourceHash=hashlib.sha256(source.read_bytes()).hexdigest(),
           phrases=sum(' ' in word for word in terms),vectors=terms)
print('vectors',len(terms),'phrases',index['phrases'])
Path('/out/topics.json').write_text(json.dumps(index,separators=(',',':')))
print(len(titles),matrix.shape)
