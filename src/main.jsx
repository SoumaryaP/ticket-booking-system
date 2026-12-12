import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import "./styles.css";

const money = (value) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(value);
const when = (value) =>
  new Date(value).toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  });
const categories = ["concert", "conference", "theatre", "sports"];
const emptyEvent = {
  code: "",
  name: "",
  venue: "",
  category: "concert",
  dateTime: "",
  ticketPrice: "",
  seatsAvailable: "",
};
function Art({ category, name }) {
  return (
    <div className={`art art-${category}`} aria-hidden="true">
      <span className="art-orbit" />
      <span className="art-shape" />
      <span className="art-lines" />
      <span className="art-word">
        {{
          concert: "LIVE",
          conference: "IDEAS",
          theatre: "ACT I",
          sports: "GO.",
        }[category] || "MEET"}
      </span>
      <span className="art-caption">
        GATHER PRESENTS · {category.toUpperCase()}
      </span>
    </div>
  );
}
function App() {
  const [token, setToken] = useState(
    () => sessionStorage.getItem("gather-token") || "",
  );
  const [user, setUser] = useState(null);
  const [authMode, setAuthMode] = useState("login");
  const [page, setPage] = useState("discover");
  const [events, setEvents] = useState([]);
  const [bookings, setBookings] = useState([]);
  const [filters, setFilters] = useState({
    name: "",
    venue: "",
    category: "",
    dateFrom: "",
    dateTo: "",
    minPrice: "",
    maxPrice: "",
  });
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null);
  const [modal, setModal] = useState(null);
  const [quantity, setQuantity] = useState(1);
  const [draft, setDraft] = useState(emptyEvent);
  const [advanced, setAdvanced] = useState(false);
  const [clock, setClock] = useState(Date.now());
  useEffect(() => {
    const timer = setInterval(() => setClock(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  function signOut() {
    sessionStorage.removeItem("gather-token");
    setToken("");
    setUser(null);
    setEvents([]);
    setBookings([]);
    setModal(null);
  }
  async function api(path, options = {}) {
    const response = await fetch(`/api${path}`, {
      ...options,
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
    });
    const data = response.status === 204 ? null : await response.json();
    if (!response.ok) {
      if (response.status === 401 && token) signOut();
      throw new Error(data.error || "Request failed.");
    }
    return data;
  }
  async function refresh() {
    setLoading(true);
    try {
      const search = { ...filters };
      if (search.dateFrom)
        search.dateFrom = new Date(`${search.dateFrom}T00:00:00`).toISOString();
      if (search.dateTo)
        search.dateTo = new Date(`${search.dateTo}T23:59:59.999`).toISOString();
      const query = new URLSearchParams(
        Object.entries(search).filter(([, value]) => value !== ""),
      );
      const [nextEvents, nextBookings] = await Promise.all([
        api(`/events/search?${query}`),
        api("/bookings/me"),
      ]);
      setEvents(nextEvents);
      setBookings(nextBookings);
    } catch (error) {
      setNotice({ error: true, text: error.message });
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    if (!token) return;
    api("/auth/me")
      .then(setUser)
      .catch((error) => setNotice({ error: true, text: error.message }));
  }, [token]);
  useEffect(() => {
    if (user) refresh();
  }, [user, filters.category]);
  useEffect(() => {
    if (!modal) return;
    const old = document.activeElement;
    const dialog = document.querySelector("dialog");
    dialog.showModal();
    return () => {
      dialog.close();
      old?.focus();
    };
  }, [modal]);
  async function authenticate(e) {
    e.preventDefault();
    setBusy(true);
    setNotice(null);
    const data = Object.fromEntries(new FormData(e.currentTarget));
    try {
      const result = await api(`/auth/${authMode}`, {
        method: "POST",
        body: JSON.stringify(data),
      });
      sessionStorage.setItem("gather-token", result.token);
      setToken(result.token);
      setPage("discover");
    } catch (error) {
      setNotice({ error: true, text: error.message });
    } finally {
      setBusy(false);
    }
  }
  async function act(path, method, body, message) {
    setBusy(true);
    setNotice(null);
    try {
      await api(path, {
        method,
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
      setModal(null);
      setNotice({ text: message });
      await refresh();
    } catch (error) {
      setNotice({ error: true, text: error.message });
    } finally {
      setBusy(false);
    }
  }
  function edit(event) {
    if (event) {
      const local = new Date(event.dateTime);
      local.setMinutes(local.getMinutes() - local.getTimezoneOffset());
      setDraft({ ...event, dateTime: local.toISOString().slice(0, 16) });
    } else setDraft(emptyEvent);
    setModal({ type: "edit", event });
  }
  const alerts = notice && (
    <div
      className={`notice ${notice.error ? "notice-error" : ""}`}
      role={notice.error ? "alert" : "status"}
    >
      {notice.text}
      <button aria-label="Dismiss notification" onClick={() => setNotice(null)}>
        ×
      </button>
    </div>
  );
  return (
    <>
      <header className="header">
        <a className="brand" href="#" onClick={() => setPage("discover")}>
          <span className="brand-icon">g</span>gather
          <span className="brand-dot">.</span>
        </a>
        {user && (
          <nav aria-label="Main navigation">
            <button
              className={page === "discover" ? "active" : ""}
              onClick={() => setPage("discover")}
            >
              Discover
            </button>
            <button
              className={page === "bookings" ? "active" : ""}
              onClick={() => setPage("bookings")}
            >
              My bookings{" "}
              <span className="nav-count">
                {bookings.filter((b) => b.status === "confirmed").length}
              </span>
            </button>
            {user.role === "admin" && (
              <button
                className={page === "admin" ? "active" : ""}
                onClick={() => setPage("admin")}
              >
                Manage events
              </button>
            )}
          </nav>
        )}
        <div className="account">
          {user ? (
            <>
              <span className="avatar">{user.name[0].toUpperCase()}</span>
              <span className="account-name">{user.name}</span>
              <button className="quiet" onClick={signOut}>
                Sign out ↗
              </button>
            </>
          ) : (
            <span className="muted">Good things happen together.</span>
          )}
        </div>
      </header>
      {!user ? (
        <main className="auth-layout">
          <section className="auth-story">
            <span className="eyebrow">LESS SCROLLING. MORE LIVING.</span>
            <h1>
              Your next
              <br />
              “you had to
              <br />
              <em>be there.”</em>
            </h1>
            <p>
              Live music. Big ideas. Unforgettable evenings.
              <br />
              Find your people, and make a little room for joy.
            </p>
            <div className="auth-art">
              <Art category="concert" />
              <span className="auth-sticker">
                GO OUT.
                <br />
                TUNE IN.
              </span>
            </div>
          </section>
          <section className="auth-panel">
            <span className="eyebrow">YOUR NEXT EXPERIENCE STARTS HERE</span>
            <h2>
              {authMode === "login" ? "Welcome back." : "Join the good times."}
            </h2>
            <p className="muted">
              {authMode === "login"
                ? "Sign in to find something worth showing up for."
                : "Create your account and discover what’s happening."}
            </p>
            {alerts}
            <form onSubmit={authenticate} className="stack">
              {authMode === "register" && (
                <label>
                  Your name
                  <input
                    name="name"
                    autoComplete="name"
                    required
                    maxLength="100"
                    placeholder="Alex Morgan"
                  />
                </label>
              )}
              <label>
                Email address
                <input
                  name="email"
                  type="email"
                  autoComplete="email"
                  required
                  placeholder="you@example.com"
                />
              </label>
              <label>
                Password
                <input
                  name="password"
                  type="password"
                  autoComplete={
                    authMode === "login" ? "current-password" : "new-password"
                  }
                  required
                  minLength="8"
                  maxLength="128"
                  placeholder="At least 8 characters"
                />
              </label>
              <button className="primary" disabled={busy}>
                {busy
                  ? "One moment…"
                  : authMode === "login"
                    ? "Sign in →"
                    : "Create account →"}
              </button>
            </form>
            <p className="auth-switch">
              {authMode === "login"
                ? "New around here?"
                : "Already part of the crowd?"}{" "}
              <button
                onClick={() => {
                  setAuthMode(authMode === "login" ? "register" : "login");
                  setNotice(null);
                }}
              >
                {authMode === "login" ? "Create an account" : "Sign in"}
              </button>
            </p>
            <div className="auth-foot">
              A little spontaneity looks good on you. ✳
            </div>
          </section>
        </main>
      ) : (
        <main className="main">
          {alerts}
          {page === "discover" && (
            <>
              <section className="hero">
                <div>
                  <span className="eyebrow">
                    <span className="live-dot" /> OUT THERE IS YOUR NEXT GREAT
                    STORY
                  </span>
                  <h1>
                    Make room for
                    <br />
                    <em>something good.</em>
                  </h1>
                  <p>
                    Find the live moments that make life feel a little more
                    alive.
                  </p>
                  <a href="#events" className="hero-link">
                    Explore what’s happening <span>↘</span>
                  </a>
                </div>
                <div className="hero-art" aria-hidden="true">
                  <div className="ticket ticket-back">
                    <span>ADMIT ONE</span>
                    <strong>
                      BE
                      <br />
                      THERE.
                    </strong>
                    <small>MEMORIES &gt; MAYBES</small>
                  </div>
                  <div className="ticket ticket-front">
                    <span>THE GOOD TIMES CLUB</span>
                    <strong>✳</strong>
                    <div>
                      YOUR NEXT
                      <br />
                      GREAT MOMENT
                    </div>
                    <small>|||| ||||| || |||| |||||</small>
                  </div>
                  <div className="round-sticker">
                    GO MAKE
                    <br />A MEMORY ↗
                  </div>
                </div>
              </section>
              <section id="events" className="events-section">
                <div className="section-heading">
                  <div>
                    <span className="eyebrow">FIND YOUR KIND OF GOOD TIME</span>
                    <h2>
                      Coming up next<span className="green-dot">.</span>
                    </h2>
                  </div>
                  <span className="muted">
                    {events.length} experiences to explore
                  </span>
                </div>
                <form
                  className="search-bar"
                  onSubmit={(e) => {
                    e.preventDefault();
                    refresh();
                  }}
                >
                  <span aria-hidden="true">⌕</span>
                  <input
                    aria-label="Search events by name"
                    placeholder="Find your next experience…"
                    value={filters.name}
                    onChange={(e) =>
                      setFilters({ ...filters, name: e.target.value })
                    }
                  />
                  <button
                    type="button"
                    className="filter-button"
                    aria-expanded={advanced}
                    onClick={() => setAdvanced(!advanced)}
                  >
                    ☷ Filters
                  </button>
                  <button className="primary">Search ↗</button>
                </form>
                {advanced && (
                  <div className="filter-grid">
                    {[
                      ["venue", "Venue", "text"],
                      ["dateFrom", "From date", "date"],
                      ["dateTo", "To date", "date"],
                      ["minPrice", "Minimum price", "number"],
                      ["maxPrice", "Maximum price", "number"],
                    ].map(([key, label, type]) => (
                      <label key={key}>
                        {label}
                        <input
                          type={type}
                          min={type === "number" ? 0 : undefined}
                          value={filters[key]}
                          onChange={(e) =>
                            setFilters({ ...filters, [key]: e.target.value })
                          }
                        />
                      </label>
                    ))}
                    <button
                      className="quiet"
                      onClick={() =>
                        setFilters({
                          name: "",
                          venue: "",
                          category: "",
                          dateFrom: "",
                          dateTo: "",
                          minPrice: "",
                          maxPrice: "",
                        })
                      }
                    >
                      Clear filters
                    </button>
                  </div>
                )}
                <div className="category-tabs">
                  {["", ...categories].map((category) => (
                    <button
                      key={category}
                      className={
                        filters.category === category ? "selected" : ""
                      }
                      onClick={() => setFilters({ ...filters, category })}
                    >
                      {
                        {
                          "": "✳ All experiences",
                          concert: "♫ Concerts",
                          conference: "↗ Conferences",
                          theatre: "◒ Theatre",
                          sports: "◎ Sports",
                        }[category]
                      }
                    </button>
                  ))}
                </div>
                {loading ? (
                  <div className="empty" role="status">
                    Finding your next great moment…
                  </div>
                ) : events.length === 0 ? (
                  <div className="empty">
                    <h3>No events found.</h3>
                    <p>Try another search or broaden your filters.</p>
                  </div>
                ) : (
                  <div className="event-grid">
                    {events.map((event) => (
                      <article className="event-card" key={event.id}>
                        <Art category={event.category} name={event.name} />
                        <div className="card-content">
                          <div className="card-meta">
                            <span className="category-label">
                              {event.category}
                            </span>
                            <span>
                              {event.seatsAvailable === 0
                                ? "Sold out"
                                : `${event.seatsAvailable} seats left`}
                            </span>
                          </div>
                          <h3>{event.name}</h3>
                          <p className="event-detail">
                            ◷ {when(event.dateTime)}
                          </p>
                          <p className="event-detail">⌖ {event.venue}</p>
                          <div className="card-bottom">
                            <div>
                              <strong>{money(event.ticketPrice)}</strong>
                              <small> / person</small>
                            </div>
                            <button
                              className="book-button"
                              disabled={
                                event.seatsAvailable === 0 ||
                                new Date(event.dateTime).getTime() <= clock
                              }
                              onClick={() => {
                                setQuantity(1);
                                setModal({ type: "book", event });
                              }}
                            >
                              {event.seatsAvailable === 0
                                ? "Sold out"
                                : new Date(event.dateTime).getTime() <= clock
                                  ? "Started"
                                  : "Book tickets ↗"}
                            </button>
                          </div>
                        </div>
                      </article>
                    ))}
                  </div>
                )}
              </section>
            </>
          )}
          {page === "bookings" && (
            <section className="workspace">
              <span className="eyebrow">YOUR CALENDAR JUST GOT BETTER</span>
              <h1>Plans worth keeping.</h1>
              <p className="muted">Your tickets, all in one place.</p>
              {bookings.length === 0 ? (
                <div className="empty">
                  <h3>Your next great story is waiting.</h3>
                  <p>You haven’t booked any events yet.</p>
                  <button
                    className="primary"
                    onClick={() => setPage("discover")}
                  >
                    Discover events →
                  </button>
                </div>
              ) : (
                <div className="booking-list">
                  {bookings.map((b) => (
                    <article className="booking" key={b.id}>
                      <div className="booking-date">
                        <strong>{new Date(b.event.dateTime).getDate()}</strong>
                        {new Date(b.event.dateTime).toLocaleString("en", {
                          month: "short",
                        })}
                      </div>
                      <div className="booking-main">
                        <span className={`status ${b.status}`}>{b.status}</span>
                        <h3>{b.event.name}</h3>
                        <p>
                          {when(b.event.dateTime)} · {b.event.venue}
                        </p>
                        <small>
                          {b.tickets} ticket{b.tickets > 1 ? "s" : ""} · Booked{" "}
                          {when(b.bookedAt)} · Ref {b.id.slice(0, 8)}
                        </small>
                      </div>
                      <strong>{money(b.totalPrice)}</strong>
                      {b.status === "confirmed" &&
                        new Date(b.event.dateTime).getTime() > clock && (
                          <button
                            className="quiet danger"
                            onClick={() =>
                              setModal({ type: "cancel", booking: b })
                            }
                          >
                            Cancel booking
                          </button>
                        )}
                    </article>
                  ))}
                </div>
              )}
            </section>
          )}
          {page === "admin" && user.role === "admin" && (
            <section className="workspace">
              <div className="section-heading">
                <div>
                  <span className="eyebrow">BEHIND THE GOOD TIMES</span>
                  <h1>Manage events.</h1>
                </div>
                <button className="primary" onClick={() => edit(null)}>
                  + Add event
                </button>
              </div>
              <p className="muted">
                Manage upcoming experiences, availability, and event details.
              </p>
              <div className="admin-list">
                {events.length === 0 && (
                  <div className="empty">
                    No upcoming events match your current filters.
                  </div>
                )}
                {events.map((e) => (
                  <article key={e.id} className="admin-row">
                    <div>
                      <span className="eyebrow">
                        {e.code} · {e.category}
                      </span>
                      <h3>{e.name}</h3>
                      <p>
                        {when(e.dateTime)} · {e.venue}
                      </p>
                    </div>
                    <div className="admin-numbers">
                      <strong>{money(e.ticketPrice)}</strong>
                      <small>{e.seatsAvailable} available seats</small>
                    </div>
                    <div className="admin-actions">
                      <button onClick={() => edit(e)}>Edit</button>
                      <button
                        onClick={() => {
                          setQuantity(1);
                          setModal({ type: "seats", event: e });
                        }}
                      >
                        Add seats
                      </button>
                      <button
                        className="danger"
                        onClick={() => setModal({ type: "delete", event: e })}
                      >
                        Delete
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            </section>
          )}
          <section className="bottom-banner">
            <span>✳</span>
            <div>
              <h2>Life’s better when you show up.</h2>
              <p>More experiences. More connections. More stories to tell.</p>
            </div>
            <span className="banner-arrow">↗</span>
          </section>
        </main>
      )}
      <footer>
        <span className="brand">gather.</span>
        <span>Made for moments that matter.</span>
        <span>Discover. Connect. Be there.</span>
      </footer>
      {modal && (
        <dialog
          onCancel={(e) => {
            e.preventDefault();
            if (!busy) setModal(null);
          }}
        >
          <div className="modal-head">
            <span className="eyebrow">
              GATHER ·{" "}
              {modal.type === "edit" ? "EVENT STUDIO" : "YOUR EXPERIENCE"}
            </span>
            <button
              aria-label="Close dialog"
              disabled={busy}
              onClick={() => setModal(null)}
            >
              ×
            </button>
          </div>
          {notice?.error && (
            <p role="alert" className="notice notice-error">
              {notice.text}
            </p>
          )}
          {modal.type === "edit" ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                act(
                  modal.event ? `/events/${modal.event.id}` : "/events",
                  modal.event ? "PUT" : "POST",
                  {
                    ...draft,
                    dateTime: new Date(draft.dateTime).toISOString(),
                    ticketPrice: Number(draft.ticketPrice),
                    seatsAvailable: Number(draft.seatsAvailable),
                  },
                  "Event saved.",
                );
              }}
            >
              <h2>
                {modal.event ? "Edit experience" : "Create an experience"}
              </h2>
              <div className="edit-grid">
                {[
                  ["code", "Event code", "text"],
                  ["name", "Event name", "text"],
                  ["venue", "Venue", "text"],
                  ["dateTime", "Date and time", "datetime-local"],
                  ["ticketPrice", "Ticket price (INR)", "number"],
                  ["seatsAvailable", "Available seats", "number"],
                ].map(([key, label, type]) => (
                  <label key={key}>
                    {label}
                    <input
                      required
                      type={type}
                      min={type === "number" ? 0 : undefined}
                      step={key === "ticketPrice" ? "0.01" : undefined}
                      value={draft[key]}
                      onChange={(e) =>
                        setDraft({ ...draft, [key]: e.target.value })
                      }
                    />
                  </label>
                ))}
                <label>
                  Category
                  <select
                    value={draft.category}
                    onChange={(e) =>
                      setDraft({ ...draft, category: e.target.value })
                    }
                  >
                    {categories.map((c) => (
                      <option key={c}>{c}</option>
                    ))}
                  </select>
                </label>
              </div>
              <button className="primary full" disabled={busy}>
                {busy ? "Saving…" : "Save event →"}
              </button>
            </form>
          ) : modal.type === "book" || modal.type === "seats" ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                act(
                  `/events/${modal.event.id}/${modal.type === "book" ? "book" : "add-seats"}`,
                  "POST",
                  modal.type === "book"
                    ? { tickets: quantity }
                    : { seats: quantity },
                  modal.type === "book"
                    ? "You’re going! Find your tickets in My bookings."
                    : "Seats added.",
                );
              }}
            >
              <h2>
                {modal.type === "book"
                  ? "Be part of the moment."
                  : "Make room for more."}
              </h2>
              <h3>{modal.event.name}</h3>
              <p className="muted">
                {when(modal.event.dateTime)} · {modal.event.venue}
              </p>
              <label>
                {modal.type === "book" ? "Number of tickets" : "Seats to add"}
                <input
                  aria-label={
                    modal.type === "book" ? "Number of tickets" : "Seats to add"
                  }
                  type="number"
                  required
                  min="1"
                  max={
                    modal.type === "book" ? modal.event.seatsAvailable : 1000000
                  }
                  step="1"
                  value={quantity}
                  onChange={(e) => setQuantity(Number(e.target.value))}
                />
              </label>
              {modal.type === "book" && (
                <div className="total">
                  <span>Total</span>
                  <strong>{money(modal.event.ticketPrice * quantity)}</strong>
                </div>
              )}
              <button className="primary full" disabled={busy}>
                {busy
                  ? "Working…"
                  : modal.type === "book"
                    ? "Confirm booking →"
                    : "Add seats →"}
              </button>
              <p className="modal-note">
                {modal.type === "book"
                  ? "Cancel any time before the event starts. No payment is collected in this demo."
                  : "New seats become available for booking immediately."}
              </p>
            </form>
          ) : (
            <>
              <h2>
                {modal.type === "cancel"
                  ? "Cancel your plans?"
                  : "Delete this event?"}
              </h2>
              <p>
                {modal.type === "cancel"
                  ? "Your tickets will be returned to the available seats. This booking will remain in your history."
                  : "This permanently removes the event. Events with booking history cannot be deleted."}
              </p>
              <div className="dialog-actions">
                <button
                  className="quiet"
                  disabled={busy}
                  onClick={() => setModal(null)}
                >
                  Keep it
                </button>
                <button
                  className="primary"
                  disabled={busy}
                  onClick={() =>
                    modal.type === "cancel"
                      ? act(
                          `/bookings/${modal.booking.id}/cancel`,
                          "POST",
                          null,
                          "Booking cancelled. Seats have been returned.",
                        )
                      : act(
                          `/events/${modal.event.id}`,
                          "DELETE",
                          null,
                          "Event deleted.",
                        )
                  }
                >
                  {busy ? "Working…" : "Confirm"}
                </button>
              </div>
            </>
          )}
        </dialog>
      )}
    </>
  );
}
createRoot(document.getElementById("root")).render(<App />);
