"""Export the experimental local classifier for opt-in private research use."""
import hashlib
import onnxruntime as ort
from oral_photo_research import net, work, np, torch

class Pilot(torch.nn.Module):
    def __init__(self):
        super().__init__()
        self.encoder = net
        fit = np.load(work/"classifier.npz")
        self.register_buffer("weights", torch.tensor(fit["weights"], dtype=torch.float32))
        self.register_buffer("bias", torch.tensor(fit["bias"], dtype=torch.float32))

    def forward(self, image):
        return torch.nn.functional.normalize(self.encoder(image)) @ self.weights + self.bias

if __name__ == "__main__":
    pilot = Pilot().eval()
    image = torch.randn(1,3,224,224)
    path = work/"Aarogya-photo-pilot.onnx"
    torch.onnx.export(pilot, image, path, opset_version=17, input_names=["photo"], output_names=["margin"],dynamo=False)
    session = ort.InferenceSession(str(path),providers=["CPUExecutionProvider"])
    np.testing.assert_allclose(session.run(None,{"photo":image.numpy()})[0],pilot(image).detach().numpy(),atol=1e-4)
    print(path, path.stat().st_size, hashlib.sha256(path.read_bytes()).hexdigest())
