from playwright.sync_api import sync_playwright
import time
import os
import re

# 1. TRỎ VÀO FOLDER PROFILE FIREFOX
USER_DATA_DIR = os.path.abspath("./kling_firefox_profile")

def clean_filename(text):
    return re.sub(r'[^a-zA-Z0-9]', '_', text)[:30]

def generate_image_to_video(image_path, prompt_text):
    print(f"🦊 [Firefox] Bắt đầu tạo VIDEO từ ẢNH...")
    final_video_path = None
    
    if not os.path.exists(image_path):
        print("❌ Lỗi: Không tìm thấy file ảnh đầu vào!")
        return None

    with sync_playwright() as p:
        # 2. DÙNG p.firefox
        browser = p.firefox.launch_persistent_context(
            user_data_dir=USER_DATA_DIR,
            headless=False,
            
            viewport={"width": 1920, "height": 1080},
            
            # Prefs của Firefox để tắt automation
            firefox_user_prefs={
                "dom.webdriver.enabled": False,
                "useAutomationExtension": False
            },
            
            accept_downloads=True
        )
        
        page = browser.pages[0]
        
        # Script xóa dấu vết
        page.add_init_script("""
            Object.defineProperty(navigator, 'webdriver', {
                get: () => undefined
            });
        """)

        print("🌍 Đang truy cập Kling AI (Image-to-Video)...")
        page.goto("https://app.klingai.com/global/image-to-video/frame-mode/new") 
        
        print("⏳ Đang đợi giao diện tải xong...")
        try:
            page.wait_for_selector(".first-uploader-box", timeout=300000)
            time.sleep(2)
        except:
            print("⚠️ Web load chậm.")

        # --- BƯỚC 1: UPLOAD ẢNH ---
        print("📤 Đang upload ảnh Start Frame...")
        try:
            upload_input = page.locator(".first-uploader-box input[type='file']")
            upload_input.set_input_files(image_path)
            
            print("   ⏳ Đang chờ ảnh lên...")
            SUCCESS_SELECTOR = ".first-uploader-box .result"
            try:
                page.wait_for_selector(SUCCESS_SELECTOR, state="visible", timeout=6000000)
                print("   ✅ Upload THÀNH CÔNG!")
                time.sleep(2) 
            except Exception as e_wait:
                print(f"❌ Upload thất bại: {e_wait}")
                return None

        except Exception as e:
            print(f"❌ Lỗi thao tác Upload: {e}")
            return None

        # --- BƯỚC 2: NHẬP PROMPT ---
        print("✍️  Đang nhập prompt...")
        try:
            editor_box = page.locator("div.ProseMirror").first
            editor_box.click()
            page.keyboard.press("Control+A")
            page.keyboard.press("Delete")
            page.keyboard.insert_text(prompt_text)
            print("✅ Đã nhập prompt.")
        except Exception:
            print("⚠️ Lỗi nhập liệu.")

        # --- BƯỚC 3: BẤM GENERATE ---
        print("👆 Đang tìm nút Generate...")
        try:
            generate_btn = page.locator("button").filter(has_text="Generate").last
            generate_btn.scroll_into_view_if_needed()
            time.sleep(1)
            
            if generate_btn.is_disabled():
                print("❌ Nút Generate đang bị khóa.")
                return None
            
            if generate_btn.is_visible():
                generate_btn.click()
                print("🚀 ĐÃ BẤM GENERATE!")
            else:
                print("⚠️ Không thấy nút Generate.")
                return None
        except Exception:
            return None

        # --- BƯỚC 4: CHỜ RENDER ---
        PROGRESS_SELECTOR = ".progress-box"
        
        print("⏳ Đang chờ thanh tiến trình...")
        try:
            page.wait_for_selector(PROGRESS_SELECTOR, state="visible", timeout=300000)
            print("   -> Đang tạo video...")
        except:
            print("⚠️ Không thấy thanh tiến trình.")

        print("🛑 Đang chờ Video Render xong...")
        try:
            page.locator(PROGRESS_SELECTOR).first.wait_for(state="detached", timeout=6000000)
            print("🎉 VIDEO ĐÃ XONG!")
            time.sleep(5)
        except Exception as e:
            print(f"❌ Quá thời gian chờ: {e}")

        # --- BƯỚC 5: TẢI VIDEO ---
        print("🔍 Đang tìm video...")
        
        all_buttons = page.locator("button[class*='iconic-transparent']").all()
        found_dl_btn = None
        
        for btn in all_buttons:
            try:
                if btn.is_visible() and "icon-download" in btn.inner_html():
                    found_dl_btn = btn
                    break 
            except:
                pass
        
        if found_dl_btn:
            print("⚡ ĐANG TẢI VIDEO...")
            try:
                with page.expect_download(timeout=600000) as download_info:
                    found_dl_btn.click(force=True)
                
                download = download_info.value
                
                if not os.path.exists("downloads_video"):
                    os.makedirs("downloads_video")
                
                safe_name = clean_filename(prompt_text)
                timestamp = int(time.time())
                file_name = f"downloads_video/{safe_name}_{timestamp}.mp4"
                
                download.save_as(file_name)
                print(f"✅✅✅ TẢI THÀNH CÔNG! File: {file_name}")
                final_video_path = file_name
                
            except Exception as e_dl:
                print(f"❌ Lỗi tải video: {e_dl}")
        else:
            print("⚠️ Không thấy nút Download.")

        print("😴 Bot ngủ 5s rồi tắt...")
        time.sleep(5)
        browser.close()
        
    return final_video_path

if __name__ == "__main__":
    test_image = "downloads_img/example_image.jpg" # Nhớ sửa lại tên file ảnh test có thật
    test_prompt = "The hero is flying up, camera follow, 4k"
    
    if os.path.exists(test_image):
        generate_image_to_video(test_image, test_prompt)
    else:
        print("❌ File ảnh test không tồn tại. Hãy chạy image_gen.py trước để có ảnh!")