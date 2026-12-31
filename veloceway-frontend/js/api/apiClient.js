const API_BASE = "http://localhost:8080/api";


function authHeaders() {
  let saved = null;

  try {
    saved = JSON.parse(localStorage.getItem("veloceway_user") || "null");
  } catch (error) {
    console.error("Invalid stored user session:", error);
    localStorage.removeItem("veloceway_user");
  }

  const headers = {
    "Content-Type": "application/json"
  };

  if (saved?.token) {
    headers["Authorization"] = `Bearer ${saved.token}`;
  }

  return headers;
}


export const apiClient = {
  async getAllSchedules() {
  const res = await fetch(`${API_BASE}/schedules`, {
    headers: authHeaders()
  });

  if (!res.ok) {
    const error = new Error("Failed to load schedules");
    error.status = res.status;
    throw error;
  }

  return res.json();
},

  async searchSchedules(source, destination, date) {
    const params = new URLSearchParams({ source, destination, date });
    const res = await fetch(`${API_BASE}/schedules/search?${params}`, { headers: authHeaders() });
    if (!res.ok) throw new Error("Search request failed");
    return res.json();
  },

  async getSeats(scheduleId) {
    const res = await fetch(`${API_BASE}/schedules/${scheduleId}/seats`, { headers: authHeaders() });
    if (!res.ok) throw new Error("Failed to fetch seat layout");
    return res.json();
  },

  async toggleSeatLock(seatId, userEmail, lock) {
    const res = await fetch(`${API_BASE}/bookings/lock-seat`, {
      method: "POST",
      headers: authHeaders(),
      body: JSON.stringify({ seatId, userEmail, lock })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.message || "Seat lock conflict");
    return data;
  },

  async confirmBooking(payload) {
    const res = await fetch(`${API_BASE}/bookings/confirm`, {
      method: "POST",
      headers: authHeaders(),
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.message || "Booking failed");
    return data;
  },

  async cancelBooking(pnrNumber) {
    const res = await fetch(`${API_BASE}/bookings/cancel/${encodeURIComponent(pnrNumber)}`, {
      method: "POST",
      headers: authHeaders()
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.message || "Cancellation failed");
    return data;
  },

 async getAllBookings() {
  const res = await fetch(`${API_BASE}/bookings`, {
    headers: authHeaders()
  });

  if (!res.ok) {
    const error = new Error("Failed to load bookings");
    error.status = res.status;
    throw error;
  }

  return res.json();
},

  async getMyBookings() {
  const res = await fetch(`${API_BASE}/bookings/my-bookings`, {
    headers: authHeaders()
  });

  if (!res.ok) {
    const error = new Error("Failed to load your bookings");
    error.status = res.status;
    throw error;
  }

  return res.json();
},

  async createSchedule(payload) {
    const res = await fetch(`${API_BASE}/admin/schedules`, {
      method: "POST",
      headers: authHeaders(),
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.message || "Failed to deploy new coach schedule");
    return data;
  },

  async login(email, password) {
    const res = await fetch(`${API_BASE}/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.message || "Invalid email or password");
    return data;
  },

  async register(fullName, email, password) {
    const res = await fetch(`${API_BASE}/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ fullName, email, password })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.message || "Registration failed");
    return data;
  },

  async topUpWallet(email, amount) {
    const res = await fetch(`${API_BASE}/auth/wallet/topup`, {
      method: "POST",
      headers: authHeaders(),
      body: JSON.stringify({ email, amount })
    });

    const data = await res.json();

    if (!res.ok) {
      throw new Error(data.message || "Top-up failed");
    }

    return data;
},


  async sendPasswordResetOtp(email) {
    const res = await fetch(`${API_BASE}/auth/forgot-password/send-otp`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email })
    });

    const data = await res.json();

    if (!res.ok) {
      throw new Error(data.message || "Failed to send OTP");
    }

    return data;
  },

  async resetPassword(email, otp, newPassword) {
    const res = await fetch(`${API_BASE}/auth/forgot-password/reset`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, otp, newPassword })
    });

    const data = await res.json();

    if (!res.ok) {
      throw new Error(data.message || "Password reset failed");
    }

    return data;
  },


  async validatePromo(promoCode, originalAmount) {
    const res = await fetch(`${API_BASE}/bookings/validate-promo`, {
      method: "POST",
      headers: authHeaders(),
      body: JSON.stringify({ promoCode, originalAmount })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.message || "Invalid promo code");
    return data;
  },

  async checkInPassenger(pnrNumber) {
    const res = await fetch(`${API_BASE}/bookings/checkin/${encodeURIComponent(pnrNumber)}`, {
      method: "POST",
      headers: authHeaders()
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.message || "Gate check-in failed");
    return data;
  },

  async getWalletHistory(email) {
    const res = await fetch(`${API_BASE}/auth/wallet/history?email=${encodeURIComponent(email)}`, {
      headers: authHeaders()
    });
    if (!res.ok) throw new Error("Failed to load wallet history");
    return res.json();
  },

  async rateBooking(pnrNumber, stars, comment) {
    const res = await fetch(`${API_BASE}/bookings/${encodeURIComponent(pnrNumber)}/rate`, {
      method: "POST",
      headers: authHeaders(),
      body: JSON.stringify({ stars, comment })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.message || "Rating submission failed");
    return data;
  },

  async deleteBooking(pnrNumber) {
    const res = await fetch(`${API_BASE}/bookings/${encodeURIComponent(pnrNumber)}`, {
      method: "DELETE",
      headers: authHeaders()
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.message || "Failed to remove ticket");
    return data;
  },

  async swapSeat(pnrNumber, oldSeatNumber, newSeatId) {
    const res = await fetch(`${API_BASE}/bookings/${encodeURIComponent(pnrNumber)}/swap-seat`, {
      method: "POST",
      headers: authHeaders(),
      body: JSON.stringify({ oldSeatNumber, newSeatId })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.message || "Seat swap failed");
    return data;
  },



  async broadcastAlert(scheduleLabel, severity, message) {
    const res = await fetch(`${API_BASE}/bookings/alerts/broadcast`, {
      method: "POST",
      headers: authHeaders(),
      body: JSON.stringify({
        scheduleLabel,
        severity,
        message,
        timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
      })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.message || "Alert broadcast failed");
    return data;
  },

  async getNotifications(email) {
    const res = await fetch(`${API_BASE}/bookings/notifications/${encodeURIComponent(email)}`, {
      headers: authHeaders()
    });
    if (!res.ok) throw new Error("Failed to load notifications");
    return res.json();
  }
};