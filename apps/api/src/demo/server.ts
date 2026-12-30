import mongoose from "mongoose";
import { setTimeout as wait } from "node:timers/promises";
import { env } from "../config/env.js";
import { connectMongo } from "../config/db.js";
import { connectRedis } from "../config/redis.js";
import { expireHolds } from "../modules/booking/expireHolds.js";
import { portal } from "./portal.js";

if (
  env.MONGO_URI !==
    "mongodb://127.0.0.1:27017/medcore_demo?replicaSet=rs0&directConnection=true" ||
  env.REDIS_URL !== "redis://127.0.0.1:6379" ||
  env.STRIPE_SECRET_KEY ||
  env.NODE_ENV !== "development"
)
  throw Error("Sandbox must use the disposable local services");
const direct = new mongoose.mongo.MongoClient(
  "mongodb://127.0.0.1:27017/?directConnection=true",
  { serverSelectionTimeoutMS: 30000 },
);
await direct.connect();
const admin = direct.db("admin");
try {
  await admin.command({
    replSetInitiate: {
      _id: "rs0",
      members: [{ _id: 0, host: "127.0.0.1:27017" }],
    },
  });
} catch (e) {
  if (!(e instanceof mongoose.mongo.MongoServerError && e.code === 23)) throw e;
}
const deadline = Date.now() + 45000;
while (!(await admin.command({ hello: 1 })).isWritablePrimary) {
  if (Date.now() > deadline) throw Error("Replica set startup timed out");
  await wait(300);
}
await direct.close();
await connectMongo();
await connectRedis();
setInterval(
  () => expireHolds().catch(() => console.error("Expiry check failed")),
  10000,
).unref();
portal().listen(env.PORT, "0.0.0.0", () => console.log("MedCore demo ready"));
