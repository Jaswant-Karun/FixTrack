const request = require("supertest");
const app = require("../app");

describe("health endpoint", () => {
  it("reports API and database connection status without exposing secrets", async () => {
    const response = await request(app).get("/api/health");

    expect(response.status).toBe(200);
    expect(response.body.success).toBe(true);
    expect(response.body.data).toMatchObject({
      status: "ok",
      database: expect.stringMatching(/^(disconnected|connected|connecting|disconnecting)$/),
      uptimeSeconds: expect.any(Number),
    });
    expect(JSON.stringify(response.body)).not.toMatch(/mongodb|JWT_SECRET/i);
  });

  it("returns JSON 404 for unknown routes", async () => {
    const response = await request(app).get("/api/does-not-exist");

    expect(response.status).toBe(404);
    expect(response.body).toEqual({
      success: false,
      error: { message: "Route not found: GET /api/does-not-exist" },
    });
  });
});
