import express, {
  type RequestHandler,
  type ErrorRequestHandler,
} from "express";
import helmet from "helmet";
import mongoose from "mongoose";
import { randomUUID } from "node:crypto";
import { env } from "../config/env.js";
import { isMongoReady } from "../config/db.js";
import { isRedisReady } from "../config/redis.js";
import { User } from "../modules/auth/user.model.js";
import { signAccessToken } from "../modules/auth/accessToken.js";
import { requireAuth, requireRole } from "../shared/middleware/auth.js";
import { rateLimit } from "../shared/middleware/rateLimit.js";
import { Doctor } from "../modules/doctor/doctor.model.js";
import { Slot } from "../modules/doctor/slot.model.js";
import { bookingRouter } from "../modules/booking/booking.router.js";
import { Appointment } from "../modules/booking/appointment.model.js";
import { paymentRouter } from "../modules/payment/payment.router.js";
import { LocalStripeIntent } from "../modules/payment/stripe.adapter.js";
import { applyPaymentSuccess } from "../modules/payment/payment.service.js";
import { Payment } from "../modules/payment/payment.model.js";
import { z } from "zod";

const roster = [
  ["Dr. Farah Noor", "Cardiology", 150000],
  ["Dr. Safwan Ali", "Dermatology", 120000],
  ["Dr. Nila Roy", "General medicine", 90000],
] as const;
const patients = ["Maya Khan", "Ira Hasan", "Adil Rahman"];
const halfHour = 1800000;
export function dayStart() {
  const offset = 6 * 3600000;
  return Math.floor((Date.now() + offset) / 86400000) * 86400000 - offset;
}
async function seed() {
  const people = await User.insertMany(
    Array.from({ length: 6 }, (_, i) => ({
      email: randomUUID() + "@example.test",
      passwordHash: "disabled",
      role: i < 3 ? "patient" : "doctor",
    })),
  );
  const doctors = await Doctor.insertMany(
    roster.map(([name, specialty, consultationFee], i) => ({
      userId: people[i + 3]._id,
      name,
      specialty,
      consultationFee,
      location: { type: "Point", coordinates: [90.4, 23.8] },
    })),
  );
  const base = dayStart() + 86400000;
  const slots = await Slot.insertMany(
    doctors.flatMap((doc, i) =>
      Array.from({ length: 5 }, (_, day) =>
        [18, 20, 23, 28, 30, 33].map((h, j) => {
          const startAt = base + day * 86400000 + (h + (i % 2)) * halfHour;
          return {
            doctorId: doc._id,
            startAt: new Date(startAt),
            endAt: new Date(startAt + halfHour),
            status:
              i === 0 && day === 0 && [0, 3].includes(j)
                ? "booked"
                : "available",
          };
        }),
      ).flat(),
    ),
  );
  const fixtures = slots.filter((s) => s.status === "booked");
  await Appointment.insertMany(
    fixtures.map((slot, i) => ({
      patientId: people[i + 1]._id,
      slotId: slot._id,
      doctorId: slot.doctorId,
      status: "confirmed",
      holdExpiresAt: new Date(),
      idempotencyKey: randomUUID(),
    })),
  );
  return {
    people: people.slice(0, 3).map((p) => p._id.toString()),
    doctors: doctors.map((doc) => ({
      id: doc._id.toString(),
      user: doc.userId.toString(),
      name: doc.name,
      specialty: doc.specialty,
      fee: doc.consultationFee,
    })),
    expires: Date.now() + 3600000,
  };
}
type Workspace = Awaited<ReturnType<typeof seed>>;
const slotTime = z.strictObject({ startAt: z.iso.datetime() });
const outcome = z.strictObject({
  appointmentId: z.string().regex(/^[0-9a-f]{24}$/),
  outcome: z.enum(["approve", "decline"]),
});
const objectId = (s: unknown): s is string =>
  typeof s === "string" && /^[a-f0-9]{24}$/.test(s);

