import cv2
import os
from moviepy.editor import VideoFileClip, concatenate_videoclips

def get_last_frame(video_path, output_image_path):
    """
    Trích xuất frame cuối cùng của video để làm đầu vào cho vòng lặp tiếp theo.
    """
    print(f"✂️  Đang cắt frame cuối của: {video_path}")
    if not os.path.exists(video_path):
        print(f"❌ Không tìm thấy video: {video_path}")
        return False

    cap = cv2.VideoCapture(video_path)
    frame_count = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))
    
    # Lấy frame gần cuối (trừ 3 frame để tránh màn hình đen hoặc nhiễu cuối video)
    # Nếu video quá ngắn thì lấy frame cuối cùng
    target_frame = max(0, frame_count - 3)
    
    cap.set(cv2.CAP_PROP_POS_FRAMES, target_frame)
    
    success, frame = cap.read()
    
    if success:
        cv2.imwrite(output_image_path, frame)
        print(f"   📸 Đã lưu frame tại: {output_image_path}")
        cap.release()
        return True
    else:
        print("❌ Lỗi không đọc được frame.")
        cap.release()
        return False

def stitch_videos(video_list, output_filename):
    """
    Nối danh sách các video thành 1 video hoàn chỉnh.
    """
    print(f"🎬 Đang ghép {len(video_list)} video lại với nhau...")
    clips = []
    try:
        # Load tất cả video vào RAM
        for video in video_list:
            if os.path.exists(video):
                print(f"   + Load clip: {video}")
                clip = VideoFileClip(video)
                clips.append(clip)
            else:
                print(f"⚠️ Cảnh báo: Không tìm thấy file {video}, bỏ qua.")

        if len(clips) == 0:
            print("❌ Không có clip nào hợp lệ để ghép.")
            return False

        # Thực hiện ghép nối (method='compose' giúp xử lý tốt nếu size khác nhau chút xíu)
        final_clip = concatenate_videoclips(clips, method="compose")
        
        # Xuất file (sử dụng codec libx264 cho độ tương thích cao nhất)
        final_clip.write_videofile(output_filename, codec='libx264', audio_codec='aac', fps=24)
        
        print(f"✅✅✅ GHÉP XONG! FILE CUỐI CÙNG: {output_filename}")
        
        # Đóng clip để giải phóng RAM
        for clip in clips:
            clip.close()
            
        return True
    except Exception as e:
        print(f"❌ Lỗi khi ghép video: {e}")
        return False