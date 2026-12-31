import { apiClient } from "./api/apiClient.js";
import { motionController } from "./animations/motionController.js";
import { seatLayoutEngine } from "./components/seatLayoutEngine.js";

let cachedSchedules = [];
let cachedBookings = [];
let occupancyMap = {}; // scheduleId -> { booked, total, isSurge }
let currentUser = null;
let isRegisterMode = false;
let radarStompClient = null;
let manifestStompClient = null;
let globalAlertStompClient = null;
let activeManifestScheduleId = null;
let activeHighwayAlert = null;
let activeFilter = "ALL";
let activeSort = "DEFAULT";
let compareSet = new Set();
let backendOfflineNotice = false;

const CITY_COORDS = {
  bengaluru: [12.9716, 77.5946],
  bangalore: [12.9716, 77.5946],
  hyderabad: [17.3850, 78.4867],
  chennai: [13.0827, 80.2707],
  goa: [15.4909, 73.8278],
  panjim: [15.4909, 73.8278],
  mysuru: [12.2958, 76.6394],
  mysore: [12.2958, 76.6394],
  mangaluru: [12.9141, 74.8560],
  magalore: [12.9141, 74.8560],
  pune: [18.5204, 73.8567],
  mumbai: [19.0760, 72.8777]
};

function getCityLatLng(cityName, fallback) {
  if (!cityName) return fallback;
  const key = cityName.trim().toLowerCase();
  return CITY_COORDS[key] || fallback;
}

function interpolateLatLng(start, end, pct) {
  const t = Math.max(0, Math.min(1, pct / 100));
  return [
    start[0] + (end[0] - start[0]) * t,
    start[1] + (end[1] - start[1]) * t
  ];
}

const CORRIDOR_KM = {
  "bengaluru-hyderabad": 570,
  "hyderabad-bengaluru": 570,
  "bengaluru-chennai": 350,
  "chennai-bengaluru": 350,
  "bengaluru-goa": 560,
  "goa-bengaluru": 560,
  "bengaluru-mysuru": 145,
  "mysuru-bengaluru": 145
};

function getCo2SavedKg(src, dest) {
  const key = `${(src || "").trim().toLowerCase()}-${(dest || "").trim().toLowerCase()}`;
  const km = CORRIDOR_KM[key] || 420;
  return Math.round(km * 0.11);
}

function getWatchlist() {
  if (!currentUser) return [];
  return JSON.parse(localStorage.getItem(`veloceway_watchlist_${currentUser.email}`) || "[]");
}

function toggleWatchCorridor(from, to) {
  if (!currentUser) return;
  const key = `${from} → ${to}`;
  const current = getWatchlist();
  const exists = current.some(item => item.key === key);
  const next = exists
    ? current.filter(item => item.key !== key)
    : [...current, { key, from, to }];
  localStorage.setItem(`veloceway_watchlist_${currentUser.email}`, JSON.stringify(next));
  motionController.showToast(exists ? `Removed ${key} from Watchlist` : `★ Watching ${key} for berth & surge updates`);
}

document.addEventListener("DOMContentLoaded", async () => {
  lucide.createIcons();
  ensureManifestDrawerDOM();
  ensureSeatSwapModalDOM();
  ensureLuggageTagModalDOM();
  ensureHubLoungeModalDOM();
  ensureForgotPasswordModalDOM();
  ensureLoyaltyProfileModalDOM();
  setupNotificationBell();

  document.querySelector(".profile-card")?.addEventListener("click", () => {
    if (currentUser) openLoyaltyProfileModal();
  });

  // Light / Obsidian Dark Theme Switcher
  const applyTheme = (theme) => {
    document.documentElement.setAttribute("data-theme", theme);
    localStorage.setItem("veloceway_theme", theme);
    const label = document.getElementById("themeLabel");
    const icon = document.getElementById("themeIcon");
    if (label) label.textContent = theme === "dark" ? "Light Mode" : "Obsidian";
    if (icon) icon.setAttribute("data-lucide", theme === "dark" ? "sun" : "moon");
    lucide.createIcons();
  };

  const savedTheme = localStorage.getItem("veloceway_theme") || "light";
  applyTheme(savedTheme);

  const themeToggleBtn = document.getElementById("themeToggleBtn");
  if (themeToggleBtn) {
    themeToggleBtn.addEventListener("click", () => {
      const next = document.documentElement.getAttribute("data-theme") === "dark" ? "light" : "dark";
      applyTheme(next);
    });
  }

  // Ctrl + K Quick Command Palette
  const cmdBackdrop = document.getElementById("cmdPaletteBackdrop");
  const cmdInput = document.getElementById("cmdSearchInput");
  const cmdList = document.getElementById("cmdResultsList");

  const renderCommandItems = (query) => {
    if (!cmdList) return;
    const q = query.trim().toLowerCase();
    const commands = [
      { label: "Explore Luxury Coaches", tag: "View", action: () => document.querySelector('[data-view="explore"]').click() },
      { label: "My Digital Boarding Passes & Luggage Tags", tag: "Tickets", action: () => document.querySelector('[data-view="tickets"]').click() },
      { label: "Live Bus Radar (Interactive GPS Map)", tag: "Telemetry", action: () => document.querySelector('[data-view="radar"]').click() },
      ...(currentUser && currentUser.role === "ADMIN"
        ? [{ label: "Operator Studio: Fleet, Manifest & Highway Alerts", tag: "Admin", action: () => document.querySelector('[data-view="analytics"]').click() }]
        : []),
      { label: "VeloceWay Club Loyalty Tier & Preferences", tag: "Profile", action: () => openLoyaltyProfileModal() },
      { label: "Open VeloceWay Wallet Ledger & Statement", tag: "Wallet", action: () => document.getElementById("topUpTrigger").click() },
      { label: "Open Dispatch & Alert Inbox", tag: "Inbox", action: () => document.getElementById("notifBellBtn")?.click() },
      { label: "Toggle Light / Obsidian Glass Theme", tag: "Theme", action: () => document.getElementById("themeToggleBtn").click() }
    ].filter(c => c.label.toLowerCase().includes(q) || c.tag.toLowerCase().includes(q));

    cmdList.innerHTML = commands.map((c, i) => `
      <div class="cmd-item" data-cmd-idx="${i}">
        <span>${c.label}</span>
        <span class="kbd-tag">${c.tag}</span>
      </div>
    `).join("");

    cmdList.querySelectorAll(".cmd-item").forEach((el, idx) => {
      el.addEventListener("click", () => {
        cmdBackdrop.classList.remove("open");
        commands[idx].action();
      });
    });
  };

  const openCommandPalette = () => {
    if (!currentUser || !cmdBackdrop) return;
    cmdBackdrop.classList.add("open");
    cmdInput.value = "";
    renderCommandItems("");
    setTimeout(() => cmdInput.focus(), 50);
  };

  document.getElementById("openCmdPaletteBtn")?.addEventListener("click", openCommandPalette);
  cmdInput?.addEventListener("input", e => renderCommandItems(e.target.value));
  cmdBackdrop?.addEventListener("click", e => {
    if (e.target === cmdBackdrop) cmdBackdrop.classList.remove("open");
  });

  document.addEventListener("keydown", e => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
      e.preventDefault();
      if (cmdBackdrop) {
        cmdBackdrop.classList.contains("open") ? cmdBackdrop.classList.remove("open") : openCommandPalette();
      }
    } else if (e.key === "Escape") {
      cmdBackdrop?.classList.remove("open");
      document.getElementById("compareModal")?.classList.remove("open");
      document.getElementById("routePolicyModal")?.classList.remove("open");
      document.getElementById("walletModal")?.classList.remove("open");
      document.getElementById("seatSwapModal")?.classList.remove("open");
      document.getElementById("luggageTagModal")?.classList.remove("open");
      document.getElementById("hubLoungeModal")?.classList.remove("open");
      document.getElementById("forgotPassModal")?.classList.remove("open");
      document.getElementById("loyaltyProfileModal")?.classList.remove("open");
      document.getElementById("notifPopover")?.classList.remove("open");
      closeManifestDrawer();
    }
  });

  // Sidebar Collapse Toggle
  const sidebar = document.getElementById("sidebar");
  document.getElementById("sidebarToggle").addEventListener("click", () => {
    sidebar.classList.toggle("collapsed");
  });

  // Sidebar View Switcher
  document.querySelectorAll(".nav-item").forEach(btn => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".nav-item").forEach(n => n.classList.remove("active"));
      btn.classList.add("active");
      switchView(btn.dataset.view);
    });
  });

  // Clean Sign In Button Label
  const authSubmitTextEl = document.getElementById("authSubmitText");
  if (authSubmitTextEl) authSubmitTextEl.textContent = "Sign In";

  // Wrap Password Input with Show / Hide Eye Toggle Button + Utility Row
  const passInput = document.getElementById("authPassInput");
  if (passInput && !passInput.parentElement.classList.contains("auth-pass-wrapper")) {
    const wrapper = document.createElement("div");
    wrapper.className = "auth-pass-wrapper";
    passInput.parentNode.insertBefore(wrapper, passInput);
    wrapper.appendChild(passInput);

    const eyeBtn = document.createElement("button");
    eyeBtn.type = "button";
    eyeBtn.className = "auth-eye-btn";
    eyeBtn.title = "Show / Hide Password";
    eyeBtn.innerHTML = `<i data-lucide="eye" style="width:18px;height:18px;"></i>`;
    wrapper.appendChild(eyeBtn);

    eyeBtn.addEventListener("click", () => {
      const isHidden = passInput.type === "password";
      passInput.type = isHidden ? "text" : "password";
      eyeBtn.innerHTML = `<i data-lucide="${isHidden ? "eye-off" : "eye"}" style="width:18px;height:18px;"></i>`;
      lucide.createIcons();
    });

    const metaRow = document.createElement("div");
    metaRow.className = "auth-meta-row";
    metaRow.innerHTML = `
      <label><input type="checkbox" id="rememberMeCheck" checked /> Keep me signed in</label>
      <button type="button" class="auth-forgot-link" id="forgotPassBtn">Forgot password?</button>
    `;
    wrapper.insertAdjacentElement("afterend", metaRow);

    document.getElementById("forgotPassBtn")?.addEventListener("click", () => {
      const emailVal = document.getElementById("authEmailInput").value.trim();
      openForgotPasswordModal(emailVal);
    });
    lucide.createIcons();
  }

  // Login / Register Tab Switchers
  document.getElementById("tabLogin").addEventListener("click", () => {
    isRegisterMode = false;
    document.getElementById("tabLogin").classList.add("active");
    document.getElementById("tabRegister").classList.remove("active");
    document.getElementById("authNameInput").style.display = "none";
    document.getElementById("authSubmitText").textContent = "Sign In";
  });

  document.getElementById("tabRegister").addEventListener("click", () => {
    isRegisterMode = true;
    document.getElementById("tabRegister").classList.add("active");
    document.getElementById("tabLogin").classList.remove("active");
    document.getElementById("authNameInput").style.display = "block";
    document.getElementById("authSubmitText").textContent = "Create Account (+₹1,000 Bonus)";
  });

  
