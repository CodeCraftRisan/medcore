export {};
type Doctor = { id: string; name: string; specialty: string; fee: number };
type Slot = {
  _id: string;
  doctorId: string;
  startAt: string;
  status: "held" | "booked" | "available";
};
type Visit = {
  id: string;
  patient: string;
  doctorId: string;
  slotId: string;
  status: "confirmed" | "cancelled" | "expired" | "pending_payment";
  expires: string;
  payment?: string;
};
type Board = {
  doctors: Doctor[];
  slots: Slot[];
  appointments: Visit[];
  name: string;
  day: string;
};
const root = document.querySelector<HTMLElement>("#root")!;
const paths: Record<string, string> = {
  grid: "M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z",
  calendar: "M4 5h16v16H4z M4 10h16 M8 3v4 M16 3v4 M8 14h2 M14 14h2 M8 17h2",
  wallet: "M2 5h20v14H2z M2 10h20 M6 15h4",
  pulse: "M2 12h5l3-8 4 16 3-8h5",
  clock: "M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0 M12 7v5l4 2",
  doctor:
    "M5 3H3v6a5 5 0 0 0 10 0V3h-2 M8 14v1a6 6 0 0 0 12 0v-2 M22 11a2 2 0 1 1-4 0 2 2 0 1 1 4 0",
  person: "M16 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0 M4 21v-2a8 6 0 0 1 16 0v2z",
  arrow: "M4 12h16 M14 6l6 6-6 6",
  plus: "M12 5v14 M5 12h14",
  swap: "M3 7h17l-4-4 M21 17H4l4 4",
  exit: "M11 4H4v16h7 M9 12h12l-4-4 M21 12l-4 4",
  check: "M4 12l5 5L20 6",
  refresh: "M20 9a9 9 0 1 0 0 7 M20 3v6h-6",
};
const icon = (id: string) =>
  `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${paths[id]}"/></svg>`;
const brand = `<div class="brand"><b>${icon("pulse")}</b>MedCore</div>`;
const esc = (x: string) =>
  x
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
const dates = (iso: string, opts: Intl.DateTimeFormatOptions) =>
  new Date(iso).toLocaleString("en-US", { timeZone: "Asia/Dhaka", ...opts });
const date = (iso: string) =>
  dates(iso, { weekday: "short", month: "short", day: "numeric" });
const time = (iso: string) =>
  dates(iso, { hour: "numeric", minute: "2-digit" });
const money = (fee: number) => "৳" + (fee / 100).toLocaleString("en-US");
const initials = (s: string) =>
  s
    .replace("Dr. ", "")
    .split(" ")
    .map((x) => x[0])
    .join("");
const btn = (id: string, label: string, cls = "", value = "") =>
  `<button type="button" class="${cls}" data-act="${id}" data-id="${value}">${label}</button>`;
const tabs = [
  ["Overview", "grid"],
  ["Appointments", "calendar"],
  ["Payments", "wallet"],
];
let key = sessionStorage.getItem("space") || "",
  doctor = sessionStorage.getItem("doctor") || "",
  board: Board;
let tab = 0,
  filter = "All",
  pick = "",
  chosen = "",
  day = "",
  modal = "",
  message = "",
  error = "",
  busy = false;
const doc = (id: string) => board.doctors.find((d) => d.id === id)!;
const slot = (id: string) => board.slots.find((s) => s._id === id)!;
const dayKey = (iso: string) =>
  new Date(Date.parse(iso) + 21600000).toISOString().slice(0, 10);
const future = (s: Slot) => Date.parse(s.startAt) > Date.now() + 600000;
const open = (s: Slot) => s.status === "available" && future(s);
const dayList = () =>
  Array.from({ length: 6 }, (_, i) =>
    new Date(Date.parse(board.day) + (i + 1) * 86400000)
      .toISOString()
      .slice(0, 10),
  );
const status = (s: string) => s.replaceAll("_", " ");
const limit = (a: Visit) =>
  Math.max(0, Math.ceil((Date.parse(a.expires) - Date.now()) / 1000));
const countdown = (a: Visit) =>
  Math.floor(limit(a) / 60) + ":" + String(limit(a) % 60).padStart(2, "0");
