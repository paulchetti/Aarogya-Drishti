"""Synthetic shape and runtime checks. No weights are persisted."""
import io
import numpy as np
import onnxruntime as ort
import torch
from train_vision import Vision, objective


def check():
    torch.set_num_threads(1)
    torch.manual_seed(42)
    image=torch.randn(1,3,128,128)
    for gate in (True,False):
        model=Vision(gate)
        labels=[torch.tensor([1])] if gate else [torch.zeros(1,1,128,128),torch.tensor([0]),torch.zeros(1,6)]
        loss=objective(model,[image,*labels])
        assert torch.isfinite(loss)
        loss.backward()
        model.eval()
        stream=io.BytesIO()
        names=['logits'] if gate else ['mask','site','features']
        torch.onnx.export(model,image,stream,input_names=['image'],output_names=names,opset_version=17)
        session=ort.InferenceSession(stream.getvalue(),providers=['CPUExecutionProvider'])
        actual=session.run(names,{'image':image.numpy()})
        expected=model(image)
        for a,b in zip(actual,[expected] if gate else expected):
            np.testing.assert_allclose(a,b.detach().numpy(),rtol=1e-4,atol=1e-5)
        print(names,[a.shape for a in actual])


if __name__=='__main__':
    check()
