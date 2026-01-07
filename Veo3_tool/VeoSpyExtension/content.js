// =========================================================
// VEO SPY AGENT V11 - KIÊN TRÌ (STABLE PATCH)
// - Fix summary:
//   * safeClickAndReport: no recursion, single log + single attempted click
//   * openIngredientUploadUI: try candidates one-by-one, accept only when input[type=file] appears
//   * clearAllThumbnails: send summary log, avoid spam
//   * createNewProjectFlow: extra fallbacks (text-only match), better waits
//   * emit C_EXTENSION_READY once per page load
// =========================================================

if (window.__VEO_SPY_LOADED__) {
  console.log("🕵️ VEO SPY: already loaded — skipping duplicate injection.");
} else {
  window.__VEO_SPY_LOADED__ = true;

  (async function VEO_SPY_MAIN() {
    console.log("🕵️ VEO SPY V11: Persistent Connection Mode!");

    const socket = io("https://furthermost-uncalcined-ember.ngrok-free.dev/", {
      // <--- NHỚ DÁN LINK NGROK CỦA BẠN VÀO ĐÂY
      transports: ["polling", "websocket"],
      reconnection: true,
      reconnectionAttempts: 10,
      extraHeaders: {
        "ngrok-skip-browser-warning": "true",
      },
    });
    let JOB_RECEIVED = false;
    let PROJECT_READY = false;
    let askInterval = null;

    socket.on("connect", () => {
      socket.emit("C_LOG_STATUS", { msg: "Điệp viên V11 kết nối!", step: 0 });
      JOB_RECEIVED = false;
      askForJob();

      // Emit extension ready once (server will handle single-send logic)
      console.log("📡 Gửi tín hiệu C_EXTENSION_READY...");
      socket.emit("C_EXTENSION_READY");
      console.log("📡 [CLIENT] Đã gửi lệnh đi (Sau dòng emit)");
      socket.on("S_NEW_JOB_AVAILABLE", () => {
        if (!JOB_RECEIVED) askForJob();
      });
    });

    function askForJob() {
      // periodic ask (server expects C_ASK_FOR_JOB)
      socket.emit("C_ASK_FOR_JOB");
    }

    // ---------------- safe click (single log + click) ----------------
    // [SỬA] Cập nhật hàm này để gọi humanClick
    async function safeClickAndReport(el, label = "UNKNOWN") {
      if (!el) return;

      // Log như cũ
      let info = { label, tag: el.tagName };
      socket.emit("C_LOG_STATUS", {
        msg: `🚨 SAFE_CLICK (Human): ${label}`,
        step: 0,
        type: "debug",
      });

      // GỌI HÀM HUMAN CLICK (Thay vì el.click() thẳng)
      await humanClick(el);
    }

    // ---------------- robust getIngredientItems ----------------
    function getIngredientItems() {
      const results = new Set();
      try {
        const els = Array.from(
          document.querySelectorAll(
            '[data-testid*="ingredient"], [class*="ingredient"]'
          )
        );
        for (const e of els) {
          try {
            const r = e.getBoundingClientRect();
            if (r.width > 30 && r.height > 20) results.add(e);
          } catch (e) {}
        }
      } catch (e) {}
      try {
        const btns = Array.from(
          document.querySelectorAll("button, div[role='button']")
        );
        for (const btn of btns) {
          try {
            const icon = btn.querySelector(
              "i, span.google-symbols, span.material-icons"
            );
            if (icon && (icon.textContent || "").trim() === "close") {
              const r = btn.getBoundingClientRect();
              if (r.width > 30 && r.height > 20) results.add(btn);
            }
          } catch (e) {}
        }
      } catch (e) {}
      return Array.from(results);
    }

    // ---------------- socket handlers ----------------
    socket.on("S_INIT_NEW_PROJECT", async (data) => {
      socket.emit("C_LOG_STATUS", {
        msg: "🧱 Đang tạo project mới...",
        step: 0,
      });
      try {
        await createNewProjectFlow();
        PROJECT_READY = true;
        socket.emit("C_LOG_STATUS", {
          msg: "🆕 Project mới đã sẵn sàng!",
          step: 0,
        });
      } catch (e) {
        console.error(e);
        socket.emit("C_LOG_STATUS", {
          msg: `❌ Tạo project mới thất bại: ${e.message}`,
          type: "error",
        });
      }
    });

    socket.on("S_DO_JOB", async (data) => {
      if (!PROJECT_READY) {
        socket.emit("C_LOG_STATUS", {
          msg: "⏳ Project chưa sẵn sàng, đang chờ...",
          step: 0,
        });
        return;
      }
      if (JOB_RECEIVED) return;
      JOB_RECEIVED = true;
      clearInterval(askInterval);
      socket.emit("C_ACK_JOB");
      socket.emit("C_LOG_STATUS", {
        msg: "✅ Đã nhận gói dữ liệu. Bắt đầu!",
        step: 1,
      });
      await executeCommand(data);
      JOB_RECEIVED = false;
      askForJob();
    });

    setInterval(() => socket.emit("C_PONG"), 5000);

    // ---------------- main executor ----------------
    async function executeCommand(data) {
      try {
        const prompt = data.prompt;
        const images = data.images;
        const targetMode =
          images && images.length > 0
            ? "Ingredients to Video"
            : "Text to Video";
        await ensureModeRadix(targetMode);
        await sleep(4000);

        if (images && images.length > 0) {
          const ok = await openIngredientUploadUI();
          await sleep(800);
          if (!ok) {
            socket.emit("C_LOG_STATUS", {
              msg: "❌ Không mở được UI upload (vui lòng mở thủ công).",
              step: 0,
              type: "error",
            });
            return;
          }
        }

        if (images && images.length > 0) {
          socket.emit("C_LOG_STATUS", {
            msg: `📸 Bắt đầu upload ${images.length} ảnh...`,
            step: 1,
          });
          const fileList = await base64ToFileArray(images);
          await clearAllThumbnails();
          forceResetAllFileInputs();
          await sleep(150);

          for (let i = 0; i < fileList.length; i++) {
            const file = fileList[i];
            const opened = await openIngredientUploadUI();
            await sleep(1000);
            if (!opened) {
              socket.emit("C_LOG_STATUS", {
                msg: "❌ UI upload không mở được trước khi upload file.",
                step: 0,
                type: "error",
              });
              break;
            }
            const beforeCount = getIngredientItems().length;
            const fileInput = await getVisibleFileInput(2000);
            if (!fileInput) {
              socket.emit("C_LOG_STATUS", {
                msg: "❌ Không tìm thấy input file (UI upload có thể chưa mở).",
                step: 0,
                type: "error",
              });
              break;
            }

            // unique filename
            const uniqueName = `upload_${Date.now()}_${Math.floor(
              Math.random() * 1e6
            )}_${file.name}`;
            const uniqueFile = new File([file], uniqueName, {
              type: file.type,
            });

            const dt = new DataTransfer();
            dt.items.add(uniqueFile);
            try {
              fileInput.files = dt.files;
              fileInput.dispatchEvent(new Event("change", { bubbles: true }));
            } catch (e) {
              try {
                Object.defineProperty(fileInput, "files", {
                  value: dt.files,
                  writable: false,
                });
                fileInput.dispatchEvent(new Event("change", { bubbles: true }));
              } catch (e2) {
                console.warn("Could not set fileInput.files directly", e2);
              }
            }

            socket.emit("C_LOG_STATUS", {
              msg: `✅ Đã chọn ảnh ${i + 1} (${uniqueName})`,
              step: 1,
            });

            await sleep(700);
            const cropBtn = findButtonByText("Crop and Save");
            if (cropBtn) {
              safeClickAndReport(cropBtn, "CROP_AND_SAVE");
              socket.emit("C_LOG_STATUS", { msg: "✂️ Đang crop...", step: 1 });
              await sleep(1300);
            }

            socket.emit("C_LOG_STATUS", {
              msg: `⏳ Đang chờ ảnh ${i + 1} được thêm vào Ingredients...`,
              step: 1,
            });
            const ok = await waitForIngredientIncrease(beforeCount, 35000);
            if (!ok) {
              socket.emit("C_LOG_STATUS", {
                msg: `⚠️ Ảnh ${
                  i + 1
                } có thể chưa được thêm (captcha/rate-limit). Bỏ qua job.`,
                step: 0,
                type: "warning",
              });
              break;
            }

            socket.emit("C_LOG_STATUS", {
              msg: `🆗 Ảnh ${i + 1} OK!`,
              step: 1,
            });
            await sleep(400);
          }

          const allOk = await waitForImageLoadSuccess(images.length, 90);
          if (!allOk) {
            socket.emit("C_LOG_STATUS", {
              msg: "⚠️ Một hoặc vài ảnh có thể chưa đầy đủ khi bấm Create.",
              step: 0,
            });
          }
        }

        // prompt
        socket.emit("C_LOG_STATUS", { msg: "✍️ Đang nhập Prompt...", step: 2 });
        const inputBox = document.getElementById(
          "PINHOLE_TEXT_AREA_ELEMENT_ID"
        );
        if (inputBox) {
          inputBox.value = "";
          inputBox.dispatchEvent(new Event("input", { bubbles: true }));
          await simulateTyping(inputBox, prompt);
          await sleep(1200);
        }

        // create
        socket.emit("C_LOG_STATUS", {
          msg: "👆 Đang tìm nút Create...",
          step: 3,
        });
        const createBtn = findButtonByText("Create");
        if (createBtn) {
          socket.emit("C_LOG_STATUS", {
            msg: "⏳ Chờ 4s cho giống người...",
            step: 3,
          });
          await sleep(randomDelay(3000, 5000));
          if (createBtn.disabled) {
            socket.emit("C_LOG_STATUS", {
              msg: "⏳ Chờ nút Create sáng...",
              step: 3,
            });
            await sleep(3000);
          }
          safeClickAndReport(createBtn, "CREATE_BUTTON");
          socket.emit("C_LOG_STATUS", {
            msg: "🚀 ĐÃ BẤM CREATE! Chuyển sang chế độ theo dõi...", // Sửa text log 1 chút
            step: 4,
          });

          await waitForGenerationAndExtract();
        } else {
          socket.emit("C_LOG_STATUS", {
            msg: "❌ Không tìm thấy nút Create!",
            type: "error",
          });
        }
      } catch (e) {
        console.error(e);
        socket.emit("C_LOG_STATUS", {
          msg: `❌ CRASH: ${e.message}. Đang reload trang để reset...`, // Sửa text log
          type: "error",
        });
        socket.emit("C_JOB_FAILED", { reason: e.message });

        // [QUAN TRỌNG] Tự động F5 sau 5 giây để xóa lỗi/popup của Google
        setTimeout(() => {
          console.log("♻️ RELOADING PAGE...");
          location.reload();
        }, 5000);
      }
    }

    // ================= Helpers =================
    async function ensureModeRadix(targetModeText) {
      const modeBtn = document.querySelector("button[role='combobox']");
      if (!modeBtn || modeBtn.innerText.includes(targetModeText)) return;
      await humanClick(modeBtn);
      await sleep(800);
      const allDivs = document.body.querySelectorAll(
        'div[role="option"], div[role="menuitem"], span'
      );
      for (const el of allDivs) {
        if (
          el.innerText &&
          el.innerText.trim() === targetModeText &&
          isElementVisible(el)
        ) {
          if (el !== modeBtn && !modeBtn.contains(el)) {
            await humanClick(el);
            await sleep(800);
            return;
          }
        }
      }
      try {
        modeBtn.click();
      } catch (e) {}
    }

    async function waitForIngredientIncrease(beforeCount, timeoutMs = 25000) {
      if (getIngredientItems().length > beforeCount) return true;
      const start = Date.now();
      return await new Promise((resolve) => {
        const observer = new MutationObserver(() => {
          const nowCount = getIngredientItems().length;
          if (nowCount > beforeCount) {
            observer.disconnect();
            resolve(true);
          }
        });
        observer.observe(document.body, { childList: true, subtree: true });
        setTimeout(() => {
          observer.disconnect();
          resolve(false);
        }, timeoutMs);
      });
    }
    function randomDelay(min, max) {
      return Math.floor(Math.random() * (max - min + 1) + min);
    }
    async function humanClick(element) {
      if (!element) return;

      // 1. Cuộn tới (giả vờ nhìn)
      element.scrollIntoView({ behavior: "smooth", block: "center" });
      await sleep(randomDelay(300, 700));

      // 2. Di chuột vào
      element.dispatchEvent(new MouseEvent("mouseover", { bubbles: true }));
      await sleep(randomDelay(100, 300));

      // 3. Nhấn chuột xuống (Mousedown)
      element.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
      await sleep(randomDelay(50, 150)); // Giữ chuột một chút

      // 4. Nhả chuột ra (Mouseup)
      element.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));

      // 5. Click thực sự
      try {
        element.click();
      } catch (e) {
        element.dispatchEvent(new MouseEvent("click", { bubbles: true }));
      }
    }

    async function waitForImageLoadSuccess(expectedCount = 1, timeoutSec = 60) {
      let attempts = 0;
      const max = timeoutSec;
      while (attempts < max) {
        const closeIcons = Array.from(
          document.querySelectorAll(
            "i, span.material-icons, span.google-symbols"
          )
        ).filter((el) => (el.textContent || "").trim() === "close");
        if (closeIcons.length >= expectedCount) return true;
        const captcha = document.querySelector(
          '[data-sitekey], .g-recaptcha, iframe[src*="recaptcha"]'
        );
        if (captcha) {
          socket.emit("C_LOG_STATUS", {
            msg: "⚠️ reCAPTCHA detected on page (may block upload).",
            step: 0,
            type: "warning",
          });
        }
        await sleep(1000);
        attempts++;
      }
      return false;
    }

    function findButtonByText(text) {
      for (const btn of document.querySelectorAll("button")) {
        try {
          if ((btn.innerText || "").includes(text)) return btn;
        } catch (e) {}
      }
      return null;
    }
    function findButtonByIcon(iconName) {
      for (const icon of document.querySelectorAll(
        "i, span.material-icons, span.google-symbols"
      )) {
        try {
          if ((icon.textContent || "").trim() === iconName)
            return icon.closest("button");
        } catch (e) {}
      }
      return null;
    }
    function findButtonByTextOrIcon(text, icon) {
      let btn = findButtonByText(text);
      if (!btn) btn = findButtonByIcon(icon);
      return btn;
    }
    function isElementVisible(el) {
      if (!el) return false;
      try {
        const style = window.getComputedStyle(el);
        if (
          style.display === "none" ||
          style.visibility === "hidden" ||
          parseFloat(style.opacity) === 0
        )
          return false;
        const r = el.getBoundingClientRect();
        if (r.width === 0 && r.height === 0) return false;
      } catch (e) {}
      return true;
    }

    async function simulateTyping(element, text) {
      element.focus();
      const setter = Object.getOwnPropertyDescriptor(
        window.HTMLTextAreaElement.prototype,
        "value"
      ).set;
      setter.call(element, text);
      element.dispatchEvent(new Event("input", { bubbles: true }));
    }

    async function base64ToFileArray(b64) {
      const files = [];
      for (let i = 0; i < b64.length; i++) {
        try {
          // Fetch blob để lấy dữ liệu gốc
          const res = await fetch(b64[i]);
          const blob = await res.blob();

          // [QUAN TRỌNG] Lấy đúng loại file thật (VD: image/jpeg)
          const realType = blob.type || "image/png";

          // Đặt đuôi file khớp với loại file
          let extension = "png";
          if (realType.includes("jpeg") || realType.includes("jpg"))
            extension = "jpg";
          else if (realType.includes("webp")) extension = "webp";

          const fileName = `upload_${Date.now()}_${i}.${extension}`;

          // Tạo file với đúng type thật -> Google sẽ không chặn 403
          files.push(new File([blob], fileName, { type: realType }));
        } catch (e) {
          console.error("Lỗi convert ảnh:", e);
        }
      }
      return files;
    }

    function sleep(ms) {
      return new Promise((r) => setTimeout(r, ms));
    }

    // ------------------ openIngredientUploadUI (strict file-input based) ------------------
    async function openIngredientUploadUI() {
      socket.emit("C_LOG_STATUS", {
        msg: "🎯 Đang tìm nút (+) trong khu vực nhập liệu...",
        step: 1,
      });

      // 1. XÁC ĐỊNH PHẠM VI TÌM KIẾM (ZONE)
      // Mặc định tìm cả trang (Fallback)
      let searchScope = document.body;

      // Tìm ô nhập Prompt
      const promptBox = document.getElementById("PINHOLE_TEXT_AREA_ELEMENT_ID");

      if (promptBox) {
        // Nếu thấy ô nhập, ta leo lên 5-6 cấp cha để bao quát được cả thanh công cụ
        // Cách này giúp ta chỉ tìm nút xung quanh ô nhập, tránh xa phần History bên trên
        let parent = promptBox;
        for (let i = 0; i < 6; i++) {
          if (parent.parentElement) parent = parent.parentElement;
        }
        if (parent) {
          searchScope = parent; // Gán phạm vi tìm kiếm mới
          // console.log("Đã khoanh vùng tìm kiếm:", searchScope);
        }
      }

      // 2. LỌC CÁC NÚT TRONG PHẠM VI ĐÓ
      const elements = Array.from(
        searchScope.querySelectorAll("button, div[role='button']")
      );

      const candidates = elements.filter((el) => {
        try {
          if (el.disabled || el.style.display === "none") return false;

          const txt = (el.innerText || "").toLowerCase().trim();
          const aria = (el.getAttribute("aria-label") || "").toLowerCase();
          const icon = el.querySelector(
            "i, span.google-symbols, span.material-icons"
          );
          const iconText = icon
            ? (icon.textContent || "").trim().toLowerCase()
            : "";

          // [QUAN TRỌNG] LOẠI BỎ THUMBNAIL VIDEO (VÙNG MÀU XANH)
          // Thumbnail video thường chứa thẻ <img>. Nút Upload chuẩn thường dùng SVG hoặc Font Icon.
          // Nếu nút có <img> mà không có chữ "upload" -> Bỏ qua ngay.
          if (
            el.querySelector("img") &&
            !txt.includes("upload") &&
            !aria.includes("upload")
          ) {
            return false;
          }

          // --- LOGIC NHẬN DIỆN NÚT (Giữ nguyên logic cũ) ---

          // 1. Nút Upload rõ ràng (Text/Aria)
          if (
            txt.includes("upload") ||
            txt.includes("tải lên") ||
            txt.includes("thêm ảnh")
          )
            return true;
          if (aria.includes("upload") || aria.includes("add image"))
            return true;

          // 2. Nút dấu cộng (+) bằng Icon Font
          if (
            iconText === "add" ||
            iconText === "add_circle" ||
            iconText === "add_2"
          )
            return true;

          // 3. Nút dấu cộng (+) bằng Text
          if (txt === "+") return true;

          // 4. Nút dấu cộng (+) bằng SVG (Google thường dùng cái này cho nút tròn)
          if (el.querySelector("svg")) {
            // Nút dấu + thường không có text, hoặc text rất ngắn
            if (txt === "" || txt.length < 3) return true;
          }

          return false;
        } catch (e) {
          return false;
        }
      });

      // 3. THỬ BẤM (Logic 2 bước Click: Bấm Nút -> (Nếu ra Menu) Bấm Upload)
      for (const btn of candidates) {
        try {
          // Bước 1: Bấm nút tiềm năng
          try {
            await humanClick(btn);
          } catch (e) {
            btn.click();
          }

          await sleep(1000); // Chờ phản hồi

          // Case A: Input file hiện ra luôn (Nút Upload trực tiếp)
          if (document.querySelector("input[type='file']")) {
            socket.emit("C_LOG_STATUS", {
              msg: "🟢 Đã mở input file (Trực tiếp).",
              step: 1,
            });
            return true;
          }

          // Case B: Menu Popup hiện ra (Nút +) -> Tìm nút Upload trong Menu
          // Lưu ý: Popup menu thường được render ở cuối Body (ngoài searchScope), nên phải tìm global
          const popupItems = Array.from(
            document.querySelectorAll("span, div, button, p")
          );
          const uploadSubBtn = popupItems.find((el) => {
            if (el.offsetWidth === 0 && el.offsetHeight === 0) return false;
            const t = (el.innerText || "").toLowerCase().trim();
            return t === "upload" || t === "tải lên";
          });

          if (uploadSubBtn) {
            socket.emit("C_LOG_STATUS", {
              msg: "👆 Thấy Menu -> Bấm nút Upload...",
              step: 1,
            });
            try {
              await humanClick(uploadSubBtn);
            } catch (e) {
              uploadSubBtn.click();
            }

            await sleep(1000);

            if (document.querySelector("input[type='file']")) {
              socket.emit("C_LOG_STATUS", {
                msg: "🟢 Đã mở input file (Qua Menu).",
                step: 1,
              });
              return true;
            }
          }
        } catch (e) {}
      }

      socket.emit("C_LOG_STATUS", {
        msg: "❌ Không tìm thấy nút Upload đúng khu vực.",
        step: 0,
        type: "error",
      });
      return false;
    }

    // ------------------ clearAllThumbnails ------------------
    async function clearAllThumbnails() {
      const closeIcons = Array.from(
        document.querySelectorAll("i, span.material-icons, span.google-symbols")
      ).filter((el) => (el.textContent || "").trim() === "close");
      let removed = 0;
      for (const ic of closeIcons) {
        try {
          const btn = ic.closest("button") || ic;
          try {
            btn.click();
          } catch (e) {
            try {
              btn.dispatchEvent(new MouseEvent("click", { bubbles: true }));
            } catch (e) {}
          }
          removed++;
          await sleep(200);
        } catch (e) {}
      }
      if (removed > 0)
        socket.emit("C_LOG_STATUS", {
          msg: `🧹 Đã clear ${removed} thumbnail(s).`,
          step: 0,
          type: "debug",
        });
    }

    function forceResetAllFileInputs() {
      try {
        const inputs = document.querySelectorAll("input[type='file']");
        inputs.forEach((inp) => {
          try {
            inp.value = "";
          } catch (e) {}
        });
      } catch (e) {}
    }

    // ------------------ file input discovery ------------------
    function collectFileInputsRecursively(root, results = []) {
      try {
        const inputs = Array.from(root.querySelectorAll("input[type='file']"));
        for (const i of inputs) results.push(i);
      } catch (e) {}
      try {
        const walker = root.createTreeWalker
          ? root.createTreeWalker(root, NodeFilter.SHOW_ELEMENT, null, false)
          : null;
        if (walker) {
          let node;
          while ((node = walker.nextNode())) {
            try {
              if (node.shadowRoot)
                collectFileInputsRecursively(node.shadowRoot, results);
            } catch (e) {}
          }
        }
      } catch (e) {}
      return results;
    }

    async function trySearchSameOriginIframes() {
      const inputs = [];
      for (const ifr of Array.from(document.querySelectorAll("iframe"))) {
        try {
          const doc = ifr.contentDocument;
          if (!doc) continue;
          collectFileInputsRecursively(doc, inputs);
        } catch (e) {
          socket.emit("C_LOG_STATUS", {
            msg: `[DEBUG] iframe cross-origin blocked: ${ifr.src}`,
            step: 0,
            type: "debug",
          });
        }
      }
      return inputs;
    }

    async function getVisibleFileInput(timeoutMs = 2000) {
      const tryFind = async () => {
        const docInputs = collectFileInputsRecursively(document, []);
        const iframeInputs = await trySearchSameOriginIframes();
        const inputs = [...docInputs, ...iframeInputs];
        const visible = inputs.find((el) => {
          try {
            const s = window.getComputedStyle(el);
            const r = el.getBoundingClientRect();
            return (
              s.display !== "none" &&
              s.visibility !== "hidden" &&
              !(r.width === 0 && r.height === 0) &&
              !el.disabled
            );
          } catch (e) {
            return false;
          }
        });
        if (visible) return visible;
        const notDisabled = inputs.find((el) => !el.disabled);
        if (notDisabled) return notDisabled;
        return inputs[inputs.length - 1] || null;
      };

      let candidate = await tryFind();
      if (candidate) return candidate;

      return await new Promise((resolve) => {
        let resolved = false;
        const mo = new MutationObserver(async () => {
          const c = await tryFind();
          if (c && !resolved) {
            resolved = true;
            mo.disconnect();
            resolve(c);
          }
        });
        mo.observe(document, { childList: true, subtree: true });
        setTimeout(() => {
          if (!resolved) {
            mo.disconnect();
            resolve(null);
          }
        }, timeoutMs);
      });
    }

    // ------------------ createNewProjectFlow (improved fallbacks) ------------------
    async function createNewProjectFlow() {
      await sleep(1200);

      // 1. try find button by icon + text
      let newProjectBtn = Array.from(
        document.querySelectorAll("button, a, div[role='button']")
      ).find((btn) => {
        try {
          const icon = btn.querySelector("i, span.google-symbols");
          const iconText = icon ? (icon.textContent || "").trim() : "";
          const text = (btn.innerText || "").toLowerCase();
          return (
            iconText === "add_2" &&
            text.includes("new project") &&
            btn.offsetWidth > 80 &&
            btn.offsetHeight > 28
          );
        } catch (e) {
          return false;
        }
      });

      // 2. fallback: find by text 'new project' (ignore icon)
      if (!newProjectBtn) {
        newProjectBtn = Array.from(
          document.querySelectorAll("button, a, div[role='button']")
        ).find((btn) => {
          try {
            const text = (btn.innerText || "").toLowerCase();
            return (
              text.includes("new project") &&
              btn.offsetWidth > 80 &&
              btn.offsetHeight > 28
            );
          } catch (e) {
            return false;
          }
        });
      }

      // 3. fallback: find a visible '+' button with "new" in nearby label
      if (!newProjectBtn) {
        newProjectBtn = Array.from(
          document.querySelectorAll("button, a, div[role='button']")
        ).find((btn) => {
          try {
            const txt = (btn.innerText || "").toLowerCase();
            const aria = (
              btn.getAttribute &&
              (btn.getAttribute("aria-label") || "")
            ).toLowerCase();
            const hasPlusIcon =
              (btn.querySelector("i") &&
                (btn.querySelector("i").textContent || "")
                  .trim()
                  .toLowerCase() === "add") ||
              txt.trim() === "+";
            return (
              hasPlusIcon &&
              (txt.includes("project") ||
                aria.includes("project") ||
                txt.includes("new"))
            );
          } catch (e) {
            return false;
          }
        });
      }

      if (!newProjectBtn) {
        throw new Error("Không tìm thấy nút + New project");
      }

      safeClickAndReport(newProjectBtn, "NEW_PROJECT");
      await sleep(2000);

      // wait UI
      for (let i = 0; i < 30; i++) {
        const promptBox = document.getElementById(
          "PINHOLE_TEXT_AREA_ELEMENT_ID"
        );
        const addBtn = findButtonByIcon("add");
        if (promptBox || addBtn) return true;
        await sleep(1000);
      }
      throw new Error("Project mới không load kịp");
    }
    // =========================================================
    //  PHẦN CODE MỚI THÊM VÀO (V13) - LOGIC THEO DÕI & TẢI
    // =========================================================

    async function waitForGenerationAndExtract() {
      socket.emit("C_LOG_STATUS", {
        msg: "👀 Đang quét tìm ProgressBar HOẶC Lỗi...",
        step: 5,
      });

      let progressBarFound = false;

      // 1. Vòng lặp khởi động (30s): Chờ ProgressBar hiện HOẶC Lỗi hiện
      for (let i = 0; i < 30; i++) {
        // A. Kiểm tra xem có lỗi "Failed Generation" không?
        if (hasGenerationFailed()) {
          socket.emit("C_LOG_STATUS", {
            msg: "❌ PHÁT HIỆN LỖI: Failed Generation!",
            step: 5,
            type: "error",
          });
          socket.emit("C_JOB_FAILED", { reason: "immediate_failure" });
          return; // <--- DỪNG NGAY
        }

        // B. Kiểm tra ProgressBar (%)
        const allDivs = Array.from(document.querySelectorAll("div"));
        const bar = allDivs.find(
          (el) =>
            el.innerText.includes("%") &&
            el.innerText.length < 6 &&
            el.offsetHeight > 0
        );

        if (bar) {
          progressBarFound = true;
          socket.emit("C_LOG_STATUS", {
            msg: `🔹 Đã thấy tiến độ: ${bar.innerText}. Đang chờ render...`,
            step: 5,
          });
          break;
        }
        await sleep(1000);
      }

      if (!progressBarFound) {
        socket.emit("C_LOG_STATUS", {
          msg: "⚠️ Không bắt được ProgressBar, nhưng vẫn sẽ chờ thêm.",
          step: 5,
          type: "warning",
        });
      }

      // 2. Vòng lặp chờ Render (Khi đã thấy ProgressBar hoặc chờ mù)
      let maxWait = 300; // 5 phút
      while (maxWait > 0 && progressBarFound) {
        // C. Đang chạy mà bị lỗi (Failed xuất hiện giữa chừng)
        if (hasGenerationFailed()) {
          socket.emit("C_LOG_STATUS", {
            msg: "❌ Đang render thì bị lỗi: Failed Generation!",
            step: 5,
            type: "error",
          });
          socket.emit("C_JOB_FAILED", { reason: "midway_failure" });
          return; // <--- DỪNG NGAY
        }

        const allDivs = Array.from(document.querySelectorAll("div"));
        const stillRunning = allDivs.some(
          (el) =>
            el.innerText.includes("%") &&
            el.innerText.length < 6 &&
            el.offsetHeight > 0
        );

        if (!stillRunning) {
          socket.emit("C_LOG_STATUS", {
            msg: "✅ ProgressBar đã biến mất (Render xong).",
            step: 6,
          });
          break;
        }

        if (maxWait % 5 === 0)
          socket.emit("C_LOG_STATUS", {
            msg: "⏳ Vẫn đang render...",
            step: 5,
          });
        await sleep(1000);
        maxWait--;
      }

      // 3. Nghỉ 5 giây (Hard sleep) để video load
      socket.emit("C_LOG_STATUS", {
        msg: "💤 Nghỉ 5 giây để link video ổn định...",
        step: 6,
      });
      await sleep(5000);

      // Kiểm tra lại lần cuối lỗi phút chót
      if (hasGenerationFailed()) {
        socket.emit("C_LOG_STATUS", {
          msg: "❌ Lỗi xuất hiện phút chót!",
          type: "error",
        });
        socket.emit("C_JOB_FAILED", { reason: "final_check_failure" });
        return;
      }

      // 4. Lấy Link Video (Chỉ lấy link storage, bỏ qua blob)
      const videoUrl = findValidVideoUrl();
      if (videoUrl) {
        socket.emit("C_LOG_STATUS", {
          msg: "🔗 BẮT ĐƯỢC LINK! Gửi về Server tải...",
          step: 7,
        });
        socket.emit("C_JOB_COMPLETE", { url: videoUrl });
      } else {
        socket.emit("C_LOG_STATUS", {
          msg: "❌ Render xong nhưng không tìm thấy Link Video hợp lệ.",
          step: 7,
          type: "error",
        });
      }
    }

    function findValidVideoUrl() {
      const videos = Array.from(document.querySelectorAll("video"));
      for (const vid of videos) {
        const src = vid.src;
        // Kiểm tra link HTTPS thực sự
        if (
          src &&
          (src.includes("storage.googleapis.com") ||
            src.includes("googlevideo.com")) &&
          !src.startsWith("blob:")
        ) {
          return src;
        }
      }
      return null;
    }

    function hasGenerationFailed() {
      const divs = document.querySelectorAll("div");
      for (const d of divs) {
        if (d.innerText && d.innerText.trim() === "Failed Generation") {
          if (d.offsetWidth > 0 || d.offsetHeight > 0) return true;
        }
      }
      return false;
    }
    // end main IIFE
  })();
}