const notice = () =>
  error
    ? `<div class="notice fail" role="alert">${esc(error)} ${btn("refresh", "Refresh")}</div>`
    : message
      ? `<div class="notice" role="status">${esc(message)}</div>`
      : "";
function welcome() {
  root.innerHTML = `<main class="welcome"><header>${brand}<span class="pill">Interactive demo</span></header>
 <div class="intro"><section><small>APPOINTMENT PORTAL</small><h1>One visit.<br><em>Two perspectives.</em></h1>
 <p>Reserve a time as a patient, simulate checkout, then switch to the doctor’s schedule to see the same booking.</p>
 ${notice()}
 ${btn("patient", icon("person") + "<span>Enter as patient<sub>Maya Khan · Book a consultation</sub></span>" + icon("arrow"), "entry")}
 ${btn("doctor", icon("doctor") + "<span>Enter as doctor<sub>Dr. Farah Noor · Manage availability</sub></span>" + icon("arrow"), "entry alt")}
 </section>
 <aside class="poster" aria-hidden="true"><div class="orb"></div>
 <div class="mock"><div class="row"><b>${icon("calendar")} Clinic schedule</b><span class="dot">Live</span></div>
 <div class="week">${["M", "T", "W", "T", "F", "S", "S"].map((d, i) => `<div>${d}<strong>${i + 8}</strong></div>`).join("")}</div>
 <div class="slot"><i>FN</i><span><b>Dr. Farah Noor</b><sub>Cardiology · 30 min</sub></span>${icon("doctor")}</div>
 <div class="times"><b>9:00</b><b>10:00</b><b>11:30</b></div></div>
 <div class="ticket">${icon("check")}<span>Appointment confirmed<sub>Payment simulated</sub></span></div>
 </aside></div><footer>Fictional accounts only · No real payments or medical services · Sessions last up to one hour</footer></main>`;
}
function avatar(d: Doctor) {
  return `<i class="a${board.doctors.indexOf(d)}">${initials(d.name)}</i>`;
}
function directory() {
  return `<div class="row"><h2>Find a doctor</h2><span>30 min per visit</span></div><div class="cards">${board.doctors
    .map((d) => {
      const n = board.slots.filter(
        (s) => s.doctorId === d.id && open(s),
      ).length;
      return `<article>${avatar(d)}<h3>${d.name}</h3><p>${d.specialty}</p><div class="row"><b>${money(d.fee)}</b><span>${n} open slots</span></div>${n ? btn("book", "Book appointment " + icon("arrow"), "outline", d.id) : "<p>No openings</p>"}</article>`;
    })
    .join("")}</div>`;
}
function visits(list: Visit[]) {
  return list.length
    ? `<section class="list">${list
        .map((a) => {
          const d = doc(a.doctorId),
            s = slot(a.slotId),
            pending = a.status === "pending_payment";
          const who = doctor ? a.patient : d.name;
          return `<div class="visit">${doctor ? "<i>" + initials(who) + "</i>" : avatar(d)}
 <div><b>${who}</b><sub>${d.specialty} · ${money(d.fee)}</sub></div>
 <div>${date(s.startAt)}<sub>${time(s.startAt)} · 30 min</sub></div>
 <span class="tag ${a.status}">${status(a.status)}${pending ? ` <span data-timer="${a.id}">${countdown(a)}</span>` : ""}</span>
 <div class="actions">${!doctor && pending ? btn("pay", "Pay now", "primary", a.id) : ""}${!doctor && (pending || a.status === "confirmed") ? btn("cancel", "Cancel", "plain", a.id) : ""}</div></div>`;
        })
        .join("")}</section>`
    : '<div class="empty">No appointments here yet.</div>';
}
function availability() {
  const slots = board.slots.filter((s) => dayKey(s.startAt) === day);
  return `<div class="row"><h2>Clinic hours</h2>${btn("new", icon("plus") + " Add slot", "primary")}</div>${days()}
 <section class="list">${slots.map((s) => `<div class="row hour"><b>${time(s.startAt)}</b><span>30 minutes</span><span class="tag ${s.status}">${s.status}</span></div>`).join("") || '<div class="empty">No hours published for this day.</div>'}</section>`;
}
function days() {
  return `<div class="days">${dayList()
    .map((dt) =>
      btn(
        "day",
        date(dt).slice(0, 3) + "<b>" + dt.slice(8) + "</b>",
        day === dt ? "active" : "",
        dt,
      ),
    )
    .join("")}</div>`;
}
function content() {
  const all = [...board.appointments].sort((a, b) =>
    slot(a.slotId).startAt.localeCompare(slot(b.slotId).startAt),
  );
  const confirmed = all.filter((a) => a.status === "confirmed"),
    pending = all.filter((a) => a.status === "pending_payment");
  if (tab === 1)
    return `<div class="filters">${["All", "Confirmed", "Pending payment", "Cancelled", "Expired"].map((f) => btn("filter", f, filter === f ? "active" : "", f)).join("")}</div>${visits(all.filter((a) => filter === "All" || status(a.status) === filter.toLowerCase()))}`;
  if (tab === 2 && doctor) return availability();
  if (tab === 2)
    return `<h2>Simulated transactions</h2><p>No funds move in this demo. Cancelled visits retain their payment history.</p>
 <section class="list">${
   board.appointments
     .filter((a) => a.payment)
     .map(
       (a) =>
         `<div class="row hour"><div><b>${doc(a.doctorId).name}</b><sub>${date(slot(a.slotId).startAt)} · ${status(a.status)}</sub></div><b>${money(doc(a.doctorId).fee)}</b><span class="tag ${a.payment}">${a.payment === "failed" ? "declined" : a.payment}</span></div>`,
     )
     .join("") || '<div class="empty">No payments yet.</div>'
 }</section>`;
  if (tab === 3) return directory();
  const next = confirmed[0];
  return `<div class="hero"><div><small>${doctor ? "CLINIC SCHEDULE" : "PATIENT DASHBOARD"}</small><h2>Welcome, ${doctor ? board.name : board.name.split(" ")[0]}.</h2><p>${next ? "Next visit · " + date(slot(next.slotId).startAt) + " at " + time(slot(next.slotId).startAt) + " with " + (doctor ? next.patient : doc(next.doctorId).name) : "Choose a doctor and reserve your next visit."}</p>${btn(doctor ? "new" : "browse", icon("plus") + (doctor ? " Add availability" : " Book a visit"), "white")}</div>${icon("pulse")}</div>
 <div class="cards metrics">${[
   ["calendar", confirmed.length, "Confirmed"],
   ["clock", pending.length, "Awaiting payment"],
   ["doctor", board.slots.filter(open).length, "Open slots"],
 ]
   .map(
     ([i, n, t]) =>
       `<article>${icon(String(i))}<strong>${n}</strong><span>${t}</span></article>`,
   )
   .join("")}</div>
 ${doctor || pending.length || confirmed.length ? `<div class="row"><h2>Upcoming visits</h2>${btn("tab", "View all " + icon("arrow"), "plain", "1")}</div>${visits([...pending, ...confirmed].slice(0, 4))}` : ""}
 ${doctor ? availability() : directory()}`;
}
function dialogBody() {
  if (modal === "new") {
    const options = Array.from(
      { length: 22 },
      (_, i) =>
        String(8 + Math.floor(i / 2)).padStart(2, "0") +
        ":" +
        (i % 2 ? "30" : "00"),
    ).filter(
      (t) =>
        !board.slots.some(
          (s) =>
            Date.parse(s.startAt) === Date.parse(day + "T" + t + ":00+06:00"),
        ),
    );
    return `<h2>Add availability</h2><p>${board.name} · 30 minutes · Dhaka</p>${days()}${options.length ? `<label>Start time<select id="start">${options.map((t) => "<option>" + t + "</option>").join("")}</select></label>${btn("publish", "Publish slot", "primary full")}` : "No free times."}`;
  }
  if (modal === "book") {
    const d = doc(pick),
      slots = board.slots.filter(
        (s) => s.doctorId === pick && dayKey(s.startAt) === day && open(s),
      );
    return `<h2>${d.name}</h2><p>${d.specialty} · 30 min · ${money(d.fee)}</p><b>Choose a day</b>${days()}<b>Start time · Dhaka</b><div class="slots">${slots.map((s) => btn("select", time(s.startAt), chosen === s._id ? "active" : "", s._id)).join("") || "No slots"}</div>${chosen ? btn("reserve", "Reserve for 10 minutes", "primary full") : '<button disabled class="full">Select a time</button>'}`;
  }
  const a = board.appointments.find((a) => a.id === pick)!;
  const d = doc(a.doctorId),
    s = slot(a.slotId);
  const summary = `<p>${d.name} · ${date(s.startAt)} at ${time(s.startAt)}</p>`;
  if (modal === "cancel")
    return (
      "<h2>Cancel this visit?</h2>" +
      summary +
      "<p>The slot will reopen. No real funds are involved.</p>" +
      btn("release", "Yes, cancel visit", "danger full")
    );
  return `<h2>Simulate payment</h2>${summary}<div class="row bill"><b>Consultation</b><strong>${money(d.fee)}</strong></div><p>Reserved for <b data-timer="${a.id}">${countdown(a)}</b>. No card or real charge.</p>${btn("approve", "Simulate success", "primary full")}${btn("decline", "Simulate decline", "outline full")}`;
}
function render() {
  if (!key) {
    welcome();
    return;
  }
  const items = doctor
    ? [...tabs.slice(0, 2), ["Availability", "clock"]]
    : [...tabs, ["Find a doctor", "doctor"]];
  root.innerHTML = `<div class="shell"><aside class="rail">${brand}<small>${doctor ? "DOCTOR" : "PATIENT"} PORTAL</small>
 <nav>${items.map(([l, i], n) => btn("tab", icon(i) + l, n === tab ? "active" : "", String(n))).join("")}</nav>
 <div class="bottom"><small>DEMO WORKSPACE</small><p>Fictional data only</p>${btn("switch", icon("swap") + (doctor ? " Patient portal" : " Doctor portal"))}${btn("exit", icon("exit") + " End session")}</div></aside>
 <main class="body"><header><h1>${items[tab][0]}</h1><div class="user">${btn("refresh", icon("refresh") + " Refresh", "plain")}<i>${initials(board.name)}</i><div>${board.name}<sub>${doctor ? "Doctor" : "Patient"} · Demo</sub></div></div></header>
 <div class="inner"><div class="row toolbar"><span>${date(board.day)} · Dhaka (UTC+6)</span>${doctor ? `<select aria-label="Doctor account" id="account">${board.doctors.map((d) => `<option value="${d.id}" ${doctor === d.id ? "selected" : ""}>${d.name}</option>`).join("")}</select>` : ""}</div>
 ${modal ? "" : notice()}${content()}<footer>MedCore demo · No real bookings or charges</footer></div></main></div>
 ${modal ? `<dialog aria-label="Appointment"><div class="row"><small>MEDCORE / DEMO</small>${btn("close", "Close", "plain")}</div>${notice()}${dialogBody()}</dialog>` : ""}`;
  const dialog = document.querySelector("dialog");
  if (dialog) {
    dialog.showModal();
    dialog.oncancel = (e) => {
      e.preventDefault();
      if (!busy) {
        modal = "";
        render();
      }
    };
  }
}
async function call(
  path: string,
  data?: object,
  method = data ? "POST" : "GET",
) {
  const r = await fetch("/api/" + path, {
    method,
    headers: {
      "Content-Type": "application/json",
      "X-Workspace": key,
      "X-Portal": doctor ? "doctor" : "patient",
      "X-Doctor": doctor,
      "Idempotency-Key": crypto.randomUUID(),
    },
    body: data ? JSON.stringify(data) : undefined,
  });
  if (!r.ok) {
    if (r.status === 401) {
      reset();
      throw Error("Demo expired. Choose an account to start again.");
    }
    throw Error(
      r.status === 429
        ? "Demo is busy. Try again in a minute."
        : r.status === 409 || r.status === 404
          ? "That time is no longer available. Please refresh."
          : "Could not complete the request. Please refresh.",
    );
  }
  return r.status === 204 ? null : r.json();
}
function reset() {
  key = doctor = modal = day = "";
  tab = 0;
  sessionStorage.removeItem("space");
  sessionStorage.removeItem("doctor");
}
async function load() {
  board = await call("dashboard");
  day = day || dayList()[0];
  sessionStorage.setItem("space", key);
  sessionStorage.setItem("doctor", doctor);
  if (
    modal === "pay" &&
    !board.appointments.some(
      (a) => a.id === pick && a.status === "pending_payment",
    )
  )
    modal = "";
}
async function act(action: string, id = "") {
  if (busy) return;
  busy = true;
  root.setAttribute("inert", "");
  root.setAttribute("aria-busy", "true");
  error = message = "";
  try {
    switch (action) {
      case "exit":
        await call("session", undefined, "DELETE");
        reset();
        break;
      case "patient":
      case "doctor":
        key = (await call("session", {})).key;
        await load();
        if (action === "doctor") {
          doctor = board.doctors[0].id;
          await load();
        }
        break;
      case "switch":
      case "account":
        doctor = action === "account" ? id : doctor ? "" : board.doctors[0].id;
        tab = 0;
        filter = "All";
        day = "";
        await load();
        break;
      case "refresh":
        modal = "";
        if (key) await load();
        break;
      case "tab":
        tab = Number(id);
        filter = "All";
        await load();
        break;
      case "browse":
        tab = 3;
        break;
      case "filter":
        filter = id;
        break;
      case "book":
        pick = id;
        modal = "book";
        chosen = "";
        day = dayKey(
          board.slots.find((s) => s.doctorId === id && open(s))!.startAt,
        );
        break;
      case "day":
        day = id;
        chosen = "";
        break;
      case "select":
        chosen = id;
        break;
      case "close":
        modal = "";
        break;
      case "reserve": {
        const result = await call("bookings/hold", { slotId: chosen });
        pick = result.appointment._id;
        modal = "";
        tab = 0;
        await load();
        modal = "pay";
        break;
      }
      case "pay":
      case "cancel":
        pick = id;
        modal = action;
        break;
      case "release":
        await call("bookings/" + pick + "/cancel", {});
        modal = "";
        message = "Visit cancelled. The slot is available again.";
        await load();
        break;
      case "approve":
      case "decline": {
        await call("payments/intent", { appointmentId: pick });
        const result = await call("payments/simulate", {
          appointmentId: pick,
          outcome: action,
        });
        if (result.result === "declined") {
          error = "Payment declined. Your hold is still active. Try again.";
        } else {
          message = "Appointment confirmed. Simulated payment successful.";
          modal = "";
          tab = 0;
        }
        await load();
        break;
      }
      case "new":
        modal = "new";
        break;
      case "publish": {
        const value =
          document.querySelector<HTMLSelectElement>("#start")!.value;
        await call("slots", {
          startAt: new Date(day + "T" + value + ":00+06:00").toISOString(),
        });
        message = "Slot published. Patients can now book this time.";
        modal = "";
        await load();
        break;
      }
    }
  } catch (e) {
    error = e instanceof Error ? e.message : "Try again.";
    if (!board || !key) {
      reset();
    } else if (action === "switch" || action === "account") {
      doctor = sessionStorage.getItem("doctor") || "";
    }
  } finally {
    busy = false;
    root.removeAttribute("inert");
    root.removeAttribute("aria-busy");
    render();
  }
}
root.onclick = (e) => {
  const b = (e.target as Element).closest("button");
  if (b?.dataset.act) void act(b.dataset.act, b.dataset.id);
};
root.onchange = (e) => {
  const s = e.target as HTMLSelectElement;
  if (s.id === "account") void act("account", s.value);
};
setInterval(() => {
  document.querySelectorAll<HTMLElement>("[data-timer]").forEach((el) => {
    const a = board.appointments.find((v) => v.id === el.dataset.timer);
    if (a) {
      el.textContent = countdown(a);
      if (!limit(a) && Date.now() - Date.parse(a.expires) > 10500 && !busy)
        void act("refresh");
    }
  });
}, 1000);
if (key) void act("refresh");
else welcome();
