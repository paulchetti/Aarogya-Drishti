export function describePhotoDifferentials(items) {
  if (!Array.isArray(items) || !items.length) return null;
  const descriptions = [];
  for (const item of items) {
    if (typeof item?.finding !== 'string' || !item.finding.trim() || typeof item.interpretation !== 'string' || !item.interpretation.trim()) return null;
    descriptions.push(`${item.interpretation.trim()} — ${item.finding.trim()}`);
  }
  return [...new Set(descriptions)];
}
