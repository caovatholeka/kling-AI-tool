from playwright.sync_api import sync_playwright
import time
import os

# Đường dẫn thư mục lưu Profile
# Lưu ý: Nên dùng đường dẫn tuyệt đối (Absolute Path) để tránh lỗi tạo thư mục lung tung
# Ví dụ: os.path.abspath("./kling_bot_profile_2") giúp lấy đường dẫn chuẩn trên máy bạn
USER_DATA_DIR = os.path.abspath("./kling_bot_profile_4")

def setup_profile():
    with sync_playwright() as p:
        print(f"📂 Đang dùng thư mục profile tại: {USER_DATA_DIR}")
        print("🚀 Đang khởi động trình duyệt...")
        
        # --- PHẦN QUAN TRỌNG ĐÃ SỬA ---
        browser = p.chromium.launch_persistent_context(
            user_data_dir=USER_DATA_DIR,
            headless=False, 
            channel="chrome",
            
            # 1. Tắt dòng thông báo "Chrome is being controlled..." (Google soi cái này rất kỹ)
            ignore_default_args=["--enable-automation"],
            
            # 2. Các tham số để ngụy trang thành trình duyệt thường
            args=[
                "--disable-blink-features=AutomationControlled", # Tắt cờ báo hiệu Robot
                "--start-maximized", # Mở full màn hình
                "--no-sandbox",
                # Giả lập User Agent của Windows 10 Chrome thật
                "--user-agent=Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/121.0.0.0 Safari/537.36"
            ]
        )
        
        # Persistent Context thường tự mở sẵn 1 tab trắng, ta lấy nó luôn thay vì new_page()
        page = browser.pages[0] if browser.pages else browser.new_page()

        # 3. Chèn Script JavaScript để xóa dấu vết "navigator.webdriver" trong console
        page.add_init_script("""
            Object.defineProperty(navigator, 'webdriver', {
                get: () => undefined
            });
        """)

        print("🔗 Đang truy cập Kling AI...")
        try:
            # Dùng domcontentloaded để load nhanh hơn
            page.goto("https://app.klingai.com/global/omni", wait_until="domcontentloaded", timeout=60000)
        except Exception as e:
            print(f"⚠️ Có lỗi nhỏ khi load trang (không sao, vẫn tiếp tục): {e}")

        print("\n" + "="*50)
        print("🔴 HÃY ĐĂNG NHẬP THỦ CÔNG NGAY BÂY GIỜ!")
        print("👉 Bạn hãy nhập Gmail/Pass và giải Captcha trên trình duyệt vừa mở.")
        print("⚠️ LƯU Ý: Nếu Google vẫn báo 'Trình duyệt không an toàn', hãy xem hướng dẫn 'Phương án B' bên dưới console.")
        print("="*50 + "\n")
        
        # Chờ người dùng thao tác
        input(">>> Sau khi đăng nhập xong và vào được giao diện chính, bấm ENTER tại đây để lưu và thoát...")
        
        browser.close()
        print("✅ Đã lưu Profile thành công! Lần sau chạy tool chính sẽ không cần đăng nhập nữa.")

if __name__ == "__main__":
    setup_profile()