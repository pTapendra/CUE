import request from "supertest";
import { describe, expect, it } from "vitest";
import { setup } from "./helpers.js";

describe("GET /health", () => {
  it("answers without a device token and names the service, so the app can tell Cue from anything else on the port", async () => {
    const { app } = setup();
    const res = await request(app).get("/health").expect(200);
    expect(res.body).toEqual({ ok: true, service: "cue" });
  });
});
