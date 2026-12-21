"""Train the offline report language model on authored text only.

Each sentence describes one structured input. No clinical labels or patient data.
An Elman RNN predicts the next word given language, field and previous words.
The web client verifies the sentence against the matching approved vocabulary
before filling slots with measured or reported values.
"""
from pathlib import Path
import json
import torch
from torch import nn

phrases = {
    "photo": [
        "The photo measures @size pixels with @glare glare.",
        "ఫోటో పరిమాణం @size పిక్సెల్స్. కాంతి ప్రతిబింబం @glare."
    ],
    "site": [
        "The operator selected @site as the photographed site.",
        "ఫోటో తీసిన ప్రాంతంగా @site ఎంచుకున్నారు."
    ],
    "region": [
        "The manual outline covers @area of the photo.",
        "చేతితో గుర్తించిన భాగం ఫోటోలో @area ఉంది."
    ],
    "symptoms": [
        "Reported symptoms include @symptoms.",
        "తెలిపిన లక్షణాలు @symptoms."
    ],
    "missing": [
        "No symptoms were recorded.",
        "లక్షణాలు నమోదు చేయలేదు."
    ],
    "review": [
        "A clinician needs to review the image and history.",
        "ఫోటోను మరియు వివరాలను వైద్యుడు పరిశీలించాలి."
    ],
}
torch.manual_seed(2026)
torch.set_num_threads(1)
texts = [s.split() for pair in phrases.values() for s in pair]
vocab = ["<begin>", "<end>"] + sorted({w for text in texts for w in text})
ids = [[0] + [vocab.index(w) for w in text] + [1] for text in texts]
width = max(map(len, ids))
batch = torch.tensor([seq + [0]*(width-len(seq)) for seq in ids])
conditions = torch.eye(len(ids))[:,None,:].expand(-1,width-1,-1)
inputs = torch.cat((torch.eye(len(vocab))[batch[:,:-1]],conditions),2)
net = nn.RNN(inputs.size(2),32,batch_first=True,bias=False)
head = nn.Linear(32,len(vocab),bias=False)
opt = torch.optim.Adam([*net.parameters(), *head.parameters()],lr=.035)
for epoch in range(300):
    opt.zero_grad()
    logits = head(net(inputs)[0])
    loss = nn.functional.cross_entropy(logits.transpose(1,2),batch[:,1:],ignore_index=0)
    loss.backward()
    opt.step()
    if loss.item()<.001: break
def pack(tensor):
    return (tensor.detach()*10000).round().int().tolist()
model = dict(phrases=phrases,vocab=vocab,input=pack(net.weight_ih_l0),
             recurrent=pack(net.weight_hh_l0),output=pack(head.weight),scale=10000)
dest = Path(__file__).resolve().parents[1]/"src/services/reportLanguage.json"
dest.write_text(json.dumps(model,ensure_ascii=False,separators=(",",":"))+"\n",encoding="utf8")
print("Training loss",loss.item(),"bytes",dest.stat().st_size)
