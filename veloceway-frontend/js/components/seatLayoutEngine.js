import { apiClient } from "../api/apiClient.js";
import { motionController } from "../animations/motionController.js";

let activeStompClient = null;
let activeHoldTimer = null;

const ADDON_CATALOG = [
  { code: "INSURANCE", label: "🛡 Insurance", price: 29 },
  { code: "ZERO_CANCEL", label: "♻ Zero-Cancel", price: 79 },
  { code: "MEAL", label: "🍱 Meal Box", price: 149 }
];

const QUIET_ZONE_NUMBERS = new Set([
  "L7", "L8", "L9", "L10", "L11", "L12",
  "U7", "U8", "U9", "U10", "U11", "U12"
]);

export const seatLayoutEngine = {
  async openDrawer(schedule, currentUser, onBookingSuccess) {
    const slot = document.getElementById(`drawer-${schedule.id}`);

    if (slot.innerHTML.trim() !== "") {
      slot.innerHTML = "";
      clearInterval(activeHoldTimer);
      return;
    }

    document.querySelectorAll(".seat-drawer-slot").forEach(el => (el.innerHTML = ""));
    clearInterval(activeHoldTimer);

    const seats = await apiClient.getSeats(schedule.id);

    const bookedCount = seats.filter(s => s.status === "BOOKED").length;
    const isSurge = seats.length > 0 && bookedCount / seats.length >= 0.75;
    if (isSurge) {
      seats.forEach(s => {
        if (s.status !== "BOOKED") {
          s.price = Math.round(s.price * 1.15);
        }
      });
    }

    const myLockedSeats = seats.filter(
      s => s.status === "LOCKED" && s.lockedByUserEmail === currentUser.email
    );

    let initialExpiresAt = null;
    if (myLockedSeats.length > 0) {
      const timestamps = myLockedSeats
        .map(s => (s.lockExpiresAt ? new Date(s.lockExpiresAt).getTime() : null))
        .filter(Boolean);
      initialExpiresAt = timestamps.length > 0 ? Math.min(...timestamps) : Date.now() + 300000;
    }

    const state = {
      activeDeck: "LOWER",
      berthFilter: "ALL", // ALL | LOWER | UPPER | SOLO
      seats,
      isSurge,
      highlightQuietZone: false,
      selectedBoardingHub: schedule.boardingPoint,
      boardingMultiplier: 1.0,
      selectedDroppingHub: schedule.droppingPoint,
      droppingMultiplier: 1.0,
      selectedIds: new Set(myLockedSeats.map(s => s.id)),
      seatGenders: {},
      selectedAddOns: new Set(["INSURANCE"]),
      holdExpiresAt: initialExpiresAt,
      appliedPromo: null
    };

    myLockedSeats.forEach(s => {
      state.seatGenders[s.id] = s.status === "LADIES_ONLY" ? "F" : "M";
    });

    this.connectWebSocket(schedule.id, state, () =>
      this.renderDrawer(slot, schedule, state, currentUser, onBookingSuccess)
    );
    this.renderDrawer(slot, schedule, state, currentUser, onBookingSuccess);
    this.syncHoldTimer(slot, schedule, state, currentUser, onBookingSuccess);
    motionController.animateDeckFlip(slot.querySelector(".dual-deck-stack"));
  },

  syncHoldTimer(slot, schedule, state, currentUser, onBookingSuccess) {
    clearInterval(activeHoldTimer);
    if (state.selectedIds.size === 0) {
      state.holdExpiresAt = null;
      return;
    }
    if (!state.holdExpiresAt) {
      state.holdExpiresAt = Date.now() + 5 * 60 * 1000;
    }

    const updateBadge = () => {
      const badge = document.getElementById(`seatHoldTimer-${schedule.id}`);
      if (!badge) return;
      const remainingMs = Math.max(0, state.holdExpiresAt - Date.now());
      const totalSecs = Math.floor(remainingMs / 1000);
      const mins = String(Math.floor(totalSecs / 60)).padStart(2, "0");
      const secs = String(totalSecs % 60).padStart(2, "0");
      badge.textContent = `${mins}:${secs}`;

      if (remainingMs <= 0) {
        clearInterval(activeHoldTimer);
        state.selectedIds.clear();
        state.seatGenders = {};
        state.holdExpiresAt = null;
        state.appliedPromo = null;
        motionController.showToast("5-minute berth hold expired. Please re-select your seats.");
        this.renderDrawer(slot, schedule, state, currentUser, onBookingSuccess);
      }
    };

    updateBadge();
    activeHoldTimer = setInterval(updateBadge, 1000);
  },

  connectWebSocket(scheduleId, state, rerender) {
    if (activeStompClient && activeStompClient.connected) {
      activeStompClient.disconnect();
    }
    const socket = new SockJS("http://localhost:8080/ws-veloceway");
    activeStompClient = Stomp.over(socket);
    activeStompClient.debug = null;

    activeStompClient.connect({}, () => {
      activeStompClient.subscribe(`/topic/schedule/${scheduleId}/seats`, msg => {
        const update = JSON.parse(msg.body);
        const target = state.seats.find(s => s.id === update.seatId);
        if (target) {
          target.status = update.status;
          target.lockedByUserEmail = update.lockedByUserEmail;
          if (update.status === "BOOKED" || update.status === "AVAILABLE") {
            state.selectedIds.delete(target.id);
            delete state.seatGenders[target.id];
            if (state.selectedIds.size === 0) {
              state.holdExpiresAt = null;
              clearInterval(activeHoldTimer);
            }
            state.appliedPromo = null;
          }
          rerender();
        }
      });
    });
  },

  renderDrawer(slot, schedule, state, currentUser, onBookingSuccess) {
    const selectedSeats = state.seats.filter(s => state.selectedIds.has(s.id));
    const hubMultiplier = Number((state.boardingMultiplier * state.droppingMultiplier).toFixed(2));
    const berthSubtotal = selectedSeats.reduce((sum, s) => sum + Math.round(s.price * hubMultiplier), 0);

    const addOnPerPax = ADDON_CATALOG
      .filter(a => state.selectedAddOns.has(a.code))
      .reduce((sum, a) => sum + a.price, 0);
    const addOnsTotal = addOnPerPax * selectedSeats.length;
    const baseTotal = berthSubtotal + addOnsTotal;

    if (baseTotal === 0 || (state.appliedPromo && state.appliedPromo.promoCode === "FIRST500" && baseTotal < 1500)) {
      state.appliedPromo = null;
    }

    const discount = state.appliedPromo ? state.appliedPromo.discountAmount : 0;
    const finalTotal = Math.max(0, baseTotal - discount);

    const remainingSecs = state.holdExpiresAt
      ? Math.max(0, Math.floor((state.holdExpiresAt - Date.now()) / 1000))
      : 300;
    const initialTimerText = `${String(Math.floor(remainingSecs / 60)).padStart(2, "0")}:${String(remainingSecs % 60).padStart(2, "0")}`;

    const renderDeckMatrix = (deckName, showSteering) => {
      const dSeats = state.seats.filter(s => s.deck === deckName);
      return `
        <div class="bus-cabin-shell">
          <div class="cabin-left-rail">
            ${showSteering ? `<div class="steering-wheel-badge" title="Driver Steering"></div>` : `<div></div>`}
            <span class="vertical-deck-label">${deckName === "UPPER" ? "Upper" : "Lower"}</span>
          </div>

          <div class="berth-grid-2plus1">
            ${dSeats.map((seat, idx) => {
              const col = (idx % 6) + 1;
              const rowGroup = Math.floor(idx / 6);
              const gridRow = rowGroup === 2 ? 4 : rowGroup + 1;
              const isSoloRow = rowGroup === 2;

              let cls = "berth-tile";
              if (state.selectedIds.has(seat.id)) cls += " selected";
              else if (seat.status === "BOOKED") cls += " booked";
              else if (seat.status === "LOCKED") cls += " locked-other";
              else if (seat.status === "LADIES_ONLY") cls += " ladies";

              if (state.highlightQuietZone && QUIET_ZONE_NUMBERS.has(seat.seatNumber)) {
                cls += " quiet-highlight";
              }

              // Apply Cabin Filter Dimming (Never dim already selected berths)
              if (!state.selectedIds.has(seat.id)) {
                if (state.berthFilter === "LOWER" && deckName !== "LOWER") cls += " dimmed-berth";
                else if (state.berthFilter === "UPPER" && deckName !== "UPPER") cls += " dimmed-berth";
                else if (state.berthFilter === "SOLO" && !isSoloRow) cls += " dimmed-berth";
              }

              const hubSeatPrice = Math.round(seat.price * hubMultiplier);
              const statusText = state.selectedIds.has(seat.id)
                ? "Selected"
                : seat.status === "BOOKED"
                ? "Booked"
                : seat.status === "LOCKED"
                ? "Live Hold"
                : seat.status === "LADIES_ONLY"
                ? "Ladies Berth"
                : isSoloRow
                ? "Solo 1-Side Berth"
                : "Available";

              return `
                <div class="${cls}" data-seat-id="${seat.id}" style="grid-column:${col};grid-row:${gridRow};">
                  <div class="berth-tooltip">${seat.seatNumber} • ${statusText} • ₹${hubSeatPrice}</div>
                  <span class="berth-price">₹${hubSeatPrice}</span>
                  <span class="berth-num">${seat.seatNumber}</span>
                </div>
              `;
            }).join("")}
          </div>
        </div>
      `;
    };

    slot.innerHTML = `
      <div class="seat-drawer-panel">
        <div>
          <div class="deck-header-bar">
            <div class="seat-legend">
              <span class="legend-item"><span class="legend-box"></span>Available</span>
              <span class="legend-item"><span class="legend-box lg-ladies"></span>Ladies</span>
              <span class="legend-item"><span class="legend-box lg-selected"></span>Selected</span>
              <span class="legend-item"><span class="legend-box lg-hold"></span>Live Hold</span>
              <span class="legend-item"><span class="legend-box lg-booked"></span>Booked</span>
            </div>
            <button type="button" class="quiet-zone-btn ${state.highlightQuietZone ? "active" : ""}" id="quietZoneToggle-${schedule.id}">
              ${state.highlightQuietZone ? "✓ Quiet Zone" : "✨ Quiet Zone"}
            </button>
          </div>

          <!-- Berth Filter Strip -->
          <div class="cabin-filter-bar">
            <div class="cabin-filter-pills">
              <button type="button" class="cabin-filter-btn ${state.berthFilter === "ALL" ? "active" : ""}" data-bfilter="ALL">All Berths (36)</button>
              <button type="button" class="cabin-filter-btn ${state.berthFilter === "LOWER" ? "active" : ""}" data-bfilter="LOWER">Lower Deck</button>
              <button type="button" class="cabin-filter-btn ${state.berthFilter === "UPPER" ? "active" : ""}" data-bfilter="UPPER">Upper Deck</button>
              <button type="button" class="cabin-filter-btn ${state.berthFilter === "SOLO" ? "active" : ""}" data-bfilter="SOLO">Solo 1-Side Berths</button>
            </div>
          </div>

          <div class="dual-deck-stack">
            ${renderDeckMatrix("UPPER", false)}
            ${renderDeckMatrix("LOWER", true)}
          </div>
        </div>

        <div class="checkout-card">
          <div>
            ${selectedSeats.length > 0 ? `
              <div class="hold-timer-banner">
                <span>⏱ WebSocket Berth Lock Active</span>
                <span class="timer-badge" id="seatHoldTimer-${schedule.id}">${initialTimerText}</span>
              </div>
            ` : ""}

            <div style="display:flex;align-items:center;justify-content:space-between;">
              <h3 style="font-size:1.05rem;font-weight:800;">Berth Checkout</h3>
              ${state.isSurge ? `<span class="surge-badge">🔥 +15% Surge</span>` : ""}
            </div>
            <p class="coach-subtitle">${state.selectedBoardingHub} → ${state.selectedDroppingHub}</p>

            <!-- Selected Berth Chips + One-Click Clear All -->
            ${selectedSeats.length > 0 ? `
              <div class="selected-berth-chips">
                ${selectedSeats.map(s => `
                  <button type="button" class="berth-chip-removable" data-remove-seat-id="${s.id}" title="Click to release berth">
                    <span>${s.seatNumber}</span>
                    <span>✕</span>
                  </button>
                `).join("")}
                <button type="button" class="clear-locks-link" id="clearAllLocksBtn-${schedule.id}">Clear All</button>
              </div>
            ` : `
              <div class="selected-pills">
                <span class="coach-subtitle">Click any available berth to lock it for 5 mins</span>
              </div>
            `}

            <!-- Multi-Stop Intermediate Boarding & Dropping Hub Selector -->
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:8px;">
              <select class="checkout-input" id="boardingHubSelect-${schedule.id}" style="margin-bottom:0;font-size:0.78rem;padding:9px 10px;">
                <option value="${schedule.boardingPoint}|1.0" ${state.boardingMultiplier === 1.0 ? "selected" : ""}>Board: ${schedule.boardingPoint}</option>
                <option value="Electronic City Highway Hub|0.90" ${state.boardingMultiplier === 0.90 ? "selected" : ""}>Board: Electronic City (-10%)</option>
              </select>
              <select class="checkout-input" id="droppingHubSelect-${schedule.id}" style="margin-bottom:0;font-size:0.78rem;padding:9px 10px;">
                <option value="${schedule.droppingPoint}|1.0" ${state.droppingMultiplier === 1.0 ? "selected" : ""}>Drop: ${schedule.droppingPoint}</option>
                <option value="Mid-Corridor Bypass Plaza|0.75" ${state.droppingMultiplier === 0.75 ? "selected" : ""}>Drop: Mid-Route Hub (-25%)</option>
              </select>
            </div>

            <!-- Co-Passenger Gender Safety Selectors -->
            ${selectedSeats.length > 0 ? `
              <div class="gender-row" style="margin-top:10px;">
                ${selectedSeats.map(s => {
                  const g = state.seatGenders[s.id] || "M";
                  const isLadies = s.status === "LADIES_ONLY";
                  return `
                    <span class="gender-pill">
                      <span>${s.seatNumber}${isLadies ? " (♀)" : ""}:</span>
                      <select class="seat-gender-select" data-seat-id="${s.id}" ${isLadies ? "disabled" : ""}>
                        <option value="M" ${g === "M" ? "selected" : ""}>Male</option>
                        <option value="F" ${g === "F" || isLadies ? "selected" : ""}>Female</option>
                      </select>
                    </span>
                  `;
                }).join("")}
              </div>
            ` : ""}

            <!-- Journey Add-Ons Selector -->
            <div class="addon-grid">
              ${ADDON_CATALOG.map(a => `
                <div class="addon-chip ${state.selectedAddOns.has(a.code) ? "active" : ""}" data-addon="${a.code}">
                  <div>${a.label}</div>
                  <small>+₹${a.price}/pax</small>
                </div>
              `).join("")}
            </div>

            <input type="text" class="checkout-input" id="passengerNameInput-${schedule.id}" value="${currentUser.fullName}" placeholder="Primary Passenger Full Name" />
            <input type="email" class="checkout-input" id="passengerEmailInput-${schedule.id}" value="${currentUser.email}" placeholder="Email for E-Ticket" />

            <!-- Promo Coupon Bar -->
            <div style="display:flex;gap:8px;margin-top:4px;">
              <input type="text" class="checkout-input" id="promoInput-${schedule.id}" value="${state.appliedPromo ? state.appliedPromo.promoCode : ""}" placeholder="Promo: VELOCE20 / FIRST500 / WEEKEND15" style="margin-bottom:0;text-transform:uppercase;font-weight:700;" />
              <button type="button" id="applyPromoBtn-${schedule.id}" class="seat-pill" style="border:1px solid #BFDBFE;cursor:pointer;padding:0 16px;white-space:nowrap;">
                ${state.appliedPromo ? "Applied ✓" : "Apply"}
              </button>
            </div>
            ${state.appliedPromo ? `<small style="display:block;color:var(--brand-secondary);font-weight:700;margin-top:6px;">🎉 ${state.appliedPromo.message} (-₹${discount})</small>` : ""}
          </div>

          <div>
            <div class="total-bar">
              <div>
                <span style="font-weight:700;color:var(--text-secondary);display:block;">Total Payable</span>
                <small style="color:var(--text-muted);">Berths ₹${berthSubtotal} + Add-ons ₹${addOnsTotal}</small>
                ${discount > 0 ? `<small style="color:var(--text-muted);text-decoration:line-through;margin-left:6px;">₹${baseTotal}</small>` : ""}
              </div>
              <span style="font-size:1.4rem;font-weight:800;color:var(--brand-primary);">₹${finalTotal}</span>
            </div>

            ${selectedSeats.length >= 2 ? `
              <div class="fare-split-box">
                <div>
                  <strong style="display:block;color:var(--text-primary);">
                    👥 Split (${selectedSeats.length} berths): ₹${(finalTotal / selectedSeats.length).toFixed(2)} / traveler
                  </strong>
                  <small style="color:var(--text-muted);">Equal share across selected berths</small>
                </div>
                <button type="button" id="copySplitShareBtn-${schedule.id}" class="seat-pill" style="border:1px solid #BFDBFE;cursor:pointer;font-size:0.72rem;">
                  Copy Share
                </button>
              </div>
            ` : ""}

            <button class="primary-cta-btn" id="confirmBookingBtn-${schedule.id}" style="width:100%;justify-content:center;margin-top:10px;" ${selectedSeats.length === 0 ? "disabled style='opacity:0.5;cursor:not-allowed;width:100%;justify-content:center;margin-top:10px;'" : ""}>
              <span>Confirm & Issue QR Pass</span>
              <i data-lucide="arrow-right"></i>
            </button>
          </div>
        </div>
      </div>
    `;

    lucide.createIcons();

    // Cabin Filter Pills
    slot.querySelectorAll(".cabin-filter-btn").forEach(btn => {
      btn.addEventListener("click", () => {
        state.berthFilter = btn.dataset.bfilter;
        this.renderDrawer(slot, schedule, state, currentUser, onBookingSuccess);
      });
    });

    // Individual Removable Berth Chips
    slot.querySelectorAll(".berth-chip-removable").forEach(chip => {
      chip.addEventListener("click", () => {
        const targetTile = slot.querySelector(`.berth-tile[data-seat-id="${chip.dataset.removeSeatId}"]`);
        targetTile?.click();
      });
    });

    // One-Click Clear All Held Locks
    
document.getElementById(`clearAllLocksBtn-${schedule.id}`)?.addEventListener("click", async () => {
  const idsToRelease = Array.from(state.selectedIds);
  const failedIds = [];

  for (const seatId of idsToRelease) {
    try {
      const updated = await apiClient.toggleSeatLock(
        seatId,
        currentUser.email,
        false
      );

      const seat = state.seats.find(s => s.id === seatId);

      if (seat) {
        seat.status = updated.status;
        seat.lockedByUserEmail = updated.lockedByUserEmail;
        seat.lockExpiresAt = updated.lockExpiresAt;
      }

      state.selectedIds.delete(seatId);
      delete state.seatGenders[seatId];

    } catch (error) {
      failedIds.push(seatId);
    }
  }

  state.holdExpiresAt = state.selectedIds.size > 0
    ? state.holdExpiresAt
    : null;

  state.appliedPromo = null;

  if (state.selectedIds.size === 0) {
    clearInterval(activeHoldTimer);
  }

  motionController.showToast(
    failedIds.length === 0
      ? "All held berths released successfully."
      : `${failedIds.length} berth(s) could not be released. Please retry.`
  );

  this.renderDrawer(slot, schedule, state, currentUser, onBookingSuccess);
});

    document.getElementById(`copySplitShareBtn-${schedule.id}`)?.addEventListener("click", () => {
      const perPerson = (finalTotal / selectedSeats.length).toFixed(2);
      const berthList = selectedSeats.map(s => s.seatNumber).join(", ");
      const msg = `🚌 VeloceWay Split Fare (${schedule.sourceCity} → ${schedule.destinationCity}, Berths ${berthList}): ₹${perPerson} per traveler (Total ₹${finalTotal})`;
      navigator.clipboard?.writeText(msg);
      motionController.showToast(`Copied ₹${perPerson} split share to clipboard!`);
    });

    // Quiet Zone Toggle
    document.getElementById(`quietZoneToggle-${schedule.id}`)?.addEventListener("click", () => {
      state.highlightQuietZone = !state.highlightQuietZone;
      this.renderDrawer(slot, schedule, state, currentUser, onBookingSuccess);
    });

    // Gender Selector Change Handlers
    slot.querySelectorAll(".seat-gender-select").forEach(sel => {
      sel.addEventListener("change", () => {
        state.seatGenders[Number(sel.dataset.seatId)] = sel.value;
      });
    });

    // Journey Add-On Chip Toggles
    slot.querySelectorAll(".addon-chip").forEach(chip => {
      chip.addEventListener("click", async () => {
        const code = chip.dataset.addon;
        state.selectedAddOns.has(code) ? state.selectedAddOns.delete(code) : state.selectedAddOns.add(code);

        if (state.appliedPromo) {
          const updatedAddOnPerPax = ADDON_CATALOG
            .filter(a => state.selectedAddOns.has(a.code))
            .reduce((sum, a) => sum + a.price, 0);
          const newBase = berthSubtotal + updatedAddOnPerPax * selectedSeats.length;
          try {
            state.appliedPromo = newBase > 0 ? await apiClient.validatePromo(state.appliedPromo.promoCode, newBase) : null;
          } catch (_) {
            state.appliedPromo = null;
          }
        }
        this.renderDrawer(slot, schedule, state, currentUser, onBookingSuccess);
      });
    });

    // Intermediate Hub Change Handlers
    const boardSelect = document.getElementById(`boardingHubSelect-${schedule.id}`);
    const dropSelect = document.getElementById(`droppingHubSelect-${schedule.id}`);

    const handleHubChange = async () => {
      const [bName, bMult] = boardSelect.value.split("|");
      const [dName, dMult] = dropSelect.value.split("|");
      state.selectedBoardingHub = bName;
      state.boardingMultiplier = Number(bMult);
      state.selectedDroppingHub = dName;
      state.droppingMultiplier = Number(dMult);

      if (state.appliedPromo) {
        const updatedMult = Number((state.boardingMultiplier * state.droppingMultiplier).toFixed(2));
        const newBerthSum = state.seats
          .filter(s => state.selectedIds.has(s.id))
          .reduce((sum, s) => sum + Math.round(s.price * updatedMult), 0);
        const newBase = newBerthSum + addOnsTotal;
        try {
          state.appliedPromo = newBase > 0 ? await apiClient.validatePromo(state.appliedPromo.promoCode, newBase) : null;
        } catch (_) {
          state.appliedPromo = null;
        }
      }
      this.renderDrawer(slot, schedule, state, currentUser, onBookingSuccess);
    };

    if (boardSelect) boardSelect.addEventListener("change", handleHubChange);
    if (dropSelect) dropSelect.addEventListener("change", handleHubChange);

    const pendingSeatIds = new Set();
    // Seat Lock / Unlock Click
    slot.querySelectorAll(".berth-tile").forEach(tile => {
      tile.addEventListener("click", async () => {
        const seatId = Number(tile.dataset.seatId);
        if (pendingSeatIds.has(seatId)) return;

pendingSeatIds.add(seatId);
tile.style.pointerEvents = "none";

        const seat = state.seats.find(s => s.id === seatId);
        if (!seat || seat.status === "BOOKED") return;
        if (seat.status === "LOCKED" && seat.lockedByUserEmail !== currentUser.email) {
          motionController.showToast(`Berth ${seat.seatNumber} is currently held by another traveler.`);
          return;
        }

        const wasLadiesOnly = seat.status === "LADIES_ONLY";
        const shouldLock = !state.selectedIds.has(seatId);
        try {
          const updated = await apiClient.toggleSeatLock(seatId, currentUser.email, shouldLock);
          seat.status = updated.status;
          seat.lockedByUserEmail = updated.lockedByUserEmail;
          seat.lockExpiresAt = updated.lockExpiresAt;

          if (shouldLock) {
            state.selectedIds.add(seatId);
            state.seatGenders[seatId] = wasLadiesOnly ? "F" : "M";
            if (!state.holdExpiresAt) {
              state.holdExpiresAt = updated.lockExpiresAt
                ? new Date(updated.lockExpiresAt).getTime()
                : Date.now() + 5 * 60 * 1000;
            }
          } else {
            state.selectedIds.delete(seatId);
            delete state.seatGenders[seatId];
            if (state.selectedIds.size === 0) {
              state.holdExpiresAt = null;
            }
          }

          if (state.appliedPromo) {
            const newSelected = state.seats.filter(s => state.selectedIds.has(s.id));
            const newBerthSum = newSelected.reduce((sum, s) => sum + Math.round(s.price * hubMultiplier), 0);
            const newBase = newBerthSum + addOnPerPax * newSelected.length;
            try {
              state.appliedPromo = newBase > 0 ? await apiClient.validatePromo(state.appliedPromo.promoCode, newBase) : null;
            } catch (_) {
              state.appliedPromo = null;
            }
          }

          this.renderDrawer(slot, schedule, state, currentUser, onBookingSuccess);
          this.syncHoldTimer(slot, schedule, state, currentUser, onBookingSuccess);
          const updatedTile = slot.querySelector(`.berth-tile[data-seat-id="${seatId}"]`);
          motionController.animateBerthPulse(updatedTile);
        } catch (err) {
          motionController.showToast(err.message);
        }
        finally {
  pendingSeatIds.delete(seatId);
  tile.style.pointerEvents = "";
}
      });
    });

    // Apply Promo Code Button
    const applyPromoBtn = document.getElementById(`applyPromoBtn-${schedule.id}`);
    if (applyPromoBtn) {
      applyPromoBtn.addEventListener("click", async () => {
        const code = document.getElementById(`promoInput-${schedule.id}`).value.trim();
        try {
          const promoRes = await apiClient.validatePromo(code, baseTotal);
          state.appliedPromo = promoRes;
          motionController.showToast(promoRes.message);
          this.renderDrawer(slot, schedule, state, currentUser, onBookingSuccess);
        } catch (err) {
          state.appliedPromo = null;
          motionController.showToast(err.message);
          this.renderDrawer(slot, schedule, state, currentUser, onBookingSuccess);
        }
      });
    }

    // Confirm Booking Trigger
    const confirmBtn = document.getElementById(`confirmBookingBtn-${schedule.id}`);
    if (confirmBtn && selectedSeats.length > 0) {
      confirmBtn.addEventListener("click", async () => {
        const seatIdArray = Array.from(state.selectedIds);
        const passengerNames = document.getElementById(`passengerNameInput-${schedule.id}`).value.trim() || currentUser.fullName;
        const userEmail = document.getElementById(`passengerEmailInput-${schedule.id}`).value.trim() || currentUser.email;

        if (confirmBtn.disabled) return;
confirmBtn.disabled = true;
        try {
          const booking = await apiClient.confirmBooking({
            scheduleId: schedule.id,
            userEmail,
            passengerNames,
            seatIds: seatIdArray,
            passengerGenders: seatIdArray.map(id => state.seatGenders[id] || "M"),
            addOns: Array.from(state.selectedAddOns),
            promoCode: state.appliedPromo ? state.appliedPromo.promoCode : null,
            selectedBoardingHub: state.selectedBoardingHub,
            selectedDroppingHub: state.selectedDroppingHub,
            hubFareMultiplier: hubMultiplier
          });
          clearInterval(activeHoldTimer);
          motionController.showToast(`🎉 Ticket Confirmed! PNR: ${booking.pnrNumber} (Paid ₹${booking.totalAmount})`);
          if (onBookingSuccess) onBookingSuccess(booking);
        } catch (err) {
  motionController.showToast(err.message);
} finally {
  confirmBtn.disabled = false;
}
      });
    }
  }
};