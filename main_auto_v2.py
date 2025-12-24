import os
import time
import subprocess
import platform

# --- IMPORT CÁC MODULE TAY CHÂN ĐÃ TEST ---
# Đảm bảo tên file của bạn đúng là image_gen.py, img2vid_gen.py, media_utils.py
try:
    from image_gen import generate_image 
    from img2vid_gen import generate_image_to_video 
    from media_utils import get_last_frame, stitch_videos
    print("✅ Đã load thành công các module Bot.")
except ImportError as e:
    print(f"❌ Lỗi: Không tìm thấy file module. Kiểm tra lại tên file. Chi tiết: {e}")
    exit()

# Hàm mở file đa nền tảng (để bạn xem nhanh video/ảnh)
def open_file(path):
    try:
        if platform.system() == "Windows":
            os.startfile(path)
        elif platform.system() == "Darwin": # MacOS
            subprocess.call(("open", path))
        else: # Linux
            subprocess.call(("xdg-open", path))
    except:
        print(f"   (Không thể tự mở file {path}, bạn hãy mở thủ công)")

def run_pipeline_interactive(initial_prompt, loop_count=2):
    print("==================================================")
    print(f"🎬 ĐẠO DIỄN AI: BẮT ĐẦU DỰ ÁN '{initial_prompt}'")
    print(f"🎯 Mục tiêu: Tạo {loop_count} đoạn video nối tiếp.")
    print("==================================================")
    
    segment_videos = [] # Chứa danh sách video đã được bạn DUYỆT
    current_input_image = None
    
    # --- PHASE 1: TẠO ẢNH GỐC (CASTING) ---
    print("\n--------------------------------------------------")
    print("[PHASE 1] TẠO ẢNH KHỞI ĐẦU (START IMAGE)")
    print("--------------------------------------------------")
    
    while True:
        print(f"🤖 Đang gọi Bot Text-to-Image...")
        # Thêm từ khóa chất lượng cao
        full_prompt = f"{initial_prompt}, highly detailed, cinematic lighting, 8k, photorealistic"
        img_results = generate_image(prompt_text=full_prompt)
        
        if not img_results:
            print("❌ Bot ảnh báo lỗi. Thử lại...")
            choice = input("👉 Bạn muốn thử lại không? (y/n): ")
            if choice.lower() != 'y': return
            continue
            
        temp_img = img_results[0]
        print(f"👀 Đang mở ảnh cho bạn duyệt: {temp_img}")
        open_file(temp_img) 
        
        choice = input("👉 Ảnh này duyệt không? (y=OK / n=Xấu, làm lại / x=Thoát): ").lower().strip()
        
        if choice == 'y':
            current_input_image = temp_img
            print(f"✅ CHỐT ẢNH GỐC: {current_input_image}")
            break
        elif choice == 'x':
            print("🛑 Dừng chương trình.")
            return
        else:
            print("🔄 Ok, xấu thì bỏ. Bot sẽ gen lại tấm khác...")

    # --- PHASE 2: QUAY PHIM (LOOP) ---
    print("\n--------------------------------------------------")
    print(f"[PHASE 2] BẮT ĐẦU QUAY {loop_count} PHÂN CẢNH...")
    print("--------------------------------------------------")
    
    for i in range(loop_count):
        print(f"\n🎥 --- SCENE {i+1}/{loop_count} ---")
        
        while True:
            # Prompt cho video. Bạn có thể sửa logic này để prompt phong phú hơn
            if i == 0:
                scene_prompt = f"{initial_prompt}, cinematic motion, 4k"
            else:
                scene_prompt = f"The scene continues, {initial_prompt}, consistent character, cinematic action, 4k"
            
            print(f"🤖 Đang gọi Bot Video (Input: {current_input_image})...")
            print(f"📝 Prompt: {scene_prompt}")
            
            video_path = generate_image_to_video(current_input_image, scene_prompt)
            
            if not video_path:
                print("⚠️ Lỗi gen video. Bot sẽ tự thử lại...")
                continue
            
            print(f"👀 Đang mở video Scene {i+1} cho bạn xem: {video_path}")
            open_file(video_path)
            
            choice = input(f"👉 Scene {i+1} này ổn không? (y=Lấy / n=Quay lại / x=Dừng): ").lower().strip()
            
            if choice == 'y':
                segment_videos.append(video_path)
                print(f"✅ Đã lưu Scene {i+1}.")
                
                # Nếu chưa phải cảnh cuối -> Cắt frame để làm input cho cảnh sau
                if i < loop_count - 1:
                    print("✂️  Đang cắt frame cuối để làm đầu vào cho cảnh sau...")
                    last_frame_path = f"downloads_img/frame_end_scene_{i+1}_{int(time.time())}.jpg"
                    
                    if get_last_frame(video_path, last_frame_path):
                        current_input_image = last_frame_path
                        print(f"🔄 Đã cập nhật Input mới: {current_input_image}")
                        break # Thoát vòng lặp while -> Sang for i tiếp theo
                    else:
                        print("❌ Lỗi cắt frame (OpenCV). Video này không dùng được để nối. Phải quay lại.")
                else:
                    print("🏁 Đã xong cảnh cuối!")
                    break # Thoát vòng lặp while
            
            elif choice == 'x':
                print("🛑 Dừng dự án.")
                return
            else:
                print("🎬 'Cắt! Diễn lại!'. Bot sẽ gen lại Scene này...")

    # --- PHASE 3: HẬU KỲ (GHÉP) ---
    print("\n--------------------------------------------------")
    print("[PHASE 3] HẬU KỲ & XUẤT FILE...")
    print("--------------------------------------------------")
    
    if len(segment_videos) == loop_count:
        final_output = f"FULL_MOVIE_{int(time.time())}.mp4"
        success = stitch_videos(segment_videos, final_output)
        
        if success:
            print(f"\n🎉🎉🎉 PHIM HOÀN THIỆN: {final_output}")
            print("🍿 Mời bạn thưởng thức!")
            open_file(final_output)
        else:
            print("❌ Lỗi khi ghép file cuối cùng.")
    else:
        print("⚠️ Dự án chưa hoàn thành (Thiếu video), không thể ghép.")

if __name__ == "__main__":
    # --- CẤU HÌNH CHẠY THỬ ---
    your_idea = "A cyber samurai walking in neon rain" # Đổi ý tưởng của bạn ở đây
    
    # Chạy vòng lặp 2 lần để test khả năng nối
    run_pipeline_interactive(your_idea, loop_count=2)