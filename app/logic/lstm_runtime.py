import io
import json
import math
import pickle
from collections import deque
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import numpy as np
import torch
import torch.nn as nn


class _PortableStandardScaler:
    def __init__(self) -> None:
        self.mean_: Any = None
        self.scale_: Any = None

    def transform(self, values):
        if self.mean_ is None or self.scale_ is None:
            return values
        return (values - self.mean_) / self.scale_


def _extract_joblib_array(raw: bytes, field_name: str, expected_len: int) -> np.ndarray:
    field_marker = field_name.encode("utf-8")
    field_pos = raw.find(field_marker)
    if field_pos < 0:
        raise ValueError(f"Cannot find scaler field {field_name}")

    array_marker = raw.find(b"K\x10ub", field_pos)
    if array_marker < 0:
        raise ValueError(f"Cannot find raw array block for {field_name}")

    data_start = array_marker + len(b"K\x10ub")
    if data_start % 16 != 0:
        data_start += 16 - (data_start % 16)

    data_end = data_start + (expected_len * 8)
    return np.frombuffer(raw[data_start:data_end], dtype=np.float64, count=expected_len)


def _load_scaler_from_joblib_blob(path: str | Path, expected_len: int):
    raw = Path(path).read_bytes()
    scaler = _PortableStandardScaler()
    scaler.mean_ = _extract_joblib_array(raw, "mean_", expected_len)
    scaler.scale_ = _extract_joblib_array(raw, "scale_", expected_len)
    return scaler


class _ScalerUnpickler(pickle.Unpickler):
    def find_class(self, module, name):
        if module == "sklearn.preprocessing._data" and name == "StandardScaler":
            return _PortableStandardScaler
        return super().find_class(module, name)


class FallLSTM(nn.Module):
    def __init__(
        self,
        feature_dim: int,
        hidden_size: int,
        num_layers: int,
        dropout: float,
    ) -> None:
        super().__init__()
        self.lstm = nn.LSTM(
            input_size=feature_dim,
            hidden_size=hidden_size,
            num_layers=num_layers,
            batch_first=True,
            dropout=dropout if num_layers > 1 else 0.0,
        )
        self.classifier = nn.Sequential(
            nn.Linear(hidden_size, 32),
            nn.ReLU(),
            nn.Dropout(dropout),
            nn.Linear(32, 1),
        )

    def forward(self, x):
        out, _ = self.lstm(x)
        return self.classifier(out[:, -1, :]).squeeze(-1)


@dataclass
class SequencePrediction:
    ready: bool
    detected: bool
    probability: float
    threshold: float
    frames_seen: int
    mode: str
    reason: str | None = None


