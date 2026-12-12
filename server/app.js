import express from "express";
import jwt from "jsonwebtoken";
import {
  randomUUID,
  randomBytes,
  scryptSync,
  timingSafeEqual,
} from "node:crypto";
import { resolve } from "node:path";
import { openDatabase, transaction } from "./database.js";

export class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
const fail = (status, message) => {
  throw new ApiError(status, message);
};
const text = (value, label, max = 200) => {
  if (typeof value !== "string" || !value.trim() || value.trim().length > max)
    fail(400, `${label} is required and must be at most ${max} characters.`);
  return value.trim();
};
const whole = (value, label, minimum = 0) => {
  if (!Number.isSafeInteger(value) || value < minimum || value > 1000000)
    fail(400, `${label} must be a whole number from ${minimum} to 1000000.`);
  return value;
};
const date = (value, label) => {
  if (
    typeof value !== "string" ||
    !/^\d{4}-\d{2}-\d{2}(T.*)?$/.test(value) ||
    !Number.isFinite(Date.parse(value))
  )
    fail(400, `${label} must be a valid ISO date.`);
  return new Date(value).toISOString();
};
function eventInput(body) {
  if (
    typeof body.ticketPrice !== "number" ||
    !Number.isFinite(body.ticketPrice) ||
    body.ticketPrice < 0 ||
    body.ticketPrice > 1000000 ||
    Math.abs(body.ticketPrice * 100 - Math.round(body.ticketPrice * 100)) >
      0.00001
  )
    fail(
      400,
      "Ticket price must be between 0 and 1000000 with at most two decimal places.",
    );
  return [
    text(body.code, "Event code", 40).toUpperCase(),
    text(body.name, "Name"),
    text(body.venue, "Venue"),
    text(body.category, "Category", 50).toLowerCase(),
    date(body.dateTime, "Event date"),
    Math.round(body.ticketPrice * 100),
    whole(body.seatsAvailable, "Available seats"),
  ];
}
export function hashPassword(password) {
  const salt = randomBytes(16).toString("hex");
  return `${salt}:${scryptSync(password, salt, 64).toString("hex")}`;
}
const eventView = (e) => ({
  id: e.id,
  code: e.code,
  name: e.name,
  venue: e.venue,
  category: e.category,
  dateTime: e.date_time,
  ticketPrice: e.price_cents / 100,
  seatsAvailable: e.seats_available,
});
const userView = (u) => ({
  id: u.id,
  name: u.name,
  email: u.email,
  role: u.role,
});

