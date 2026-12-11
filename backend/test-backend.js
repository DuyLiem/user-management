const assert = require("node:assert/strict");
const { randomBytes } = require("node:crypto");

const BASE_URL = "http://localhost:3001/api/users";
const token = randomBytes(6).toString("hex");
const ids = new Set();

let passed = 0;
let failed = 0;
let userId;

const sample = (suffix, extra = {}) => ({
    name: `Test User ${token}`,
    age: 21,
    email: `${suffix}.${token}@example.com`,
    address: `Test Ha Noi ${token}`,
    ...extra
});

async function request(method, path = "", body) {
    const response = await fetch(BASE_URL + path, {
        method,
        headers: {
            "Content-Type": "application/json"
        },
        body: body === undefined
            ? undefined
            : JSON.stringify(body),
        signal: AbortSignal.timeout(15000)
    });

    const data = await response.json();

    if (method === "POST" && response.ok && data.data?._id) {
        ids.add(data.data._id);
    }

    return {
        status: response.status,
        data
    };
}

async function expect(method, path, body, status) {
    const result = await request(method, path, body);

    assert.equal(
        result.status,
        status,
        `Expected ${status}, received ${result.status}`
    );

    if (status >= 400) {
        assert.equal(typeof result.data.error, "string");
    }

    return result.data;
}

const get = (path = "") =>
    expect("GET", path, undefined, 200);

const post = (body, status = 201) =>
    expect("POST", "", body, status);

const put = (id, body, status = 200) =>
    expect("PUT", "/" + id, body, status);

const del = (id, status = 200) =>
    expect("DELETE", "/" + id, undefined, status);

const search = (keyword) =>
    get("?search=" + encodeURIComponent(keyword) + "&limit=100");

async function test(name, callback) {
    try {
        await callback();
        passed++;
        console.log("PASS - " + name);
    } catch (error) {
        failed++;
        console.log("FAIL - " + name);
        console.log("       " + error.message);
    }
}

function checkList(result) {
    assert.ok(Array.isArray(result.data));
    assert.ok(result.data.length <= result.limit);
    assert.equal(
        result.totalPages,
        Math.ceil(result.total / result.limit)
    );
}

