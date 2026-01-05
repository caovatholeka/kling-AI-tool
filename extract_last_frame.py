#!/usr/bin/env python3
# extract_last_frame.py
"""
Script: nhận 1 video (đường dẫn) và xuất ra 1 ảnh là frame cuối cùng.
Sử dụng: python extract_last_frame.py -i input.mp4 -o last_frame.jpg
"""
import argparse
import os
from media_utils import get_last_frame  # dùng hàm đã có trong media_utils.py

def main():
    p = argparse.ArgumentParser(description="Extract last frame from a video (uses media_utils.get_last_frame).")
    p.add_argument("-i", "--input", required=True, help="Path to input video")
    p.add_argument("-o", "--output", default="last_frame.jpg", help="Path to output image (jpg/png)")
    args = p.parse_args()

    if not os.path.exists(args.input):
        print(f"❌ Không tìm thấy file input: {args.input}")
        return

    ok = get_last_frame(args.input, args.output)
    if ok:
        print(f"✅ Đã lưu frame cuối: {args.output}")
    else:
        print("❌ Lỗi khi trích xuất frame cuối.")

if __name__ == "__main__":
    main()
