
let toastHideTimer = null;

const prefersReducedMotion = () =>
  typeof window !== "undefined" &&
  window.matchMedia &&
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export const motionController = {
  animateEntrance() {
    if (prefersReducedMotion()) return;

    gsap.fromTo(
      ".topbar, .search-capsule",
      { y: -14, opacity: 0 },
      {
        y: 0,
        opacity: 1,
        duration: 0.48,
        stagger: 0.07,
        ease: "power3.out",
        clearProps: "transform,opacity"
      }
    );
  },

  animateCoachCards() {
    if (prefersReducedMotion()) return;

    gsap.fromTo(
      ".coach-card",
      { y: 20, opacity: 0, scale: 0.985 },
      {
        y: 0,
        opacity: 1,
        scale: 1,
        duration: 0.42,
        stagger: 0.06,
        ease: "power2.out",
        clearProps: "transform,opacity"
      }
    );
  },

  animateDeckFlip(cabinEl) {
    if (!cabinEl || prefersReducedMotion()) return;

    gsap.fromTo(
      cabinEl,
      { rotateX: -10, opacity: 0.5, scale: 0.975 },
      {
        rotateX: 0,
        opacity: 1,
        scale: 1,
        duration: 0.38,
        ease: "back.out(1.35)",
        clearProps: "transform,opacity"
      }
    );
  },

  animateBerthPulse(tileEl) {
    if (!tileEl || prefersReducedMotion()) return;

    gsap.killTweensOf(tileEl);

    gsap.fromTo(
      tileEl,
      { scale: 0.9 },
      {
        scale: 1,
        duration: 0.28,
        ease: "back.out(2)",
        clearProps: "transform"
      }
    );
  },

  showToast(message) {
    const toast = document.getElementById("toastBanner");
    if (!toast) return;

    toast.textContent = message;

    // Clear the previous notification timer
    if (toastHideTimer) {
      clearTimeout(toastHideTimer);
      toastHideTimer = null;
    }

    // Display the notification
    toast.classList.add("show");

    // Hide after 3.5 seconds
    toastHideTimer = setTimeout(() => {
      toast.classList.remove("show");
      toastHideTimer = null;
    }, 3500);
  }
};
