const assert = require("node:assert/strict");
const { createHmac } = require("node:crypto");
const { afterEach, test } = require("node:test");
const { PrismaPg } = require("@prisma/adapter-pg");
const {
  EventStatus,
  PaymentPurpose,
  PaymentStatus,
  PrismaClient,
  SubscriptionStatus,
  TicketStatus,
} = require("@prisma/client");
const { PaymentsService } = require("../dist/src/payments/payments.service.js");
const { JobQueueService } = require("../dist/src/jobs/job-queue.service.js");
const { JobHandlerService } = require("../dist/src/jobs/job-handler.service.js");
const { AdmissionsService } = require("../dist/src/admissions/admissions.service.js");

const connectionString = process.env.TEST_DATABASE_URL;
const originalFetch = global.fetch;

afterEach(() => {
  global.fetch = originalFetch;
});

function createClient() {
  return new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
}

function config(secret = "paystack-test-secret") {
  return {
    get(key) {
      if (key === "EVENT_TICKET_RESERVATION_MINUTES") return "15";
      return undefined;
    },
    getOrThrow(key) {
      if (key === "PAYSTACK_SECRET_KEY") return secret;
      if (key === "WEB_APP_URL") return "http://localhost:3000";
      throw new Error(`Unexpected configuration key: ${key}`);
    },
  };
}

function mockSuccessfulPaystack(amountByReference) {
  global.fetch = async (url) => {
    const reference = decodeURIComponent(String(url).split("/").at(-1));
    const amount = amountByReference.get(reference);
    assert.ok(amount, `Unexpected Paystack reference ${reference}`);
    return {
      ok: true,
      json: async () => ({
        status: true,
        message: "Verification successful",
        data: { reference, status: "success", amount, currency: "NGN" },
      }),
    };
  };
}

test("two buyers competing for the final event ticket cannot oversell", { skip: !connectionString }, async () => {
  const prisma = createClient();
  const competingPrisma = createClient();
  const unique = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  const users = await Promise.all(
    ["first", "second"].map((label) =>
      prisma.user.create({
        data: {
          email: `${label}-capacity-${unique}@example.com`,
          displayName: `${label} capacity`,
          passwordHash: "unused",
          subscriptionStatus: SubscriptionStatus.ACTIVE,
          subscriptionEndsAt: new Date(Date.now() + 86_400_000),
        },
      }),
    ),
  );
  const event = await prisma.event.create({
    data: {
      title: `Capacity race ${unique}`,
      slug: `capacity-race-${unique}`,
      category: "Community",
      venue: "Test venue",
      city: "Lagos",
      startsAt: new Date(Date.now() + 86_400_000),
      status: EventStatus.PUBLISHED,
      ticketTypes: { create: { name: "Regular", priceKobo: 2_500, capacity: 1, maxTicketsPerUser: 1 } },
    },
    include: { ticketTypes: true },
  });
  const firstService = new PaymentsService(prisma, config());
  const secondService = new PaymentsService(competingPrisma, config());

  try {
    const attempts = await Promise.allSettled([
      firstService.reserveEventTicketsForPayment(users[0].id, event.id, { quantity: 1 }, { allowFreeTickets: false }),
      secondService.reserveEventTicketsForPayment(users[1].id, event.id, { quantity: 1 }, { allowFreeTickets: false }),
    ]);
    const activeTickets = await prisma.ticket.count({
      where: { ticketTypeId: event.ticketTypes[0].id, status: TicketStatus.RESERVED },
    });

    assert.equal(attempts.filter((attempt) => attempt.status === "fulfilled").length, 1);
    assert.equal(attempts.filter((attempt) => attempt.status === "rejected").length, 1);
    assert.equal(activeTickets, 1);
  } finally {
    await prisma.event.delete({ where: { id: event.id } });
    await prisma.user.deleteMany({ where: { id: { in: users.map((user) => user.id) } } });
    await Promise.all([prisma.$disconnect(), competingPrisma.$disconnect()]);
  }
});

