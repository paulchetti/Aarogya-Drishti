# Public-data experiments

These are exploratory, offline-compatible model files. Neither is a drop-in replacement for the app classifier or its multi-output mapper. Never copy them over the deployed weights. The experiments do not establish clinical performance, a decision threshold, referral urgency, or suitability for any individual. No patient identifiers were supplied. Similarity grouping is a duplicate check, not a patient split. Both pilots need external evaluation.

## Binary lesion model

Chandrashekar H S, Geetha Kiran A, Murali S, Dinesh M S and Nanditha B R, [Oral Images Dataset V2](https://doi.org/10.17632/mhjyrn35p4.2), 2021, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Original photos resized to 224×224 and normalized using ImageNet statistics. Augmented copies were excluded. A standardized logistic head was fitted over frozen ImageNet MobileNetV3 Small features. The model has two logits in order of benign and malignant source labels. It has no normal or OPMD class. Metrics are out-of-fold predictions from five image-level folds with similarity grouping. The final exported head uses all retained examples. Do not evaluate this export on the same archive.

## Lesion mask model

Baowen Cheng and colleagues, [OralTriD](https://doi.org/10.5281/zenodo.15702341), 2025, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The 40 smallest compressed JSON entries per category were retrieved by ZIP range, verified against member CRCs and decoded locally. Selection by size can bias image content and quality. Only closed polygon annotations were rasterized into combined 128×128 binary masks. Every source category is a lesion category. There are no normal controls. The network predicts a single logit per pixel. Values above zero were counted as foreground. The highest validation Dice checkpoint over 12 epochs was evaluated once on held-out images. Mean Dice measures overlap with the source masks from 0 to 1. This model cannot classify cancer, identify the anatomical site or determine whether an image shows an oral cavity.

## Reproduce locally

From the project root with the existing Python ML dependencies, Node dependencies and local archives, run these in PowerShell. Training writes into research subdirectories, overwriting only previous pilot outputs. The range downloader uses Windows curl. For a new machine, put the V2 ZIP in data/oral-screening/raw/public-v2/mendeley.zip and the [official pretrained weights](https://download.pytorch.org/models/mobilenet_v3_small-047dcff4.pth) in ml/artifacts/mobilenet_v3_small-047dcff4.pth.

    python ml/train_public_binary.py
    python ml/fetch_oraltri.py
    python ml/train_public_mask.py
    node ml/check_public_models.mjs

Each export is checked against its PyTorch logits. The WebAssembly check only verifies runtime compatibility using synthetic tensors. Keep source images, local model files and row-level split identifiers out of the website and Git.

## Bangladesh external check and transfer experiments

Source: Shahara Laila, Romana Rahman and Tajul Islam, [Bangladesh Multi-Institution Oral Cancer Dataset, version 1](https://doi.org/10.17632/x4rkbb9zbk.1), CC BY 4.0. Put the published outer ZIP in data/oral-screening/raw/public-v2/bmi.zip. The second source is the Mendeley V2 collection credited above. The new binary convention combines the source malignant and cancer labels as positive and benign or non-cancer as negative. This mapping is for research and does not distinguish normal findings or OPMDs.

Use the previous baseline weights and the [ImageNet EfficientNet-B0 weights](https://download.pytorch.org/models/efficientnet_b0_rwightman-7f5810bc.pth) at ml/artifacts/efficientnet_b0.pth. Run in this order:

    python ml/bmi_study.py
    python ml/check_bmi_shortcuts.py
    python ml/bmi_study.py mobile efficient
    python ml/bmi_study.py --stress mobile efficient

The first command evaluates the original frozen Indian model on all 800 Bangladesh photos before fitting new models. The comparison uses a conservative filter across both collections. Join exact pixel matches and similar horizontal difference hashes, including mirrored matches within six bits. Remove clusters spanning institutions or disagreeing labels, retain one image from each other cluster. This may discard different but visually similar cases, and cannot identify individual patients. Of 1,123 original photos, 1,029 were retained.

Candidate training uses the Indian data and Shuvro and Uposhomo photos, reserves Reshmi for regularization selection and Mitford for evaluation. New head weights were learned on frozen ImageNet features. The two ONNX exports use square RGB 224 inputs with ImageNet normalization and return raw non-cancer and cancer logits. The comparison threshold is 0.5 on positive softmax. No threshold is clinically validated.

The dimension-only control predicts using the most frequent Bangladesh training label at the same original width and height. Its high score is evidence of dataset bias. It does not identify what the networks themselves learned. Stress tests refit separate heads with C=0.001. One uses Bangladesh-only fivefold cross-validation grouped by unordered width/height. The other trains on Bangladesh only and tests on the Indian source. These are exploratory checks on previously studied sources, not unseen clinical validation. Results and hashes live in ml/artifacts/bmi-study.

## Pretrained segmentation experiment

The transfer model uses frozen ImageNet MobileNetV3 Small features from four spatial scales and a trained mask decoder. The input is 128 square RGB with ImageNet normalization. Apply sigmoid to the mask logits, then use the probability cutoff saved with the model. The original pilot comparison uses the exact 71/24/24 split. The full study excludes pilot images and their detected similarity groups from new validation and test folds. All images contain a lesion.

    python ml/resume_oraltri.py
    python ml/tri_transfer.py --pilot
    python ml/tri_transfer.py
    node ml/check_public_models.mjs --full

The range downloader resumes in 8 MiB blocks and verifies the completed archive against the published MD5. A failed integrity check prevents archive promotion. Keep raw data and experimental models local. Do not publish them in the clinical PWA.

## Separate pathology archive

Mohamed Hammad, Mohamed Ghoneim, Waleed Shaker, Souham Meshoul and Mohamed Arafa, [SinaiU-OMP V1](https://doi.org/10.17632/y9cjhmf8rz.1), 2026, CC BY 4.0. This archive contains H&E histopathology rather than ordinary clinical photos. It is excluded from all phone-photo training and evaluation. Run python ml/index_sinai.py to verify ZIP entries, decode images and create the separate index and summary under data/oral-screening/processed/sinai-pathology. IDs repeat between classes. The audit joins by class and filename stem, flags filename differences and marks repeated file hashes without modifying the source archive.

## Completed run results

All scores below are research measurements. Both classifiers use two source categories. Neither is the four-class screening model. Do not use these outputs to guide patient care.

* The unchanged Indian model detected 167 of 330 cancer-labelled images across all 800 Bangladesh files. It missed 163 and returned 31 false positives.
* On the 152 retained Mitford images, the unchanged model missed 33 of 65 cancer-labelled images, MobileNet missed 4 and EfficientNet missed 3. A width-and-height lookup scored 99.2% balanced accuracy without seeing any pixels. Clinic separation did not eliminate source bias.
* Grouping Bangladesh images by original dimensions gave 83.1% and 82.9% balanced accuracy respectively. Bangladesh-only training with Indian evaluation yielded 60.9% and 67.3%. Those refitted heads are diagnostic experiments, separate from the exported mixed-source models.
* The complete OralTriD download passed its publisher MD5. Of 808 annotations, one had an incomplete boundary. The split used 541 training, 133 validation and 133 test images. On that same test set, mean Dice was 0.544 for the new model, 0.379 for the original pilot and 0.190 for the training majority mask. This is overlap, not cancer detection accuracy. Apply sigmoid to the new mask logits and threshold at 0.35 for reproducibility.
* All three new research exports passed PyTorch-to-ONNX numerical checks on a sample and WebAssembly shape and finite-value checks in Node. Android and clinical evaluation remain outstanding. No deployed weights were replaced.

## Multi-task field experiment

Research sources used locally:

- [SMART-OM](https://doi.org/10.6084/m9.figshare.31341790.v1) for anatomy training and validation, file 61924579 as smart.zip.
- [CODE](https://doi.org/10.6084/m9.figshare.30550889) first archive only, file 59359733 as code-v1.zip, for held-out anatomy and descriptor extraction. Keep this study private. The Figshare metadata did not give an explicit redistribution licence for these collections.
- [Hand gestures raw images](https://doi.org/10.5281/zenodo.3271625), CC BY 4.0, for the hand versus mouth experiment. Use the original five raw ZIPs with the record metadata as 3271625.json.
- OralTriD for mask and subtype training using the previous frozen split. The 133 images have been used to compare previous research models. These results are exploratory.

Place the source archives in data/oral-screening/raw/public-v2. Run from the project root.

    python ml/cache_tri.py
    python ml/field_sources.py
    python ml/extract_features.py
    python ml/train_field_multi.py
    python ml/check_display.py
    python ml/check_field.py
    node ml/check_field.mjs

For a private local test, run in PowerShell:

    $env:FIELD_RESEARCH='1'
    npm.cmd run build:offline -- --outDir tmp/field-preview
    Remove-Item Env:FIELD_RESEARCH
    npm.cmd run preview -- --outDir tmp/field-preview --host 127.0.0.1 --port 4174 --strictPort

Open http://127.0.0.1:4174/offline-test.html. Under Local research review, select the de-identified local CODE test image in data/oral-screening/processed/view-example.png. Select Test view and mask. The expected camera view is dorsal tongue. The first panel's original sample and both other legacy samples failed the research gate. The new button uses the separate research weights, while the original buttons still use the original pipeline. The panel never writes to clinical records. Do not publish the preview or redistribute the example. Server checks used Node WebAssembly and PIL resizing. The physical browser and phone still need testing.

Only unannotated SMART-OM and CODE originals with parseable source IDs and site labels were used. Potential cross-split near-matches were removed from the lower-priority split. SMART-OM had 237 training and 68 validation patient codes, CODE had 103 held-out codes. Training arm negatives were right and open hands, validation used fists, testing used left hands. The additional gesture background check used a 0.90 threshold. Repeated camera frames, shared acquisition backgrounds, absence of general non-oral examples, and no evidence of performance on new phones limit interpretation.

The shared frozen MobileNetV3 encoder uses RGB 128 square ImageNet preprocessing. Two logistic heads predict hand versus mouth and the eight acquisition views. The jointly trained decoder outputs the mask and the three OralTriD subtypes. These subtypes do not cover normal or malignant tissue. They are deliberately hidden. No four-class upgrade is implied. For the local panel, oral scores below 0.75 stop inference display and view scores below 0.80 are indeterminate. Site metrics refer to acquisition views rather than lesion location. Side can reverse on mirrored cameras.

On the model inputs before browser quality checks, all 828 CODE photos passed and all 286 left-hand frames were rejected. Camera-view balanced accuracy was 93.25% before abstention. Of 708 displayed views, 691 were correct and 17 wrong. Standalone multi-task mask Dice was 0.535 versus 0.544 previously. The displayed mask averages the new and previous decoder probabilities on both original and horizontally flipped images after reversing the flip. At validation-selected threshold 0.4 this reached 0.555 mean test Dice. No normal controls were used for mask training. A predicted region is not evidence of disease.

The feature extractor writes local candidate descriptors and explicit positive mentions only to data/oral-screening/processed/features. Unmatched or missing descriptions never create negative labels. These candidates require manual adjudication, negative examples and a separate independent test collection before supervised feature training. Never use CODE for training without retiring it as the corresponding held-out set.
