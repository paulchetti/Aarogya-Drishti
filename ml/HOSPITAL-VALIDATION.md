# Independent hospital evaluation of oral photography

**Status** — Proposed research only, 24 December 2026. No request has been sent. No partner, photo collection, access rights, ethics clearance or performance threshold has been confirmed.

## Where to enquire

| Candidate partner | First contact | Proposed next step |
| --- | --- | --- |
| Tata Memorial Centre, MPMMCC and Homi Bhabha Cancer Hospital, Varanasi, India | [Clinical Research Secretariat](https://mpmmcc.tmc.gov.in/academics/clinical-research-secretariat), crs.mpmmcc@tmc.gov.in | Ask for a local head and neck investigator and feasibility review. The [institutional ethics committee](https://mpmmcc.tmc.gov.in/academics/ethics-committee) lists an online submission pathway and iec.mpmmcc@tmc.gov.in for process questions. Have the local investigator confirm eligibility, costs, agreements and approvals. |
| Hospital Kuala Lumpur, Malaysia | [Clinical Research Centre directory](https://vlibimr.moh.gov.my/crc-hkl) and [research consultation service](https://hkl.moh.gov.my/en/about-us/department/medical-iii/clinical-support-directorate/clinical-research-center) | Ask the CRC for a consultation and a partner in [Oral and Maxillofacial Surgery](https://hkl.moh.gov.my/en/about-us/department/medical-ii/surgical-directorate/oral-maxillofacial-surgery). Confirm registration with the CRC and NMRR, scientific and ethics review, department and director permissions, international collaboration agreements and publication clearance under the [Malaysian NIH guidance for MOH research](https://nmrr.gov.my/documents/1495c2a3-4543-4d86-9290-4d26835e3d4a/download#page=18). |
| Universiti Malaya, Kuala Lumpur, Malaysia | [Oral Cancer Research and Coordinating Centre](https://drmu.um.edu.my/ocrcc), oralcancer2003@um.edu.my | Ask whether any consented oral photographs and linked clinical outcomes are available for local evaluation. The published request forms cover tissue specimens and slides. They establish no permission for photo access. Confirm governance separately if MOH sites or data are involved. |

Contact sites separately. Confirm current contact details and procedures before sending. An institution's interest does not establish independence. Ask whether its records contributed to SMART-OM, CODE or any other training, model selection or exploratory evaluation source. Prefer a new collection period and previously unseen clinics.

## Proposed study

The site can use [hospital_pairs.py](hospital_pairs.py) for a descriptive
check after outcomes are locked. Mount a read-only directory at /study in an
offline Python container and pass the independently registered SHA-256 model
digest as the first argument. Use one site per paired.csv with the exact header
`site,patient,partition,model_sha256,reference,full,crop`. Both tokens are
32 lowercase hexadecimal characters. Partition must be external. Each row
represents one person after prespecified view aggregation. Use opmd, normal,
variation, cancer, other or unresolved for the adjudicated reference. Full and
crop accept opmd, negative or unresolved. Keep failed captures unresolved.
Only normal and variation serve as reference negatives. Cancer is outside this
model's task and remains in the enrollment counts. Paired count keys follow
reference/full/crop order. Undefined rates remain null. Retain small counts
on site. The script does not verify independence or adjudication, compute
confidence bounds or authorize deployment. Statistical review is still required.

1. **Agree on the question.** Evaluate the locked model only for its stated labels. For an oral potentially malignant disorder (OPMD) research model, compare OPMD against normal and variation from normal. Track invasive cancer, uncertain diagnoses and other conditions separately. A model that excluded cancer during training cannot support a claim of cancer detection. A future referral study needs its own prespecified endpoint and validation. Do not report referral accuracy from a photo-only task.
2. **Confirm feasibility before requesting data.** Ask for rough numbers of unique eligible adults, confirmed OPMD and cancer cases, benign mimics, devices, clinic types, image quality failures, available follow-up and missing reference outcomes. Ask for ranges if small cells could identify individuals. A tertiary oncology series cannot establish performance in community screening. Include consecutive attendees at general dental clinics for that question.
3. **Freeze and register the protocol.** Obtain institutional approvals, consent or an approved waiver, and local information-security review. Agree on roles, costs, device requirements, retention and deletion, audit access, publication and adverse-event reporting. Record the model and software hashes, label map, thresholds, preprocessing, crop procedure, statistical plan and exclusions before test outcomes are opened. Keep each country as a separate evaluation.
4. **Keep the data at the hospital.** Run the signed-off build offline in a site-controlled environment with no cloud AI service or telemetry. The site assigns a random study code, keeps the linkage key and removes identifiers from metadata and visible image content. Never use Aadhaar or patient names as model inputs. Check overlap with prior cohorts locally. Group all visits, devices, burst images, derivatives and crops by individual. Quarantine suspected duplicates and unverifiable overlaps. Release only approved aggregate tables with small-cell suppression.
5. **Collect paired observations silently.** Keep ordinary clinical care unchanged. Use the first eligible visit per person. Before anyone sees a prediction, capture a standard full frame and an operator-selected crop of the same frame. Record image site, phone class, retakes, failures and whether relevant tissue fell outside the crop. Match each assessed region to the clinician's findings. Keep operators and reference reviewers blinded to predictions.
6. **Establish reference outcomes.** Arrange examination for all enrolled people, including those whose photos were rejected. Two local clinicians independently classify findings and a third resolves disagreements. Link pathology where biopsy is clinically indicated. Agree on follow-up intervals and rules for unresolved findings before recruitment. Do not label missing outcomes as normal. Keep histologically confirmed cancer distinct from suspected disease.
7. **Prespecify denominators.** Score full frames and crops separately on the same participants. For a patient endpoint, prespecify aggregation across views, including how to handle missing or indeterminate views. One possible rule is positive if any eligible view is positive, unresolved if no view is positive and any is missing or rejected, otherwise negative. Report all enrolled, excluded, verified and unresolved counts. Show sensitivity, specificity, predictive values, coverage, failed captures and conservative sensitivity counting unresolved reference-positive cases as misses. Report paired differences and 95% intervals using participant-level resampling within site. Show separate estimates by clinic and device, and disclose imprecision in small subgroups.
8. **Decide independently.** Have the local statistician size the study for adequate verified positive and negative participants using expected prevalence, precision, clustering and attrition. If a 95% goal is proposed, specify the metric, population, minimum coverage, acceptable false-positive burden and confidence-bound rule in advance. A point estimate alone is insufficient. A hospital analyst should run the locked evaluation once and retain the audit log. After any tuning, retire that cohort from confirmatory use. Require a separate safety review before any assisted-care study.

Use [STARD-AI](https://www.nature.com/articles/s41591-025-03953-8) for diagnostic accuracy reporting and [DECIDE-AI](https://www.nature.com/articles/s41591-022-01772-9) when planning later studies involving clinicians acting on predictions.

## Draft enquiry, unsent

**Subject** — Feasibility enquiry for a hospital-led evaluation of oral photographs

Dear [research office or investigator],

I am [name, role and affiliation], working on Aarogya Drishti, an experimental oral photography application. Would your team consider an independent, silent evaluation of a frozen model for oral potentially malignant disorders? We would like to compare full-frame photographs with crops selected by a trained operator. The software would have no role in clinical decisions.

We propose that your team retain all photographs, patient information and linkage keys locally, run a reviewed offline build and release only approved aggregate results. We would discuss protocols, funding, clinical oversight and authorship with your investigators before applying for approvals.

Could you advise whom to contact, whether a suitable independent cohort or prospective collection may be feasible, and which approvals, agreements, costs and timelines apply? At this stage, a general description of available cases and reference examinations would be helpful. Please do not send patient records, images or identifiable details by email.

Thank you for considering the enquiry.

[Name, institution and official contact details]