test("pending verification preserves reservations, then callback, webhook, and reconciliation settle once", { skip: !connectionString }, async () => {
  const prisma = createClient();
  const competingPrisma = createClient();
  const unique = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  const secret = "paystack-event-concurrency-secret";
  const user = await prisma.user.create({
    data: {
      email: `event-race-${unique}@example.com`,
      displayName: "Event Race",
      passwordHash: "unused",
      subscriptionStatus: SubscriptionStatus.ACTIVE,
      subscriptionEndsAt: new Date(Date.now() + 86_400_000),
    },
  });
  const event = await prisma.event.create({
    data: {
      title: `Paid event race ${unique}`,
      slug: `paid-event-race-${unique}`,
      category: "Community",
      venue: "Test venue",
      city: "Lagos",
      startsAt: new Date(Date.now() + 86_400_000),
      status: EventStatus.PUBLISHED,
      ticketTypes: { create: { name: "Regular", priceKobo: 2_500, capacity: 1, maxTicketsPerUser: 1 } },
    },
    include: { ticketTypes: true },
  });
  const ticketType = event.ticketTypes[0];
  const ticket = await prisma.ticket.create({
    data: {
      eventId: event.id,
      userId: user.id,
      ticketTypeId: ticketType.id,
      code: `RACE-${unique}`,
      status: TicketStatus.RESERVED,
      reservedUntil: new Date(Date.now() + 900_000),
    },
  });
  const reference = `STZTIX-${unique}`;
  const payment = await prisma.payment.create({
    data: {
      userId: user.id,
      purpose: PaymentPurpose.EVENT_TICKET,
      amountKobo: ticketType.priceKobo,
      providerReference: reference,
      providerMetadata: {
        eventId: event.id,
        ticketId: ticket.id,
        ticketIds: [ticket.id],
        ticketTypeId: ticketType.id,
        quantity: 1,
        ticketAmountKobo: ticketType.priceKobo,
      },
    },
  });
  const callbackService = new PaymentsService(prisma, config(secret));
  const webhookService = new PaymentsService(competingPrisma, config(secret));
  const queue = new JobQueueService(prisma);
  const reconcile = new JobHandlerService(prisma, webhookService, {}, {}, queue, {});
  const reconcileJob = { key: `payment-reconcile:${payment.id}`, type: "PAYMENT_RECONCILIATION", payload: { paymentId: payment.id } };
  const rawBody = Buffer.from(JSON.stringify({ event: "charge.success", data: { reference } }));
  const signature = createHmac("sha512", secret).update(rawBody).digest("hex");

  try {
    global.fetch = async () => ({ ok: true, json: async () => ({ status: true,
      data: { reference, status: "pending", amount: payment.amountKobo, currency: "NGN" } }) });
    const pending = await callbackService.verifyEventTicketPayment(user.id, reference);
    assert.equal(pending.status, PaymentStatus.PENDING);
    assert.equal((await prisma.ticket.findUniqueOrThrow({ where: { id: ticket.id } })).status, TicketStatus.RESERVED);
    await assert.rejects(reconcile.handle(reconcileJob), { code: "PAYMENT_STILL_PENDING" });
    await prisma.payment.update({ where: { id: payment.id }, data: { createdAt: new Date(Date.now() - 120000) } });
    await queue.scanPayments(); await queue.scanPayments();
    assert.equal(await prisma.backgroundJob.count({ where: { key: reconcileJob.key } }), 1);
    mockSuccessfulPaystack(new Map([[reference, payment.amountKobo]]));
    const results = await Promise.all([
      callbackService.verifyEventTicketPayment(user.id, reference),
      webhookService.handlePaystackWebhook(signature, rawBody, JSON.parse(rawBody.toString("utf8"))),
      reconcile.handle(reconcileJob),
    ]);
    const [storedPayment, storedTicket, storedTicketType] = await Promise.all([
      prisma.payment.findUniqueOrThrow({ where: { id: payment.id } }),
      prisma.ticket.findUniqueOrThrow({ where: { id: ticket.id } }),
      prisma.ticketType.findUniqueOrThrow({ where: { id: ticketType.id } }),
    ]);

    assert.equal(results[0].status, PaymentStatus.SUCCESS);
    assert.deepEqual(results[1], { received: true });
    assert.equal(storedPayment.status, PaymentStatus.SUCCESS);
    assert.equal(storedTicket.status, TicketStatus.PAID);
    assert.equal(storedTicketType.soldCount, 1);
    assert.equal(await prisma.backgroundJob.count({ where: { key: `ticket-email:payment:${payment.id}` } }), 1);
    // A verification begun before settlement may finish with a stale failure.
    assert.equal(await callbackService.recordNonSuccessPayment(reference, { status: "failed" }, undefined, [ticket.id]), PaymentStatus.SUCCESS);
    assert.equal((await prisma.ticket.findUniqueOrThrow({ where: { id: ticket.id } })).status, TicketStatus.PAID);
  } finally {
    await prisma.event.delete({ where: { id: event.id } });
    await prisma.user.delete({ where: { id: user.id } });
    await Promise.all([prisma.$disconnect(), competingPrisma.$disconnect()]);
  }
});

