import React, {useEffect, useState} from 'react';
import {apiRequest, getAuthToken} from './services/apiClient';

const endpoint = '/research/term-reviews';
// Glossary cards mounted together share one in-flight read. Never cache a session's reviews.
const loading = new Map();
function load(token) {
  if (!loading.has(token)) {
    loading.set(token, apiRequest(endpoint, {timeoutMs:15000}).finally(() => loading.delete(token)));
  }
  return loading.get(token);
}

export default function TermReview({term}) {
  const [review, setReview] = useState(null);
  const token = getAuthToken();
  const id = term?.id;
  useEffect(() => {
    if (!token || !id) return;
    let active = true;
    function hide() {
      active = false;
      setReview(null);
    }
    function checkSession() {
      if (token !== getAuthToken()) hide();
    }
    window.addEventListener('storage', checkSession);
    window.addEventListener('aarogya_auth_verification_lost', hide);
    load(token).then(({ok,data}) => {
      if (!active || !ok || token !== getAuthToken() || !Array.isArray(data?.terms) || !Array.isArray(data.reviews)) return;
      const entry = data.terms.find(row => row.term.id === id);
      if (!entry) return;
      const previous = data.reviews.find(row => row.id === id && row.version === entry.version);
      setReview({...entry, token, status:previous?.status});
    });
    return () => {
      active = false;
      window.removeEventListener('storage', checkSession);
      window.removeEventListener('aarogya_auth_verification_lost', hide);
    };
  }, [token,id]);

  if (!review || !token || token !== review.token || review.term.id !== id) return null;
  if (Object.keys(review.term).some(key => review.term[key] !== term[key])) {
    return <p role="status">Reload the glossary to review the current version.</p>;
  }
  async function save(status) {
    if (review.busy || token !== getAuthToken()) return;
    const version = review.version;
    setReview({...review, busy:true, error:''});
    const response = await apiRequest(endpoint,{method:'POST',body:{id,version,status},timeoutMs:15000});
    setReview(current => {
      if (!current || current.term.id !== id || current.token !== token) return current;
      if ([401,403,404].includes(response.status) || token !== getAuthToken()) return null;
      if (!response.ok || response.data?.version !== version || response.data.status !== status) {
        return {...review,busy:false,error:response.status === 409 ? 'Term changed. Reload before reviewing.' : 'Review could not be saved.'};
      }
      return {...review,busy:false,status,error:''};
    });
  }
  return <fieldset disabled={review.busy} style={{border:'1px solid #cbd5e1',borderRadius:10,padding:12}}>
    <legend>Your specialist review</legend>
    <button type="button" aria-pressed={review.status === 'agree'} onClick={() => save('agree')}>Agree</button>{' '}
    <button type="button" aria-pressed={review.status === 'flag'} onClick={() => save('flag')}>Flag for review</button>
    <p role="status">{review.busy ? 'Saving…' : review.error || (review.status === 'agree' ? 'Agreement recorded.' :
      review.status === 'flag' ? 'Flag recorded.' : 'No review for this version.')}</p>
    <small>Saved locally. Your review does not change the glossary or enable clinical use.</small>
  </fieldset>;
}
