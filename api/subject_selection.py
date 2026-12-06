"""Validated image-relative selections; derive crops from the actual upload."""
import base64
from io import BytesIO

from PIL import Image
from pydantic import BaseModel, ConfigDict, Field, model_validator


class SubjectSelection(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True, allow_inf_nan=False)

    x: float = Field(ge=0, lt=1)
    y: float = Field(ge=0, lt=1)
    width: float = Field(ge=0.02, le=1)
    height: float = Field(ge=0.02, le=1)

    @model_validator(mode="after")
    def inside_image(self):
        if self.x + self.width > 1.000001 or self.y + self.height > 1.000001:
            raise ValueError("selection must stay inside the photograph")
        return self

    def crop(self, image_url: str) -> str:
        # The upload has already been validated, oriented and size-bounded.
        with Image.open(BytesIO(base64.b64decode(image_url.split(",", 1)[1]))) as image:
            width, height = image.size
            left, top = int(self.x * width), int(self.y * height)
            right = min(width, max(left + 1, round((self.x + self.width) * width)))
            bottom = min(height, max(top + 1, round((self.y + self.height) * height)))
            crop = image.crop((left, top, right, bottom)).convert("RGB")
            output = BytesIO()
            crop.save(output, format="JPEG", quality=95)
        return "data:image/jpeg;base64," + base64.b64encode(output.getvalue()).decode("ascii")
