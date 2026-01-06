# server.py (sửa)
import os
import base64
import requests
import pathlib
import time
import subprocess
import webbrowser
from flask import Flask, render_template, request
from flask_socketio import SocketIO, emit

# --- CẤU HÌNH ---
SAVE_FOLDER = r"C:\Users\DAT2k3\Documents\KlingAI tool\Veo3 tool\video download"
SERVER_PORT = 5000
SHORTCUT_PATH = r"C:\Users\DAT2k3\Desktop\Veo (ntbtmmo1.io.vn) - Chrome.lnk"
TARGET_URL = "https://labs.google/fx/tools/flow"
CHROME_PATH = r"C:\Program Files\Google\Chrome\Application\chrome.exe"

if not os.path.exists(SAVE_FOLDER):
    os.makedirs(SAVE_FOLDER)

def open_chrome_with_shortcut():
    try:
        subprocess.Popen(SHORTCUT_PATH, shell=True)
        print("Đã mở shortcut Chrome riêng với profile và URL.")
    except Exception as e:
        print(f"Lỗi khi mở shortcut: {e}")

# mở shortcut 1 lần khi server start (nếu bạn muốn)
open_chrome_with_shortcut()

app = Flask(__name__)
app.config['SECRET_KEY'] = 'secret_spy_key'
socketio = SocketIO(app, cors_allowed_origins='*', async_mode='eventlet', max_http_buffer_size=200000000)

current_pending_job = None
# ============ CHỈ GỬI LỆNH TẠO PROJECT MỘT LẦN =============
project_init_sent = False

@app.route('/')
def index():
    return render_template('index.html')

@socketio.on('connect')
def handle_connect():
    print(f"🔗 MỘT ĐIỆP VIÊN VỪA KẾT NỐI!")
    emit('S_LOG', {'msg': 'Kết nối thành công!'}, broadcast=True)
    # không auto gửi S_INIT_NEW_PROJECT ở đây nữa
    # extension sẽ gửi C_EXTENSION_READY khi full-initialized

# Extension báo sẵn sàng -> server chỉ gửi 1 lần
@socketio.on("C_EXTENSION_READY")
def handle_extension_ready():
    global project_init_sent
    if project_init_sent:
        print("🧠 Extension báo sẵn sàng nhưng project init đã gửi trước đó. Bỏ qua.")
        return

    print("🧠 Extension báo đã sẵn sàng → gửi lệnh tạo project")
    socketio.emit('S_INIT_NEW_PROJECT', {'reason': 'server_start_or_extension_ready'})
    project_init_sent = True

# 1. NHẬN LỆNH TỪ UI
@socketio.on('UI_CMD_START')
def handle_ui_command(data):
    global current_pending_job
    num_images = len(data.get('images', []))
    print(f"📢 SERVER NHẬN LỆNH: '{data.get('prompt')[:20]}...' + {num_images} ảnh.")
    current_pending_job = data
    socketio.emit('S_NEW_JOB_AVAILABLE')

# 2. EXTENSION HỎI VIỆC
@socketio.on('C_ASK_FOR_JOB')
def handle_ask_for_job():
    global current_pending_job
    if current_pending_job:
        print("📦 Extension đang đòi việc -> Gửi dữ liệu ngay!")
        socketio.emit('S_DO_JOB', current_pending_job)
        # job sẽ tiếp tục được giữ đến khi extension emit C_ACK_JOB
    else:
        # no job
        pass

# 3. XÁC NHẬN ĐÃ NHẬN VIỆC
@socketio.on('C_ACK_JOB')
def handle_ack_job():
    global current_pending_job
    print("✅ Extension báo đã nhận việc thành công. Xóa bộ nhớ đệm.")
    current_pending_job = None

@socketio.on('C_LOG_STATUS')
def handle_spy_log(data):
    print(f"🕵️ [SPY]: {data.get('msg')}")
    socketio.emit('UI_UPDATE_LOG', data)

@socketio.on('C_PONG')
def handle_pong():
    pass

# ----------------- OPTIONAL: download test / blob handlers -----------------
# (nếu bạn đã thêm trước đó, giữ; nếu chưa, có thể thêm sau)
@socketio.on("C_DOWNLOAD_TEST_RESULT")
def handle_download_test_result(data):
    url = data.get("url")
    no_cred = data.get("noCred", {})
    with_cred = data.get("withCred", {})
    print("\n================ DOWNLOAD LINK TEST =================")
    print(f"🔗 URL: {url}")
    print("🧪 Test KHÔNG cookie (server / public):")
    print(f"   ok={no_cred.get('ok')} | status={no_cred.get('status')} | type={no_cred.get('contentType')}")
    print("🧪 Test CÓ cookie (browser session):")
    print(f"   ok={with_cred.get('ok')} | status={with_cred.get('status')} | type={with_cred.get('contentType')}")
    if no_cred.get("ok"):
        print("✅ KẾT LUẬN: Link có thể tải TRỰC TIẾP từ server (không cần cookie)")
    elif with_cred.get("ok"):
        print("⚠️ KẾT LUẬN: Link BẮT BUỘC cần cookie → phải tải qua browser")
    else:
        print("❌ KẾT LUẬN: Link KHÔNG tải được (có thể hết hạn hoặc lỗi quyền)")
    print("====================================================\n")

if __name__ == '__main__':
    print(f"🚀 SERVER V11 (PERSISTENT MODE) CHẠY TẠI: http://localhost:{SERVER_PORT}")
    socketio.run(app, port=SERVER_PORT, debug=False)
