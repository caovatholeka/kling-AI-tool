// =========================================================
// VEO SPY AGENT V11 - KIÊN TRÌ (PATCHED, KHÔNG DỪNG KHI CAPTCHA)
// =========================================================

console.log("🕵️ VEO SPY V11: Persistent Connection Mode!");
const socket = io("http://localhost:5000");

let JOB_RECEIVED = false;
let PROJECT_READY = false;
let askInterval = null;

socket.on("connect", () => {
  socket.emit("C_LOG_STATUS", { msg: "Điệp viên V11 kết nối!", step: 0 });
  JOB_RECEIVED = false;
  askForJob();

  socket.on("S_NEW_JOB_AVAILABLE", () => {
    if (!JOB_RECEIVED) askForJob();
  });
});

function askForJob() {
  console.log("🗣️ Đang hỏi Server: 'Có việc gì không sếp?'...");
  socket.emit("C_ASK_FOR_JOB");
}
function getIngredientItems() {
  return Array.from(
    document.querySelectorAll(
      "button i.google-symbols, button span.google-symbols"
    )
  )
    .filter((el) => el.textContent.trim() === "close")
    .map((el) => el.closest("button"))
    .filter((btn) => {
      const r = btn.getBoundingClientRect();
      return r.width > 40 && r.height > 40;
    });
}

socket.on("S_INIT_NEW_PROJECT", async (data) => {
  console.log("🧱 Server yêu cầu tạo project mới:", data);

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

  // 🚫 Tránh nhận job trùng
  if (JOB_RECEIVED) return;

  JOB_RECEIVED = true;
  clearInterval(askInterval);

  console.log("📦 ĐÃ NHẬN ĐƯỢC DỮ LIỆU CÔNG VIỆC!");
  socket.emit("C_ACK_JOB");
  socket.emit("C_LOG_STATUS", {
    msg: "✅ Đã nhận gói dữ liệu. Bắt đầu!",
    step: 1,
  });

  await executeCommand(data);

  JOB_RECEIVED = false;
  askForJob();
});

// =========================================================
// EXECUTION FLOW (patched behavior)
// =========================================================

async function executeCommand(data) {
  try {
    const prompt = data.prompt;
    const images = data.images;

    // 1. SWITCH MODE
    const targetMode =
      images && images.length > 0 ? "Ingredients to Video" : "Text to Video";
    await ensureModeRadix(targetMode);
    await sleep(1200);

    // 1.5 ensure the ingredients/upload UI is opened when needed
    if (images && images.length > 0) {
      await openIngredientUploadUI();
      await sleep(800);
    }

    // 2. UPLOAD IMAGES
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

        // Try to open upload dialog if not yet open (additional safety)
        await openIngredientUploadUI();
        await sleep(3000);

        const beforeCount = getIngredientItems().length;
        // find visible input (search in document and same-origin iframes)
        const fileInput = await getVisibleFileInput(1500);

        if (fileInput) {
          // create unique file name to avoid server-side filename dedupe
          const uniqueName = `upload_${Date.now()}_${Math.floor(
            Math.random() * 1e6
          )}_${file.name}`;
          const uniqueFile = new File([file], uniqueName, { type: file.type });

          // assign and trigger change
          const dt = new DataTransfer();
          dt.items.add(uniqueFile);
          try {
            fileInput.files = dt.files;
            fileInput.dispatchEvent(new Event("change", { bubbles: true }));
          } catch (e) {
            // fallback: attempt to set via property trick (some webapps block direct assign)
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

          // optional crop
          await sleep(700);
          const cropBtn = findButtonByText("Crop and Save");
          if (cropBtn) {
            await humanClick(cropBtn);
            socket.emit("C_LOG_STATUS", { msg: "✂️ Đang crop...", step: 1 });
            await sleep(3000);
          }

          socket.emit("C_LOG_STATUS", {
            msg: `⏳ Đang chờ ảnh ${i + 1} được thêm vào Ingredients...`,
            step: 1,
          });

          const ok = await waitForIngredientIncrease(beforeCount, 35000);

          if (!ok) {
            throw new Error(
              `Ảnh ${
                i + 1
              } không được thêm vào Ingredients (captcha / rate-limit / upload fail).`
            );
          }

          socket.emit("C_LOG_STATUS", {
            msg: `🆗 Ảnh ${i + 1} OK!`,
            step: 1,
          });

          await sleep(400);
        } else {
          // If no input found, log but don't crash — give a clear message to operator
          socket.emit("C_LOG_STATUS", {
            msg: "❌ Không tìm thấy input file (UI upload có thể chưa mở). Vui lòng kiểm tra hoặc mở upload thủ công.",
            step: 0,
            type: "error",
          });
          // continue to next image or abort loop? We'll abort loop to avoid repeated noise.
          break;
        }
      }

      // ensure all thumbnails present before Create (best-effort)
      const allOk = await waitForImageLoadSuccess(images.length, 90);
      if (!allOk) {
        socket.emit("C_LOG_STATUS", {
          msg: "⚠️ Một hoặc vài ảnh có thể chưa đầy đủ khi bấm Create.",
          step: 0,
        });
      }
    }

    // 3. ENTER PROMPT
    socket.emit("C_LOG_STATUS", { msg: "✍️ Đang nhập Prompt...", step: 2 });
    const inputBox = document.getElementById("PINHOLE_TEXT_AREA_ELEMENT_ID");
    if (inputBox) {
      inputBox.value = "";
      inputBox.dispatchEvent(new Event("input", { bubbles: true }));
      await simulateTyping(inputBox, prompt);
      await sleep(1200);
    }

    // 4. CLICK CREATE
    socket.emit("C_LOG_STATUS", { msg: "👆 Đang tìm nút Create...", step: 3 });
    const createBtn = findButtonByText("Create");
    if (createBtn) {
      if (createBtn.disabled) {
        socket.emit("C_LOG_STATUS", {
          msg: "⏳ Chờ nút Create sáng...",
          step: 3,
        });
        await sleep(3000);
      }
      await humanClick(createBtn);
      socket.emit("C_LOG_STATUS", { msg: "🚀 ĐÃ BẤM CREATE! XONG.", step: 4 });
    } else {
      socket.emit("C_LOG_STATUS", {
        msg: "❌ Không tìm thấy nút Create!",
        type: "error",
      });
    }
  } catch (e) {
    console.error(e);
    socket.emit("C_LOG_STATUS", { msg: `❌ LỖI: ${e.message}`, type: "error" });
  }
}

