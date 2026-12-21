// Preserve the original model identifier in the record for audit and troubleshooting.
export function displayAiLabel(value) {
  return String(value).replace(/(?:Google\s+)?Gemini(?:-[a-z0-9.]+)*|జెమిని|జెమినీ/gi, 'Google AI');
}
