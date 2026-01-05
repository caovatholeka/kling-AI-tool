import os
import base64
import time
import subprocess
import webbrowser  # Giữ nhưng không dùng fallback nữa
from flask import Flask, render_template, request
from flask_socketio import SocketIO, emit

# --- CẤU HÌNH ---
SAVE_FOLDER = r"C:\Users\DAT2k3\Documents\KlingAI tool\Veo3 tool\video download"
SERVER_PORT = 5000
SHORTCUT_PATH = r"C:\Users\DAT2k3\Desktop\Veo (ntbtmmo1.io.vn) - Chrome.lnk"
TARGET_URL = "https://labs.google/fx/tools/flow"
CHROME_PATH = r"C:\Program Files\Google\Chrome\Application\chrome.exe"  # Thêm định nghĩa để tránh lỗi (nếu cần dùng sau)

if not os.path.exists(SAVE_FOLDER): os.makedirs(SAVE_FOLDER)

def open_chrome_with_shortcut():
    try:
        # Chạy file shortcut như lệnh shell
        subprocess.Popen(SHORTCUT_PATH, shell=True)
        print("Đã mở shortcut Chrome riêng với profile và URL.")
    except Exception as e:
        print(f"Lỗi khi mở shortcut: {e}")

# Gọi hàm mở shortcut (giữ nguyên, chỉ mở 1 lần)
open_chrome_with_shortcut()

app = Flask(__name__)
app.config['SECRET_KEY'] = 'secret_spy_key'
# Buffer 200MB
socketio = SocketIO(app, cors_allowed_origins='*', async_mode='eventlet', max_http_buffer_size=200000000)

current_pending_job = None 
project_init_sent = False
# Xóa hàm open_chrome_automatically() vì không cần nữa (đã mở từ shortcut)
# Nếu cần fallback, có thể thêm lại nhưng dùng shortcut để nhất quán

@app.route('/')
def index():
    return render_template('index.html')

@socketio.on('connect')
def handle_connect():
    global project_init_sent
    print(f"🔗 MỘT ĐIỆP VIÊN VỪA KẾT NỐI!")
    emit('S_LOG', {'msg': 'Kết nối thành công!'}, broadcast=True)

    if not project_init_sent:
        print("🧱 Gửi lệnh tạo project mới (server start)")
        socketio.emit('S_INIT_NEW_PROJECT', {
            'reason': 'server_restart'
        })
        project_init_sent = True

# 1. NHẬN LỆNH TỪ UI
@socketio.on('UI_CMD_START')
def handle_ui_command(data):
    global current_pending_job
    num_images = len(data.get('images', []))
    print(f"📢 SERVER NHẬN LỆNH: '{data.get('prompt')[:20]}...' + {num_images} ảnh.")
    
    current_pending_job = data
    socketio.emit('S_NEW_JOB_AVAILABLE')

# 2. EXTENSION HỎI VIỆC (V11: Sẽ được gọi liên tục)
@socketio.on('C_ASK_FOR_JOB')
def handle_ask_for_job():
    global current_pending_job
    if current_pending_job:
        print("📦 Extension đang đòi việc -> Gửi dữ liệu ngay!")
        socketio.emit('S_DO_JOB', current_pending_job)
        # KHÔNG XÓA JOB NGAY, để phòng trường hợp Extension chưa nhận được
        # Ta sẽ xóa job khi Extension báo "Đã nhận" (C_ACK_JOB)
    else:
        # Nếu không có việc, im lặng hoặc báo không có
        pass

# 3. XÁC NHẬN ĐÃ NHẬN VIỆC (MỚI)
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
def handle_pong(): pass

if __name__ == '__main__':
    # Xóa lời gọi open_chrome_automatically() để tránh mở thừa
    print(f"🚀 SERVER V11 (PERSISTENT MODE) CHẠY TẠI: http://localhost:{SERVER_PORT}")
    socketio.run(app, port=SERVER_PORT, debug=False)  # Set debug=False để tránh mở tab thừa