import os
import requests
import subprocess
import re
import unicodedata
import base64
from datetime import datetime
from flask import Flask, render_template, request, jsonify, send_from_directory
from flask_socketio import SocketIO, emit
from flasgger import Swagger, swag_from

# --- CẤU HÌNH HỆ THỐNG ---
SAVE_FOLDER = r"C:\Users\DAT2k3\Documents\KlingAI tool\Veo3 tool\video download"
SERVER_PORT = 5000
TARGET_URL = "https://labs.google/fx/tools/flow"
CHROME_PATH = r"C:\Program Files\Google\Chrome\Application\chrome.exe"
SHORTCUT_PATH = r"C:\Users\DAT2k3\Desktop\Dialil - Chrome.lnk" # Giữ lại tham chiếu này nếu cần

# --- CẤU HÌNH API BÊN THỨ 3 ---
# Link này server sẽ gọi vào khi video làm xong
WEBHOOK_URL_3RD = "https://partner.com/api/callback" 

if not os.path.exists(SAVE_FOLDER):
    os.makedirs(SAVE_FOLDER)

# --- HÀM HỖ TRỢ ĐẶT TÊN FILE (Slugify) ---
def slugify(value, allow_unicode=False):
    value = str(value)
    if allow_unicode:
        value = unicodedata.normalize('NFKC', value)
    else:
        value = unicodedata.normalize('NFKD', value).encode('ascii', 'ignore').decode('ascii')
    value = re.sub(r'[^\w\s-]', '', value.lower())
    return re.sub(r'[-\s]+', '_', value).strip('-_')

# --- MỞ CHROME (LOGIC CŨ - GIỮ NGUYÊN) ---
def open_chrome_auto():
    print(f"🌍 Đang mở Chrome truy cập: {TARGET_URL}")
    try:
        # Gọi thẳng file chrome.exe để mở URL (Ổn định nhất)
        subprocess.Popen([CHROME_PATH, TARGET_URL])
    except Exception as e:
        print(f"❌ Lỗi khi mở Chrome: {e}")
        print("👉 Bạn hãy tự mở trình duyệt và vào trang: https://labs.google/fx/tools/flow")

# Tự động mở Chrome khi chạy server
open_chrome_auto()

app = Flask(__name__)
app.config['SECRET_KEY'] = 'secret_spy_key'

# --- CẤU HÌNH SWAGGER UI (MỚI) ---
app.config['SWAGGER'] = {
    'title': 'Veo AI Automation API',
    'uiversion': 3,
    'description': 'API tự động hóa tạo video từ Google Veo. Hỗ trợ Upload ảnh & Text.'
}
swagger = Swagger(app)

socketio = SocketIO(app, cors_allowed_origins='*', async_mode='eventlet', max_http_buffer_size=200000000)

# --- TRẠNG THÁI JOB ---
current_pending_job = None
current_processing_info = {} 
project_init_sent = False
global_job_id = 0

# =======================================================
#  PHẦN 1: API CHO BÊN THỨ 3 (CÓ UPLOAD ẢNH) - [TÍNH NĂNG MỚI]
# =======================================================

