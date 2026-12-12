import { randomUUID } from "node:crypto";
import { openDatabase } from "./database.js";
import { hashPassword } from "./app.js";
const password = process.env.ADMIN_PASSWORD;
if (!password || password.length < 8 || password.length > 128)
  throw new Error("Set ADMIN_PASSWORD (8-128 characters) before seeding.");
const db = openDatabase(process.env.DATABASE_PATH || "data/tickets.sqlite");
const email = (process.env.ADMIN_EMAIL || "admin@example.com")
  .trim()
  .toLowerCase();
db.prepare(
  "INSERT INTO users (id,name,email,password_hash,role) VALUES (?,?,?,?,'admin') ON CONFLICT(email) DO UPDATE SET role='admin', password_hash=excluded.password_hash",
).run(randomUUID(), "Event curator", email, hashPassword(password));
const events = [
  [
    "AFTER-HOURS",
    "After Hours Jazz Club",
    "The Piano Room, Kolkata",
    "concert",
    799,
    48,
  ],
  [
    "DESIGN-26",
    "Designing What’s Next",
    "Science City, Kolkata",
    "conference",
    1499,
    120,
  ],
  [
    "CENTER-STAGE",
    "A Night at the Theatre",
    "Academy of Fine Arts",
    "theatre",
    599,
    32,
  ],
  ["CITY-RUN", "The Sunday City Run", "Eco Park, Kolkata", "sports", 299, 200],
  [
    "INDIE-NIGHT",
    "Indie Under the Stars",
    "Riverfront Arena",
    "concert",
    999,
    0,
  ],
  [
    "BUILD-TOGETHER",
    "Build Something Great",
    "Biswa Bangla Convention Centre",
    "conference",
    499,
    75,
  ],
];
for (const [i, e] of events.entries()) {
  const [code, name, venue, category, price, seats] = e;
  const day = new Date();
  day.setDate(day.getDate() + 7 + i * 3);
  day.setHours(18, 30, 0, 0);
  db.prepare("INSERT OR IGNORE INTO events VALUES (?,?,?,?,?,?,?,?)").run(
    randomUUID(),
    code,
    name,
    venue,
    category,
    day.toISOString(),
    price * 100,
    seats,
  );
}
db.close();
console.log(`Seeded events and admin ${email}.`);