document.getElementById("authForm").addEventListener("submit", async (e) => {
  e.preventDefault();

  const email = document.getElementById("authEmailInput").value.trim();
  const pass = document.getElementById("authPassInput").value;
  const name = document.getElementById("authNameInput").value.trim();

  try {
    if (isRegisterMode) {
      // Register the user without automatically logging in.
      await apiClient.register(name, email, pass);

      // Switch to Login mode.
      document.getElementById("tabLogin").click();

      // Keep email, clear password and name.
      document.getElementById("authEmailInput").value = email;
      document.getElementById("authPassInput").value = "";
      document.getElementById("authNameInput").value = "";

      motionController.showToast(
        "Account created successfully! Please sign in."
      );

      return;
    }

    // Existing login functionality.
    const user = await apiClient.login(email, pass);

    localStorage.setItem("veloceway_user", JSON.stringify(user));

    await enterProtectedApp(user);

    motionController.showToast(
      `Authenticated as ${user.fullName} (${user.role})`
    );

  } catch (err) {
    motionController.showToast(err.message || "Something went wrong.");
  }
});


  // Wallet Ledger Modal
  const walletModal = document.getElementById("walletModal");
  document.getElementById("topUpTrigger").addEventListener("click", async () => {
    if (!currentUser || !walletModal) return;
    document.getElementById("modalWalletBalance").textContent = `₹${Number(currentUser.walletBalance).toFixed(2)}`;
    walletModal.classList.add("open");
    await loadWalletLedger();
  });

  document.getElementById("closeWalletModal")?.addEventListener("click", () => {
    walletModal.classList.remove("open");
  });

  document.getElementById("modalTopUpBtn")?.addEventListener("click", async () => {
    try {
      const updated = await apiClient.topUpWallet(currentUser.email, 1000);
      updated.token = currentUser.token;
      localStorage.setItem("veloceway_user", JSON.stringify(updated));
      updateProfileUI(updated);
      document.getElementById("modalWalletBalance").textContent = `₹${Number(updated.walletBalance).toFixed(2)}`;
      await loadWalletLedger();
      motionController.showToast("₹1,000 credited to your VeloceWay Wallet!");
    } catch (err) {
      motionController.showToast(err.message);
    }
  });

  document.getElementById("exportLedgerCsvBtn")?.addEventListener("click", async () => {
    try {
      const txns = await apiClient.getWalletHistory(currentUser.email);
      const csv = [
        "ID,Type,Amount,BalanceAfter,Description,Timestamp",
        ...txns.map(t => `${t.id},${t.type},${t.amount},${t.balanceAfter},"${t.description}",${t.createdAt}`)
      ].join("\n");
      const blob = new Blob([csv], { type: "text/csv" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `VeloceWay_Statement_${currentUser.email}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      motionController.showToast(err.message);
    }
  });

  document.getElementById("closePolicyModal")?.addEventListener("click", () => {
    document.getElementById("routePolicyModal").classList.remove("open");
  });

  document.getElementById("closeCompareModal")?.addEventListener("click", () => {
    document.getElementById("compareModal").classList.remove("open");
  });

  document.getElementById("clearCompareBtn")?.addEventListener("click", () => {
    compareSet.clear();
    document.querySelectorAll(".compare-toggle-btn").forEach(b => {
      b.classList.remove("active");
      b.textContent = "+ Compare";
    });
    updateCompareDock();
  });

  document.getElementById("openCompareModalBtn")?.addEventListener("click", () => {
    const selected = cachedSchedules.filter(s => compareSet.has(s.id));
    document.getElementById("compareTableSlot").innerHTML = `
      <table class="compare-table">
        <thead>
          <tr>
            <th>Feature</th>
            ${selected.map(s => `<th>${s.bus.operatorName}<br/><small>${s.sourceCity} → ${s.destinationCity}</small></th>`).join("")}
          </tr>
        </thead>
        <tbody>
          <tr><td><strong>Coach Model</strong></td>${selected.map(s => `<td>${s.bus.coachType}</td>`).join("")}</tr>
          <tr><td><strong>Rating</strong></td>${selected.map(s => `<td>★ ${s.bus.rating}</td>`).join("")}</tr>
          <tr><td><strong>Base Berth Fare</strong></td>${selected.map(s => `<td><strong>₹${s.baseFare}</strong></td>`).join("")}</tr>
          <tr><td><strong>Berths Open</strong></td>${selected.map(s => {
            const occ = occupancyMap[s.id] || { booked: 0, total: 36 };
            return `<td>${occ.total - occ.booked} / ${occ.total}</td>`;
          }).join("")}</tr>
          <tr><td><strong>Amenities</strong></td>${selected.map(s => `<td>${s.bus.amenities}</td>`).join("")}</tr>
        </tbody>
      </table>
    `;
    document.getElementById("compareModal").classList.add("open");
  });

  document.getElementById("logoutBtn").addEventListener("click", () => {
    localStorage.removeItem("veloceway_user");
    currentUser = null;
    if (radarStompClient && radarStompClient.connected) radarStompClient.disconnect();
    if (manifestStompClient && manifestStompClient.connected) manifestStompClient.disconnect();
    if (globalAlertStompClient && globalAlertStompClient.connected) globalAlertStompClient.disconnect();
    document.getElementById("appShell").style.display = "none";
    document.getElementById("authGateway").classList.remove("hidden");
    motionController.showToast("Signed out securely.");
  });

  let savedSession = null;

try {
  savedSession = JSON.parse(
    localStorage.getItem("veloceway_user") || "null"
  );
} catch (error) {
  console.error("Invalid saved session:", error);
  localStorage.removeItem("veloceway_user");
}

if (savedSession?.token) {
  try {
    await enterProtectedApp(savedSession);
  } catch (error) {
    console.error("Session restoration failed:", error);
    localStorage.removeItem("veloceway_user");
  }
}
});

/* =====================================================================
   FEATURE 1: INTERACTIVE FORGOT-PASSWORD & 6-DIGIT OTP RESET MODAL
   ===================================================================== */
function ensureForgotPasswordModalDOM() {
  if (document.getElementById("forgotPassModal")) return;
  const modal = document.createElement("div");
  modal.id = "forgotPassModal";
  modal.className = "modal-backdrop";
  modal.style.zIndex = "1100";
  modal.innerHTML = `
    <div class="modal-card" style="max-width:420px;">
      <div class="modal-header">
        <div>
          <span class="operator-badge">ACCOUNT RECOVERY</span>
          <h3 style="font-size:1.2rem;font-weight:800;">Reset Password via OTP</h3>
        </div>
        <button type="button" class="collapse-btn" id="closeForgotPassModal">
          <i data-lucide="x"></i>
        </button>
      </div>
      <div id="forgotPassBody"></div>
    </div>
  `;
  modal.addEventListener("click", e => {
    if (e.target === modal) modal.classList.remove("open");
  });
  document.body.appendChild(modal);
  document.getElementById("closeForgotPassModal").addEventListener("click", () => modal.classList.remove("open"));
  lucide.createIcons();
}


function openForgotPasswordModal(prefillEmail = "") {
  const modal = document.getElementById("forgotPassModal");
  const body = document.getElementById("forgotPassBody");

  const renderEmailStep = () => {
    body.innerHTML = `
      <p class="coach-subtitle" style="margin-bottom:12px;">
        Enter your registered VeloceWay email to receive a 6-digit verification code.
      </p>

      <input type="email" id="otpEmailInput"
        class="checkout-input"
        placeholder="you@veloceway.in" />

      <button type="button" id="sendOtpBtn"
        class="primary-cta-btn"
        style="width:100%;justify-content:center;">
        <span>Send 6-Digit OTP</span>
      </button>
    `;

    document.getElementById("otpEmailInput").value = prefillEmail;

    document.getElementById("sendOtpBtn").addEventListener("click", async () => {
      const targetEmail = document.getElementById("otpEmailInput").value.trim();
      const button = document.getElementById("sendOtpBtn");

      if (!targetEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(targetEmail)) {
        motionController.showToast("Please enter a valid email address.");
        return;
      }

      button.disabled = true;
      button.innerHTML = "<span>Sending OTP...</span>";

      try {
        await apiClient.sendPasswordResetOtp(targetEmail);

        renderOtpVerifyStep(targetEmail);
        motionController.showToast("OTP request submitted. Check your email.");
      } catch (error) {
        motionController.showToast(error.message || "Unable to send OTP.");
        button.disabled = false;
        button.innerHTML = "<span>Send 6-Digit OTP</span>";
      }
    });
  };

  const renderOtpVerifyStep = (targetEmail) => {
    body.innerHTML = `
      <div style="padding:10px 12px;border-radius:10px;
        background:var(--bg-pill-active);color:var(--brand-primary);
        font-size:0.8rem;font-weight:700;">
        <span id="otpSentMessage"></span>
      </div>

      <div class="otp-digit-row">
        ${Array.from({ length: 6 }, (_, i) =>
          `<input type="text" maxlength="1" inputmode="numeric"
            class="otp-digit-input" data-otp-idx="${i}" />`
        ).join("")}
      </div>

      <input type="password" id="newResetPassInput"
        class="checkout-input"
        placeholder="Enter new password (min 6 chars)" />

      <button type="button" id="confirmResetPassBtn"
        class="primary-cta-btn"
        style="width:100%;justify-content:center;">
        <span>Verify OTP & Update Password</span>
      </button>
    `;

    document.getElementById("otpSentMessage").textContent =
      `Code sent to ${targetEmail}`;

    const inputs = Array.from(body.querySelectorAll(".otp-digit-input"));

    inputs.forEach((inp, idx) => {
      inp.addEventListener("input", () => {
        inp.value = inp.value.replace(/\D/g, "").slice(0, 1);

        if (inp.value && idx < 5) {
          inputs[idx + 1].focus();
        }
      });

      inp.addEventListener("keydown", e => {
        if (e.key === "Backspace" && !inp.value && idx > 0) {
          inputs[idx - 1].focus();
        }
      });

      inp.addEventListener("paste", e => {
        e.preventDefault();

        const digits = e.clipboardData.getData("text")
          .replace(/\D/g, "").slice(0, 6);

        digits.split("").forEach((digit, i) => {
          if (inputs[i]) inputs[i].value = digit;
        });
      });
    });

    document.getElementById("confirmResetPassBtn")
      .addEventListener("click", async () => {
        const enteredOtp = inputs.map(i => i.value).join("");
        const newPass = document.getElementById("newResetPassInput").value;
        const button = document.getElementById("confirmResetPassBtn");

        if (enteredOtp.length !== 6) {
          motionController.showToast("Please enter the complete 6-digit OTP.");
          return;
        }

        if (newPass.length < 6) {
          motionController.showToast("Password must be at least 6 characters.");
          return;
        }

        button.disabled = true;
        button.innerHTML = "<span>Updating Password...</span>";

        try {
          await apiClient.resetPassword(targetEmail, enteredOtp, newPass);

          const emailInput = document.getElementById("authEmailInput");
          const passwordInput = document.getElementById("authPassInput");

          if (emailInput) emailInput.value = targetEmail;
          if (passwordInput) passwordInput.value = "";

          modal.classList.remove("open");

          motionController.showToast(
            "Password reset successfully! Please sign in with your new password."
          );
        } catch (error) {
          motionController.showToast(error.message || "Password reset failed.");

          button.disabled = false;
          button.innerHTML = "<span>Verify OTP & Update Password</span>";
        }
      });
  };

  renderEmailStep();
  modal.classList.add("open");
}


/* =====================================================================
   FEATURE 2: PASSENGER PROFILE & VELOCEWAY CLUB LOYALTY TIER MODAL
   ===================================================================== */
function ensureLoyaltyProfileModalDOM() {
  if (document.getElementById("loyaltyProfileModal")) return;
  const modal = document.createElement("div");
  modal.id = "loyaltyProfileModal";
  modal.className = "modal-backdrop";
  modal.innerHTML = `
    <div class="modal-card" style="max-width:480px;">
      <div class="modal-header">
        <div>
          <span class="operator-badge">VELOCEWAY CLUB MEMBER</span>
          <h3 id="profileModalTitle" style="font-size:1.2rem;font-weight:800;">Traveler Profile & Preferences</h3>
        </div>
        <button type="button" class="collapse-btn" id="closeLoyaltyProfileModal">
          <i data-lucide="x"></i>
        </button>
      </div>
      <div id="loyaltyProfileBody"></div>
    </div>
  `;
  modal.addEventListener("click", e => {
    if (e.target === modal) modal.classList.remove("open");
  });
  document.body.appendChild(modal);
  document.getElementById("closeLoyaltyProfileModal").addEventListener("click", () => modal.classList.remove("open"));
  lucide.createIcons();
}

function openLoyaltyProfileModal() {
  if (!currentUser) return;
  const completedTrips = cachedBookings.filter(b => b.bookingStatus !== "CANCELLED").length;
  const rewardPoints = completedTrips * 250 + 500;

  let tierName = "Silver Executive";
  let tierClass = "";
  let nextTierTarget = 3;
  let perkText = "5% bonus cashback on wallet top-ups";

  if (completedTrips >= 6) {
    tierName = "Platinum Royale";
    tierClass = "tier-platinum";
    nextTierTarget = 10;
    perkText = "Free ₹50 berth swaps + complimentary SmartBus Espresso Lounge";
  } else if (completedTrips >= 3) {
    tierName = "Gold Voyager";
    tierClass = "tier-gold";
    nextTierTarget = 6;
    perkText = "Priority Quiet-Zone boarding + 10% lounge dining discount";
  }

  const pct = Math.min(100, Math.round((completedTrips / nextTierTarget) * 100));
  const savedPrefs = JSON.parse(localStorage.getItem(`veloceway_prefs_${currentUser.email}`) || '{"deck":"LOWER","meal":"Veg Gourmet Box","sos":""}');

  document.getElementById("loyaltyProfileBody").innerHTML = `
    <div class="loyalty-banner-card ${tierClass}">
      <div style="display:flex;justify-content:space-between;align-items:center;">
        <span style="font-size:0.74rem;font-weight:800;letter-spacing:0.06em;opacity:0.85;">LOYALTY STATUS</span>
        <span style="background:rgba(255,255,255,0.2);padding:4px 10px;border-radius:99px;font-size:0.75rem;font-weight:800;">
          ${rewardPoints.toLocaleString()} PTS
        </span>
      </div>
      <h2 style="font-size:1.35rem;font-weight:800;margin:6px 0 2px;">${tierName}</h2>
      <small style="opacity:0.9;">${perkText}</small>
      <div class="loyalty-progress-bar">
        <div class="loyalty-progress-fill" style="width:${pct}%;"></div>
      </div>
      <small style="opacity:0.85;">${completedTrips} of ${nextTierTarget} journeys toward next tier milestone</small>
    </div>

    <div style="display:grid;gap:10px;font-size:0.85rem;">
      <div>
        <label style="font-size:0.72rem;font-weight:700;color:var(--text-muted);display:block;margin-bottom:4px;">PREFERRED SLEEPER DECK</label>
        <select id="prefDeckSelect" class="checkout-input" style="margin-bottom:0;">
          <option value="LOWER" ${savedPrefs.deck === "LOWER" ? "selected" : ""}>Lower Deck (Easy Boarding & Low Sway)</option>
          <option value="UPPER" ${savedPrefs.deck === "UPPER" ? "selected" : ""}>Upper Deck (Maximum Privacy & Quiet)</option>
        </select>
      </div>
      <div>
        <label style="font-size:0.72rem;font-weight:700;color:var(--text-muted);display:block;margin-bottom:4px;">ONBOARD MEAL PREFERENCE</label>
        <select id="prefMealSelect" class="checkout-input" style="margin-bottom:0;">
          <option value="Veg Gourmet Box" ${savedPrefs.meal === "Veg Gourmet Box" ? "selected" : ""}>Veg Gourmet Box</option>
          <option value="Non-Veg Executive Platter" ${savedPrefs.meal === "Non-Veg Executive Platter" ? "selected" : ""}>Non-Veg Executive Platter</option>
          <option value="Jain Satvik Meal" ${savedPrefs.meal === "Jain Satvik Meal" ? "selected" : ""}>Jain Satvik Meal</option>
        </select>
      </div>
      <div>
        <label style="font-size:0.72rem;font-weight:700;color:var(--text-muted);display:block;margin-bottom:4px;">LIVE GPS TRIP-SHARE EMERGENCY CONTACT</label>
        <input type="text" id="prefSosInput" class="checkout-input" value="${savedPrefs.sos}" placeholder="e.g. +91 98450 12345 (Auto-notified on boarding)" style="margin-bottom:0;" />
      </div>
      <button type="button" id="saveTravelPrefsBtn" class="primary-cta-btn" style="width:100%;justify-content:center;margin-top:6px;">
        <span>Save Traveler Preferences</span>
      </button>
    </div>
  `;

  document.getElementById("loyaltyProfileModal").classList.add("open");

  document.getElementById("saveTravelPrefsBtn").addEventListener("click", () => {
    const updatedPrefs = {
      deck: document.getElementById("prefDeckSelect").value,
      meal: document.getElementById("prefMealSelect").value,
      sos: document.getElementById("prefSosInput").value.trim()
    };
    localStorage.setItem(`veloceway_prefs_${currentUser.email}`, JSON.stringify(updatedPrefs));
    document.getElementById("loyaltyProfileModal").classList.remove("open");
    motionController.showToast("✓ VeloceWay Club profile & travel preferences saved!");
  });
}

/* =====================================================================
   SMARTBUS LOUNGE & BOARDING HUB PREVIEW MODAL
   ===================================================================== */
function ensureHubLoungeModalDOM() {
  if (document.getElementById("hubLoungeModal")) return;
  const modal = document.createElement("div");
  modal.id = "hubLoungeModal";
  modal.className = "modal-backdrop";
  modal.innerHTML = `
    <div class="modal-card" style="max-width:460px;">
      <div class="modal-header">
        <div>
          <span class="operator-badge">VELOCEWAY SMARTBUS LOUNGE</span>
          <h3 id="hubLoungeTitle" style="font-size:1.2rem;font-weight:800;">Boarding Terminal</h3>
        </div>
        <button type="button" class="collapse-btn" id="closeHubLoungeModal">
          <i data-lucide="x"></i>
        </button>
      </div>
      <div id="hubLoungeBody"></div>
    </div>
  `;
  modal.addEventListener("click", e => {
    if (e.target === modal) modal.classList.remove("open");
  });
  document.body.appendChild(modal);
  document.getElementById("closeHubLoungeModal").addEventListener("click", () => modal.classList.remove("open"));
  lucide.createIcons();
}

function openHubLoungeModal(hubName, cityName) {
  document.getElementById("hubLoungeTitle").textContent = `${hubName} (${cityName})`;
  document.getElementById("hubLoungeBody").innerHTML = `
    <div style="display:grid;gap:12px;font-size:0.86rem;">
      <div style="padding:12px;border-radius:12px;background:var(--bg-subtle);border:1px solid var(--border-light);">
        <strong>Executive Lounge Amenities:</strong>
        <div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:8px;">
          <span class="amenity-chip">❄ Air-Conditioned Lounge</span>
          <span class="amenity-chip">🧳 Valet Baggage Tagging</span>
          <span class="amenity-chip">⚡ EV Fast-Charge Bay</span>
          <span class="amenity-chip">☕ Complimentary Espresso</span>
        </div>
      </div>
      <div style="padding:12px;border-radius:12px;background:var(--bg-pill-active);color:var(--brand-primary);font-weight:600;">
        📍 Gate Reporting: Arrive 15 minutes prior to departure for QR scan & luggage tagging.
      </div>
      <button type="button" id="copyHubCoordBtn" class="primary-cta-btn" style="width:100%;justify-content:center;">
        <i data-lucide="map-pin"></i>
        <span>Copy Lounge Landmark & Directions</span>
      </button>
    </div>
  `;
  document.getElementById("hubLoungeModal").classList.add("open");
  lucide.createIcons();

  document.getElementById("copyHubCoordBtn").addEventListener("click", () => {
    navigator.clipboard?.writeText(`VeloceWay SmartBus Lounge • ${hubName}, ${cityName} (Gate Bay 02)`);
    motionController.showToast(`Copied ${hubName} lounge directions to clipboard!`);
  });
}

/* =====================================================================
   DIGITAL LUGGAGE CLAIM TAG MODAL
   ===================================================================== */
function ensureLuggageTagModalDOM() {
  if (document.getElementById("luggageTagModal")) return;
  const modal = document.createElement("div");
  modal.id = "luggageTagModal";
  modal.className = "modal-backdrop";
  modal.innerHTML = `
    <div class="modal-card" style="max-width:400px;">
      <div class="modal-header">
        <div>
          <span class="operator-badge">VALET BAGGAGE TAG</span>
          <h3 style="font-size:1.15rem;font-weight:800;">Digital Luggage Claim Stub</h3>
        </div>
        <button type="button" class="collapse-btn" id="closeLuggageTagModal">
          <i data-lucide="x"></i>
        </button>
      </div>
      <div id="luggageTagBody"></div>
    </div>
  `;
  modal.addEventListener("click", e => {
    if (e.target === modal) modal.classList.remove("open");
  });
  document.body.appendChild(modal);
  document.getElementById("closeLuggageTagModal").addEventListener("click", () => modal.classList.remove("open"));
  lucide.createIcons();
}

function openLuggageTagModal(booking) {
  const tagId = `${booking.pnrNumber}-BAG-01`;
  const qrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=140x140&data=${encodeURIComponent(tagId)}`;
  document.getElementById("luggageTagBody").innerHTML = `
    <div class="luggage-tag-card">
      <div class="luggage-punch-hole"></div>
      <span class="operator-badge">${escapeHtml(booking.schedule.bus.busNumber)}</span>
      <h2 style="font-size:1.35rem;font-weight:800;margin:8px 0 4px;">${escapeHtml(booking.schedule.sourceCity).toUpperCase()} → ${escapeHtml(booking.schedule.destinationCity).toUpperCase()}</h2>
      <p style="font-size:0.82rem;color:var(--text-secondary);font-weight:700;">${escapeHtml(booking.passengerNames)} • Berth ${escapeHtml(booking.bookedSeats)}</p>
      <img src="${escapeHtml(qrUrl)}" alt="Luggage QR" style="margin:14px auto;border-radius:12px;padding:6px;background:#FFF;border:1px solid var(--border-light);" />
      <div style="font-weight:800;font-size:0.95rem;color:var(--brand-primary);letter-spacing:0.06em;">${escapeHtml(tagId)}</div>
      <small style="display:block;color:var(--text-muted);margin-top:4px;">Present this QR stub at the destination baggage bay</small>
    </div>
    <button type="button" id="copyBagTagBtn" class="primary-cta-btn" style="width:100%;justify-content:center;margin-top:14px;">
      <span>Copy Baggage Tag ID</span>
    </button>
  `;
  document.getElementById("luggageTagModal").classList.add("open");
  document.getElementById("copyBagTagBtn").addEventListener("click", () => {
    navigator.clipboard?.writeText(tagId);
    motionController.showToast(`Copied Baggage Claim ID ${tagId}`);
  });
}

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[char]);
}

/* =====================================================================
   HEADER NOTIFICATION BELL & DISPATCH INBOX
   ===================================================================== */
function setupNotificationBell() {
  const topbarActions = document.querySelector(".topbar-actions");
  if (!topbarActions || document.getElementById("notifBellBtn")) return;

  const bellBtn = document.createElement("button");
  bellBtn.type = "button";
  bellBtn.id = "notifBellBtn";
  bellBtn.className = "icon-pill-btn";
  bellBtn.title = "Automated WhatsApp, Email & Highway Alert Inbox";
  bellBtn.innerHTML = `<i data-lucide="bell" style="width:15px;height:15px;"></i><span>Inbox</span>`;
  topbarActions.prepend(bellBtn);

  const popover = document.createElement("div");
  popover.id = "notifPopover";
  popover.className = "notif-popover";
  document.body.appendChild(popover);

  bellBtn.addEventListener("click", async (e) => {
    e.stopPropagation();
    popover.classList.toggle("open");
    if (popover.classList.contains("open") && currentUser) {
      popover.innerHTML = `<p class="coach-subtitle">Loading dispatch history...</p>`;
      try {
        const logs = await apiClient.getNotifications(currentUser.email);
        popover.innerHTML = `
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;">
            <strong style="font-size:0.95rem;">Dispatch & Alert Center</strong>
            <small style="color:var(--text-muted);">${logs.length} messages</small>
          </div>
          ${logs.length > 0 ? logs.map(n => `
            <div class="notif-item">
              <div style="display:flex;justify-content:space-between;align-items:center;">
                <span class="operator-badge" style="font-size:0.64rem;">${n.channel}</span>
                <small style="color:var(--text-muted);font-size:0.68rem;">${new Date(n.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</small>
              </div>
              <strong style="display:block;margin-top:5px;">${n.title}</strong>
              <div style="color:var(--text-secondary);margin-top:2px;">${n.message}</div>
            </div>
          `).join("") : `<p class="coach-subtitle">No automated dispatches recorded yet.</p>`}
        `;
      } catch (err) {
        popover.innerHTML = `<p class="coach-subtitle">${escapeHtml(err.message)}</p>`;
      }
    }
  });

  document.addEventListener("click", (e) => {
    if (!popover.contains(e.target) && e.target !== bellBtn) {
      popover.classList.remove("open");
    }
  });

  lucide.createIcons();
}

/* =====================================================================
   GLOBAL WEBSOCKET HIGHWAY ALERTS SUBSCRIBER
   ===================================================================== */
function subscribeToHighwayAlerts() {
  if (globalAlertStompClient && globalAlertStompClient.connected) return;
  try {
    const socket = new SockJS("http://localhost:8080/ws-veloceway");
    globalAlertStompClient = Stomp.over(socket);
    globalAlertStompClient.debug = null;
    globalAlertStompClient.connect({}, () => {
      globalAlertStompClient.subscribe("/topic/alerts", msg => {
        activeHighwayAlert = JSON.parse(msg.body);
        motionController.showToast(`⚠ LIVE ROUTE ALERT (${activeHighwayAlert.scheduleLabel}): ${activeHighwayAlert.message}`);
        renderActiveAlertBanner();
      });
    });
  } catch (_) {}
}

function renderActiveAlertBanner() {
  const container = document.getElementById("viewContainer");
  if (!container || !activeHighwayAlert) return;
  document.getElementById("liveHighwayBanner")?.remove();

  const banner = document.createElement("div");
  banner.id = "liveHighwayBanner";
  banner.className = "highway-alert-bar";
  banner.innerHTML = `
    <div>
<span>🚨 ${escapeHtml(activeHighwayAlert.severity || "LIVE CORRIDOR UPDATE")} • ${escapeHtml(activeHighwayAlert.scheduleLabel)}:</span>
<span style="font-weight:500;margin-left:6px;">${escapeHtml(activeHighwayAlert.message)}</span>
    </div>
    <button type="button" id="dismissHighwayAlertBtn" style="background:rgba(255,255,255,0.2);border:none;color:#FFF;padding:4px 10px;border-radius:8px;cursor:pointer;font-weight:700;">
      Dismiss
    </button>
  `;
  container.prepend(banner);
  document.getElementById("dismissHighwayAlertBtn")?.addEventListener("click", () => {
    activeHighwayAlert = null;
    banner.remove();
  });
}

/* =====================================================================
   ATOMIC BERTH SWAP MODAL (₹50 CONVENIENCE FEE + FARE DELTA PREVIEW)
   ===================================================================== */
function ensureSeatSwapModalDOM() {
  if (document.getElementById("seatSwapModal")) return;
  const modal = document.createElement("div");
  modal.id = "seatSwapModal";
  modal.className = "modal-backdrop";
  modal.innerHTML = `
    <div class="modal-card" style="max-width:460px;">
      <div class="modal-header">
        <div>
          <span class="operator-badge">INSTANT BERTH CHANGE</span>
          <h3 id="swapModalTitle" style="font-size:1.2rem;font-weight:800;">Swap Sleeper Berth</h3>
        </div>
        <button type="button" class="collapse-btn" id="closeSeatSwapModal">
          <i data-lucide="x"></i>
        </button>
      </div>
      <div id="swapModalBody"></div>
    </div>
  `;
  document.body.appendChild(modal);
  document.getElementById("closeSeatSwapModal").addEventListener("click", () => modal.classList.remove("open"));
  lucide.createIcons();
}

async function openSeatSwapModal(booking) {
  const modal = document.getElementById("seatSwapModal");
  const body = document.getElementById("swapModalBody");
  document.getElementById("swapModalTitle").textContent = `Swap Berth • ${booking.pnrNumber}`;
  body.innerHTML = `<p class="coach-subtitle">Loading live available berths...</p>`;
  modal.classList.add("open");

  try {
    const seats = await apiClient.getSeats(booking.schedule.id);
    const openSeats = seats.filter(s => s.status === "AVAILABLE");
    const currentSeats = booking.bookedSeats.split(",").map(s => s.trim());

    if (openSeats.length === 0) {
      body.innerHTML = `<p class="coach-subtitle">All berths on this coach are currently occupied.</p>`;
      return;
    }

    body.innerHTML = `
      <div style="display:grid;gap:12px;">
        <div>
          <label style="font-size:0.75rem;font-weight:700;color:var(--text-muted);display:block;margin-bottom:4px;">CURRENT BERTH TO RELEASE</label>
          <select id="swapOldSeatSelect" class="checkout-input" style="margin-bottom:0;">
            ${currentSeats.map(s => `<option value="${escapeHtml(s)}">${escapeHtml(s)}</option>`).join("")}
          </select>
        </div>
        <div>
          <label style="font-size:0.75rem;font-weight:700;color:var(--text-muted);display:block;margin-bottom:4px;">SELECT NEW AVAILABLE BERTH</label>
          <select id="swapNewSeatSelect" class="checkout-input" style="margin-bottom:0;">
            ${openSeats.map(s => `<option value="${escapeHtml(s.id)}" data-price="${escapeHtml(s.price)}">${escapeHtml(s.seatNumber)} (${escapeHtml(s.deck)} Deck • ₹${escapeHtml(s.price)})</option>`).join("")}
          </select>
        </div>
        <div id="swapFareDeltaBox" style="padding:10px 12px;border-radius:10px;background:var(--bg-subtle);font-size:0.8rem;color:var(--text-secondary);">
          Flat <strong>₹50 convenience fee</strong> will be deducted from your VeloceWay Wallet.
        </div>
        <button type="button" id="confirmSeatSwapBtn" class="primary-cta-btn" style="width:100%;justify-content:center;">
          <span>Confirm Berth Swap (₹50)</span>
        </button>
      </div>
    `;

    const newSeatSel = document.getElementById("swapNewSeatSelect");
    const deltaBox = document.getElementById("swapFareDeltaBox");
    const updateDeltaText = () => {
      const chosen = newSeatSel.options[newSeatSel.selectedIndex];
      const targetPrice = Number(chosen?.dataset?.price || booking.schedule.baseFare);
      const diff = targetPrice - Number(booking.schedule.baseFare);
      const diffLabel = diff > 0 ? `+₹${diff} vs base` : diff < 0 ? `-₹${Math.abs(diff)} vs base` : "Same tier fare";
      deltaBox.innerHTML = `Selected berth tier: <strong>${diffLabel}</strong> • Flat <strong>₹50 swap fee</strong> deducted from wallet and QR pass updates immediately.`;
    };
    updateDeltaText();
    newSeatSel.addEventListener("change", updateDeltaText);

    document.getElementById("confirmSeatSwapBtn").addEventListener("click", async () => {
      const oldSeat = document.getElementById("swapOldSeatSelect").value;
      const newSeatId = Number(document.getElementById("swapNewSeatSelect").value);
      try {
        const updated = await apiClient.swapSeat(booking.pnrNumber, oldSeat, newSeatId);
        if (updated && updated.user && updated.user.email === currentUser.email) {
          const updatedUser = { ...currentUser, walletBalance: updated.user.walletBalance };
          localStorage.setItem("veloceway_user", JSON.stringify(updatedUser));
          updateProfileUI(updatedUser);
        }
        modal.classList.remove("open");
        motionController.showToast(`✓ Swapped ${oldSeat} to new berth! PNR ${booking.pnrNumber} updated.`);
        await refreshData();
        renderTicketsView();
      } catch (err) {
        motionController.showToast(err.message);
      }
    });
  } catch (err) {
  body.innerHTML = `<p class="coach-subtitle">${escapeHtml(err.message)}</p>`;
}
}

/* =====================================================================
   OPERATOR PASSENGER MANIFEST SLIDE-OVER DRAWER (WITH SEARCH)
   ===================================================================== */
function ensureManifestDrawerDOM() {
  if (document.getElementById("manifestDrawerBackdrop")) return;
  const backdrop = document.createElement("div");
  backdrop.id = "manifestDrawerBackdrop";
  backdrop.className = "manifest-drawer-backdrop";
  backdrop.innerHTML = `
    <div class="manifest-drawer">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:18px;">
        <div>
          <span class="operator-badge">LIVE MANIFEST</span>
          <h3 id="manifestCoachTitle" style="font-size:1.2rem;font-weight:800;margin-top:4px;">Passenger Roster</h3>
          <small id="manifestCoachSubtitle" style="color:var(--text-muted);font-weight:600;"></small>
        </div>
        <button type="button" class="collapse-btn" id="closeManifestDrawerBtn">
          <i data-lucide="x"></i>
        </button>
      </div>
      <div id="manifestPassengerList"></div>
    </div>
  `;
  backdrop.addEventListener("click", e => {
    if (e.target === backdrop) closeManifestDrawer();
  });
  document.body.appendChild(backdrop);
  document.getElementById("closeManifestDrawerBtn").addEventListener("click", closeManifestDrawer);
  lucide.createIcons();
}

function openManifestDrawer(schedule) {
  activeManifestScheduleId = schedule.id;
  document.getElementById("manifestCoachTitle").textContent = `${schedule.bus.operatorName} (${schedule.bus.busNumber})`;
  document.getElementById("manifestCoachSubtitle").textContent = `${schedule.sourceCity} → ${schedule.destinationCity} • Departure ${new Date(schedule.departureTime).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`;
  renderManifestRows(schedule.id);
  document.getElementById("manifestDrawerBackdrop").classList.add("open");

  if (manifestStompClient && manifestStompClient.connected) manifestStompClient.disconnect();
  try {
    const socket = new SockJS("http://localhost:8080/ws-veloceway");
    manifestStompClient = Stomp.over(socket);
    manifestStompClient.debug = null;
    manifestStompClient.connect({}, () => {
      manifestStompClient.subscribe(`/topic/schedule/${schedule.id}/manifest`, async () => {
        await refreshData();
        if (activeManifestScheduleId === schedule.id) renderManifestRows(schedule.id);
      });
    });
  } catch (_) {}
}

function renderManifestRows(scheduleId) {
  const listEl = document.getElementById("manifestPassengerList");
  if (!listEl) return;

  const passengers = cachedBookings.filter(
    b => b.schedule && b.schedule.id === scheduleId && b.bookingStatus !== "CANCELLED"
  );

  if (passengers.length === 0) {
    listEl.innerHTML = `<div class="coach-card"><p class="coach-subtitle">No active passenger bookings on this departure yet.</p></div>`;
    return;
  }

  listEl.innerHTML = `
    <input type="text" class="manifest-search-input" id="manifestFilterInput" placeholder="Filter roster by passenger name or PNR..." />
    <div id="manifestFilteredRows"></div>
  `;

  const paintRows = (q = "") => {
    const query = q.trim().toLowerCase();
    const matched = passengers.filter(
      p => !query ||
        (p.passengerNames || "").toLowerCase().includes(query) ||
        (p.pnrNumber || "").toLowerCase().includes(query)
    );
    const rowsContainer = document.getElementById("manifestFilteredRows");
    if (!rowsContainer) return;

    if (matched.length === 0) {
      rowsContainer.innerHTML = `<div class="coach-card"><p class="coach-subtitle">No matching passengers found.</p></div>`;
      return;
    }

    rowsContainer.innerHTML = matched.map(p => {
      const isBoarded = p.bookingStatus === "BOARDED";
      const pickup = p.selectedBoardingHub || p.schedule.boardingPoint;
      return `
        <div class="manifest-row">
          <div>
            <strong style="font-size:0.92rem;display:block;">${escapeHtml(p.passengerNames)} ${p.passengerGenders ? `(${escapeHtml(p.passengerGenders)})` : ""}</strong>
            <small style="color:var(--text-muted);font-weight:700;">PNR: ${escapeHtml(p.pnrNumber)} • Berths: ${escapeHtml(p.bookedSeats)}</small>
            <div style="font-size:0.75rem;color:var(--text-secondary);margin-top:3px;">Pickup: ${escapeHtml(pickup)}</div>
            ${p.addOnsSummary && p.addOnsSummary !== "None" ? `<div style="font-size:0.72rem;color:var(--brand-primary);font-weight:700;">Add-ons: ${escapeHtml(p.addOnsSummary)}</div>` : ""}
          </div>
          <div style="text-align:right;display:flex;flex-direction:column;align-items:flex-end;gap:6px;">
            <span class="${isBoarded ? "status-pill-boarded" : "status-pill-pending"}">
              ${isBoarded ? "✓ BOARDED" : "AWAITING GATE"}
            </span>
            ${!isBoarded ? `
              <button type="button" class="seat-pill quick-board-btn" data-pnr="${escapeHtml(p.pnrNumber)}" style="border:none;cursor:pointer;font-size:0.72rem;">
                Check In Now
              </button>
            ` : ""}
          </div>
        </div>
      `;
    }).join("");

    rowsContainer.querySelectorAll(".quick-board-btn").forEach(btn => {
      btn.addEventListener("click", async () => {
        try {
          const res = await apiClient.checkInPassenger(btn.dataset.pnr);
          motionController.showToast(`✓ Checked in ${res.passengerNames} (${res.pnrNumber})`);
          await refreshData();
          renderManifestRows(scheduleId);
          renderAnalyticsView();
        } catch (err) {
          motionController.showToast(err.message);
        }
      });
    });
  };

  paintRows("");
  document.getElementById("manifestFilterInput")?.addEventListener("input", e => paintRows(e.target.value));
}

function closeManifestDrawer() {
  activeManifestScheduleId = null;
  document.getElementById("manifestDrawerBackdrop")?.classList.remove("open");
  if (manifestStompClient && manifestStompClient.connected) manifestStompClient.disconnect();
}

function updateCompareDock() {
  const dock = document.getElementById("compareDock");
  const label = document.getElementById("compareDockLabel");
  if (!dock || !label) return;
  label.textContent = `${compareSet.size} Coach(es) Selected`;
  compareSet.size >= 2 ? dock.classList.add("visible") : dock.classList.remove("visible");
}

async function enterProtectedApp(user) {
  updateProfileUI(user);
  await refreshData();
  subscribeToHighwayAlerts();
  document.getElementById("authGateway").classList.add("hidden");
  document.getElementById("appShell").style.display = "flex";
  switchView("explore");
}

function updateProfileUI(user) {
  currentUser = user;
  document.getElementById("userNameLabel").textContent = user.fullName;
  document.getElementById("userWalletLabel").textContent = `Wallet: ₹${Number(user.walletBalance).toFixed(2)}`;
  document.getElementById("roleBadgeText").textContent = `${user.role} • Verified`;

  const initials = user.fullName
    .split(" ")
    .map(n => n[0])
    .join("")
    .substring(0, 2)
    .toUpperCase();
  document.getElementById("userAvatar").textContent = initials;

  const opGroup = document.getElementById("operatorNavGroup");
  if (opGroup) {
    opGroup.style.display =
    ["ADMIN", "OPERATOR"].includes(user.role) ? "block" : "none";
  }
}

async function loadWalletLedger() {
  const listEl = document.getElementById("walletHistoryList");
  if (!listEl || !currentUser) return;
  try {
    const txns = await apiClient.getWalletHistory(currentUser.email);
    if (!txns || txns.length === 0) {
      listEl.innerHTML = `
        <div style="display:flex;justify-content:space-between;align-items:center;padding:10px 12px;border:1px solid var(--border-light);border-radius:10px;background:var(--bg-solid);">
          <div>
            <strong style="font-size:0.84rem;display:block;">VeloceWay Executive Account Credit</strong>
            <small style="color:var(--text-muted);">Active Wallet Balance</small>
          </div>
          <span style="font-weight:800;color:var(--brand-secondary);">+₹${Number(currentUser.walletBalance).toFixed(2)}</span>
        </div>
      `;
      return;
    }
    listEl.innerHTML = txns.map(t => `
      <div style="display:flex;justify-content:space-between;align-items:center;padding:10px 12px;border:1px solid var(--border-light);border-radius:10px;background:var(--bg-solid);">
        <div>
          <strong style="font-size:0.84rem;display:block;">${t.description}</strong>
          <small style="color:var(--text-muted);">${new Date(t.createdAt).toLocaleString()}</small>
        </div>
        <span style="font-weight:800;color:${t.type === "CREDIT" ? "var(--brand-secondary)" : "var(--brand-rose)"};">
          ${t.type === "CREDIT" ? "+" : "-"}₹${Number(t.amount).toFixed(2)}
        </span>
      </div>
    `).join("");
  } catch (err) {
    listEl.innerHTML = `<p class="coach-subtitle">${err.message}</p>`;
  }
}



async function refreshData() {
  try {
    cachedSchedules = await apiClient.getAllSchedules();

    const isStaff = ["ADMIN", "OPERATOR"].includes(currentUser.role);

    cachedBookings = isStaff
      ? await apiClient.getAllBookings()
      : await apiClient.getMyBookings();

    backendOfflineNotice = false;

    await Promise.all(
      cachedSchedules.map(async s => {
        try {
          const seats = await apiClient.getSeats(s.id);
          const booked = seats.filter(
            seat => seat.status === "BOOKED"
          ).length;

          const isSurge =
            seats.length > 0 && booked / seats.length >= 0.75;

          occupancyMap[s.id] = {
            booked,
            total: seats.length,
            isSurge
          };
        } catch (_) {
          occupancyMap[s.id] = {
            booked: 0,
            total: 36,
            isSurge: false
          };
        }
      })
    );

    const activeTicketCount = cachedBookings.filter(
      b => b.bookingStatus !== "CANCELLED"
    ).length;

    document.getElementById("routeCountBadge").textContent =
      cachedSchedules.length;

    document.getElementById("ticketCountBadge").textContent =
      activeTicketCount;

    return true;

  } catch (error) {
    console.error("Dashboard refresh failed:", error);

    if (error.status === 401) {
      localStorage.removeItem("veloceway_user");
      currentUser = null;
      backendOfflineNotice = false;

      motionController.showToast(
        "Your session has expired. Please log in again."
      );

      return false;
    }

    backendOfflineNotice = true;

    document.getElementById("routeCountBadge").textContent =
      cachedSchedules.length;

    document.getElementById("ticketCountBadge").textContent =
      cachedBookings.filter(
        b => b.bookingStatus !== "CANCELLED"
      ).length;

    return true;
  }
}



function switchView(view) {
  if (view !== "radar" && radarStompClient && radarStompClient.connected) {
    radarStompClient.disconnect();
  }

  const titleEl = document.getElementById("viewTitle");
  const subEl = document.getElementById("viewSubtitle");

  if (view === "explore") {
    titleEl.textContent = "Explore Luxury Coaches";
    subEl.textContent = "Real-time berth availability, dynamic surge pricing & WebSocket locks";
    renderExploreView();
  } else if (view === "tickets") {
    titleEl.textContent = "My Digital Boarding Passes";
    subEl.textContent = "Verified PNR e-tickets with instant berth swap, luggage tags & PDF export";
    renderTicketsView();
  } else if (view === "radar") {
    titleEl.textContent = "Live Fleet Telemetry & Interactive GPS Map";
    subEl.textContent = "Real-time WebSocket GPS highway corridor tracking & waypoint ETA";
    renderRadarView();
  } else if (view === "analytics") {
    titleEl.textContent = "Operator Fleet, Manifest & Highway Alerts";
    subEl.textContent = "Broadcast live route alerts, inspect passenger manifests & verify QR passes";
    renderAnalyticsView();
  }

  renderActiveAlertBanner();
}

function renderExploreView() {
  const container = document.getElementById("viewContainer");
  const todayStr = new Date().toISOString().split("T")[0];

  const baseLowest = cachedSchedules.length > 0
    ? Math.min(...cachedSchedules.map(s => s.baseFare))
    : 899;

  const dayCards = Array.from({ length: 5 }, (_, idx) => {
    const d = new Date(Date.now() + idx * 86400000);
    const iso = d.toISOString().split("T")[0];
    const label = idx === 0
      ? "Today"
      : idx === 1
      ? "Tomorrow"
      : d.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" });
    const dayFare = idx === 2 ? Math.max(499, baseLowest - 100) : idx === 0 ? baseLowest : baseLowest + 50;
    return { iso, label, minFare: `₹${dayFare}`, active: idx === 0 };
  });

  const uniqueCities = Array.from(
    new Set(cachedSchedules.flatMap(s => [s.sourceCity, s.destinationCity]).filter(Boolean))
  ).sort();

  const upcomingPass = cachedBookings.find(
    b => b.bookingStatus === "CONFIRMED" || b.bookingStatus === "BOARDED"
  );

  const recents = JSON.parse(localStorage.getItem("veloceway_recent_searches") || "[]");
  const watched = getWatchlist();

  const popularCorridors = [
    ["Bengaluru", "Hyderabad"],
    ["Bengaluru", "Chennai"],
    ["Bengaluru", "Goa"],
    ["Bengaluru", "Mysuru"]
  ];

  container.innerHTML = `
    ${backendOfflineNotice ? `
      <div class="offline-retry-card">
        <div>
          <strong style="color:var(--brand-rose);display:block;">⚠ Live API Connection Interrupted</strong>
          <small style="color:var(--text-secondary);">Showing cached session data. Ensure Spring Boot backend is running on localhost:8080.</small>
        </div>
        <button type="button" class="primary-cta-btn" id="retryBackendBtn" style="padding:8px 14px;font-size:0.78rem;">
          Retry Connection
        </button>
      </div>
    ` : ""}

    ${upcomingPass ? `
      <div class="upcoming-trip-banner">
        <div style="display:flex;align-items:center;gap:12px;">
          <span class="operator-badge" style="margin:0;">UPCOMING TRIP • ${upcomingPass.pnrNumber}</span>
          <div style="font-size:0.86rem;">
            <strong>${upcomingPass.schedule.sourceCity} → ${upcomingPass.schedule.destinationCity}</strong>
            <span style="color:var(--text-secondary);margin-left:6px;">• Berths: <strong>${upcomingPass.bookedSeats}</strong></span>
          </div>
        </div>
        <div style="display:flex;gap:8px;">
          <button type="button" class="seat-pill" id="quickTrackRadarBtn" style="border:1px solid #BFDBFE;cursor:pointer;">
            📍 Track Live
          </button>
          <button type="button" class="primary-cta-btn" id="quickViewPassBtn" style="padding:7px 14px;font-size:0.78rem;">
            View QR Pass
          </button>
        </div>
      </div>
    ` : ""}

    <datalist id="veloceCityOptions">
      ${uniqueCities.map(city => `<option value="${city}"></option>`).join("")}
    </datalist>

    <div class="search-capsule">
      <div class="input-field-box">
        <label>Departure City</label>
        <input type="text" id="sourceInput" list="veloceCityOptions" value="Bengaluru" placeholder="From city..." />
      </div>

      <button class="swap-cities-btn" id="swapBtn" title="Swap Cities">
        <i data-lucide="arrow-left-right"></i>
      </button>

      <div class="input-field-box">
        <label>Arrival City</label>
        <input type="text" id="destinationInput" list="veloceCityOptions" value="Hyderabad" placeholder="To city..." />
      </div>

      <div class="input-field-box">
        <label>Travel Date</label>
        <input type="date" id="dateInput" value="${todayStr}" />
      </div>

      <button class="primary-cta-btn" id="searchBtn">
        <i data-lucide="search"></i>
        <span>Find Coaches</span>
      </button>
    </div>

    <div class="promo-callout-strip" id="promoCalloutStrip">
      <div>
        <span class="operator-badge" style="margin-right:6px;">LIMITED OFFER</span>
        <span>Save <strong>20%</strong> on luxury sleeper bookings with code <strong>VELOCE20</strong> (or <strong>FIRST500</strong> on ₹1,500+)</span>
      </div>
      <button type="button" class="seat-pill" id="copyPromoBannerBtn" style="border:1px solid #BFDBFE;cursor:pointer;font-size:0.74rem;">
        Copy VELOCE20
      </button>
    </div>

    ${watched.length > 0 ? `
      <div class="watchlist-bar">
        <span style="font-size:0.72rem;font-weight:800;color:var(--text-muted);text-transform:uppercase;">★ Watchlist:</span>
        ${watched.map(w => {
          const matches = cachedSchedules.filter(
            s => s.sourceCity.toLowerCase() === w.from.toLowerCase() && s.destinationCity.toLowerCase() === w.to.toLowerCase()
          );
          const openSum = matches.reduce((sum, m) => {
            const occ = occupancyMap[m.id] || { booked: 0, total: 36 };
            return sum + (occ.total - occ.booked);
          }, 0);
          return `
            <button type="button" class="watch-route-chip watch-jump-btn" data-wfrom="${w.from}" data-wto="${w.to}">
              <span>${w.key}</span>
              <span>(${openSum} open)</span>
            </button>
          `;
        }).join("")}
      </div>
    ` : ""}

    ${recents.length > 0 ? `
      <div class="recent-searches-row">
        <span style="font-weight:800;color:var(--text-muted);text-transform:uppercase;font-size:0.72rem;">Recent:</span>
        ${recents.map(r => `
          <button type="button" class="corridor-quick-chip recent-search-chip" data-rfrom="${r.from}" data-rto="${r.to}">
            🕒 ${r.from} → ${r.to}
          </button>
        `).join("")}
      </div>
    ` : ""}

    <div class="quick-corridors-row">
      <span style="font-size:0.75rem;font-weight:800;color:var(--text-muted);text-transform:uppercase;">Popular Corridors:</span>
      ${popularCorridors.map(([from, to]) => `
        <button type="button" class="corridor-quick-chip" data-from="${from}" data-to="${to}">
          ${from} → ${to}
        </button>
      `).join("")}
      <button type="button" class="corridor-quick-chip" id="showAllRoutesChip" style="border-style:dashed;">
        Show All Routes (${cachedSchedules.length})
      </button>
    </div>

    <div class="fare-calendar-strip">
      ${dayCards.map(c => `
        <div class="fare-day-card ${c.active ? "active" : ""}" data-date="${c.iso}">
          <small>${c.label}</small>
          <strong>From ${c.minFare}</strong>
        </div>
      `).join("")}
    </div>

    <div class="filter-toolbar">
      <div class="filter-pills">
        <button class="filter-chip ${activeFilter === "ALL" ? "active" : ""}" data-filter="ALL">All Coaches</button>
        <button class="filter-chip ${activeFilter === "TOP_RATED" ? "active" : ""}" data-filter="TOP_RATED">★ 4.8+ Top Rated</button>
        <button class="filter-chip ${activeFilter === "PRIME" ? "active" : ""}" data-filter="PRIME">VeloceWay Prime</button>
        <button class="filter-chip ${activeFilter === "SEATS_OPEN" ? "active" : ""}" data-filter="SEATS_OPEN">10+ Berths Open</button>
      </div>

      <select class="sort-select" id="sortSelect">
        <option value="DEFAULT" ${activeSort === "DEFAULT" ? "selected" : ""}>Sort: Recommended</option>
        <option value="FARE_ASC" ${activeSort === "FARE_ASC" ? "selected" : ""}>Fare: Low to High</option>
        <option value="FARE_DESC" ${activeSort === "FARE_DESC" ? "selected" : ""}>Fare: High to Low</option>
        <option value="RATING_DESC" ${activeSort === "RATING_DESC" ? "selected" : ""}>Highest Rated</option>
      </select>
    </div>

    <div class="results-summary-bar" id="resultsSummaryBar"></div>
    <div class="coach-list" id="coachList"></div>
  `;

  lucide.createIcons();
  motionController.animateEntrance();

  document.getElementById("retryBackendBtn")?.addEventListener("click", async () => {
    await refreshData();
    renderExploreView();
    motionController.showToast("Re-synced live schedules & seat telemetry.");
  });

  container.querySelectorAll(".watch-jump-btn").forEach(btn => {
    btn.addEventListener("click", () => {
      document.getElementById("sourceInput").value = btn.dataset.wfrom;
      document.getElementById("destinationInput").value = btn.dataset.wto;
      currentList = cachedSchedules.filter(
        s => s.sourceCity.toLowerCase() === btn.dataset.wfrom.toLowerCase() && s.destinationCity.toLowerCase() === btn.dataset.wto.toLowerCase()
      );
      applyFiltersAndRender();
    });
  });

  document.getElementById("quickViewPassBtn")?.addEventListener("click", () => {
    document.querySelector('[data-view="tickets"]')?.click();
  });

  document.getElementById("quickTrackRadarBtn")?.addEventListener("click", () => {
    document.querySelector('[data-view="radar"]')?.click();
  });

  document.getElementById("copyPromoBannerBtn")?.addEventListener("click", () => {
    navigator.clipboard?.writeText("VELOCE20");
    motionController.showToast("Copied promo code VELOCE20 to clipboard!");
  });

  let currentList = [...cachedSchedules];
  const applyFiltersAndRender = () => {
    let filtered = [...currentList];
    if (activeFilter === "TOP_RATED") filtered = filtered.filter(s => s.bus.rating >= 4.8);
    else if (activeFilter === "PRIME") filtered = filtered.filter(s => s.bus.operatorName.toLowerCase().includes("prime"));
    else if (activeFilter === "SEATS_OPEN") {
      filtered = filtered.filter(s => {
        const occ = occupancyMap[s.id] || { booked: 0, total: 36 };
        return occ.total - occ.booked >= 10;
      });
    }

    if (activeSort === "FARE_ASC") filtered.sort((a, b) => a.baseFare - b.baseFare);
    else if (activeSort === "FARE_DESC") filtered.sort((a, b) => b.baseFare - a.baseFare);
    else if (activeSort === "RATING_DESC") filtered.sort((a, b) => b.bus.rating - a.bus.rating);

    const summaryEl = document.getElementById("resultsSummaryBar");
    if (summaryEl) {
      const lowestShown = filtered.length > 0 ? Math.min(...filtered.map(s => s.baseFare)) : 0;
      summaryEl.innerHTML = `
        <span>Showing ${filtered.length} of ${cachedSchedules.length} luxury coach(es)</span>
        <span>${filtered.length > 0 ? `Starting from ₹${lowestShown}` : ""}</span>
      `;
    }

    renderCoachCards(filtered);
  };

  applyFiltersAndRender();

  container.querySelectorAll(".recent-search-chip").forEach(chip => {
    chip.addEventListener("click", () => {
      document.getElementById("sourceInput").value = chip.dataset.rfrom;
      document.getElementById("destinationInput").value = chip.dataset.rto;
      document.getElementById("searchBtn").click();
    });
  });

  container.querySelectorAll(".corridor-quick-chip[data-from]").forEach(chip => {
    chip.addEventListener("click", () => {
      const from = chip.dataset.from;
      const to = chip.dataset.to;
      document.getElementById("sourceInput").value = from;
      document.getElementById("destinationInput").value = to;
      currentList = cachedSchedules.filter(
        s => s.sourceCity.toLowerCase() === from.toLowerCase() && s.destinationCity.toLowerCase() === to.toLowerCase()
      );
      applyFiltersAndRender();
      motionController.showToast(`Showing ${currentList.length} coach(es) on ${from} → ${to}`);
    });
  });

  document.getElementById("showAllRoutesChip")?.addEventListener("click", () => {
    currentList = [...cachedSchedules];
    applyFiltersAndRender();
  });

  container.querySelectorAll(".fare-day-card").forEach(card => {
    card.addEventListener("click", () => {
      container.querySelectorAll(".fare-day-card").forEach(c => c.classList.remove("active"));
      card.classList.add("active");
      document.getElementById("dateInput").value = card.dataset.date;
      motionController.showToast(`Selected travel date: ${card.dataset.date}`);
    });
  });

  container.querySelectorAll(".filter-chip").forEach(chip => {
    chip.addEventListener("click", () => {
      container.querySelectorAll(".filter-chip").forEach(c => c.classList.remove("active"));
      chip.classList.add("active");
      activeFilter = chip.dataset.filter;
      applyFiltersAndRender();
    });
  });

  document.getElementById("sortSelect").addEventListener("change", (e) => {
    activeSort = e.target.value;
    applyFiltersAndRender();
  });

  document.getElementById("swapBtn").addEventListener("click", () => {
    const src = document.getElementById("sourceInput");
    const dest = document.getElementById("destinationInput");
    const tmp = src.value;
    src.value = dest.value;
    dest.value = tmp;
  });

  document.getElementById("searchBtn").addEventListener("click", async () => {
    const src = document.getElementById("sourceInput").value;
    const dest = document.getElementById("destinationInput").value;
    const date = document.getElementById("dateInput").value;

    const updatedRecents = JSON.parse(localStorage.getItem("veloceway_recent_searches") || "[]")
      .filter(r => !(r.from.toLowerCase() === src.trim().toLowerCase() && r.to.toLowerCase() === dest.trim().toLowerCase()));
    updatedRecents.unshift({ from: src.trim(), to: dest.trim() });
    localStorage.setItem("veloceway_recent_searches", JSON.stringify(updatedRecents.slice(0, 3)));

    const listEl = document.getElementById("coachList");
    if (listEl) {
      listEl.innerHTML = `<div class="skeleton-card"></div><div class="skeleton-card"></div>`;
    }
    try {
      currentList = await apiClient.searchSchedules(src, dest, date);
      applyFiltersAndRender();
      motionController.showToast(`Found ${currentList.length} coach(es) for ${src} → ${dest}`);
    } catch (err) {
      motionController.showToast(err.message);
    }
  });
}

function renderCoachCards(schedules) {
  const list = document.getElementById("coachList");
  if (!schedules || schedules.length === 0) {
    list.innerHTML = `<div class="coach-card"><h3>No coaches match your active filter.</h3><p class="coach-subtitle">Click "Show All Routes" or switch back to "All Coaches".</p></div>`;
    return;
  }

  const watchedKeys = new Set(getWatchlist().map(w => w.key));

  list.innerHTML = schedules.map(item => {
    const depTime = new Date(item.departureTime).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    const arrTime = new Date(item.arrivalTime).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    const amenities = (item.bus.amenities || "").split(",").map(a => `<span class="amenity-chip">${a.trim()}</span>`).join("");

    const occ = occupancyMap[item.id] || { booked: 0, total: 36, isSurge: false };
    const availableCount = occ.total - occ.booked;
    const displayFare = occ.isSurge ? Math.round(item.baseFare * 1.15) : item.baseFare;
    const isComparing = compareSet.has(item.id);
    const co2Saved = getCo2SavedKg(item.sourceCity, item.destinationCity);
    const routeKey = `${item.sourceCity} → ${item.destinationCity}`;
    const isWatched = watchedKeys.has(routeKey);

    return `
      <article class="coach-card">
        <div class="coach-card-grid">
          <div>
            <div style="display:flex;align-items:center;flex-wrap:wrap;gap:6px;">
              <span class="operator-badge">★ ${item.bus.rating} • ${item.bus.operatorName}</span>
              <span class="berths-open-pill">${availableCount} Berths Left</span>
              <span class="eco-co2-pill">🌱 ${co2Saved} kg CO₂ saved</span>
              ${occ.isSurge ? `<span class="surge-badge" style="margin-left:0;">🔥 +15% Demand</span>` : ""}
              <button type="button" class="filter-chip compare-toggle-btn ${isComparing ? "active" : ""}" data-compare-id="${item.id}" style="padding:4px 10px;font-size:0.74rem;">
                ${isComparing ? "✓ Comparing" : "+ Compare"}
              </button>
              <button type="button" class="filter-chip watch-star-btn watch-toggle-btn ${isWatched ? "active" : ""}" data-wsrc="${item.sourceCity}" data-wdst="${item.destinationCity}">
                ${isWatched ? "★ Watching" : "★ Watch"}
              </button>
            </div>
            <h2 class="coach-title">${item.bus.coachType}</h2>
            <p class="coach-subtitle">${item.bus.busNumber} • ${item.sourceCity} → ${item.destinationCity}</p>
          </div>

          <div class="route-timeline">
            <div class="time-block">
              <h3>${depTime}</h3>
              <span class="hub-link" data-hub="${item.boardingPoint}" data-city="${item.sourceCity}" title="${item.boardingPoint} (Click to preview SmartBus Lounge)">${item.boardingPoint}</span>
            </div>
            <div class="route-line">
              <span class="route-pill" title="Click for Route Stops & Refund Policy">Overnight Express</span>
            </div>
            <div class="time-block" style="text-align:right;">
              <h3>${arrTime}</h3>
              <span class="hub-link" data-hub="${item.droppingPoint}" data-city="${item.destinationCity}" title="${item.droppingPoint} (Click to preview Arrival Terminal)">${item.droppingPoint}</span>
            </div>
          </div>

          <div class="fare-action-box">
            <div class="fare-price">₹${displayFare} <small>/ berth</small></div>
            <button class="primary-cta-btn select-seats-btn" data-id="${item.id}" style="margin-left:auto;margin-top:10px;padding:11px 18px;">
              <span>Select Berths</span>
              <i data-lucide="chevron-down"></i>
            </button>
          </div>
        </div>

        <div class="amenities-row">${amenities}</div>
        <div class="seat-drawer-slot" id="drawer-${item.id}"></div>
      </article>
    `;
  }).join("");

  lucide.createIcons();
  motionController.animateCoachCards();

  list.querySelectorAll(".watch-toggle-btn").forEach(btn => {
    btn.addEventListener("click", () => {
      toggleWatchCorridor(btn.dataset.wsrc, btn.dataset.wdst);
      renderExploreView();
    });
  });

  list.querySelectorAll(".hub-link").forEach(el => {
    el.addEventListener("click", () => openHubLoungeModal(el.dataset.hub, el.dataset.city));
  });

  list.querySelectorAll(".route-pill").forEach((pill, idx) => {
    pill.addEventListener("click", () => {
      const s = schedules[idx];
      document.getElementById("policyBusBadge").textContent = `${s.bus.busNumber} • ${s.bus.operatorName}`;
      document.getElementById("policyTitle").textContent = `${s.sourceCity} → ${s.destinationCity} Route & Policy`;
      document.getElementById("policyBodySlot").innerHTML = `
        <div style="display:grid;gap:12px;font-size:0.88rem;">
          <div style="padding:12px;border-radius:12px;background:var(--bg-subtle);">
            <strong>1. Origin Hub:</strong> ${s.boardingPoint} (${new Date(s.departureTime).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })})<br/>
            <strong>2. Mid-Corridor Express Halt:</strong> Electronic City Highway Hub<br/>
            <strong>3. Destination Hub:</strong> ${s.droppingPoint} (${new Date(s.arrivalTime).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })})
          </div>
          <div style="padding:12px;border-radius:12px;background:var(--bg-pill-active);color:var(--brand-primary);font-weight:600;">
            ✓ Instant 85% Wallet Refund (100% with Zero-Cancellation add-on).<br/>
            ✓ 5-Minute Live WebSocket Berth Lock guarantees zero double-booking.
          </div>
        </div>
      `;
      document.getElementById("routePolicyModal").classList.add("open");
    });
  });

  list.querySelectorAll(".compare-toggle-btn").forEach(btn => {
    btn.addEventListener("click", () => {
      const id = Number(btn.dataset.compareId);
      if (compareSet.has(id)) {
        compareSet.delete(id);
        btn.classList.remove("active");
        btn.textContent = "+ Compare";
      } else {
        if (compareSet.size >= 3) {
          motionController.showToast("Select up to 3 coaches to compare.");
          return;
        }
        compareSet.add(id);
        btn.classList.add("active");
        btn.textContent = "✓ Comparing";
      }
      updateCompareDock();
    });
  });

  list.querySelectorAll(".select-seats-btn").forEach(btn => {
    btn.addEventListener("click", () => {
      const schedule = schedules.find(s => s.id === Number(btn.dataset.id));
      seatLayoutEngine.openDrawer(schedule, currentUser, async (booking) => {
        if (booking && booking.user && booking.user.email === currentUser.email) {
          const updatedUser = { ...currentUser, walletBalance: booking.user.walletBalance };
          localStorage.setItem("veloceway_user", JSON.stringify(updatedUser));
          updateProfileUI(updatedUser);
        }
        await refreshData();
        document.querySelector('[data-view="tickets"]').click();
      });
    });
  });
}

function renderTicketsView() {
  const container = document.getElementById("viewContainer");
  if (cachedBookings.length === 0) {
    container.innerHTML = `<div class="coach-card"><h3>No boarding passes issued yet</h3><p class="coach-subtitle">Select a berth in Explore Coaches to generate your first digital QR pass.</p></div>`;
    return;
  }

  const packingItems = [
    "Government ID & PNR QR Pass",
    "Light Jacket / Shawl (21°C AC Cabin)",
    "Power Bank & Charging Cable",
    "Neck Pillow, Eye Mask & Earplugs",
    "Personal Water Bottle & Snacks"
  ];

  container.innerHTML = `
    <div class="passes-grid">
      ${cachedBookings.map(b => {
        const isCancelled = b.bookingStatus === "CANCELLED";
        const isBoarded = b.bookingStatus === "BOARDED";
        const refundRate = b.zeroCancellation ? 1.0 : 0.85;
        const refundPreview = (b.totalAmount * refundRate).toFixed(0);
        const boardingLabel = b.selectedBoardingHub || b.schedule.boardingPoint;
        const droppingLabel = b.selectedDroppingHub || b.schedule.droppingPoint;

        const safePnr = escapeHtml(b.pnrNumber);
const safeStatus = escapeHtml(b.bookingStatus);
const safeSource = escapeHtml(b.schedule.sourceCity);
const safeDestination = escapeHtml(b.schedule.destinationCity);
const safeBoarding = escapeHtml(boardingLabel);
const safeDropping = escapeHtml(droppingLabel);
const safePassenger = escapeHtml(b.passengerNames);
const safeSeats = escapeHtml(b.bookedSeats);
const safeCoach = escapeHtml(b.schedule.bus.coachType);
const safeAddOns = escapeHtml(b.addOnsSummary);
const qrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=120x120&data=${encodeURIComponent(b.pnrNumber)}`;

        return `
          <div class="boarding-pass ${isCancelled ? "cancelled-card" : ""}">
            <div class="pass-header" style="${isBoarded ? "background:linear-gradient(135deg,#059669 0%,#0D9488 100%);" : ""}">
              <div>
                <span style="font-size:0.75rem;opacity:0.85;font-weight:700;">VELOCEWAY EXECUTIVE PASS</span>
                <h3 style="font-size:1.15rem;font-weight:800;">${b.pnrNumber}</h3>
              </div>
              <span style="background:rgba(255,255,255,0.22);padding:5px 12px;border-radius:99px;font-size:0.78rem;font-weight:700;">${b.bookingStatus}</span>
            </div>
            <div class="pass-body">
              <div class="pass-route-row">
                <div>
                  <small style="color:var(--text-muted);font-weight:700;">ORIGIN</small>
                  <h2 style="font-size:1.3rem;font-weight:800;">${b.schedule.sourceCity}</h2>
                  <small style="color:var(--text-secondary);font-size:0.75rem;">${boardingLabel}</small>
                </div>
                <i data-lucide="bus" style="color:var(--brand-primary);"></i>
                <div style="text-align:right;">
                  <small style="color:var(--text-muted);font-weight:700;">DESTINATION</small>
                  <h2 style="font-size:1.3rem;font-weight:800;">${b.schedule.destinationCity}</h2>
                  <small style="color:var(--text-secondary);font-size:0.75rem;">${droppingLabel}</small>
                </div>
              </div>
              <p class="coach-subtitle"><strong>Passenger:</strong> ${b.passengerNames} • <strong>Berths:</strong> ${b.bookedSeats}</p>
              <p class="coach-subtitle"><strong>Coach:</strong> ${b.schedule.bus.coachType}</p>
              ${b.addOnsSummary && b.addOnsSummary !== "None" ? `<p class="coach-subtitle" style="color:var(--brand-primary);font-weight:700;"><strong>Add-Ons:</strong> ${b.addOnsSummary}</p>` : ""}
              <div class="pass-divider"></div>
              <div class="pass-qr-row">
                <div>
                  <small style="color:var(--text-muted);font-weight:700;">${isCancelled ? `REFUNDED (${b.zeroCancellation ? "100%" : "85%"})` : "TOTAL PAID"}</small>
                  <h3 style="font-size:1.25rem;font-weight:800;color:${isCancelled ? "var(--brand-rose)" : "var(--brand-secondary)"};">
                    ₹${isCancelled ? refundPreview : b.totalAmount}
                  </h3>
                </div>
                <img class="qr-box" src="https://api.qrserver.com/v1/create-qr-code/?size=120x120&data=${b.pnrNumber}" alt="PNR QR" />
              </div>

              ${isCancelled ? `
                <div class="pass-actions-row">
                  <button class="print-pass-btn" disabled style="margin-top:0;opacity:0.65;cursor:not-allowed;">
                    <span>Wallet Credited</span>
                  </button>
                  <button class="cancel-pass-btn remove-pass-btn" data-remove-pnr="${b.pnrNumber}">
                    <i data-lucide="trash-2"></i>
                    <span>Remove Ticket</span>
                  </button>
                </div>
              ` : isBoarded ? `
                <div class="pass-actions-row">
                  <button class="print-pass-btn" style="margin-top:0;" data-pnr="${b.pnrNumber}">
                    <i data-lucide="file-down" style="color:#059669;"></i>
                    <span>Download PDF</span>
                  </button>
                  <button class="cancel-pass-btn remove-pass-btn" data-remove-pnr="${b.pnrNumber}">
                    <i data-lucide="trash-2"></i>
                    <span>Remove</span>
                  </button>
                </div>
              ` : `
                <div class="pass-actions-row">
                  <button class="print-pass-btn" style="margin-top:0;" data-pnr="${b.pnrNumber}">
                    <i data-lucide="file-down"></i>
                    <span>Download PDF</span>
                  </button>
                  <button class="cancel-pass-btn" data-cancel-pnr="${b.pnrNumber}" data-refund="${refundPreview}" data-pct="${b.zeroCancellation ? "100%" : "85%"}">
                    <i data-lucide="x-circle"></i>
                    <span>Cancel (₹${refundPreview})</span>
                  </button>
                </div>
                <div class="pass-actions-row" style="margin-top:8px;">
                  <button type="button" class="print-pass-btn swap-berth-trigger" data-swap-pnr="${b.pnrNumber}" style="margin-top:0;">
                    <i data-lucide="repeat"></i>
                    <span>Swap Berth (₹50)</span>
                  </button>
                  <button type="button" class="print-pass-btn luggage-tag-trigger" data-bag-pnr="${b.pnrNumber}" style="margin-top:0;">
                    <i data-lucide="briefcase"></i>
                    <span>Luggage Tag</span>
                  </button>
                </div>
                <button type="button" class="print-pass-btn share-whatsapp-trigger" data-share-pnr="${b.pnrNumber}" style="margin-top:8px;">
                  <i data-lucide="share-2"></i>
                  <span>Copy WhatsApp Pass Summary</span>
                </button>
                <button type="button" class="sos-safety-btn sos-trigger-btn" data-sos-pnr="${b.pnrNumber}" style="width:100%;justify-content:center;margin-top:8px;">
                  <i data-lucide="shield-alert" style="width:14px;height:14px;"></i>
                  <span>Share Live Trip / Emergency SOS</span>
                </button>
              `}

              ${!isCancelled ? `
                <button type="button" class="print-pass-btn packing-toggle-btn" data-pack-pnr="${b.pnrNumber}" style="margin-top:8px;">
                  <i data-lucide="check-square"></i>
                  <span>Overnight Packing List</span>
                </button>
                <div class="packing-checklist-panel" id="packingPanel-${b.pnrNumber}">
                  ${packingItems.map((item, i) => {
                    const storageKey = `veloceway_pack_${b.pnrNumber}_${i}`;
                    const isChecked = localStorage.getItem(storageKey) === "1";
                    return `
                      <label class="packing-item-row ${isChecked ? "checked" : ""}" data-pack-key="${escapeHtml(storageKey)}">
                        <input type="checkbox" ${isChecked ? "checked" : ""} />
                        <span>${item}</span>
                      </label>
                    `;
                  }).join("")}
                </div>
              ` : ""}

              ${!isCancelled && !b.passengerRating ? `
                <div style="display:flex;gap:8px;margin-top:10px;">
                  <select class="checkout-input" id="rateSelect-${b.pnrNumber}" style="margin-bottom:0;padding:8px 10px;font-size:0.8rem;">
                    <option value="5">★★★★★ (5.0 Excellent)</option>
                    <option value="4">★★★★☆ (4.0 Great)</option>
                    <option value="3">★★★☆☆ (3.0 Good)</option>
                  </select>
                  <button type="button" class="seat-pill rate-pass-btn" data-rate-pnr="${b.pnrNumber}" style="border:1px solid #BFDBFE;cursor:pointer;white-space:nowrap;">
                    Submit Rating
                  </button>
                </div>
              ` : b.passengerRating ? `
                <small style="display:block;margin-top:8px;color:var(--brand-secondary);font-weight:700;">★ You rated this coach ${b.passengerRating}/5</small>
              ` : ""}
            </div>
          </div>
        `;
      }).join("")}
    </div>
  `;

  lucide.createIcons();

  container.querySelectorAll(".packing-toggle-btn").forEach(btn => {
    btn.addEventListener("click", () => {
      document.getElementById(`packingPanel-${btn.dataset.packPnr}`)?.classList.toggle("open");
    });
  });

  container.querySelectorAll(".packing-item-row input[type='checkbox']").forEach(chk => {
    chk.addEventListener("change", () => {
      const row = chk.closest(".packing-item-row");
      localStorage.setItem(row.dataset.packKey, chk.checked ? "1" : "0");
      row.classList.toggle("checked", chk.checked);
    });
  });

  container.querySelectorAll(".print-pass-btn:not(.swap-berth-trigger):not(.luggage-tag-trigger):not(.share-whatsapp-trigger):not(.packing-toggle-btn)").forEach(btn => {
    btn.addEventListener("click", () => {
      const card = btn.closest(".boarding-pass");
      const pnr = btn.dataset.pnr;
      document.querySelectorAll(".boarding-pass").forEach(c => c.classList.remove("printing"));
      card.classList.add("printing");
      motionController.showToast(`Generating PDF E-Ticket for ${pnr}...`);
      setTimeout(() => {
        window.print();
        card.classList.remove("printing");
      }, 200);
    });
  });

  container.querySelectorAll(".swap-berth-trigger").forEach(btn => {
    btn.addEventListener("click", () => {
      const booking = cachedBookings.find(b => b.pnrNumber === btn.dataset.swapPnr);
      if (booking) openSeatSwapModal(booking);
    });
  });

  container.querySelectorAll(".luggage-tag-trigger").forEach(btn => {
    btn.addEventListener("click", () => {
      const booking = cachedBookings.find(b => b.pnrNumber === btn.dataset.bagPnr);
      if (booking) openLuggageTagModal(booking);
    });
  });

  container.querySelectorAll(".share-whatsapp-trigger").forEach(btn => {
    btn.addEventListener("click", () => {
      const b = cachedBookings.find(x => x.pnrNumber === btn.dataset.sharePnr);
      if (!b) return;
      const summary = `🚌 *VeloceWay Executive Boarding Pass*\nPNR: *${b.pnrNumber}* (${b.bookingStatus})\nRoute: ${b.schedule.sourceCity} → ${b.schedule.destinationCity}\nPickup: ${b.selectedBoardingHub || b.schedule.boardingPoint}\nPassenger: ${b.passengerNames} | Berths: *${b.bookedSeats}*\nCoach: ${b.schedule.bus.busNumber}`;
      navigator.clipboard?.writeText(summary);
      motionController.showToast(`Copied WhatsApp E-Ticket for ${b.pnrNumber}!`);
    });
  });

  container.querySelectorAll(".sos-trigger-btn").forEach(btn => {
    btn.addEventListener("click", () => {
      const b = cachedBookings.find(x => x.pnrNumber === btn.dataset.sosPnr);
      if (!b) return;
      const prefs = JSON.parse(localStorage.getItem(`veloceway_prefs_${currentUser.email}`) || "{}");
      const contact = prefs.sos || "VeloceWay 24x7 Command Center";
      const sosMsg = `🚨 VeloceWay Live Safety Share • Passenger: ${b.passengerNames} | PNR: ${b.pnrNumber} | Coach: ${b.schedule.bus.busNumber} (${b.schedule.sourceCity} → ${b.schedule.destinationCity}, Berth ${b.bookedSeats}) | Emergency Contact: ${contact}`;
      navigator.clipboard?.writeText(sosMsg);
      motionController.showToast(`🛡️ Safety telemetry copied & dispatched to ${contact}!`);
    });
  });

  container.querySelectorAll(".cancel-pass-btn:not(.remove-pass-btn)").forEach(btn => {
    btn.addEventListener("click", async () => {
      const pnr = btn.dataset.cancelPnr;
      const refund = btn.dataset.refund;
      const pct = btn.dataset.pct || "85%";
      if (!confirm(`Cancel ticket ${pnr}? ₹${refund} (${pct}) will be refunded instantly to your VeloceWay Wallet.`)) {
        return;
      }

      try {
        const cancelledBooking = await apiClient.cancelBooking(pnr);
        if (cancelledBooking && cancelledBooking.user && cancelledBooking.user.email === currentUser.email) {
          const updatedUser = { ...currentUser, walletBalance: cancelledBooking.user.walletBalance };
          localStorage.setItem("veloceway_user", JSON.stringify(updatedUser));
          updateProfileUI(updatedUser);
        }
        motionController.showToast(`Ticket ${pnr} cancelled! ₹${refund} credited to wallet.`);
        await refreshData();
        renderTicketsView();
      } catch (err) {
        motionController.showToast(err.message);
      }
    });
  });

  container.querySelectorAll(".remove-pass-btn").forEach(btn => {
    btn.addEventListener("click", async () => {
      const pnr = btn.dataset.removePnr;
      if (!confirm(`Permanently remove boarding pass ${pnr} from your history?`)) {
        return;
      }
      try {
        await apiClient.deleteBooking(pnr);
        motionController.showToast(`Removed pass ${pnr}.`);
        await refreshData();
        renderTicketsView();
      } catch (err) {
        motionController.showToast(err.message);
      }
    });
  });

  container.querySelectorAll(".rate-pass-btn").forEach(btn => {
    btn.addEventListener("click", async () => {
      const pnr = btn.dataset.ratePnr;
      const stars = Number(document.getElementById(`rateSelect-${pnr}`).value);
      try {
        await apiClient.rateBooking(pnr, stars, "Verified VeloceWay Journey");
        motionController.showToast(`★ Rated ${stars}/5! Coach rating updated live.`);
        await refreshData();
        renderTicketsView();
      } catch (err) {
        motionController.showToast(err.message);
      }
    });
  });
}

function renderRadarView() {
  const container = document.getElementById("viewContainer");
  const radarMaps = {};

  container.innerHTML = cachedSchedules.map((s, idx) => {
    const progress = (25 + idx * 19) % 85;
    return `
      <div class="radar-track" id="radar-card-${s.id}">
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;">
          <div>
            <span class="operator-badge">${s.bus.busNumber} • LIVE INTERACTIVE GPS MAP</span>
            <h3 class="coach-title">${s.sourceCity} → ${s.destinationCity}</h3>
          </div>
          <div style="display:flex;align-items:center;gap:10px;">
            <span id="radar-speed-${s.id}" style="font-weight:800;color:var(--brand-secondary);">Cruising • 84 km/h</span>
            <button type="button" class="seat-pill share-radar-btn" data-route="${s.sourceCity} → ${s.destinationCity}" data-bus="${s.bus.busNumber}" style="border:1px solid #BFDBFE;cursor:pointer;">
              Share Live Link
            </button>
          </div>
        </div>

        <div id="leaflet-map-${s.id}" class="live-leaflet-map"></div>

        <div class="waypoint-stepper">
          <div class="waypoint-node passed">
            <strong style="color:#059669;">✓ Departed</strong>
            <div style="color:var(--text-secondary);">${s.boardingPoint}</div>
          </div>
          <div class="waypoint-node ${progress >= 50 ? "passed" : ""}">
            <strong style="color:#D97706;">• Mid-Corridor Halt</strong>
            <div style="color:var(--text-secondary);">NH Highway Express Plaza</div>
          </div>
          <div class="waypoint-node">
            <strong style="color:var(--brand-primary);" id="radar-eta-${s.id}">ETA: On Schedule</strong>
            <div style="color:var(--text-secondary);">${s.droppingPoint}</div>
          </div>
        </div>

        <div style="display:flex;justify-content:space-between;font-size:0.82rem;color:var(--text-secondary);font-weight:700;margin-top:12px;">
          <span>Coach: ${s.bus.coachType}</span>
          <span id="radar-pct-${s.id}">${progress}% Corridor Completed</span>
        </div>
      </div>
    `;
  }).join("");

  if (typeof L !== "undefined") {
    cachedSchedules.forEach((s, idx) => {
      const progress = (25 + idx * 19) % 85;
      const startCoords = getCityLatLng(s.sourceCity, [12.9716, 77.5946]);
      const endCoords = getCityLatLng(s.destinationCity, [17.3850, 78.4867]);
      const currentCoords = interpolateLatLng(startCoords, endCoords, progress);

      const map = L.map(`leaflet-map-${s.id}`, { scrollWheelZoom: false });
      L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
        attribution: "&copy; OpenStreetMap contributors"
      }).addTo(map);

      L.circleMarker(startCoords, { radius: 7, color: "#0D9488", fillColor: "#0D9488", fillOpacity: 1 })
        .bindPopup(`<strong>Origin:</strong> ${s.boardingPoint}`)
        .addTo(map);

      L.circleMarker(endCoords, { radius: 7, color: "#2563EB", fillColor: "#2563EB", fillOpacity: 1 })
        .bindPopup(`<strong>Destination:</strong> ${s.droppingPoint}`)
        .addTo(map);

      L.polyline([startCoords, endCoords], { color: "#2563EB", weight: 4, dashArray: "8, 8", opacity: 0.75 }).addTo(map);

      const busIcon = L.divIcon({
        className: "",
        html: `<div class="veloce-bus-pin">🚌</div>`,
        iconSize: [30, 30],
        iconAnchor: [15, 15]
      });

      const busMarker = L.marker(currentCoords, { icon: busIcon })
        .bindPopup(`<strong>${s.bus.operatorName}</strong><br/>${s.bus.busNumber} • ${progress}% Completed`)
        .addTo(map);

      map.fitBounds([startCoords, endCoords], { padding: [32, 32] });
      radarMaps[s.id] = { map, busMarker, startCoords, endCoords };
    });
  }

  container.querySelectorAll(".share-radar-btn").forEach(btn => {
    btn.addEventListener("click", () => {
      const linkText = `📍 Live VeloceWay GPS Telemetry • ${btn.dataset.route} (${btn.dataset.bus}) • Track live at http://localhost:5500/veloceway-frontend/index.html`;
      navigator.clipboard?.writeText(linkText);
      motionController.showToast("Copied live telemetry tracking link!");
    });
  });

  const socket = new SockJS("http://localhost:8080/ws-veloceway");
  radarStompClient = Stomp.over(socket);
  radarStompClient.debug = null;
  radarStompClient.connect({}, () => {
    radarStompClient.subscribe("/topic/radar", msg => {
      const frame = JSON.parse(msg.body);
      const entry = radarMaps[frame.scheduleId];
      if (entry) {
        const nextPos = interpolateLatLng(entry.startCoords, entry.endCoords, frame.progressPercent);
        entry.busMarker.setLatLng(nextPos);
        entry.busMarker.setPopupContent(`<strong>${frame.busNumber}</strong><br/>Speed: ${frame.speedKmph} km/h • ${frame.progressPercent}%`);
      }

      const speed = document.getElementById(`radar-speed-${frame.scheduleId}`);
      const pct = document.getElementById(`radar-pct-${frame.scheduleId}`);
      const eta = document.getElementById(`radar-eta-${frame.scheduleId}`);
      if (speed) speed.textContent = `Cruising • ${frame.speedKmph} km/h`;
      if (pct) pct.textContent = `${frame.progressPercent}% Corridor Completed`;
      if (eta) eta.textContent = `ETA: ${frame.etaText}`;
    });
  });
}

