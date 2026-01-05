#!/usr/bin/env python3
# stitch_three_with_smooth.py
"""
Ghép 3 video với hiệu ứng mượt (crossfade) giữa các clip.
Sử dụng: python stitch_three_with_smooth.py -i a.mp4 b.mp4 c.mp4 -o out.mp4 -t 0.8
"""
import argparse
import os
from moviepy.editor import VideoFileClip, CompositeVideoClip

def load_clip(path):
    try:
        clip = VideoFileClip(path)
        return clip
    except Exception as e:
        print(f"⚠️ Lỗi khi load {path}: {e}")
        return None

def crossfade_chain(clips, transition):
    """
    Tạo composite clip bằng cách chồng các clip với overlap = transition (giây)
    và dùng crossfade để làm mượt chuyển cảnh.
    """
    if not clips:
        raise ValueError("Không có clip nào để ghép.")

    # bắt đầu với clip đầu
    base = clips[0]
    # ensure base has mask for crossfade operations
    for i in range(1, len(clips)):
        next_clip = clips[i]

        # nếu transition >= duration của một clip, giảm transition
        tr = min(transition, base.duration / 2, next_clip.duration / 2)

        # đặt start cho clip tiếp theo để overlap
        next_clip = next_clip.set_start(base.duration - tr)

        # apply crossfade-in to next_clip (moviepy exposes crossfadein as method)
        try:
            next_clip = next_clip.crossfadein(tr)
        except Exception:
            # fallback: if crossfadein not available as method, try fx
            from moviepy.video.fx.all import crossfadein as cf
            next_clip = cf(next_clip, tr)

        # build new composite
        base = CompositeVideoClip([base, next_clip])
    return base

def main():
    p = argparse.ArgumentParser(description="Stitch up to 3 videos with smooth crossfade between them.")
    p.add_argument("-i", "--inputs", nargs="+", required=True, help="Input video files (provide 1..3 files)")
    p.add_argument("-o", "--output", default="merged_smooth.mp4", help="Output filename")
    p.add_argument("-t", "--transition", type=float, default=0.8, help="Transition (crossfade) duration in seconds (default 0.8)")
    args = p.parse_args()

    # Accept only first 3 inputs
    input_paths = args.inputs[:3]

    clips = []
    for pth in input_paths:
        if os.path.exists(pth):
            print(f"   + Load: {pth}")
            c = load_clip(pth)
            if c:
                clips.append(c)
        else:
            print(f"⚠️ Không tìm thấy: {pth} (bỏ qua)")

    if len(clips) == 0:
        print("❌ Không có clip hợp lệ để ghép.")
        return

    # nếu chỉ 1 clip thì xuất trực tiếp (vẫn có thể apply fade in/out nếu muốn)
    if len(clips) == 1:
        final = clips[0]
    else:
        try:
            final = crossfade_chain(clips, args.transition)
        except Exception as e:
            print(f"❌ Lỗi khi tạo crossfade: {e}")
            # fallback: đơn thuần concatenate
            from moviepy.editor import concatenate_videoclips
            final = concatenate_videoclips(clips, method="compose")

    # Xuất file
    try:
        print(f"🎬 Xuất file: {args.output} ...")
        # đặt fps theo clip đầu tiên (giữ cố định)
        fps = clips[0].fps if clips[0].fps else 24
        final.write_videofile(args.output, codec="libx264", audio_codec="aac", fps=fps, threads=4)
        print("✅ Hoàn tất!")
    except Exception as e:
        print(f"❌ Lỗi khi xuất file: {e}")
    finally:
        # đóng tài nguyên
        for c in clips:
            try:
                c.close()
            except Exception:
                pass

if __name__ == "__main__":
    main()