@app.route('/api/v1/generate', methods=['POST'])
@swag_from({
    'tags': ['Automation'],
    'summary': 'Gửi yêu cầu tạo video (Text hoặc Image-to-Video)',
    'consumes': ['multipart/form-data'],
    'parameters': [
        {
            'name': 'prompt',
            'in': 'formData',
            'type': 'string',
            'required': True,
            'description': 'Mô tả video muốn tạo'
        },
        {
            'name': 'images',
            'in': 'formData',
            'type': 'file',
            'required': False,
            'description': 'Upload ảnh đầu vào (Chọn nhiều file)'
        },
        {
            'name': 'webhook_url',
            'in': 'formData',
            'type': 'string',
            'description': 'URL để nhận kết quả khi xong (tùy chọn)'
        }
    ],
    'responses': {
        200: {
            'description': 'Yêu cầu thành công',
            'schema': {
                'properties': {
                    'status': {'type': 'string'},
                    'job_id': {'type': 'integer'},
                    'image_count': {'type': 'integer'}
                }
            }
        }
    }
})
def api_generate_video():
    global current_pending_job, global_job_id, current_processing_info
    
    # 1. Lấy Prompt
    prompt = request.form.get('prompt')
    webhook = request.form.get('webhook_url', WEBHOOK_URL_3RD)
    
    if not prompt:
        return jsonify({"error": "Missing prompt"}), 400
    
    # 2. Xử lý Ảnh Upload (Chuyển sang Base64 để gửi xuống Extension)
    uploaded_files = request.files.getlist('images')
    images_base64 = []

    if uploaded_files:
        print(f"📸 API nhận được {len(uploaded_files)} ảnh upload.")
        for f in uploaded_files:
            if f.filename == '': continue
            file_content = f.read()
            b64_str = base64.b64encode(file_content).decode('utf-8')
            mime_type = f.content_type or "image/png"
            full_b64 = f"data:{mime_type};base64,{b64_str}"
            images_base64.append(full_b64)
    
    global_job_id += 1
    
    # 3. Đóng gói Job Data (Cấu trúc này extension Content.js đã hiểu)
    job_data = {
        'prompt': prompt,
        'images': images_base64 
    }
    
    current_pending_job = job_data
    
    # Lưu metadata để lát nữa đổi tên file
    current_processing_info = {
        'id': global_job_id,
        'prompt': prompt,
        'webhook': webhook
    }
    
    socketio.emit('S_NEW_JOB_AVAILABLE')
    
    print(f"📢 [API] Nhận lệnh ID #{global_job_id}: {prompt[:30]}... ({len(images_base64)} ảnh)")
    
    return jsonify({
        "status": "queued",
        "job_id": global_job_id,
        "message": "Đã thêm vào hàng đợi.",
        "image_count": len(images_base64)
    })

# Endpoint tải file (Để bên thứ 3 tải video về)
@app.route('/download/<path:filename>', methods=['GET'])
def download_file(filename):
    return send_from_directory(SAVE_FOLDER, filename)

# =======================================================
#  PHẦN 2: CÁC LOGIC CỐT LÕI (GIỮ NGUYÊN TỪ CODE CŨ)
# =======================================================

@app.route('/')
def index():
    return render_template('index.html')

@socketio.on('connect')
def handle_connect():
    print(f"🔗 MỘT ĐIỆP VIÊN VỪA KẾT NỐI!")
    emit('S_LOG', {'msg': 'Kết nối thành công!'}, broadcast=True)

@socketio.on("C_EXTENSION_READY")
def handle_extension_ready():
    print("📢 [SERVER] ĐÃ NHẬN ĐƯỢC GÓI TIN TỪ CLIENT!")
    print("🧠 Extension báo đã sẵn sàng → gửi lệnh tạo project")
    socketio.emit('S_INIT_NEW_PROJECT', {'reason': 'startup'})
    project_init_sent = True

# Handler cho Web Local (Vẫn giữ để bạn test tay)
@socketio.on('UI_CMD_START')
def handle_ui_command(data):
    global current_pending_job, global_job_id, current_processing_info
    global_job_id += 1
    
    prompt = data.get('prompt')
    # Data từ UI Local đã có sẵn ảnh dạng base64 rồi, không cần convert
    current_pending_job = data 
    
    current_processing_info = {
        'id': global_job_id,
        'prompt': prompt,
        'webhook': WEBHOOK_URL_3RD
    }
    
    print(f"📢 [UI] Nhận lệnh Local: '{prompt[:20]}...'")
    socketio.emit('S_NEW_JOB_AVAILABLE')

@socketio.on('C_ASK_FOR_JOB')
def handle_ask_for_job():
    global current_pending_job
    if current_pending_job:
        print("📦 Extension đang đòi việc -> Gửi dữ liệu ngay!")
        socketio.emit('S_DO_JOB', current_pending_job)
    else:
        pass

@socketio.on('C_ACK_JOB')
def handle_ack_job():
    global current_pending_job
    print("✅ Extension báo đã nhận việc. Xóa bộ nhớ đệm.")
    current_pending_job = None

@socketio.on('C_LOG_STATUS')
def handle_spy_log(data):
    print(f"🕵️ [SPY]: {data.get('msg')}")
    socketio.emit('UI_UPDATE_LOG', data)

@socketio.on('C_PONG')
def handle_pong(): pass

# =======================================================
#  PHẦN 3: XỬ LÝ KẾT QUẢ (TẢI VỀ + ĐỔI TÊN + WEBHOOK)
# =======================================================