class SequenceFallDetector:
    LANDMARK_NAMES = {
        "nose": 0,
        "left_shoulder": 11,
        "right_shoulder": 12,
        "left_hip": 23,
        "right_hip": 24,
        "left_knee": 25,
        "right_knee": 26,
        "left_ankle": 27,
        "right_ankle": 28,
    }

    def __init__(
        self,
        model: FallLSTM,
        scaler,
        feature_names: list[str],
        seq_len: int,
        threshold: float,
    ) -> None:
        self.model = model.eval()
        self.scaler = scaler
        self.feature_names = feature_names
        self.seq_len = seq_len
        self.threshold = threshold
        self.sequence = deque(maxlen=seq_len)
        self.last_features: dict[str, float] | None = None

    @classmethod
    def from_artifacts(
        cls,
        schema_path: str | Path,
        model_path: str | Path,
        scaler_path: str | Path | None = None,
    ) -> "SequenceFallDetector":
        schema = json.loads(Path(schema_path).read_text(encoding="utf-8"))
        resolved_model_path = Path(model_path)
        if not resolved_model_path.exists():
            resolved_model_path = Path(schema_path).resolve().parent / resolved_model_path.name

        resolved_scaler_path = Path(scaler_path) if scaler_path else None
        if not resolved_scaler_path and schema.get("scaler_path"):
            resolved_scaler_path = Path(schema["scaler_path"])
        if resolved_scaler_path and not resolved_scaler_path.exists():
            resolved_scaler_path = Path(schema_path).resolve().parent / resolved_scaler_path.name

        model = FallLSTM(
            feature_dim=int(schema["feature_dim"]),
            hidden_size=int(schema["hidden_size"]),
            num_layers=int(schema["num_layers"]),
            dropout=float(schema.get("dropout", 0.0)),
        )
        state_dict = torch.load(resolved_model_path, map_location="cpu")
        model.load_state_dict(state_dict)

        scaler = None
        if schema.get("uses_scaler") and resolved_scaler_path and resolved_scaler_path.exists():
            raw = resolved_scaler_path.read_bytes()
            try:
                scaler = _ScalerUnpickler(io.BytesIO(raw)).load()
            except Exception:
                scaler = _load_scaler_from_joblib_blob(
                    resolved_scaler_path,
                    int(schema["feature_dim"]),
                )

        return cls(
            model=model,
            scaler=scaler,
            feature_names=list(schema["feature_names"]),
            seq_len=int(schema["seq_len"]),
            threshold=float(schema.get("threshold", 0.5)),
        )

    def update(self, frame_shape, bbox, landmarks) -> SequencePrediction:
        features = self._extract_features(frame_shape, bbox, landmarks)
        self.sequence.append(features)

        if len(self.sequence) < self.seq_len:
            self.last_features = features
            return SequencePrediction(
                ready=False,
                detected=False,
                probability=0.0,
                threshold=self.threshold,
                frames_seen=len(self.sequence),
                mode="lstm",
                reason="warming_up",
            )

        values = torch.tensor([list(item.values()) for item in self.sequence], dtype=torch.float32)
        if self.scaler is not None:
            values = torch.tensor(self.scaler.transform(values.numpy()), dtype=torch.float32)

        with torch.no_grad():
            logits = self.model(values.unsqueeze(0))
            probability = float(torch.sigmoid(logits).item())

        self.last_features = features
        return SequencePrediction(
            ready=True,
            detected=probability >= self.threshold,
            probability=probability,
            threshold=self.threshold,
            frames_seen=len(self.sequence),
            mode="lstm",
        )

    def _extract_features(self, frame_shape, bbox, landmarks) -> dict[str, float]:
        frame_h, frame_w = frame_shape[:2]
        feature_map = {name: 0.0 for name in self.feature_names}
        current = {
            "bbox_cx": 0.0,
            "bbox_cy": 0.0,
            "bbox_w": 0.0,
            "bbox_h": 0.0,
            "aspect_ratio": 0.0,
            "area_ratio": 0.0,
            "torso_angle": 0.0,
            "shoulder_hip_y_diff": 0.0,
            "hip_ankle_y_diff": 0.0,
            "delta_cy": 0.0,
            "delta_aspect_ratio": 0.0,
            "delta_torso_angle": 0.0,
        }

        if bbox:
            x1, y1, x2, y2 = bbox
            box_w = max(float(x2 - x1), 1.0)
            box_h = max(float(y2 - y1), 1.0)
            current["bbox_cx"] = ((x1 + x2) * 0.5) / max(frame_w, 1)
            current["bbox_cy"] = ((y1 + y2) * 0.5) / max(frame_h, 1)
            current["bbox_w"] = box_w / max(frame_w, 1)
            current["bbox_h"] = box_h / max(frame_h, 1)
            current["aspect_ratio"] = box_w / box_h
            current["area_ratio"] = (box_w * box_h) / max(float(frame_w * frame_h), 1.0)

        points = {}
        if landmarks:
            lm = landmarks.landmark
            for name, idx in self.LANDMARK_NAMES.items():
                if idx < len(lm):
                    points[f"{name}_x"] = float(lm[idx].x)
                    points[f"{name}_y"] = float(lm[idx].y)

            shoulder_mid = self._midpoint(points, "left_shoulder", "right_shoulder")
            hip_mid = self._midpoint(points, "left_hip", "right_hip")
            ankle_mid = self._midpoint(points, "left_ankle", "right_ankle")

            if shoulder_mid and hip_mid:
                dx = hip_mid[0] - shoulder_mid[0]
                dy = hip_mid[1] - shoulder_mid[1]
                current["torso_angle"] = math.atan2(dy, dx)
                current["shoulder_hip_y_diff"] = hip_mid[1] - shoulder_mid[1]
            if hip_mid and ankle_mid:
                current["hip_ankle_y_diff"] = ankle_mid[1] - hip_mid[1]

        if self.last_features:
            current["delta_cy"] = current["bbox_cy"] - self.last_features.get("bbox_cy", 0.0)
            current["delta_aspect_ratio"] = current["aspect_ratio"] - self.last_features.get(
                "aspect_ratio",
                0.0,
            )
            current["delta_torso_angle"] = current["torso_angle"] - self.last_features.get(
                "torso_angle",
                0.0,
            )

        feature_map.update(points)
        feature_map.update(current)
        return {name: float(feature_map.get(name, 0.0)) for name in self.feature_names}

    @staticmethod
    def _midpoint(points: dict[str, float], left_prefix: str, right_prefix: str):
        lx = points.get(f"{left_prefix}_x")
        ly = points.get(f"{left_prefix}_y")
        rx = points.get(f"{right_prefix}_x")
        ry = points.get(f"{right_prefix}_y")
        if None in (lx, ly, rx, ry):
            return None
        return ((lx + rx) * 0.5, (ly + ry) * 0.5)
