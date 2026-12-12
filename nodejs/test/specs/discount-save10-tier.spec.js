// Ticket 2 — Discount rule booking.
// PRD footnote 1: SAVE10 = 10% off Standard-tier seats only; VIP seats are NOT discounted.
// Codes are matched case-insensitively and evaluated per seat.
//
// Flow: guest -> event -> pick 1 Standard + 1 VIP seat -> enter "save10" (lowercase,
// also proves case-insensitivity) -> Apply -> Payment -> assert
//   discount == 10% of the Standard seat price only, total == subtotal - discount
// -> Pay -> Confirmation.

const EVENT_RESOURCE_ID = "event-card-evt-01"; // "Neon Skyline" — has VIP row A
const CODE = "save10";

const byResourceId = (id) => `android=new UiSelector().resourceId("${id}")`;
const money = (txt) => Number(String(txt).replace(/[^0-9.]/g, ""));
const round2 = (n) => Math.round(n * 100) / 100;

async function tapId(id, timeout = 15000) {
  const el = await $(byResourceId(id));
  await el.waitForDisplayed({ timeout });
  await el.click();
  return el;
}

describe("Discount rule: SAVE10 applies to Standard seats only", () => {
  it("discounts the Standard seat by 10% and leaves the VIP seat at full price", async () => {
    // Guest entry (accessibility id is the stable locator per the starter scripts)
    const guest = await $("~Continue as Guest");
    await guest.waitForDisplayed({ timeout: 20000 });
    await guest.click();

    await (await $(byResourceId("event-list-screen"))).waitForExist({ timeout: 20000 });
    const card = await $(
      `android=new UiScrollable(new UiSelector().resourceId("event-list").scrollable(true))` +
        `.scrollIntoView(new UiSelector().resourceId("${EVENT_RESOURCE_ID}"))`
    );
    await card.waitForExist({ timeout: 20000 });
    await card.click();

    await tapId("select-seat-button");
    await (await $(byResourceId("seat-selection-screen"))).waitForExist({ timeout: 20000 });

    // Discover seats and their tier from the accessibility label (e.g. "A1, vip, available, $120")
    const seats = await $$(`android=new UiSelector().resourceIdMatches("seat-[A-Z]+[0-9]+")`);
    let standard = null;
    let vip = null;
    for (const s of seats) {
      const id = await s.getAttribute("resource-id");
      const desc = ((await s.getAttribute("content-desc")) || "").toLowerCase();
      if (!desc.includes("available") || desc.includes("unavailable")) continue;
      if (!vip && desc.includes("vip")) vip = { el: s, id, desc };
      else if (!standard && desc.includes("standard")) standard = { el: s, id, desc };
      if (standard && vip) break;
    }
    console.log(`[T2] standard seat: ${standard && standard.id} (${standard && standard.desc})`);
    console.log(`[T2] vip seat:      ${vip && vip.id} (${vip && vip.desc})`);
    expect(standard).not.toBeNull();
    expect(vip).not.toBeNull();
    await standard.el.click();
    await vip.el.click();

    await tapId("seat-selection-continue-button");

    // Discount screen: enter code in lowercase to also cover case-insensitive matching
    const input = await $(byResourceId("discount-input"));
    await input.waitForDisplayed({ timeout: 15000 });
    await input.setValue(CODE);
    try { await driver.hideKeyboard(); } catch (_) {}
    await tapId("discount-apply-button");

    const applied = await $(byResourceId("discount-applied-label"));
    await applied.waitForDisplayed({ timeout: 10000 });
    console.log(`[T2] discount label: ${await applied.getText()}`);
    expect(await (await $(byResourceId("discount-error"))).isExisting()).toBe(false);

    await tapId("discount-continue-button");
    await (await $(byResourceId("payment-screen"))).waitForExist({ timeout: 20000 });

    // Per-seat line prices
    // Payment line ids use the bare seat label (e.g. "payment-line-price-C1"), not the "seat-" prefixed id
    const seatLabel = (seat) => seat.id.replace(/^seat-/, "");
    const stdLine = money(await (await $(byResourceId(`payment-line-price-${seatLabel(standard)}`))).getText());
    const vipLine = money(await (await $(byResourceId(`payment-line-price-${seatLabel(vip)}`))).getText());
    const subtotal = money(await (await $(byResourceId("payment-subtotal"))).getText());
    const discount = money(await (await $(byResourceId("payment-discount-amount"))).getText());
    const total = money(await (await $(byResourceId("payment-total"))).getText());
    console.log(`[T2] std=${stdLine} vip=${vipLine} subtotal=${subtotal} discount=${discount} total=${total}`);

    expect(vipLine).toBeGreaterThan(stdLine); // PRD: VIP priced higher than Standard
    expect(subtotal).toBe(round2(stdLine + vipLine));
    // Core rule: 10% of the Standard seat only — VIP must not be discounted
    expect(discount).toBe(round2(stdLine * 0.1));
    expect(total).toBe(round2(subtotal - discount));

    await tapId("payment-pay-button");
    const confirmation = await $(byResourceId("confirmation-screen"));
    await confirmation.waitForDisplayed({ timeout: 30000 });
    console.log(`[T2] confirmation price: ${await (await $(byResourceId("confirmation-price"))).getText()}`);
  });
});
