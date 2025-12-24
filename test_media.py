import os
from media_utils import get_last_frame, stitch_videos

# --- CẤU HÌNH TEST ---
# Hãy thay tên file dưới đây bằng tên file video thật bạn vừa copy vào
VIDEO_1 = "test1.mp4" 
VIDEO_2 = "test2.mp4" 

def run_test():
    print("=== BẮT ĐẦU TEST MODULE MEDIA ===")

    # 1. Test Cắt Frame
    print("\n[TEST 1] Cắt Frame cuối của Video 1...")
    frame_output = "test_last_frame.jpg"
    
    if os.path.exists(VIDEO_1):
        success = get_last_frame(VIDEO_1, frame_output)
        if success and os.path.exists(frame_output):
            print("✅ Cắt frame thành công! Hãy mở file 'test_last_frame.jpg' để kiểm tra.")
        else:
            print("❌ Cắt frame thất bại.")
    else:
        print(f"❌ Không tìm thấy file {VIDEO_1} để test cắt frame.")

    # 2. Test Ghép Video
    print("\n[TEST 2] Ghép Video 1 và Video 2...")
    if os.path.exists(VIDEO_1) and os.path.exists(VIDEO_2):
        output_video = "TEST_FINAL_MERGE.mp4"
        video_list = [VIDEO_1, VIDEO_2]
        
        success = stitch_videos(video_list, output_video)
        
        if success and os.path.exists(output_video):
            print(f"✅ Ghép video thành công! Hãy mở file '{output_video}' để xem.")
        else:
            print("❌ Ghép video thất bại.")
    else:
        print("❌ Thiếu video đầu vào, không test ghép được.")

if __name__ == "__main__":
    run_test()