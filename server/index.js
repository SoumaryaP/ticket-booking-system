import { createApp } from "./app.js";
const { app, db } = createApp({
  databasePath: process.env.DATABASE_PATH || "data/tickets.sqlite",
  jwtSecret: process.env.JWT_SECRET,
});
const port = Number(process.env.PORT || 3100);
const server = app.listen(port, "127.0.0.1", (error) => {
  // Express passes listen errors to this callback as well as successful startup.
  if (error) {
    console.error(
      `Unable to start on port ${port}: ${error.code} — ${error.message}`,
    );
    if (error.code === "EACCES" || error.code === "EADDRINUSE") {
      console.error(
        "Choose an available PORT in .env and run npm start again.",
      );
    }
    db.close();
    process.exitCode = 1;
    return;
  }
  console.log(`Ticket booking: http://localhost:${server.address().port}`);
});
for (const signal of ["SIGINT", "SIGTERM"])
  process.on(signal, () =>
    server.close(() => {
      db.close();
      process.exit(0);
    }),
  );
