"""Resume the Zenodo archive in byte ranges and check the publisher's MD5."""
from concurrent.futures import ThreadPoolExecutor,as_completed
from pathlib import Path
import hashlib, subprocess, time
from fetch_oraltri import SIZE,URL,DEST

raw=DEST.parent
parts=raw/'tri-chunks'
parts.mkdir(exist_ok=True)
out=raw/'OralTriD.zip'
partial=raw/'OralTriD.zip.partial'
block=8*1024*1024
def part(start):
    stop=min(SIZE,start+block)
    path=parts/str(start)
    if path.exists() and path.stat().st_size==stop-start:
        return path
    if partial.exists() and partial.stat().st_size>=stop:
        with partial.open('rb') as f:
            f.seek(start)
            path.write_bytes(f.read(stop-start))
        return path
    for i in range(4):
        result=subprocess.run(['curl.exe','-fsSL','--max-time','180','--max-filesize',str(stop-start),'--range',f'{start}-{stop-1}',URL,'-o',str(path)])
        if result.returncode==0 and path.stat().st_size==stop-start:
            return path
        time.sleep(5*(i+1))
    raise RuntimeError(start)

if __name__=='__main__':
    starts=list(range(0,SIZE,block))
    starts.sort(key=lambda k: (not (k<574100655 or 923491114-block<=k<1504118663 or 1967507078-block<=k<2456387081),k))
    with ThreadPoolExecutor(6) as pool:
        for i,job in enumerate(as_completed([pool.submit(part,s) for s in starts]),1):
            job.result()
            if i%10==0: print(i,len(starts),flush=True)
    digest=hashlib.md5()
    with out.with_suffix('.building').open('wb') as f:
        for start in sorted(starts):
            buf=(parts/str(start)).read_bytes()
            digest.update(buf)
            f.write(buf)
    if digest.hexdigest()!='9a8f9953a6056a071db8f9caa0ae2536':
        raise ValueError('Bad archive checksum')
    out.with_suffix('.building').replace(out)
    print('Verified OralTriD.zip')
