const references = [
  [
    "IARC oral examination manual",
    "https://screening.iarc.fr/atlasoral_list.php?cat=h2&lang=1",
    "Document visible mucosal colour and surface changes, ulceration, and growth. Record the limits of the view. Tissue firmness requires palpation."
  ],
  [
    "IARC oral leukoplakia chapter",
    "https://screening.iarc.fr/atlasoral_list.php?cat=az&lang=1",
    "In an established white lesion, new nodularity or ulceration warrants prompt clinician assessment for biopsy. A single photograph cannot establish that a change is new."
  ],
  [
    "NCI adult lip and oral cavity PDQ",
    "https://www.cancer.gov/types/head-and-neck/hp/adult/lip-mouth-treatment-pdq",
    "White patches have a broad differential. Confirmation of malignancy requires histology. Staging also uses clinical examination and may require imaging. Omit TNM stage and patient-specific cancer treatment from photo screening."
  ]
];

export function initializeOralKnowledge(db) {
  db.exec('CREATE TABLE IF NOT EXISTS oral_knowledge (source_url TEXT PRIMARY KEY, title TEXT NOT NULL, guidance TEXT NOT NULL)');
  const insert = db.prepare('INSERT OR IGNORE INTO oral_knowledge (source_url,title,guidance) VALUES (?,?,?)');
  for (const [title, url, guidance] of references) insert.run(url, title, guidance);
}
