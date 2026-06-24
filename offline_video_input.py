import os
from pathlib import Path

from app.runtime.offline_runner import run_offline_video


TEST_VIDEO_DIR = Path("test_videos")


def resolve_video_path(user_input: str | None) -> str | None:
    if not user_input:
        return None

    candidate = Path(user_input)
    if candidate.exists():
        return str(candidate)

    in_test_dir = TEST_VIDEO_DIR / user_input
    if in_test_dir.exists():
        return str(in_test_dir)

    return user_input


if __name__ == "__main__":
    TEST_VIDEO_DIR.mkdir(exist_ok=True)
    print(f"Thu muc video test: {TEST_VIDEO_DIR.resolve()}")

    video_path = os.getenv("VIDEO_PATH")
    if not video_path:
        video_path = input("Nhap ten file hoac duong dan video: ").strip()

    resolved_video_path = resolve_video_path(video_path)
    output_path = os.getenv("OUTPUT_PATH")
    display = os.getenv("DISPLAY", "1").lower() not in {"0", "false", "no"}
    run_offline_video(
        video_path=resolved_video_path,
        output_path=output_path,
        display=display,
    )