function renderAnalyticsView() {
  const container = document.getElementById("viewContainer");
  const activeBookings = cachedBookings.filter(b => b.bookingStatus !== "CANCELLED");
  const boardedCount = cachedBookings.filter(b => b.bookingStatus === "BOARDED").length;
  const totalRevenue = activeBookings.reduce((sum, b) => sum + b.totalAmount, 0);

  const occEntries = Object.values(occupancyMap);
  const totalCap = occEntries.reduce((sum, o) => sum + (o.total || 36), 0);
  const totalBooked = occEntries.reduce((sum, o) => sum + (o.booked || 0), 0);
  const avgOccPct = totalCap > 0 ? Math.round((totalBooked / totalCap) * 100) : 0;

  const tomorrow = new Date(Date.now() + 86400000).toISOString().split("T")[0];
  const dayAfter = new Date(Date.now() + 2 * 86400000).toISOString().split("T")[0];

  container.innerHTML = `
    <div class="kpi-grid" style="grid-template-columns:repeat(4,1fr);">
      <div class="kpi-card">
        <span style="font-size:0.8rem;font-weight:700;color:var(--text-muted);">ACTIVE LUXURY COACHES</span>
        <div class="kpi-value">${cachedSchedules.length} Routes</div>
      </div>
      <div class="kpi-card">
        <span style="font-size:0.8rem;font-weight:700;color:var(--text-muted);">TICKETS / GATE BOARDED</span>
        <div class="kpi-value">${activeBookings.length} / ${boardedCount} Boarded</div>
      </div>
      <div class="kpi-card">
        <span style="font-size:0.8rem;font-weight:700;color:var(--text-muted);">AVG FLEET OCCUPANCY</span>
        <div class="kpi-value" style="color:var(--brand-secondary);">${avgOccPct}%</div>
      </div>
      <div class="kpi-card">
        <span style="font-size:0.8rem;font-weight:700;color:var(--text-muted);">NET TICKET REVENUE</span>
        <div class="kpi-value" style="color:var(--brand-primary);">₹${totalRevenue}</div>
      </div>
    </div>

    <div class="studio-form-card">
      <span class="operator-badge">WEBSOCKET CORRIDOR DISPATCH</span>
      <h3 class="coach-title">Broadcast Live Highway Alert to Passengers</h3>
      <div style="display:grid;grid-template-columns:1fr 1.6fr auto;gap:10px;margin-top:14px;">
        <select id="alertRouteSelect" class="checkout-input" style="margin-bottom:0;">
          ${cachedSchedules.map(s => `<option value="${s.sourceCity} → ${s.destinationCity} (${s.bus.busNumber})">${s.sourceCity} → ${s.destinationCity}</option>`).join("")}
        </select>
        <input type="text" id="alertMessageInput" class="checkout-input" placeholder="e.g. Scheduled 15-min gourmet highway plaza halt at Kurnool" style="margin-bottom:0;" />
        <button type="button" id="sendAlertBroadcastBtn" class="primary-cta-btn">
          <i data-lucide="radio"></i>
          <span>Broadcast Alert</span>
        </button>
      </div>
    </div>

    <div class="studio-form-card">
      <span class="operator-badge">LIVE TRIP MANIFESTS</span>
      <h3 class="coach-title">Scheduled Fleet & Passenger Boarding Rosters</h3>
      <div style="display:grid;gap:10px;margin-top:14px;">
        ${cachedSchedules.map(s => {
          const paxCount = activeBookings.filter(b => b.schedule && b.schedule.id === s.id).length;
          return `
            <div style="display:flex;justify-content:space-between;align-items:center;padding:12px 16px;border:1px solid var(--border-light);border-radius:12px;background:var(--bg-subtle);">
              <div>
                <strong style="font-size:0.92rem;">${s.bus.operatorName} • ${s.sourceCity} → ${s.destinationCity}</strong>
                <div style="font-size:0.78rem;color:var(--text-muted);">${s.bus.busNumber} • ${paxCount} Confirmed Booking(s)</div>
              </div>
              <button type="button" class="seat-pill open-manifest-btn" data-schedule-id="${s.id}" style="border:1px solid #BFDBFE;cursor:pointer;">
                View Manifest (${paxCount})
              </button>
            </div>
          `;
        }).join("")}
      </div>
    </div>

    <div class="studio-form-card">
      <span class="operator-badge">GATE BOARDING VERIFICATION</span>
      <h3 class="coach-title">Verify Passenger PNR & Issue Gate Check-In</h3>
      <div style="display:flex;gap:12px;margin-top:14px;">
        <input type="text" class="checkout-input" id="gatePnrInput" placeholder="Enter or Scan PNR (e.g. VW-007A37)" style="margin-bottom:0;text-transform:uppercase;font-weight:800;max-width:360px;" />
        <button type="button" class="primary-cta-btn" id="verifyGateBtn">
          <i data-lucide="qr-code"></i>
          <span>Verify & Board Passenger</span>
        </button>
      </div>


<!-- QR Code Scanner -->
<div id="qrScannerSection" class="qr-scanner-section" style="display: none; margin-top: 16px;">

    <h4>Scan Passenger Ticket QR Code</h4>

    <div id="qrReader" style="width: 100%; max-width: 400px; margin: 12px auto;"></div>

    <button type="button" id="stopQrScannerBtn" class="secondary-cta-btn">
        Stop Scanner
    </button>

</div>

<button type="button" id="openQrScannerBtn" class="secondary-cta-btn"
        style="margin-top: 12px;">
    <i data-lucide="scan-qr-code"></i>
    <span>Scan QR Code</span>
</button>


      <div class="checkin-result-box" id="checkinResultBox"></div>
    </div>

    <div class="studio-form-card">
      <div>
        <span class="operator-badge">OPERATOR FLEET DISPATCH</span>
        <h3 class="coach-title">Deploy New Luxury Coach & Auto-Generate 36 Berths</h3>
      </div>

      <form id="newRouteForm">
        <div class="studio-form-grid">
          <div class="studio-field">
            <label>Operator Brand</label>
            <input type="text" class="checkout-input" id="opName" value="VeloceWay Royale" required />
          </div>
          <div class="studio-field">
            <label>Registration Number</label>
            <input type="text" class="checkout-input" id="busNum" placeholder="e.g. KA-09-VW-8899" required />
          </div>
          <div class="studio-field">
            <label>Coach Model</label>
            <input type="text" class="checkout-input" id="coachModel" value="Mercedes-Benz SHD 2436 Sleeper (2+1)" required />
          </div>

          <div class="studio-field">
            <label>Origin City</label>
            <input type="text" class="checkout-input" id="newSrcCity" value="Bengaluru" required />
          </div>
          <div class="studio-field">
            <label>Destination City</label>
            <input type="text" class="checkout-input" id="newDestCity" value="Mysuru" required />
          </div>
          <div class="studio-field">
            <label>Base Lower Berth Fare (₹)</label>
            <input type="number" class="checkout-input" id="newFare" value="899" min="200" required />
          </div>

          <div class="studio-field">
            <label>Boarding Point</label>
            <input type="text" class="checkout-input" id="newBoard" value="Satellite Bus Terminal" required />
          </div>
          <div class="studio-field">
            <label>Dropping Point</label>
            <input type="text" class="checkout-input" id="newDrop" value="Suburban KSRTC Terminal" required />
          </div>
          <div class="studio-field">
            <label>Amenities (Comma-Separated)</label>
            <input type="text" class="checkout-input" id="newAmenities" value="Starlink WiFi,Live GPS,USB-C,Refreshments" />
          </div>

          <div class="studio-field">
            <label>Departure Date & Time</label>
            <input type="datetime-local" class="checkout-input" id="newDepTime" value="${tomorrow}T21:30" required />
          </div>
          <div class="studio-field">
            <label>Arrival Date & Time</label>
            <input type="datetime-local" class="checkout-input" id="newArrTime" value="${dayAfter}T01:30" required />
          </div>
          <div class="studio-field" style="display:flex;align-items:flex-end;padding-bottom:10px;">
            <button type="submit" class="primary-cta-btn" style="width:100%;justify-content:center;">
              <i data-lucide="plus-circle"></i>
              <span>Deploy Coach & 36 Seats</span>
            </button>
          </div>
        </div>
      </form>
    </div>

    <div class="kpi-card">
      <h3 style="margin-bottom:16px;">Route Revenue & Yield Performance</h3>
      <canvas id="revenueChart" height="90"></canvas>
    </div>
  `;

  lucide.createIcons();

  document.getElementById("sendAlertBroadcastBtn")?.addEventListener("click", async () => {
    const routeLabel = document.getElementById("alertRouteSelect").value;
    const msg = document.getElementById("alertMessageInput").value.trim();
    if (!msg) return;
    try {
      await apiClient.broadcastAlert(routeLabel, "HIGHWAY TELEMETRY", msg);
      document.getElementById("alertMessageInput").value = "";
    } catch (err) {
      motionController.showToast(err.message);
    }
  });

  container.querySelectorAll(".open-manifest-btn").forEach(btn => {
    btn.addEventListener("click", () => {
      const schedule = cachedSchedules.find(s => s.id === Number(btn.dataset.scheduleId));
      if (schedule) openManifestDrawer(schedule);
    });
  });

  
// Shared passenger check-in function
async function processGateCheckIn(pnr) {
  const resBox = document.getElementById("checkinResultBox");

  if (!pnr) {
    resBox.className = "checkin-result-box error";
    resBox.textContent = "Please enter or scan a valid Ticket ID.";
    return;
  }

  try {
    const boarded = await apiClient.checkInPassenger(pnr.trim().toUpperCase());

    resBox.className = "checkin-result-box success";
    resBox.textContent = `✓ BOARDING APPROVED: ${boarded.passengerNames} (${boarded.pnrNumber}) • Berths: ${boarded.bookedSeats} • Coach: ${boarded.schedule.bus.busNumber}`;

    motionController.showToast(
      `Passenger ${boarded.passengerNames} checked in!`
    );

    await refreshData();

  } catch (err) {
    resBox.className = "checkin-result-box error";
    resBox.textContent = `✕ ${err.message}`;
  }
}

// Manual Ticket ID verification
document.getElementById("verifyGateBtn").addEventListener("click", async () => {
  const pnr = document.getElementById("gatePnrInput").value.trim();
  await processGateCheckIn(pnr);
});

// QR scanner
let gateQrScanner = null;
let qrCheckInProcessing = false;

document.getElementById("openQrScannerBtn").addEventListener("click", async () => {
  const scannerSection = document.getElementById("qrScannerSection");

  try {
    if (typeof Html5Qrcode === "undefined") {
      throw new Error("QR scanner library could not be loaded.");
    }

    scannerSection.style.display = "block";

    gateQrScanner = new Html5Qrcode("qrReader");

    await gateQrScanner.start(
      { facingMode: "environment" },
      {
        fps: 10,
        qrbox: { width: 250, height: 250 }
      },
      async (decodedText) => {
        if (qrCheckInProcessing) return;

        qrCheckInProcessing = true;

        try {
          const pnr = decodedText.trim().toUpperCase();

          document.getElementById("gatePnrInput").value = pnr;

          await stopGateQrScanner();
          await processGateCheckIn(pnr);

        } finally {
          qrCheckInProcessing = false;
        }
      },
      () => {}
    );

  } catch (err) {
    motionController.showToast(err.message);
    await stopGateQrScanner();
  }
});

// Stop scanner
async function stopGateQrScanner() {
  if (gateQrScanner) {
    try {
      if (gateQrScanner.isScanning) {
        await gateQrScanner.stop();
      }

      await gateQrScanner.clear();
    } catch (err) {
      console.error("QR scanner cleanup:", err);
    }

    gateQrScanner = null;
  }

  const scannerSection = document.getElementById("qrScannerSection");

  if (scannerSection) {
    scannerSection.style.display = "none";
  }
}

document.getElementById("stopQrScannerBtn").addEventListener("click", async () => {
  await stopGateQrScanner();
});


  document.getElementById("newRouteForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const payload = {
      operatorName: document.getElementById("opName").value,
      busNumber: document.getElementById("busNum").value,
      coachType: document.getElementById("coachModel").value,
      sourceCity: document.getElementById("newSrcCity").value,
      destinationCity: document.getElementById("newDestCity").value,
      baseFare: Number(document.getElementById("newFare").value),
      boardingPoint: document.getElementById("newBoard").value,
      droppingPoint: document.getElementById("newDrop").value,
      amenities: document.getElementById("newAmenities").value,
      departureTime: document.getElementById("newDepTime").value,
      arrivalTime: document.getElementById("newArrTime").value
    };

    try {
      const created = await apiClient.createSchedule(payload);
      motionController.showToast(`🚀 Deployed ${created.bus.busNumber} (${created.sourceCity} → ${created.destinationCity}) with 36 berths!`);
      await refreshData();
      renderAnalyticsView();
    } catch (err) {
      motionController.showToast(err.message);
    }
  });

 const ctx = document.getElementById("revenueChart");
  if (ctx) {
    if (window.veloceYieldChart instanceof Chart) {
      window.veloceYieldChart.destroy();
    }

    const labels = cachedSchedules.map(s => `${s.bus.busNumber} • ${s.sourceCity} → ${s.destinationCity}`);
    const yieldFares = cachedSchedules.map(s => {
      const occ = occupancyMap[s.id] || { isSurge: false };
      return occ.isSurge ? Math.round(s.baseFare * 1.15) : s.baseFare;
    });
    const occupancyRates = cachedSchedules.map(s => {
      const occ = occupancyMap[s.id] || { booked: 0, total: 36 };
      return occ.total > 0 ? Math.round((occ.booked / occ.total) * 100) : 0;
    });
    const barColors = cachedSchedules.map(s => {
      const occ = occupancyMap[s.id] || { isSurge: false };
      return occ.isSurge ? "#F59E0B" : "#2563EB";
    });

    window.veloceYieldChart = new Chart(ctx, {
      type: "bar",
      data: {
        labels,
        datasets: [
          {
            type: "bar",
            label: "Effective Berth Fare (₹)",
            data: yieldFares,
            backgroundColor: barColors,
            borderRadius: 10,
            yAxisID: "yFare",
            order: 2
          },
          {
            type: "line",
            label: "Berth Occupancy (%)",
            data: occupancyRates,
            borderColor: "#0D9488",
            backgroundColor: "rgba(13, 148, 136, 0.15)",
            borderWidth: 3,
            pointRadius: 4,
            pointBackgroundColor: "#0D9488",
            tension: 0.35,
            fill: false,
            yAxisID: "yOcc",
            order: 1
          }
        ]
      },
      options: {
        responsive: true,
        interaction: { mode: "index", intersect: false },
        plugins: {
          legend: { display: true, position: "top" }
        },
        scales: {
          yFare: {
            type: "linear",
            position: "left",
            beginAtZero: true,
            title: { display: true, text: "Fare (₹)" }
          },
          yOcc: {
            type: "linear",
            position: "right",
            min: 0,
            max: 100,
            grid: { drawOnChartArea: false },
            title: { display: true, text: "Occupancy (%)" }
          }
        }
      }
    });
  }}