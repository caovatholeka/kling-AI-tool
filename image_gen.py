from playwright.sync_api import sync_playwright
import time
import os
import re

# 1. TRỎ VÀO FOLDER PROFILE FIREFOX VỪA TẠO
USER_DATA_DIR = os.path.abspath("./kling_firefox_profile")

def clean_filename(text):
    return re.sub(r'[^a-zA-Z0-9]', '_', text)[:30]

def generate_image(prompt_text):
    print(f"🦊 [Firefox] Bắt đầu tạo ẢNH với prompt: {prompt_text[:30]}...")
    downloaded_files = [] 

    with sync_playwright() as p:
        # 2. DÙNG p.firefox THAY VÌ p.chromium
        browser = p.firefox.launch_persistent_context(
            user_data_dir=USER_DATA_DIR,
            headless=False,
            
            # Firefox không dùng channel="chrome/msedge"
            # Nó sẽ tự động dùng bản Firefox tương thích hoặc bản cài đặt sẵn
            
            # Cấu hình để Firefox không hiện thanh "Robot" và ít bị phát hiện
            viewport={"width": 1920, "height": 1080},
            
            # Firefox dùng prefs thay vì args --disable-blink...
            firefox_user_prefs={
                "dom.webdriver.enabled": False,
                "useAutomationExtension": False,
                "media.navigator.streams-fake": True
            },
            
            accept_downloads=True
        )
        
        page = browser.pages[0]
        
        # Script xóa dấu vết Webdriver cho Firefox
        page.add_init_script("""
            Object.defineProperty(navigator, 'webdriver', {
                get: () => undefined
            });
        """)

        print("🌍 Đang truy cập Kling AI...")
        page.goto("https://app.klingai.com/global/text-to-image/new") 
        
        print("⏳ Đang đợi giao diện tải xong...")
        try:
            page.wait_for_selector("div.ProseMirror", timeout=300000)
            time.sleep(2)
        except:
            print("⚠️ Web load chậm.")

        # --- BƯỚC 1: NHẬP PROMPT ---
        print("✍️  Đang nhập prompt...")
        try:
            editor_box = page.locator("div.ProseMirror").first
            editor_box.click()
            page.keyboard.press("Control+A")
            page.keyboard.press("Delete")
            page.keyboard.insert_text(prompt_text)
            print("✅ Đã nhập prompt.")
        except Exception as e:
            print(f"❌ Lỗi nhập liệu: {e}")
            browser.close()
            return []

        # --- BƯỚC 2: BẤM GENERATE ---
        print("👆 Đang tìm nút Generate...")
        try:
            generate_btn = page.locator("button").filter(has_text="Generate").last
            if generate_btn.is_visible():
                generate_btn.click()
                print("🚀 ĐÃ BẤM GENERATE!")
            else:
                print("⚠️ Không thấy nút Generate.")
                browser.close()
                return []
        except Exception:
            return []

        # --- BƯỚC 3: CHỜ XỬ LÝ ---
        GEN_STATUS_SELECTOR = "div:has-text('Generating...')"
        print("⏳ Đang chờ trạng thái 'Generating...' xuất hiện...")
        try:
            page.wait_for_selector(GEN_STATUS_SELECTOR, timeout=100000)
            print("   -> Đã bắt được trạng thái đang tạo!")
        except:
            print("⚠️ Không thấy dòng Generating.")

        print("🛑 Đang chờ trạng thái 'Generating...' BIẾN MẤT...")
        try:
            page.locator(GEN_STATUS_SELECTOR).first.wait_for(state="detached", timeout=1800000)
            print("🎉 Trạng thái Generating đã tắt -> ẢNH ĐÃ XONG!")
            time.sleep(5) 
        except Exception as e:
            print(f"❌ Quá thời gian chờ: {e}")
            browser.close()
            return []

        # --- BƯỚC 4: TÌM ẢNH & TẢI ---
        print("🔍 Đang tìm ảnh kết quả...")
        
        all_imgs = page.locator("img").all()
        target_img = None
        
        for img in all_imgs:
            try:
                if img.is_visible():
                    box = img.bounding_box()
                    if box and box['width'] > 150 and box['x'] > 350:
                        target_img = img
                        break 
            except:
                pass
        
        if target_img:
            target_img.scroll_into_view_if_needed()
            time.sleep(1)
            
            print("⚡ Click mở Modal...")
            try:
                target_img.click(force=True)
                time.sleep(3) 
            except Exception as e:
                print(f"   ⚠️ Lỗi click mở ảnh: {e}")

            print("⏳ Đang quét nút Download...")
            all_buttons = page.locator("button").all()
            found_dl_btn = None
            
            for btn in all_buttons:
                try:
                    if btn.is_visible() and "icon-download" in btn.inner_html():
                        found_dl_btn = btn
                        break
                except:
                    pass
            
            if found_dl_btn:
                print("      ⚡ PHÁT HIỆN NÚT DOWNLOAD! ĐANG BẤM...")
                
                try:
                    found_dl_btn.click(force=True)
                    
                    print("      ⏳ Đang đợi link thay đổi (kimg/s15-kling)...")
                    page.wait_for_url(lambda u: "kimg" in u or "s15-kling" in u, timeout=600000)
                    
                    image_url = page.url
                    print(f"      🔗 Link ảnh gốc: {image_url}")
                    
                    if not os.path.exists("downloads_img"):
                        os.makedirs("downloads_img")
                    
                    safe_name = clean_filename(prompt_text)
                    timestamp = int(time.time())
                    file_name = f"downloads_img/{safe_name}_{timestamp}.jpg"
                    
                    response = page.request.get(image_url, timeout=1200000)
                    with open(file_name, "wb") as f:
                        f.write(response.body())
                        
                    print(f"✅✅✅ TẢI THÀNH CÔNG! File: {file_name}")
                    downloaded_files.append(file_name)
                    
                    print("🔙 Đang quay lại trang Kling AI...")
                    page.go_back()
                    page.wait_for_load_state("domcontentloaded")
                    time.sleep(3) 

                except Exception as e_nav:
                    print(f"❌ Lỗi tải ảnh: {e_nav}")
                    try: page.go_back()
                    except: pass
            else:
                print("⚠️ Không tìm thấy nút Download.")
                page.keyboard.press("Escape")
        else:
            print("❌ Không tìm thấy ảnh nào.")

        print("😴 Bot ngủ 3s rồi tắt...")
        time.sleep(3)
        browser.close()
        
    return downloaded_files

if __name__ == "__main__":
    prompt = "A orange super sentai hero in a futuristic city, digital art"
    generate_image(prompt)