const request = require("supertest");
const app = require("../app");

describe("health endpoint", () => {
  it("reports the API as available", async () => {
    const response = await request(app).get("/api/health");

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ success: true, data: { status: "ok" } });
  });
});