@socketio.on('C_JOB_COMPLETE')
def handle_job_complete(data):
    global current_processing_info
    
    raw_url = data.get('url')
    if not raw_url: return

    # 1. Làm sạch Link (Logic cũ)
    clean_url = raw_url.split('"')[0].split(' ')[0] 
    
    job_id = current_processing_info.get('id', 0)
    prompt = current_processing_info.get('prompt', 'unknown')
    webhook = current_processing_info.get('webhook', WEBHOOK_URL_3RD)
    
    # 2. Tạo tên file đẹp (Thêm ID và Prompt vào tên file)
    safe_name = slugify(" ".join(prompt.split()[:8]))
    timestamp = datetime.now().strftime("%Y%m%d")
    filename = f"{job_id}_{timestamp}_{safe_name}.mp4"
    save_path = os.path.join(SAVE_FOLDER, filename)

    print(f"⬇️ Đang tải về: {filename}")
    socketio.emit('UI_UPDATE_LOG', {'msg': f"⬇️ Đang tải: {filename}", 'step': 8})

    try:
        # 3. Tải file về máy (Logic cũ: Stream download)
        with requests.get(clean_url, stream=True) as r:
            r.raise_for_status()
            with open(save_path, 'wb') as f:
                for chunk in r.iter_content(chunk_size=8192): 
                    f.write(chunk)
        
        print(f"✅ ĐÃ LƯU FILE: {save_path}")
        socketio.emit('UI_UPDATE_LOG', {'msg': f"✅ Tải thành công: {filename}", 'step': 9})
        
        # 4. Tạo Link Public (MỚI)
        MY_PUBLIC_DOMAIN = "hhttps://furthermost-uncalcined-ember.ngrok-free.dev" # <--- DÁN LINK NGROK VÀO ĐÂY
        
        # Nếu chưa chạy ngrok thì dùng localhost
        if "xxxx" in MY_PUBLIC_DOMAIN: 
             base_url = f"http://localhost:{SERVER_PORT}"
        else:
             base_url = MY_PUBLIC_DOMAIN

        download_link = f"{base_url}/download/{filename}"
        
        # 5. Gửi Webhook báo cáo cho bên thứ 3 (MỚI)
        print(f"🚀 Đang gửi Webhook tới: {webhook}")
        try:
            requests.post(webhook, json={
                "status": "success",
                "job_id": job_id,
                "prompt": prompt,
                "download_url": download_link
            }, timeout=5)
            print("✅ Đã bắn Webhook thành công!")
        except Exception as w_err:
            print(f"⚠️ Không gọi được Webhook (Không sao, file đã lưu): {w_err}")
            
    except Exception as e:
        print(f"❌ Lỗi xử lý file: {e}")
        socketio.emit('UI_UPDATE_LOG', {'msg': f"❌ Lỗi: {str(e)}", 'type': 'error'})

@socketio.on('C_JOB_FAILED')
def handle_job_failed(data):
    global pending_job_data, current_full_job_data, current_processing_info
    
    reason = data.get('reason', 'unknown')
    job_id = current_processing_info.get('id', 'unknown')
    
    print(f"\n❌ [FAILED - JOB #{job_id}] Lý do: {reason}")
    print("🛑 Đã dừng quy trình. Vui lòng kiểm tra và gửi lại lệnh bằng tay.")
    
    # Gửi thông báo lỗi lên giao diện UI Local (để bạn biết mà bấm lại)
    socketio.emit('UI_UPDATE_LOG', {
        'msg': f"❌ LỖI NGHIÊM TRỌNG: {reason}. Đã dừng Job. Hãy kiểm tra và thử lại sau.", 
        'type': 'error',
        'step': 99
    })

    # XÓA SẠCH DỮ LIỆU ĐANG CHẠY (Không lưu lại để Retry nữa)
    current_full_job_data = None 
    pending_job_data = None
    
    # Nếu bạn có Webhook, có thể bắn tin báo lỗi cho bên thứ 3 biết
    webhook = current_processing_info.get('webhook')
    if webhook:
        try:
            requests.post(webhook, json={
                "status": "failed",
                "job_id": job_id,
                "error": reason
            }, timeout=5)
        except: pass

if __name__ == '__main__':
    print(f"🚀 SERVER V16 (FULL API + SWAGGER + LOGIC CŨ) CHẠY TẠI: http://localhost:{SERVER_PORT}")
    print(f"📄 TÀI LIỆU API: http://localhost:{SERVER_PORT}/apidocs")
    socketio.run(app, port=SERVER_PORT, debug=False)