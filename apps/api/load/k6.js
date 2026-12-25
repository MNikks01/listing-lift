// k6 run -e BASE_URL=http://localhost:3000 -e API_KEY=ll_load_test_key apps/api/load/k6.js
// On a scratch database with load/seed.sql. Raise RATE_LIMIT_PER_MINUTE and WRITE_RATE_LIMIT_PER_MINUTE: every
// request comes from one address.
// Buyers open published listings and their photos (the hot path); dealers browse listings and open one, which prices
// it against their comps; new listings keep arriving.
import http from "k6/http";
import { check } from "k6";

const BASE = __ENV.BASE_URL || "http://localhost:3000";
const tagged = (name) => ({ headers: { authorization: `Bearer ${__ENV.API_KEY}`, "content-type": "application/json" }, tags: { name } });
const pick = (n) => 1 + Math.floor(Math.random() * n);
const slug = () => `load-listing-${String(pick(10000) * 2).padStart(6, "0")}`;

export const options = {
  scenarios: {
    buyers: {
      executor: "ramping-vus",
      exec: "buyer",
      stages: [
        { duration: "10s", target: 40 },
        { duration: "30s", target: 40 },
        { duration: "5s", target: 0 },
      ],
    },
    dealers: { executor: "constant-vus", exec: "dealer", vus: 10, duration: "40s" },
    creates: { executor: "constant-arrival-rate", exec: "create", rate: 5, timeUnit: "1s", duration: "40s", preAllocatedVUs: 5 },
  },
  thresholds: {
    http_req_failed: ["rate<0.01"],
    "http_req_duration{name:public}": ["p(95)<150"],
    "http_req_duration{name:photo}": ["p(95)<150"],
    "http_req_duration{name:listings}": ["p(95)<200"],
    "http_req_duration{name:listing}": ["p(95)<250"],
    "http_req_duration{name:create}": ["p(95)<200"],
    checks: ["rate>0.99"],
  },
};

const ok = (name, status = 200) => ({ [`${name} ${status}`]: (r) => r.status === status });

export function buyer() {
  const s = slug();
  check(http.get(`${BASE}/v1/public/listings/${s}`, { tags: { name: "public" } }), ok("public"));
  check(http.get(`${BASE}/v1/public/listings/${s}/photos/1`, { tags: { name: "photo" } }), ok("photo"));
}

export function dealer() {
  const list = http.get(`${BASE}/v1/listings?limit=25&offset=${pick(700) * 25}`, tagged("listings"));
  check(list, ok("listings"));
  const id = list.json("listings.0.id");
  check(http.get(`${BASE}/v1/listings/${id}`, tagged("listing")), ok("listing"));
}

export function create() {
  const body = JSON.stringify({ specText: `JCB 3DX backhoe loader, 2019 model, ${pick(9000)} hrs, Pune` });
  check(http.post(`${BASE}/v1/listings`, body, tagged("create")), ok("create", 201));
}
