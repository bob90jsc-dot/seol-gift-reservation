import { neon } from "@neondatabase/serverless";

const VALID_BRANCHES = new Set(["본점", "동부점", "서부지점"]);
const VALID_PRODUCTS = new Set(["한우 세트", "과일 세트", "쌀 세트"]);

function createReservationNumber() {
  const now = new Date();
  const y = String(now.getFullYear()).slice(-2);
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  const rand = Math.floor(1000 + Math.random() * 9000);
  return `NY${y}${m}${d}-${rand}`;
}

async function ensureTable(sql) {
  await sql`
    CREATE TABLE IF NOT EXISTS reservations (
      id SERIAL PRIMARY KEY,
      reservation_number VARCHAR(32) UNIQUE NOT NULL,
      name VARCHAR(100) NOT NULL,
      branch VARCHAR(50) NOT NULL,
      product VARCHAR(100) NOT NULL,
      quantity INTEGER NOT NULL CHECK (quantity > 0),
      pickup_date DATE NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `;
}

export default async function handler(req, res) {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    return res.status(500).json({ error: "DATABASE_URL 환경 변수가 설정되지 않았습니다." });
  }

  const sql = neon(databaseUrl);

  try {
    await ensureTable(sql);

    if (req.method === "POST") {
      const body = typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body || {};
      const name = String(body.name || "").trim();
      const branch = String(body.branch || "").trim();
      const product = String(body.product || "").trim();
      const quantity = Number(body.quantity);
      const pickupDate = String(body.pickup_date || "").trim();

      if (!name) {
        return res.status(400).json({ error: "이름을 입력해 주세요." });
      }
      if (!VALID_BRANCHES.has(branch)) {
        return res.status(400).json({ error: "올바른 지점을 선택해 주세요." });
      }
      if (!VALID_PRODUCTS.has(product)) {
        return res.status(400).json({ error: "올바른 상품을 선택해 주세요." });
      }
      if (!Number.isInteger(quantity) || quantity < 1) {
        return res.status(400).json({ error: "수량은 1 이상의 정수여야 합니다." });
      }
      if (!/^\d{4}-\d{2}-\d{2}$/.test(pickupDate)) {
        return res.status(400).json({ error: "받을 날짜를 올바르게 선택해 주세요." });
      }

      const reservationNumber = createReservationNumber();

      const inserted = await sql`
        INSERT INTO reservations (
          reservation_number,
          name,
          branch,
          product,
          quantity,
          pickup_date
        )
        VALUES (
          ${reservationNumber},
          ${name},
          ${branch},
          ${product},
          ${quantity},
          ${pickupDate}
        )
        RETURNING
          reservation_number,
          name,
          branch,
          product,
          quantity,
          pickup_date,
          created_at
      `;

      return res.status(201).json(inserted[0]);
    }

    if (req.method === "GET") {
      const rows = await sql`
        SELECT
          reservation_number,
          name,
          branch,
          product,
          quantity,
          pickup_date,
          created_at
        FROM reservations
        ORDER BY created_at DESC, id DESC
        LIMIT 50
      `;

      return res.status(200).json({ reservations: rows });
    }

    res.setHeader("Allow", ["GET", "POST"]);
    return res.status(405).json({ error: "지원하지 않는 요청 방식입니다." });
  } catch (error) {
    console.error("Reservation API error:", error);
    return res.status(500).json({ error: "서버 처리 중 오류가 발생했습니다." });
  }
}