export function createApp({
  databasePath = "data/tickets.sqlite",
  jwtSecret,
  now = () => new Date(),
} = {}) {
  if (!jwtSecret || jwtSecret.length < 24)
    throw new Error("JWT_SECRET must contain at least 24 characters.");
  const db = openDatabase(databasePath);
  const app = express();
  app.disable("x-powered-by");
  app.use(express.json({ limit: "32kb" }));
  app.use((req, res, next) => {
    req.body ??= {};
    res.set({
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "same-origin",
    });
    next();
  });
  const getEvent = (id) =>
    db.prepare("SELECT * FROM events WHERE id = ?").get(id) ||
    fail(404, "Event not found.");
  const bookingView = (b) => ({
    id: b.id,
    userId: b.user_id,
    tickets: b.tickets,
    totalPrice: b.total_cents / 100,
    bookedAt: b.booked_at,
    status: b.status,
    event: eventView(getEvent(b.event_id)),
  });
  const session = (user) => ({
    user: userView(user),
    token: jwt.sign({}, jwtSecret, {
      subject: user.id,
      expiresIn: "8h",
      algorithm: "HS256",
    }),
  });
  const admin = (req, res, next) =>
    req.user.role === "admin"
      ? next()
      : next(new ApiError(403, "Administrator access required."));
  app.post("/api/auth/register", (req, res) => {
    const name = text(req.body.name, "Name", 100);
    const email = text(req.body.email, "Email", 254).toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
      fail(400, "Enter a valid email address.");
    const password = req.body.password;
    if (
      typeof password !== "string" ||
      password.length < 8 ||
      password.length > 128
    )
      fail(400, "Password must contain 8 to 128 characters.");
    if (db.prepare("SELECT id FROM users WHERE email = ?").get(email))
      fail(409, "Email is already registered.");
    const id = randomUUID();
    db.prepare(
      "INSERT INTO users (id,name,email,password_hash) VALUES (?,?,?,?)",
    ).run(id, name, email, hashPassword(password));
    res
      .status(201)
      .json(session(db.prepare("SELECT * FROM users WHERE id = ?").get(id)));
  });
  app.post("/api/auth/login", (req, res) => {
    const email = text(req.body.email, "Email", 254).toLowerCase();
    const password = req.body.password;
    if (
      typeof password !== "string" ||
      !password.length ||
      password.length > 128
    )
      fail(400, "Password is required and must be at most 128 characters.");
    const user = db.prepare("SELECT * FROM users WHERE email = ?").get(email);
    const [salt, hash] = (
      user?.password_hash || `${"0".repeat(32)}:${"0".repeat(128)}`
    ).split(":");
    const matches = timingSafeEqual(
      Buffer.from(hash, "hex"),
      scryptSync(password, salt, 64),
    );
    if (!user || !matches) fail(401, "Invalid email or password.");
    res.json(session(user));
  });
  app.use("/api", (req, res, next) => {
    try {
      const token = req.headers.authorization?.match(/^Bearer (.+)$/)?.[1];
      const payload = jwt.verify(token, jwtSecret, { algorithms: ["HS256"] });
      req.user = db
        .prepare("SELECT * FROM users WHERE id = ?")
        .get(payload.sub);
      if (!req.user) throw new Error();
      next();
    } catch {
      next(new ApiError(401, "Please sign in to continue."));
    }
  });
  app.get("/api/auth/me", (req, res) => res.json(userView(req.user)));
  app.get(["/api/events", "/api/events/search"], (req, res) => {
    const clauses = ["date_time > ?"];
    const args = [now().toISOString()];
    for (const key of ["name", "venue", "category"]) {
      if (req.query[key]) {
        clauses.push(`instr(lower(${key}), lower(?)) > 0`);
        args.push(text(req.query[key], key));
      }
    }
    for (const [key, operator] of [
      ["dateFrom", ">="],
      ["dateTo", "<="],
    ]) {
      if (req.query[key]) {
        clauses.push(`date_time ${operator} ?`);
        args.push(date(req.query[key], key));
      }
    }
    for (const [key, operator] of [
      ["minPrice", ">="],
      ["maxPrice", "<="],
    ]) {
      if (req.query[key] !== undefined && req.query[key] !== "") {
        const value = Number(req.query[key]);
        if (
          typeof req.query[key] !== "string" ||
          !Number.isFinite(value) ||
          value < 0
        )
          fail(400, `${key} must be a nonnegative number.`);
        clauses.push(`price_cents ${operator} ?`);
        args.push(Math.round(value * 100));
      }
    }
    if (
      req.query.minPrice &&
      req.query.maxPrice &&
      Number(req.query.minPrice) > Number(req.query.maxPrice)
    )
      fail(400, "Minimum price cannot exceed maximum price.");
    if (
      req.query.dateFrom &&
      req.query.dateTo &&
      Date.parse(req.query.dateFrom) > Date.parse(req.query.dateTo)
    )
      fail(400, "Start date cannot follow end date.");
    res.json(
      db
        .prepare(
          `SELECT * FROM events WHERE ${clauses.join(" AND ")} ORDER BY date_time, name`,
        )
        .all(...args)
        .map(eventView),
    );
  });
  app.post("/api/events", admin, (req, res) => {
    const values = eventInput(req.body);
    const id = randomUUID();
    db.prepare("INSERT INTO events VALUES (?,?,?,?,?,?,?,?)").run(
      id,
      ...values,
    );
    res.status(201).json(eventView(getEvent(id)));
  });
  app.put("/api/events/:id", admin, (req, res) => {
    getEvent(req.params.id);
    const values = eventInput(req.body);
    db.prepare(
      "UPDATE events SET code=?, name=?, venue=?, category=?, date_time=?, price_cents=?, seats_available=? WHERE id=?",
    ).run(...values, req.params.id);
    res.json(eventView(getEvent(req.params.id)));
  });
  app.delete("/api/events/:id", admin, (req, res) => {
    transaction(db, () => {
      getEvent(req.params.id);
      if (
        db
          .prepare("SELECT id FROM bookings WHERE event_id=? LIMIT 1")
          .get(req.params.id)
      )
        fail(409, "Events with booking history cannot be deleted.");
      db.prepare("DELETE FROM events WHERE id=?").run(req.params.id);
    });
    res.status(204).end();
  });
  app.post("/api/events/:id/add-seats", admin, (req, res) => {
    const seats = whole(req.body.seats, "Seats", 1);
    const result = transaction(db, () => {
      const e = getEvent(req.params.id);
      whole(e.seats_available + seats, "Total available seats");
      db.prepare(
        "UPDATE events SET seats_available=seats_available+? WHERE id=?",
      ).run(seats, e.id);
      return eventView(getEvent(e.id));
    });
    res.json(result);
  });
  app.post("/api/events/:id/book", (req, res) => {
    const tickets = whole(req.body.tickets, "Tickets", 1);
    const booking = transaction(db, () => {
      const e = getEvent(req.params.id);
      if (e.date_time <= now().toISOString())
        fail(400, "This event has already started.");
      if (tickets > e.seats_available) fail(400, "Not enough seats available.");
      db.prepare(
        "UPDATE events SET seats_available=seats_available-? WHERE id=?",
      ).run(tickets, e.id);
      const id = randomUUID();
      db.prepare(
        "INSERT INTO bookings (id,user_id,event_id,tickets,total_cents,booked_at) VALUES (?,?,?,?,?,?)",
      ).run(
        id,
        req.user.id,
        e.id,
        tickets,
        e.price_cents * tickets,
        now().toISOString(),
      );
      return bookingView(
        db.prepare("SELECT * FROM bookings WHERE id=?").get(id),
      );
    });
    res.status(201).json(booking);
  });
  app.get("/api/bookings/me", (req, res) =>
    res.json(
      db
        .prepare(
          "SELECT * FROM bookings WHERE user_id=? ORDER BY booked_at DESC",
        )
        .all(req.user.id)
        .map(bookingView),
    ),
  );
  app.post("/api/bookings/:id/cancel", (req, res) => {
    const booking = transaction(db, () => {
      const b =
        db.prepare("SELECT * FROM bookings WHERE id=?").get(req.params.id) ||
        fail(404, "Booking not found.");
      if (b.user_id !== req.user.id)
        fail(403, "Only the booking owner can cancel.");
      if (b.status === "cancelled") fail(400, "Booking is already cancelled.");
      const e = getEvent(b.event_id);
      if (e.date_time <= now().toISOString())
        fail(400, "This event has already started.");
      db.prepare("UPDATE bookings SET status='cancelled' WHERE id=?").run(b.id);
      db.prepare(
        "UPDATE events SET seats_available=seats_available+? WHERE id=?",
      ).run(b.tickets, e.id);
      return bookingView(
        db.prepare("SELECT * FROM bookings WHERE id=?").get(b.id),
      );
    });
    res.json(booking);
  });
  app.use("/api", (req, res) =>
    res.status(404).json({ error: "Endpoint not found." }),
  );
  app.use(express.static(resolve("dist")));
  app.get("/", (req, res) => res.sendFile(resolve("dist/index.html")));
  app.use((error, req, res, next) => {
    if (error.message?.includes("UNIQUE constraint failed: events.code"))
      return res.status(409).json({ error: "Event code already exists." });
    if (error.message?.includes("UNIQUE constraint failed: users.email"))
      return res.status(409).json({ error: "Email is already registered." });
    const status = error.status || 500;
    if (status === 500) console.error(error);
    res.status(status).json({
      error: status === 500 ? "An unexpected error occurred." : error.message,
    });
  });
  return { app, db };
}