// Only the isolated sandbox entry point mounts these routes.
export function portal() {
  if (
    env.STRIPE_SECRET_KEY ||
    env.NODE_ENV === "production" ||
    mongoose.connection.name !== "medcore_demo" ||
    env.STRIPE_CURRENCY !== "bdt"
  )
    throw Error("Demo requires its own database and local payment provider");
  const app = express();
  const spaces = new Map<string, Workspace>();
  const gc = setInterval(() => {
    for (const [key, space] of spaces)
      if (space.expires <= Date.now()) spaces.delete(key);
  }, 60000);
  gc.unref();
  app.use(helmet());
  app.get("/health", async (_req, res) => {
    const ready = (await isMongoReady()) && (await isRedisReady());
    res.status(ready ? 200 : 503).json({ ready });
  });
  app.use(express.static("apps/web/dist"));
  app.use(
    "/api",
    rateLimit("api"),
    express.json({ limit: "4kb" }),
    (_req, res, next) => {
      res.set("Cache-Control", "no-store");
      next();
    },
  );
  app.post("/api/session", rateLimit("login"), async (_req, res) => {
    if (spaces.size >= 250) {
      res.sendStatus(503);
      return;
    }
    const key = randomUUID();
    spaces.set(key, await seed());
    res.status(201).json({ key });
  });
  const identify: RequestHandler = (req, res, next) => {
    const key = req.get("X-Workspace") || "";
    const space = spaces.get(key);
    if (!space || space.expires <= Date.now()) {
      res.sendStatus(401);
      return;
    }
    const role = req.get("X-Portal");
    const doc = space.doctors.find((d) => d.id === req.get("X-Doctor"));
    if (role !== "patient" && (role !== "doctor" || !doc)) {
      res.sendStatus(403);
      return;
    }
    res.locals.space = space;
    res.locals.doctor = doc;
    // Visitor controls the demo perspective, never the underlying user IDs.
    req.headers.authorization =
      "Bearer " +
      (role === "patient"
        ? signAccessToken(space.people[0], "patient")
        : signAccessToken(doc!.user, "doctor"));
    next();
  };
  app.use("/api", identify, requireAuth);
  app.delete("/api/session", (req, res) => {
    spaces.delete(req.get("X-Workspace")!);
    res.sendStatus(204);
  });
  app.get("/api/dashboard", async (req, res) => {
    const space: Workspace = res.locals.space;
    const doc = req.auth!.role === "doctor" ? res.locals.doctor : undefined;
    const doctorId = doc ? doc.id : { $in: space.doctors.map((d) => d.id) };
    const slots = await Slot.find({ doctorId })
      .sort({ startAt: 1 })
      .select("_id doctorId startAt status")
      .lean();
    const appointments = await Appointment.find({
      doctorId,
      ...(doc ? {} : { patientId: space.people[0] }),
    })
      .sort({ _id: -1 })
      .lean();
    const payments = await Payment.find({
      appointmentId: { $in: appointments.map((a) => a._id) },
    }).lean();
    res.json({
      doctors: space.doctors.map(({ id, name, specialty, fee }) => ({
        id,
        name,
        specialty,
        fee,
      })),
      slots,
      appointments: appointments.map((a) => ({
        id: a._id,
        slotId: a.slotId,
        doctorId: a.doctorId,
        status: a.status,
        expires: a.holdExpiresAt,
        patient:
          patients[space.people.indexOf(String(a.patientId))] ?? "Demo patient",
        payment: payments.find((p) => p.appointmentId.equals(a._id))?.status,
      })),
      name: doc?.name ?? patients[0],
      day: new Date(dayStart() + 21600000).toISOString().slice(0, 10),
    });
  });
  app.post("/api/slots", requireRole("doctor"), async (req, res) => {
    const data = slotTime.safeParse(req.body);
    const start = data.success ? Date.parse(data.data.startAt) : NaN;
    const local = new Date(start + 21600000).getUTCHours();
    if (
      !Number.isFinite(start) ||
      start % halfHour !== 0 ||
      start < Date.now() + 600000 ||
      start > dayStart() + 7 * 86400000 ||
      local < 8 ||
      local >= 19
    ) {
      res.status(400).json({ code: "INVALID_TIME" });
      return;
    }
    try {
      await Slot.create({
        doctorId: res.locals.doctor.id,
        startAt: new Date(start),
        endAt: new Date(start + halfHour),
      });
      res.status(201).json({ created: true });
    } catch (err) {
      if (
        err instanceof mongoose.mongo.MongoServerError &&
        err.code === 11000
      ) {
        res.status(409).json({ code: "DUPLICATE_SLOT" });
        return;
      }
      throw err;
    }
  });
  app.use("/api/bookings", requireRole("patient"));
  app.post("/api/bookings/hold", async (req, res, next) => {
    const space: Workspace = res.locals.space;
    if (
      !objectId(req.body?.slotId) ||
      !(await Slot.exists({
        _id: req.body.slotId,
        doctorId: { $in: space.doctors.map((d) => d.id) },
        startAt: { $gt: new Date(Date.now() + 600000) },
      }))
    ) {
      res.status(404).json({ code: "UNAVAILABLE" });
      return;
    }
    next();
  });
  app.use("/api/bookings", bookingRouter);
  app.use("/api/payments", requireRole("patient"), paymentRouter);
  app.post("/api/payments/simulate", async (req, res) => {
    const parsed = outcome.safeParse(req.body);
    if (!parsed.success) {
      res.sendStatus(400);
      return;
    }
    const { appointmentId, outcome: decision } = parsed.data;
    const result = await mongoose.connection
      .transaction(async (session) => {
        const appt = await Appointment.findOne({
          _id: appointmentId,
          patientId: req.auth!.sub,
        }).session(session);
        if (
          !appt?.paymentIntentId ||
          appt.status !== "pending_payment" ||
          appt.holdExpiresAt.getTime() <= Date.now()
        )
          return "unavailable";
        const intent = await LocalStripeIntent.findById(appt.paymentIntentId)
          .session(session)
          .orFail();
        if (decision === "decline") {
          await Payment.updateOne(
            { appointmentId, status: "pending" },
            { $set: { status: "failed" } },
            { session },
          );
          return "declined";
        }
        intent.status = "succeeded";
        await intent.save({ session });
        const late = await applyPaymentSuccess(
          {
            id: intent._id,
            amountReceived: intent.amount,
            currency: intent.currency,
          },
          session,
        );
        if (late) throw new Error("HOLD_EXPIRED");
        return "confirmed";
      })
      .catch((e: unknown) => {
        if (e instanceof Error && e.message === "HOLD_EXPIRED")
          return "unavailable";
        throw e;
      });
    res.status(result === "unavailable" ? 409 : 200).json({ result });
  });
  const error: ErrorRequestHandler = (err, _req, res, _next) => {
    console.error(
      "Demo request failed",
      err instanceof Error ? err.name : "error",
    );
    res
      .status(err?.status === 400 ? 400 : 500)
      .json({ code: "REQUEST_FAILED" });
  };
  app.use(error);
  return app;
}
