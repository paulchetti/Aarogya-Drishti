import fields from '../../shared/visualFields.json';
import instructions from '../../shared/visualInstructions.json';

export const visualPrompt = [
  ...instructions,
  ...Object.entries(fields).map(([field,terms])=>field+': '+terms.join(' | ')),
].join('\n');

// This constrains vocabulary and structure. It cannot verify visual accuracy.
export function parseVisualFields(text) {
  if (typeof text !== 'string' || text.length > 1600) return null;
  const keys = Object.keys(fields);
  const result = Object.fromEntries(keys.map(key=>[key,null]));
  const seen = new Set();
  for (const raw of text.split(/\r?\n/)) {
    if (!raw.trim()) continue;
    const match = raw.trim().match(/^(?:[-*]\s*)?([a-z]+)\s*:\s*([a-z ]+)\.?$/i);
    if (!match) return null;
    const key = keys.find(k=>k.toLowerCase()===match[1].toLowerCase());
    const value = match[2].trim().toLowerCase();
    // Some local runtimes emit "none" for omitted warnings. Treat this as unknown.
    if (key==='Warning' && value==='none' && !seen.has(key)) {
      seen.add(key);
      continue;
    }
    if (!key || seen.has(key) || !fields[key].includes(value)) return null;
    seen.add(key);
    if (value !== 'unclear') result[key] = value;
  }
  if (result.View !== 'oral' || !result.Framing || !result.Location || !result.Finding) return null;
  const details = keys.slice(4).some(key=>result[key]!==null);
  if (result.Finding !== 'visible' && details) return null;
  return result;
}