async function runTests() {
    try {
        // Tao du lieu rieng cho kiem thu
        const fixture = sample("primary");
        const created = await post(fixture);
        userId = created.data._id;

        for (let i = 0; i < 3; i++) {
            await post(sample("seed" + i));
        }

        console.log("\n===== TEST GET =====");

        await test("TC01 - GET default", async () => {
            const r = await get();
            checkList(r);
            assert.equal(r.page, 1);
            assert.equal(r.limit, 5);
        });

        await test("TC02 - Pagination", async () => {
            const a = await get(
                `?page=1&limit=3&search=${token}`
            );
            const b = await get(
                `?page=2&limit=3&search=${token}`
            );

            checkList(a);
            checkList(b);
            assert.equal(a.total, 4);
            assert.equal(a.data.length, 3);
            assert.equal(b.page, 2);
            assert.equal(b.data.length, 1);

            assert.ok(b.data.every(
                u => !a.data.some(v => v._id === u._id)
            ));
        });

        await test("TC03 - Search name", async () => {
            const r = await search(fixture.name);
            assert.ok(r.data.some(u => u._id === userId));
        });

        await test("TC04 - Search email", async () => {
            const r = await search(fixture.email);
            assert.ok(r.data.some(u => u._id === userId));
        });

        await test("TC05 - Search address", async () => {
            const r = await search(fixture.address);
            assert.ok(r.data.some(u => u._id === userId));
        });

        await test("TC06 - Case insensitive", async () => {
            const r = await search(fixture.name.toUpperCase());
            assert.ok(r.data.some(u => u._id === userId));
        });

        await test("TC07 - No results", async () => {
            const r = await search("missing" + token);
            assert.equal(r.total, 0);
            assert.deepEqual(r.data, []);
        });

        await test("TC08 - Negative page", async () => {
            const r = await get("?page=-5");
            assert.equal(r.page, 1);
        });

        await test("TC09 - Maximum limit", async () => {
            const r = await get("?limit=1000");
            assert.equal(r.limit, 100);
        });

        console.log("\n===== TEST POST =====");

        await test("TC10 - Valid user", async () => {
            const r = await post(sample("valid"));
            assert.ok(r.data._id);
            assert.equal(r.data.age, 21);
        });

        await test("TC11 - Empty name", async () => {
            await post(sample("empty", { name: "" }), 400);
        });

        await test("TC12 - Short name", async () => {
            await post(sample("short", { name: "A" }), 400);
        });

        await test("TC13 - Negative age", async () => {
            await post(sample("negative", { age: -5 }), 400);
        });

        await test("TC14 - Decimal age", async () => {
            await post(sample("decimal", { age: 20.5 }), 400);
        });

        await test("TC15 - Invalid email", async () => {
            await post(sample("invalid", { email: "abc" }), 400);
        });

        await test("TC16 - Duplicate email", async () => {
            await post(fixture, 400);
        });

        await test("TC17 - Trim whitespace", async () => {
            const r = await post(sample("trim", {
                name: "  Test Trim  ",
                address: "  Ha Noi  ",
                email: `  trim.${token}@example.com  `
            }));

            assert.equal(r.data.name, "Test Trim");
            assert.equal(r.data.address, "Ha Noi");
            assert.equal(r.data.email, `trim.${token}@example.com`);
        });

        await test("TC18 - Lowercase email", async () => {
            const r = await post(sample("upper", {
                email: `UPPER.${token}@EXAMPLE.COM`
            }));

            assert.equal(
                r.data.email,
                `upper.${token}@example.com`
            );
        });

        await test("TC19 - Optional address", async () => {
            const body = sample("noaddress");
            delete body.address;

            const r = await post(body);
            assert.ok(r.data._id);
        });

        console.log("\n===== TEST PUT =====");

        await test("TC20 - Full update", async () => {
            const body = sample("updated", {
                name: `Test Updated ${token}`,
                age: 22
            });

            const r = await put(userId, body);

            for (const key of Object.keys(body)) {
                assert.equal(r.data[key], body[key]);
            }
        });

        await test("TC21 - Partial update", async () => {
            const before = (await search(token))
                .data.find(u => u._id === userId);

            assert.ok(before);

            const r = await put(userId, { age: 23 });

            assert.equal(r.data.age, 23);
            assert.equal(r.data.name, before.name);
            assert.equal(r.data.email, before.email);
            assert.equal(r.data.address, before.address);
        });

        await test("TC22 - Negative age", async () => {
            await put(userId, { age: -5 }, 400);
        });

        await test("TC23 - Invalid email", async () => {
            await put(userId, { email: "abc" }, 400);
        });

        await test("TC24 - Invalid ID", async () => {
            await put("abc", { age: 24 }, 400);
        });

        await test("TC25 - User not found", async () => {
            const missingId = randomBytes(12).toString("hex");
            await put(missingId, { age: 24 }, 404);
        });

        console.log("\n===== TEST DELETE =====");

        await test("TC26 - Delete user", async () => {
            await del(userId);
            ids.delete(userId);

            const r = await search(token);
            assert.ok(!r.data.some(u => u._id === userId));
        });

        await test("TC27 - User not found", async () => {
            await del(userId, 404);
        });

        await test("TC28 - Invalid ID", async () => {
            await del("abc", 400);
        });

    } catch (error) {
        console.error("ERROR:", error.message);
        process.exitCode = 1;

    } finally {
        // Chi xoa du lieu do bai test tao ra
        console.log("\n===== CLEANUP =====");

        for (const id of ids) {
            try {
                const r = await request("DELETE", "/" + id);

                if (![200, 404].includes(r.status)) {
                    throw new Error(`HTTP ${r.status}`);
                }

                console.log("Cleaned:", id);
            } catch (error) {
                console.log("Cleanup failed:", id, error.message);
                process.exitCode = 1;
            }
        }

        console.log("\n===== TEST RESULT =====");
        console.log("Total:   28");
        console.log("Passed:  " + passed);
        console.log("Failed:  " + failed);
        console.log("Not run: " + (28 - passed - failed));
        console.log("Success: " + (passed / 28 * 100).toFixed(2) + "%");

        if (failed > 0 || passed !== 28) {
            process.exitCode = 1;
        }
    }
}

runTests();
