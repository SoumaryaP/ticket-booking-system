import { test, expect } from "@playwright/test";
import { mkdirSync } from "node:fs";

test("registration, filters, booking, cancellation, and mobile layout", async ({
  page,
}) => {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.setViewportSize({ width: 1440, height: 1050 });
  await page.goto("/");
  await page.getByRole("button", { name: "Create an account" }).click();
  await page.getByLabel("Your name").fill("Alex Morgan");
  await page.getByLabel("Email address").fill("alex@example.com");
  await page
    .getByLabel("Password", { exact: true })
    .fill("browser-test-password");
  await page.getByRole("button", { name: "Create account →" }).click();
  await expect(
    page.getByRole("heading", { name: "Coming up next." }),
  ).toBeVisible();
  await expect(page.locator(".event-card")).toHaveCount(6);
  mkdirSync("docs/screenshots", { recursive: true });
  await page.screenshot({
    path: "docs/screenshots/discover-desktop.png",
    fullPage: true,
  });
  await expect(
    page.getByRole("button", { name: "Sold out", exact: true }),
  ).toBeDisabled();
  await page.getByRole("button", { name: "♫ Concerts" }).click();
  await expect(page.locator(".event-card")).toHaveCount(2);
  await page.getByRole("button", { name: "✳ All experiences" }).click();
  await expect(page.locator(".event-card")).toHaveCount(6);
  await page.getByLabel("Search events by name").fill("After Hours");
  await page.getByRole("button", { name: "Search ↗" }).click();
  await expect(page.locator(".event-card")).toHaveCount(1);
  await page.getByRole("button", { name: "Book tickets ↗" }).click();
  await page.getByLabel("Number of tickets").fill("2");
  await page.getByRole("button", { name: "Confirm booking →" }).click();
  await expect(page.getByRole("status")).toContainText("You’re going!");
  await page.getByRole("button", { name: /My bookings/ }).click();
  await expect(page.locator(".booking")).toHaveCount(1);
  await expect(page.locator(".booking")).toContainText("2 tickets");
  await page.screenshot({
    path: "docs/screenshots/my-bookings.png",
    fullPage: true,
  });
  await page
    .getByRole("button", { name: "Cancel booking", exact: true })
    .click();
  await page.getByRole("button", { name: "Confirm", exact: true }).click();
  await expect(page.locator(".status")).toHaveText("cancelled");
  await page.getByRole("button", { name: "Discover", exact: true }).click();
  await page.getByLabel("Search events by name").fill("");
  await page.getByRole("button", { name: "Search ↗" }).click();
  await expect(page.locator(".event-card")).toHaveCount(6);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({
    path: "docs/screenshots/discover-mobile.png",
    fullPage: true,
  });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "Coming up next." }),
  ).toBeVisible();
  expect(errors).toEqual([]);
});

test("admin can create, update, add seats, and delete an event", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByLabel("Email address").fill("admin@example.com");
  await page
    .getByLabel("Password", { exact: true })
    .fill("browser-admin-password");
  await page.getByRole("button", { name: "Sign in →" }).click();
  await page
    .getByRole("button", { name: "Manage events", exact: true })
    .click();
  await page.getByRole("button", { name: "+ Add event" }).click();
  await page.getByLabel("Event code").fill("BROWSER-EVENT");
  await page.getByLabel("Event name").fill("Browser Workshop");
  await page.getByLabel("Venue", { exact: true }).fill("Test Hall");
  const date = new Date(Date.now() + 864000000).toISOString().slice(0, 16);
  await page.getByLabel("Date and time").fill(date);
  await page.getByLabel("Ticket price (INR)").fill("120");
  await page.getByLabel("Available seats").fill("10");
  await page.getByRole("button", { name: "Save event →" }).click();
  let row = page.locator(".admin-row").filter({ hasText: "BROWSER-EVENT" });
  await expect(row).toContainText("10 available seats");
  await row.getByRole("button", { name: "Edit", exact: true }).click();
  await page.getByLabel("Event name").fill("Updated Workshop");
  await page.getByRole("button", { name: "Save event →" }).click();
  await expect(row).toContainText("Updated Workshop");
  await row.getByRole("button", { name: "Add seats", exact: true }).click();
  await page.getByLabel("Seats to add").fill("5");
  await page.getByRole("button", { name: "Add seats →" }).click();
  await expect(row).toContainText("15 available seats");
  await page.setViewportSize({ width: 1440, height: 1050 });
  await page.screenshot({ path: "docs/screenshots/admin.png", fullPage: true });
  await row.getByRole("button", { name: "Delete", exact: true }).click();
  await page.getByRole("button", { name: "Confirm", exact: true }).click();
  await expect(row).toHaveCount(0);
});