test("ticket check-in is concurrency-safe and idempotent", { skip: !connectionString }, async () => {
  const prisma = createClient();
  const competingPrisma = createClient();
  const unique = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  const user = await prisma.user.create({
    data: { email: `check-in-${unique}@example.com`, displayName: "Check In", passwordHash: "unused", role: "ADMIN" },
  });
  const event = await prisma.event.create({
    data: {
      title: `Check-in event ${unique}`,
      slug: `check-in-event-${unique}`,
      category: "Community",
      venue: "Test venue",
      city: "Lagos",
      startsAt: new Date(Date.now() + 3_600_000),
      status: EventStatus.PUBLISHED,
      ticketTypes: { create: { name: "Regular", priceKobo: 0, capacity: 10, maxTicketsPerUser: 1 } },
    },
    include: { ticketTypes: true },
  });
  const code = `CHECKIN-${unique}`.toUpperCase();
  const ticket = await prisma.ticket.create({
    data: {
      eventId: event.id,
      userId: user.id,
      ticketTypeId: event.ticketTypes[0].id,
      code,
      status: TicketStatus.CONFIRMED,
    },
  });
  const firstService = new AdmissionsService(prisma);
  const secondService = new AdmissionsService(competingPrisma);

  try {
    const results = await Promise.all([
      firstService.checkInTicket(user.id, event.id, code.toLowerCase()),
      secondService.checkInTicket(user.id, event.id, code),
    ]);
    const storedTicket = await prisma.ticket.findUniqueOrThrow({ where: { id: ticket.id } });

    assert.deepEqual(results.map((result) => result.alreadyCheckedIn).sort(), [false, true]);
    assert.equal(storedTicket.status, TicketStatus.CHECKED_IN);
    assert.ok(storedTicket.checkedInAt instanceof Date);
    assert.ok(results.every((result) => result.ticket.checkedInAt.getTime() === storedTicket.checkedInAt.getTime()));
  } finally {
    await prisma.event.delete({ where: { id: event.id } });
    await prisma.user.delete({ where: { id: user.id } });
    await Promise.all([prisma.$disconnect(), competingPrisma.$disconnect()]);
  }
});

