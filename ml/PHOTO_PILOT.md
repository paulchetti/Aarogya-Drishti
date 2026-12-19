# Local oral photo pilot

Run from the repository root with the existing local weights and manifest using `python -B ml/train_photo_pilot.py`. The script replaces the research export and aggregate metrics under `ml/artifacts/photo-pilot`. Keep these files private. The portal uses a separate model.

The supplied folder labels represent screening categories. They do not establish histology. The existing manifest collapses 512 files into 507 unique images. Five identical copies were omitted, including two pairs spanning different folders within the broad benign class. The pilot excluded 62 ambiguous images. A 64-bit difference hash at distance three or less detected no further duplicates. Basic image size and pixel variance checks excluded none. These checks cannot verify anatomy, labels, patient identity or whether identifying text is visible. Only RGB pixels enter the model. No filenames or metadata are exported.

The clinical candidate audit remains unresolved for all 445 eligible images because independent approval fields and patient grouping are absent. The split uses 311 training images, 67 validation images and 67 test images. Same-patient overlap remains possible. This existing test set has been used before. It is not independent clinical validation.

Frozen ImageNet feature extractors feed class-weighted logistic regression. Training includes mirrored images. Feature scaling uses training data only. Validation balanced accuracy selects regularization and model. Test confusion matrix rows are source categories and columns are predictions in the order recorded in metrics.json.

| Backbone | Validation balanced accuracy | Test balanced accuracy | Test correct |
|---|---:|---:|---:|
| MobileNetV3 Small | 58.46% | 46.44% | 37/67 |
| EfficientNet-B0 | 48.15% | 38.96% | 45/67 |

The selected MobileNet classified 3 of 7 suspected malignancies as suspected malignancy, 3 as benign and 1 as high-risk OPMD. It classified only 1 of 3 normal images correctly. Do not use for diagnosis, triage or referral decisions.

The ONNX input is float32 RGB NCHW [1,3,224,224], bilinear resize, pixels divided by 255, mean [0.485,0.456,0.406] and standard deviation [0.229,0.224,0.225]. Output is four uncalibrated logits. All 67 ONNX predictions agreed with PyTorch. A synthetic WebAssembly tensor passed in Node. The deployed 128-pixel pipeline is incompatible.
