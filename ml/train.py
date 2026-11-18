"""Train an image classifier from a reviewed manifest and export ONNX.

This script is intentionally not invoked in production or during Docker builds.
"""
from __future__ import annotations
import argparse, json
from pathlib import Path
import pandas as pd
import torch
from PIL import Image
from sklearn.metrics import balanced_accuracy_score, classification_report
from torch import nn
from torch.utils.data import DataLoader, Dataset
from torchvision import transforms

CLASSES = ['NORMAL', 'BENIGN', 'OPMD_HIGH_RISK', 'SUSPICIOUS_MALIGNANCY']
TFM = transforms.Compose([
    transforms.Resize((128, 128)),
    transforms.ToTensor(),
    transforms.Normalize([.485, .456, .406], [.229, .224, .225]),
])

class LightweightOralClassifier(nn.Module):
    """Small CPU-friendly baseline. It is a screening prototype, not a diagnostic model."""
    def __init__(self, classes=len(CLASSES)):
        super().__init__()
        self.features = nn.Sequential(
            nn.Conv2d(3, 24, 3, padding=1), nn.ReLU(), nn.MaxPool2d(2),
            nn.Conv2d(24, 48, 3, padding=1), nn.ReLU(), nn.MaxPool2d(2),
            nn.Conv2d(48, 96, 3, padding=1), nn.ReLU(), nn.AdaptiveAvgPool2d(1),
        )
        self.classifier = nn.Sequential(nn.Flatten(), nn.Dropout(.25), nn.Linear(96, classes))
    def forward(self, x): return self.classifier(self.features(x))

class Manifest(Dataset):
    def __init__(self, rows): self.rows = rows.reset_index(drop=True)
    def __len__(self): return len(self.rows)
    def __getitem__(self, index):
        row = self.rows.iloc[index]
        return TFM(Image.open(row.image_path).convert('RGB')), CLASSES.index(row.label)

def evaluate(model, loader, device):
    model.eval(); truth, pred = [], []
    with torch.no_grad():
        for images, labels in loader:
            output = model(images.to(device)).argmax(dim=1).cpu().tolist()
            pred += output; truth += labels.tolist()
    return balanced_accuracy_score(truth, pred), classification_report(truth, pred, labels=list(range(len(CLASSES))), target_names=CLASSES, zero_division=0, output_dict=True)

def main():
    p = argparse.ArgumentParser(); p.add_argument('--manifest', default='data/oral-screening/processed/manifest.csv'); p.add_argument('--epochs', type=int, default=12); p.add_argument('--output', default='ml/artifacts'); p.add_argument('--batch-size', type=int, default=32); args = p.parse_args()
    torch.manual_seed(42); device = 'cuda' if torch.cuda.is_available() else 'cpu'
    frame = pd.read_csv(args.manifest); frame = frame[frame.label.isin(CLASSES)]
    if set(frame.split) < {'train','valid','test'}: raise SystemExit('Manifest must have train, valid, and test splits.')
    loaders = {split: DataLoader(Manifest(frame[frame.split == split]), batch_size=args.batch_size, shuffle=split == 'train') for split in ('train','valid','test')}
    model = LightweightOralClassifier().to(device)
    # The Drive collection is strongly BENIGN-heavy.  Weighting prevents a
    # superficially high raw accuracy from a model that predicts BENIGN always.
    train_targets = frame[frame.split == 'train'].label.map(CLASSES.index)
    counts = torch.tensor([(train_targets == idx).sum() for idx in range(len(CLASSES))], dtype=torch.float32)
    class_weights = counts.sum() / (len(CLASSES) * counts)
    opt = torch.optim.AdamW(model.parameters(), lr=3e-4, weight_decay=1e-4); loss_fn = nn.CrossEntropyLoss(weight=class_weights.to(device))
    best, best_state = -1, None
    for epoch in range(args.epochs):
        model.train()
        for images, labels in loaders['train']:
            opt.zero_grad(); loss = loss_fn(model(images.to(device)), labels.to(device)); loss.backward(); opt.step()
        score, _ = evaluate(model, loaders['valid'], device); print(f'epoch={epoch + 1} validation_balanced_accuracy={score:.3f}')
        if score > best: best, best_state = score, {k: v.cpu() for k,v in model.state_dict().items()}
    model.load_state_dict(best_state); test_score, report = evaluate(model, loaders['test'], device)
    output = Path(args.output); output.mkdir(parents=True, exist_ok=True)
    (output / 'metrics.json').write_text(json.dumps({'model': 'LightweightOralClassifier', 'image_size': [128, 128], 'validation_balanced_accuracy': best, 'test_balanced_accuracy': test_score, 'report': report}, indent=2))
    (output / 'labels.json').write_text(json.dumps(CLASSES))
    torch.onnx.export(model.cpu(), torch.zeros(1,3,128,128), output / 'oral_screening.onnx', input_names=['image'], output_names=['logits'], opset_version=17)
    print(f'exported {output / "oral_screening.onnx"}; test balanced accuracy={test_score:.3f}')
    print('Do not activate this model without external clinical validation and a documented operating threshold.')

if __name__ == '__main__': main()
