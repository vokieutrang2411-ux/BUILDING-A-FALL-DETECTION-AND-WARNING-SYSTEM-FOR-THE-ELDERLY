from __future__ import annotations

import json
import os

try:
    from groq import Groq
except Exception:  # pragma: no cover
    Groq = None


MODEL_NAME = "llama3-8b-8192"


def _build_prompt(label: str, confidence: float, reasons: list[str]) -> str:
    reason_lines = "\n".join(f"- {reason}" for reason in reasons) if reasons else "- No extra reasons provided."
    return (
        "Write a short natural explanation for a fall detection event.\n"
        "Keep the answer to 1-2 sentences.\n"
        "Use plain everyday language.\n"
        "Do not mention model names, frame counts, probabilities, or technical metrics.\n"
        "Explain as if you are describing why the system believes a person has fallen.\n\n"
        f"Label: {label}\n"
        f"Confidence: {confidence:.2f}\n"
        f"Reasons:\n{reason_lines}"
    )


def _build_reason_prompt(label: str, confidence: float, reasons: list[str]) -> str:
    reason_lines = "\n".join(f"- {reason}" for reason in reasons) if reasons else "- No extra reasons provided."
    return (
        "Duoi day la thong tin cua mot su kien phat hien nga.\n"
        "Hay viet lai thanh 2-3 ly do tu nhien, ro rang, de hien thi cho nguoi dung.\n"
        "Moi ly do phai la mot cau ngan, de hieu, giai thich vi sao he thong nghi rang da co nga.\n"
        "Khong nhac ten model, khong nhac frame count, khong nhac xac suat hay chi so ky thuat.\n"
        "Tra ve DUY NHAT JSON array of strings.\n\n"
        f"Label: {label}\n"
        f"Confidence: {confidence:.2f}\n"
        f"Current reasons:\n{reason_lines}"
    )


def generate_explanation(label: str, confidence: float, reasons: list[str]) -> str:
    api_key = os.getenv("GROQ_API_KEY", "").strip()
    if not api_key or Groq is None:
        return ""

    try:
        client = Groq(api_key=api_key)
        response = client.chat.completions.create(
            model=MODEL_NAME,
            messages=[
                {
                    "role": "system",
                    "content": (
                        "You explain fall detection results clearly, briefly, and naturally. "
                        "Prefer simple human-friendly wording over technical language."
                    ),
                },
                {
                    "role": "user",
                    "content": _build_prompt(label, confidence, reasons),
                },
            ],
            temperature=0.3,
            max_tokens=120,
        )
        content = response.choices[0].message.content if response.choices else ""
        return (content or "").strip()
    except Exception:
        return ""


def generate_reason_details(label: str, confidence: float, reasons: list[str]) -> list[str]:
    api_key = os.getenv("GROQ_API_KEY", "").strip()
    if not api_key or Groq is None:
        return reasons

    try:
        client = Groq(api_key=api_key)
        response = client.chat.completions.create(
            model=MODEL_NAME,
            messages=[
                {
                    "role": "system",
                    "content": (
                        "You rewrite fall-detection reasons into natural user-friendly explanations. "
                        "Return only a JSON array of strings."
                    ),
                },
                {
                    "role": "user",
                    "content": _build_reason_prompt(label, confidence, reasons),
                },
            ],
            temperature=0.2,
            max_tokens=180,
        )
        content = (response.choices[0].message.content if response.choices else "") or ""
        parsed = json.loads(content)
        if isinstance(parsed, list):
            cleaned = [str(item).strip() for item in parsed if str(item).strip()]
            return cleaned or reasons
        return reasons
    except Exception:
        return reasons
