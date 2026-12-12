import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import request from "supertest";
import { createApp } from "../server/app.js";

let app, db, folder, admin, user, other;
const future = () => new Date(Date.now() + 86400000).toISOString();
const event = (extra = {}) => ({
  code: "EV-1",
  name: "Live music",
  venue: "City Hall",
  category: "concert",
  dateTime: future(),
  ticketPrice: 25.5,
  seatsAvailable: 5,
  ...extra,
});
const auth = (token) => ({ Authorization: `Bearer ${token}` });
test("missing request bodies return validation errors instead of server errors", async () => {
  assert.equal((await request(app).post("/api/auth/register")).status, 400);
  assert.equal((await request(app).post("/api/auth/login")).status, 400);
  const e = await create();
  assert.equal(
    (await request(app).post(`/api/events/${e.id}/book`).set(auth(user)))
      .status,
    400,
  );
});
async function register(email) {
  const response = await request(app)
    .post("/api/auth/register")
    .send({ name: "Test User", email, password: "strong-password" });
  assert.equal(response.status, 201);
  return response.body.token;
}
async function create(extra) {
  const response = await request(app)
    .post("/api/events")
    .set(auth(admin))
    .send(event(extra));
  assert.equal(response.status, 201);
  return response.body;
}
beforeEach(async () => {
  folder = mkdtempSync(join(tmpdir(), "tickets-"));
  ({ app, db } = createApp({
    databasePath: join(folder, "test.sqlite"),
    jwtSecret: "test-secret-not-for-production",
  }));
  admin = await register("admin@test.com");
  db.prepare("UPDATE users SET role = 'admin' WHERE email = ?").run(
    "admin@test.com",
  );
  user = await register("user@test.com");
  other = await register("other@test.com");
});
afterEach(() => {
  db.close();
  rmSync(folder, { recursive: true, force: true });
});

