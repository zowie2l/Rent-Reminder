(function () {
  "use strict";

  /* ============================================================
     Storage
     ============================================================ */
  const STORAGE_KEY = "rentping_items_v1";
  const NOTIFY_KEY = "rentping_notify_pref_v1";
  const NOTIFIED_LOG_KEY = "rentping_notified_log_v1";

  const CURRENCY = "₱"; // change to $, €, etc. as needed

  function loadItems() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch (e) {
      return [];
    }
  }

  function saveItems() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state.items));
  }

  function uid() {
    return "id-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8);
  }

  /* ============================================================
     Date helpers
     ============================================================ */
  function toISODate(d) {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  }

  function startOfDay(d) {
    const copy = new Date(d);
    copy.setHours(0, 0, 0, 0);
    return copy;
  }

  function daysUntil(isoDate) {
    const today = startOfDay(new Date());
    const target = startOfDay(new Date(isoDate + "T00:00:00"));
    const diffMs = target - today;
    return Math.round(diffMs / 86400000);
  }

  function formatDate(isoDate) {
    const d = new Date(isoDate + "T00:00:00");
    return d.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
  }

  function addMonths(isoDate, n) {
    const d = new Date(isoDate + "T00:00:00");
    const targetMonth = d.getMonth() + n;
    const result = new Date(d);
    result.setMonth(targetMonth);
    // handle month-length overflow (e.g. Jan 31 + 1 month)
    if (result.getDate() !== d.getDate()) {
      result.setDate(0);
    }
    return toISODate(result);
  }

  function formatMoney(n) {
    const num = Number(n) || 0;
    return CURRENCY + num.toLocaleString(undefined, { maximumFractionDigits: 0 });
  }

  /* ============================================================
     Status logic
     ============================================================ */
  function getStatus(item) {
    if (item.paidThisCycle) return "paid";
    const days = daysUntil(item.dueDate);
    if (days < 0) return "overdue";
    if (days <= 3) return "due-soon";
    return "upcoming";
  }

  const STATUS_LABEL = {
    upcoming: "Upcoming",
    "due-soon": "Due soon",
    overdue: "Overdue",
    paid: "Paid"
  };

  /* ============================================================
     State
     ============================================================ */
  const state = {
    items: [],
    filter: "all"
  };

  /* ============================================================
     DOM refs
     ============================================================ */
  const el = {
    rentList: document.getElementById("rentList"),
    emptyState: document.getElementById("emptyState"),
    emptyTitle: document.getElementById("emptyTitle"),
    emptyBody: document.getElementById("emptyBody"),
    emptyAddBtn: document.getElementById("emptyAddBtn"),
    statTotal: document.getElementById("statTotal"),
    statDueSoon: document.getElementById("statDueSoon"),
    statOverdue: document.getElementById("statOverdue"),
    statPaid: document.getElementById("statPaid"),
    ringProgress: document.getElementById("ringProgress"),
    ringDays: document.getElementById("ringDays"),
    ringCaption: document.getElementById("ringCaption"),
    heroEyebrow: document.getElementById("heroEyebrow"),
    heroTitle: document.getElementById("heroTitle"),
    heroSub: document.getElementById("heroSub"),
    heroMarkPaidBtn: document.getElementById("heroMarkPaidBtn"),
    heroAddBtn2: document.getElementById("heroAddBtn2"),
    openAddBtn: document.getElementById("openAddBtn"),
    notifyBtn: document.getElementById("notifyBtn"),
    tabs: document.querySelectorAll(".tab"),
    modalBackdrop: document.getElementById("modalBackdrop"),
    modalTitle: document.getElementById("modalTitle"),
    rentForm: document.getElementById("rentForm"),
    itemId: document.getElementById("itemId"),
    itemName: document.getElementById("itemName"),
    itemAmount: document.getElementById("itemAmount"),
    itemDue: document.getElementById("itemDue"),
    itemRecurring: document.getElementById("itemRecurring"),
    itemNotes: document.getElementById("itemNotes"),
    closeModalBtn: document.getElementById("closeModalBtn"),
    cancelModalBtn: document.getElementById("cancelModalBtn"),
    deleteItemBtn: document.getElementById("deleteItemBtn"),
    toastStack: document.getElementById("toastStack")
  };

  const RING_RADIUS = 78;
  const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;
  el.ringProgress.style.strokeDasharray = `${RING_CIRCUMFERENCE}`;
  el.ringProgress.style.strokeDashoffset = `${RING_CIRCUMFERENCE}`;

  /* ============================================================
     Rendering
     ============================================================ */
  function render() {
    renderHeroRing();
    renderStats();
    renderList();
  }

  function renderHeroRing() {
    const unpaid = state.items.filter((i) => !i.paidThisCycle);
    const next = unpaid.slice().sort((a, b) => daysUntil(a.dueDate) - daysUntil(b.dueDate))[0];

    if (!next) {
      el.ringProgress.classList.remove("is-mint", "is-amber", "is-coral");
      el.ringProgress.classList.add("is-flat");
      el.ringProgress.style.strokeDashoffset = `${RING_CIRCUMFERENCE}`;
      el.ringDays.textContent = state.items.length ? "🎉" : "—";
      el.ringCaption.textContent = state.items.length ? "all settled" : "no rent tracked";
      el.heroEyebrow.textContent = state.items.length ? "You're all caught up" : "Get started";
      el.heroTitle.textContent = state.items.length
        ? "Every rent line is paid for this cycle"
        : "Add your first rent to start the clock";
      el.heroSub.textContent = state.items.length
        ? "Nice work. Zoe's Rent Ping will pick up the next due date automatically."
        : "Zoe's Rent Ping keeps a quiet countdown running so due day never sneaks up on you.";
      el.heroMarkPaidBtn.hidden = true;
      return;
    }

    const days = daysUntil(next.dueDate);
    const cyclePct = Math.min(Math.max(days, 0), 30) / 30; // fuller ring = further away
    const offset = RING_CIRCUMFERENCE * (1 - (days < 0 ? 0 : cyclePct));

    el.ringProgress.classList.remove("is-mint", "is-amber", "is-coral", "is-flat");
    let toneWord = "days left";
    if (days < 0) {
      el.ringProgress.classList.add("is-coral");
      el.ringDays.textContent = Math.abs(days);
      toneWord = Math.abs(days) === 1 ? "day overdue" : "days overdue";
    } else if (days <= 3) {
      el.ringProgress.classList.add("is-amber");
      el.ringDays.textContent = days;
      toneWord = days === 1 ? "day left" : "days left";
    } else {
      el.ringProgress.classList.add("is-mint");
      el.ringDays.textContent = days;
      toneWord = days === 1 ? "day left" : "days left";
    }
    el.ringProgress.style.strokeDashoffset = `${offset}`;
    el.ringCaption.textContent = toneWord;

    el.heroEyebrow.textContent = days < 0 ? "Needs attention" : "Up next";
    el.heroTitle.textContent = `${next.name} — ${formatMoney(next.amount)}`;
    el.heroSub.textContent =
      days < 0
        ? `This one was due ${formatDate(next.dueDate)}. Settle it to keep your streak clean.`
        : `Due ${formatDate(next.dueDate)}. Zoe's Rent Ping will keep the ring filling in as the date gets closer.`;

    el.heroMarkPaidBtn.hidden = false;
    el.heroMarkPaidBtn.onclick = () => markPaid(next.id);
  }

  function renderStats() {
    const total = state.items.reduce((sum, i) => sum + (Number(i.amount) || 0), 0);
    const dueSoon = state.items.filter((i) => getStatus(i) === "due-soon").length;
    const overdue = state.items.filter((i) => getStatus(i) === "overdue").length;
    const paid = state.items.filter((i) => getStatus(i) === "paid").length;

    el.statTotal.textContent = formatMoney(total);
    el.statDueSoon.textContent = dueSoon;
    el.statOverdue.textContent = overdue;
    el.statPaid.textContent = paid;
  }

  function renderList() {
    const filtered = state.items.filter((item) => {
      if (state.filter === "all") return true;
      return getStatus(item) === state.filter;
    });

    // sort: overdue first, then due-soon, then upcoming, then paid; each by date
    const order = { overdue: 0, "due-soon": 1, upcoming: 2, paid: 3 };
    filtered.sort((a, b) => {
      const sa = order[getStatus(a)];
      const sb = order[getStatus(b)];
      if (sa !== sb) return sa - sb;
      return daysUntil(a.dueDate) - daysUntil(b.dueDate);
    });

    el.rentList.innerHTML = "";

    if (state.items.length === 0) {
      el.emptyState.hidden = false;
      el.emptyTitle.textContent = "Nothing here yet";
      el.emptyBody.textContent = "Add a rent line and Zoe's Rent Ping will start the countdown for you.";
      el.rentList.hidden = true;
      return;
    }

    if (filtered.length === 0) {
      el.emptyState.hidden = false;
      el.emptyTitle.textContent = "No rent lines match this filter";
      el.emptyBody.textContent = "Try a different tab, or add a new rent line.";
      el.rentList.hidden = true;
      return;
    }

    el.emptyState.hidden = true;
    el.rentList.hidden = false;

    filtered.forEach((item) => {
      el.rentList.appendChild(buildCard(item));
    });
  }

  function buildCard(item) {
    const status = getStatus(item);
    const days = daysUntil(item.dueDate);

    const card = document.createElement("article");
    card.className = `rent-card rent-card--${status}`;
    card.dataset.id = item.id;

    const metaText =
      status === "paid"
        ? `Next due ${formatDate(item.dueDate)}`
        : status === "overdue"
        ? `Was due ${formatDate(item.dueDate)} · ${Math.abs(days)}${days === -1 ? " day" : " days"} overdue`
        : `Due ${formatDate(item.dueDate)} · ${days === 0 ? "today" : days + (days === 1 ? " day left" : " days left")}`;

    card.innerHTML = `
      <div class="rent-card-top">
        <div>
          <p class="rent-card-name">${escapeHTML(item.name)}</p>
          <span class="badge badge-${status}">${STATUS_LABEL[status]}</span>
        </div>
        <span class="rent-card-amount">${formatMoney(item.amount)}</span>
      </div>
      <p class="rent-card-meta">
        <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M8 3v4M16 3v4M3 10h18"/></svg>
        ${metaText}${item.recurring ? " · repeats monthly" : ""}
      </p>
      ${item.notes ? `<p class="rent-card-notes">${escapeHTML(item.notes)}</p>` : ""}
      <div class="rent-card-actions">
        ${
          status === "paid"
            ? `<button class="mini-btn mini-done" disabled>✓ Paid</button>`
            : `<button class="mini-btn mini-primary" data-action="pay">Mark paid</button>`
        }
        <button class="mini-btn" data-action="edit">Edit</button>
      </div>
    `;

    card.querySelector('[data-action="pay"]')?.addEventListener("click", () => markPaid(item.id));
    card.querySelector('[data-action="edit"]').addEventListener("click", () => openModal(item.id));

    return card;
  }

  function escapeHTML(str) {
    const div = document.createElement("div");
    div.textContent = str;
    return div.innerHTML;
  }

  /* ============================================================
     Actions
     ============================================================ */
  function markPaid(id) {
    const item = state.items.find((i) => i.id === id);
    if (!item) return;

    if (item.recurring) {
      item.dueDate = addMonths(item.dueDate, 1);
      item.paidThisCycle = false;
      showToast(`${item.name} marked paid. Next one lands ${formatDate(item.dueDate)}.`, "mint");
    } else {
      item.paidThisCycle = true;
      showToast(`${item.name} marked paid. Nice work.`, "mint");
    }
    saveItems();
    render();
  }

  function deleteItem(id) {
    const item = state.items.find((i) => i.id === id);
    state.items = state.items.filter((i) => i.id !== id);
    saveItems();
    closeModal();
    render();
    if (item) showToast(`${item.name} removed.`, "coral");
  }

  /* ============================================================
     Modal
     ============================================================ */
  function openModal(id) {
    const editing = !!id;
    const item = editing ? state.items.find((i) => i.id === id) : null;

    el.modalTitle.textContent = editing ? "Edit rent line" : "Add a rent line";
    el.itemId.value = editing ? item.id : "";
    el.itemName.value = editing ? item.name : "";
    el.itemAmount.value = editing ? item.amount : "";
    el.itemDue.value = editing ? item.dueDate : toISODate(new Date());
    el.itemRecurring.checked = editing ? !!item.recurring : true;
    el.itemNotes.value = editing ? item.notes || "" : "";
    el.deleteItemBtn.hidden = !editing;

    el.modalBackdrop.hidden = false;
    setTimeout(() => el.itemName.focus(), 30);
  }

  function closeModal() {
    el.modalBackdrop.hidden = true;
    el.rentForm.reset();
  }

  el.rentForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const id = el.itemId.value;
    const payload = {
      name: el.itemName.value.trim() || "Untitled rent",
      amount: parseFloat(el.itemAmount.value) || 0,
      dueDate: el.itemDue.value || toISODate(new Date()),
      recurring: el.itemRecurring.checked,
      notes: el.itemNotes.value.trim()
    };

    if (id) {
      const item = state.items.find((i) => i.id === id);
      Object.assign(item, payload);
      showToast(`${item.name} updated.`, "mint");
    } else {
      state.items.push({ id: uid(), paidThisCycle: false, ...payload });
      showToast(`${payload.name} added to your rent list.`, "mint");
    }
    saveItems();
    closeModal();
    render();
  });

  el.deleteItemBtn.addEventListener("click", () => {
    const id = el.itemId.value;
    if (id) deleteItem(id);
  });

  el.openAddBtn.addEventListener("click", () => openModal(null));
  el.heroAddBtn2.addEventListener("click", () => openModal(null));
  el.emptyAddBtn.addEventListener("click", () => openModal(null));
  el.closeModalBtn.addEventListener("click", closeModal);
  el.cancelModalBtn.addEventListener("click", closeModal);
  el.modalBackdrop.addEventListener("click", (e) => {
    if (e.target === el.modalBackdrop) closeModal();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !el.modalBackdrop.hidden) closeModal();
  });

  /* ============================================================
     Filters
     ============================================================ */
  el.tabs.forEach((tab) => {
    tab.addEventListener("click", () => {
      el.tabs.forEach((t) => {
        t.classList.remove("is-active");
        t.setAttribute("aria-selected", "false");
      });
      tab.classList.add("is-active");
      tab.setAttribute("aria-selected", "true");
      state.filter = tab.dataset.filter;
      renderList();
    });
  });

  /* ============================================================
     Toasts
     ============================================================ */
  function showToast(message, tone) {
    const toast = document.createElement("div");
    toast.className = `toast ${tone ? "toast-" + tone : ""}`;
    toast.textContent = message;
    el.toastStack.appendChild(toast);
    setTimeout(() => toast.remove(), 3600);
  }

  /* ============================================================
     Notifications
     ============================================================ */
  function updateNotifyButton() {
    const enabled = localStorage.getItem(NOTIFY_KEY) === "on" && Notification.permission === "granted";
    el.notifyBtn.setAttribute("aria-pressed", enabled ? "true" : "false");
    el.notifyBtn.querySelector(".icon-btn-label").textContent = enabled ? "Alerts on" : "Alerts off";
  }

  function checkAndNotify() {
    if (!("Notification" in window)) return;
    if (Notification.permission !== "granted") return;
    if (localStorage.getItem(NOTIFY_KEY) !== "on") return;

    const todayKey = toISODate(new Date());
    let log = {};
    try {
      log = JSON.parse(localStorage.getItem(NOTIFIED_LOG_KEY) || "{}");
    } catch (e) {
      log = {};
    }
    if (!log[todayKey]) log[todayKey] = [];

    state.items.forEach((item) => {
      if (item.paidThisCycle) return;
      const days = daysUntil(item.dueDate);
      const shouldNotify = days <= 2; // due soon or overdue
      const alreadyNotified = log[todayKey].includes(item.id);
      if (shouldNotify && !alreadyNotified) {
        const body =
          days < 0
            ? `${item.name} was due ${formatDate(item.dueDate)} — ${formatMoney(item.amount)} outstanding.`
            : days === 0
            ? `${item.name} is due today — ${formatMoney(item.amount)}.`
            : `${item.name} is due in ${days} day${days === 1 ? "" : "s"} — ${formatMoney(item.amount)}.`;
        try {
          new Notification("Zoe's Rent Ping reminder", { body, tag: item.id });
        } catch (e) {
          /* notification blocked or unsupported in this context */
        }
        log[todayKey].push(item.id);
      }
    });

    localStorage.setItem(NOTIFIED_LOG_KEY, JSON.stringify(log));
  }

  el.notifyBtn.addEventListener("click", async () => {
    if (!("Notification" in window)) {
      showToast("This browser doesn't support notifications.", "coral");
      return;
    }
    const currentlyOn = localStorage.getItem(NOTIFY_KEY) === "on";

    if (currentlyOn) {
      localStorage.setItem(NOTIFY_KEY, "off");
      updateNotifyButton();
      showToast("Alerts turned off.", null);
      return;
    }

    if (Notification.permission === "granted") {
      localStorage.setItem(NOTIFY_KEY, "on");
      updateNotifyButton();
      showToast("Alerts turned on. We'll ping you when rent is close.", "mint");
      checkAndNotify();
      return;
    }

    const permission = await Notification.requestPermission();
    if (permission === "granted") {
      localStorage.setItem(NOTIFY_KEY, "on");
      showToast("Alerts turned on. We'll ping you when rent is close.", "mint");
      checkAndNotify();
    } else {
      showToast("Notifications are blocked for this site.", "coral");
    }
    updateNotifyButton();
  });

  /* ============================================================
     Init
     ============================================================ */
  state.items = loadItems();
  saveItems();
  render();
  updateNotifyButton();
  checkAndNotify();
  setInterval(checkAndNotify, 1000 * 60 * 60); // re-check hourly for open tabs
})();