// =========================================================
// HELPERS / UTILITIES (patched, robust but not stop-on-captcha)
// =========================================================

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
  const start = Date.now();

  // ✅ CHECK NGAY LẬP TỨC (QUAN TRỌNG NHẤT)
  if (getIngredientItems().length > beforeCount) {
    return true;
  }

  return await new Promise((resolve) => {
    const observer = new MutationObserver(() => {
      const nowCount = getIngredientItems().length;
      if (nowCount > beforeCount) {
        observer.disconnect();
        resolve(true);
      }
    });

    observer.observe(document.body, {
      childList: true,
      subtree: true,
    });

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
  } catch (e) {
    /* ignore */
  }
}

async function waitForImageLoadSuccess(expectedCount = 1, timeoutSec = 60) {
  let attempts = 0;
  const max = timeoutSec;
  while (attempts < max) {
    const closeIcons = Array.from(
      document.querySelectorAll("i, span.material-icons, span.google-symbols")
    ).filter((el) => (el.textContent || "").trim() === "close");
    // If we see at least expectedCount thumbnails, we are good
    if (closeIcons.length >= expectedCount) return true;

    // Detect captcha presence but do NOT throw — just log and extend wait
    const captcha = document.querySelector(
      '[data-sitekey], .g-recaptcha, iframe[src*="recaptcha"]'
    );
    if (captcha) {
      // send a warning but continue waiting
      socket.emit("C_LOG_STATUS", {
        msg: "⚠️ reCAPTCHA detected on page (may block upload).",
        step: 0,
        type: "warning",
      });
      // do not abort; let attempts continue (gives you chance to solve captcha manually)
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

// ------------------ New helpers: ensure upload UI and robust input search ------------------

async function openIngredientUploadUI() {
  socket.emit("C_LOG_STATUS", {
    msg: "🧩 Đang mở UI upload (chọn nút + chính xác)...",
    step: 1,
  });

  // helper
  function isAddButtonCandidate(btn) {
    if (!btn) return false;
    try {
      // if contains image/svg, likely thumbnail -> skip
      if (btn.querySelector && btn.querySelector("img, svg, picture"))
        return false;
      const txt = (btn.innerText || "").toLowerCase();
      const aria = (
        btn.getAttribute &&
        (btn.getAttribute("aria-label") || "")
      ).toLowerCase();
      const icon = btn.querySelector("i, span, .google-symbols");
      const iconText = icon
        ? (icon.textContent || "").trim().toLowerCase()
        : "";
      const looksLikeAdd =
        iconText === "add" ||
        txt.includes("add") ||
        aria.includes("add") ||
        iconText === "+" ||
        txt.trim() === "+";
      if (!looksLikeAdd) return false;
      const r = btn.getBoundingClientRect();
      if (r.width < 36 || r.height < 24) return false;
      return true;
    } catch (e) {
      return false;
    }
  }

  // 1) fast search
  const allButtons = Array.from(
    document.querySelectorAll("button, a, div[role='button']")
  );
  const candidates = allButtons.filter(isAddButtonCandidate);

  if (candidates.length > 0) {
    candidates.sort((a, b) => {
      const aa = a.getBoundingClientRect();
      const bb = b.getBoundingClientRect();
      return bb.width - aa.width + (bb.top - aa.top) * 0.1;
    });
    const pick = candidates[0];
    try {
      pick.scrollIntoView({ behavior: "smooth", block: "center" });
      await sleep(200);
      pick.click();
      socket.emit("C_LOG_STATUS", {
        msg: "🟢 Đã click nút + (fast).",
        step: 1,
      });
      await sleep(700);
      return true;
    } catch (e) {}
  }

  // 2) fallback by known class (from your DOM)
  const fallbackBtn = document.querySelector(
    "div.sc-20145656-6.dDIggU button.sc-d02e9a37-2.kRllOP"
  );
  if (fallbackBtn && isAddButtonCandidate(fallbackBtn)) {
    try {
      fallbackBtn.scrollIntoView({ behavior: "smooth", block: "center" });
      await sleep(150);
      fallbackBtn.click();
      socket.emit("C_LOG_STATUS", {
        msg: "🟢 Đã click nút + (fallback class).",
        step: 1,
      });
      await sleep(700);
      return true;
    } catch (e) {}
  }

  // 3) icon fallback
  const iconEls = Array.from(
    document.querySelectorAll("i, span, .google-symbols")
  ).filter((el) => {
    const t = (el.textContent || "").trim().toLowerCase();
    const parent = el.closest("button, a, div[role='button']");
    return (t === "add" || t === "+") && parent && isAddButtonCandidate(parent);
  });

  if (iconEls.length > 0) {
    try {
      const parent = iconEls[0].closest("button, a, div[role='button']");
      parent.scrollIntoView({ behavior: "smooth", block: "center" });
      await sleep(150);
      parent.click();
      socket.emit("C_LOG_STATUS", {
        msg: "🟢 Đã click nút + (icon fallback).",
        step: 1,
      });
      await sleep(700);
      return true;
    } catch (e) {}
  }

  // 4) try expand ingredients panel or click area
  const panelCandidates = Array.from(
    document.querySelectorAll("div, section")
  ).filter((el) => {
    const txt = (el.innerText || "").toLowerCase();
    return /ingredients|generate a video|add to scene|ingredients to video/i.test(
      txt
    );
  });

  for (const pc of panelCandidates) {
    try {
      pc.scrollIntoView({ behavior: "smooth", block: "center" });
      await sleep(120);
      pc.click();
      await sleep(500);
      const f = await getVisibleFileInput(700);
      if (f) {
        socket.emit("C_LOG_STATUS", {
          msg: "🟢 Mở panel ingredients thành công.",
          step: 1,
        });
        return true;
      }
    } catch (e) {}
  }

  socket.emit("C_LOG_STATUS", {
    msg: "⚠️ Không tìm thấy nút + phù hợp. Vui lòng mở upload thủ công.",
    step: 0,
    type: "error",
  });
  return false;
}

// Clear thumbnails
async function clearAllThumbnails() {
  const closeIcons = Array.from(
    document.querySelectorAll("i, span.material-icons, span.google-symbols")
  ).filter((el) => (el.textContent || "").trim() === "close");
  for (const ic of closeIcons) {
    try {
      const btn = ic.closest("button") || ic;
      btn.click();
      await sleep(250);
    } catch (e) {}
  }
}

// Reset file inputs
function forceResetAllFileInputs() {
  const inputs = document.querySelectorAll("input[type='file']");
  inputs.forEach((inp) => {
    try {
      inp.value = "";
    } catch (e) {}
  });
}

// robust search for visible file input (search document + same-origin iframes + shadow roots)
function collectFileInputsRecursively(root, results = []) {
  try {
    const inputs = Array.from(root.querySelectorAll("input[type='file']"));
    for (const i of inputs) results.push(i);
  } catch (e) {}
  // search shadowRoots
  try {
    const walker = root.createTreeWalker
      ? root.createTreeWalker(root, NodeFilter.SHOW_ELEMENT, null, false)
      : null;
    if (walker) {
      let node;
      while ((node = walker.nextNode())) {
        try {
          if (node.shadowRoot) {
            collectFileInputsRecursively(node.shadowRoot, results);
          }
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
      // cross-origin -> cannot access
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

  const start = Date.now();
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
async function createNewProjectFlow() {
  await sleep(1500);

  const newProjectBtn = Array.from(document.querySelectorAll("button")).find(
    (btn) => {
      const icon = btn.querySelector("i, span.google-symbols");
      const iconText = icon ? (icon.textContent || "").trim() : "";
      const text = (btn.innerText || "").toLowerCase();

      return (
        iconText === "add_2" &&
        text.includes("new project") &&
        btn.offsetWidth > 100 &&
        btn.offsetHeight > 32
      );
    }
  );

  if (!newProjectBtn) {
    throw new Error("Không tìm thấy nút + New project");
  }

  await humanClick(newProjectBtn);
  await sleep(2500);

  // chờ UI project mới load
  for (let i = 0; i < 30; i++) {
    const promptBox = document.getElementById("PINHOLE_TEXT_AREA_ELEMENT_ID");
    const addBtn = findButtonByIcon("add");

    if (promptBox || addBtn) {
      return true;
    }
    await sleep(1000);
  }

  throw new Error("Project mới không load kịp");
}
