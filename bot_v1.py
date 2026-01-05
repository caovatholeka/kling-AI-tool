from playwright.sync_api import sync_playwright
import time
import os
import re  # Thư viện để xử lý tên file

USER_DATA_DIR = "./kling_bot_profile_4"

# Hàm phụ trợ: Làm sạch prompt để đặt tên file (Bỏ ký tự đặc biệt)
def clean_filename(text):
    # Chỉ giữ lại chữ cái và số, thay khoảng trắng bằng gạch dưới
    clean = re.sub(r'[^a-zA-Z0-9]', '_', text)
    return clean[:50] # Lấy tối đa 50 ký tự đầu cho gọn

# Hàm phụ trợ: Tìm nút download "xịn" (Logic Vét Cạn của V3.0)
def find_real_download_buttons(page_instance):
    candidates = page_instance.locator("button.iconic-transparent-small").all()
    real_buttons = []
    for btn in candidates:
        try:
            if "icon-download" in btn.inner_html():
                real_buttons.append(btn)
        except:
            pass
    return real_buttons

# --- HÀM CHÍNH (Giờ nhận tham số prompt) ---
def generate_video(prompt_text):
    print(f"🚀 Bắt đầu tạo video với prompt: {prompt_text[:30]}...")
    
    final_video_path = None # Biến để lưu kết quả trả về

    with sync_playwright() as p:
        browser = p.chromium.launch_persistent_context(
            user_data_dir=USER_DATA_DIR,
            headless=False,
            channel="chrome",
            args=["--start-maximized"],
            accept_downloads=True
        )
        
        page = browser.pages[0]
        print("🌍 Đang truy cập Kling AI...")
        page.goto("https://app.klingai.com/global/text-to-video/new") 
        
        # Smart Wait: Chờ danh sách cũ hiện ra
        print("⏳ Đang đợi load danh sách cũ...")
        try:
            page.wait_for_selector("button.iconic-transparent-small", timeout=15000)
            time.sleep(2) # Đệm thêm 2s cho ổn định
        except:
            print("⚠️ Web load chậm hoặc chưa có video nào.")

        # Đếm số lượng nút Download xịn ban đầu
        current_real_buttons = find_real_download_buttons(page)
        start_count = len(current_real_buttons)
        print(f"📊 Đã có {start_count} video cũ.")

        # --- BƯỚC 1: NHẬP PROMPT ---
        print("✍️  Đang nhập prompt...")
        try:
            editor_box = page.locator("div.ProseMirror").first
            if editor_box.is_visible():
                editor_box.click()
                page.keyboard.press("Control+A")
                page.keyboard.press("Delete")
                page.keyboard.insert_text(prompt_text) # Dùng prompt truyền vào
                print("✅ Đã paste prompt xong.")
            else:
                print("❌ Không tìm thấy ô nhập liệu.")
                return None
        except Exception as e:
            print(f"❌ Lỗi nhập liệu: {e}")
            return None

        # --- BƯỚC 2: BẤM NÚT GENERATE ---
        print("👆 Đang tìm nút Generate...")
        try:
            generate_btn = page.locator("button").filter(has_text="Generate").last
            if generate_btn.is_visible():
                generate_btn.click()
                print("🚀 ĐÃ BẤM GENERATE!")
            else:
                print("⚠️ Không tìm thấy nút Generate.")
                return None
        except Exception:
            return None

        # --- BƯỚC 3: RELOAD & TÌM KIẾM (Smart Wait) ---
        print("🛑 Đợi 2 phút cho video render...")
        time.sleep(120) 
        
        MAX_RETRIES = 10
        
        for i in range(MAX_RETRIES):
            print(f"\n🔄 [Lần {i+1}/{MAX_RETRIES}] Reload trang...")
            
            try:
                page.reload()
                page.wait_for_load_state("domcontentloaded")
                
                # --- NÂNG CẤP: SMART WAIT ---
                print("   ... Đang chờ danh sách hiện ra (Smart Wait)...")
                try:
                    # Thay vì ngủ cố định 15s, ta chờ tối đa 45s cho nút xuất hiện
                    # Nếu nút hiện sớm (ví dụ giây thứ 5), nó chạy tiếp luôn -> Tiết kiệm 10s
                    page.wait_for_selector("button.iconic-transparent-small", timeout=45000)
                    
                    # QUAN TRỌNG: Chờ thêm 3s đệm.
                    # Lý do: wait_for_selector kích hoạt ngay khi thấy nút ĐẦU TIÊN.
                    # Nhưng ta cần cả danh sách load hết để đếm cho chuẩn.
                    time.sleep(3) 
                except:
                    print("⚠️ Timeout: Web load quá lâu hoặc không hiện danh sách.")
                    continue # Bỏ qua vòng này, reload lại

                # Logic Vét Cạn
                found_buttons = find_real_download_buttons(page)
                current_count = len(found_buttons)
                
                print(f"   -> Tìm thấy {current_count} nút Download xịn (Cũ: {start_count})")
                
                if current_count > start_count:
                    print("🎉 PHÁT HIỆN VIDEO MỚI!")
                    target_btn = found_buttons[0] 
                    
                    if target_btn.is_visible():
                        print("⚡ Click tải ngay...")
                        with page.expect_download(timeout=60000) as download_info:
                            target_btn.scroll_into_view_if_needed()
                            target_btn.click()
                            
                        download = download_info.value
                        if not os.path.exists("downloads"):
                            os.makedirs("downloads")
                        
                        # --- NÂNG CẤP: TÊN FILE THEO PROMPT ---
                        safe_name = clean_filename(prompt_text)
                        timestamp = int(time.time())
                        file_name = f"downloads/{safe_name}_{timestamp}.mp4"
                        
                        download.save_as(file_name)
                        print(f"✅✅✅ TẢI THÀNH CÔNG! File: {file_name}")
                        
                        final_video_path = file_name # Lưu đường dẫn để return
                        break 
                    else:
                        print("⚠️ Nút bị ẩn.")
                else:
                    print("   ... Chưa có video mới. Đợi 30s...")
                    time.sleep(30)

            except Exception as e:
                print(f"❌ Lỗi: {e}")
                time.sleep(10)

        print("😴 Bot ngủ 5s rồi tắt...")
        time.sleep(5)
        browser.close()
        
    return final_video_path # Trả về đường dẫn file (hoặc None nếu lỗi)

# --- PHẦN CHẠY THỬ (Giả lập gọi từ bên ngoài) ---
if __name__ == "__main__":
    # Test thử với một prompt cụ thể
    test_prompt = f"star wass in 3000 year. ({int(time.time())})"
    
    result = generate_video(test_prompt)
    
    if result:
        print(f"\n🎯 KẾT QUẢ CUỐI CÙNG: {result}")
    else:
        print("\n💀 THẤT BẠI: Không tạo được video.")