test("authentication validates input, hashes passwords, and prevents privilege escalation", async () => {
  assert.equal(
    (
      await request(app)
        .post("/api/auth/register")
        .send({ name: "X", email: "invalid", password: "x" })
    ).status,
    400,
  );
  assert.equal(
    (
      await request(app).post("/api/auth/register").send({
        name: "X",
        email: "USER@test.com",
        password: "strong-password",
      })
    ).status,
    409,
  );
  const result = await request(app).post("/api/auth/register").send({
    name: "X",
    email: "new@test.com",
    password: "strong-password",
    role: "admin",
  });
  assert.equal(result.body.user.role, "user");
  assert.notEqual(
    db.prepare("SELECT password_hash FROM users LIMIT 1").get().password_hash,
    "strong-password",
  );
  assert.equal(
    (
      await request(app)
        .post("/api/auth/login")
        .send({ email: "user@test.com", password: "wrong" })
    ).status,
    401,
  );
  assert.equal(
    (
      await request(app)
        .post("/api/auth/login")
        .send({ email: "USER@test.com", password: "strong-password" })
    ).status,
    200,
  );
  assert.equal((await request(app).get("/api/events")).status, 401);
  assert.equal(
    (await request(app).get("/api/events").set(auth("invalid"))).status,
    401,
  );
});
test("passwords preserve leading and trailing spaces during login", async () => {
  const credentials = {
    name: "Space User",
    email: "spaces@test.com",
    password: "  correct horse  ",
  };
  assert.equal(
    (await request(app).post("/api/auth/register").send(credentials)).status,
    201,
  );
  assert.equal(
    (await request(app).post("/api/auth/login").send(credentials)).status,
    200,
  );
});
test("only admins can mutate events; codes are unique on create and update", async () => {
  assert.equal(
    (await request(app).post("/api/events").set(auth(user)).send(event()))
      .status,
    403,
  );
  const first = await create();
  assert.equal(
    (await request(app).post("/api/events").set(auth(admin)).send(event()))
      .status,
    409,
  );
  const second = await create({ code: "EV-2" });
  assert.equal(
    (
      await request(app)
        .put(`/api/events/${second.id}`)
        .set(auth(admin))
        .send(event())
    ).status,
    409,
  );
  assert.equal(
    (
      await request(app)
        .put(`/api/events/${first.id}`)
        .set(auth(admin))
        .send(event({ name: "Updated" }))
    ).body.name,
    "Updated",
  );
  assert.equal(
    (await request(app).delete(`/api/events/${first.id}`).set(auth(user)))
      .status,
    403,
  );
  assert.equal(
    (await request(app).delete(`/api/events/${first.id}`).set(auth(admin)))
      .status,
    204,
  );
});
test("search combines name, venue, category, date and price filters and excludes past events", async () => {
  await create();
  await create({ code: "EV-2", category: "sports", ticketPrice: 50 });
  await create({ code: "OLD", dateTime: "2020-01-01T00:00:00Z" });
  assert.equal(
    (await request(app).get("/api/events").set(auth(user))).body.length,
    2,
  );
  const result = await request(app)
    .get("/api/events/search")
    .query({
      name: "music",
      venue: "city",
      category: "concert",
      minPrice: 20,
      maxPrice: 30,
      dateFrom: new Date().toISOString(),
      dateTo: new Date(Date.now() + 172800000).toISOString(),
    })
    .set(auth(user));
  assert.equal(result.body.length, 1);
  assert.equal(
    (await request(app).get("/api/events/search?minPrice=abc").set(auth(user)))
      .status,
    400,
  );
});
test("invalid ticket quantities never change inventory", async () => {
  const e = await create();
  for (const tickets of [0, -1, 1.5, "2", null, 6]) {
    assert.equal(
      (
        await request(app)
          .post(`/api/events/${e.id}/book`)
          .set(auth(user))
          .send({ tickets })
      ).status,
      400,
    );
    assert.equal(
      db.prepare("SELECT seats_available FROM events WHERE id = ?").get(e.id)
        .seats_available,
      5,
    );
  }
});
test("booking snapshots price, records ownership and survives database reopening", async () => {
  const e = await create();
  const result = await request(app)
    .post(`/api/events/${e.id}/book`)
    .set(auth(user))
    .send({ tickets: 2 });
  assert.equal(result.status, 201);
  assert.equal(result.body.totalPrice, 51);
  assert.equal(result.body.status, "confirmed");
  assert.ok(result.body.bookedAt);
  await request(app)
    .put(`/api/events/${e.id}`)
    .set(auth(admin))
    .send(event({ ticketPrice: 99, seatsAvailable: 3 }));
  db.close();
  ({ app, db } = createApp({
    databasePath: join(folder, "test.sqlite"),
    jwtSecret: "test-secret-not-for-production",
  }));
  assert.equal(
    (await request(app).get("/api/bookings/me").set(auth(user))).body[0]
      .totalPrice,
    51,
  );
  assert.equal(
    (await request(app).get("/api/bookings/me").set(auth(other))).body.length,
    0,
  );
});
test("competing requests cannot oversell inventory", async () => {
  const e = await create({ seatsAvailable: 1 });
  const results = await Promise.all(
    [user, other].map((token) =>
      request(app)
        .post(`/api/events/${e.id}/book`)
        .set(auth(token))
        .send({ tickets: 1 }),
    ),
  );
  assert.deepEqual(results.map((r) => r.status).sort(), [201, 400]);
  assert.equal(
    db.prepare("SELECT seats_available FROM events WHERE id = ?").get(e.id)
      .seats_available,
    0,
  );
});
test("only owner can cancel once; cancellation restores seats", async () => {
  const e = await create();
  const booking = (
    await request(app)
      .post(`/api/events/${e.id}/book`)
      .set(auth(user))
      .send({ tickets: 2 })
  ).body;
  assert.equal(
    (
      await request(app)
        .post(`/api/bookings/${booking.id}/cancel`)
        .set(auth(other))
    ).status,
    403,
  );
  assert.equal(
    (
      await request(app)
        .post(`/api/bookings/${booking.id}/cancel`)
        .set(auth(user))
    ).body.status,
    "cancelled",
  );
  assert.equal(
    (
      await request(app)
        .post(`/api/bookings/${booking.id}/cancel`)
        .set(auth(user))
    ).status,
    400,
  );
  assert.equal(
    db.prepare("SELECT seats_available FROM events WHERE id = ?").get(e.id)
      .seats_available,
    5,
  );
});
test("past events cannot be booked or cancelled", async () => {
  const e = await create();
  const booking = (
    await request(app)
      .post(`/api/events/${e.id}/book`)
      .set(auth(user))
      .send({ tickets: 1 })
  ).body;
  db.prepare("UPDATE events SET date_time = ? WHERE id = ?").run(
    "2020-01-01T00:00:00.000Z",
    e.id,
  );
  assert.equal(
    (
      await request(app)
        .post(`/api/events/${e.id}/book`)
        .set(auth(user))
        .send({ tickets: 1 })
    ).status,
    400,
  );
  assert.equal(
    (
      await request(app)
        .post(`/api/bookings/${booking.id}/cancel`)
        .set(auth(user))
    ).status,
    400,
  );
});
test("adding seats requires admin and a positive whole number; booked events cannot be deleted", async () => {
  const e = await create();
  assert.equal(
    (
      await request(app)
        .post(`/api/events/${e.id}/add-seats`)
        .set(auth(user))
        .send({ seats: 2 })
    ).status,
    403,
  );
  assert.equal(
    (
      await request(app)
        .post(`/api/events/${e.id}/add-seats`)
        .set(auth(admin))
        .send({ seats: -2 })
    ).status,
    400,
  );
  assert.equal(
    (
      await request(app)
        .post(`/api/events/${e.id}/add-seats`)
        .set(auth(admin))
        .send({ seats: 2 })
    ).body.seatsAvailable,
    7,
  );
  await request(app)
    .post(`/api/events/${e.id}/book`)
    .set(auth(user))
    .send({ tickets: 1 });
  assert.equal(
    (await request(app).delete(`/api/events/${e.id}`).set(auth(admin))).status,
    409,
  );
  assert.equal(
    (
      await request(app)
        .post("/api/events/missing/book")
        .set(auth(user))
        .send({ tickets: 1 })
    ).status,
    404,
  );
});
