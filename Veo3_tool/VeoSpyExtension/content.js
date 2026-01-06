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

    const socket = io("http://localhost:5000");
    let JOB_RECEIVED = false;
    let PROJECT_READY = false;
    let askInterval = null;
    let EXTENSION_READY_SENT = false;

    socket.on("connect", () => {
      socket.emit("C_LOG_STATUS", { msg: "Điệp viên V11 kết nối!", step: 0 });
      JOB_RECEIVED = false;
      askForJob();

      // Emit extension ready once (server will handle single-send logic)
      if (!EXTENSION_READY_SENT) {
        socket.emit("C_EXTENSION_READY");
        EXTENSION_READY_SENT = true;
      }

      socket.on("S_NEW_JOB_AVAILABLE", () => {
        if (!JOB_RECEIVED) askForJob();
      });
    });

    function askForJob() {
      // periodic ask (server expects C_ASK_FOR_JOB)
      socket.emit("C_ASK_FOR_JOB");
    }

    // ---------------- safe click (single log + click) ----------------
    function safeClickAndReport(el, label = "UNKNOWN") {
      if (!el) return;
      let info = {};
      try {
        const r = el.getBoundingClientRect();
        info = {
          label,
          tag: el.tagName,
          text: (el.innerText || "").slice(0, 120),
          class: el.className,
          aria: el.getAttribute ? el.getAttribute("aria-label") : null,
          rect: {
            w: Math.round(r.width),
            h: Math.round(r.height),
            top: Math.round(r.top),
            left: Math.round(r.left),
          },
        };
      } catch (e) {
        info = { label, error: "cannot_inspect_element" };
      }

      // Send one debug log about the click candidate
      socket.emit("C_LOG_STATUS", {
        msg: `🚨 SAFE_CLICK ${JSON.stringify(info)}`,
        step: 0,
        type: "debug",
      });

      try {
        el.scrollIntoView({ behavior: "smooth", block: "center" });
      } catch (e) {}
      try {
        el.dispatchEvent(new MouseEvent("mouseover", { bubbles: true }));
      } catch (e) {}
      // perform actual click (no recursion)
      try {
        el.click();
      } catch (e) {
        try {
          el.dispatchEvent(new MouseEvent("click", { bubbles: true }));
        } catch (e2) {
          // ignore
        }
      }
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
          if (createBtn.disabled) {
            socket.emit("C_LOG_STATUS", {
              msg: "⏳ Chờ nút Create sáng...",
              step: 3,
            });
            await sleep(3000);
          }
          safeClickAndReport(createBtn, "CREATE_BUTTON");
          socket.emit("C_LOG_STATUS", {
            msg: "🚀 ĐÃ BẤM CREATE! XONG.",
            step: 4,
          });
        } else {
          socket.emit("C_LOG_STATUS", {
            msg: "❌ Không tìm thấy nút Create!",
            type: "error",
          });
        }
      } catch (e) {
        console.error(e);
        socket.emit("C_LOG_STATUS", {
          msg: `❌ LỖI: ${e.message}`,
          type: "error",
        });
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

    async function humanClick(element) {
      if (!element) return;
      element.scrollIntoView({ behavior: "smooth", block: "center" });
      element.dispatchEvent(new MouseEvent("mouseover", { bubbles: true }));
      await sleep(Math.random() * 300 + 150);
      try {
        element.click();
      } catch (e) {}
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
        const res = await fetch(b64[i]);
        const f = await res.blob();
        files.push(
          new File([f], `img_${Date.now()}_${i}.png`, { type: "image/png" })
        );
      }
      return files;
    }

    function sleep(ms) {
      return new Promise((r) => setTimeout(r, ms));
    }

    // ------------------ openIngredientUploadUI (strict file-input based) ------------------
    async function openIngredientUploadUI() {
      socket.emit("C_LOG_STATUS", {
        msg: "🧩 Đang mở UI upload (strict file-input based)...",
        step: 1,
      });

      // Build candidate list: prefer explicit upload-like buttons (icons/text), but strict
      const elements = Array.from(
        document.querySelectorAll("button, div[role='button'], a")
      );
      const candidates = elements.filter((el) => {
        try {
          const r = el.getBoundingClientRect();
          if (r.width < 36 || r.height < 24) return false;
          const txt = (el.innerText || "").toLowerCase();
          const icon = el.querySelector("i, span.google-symbols");
          const iconText = icon
            ? (icon.textContent || "").trim().toLowerCase()
            : "";

          if (
            txt.includes("scene") ||
            txt.includes("add to scene") ||
            txt.includes("ingredients to video")
          )
            return false;
          if (txt.includes("close") || /back|return|exit|cancel/.test(txt))
            return false;
          if (iconText === "close" || iconText === "transition_push")
            return false;
          if (el.querySelector("img, video, canvas, picture, svg"))
            return false;

          return (
            iconText === "add" ||
            iconText === "add_photo_alternate" ||
            txt.includes("upload") ||
            txt.includes("add image") ||
            txt.includes("ingredient")
          );
        } catch (e) {
          return false;
        }
      });

      // Try candidates sequentially; accept only when input[type=file] appears
      for (const btn of candidates) {
        try {
          safeClickAndReport(btn, "UPLOAD_TRIAL");
          await sleep(600);
          const input = await getVisibleFileInput(800);
          if (input) {
            socket.emit("C_LOG_STATUS", {
              msg: "🟢 Đã mở đúng UI upload (file input detected).",
              step: 1,
            });
            return true;
          } else {
            // try a likely "close/back" to undo
            const back = Array.from(
              document.querySelectorAll("button, a")
            ).find((b) =>
              /back|return|close|exit|cancel/i.test(
                (b.innerText || "").toLowerCase()
              )
            );
            if (back) {
              try {
                back.click();
                await sleep(300);
              } catch (e) {}
            }
          }
        } catch (e) {}
      }

      // Fallback: known class
      try {
        const fallback = document.querySelector(
          "div.sc-20145656-6.dDIggU button.sc-d02e9a37-2.kRllOP"
        );
        if (fallback) {
          safeClickAndReport(fallback, "UPLOAD_FALLBACK");
          await sleep(600);
          const input = await getVisibleFileInput(800);
          if (input) {
            socket.emit("C_LOG_STATUS", {
              msg: "🟢 Đã mở đúng UI upload (fallback class).",
              step: 1,
            });
            return true;
          }
        }
      } catch (e) {}

      socket.emit("C_LOG_STATUS", {
        msg: "❌ Không tìm thấy nút upload sinh ra input file.",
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

    // end main IIFE
  })();
}