test("an expired buyer can settle an old checkout and then pay ticket price plus service charge", { skip: !connectionString }, async () => {
  const prisma = createClient();
  const service = new PaymentsService(prisma, config());
  const unique = require("node:crypto").randomUUID();
  const user = await prisma.user.create({ data: {
    email: unique + "@example.invalid", displayName: "Returning buyer", passwordHash: "unused",
    subscriptionStatus: "ACTIVE", subscriptionEndsAt: new Date(0),
  } });
  const event = await prisma.event.create({ data: {
    title: "Existing event", slug: unique, category: "Music", venue: "Test venue", city: "Lagos",
    startsAt: new Date(Date.now() + 86400000), status: "PUBLISHED",
    ticketTypes: { create: [{ name: "Regular", priceKobo: 1500000, capacity: 5, maxTicketsPerUser: 4 },
      { name: "VIP", priceKobo: 0, capacity: 3, maxTicketsPerUser: 2 }] },
  }, include: { ticketTypes: true } });
  const paid = event.ticketTypes.find((tier) => tier.name === "Regular");
  const free = event.ticketTypes.find((tier) => tier.name === "VIP");
  const oldReference = "CCLJOIN-" + unique;
  const jobKeys = [];
  try {
    const reserved = await service.reserveEventTicketsForPayment(user.id, event.id, { ticketTypeId: paid.id }, { allowFreeTickets: false });
    const amount = paid.priceKobo + 100000;
    const legacy = await prisma.payment.create({ data: {
      userId: user.id, purpose: "MEMBERSHIP_EVENT_TICKET", providerReference: oldReference, amountKobo: amount,
      providerMetadata: { eventId: event.id, ticketAmountKobo: paid.priceKobo, membershipAmountKobo: 100000, ticketIds: reserved.ticketIds },
    } });
    jobKeys.push("ticket-email:payment:" + legacy.id);
    let providerStatus = "processing";
    service.callPaystack = async (path) => {
      assert.equal(path, "/transaction/verify/" + oldReference);
      return { status: true, data: { status: providerStatus, amount, currency: "NGN" } };
    };
    const buy = () => service.initializeEventTicketCheckout(user.id, event.id, { ticketTypeId: paid.id, quantity: 2 });
    await assert.rejects(buy, /in progress/);
    providerStatus = "success";
    await assert.rejects(buy, /previous payment was received/i);
    const settled = await service.verifyEventTicketCheckoutPayment(user.id, oldReference);
    assert.equal(settled.ticket.code, reserved.primaryTicket.code);
    assert.equal(settled.subscriptionEndsAt.getTime(), (await prisma.user.findUniqueOrThrow({ where: { id: user.id } })).subscriptionEndsAt.getTime());
    assert.ok(settled.subscriptionEndsAt.getTime() < Date.now() + 31 * 86400000);
    assert.equal(await prisma.backgroundJob.count({ where: { key: jobKeys[0] } }), 1);

    // Model the same buyer returning after the paid period has ended.
    await prisma.user.update({ where: { id: user.id }, data: { subscriptionEndsAt: new Date(0) } });
    service.callPaystack = async (path, options) => {
      assert.equal(path, "/transaction/initialize");
      const payload = JSON.parse(options.body);
      assert.equal(payload.amount, 3_120_000);
      assert.equal(payload.metadata.serviceChargeKobo, 120_000);
      assert.equal(payload.metadata.purpose, "EVENT_TICKET");
      return { status: true, data: { authorization_url: "https://example.invalid/pay", access_code: "fixture" } };
    };
    const checkout = await buy();
    assert.equal(checkout.membershipAmountKobo, 0);
    assert.equal(checkout.ticketAmountKobo, 3_000_000);
    assert.equal(checkout.serviceChargeKobo, 120_000);
    assert.equal(checkout.totalAmountKobo, 3_120_000);
    const payment = await prisma.payment.findUniqueOrThrow({ where: { providerReference: checkout.reference } });
    assert.equal(payment.purpose, "EVENT_TICKET");
    assert.equal(payment.amountKobo, checkout.totalAmountKobo);
    assert.equal(payment.providerMetadata.serviceChargeKobo, checkout.serviceChargeKobo);
    const freeCheckout = await service.initializeEventTicketCheckout(user.id, event.id, { ticketTypeId: free.id, quantity: 2 });
    jobKeys.push("ticket-email:free:" + freeCheckout.ticketId);
    assert.equal(freeCheckout.totalAmountKobo, 0);
    assert.equal(freeCheckout.serviceChargeKobo, 0);
    assert.equal(freeCheckout.tickets.length, 2);
    assert.ok(freeCheckout.tickets.every((ticket) => ticket.status === "PAID"));
    assert.equal(await prisma.backgroundJob.count({ where: { key: jobKeys[1] } }), 1);
    assert.equal((await prisma.user.findUniqueOrThrow({ where: { id: user.id } })).subscriptionEndsAt.getTime(), 0);
    assert.equal((await prisma.ticket.findUniqueOrThrow({ where: { id: settled.ticket.id } })).code, settled.ticket.code);
  } finally {
    await prisma.backgroundJob.deleteMany({ where: { key: { in: jobKeys } } });
    await prisma.payment.deleteMany({ where: { userId: user.id } });
    await prisma.event.delete({ where: { id: event.id } });
    await prisma.user.delete({ where: { id: user.id } });
    await prisma.$disconnect();
  }
});
