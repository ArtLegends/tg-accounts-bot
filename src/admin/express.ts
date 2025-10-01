// import fs from "fs";
import express, { Request, Response, NextFunction } from "express";
// import path from "path";
// import { fileURLToPath } from "url";
import { PrismaClient, AccountStatus } from "@prisma/client";
import { parse as parseCsv } from "csv-parse/sync";
import type { Telegraf } from "telegraf";
import { cfg } from "../config";
import { encryptMaybe } from "../utils/crypto";

// const __filename = fileURLToPath(import.meta.url);
// const __dirname = path.dirname(__filename);

const prisma = new PrismaClient();

let started = false;

/* =============== helpers =============== */

// BigInt-safe JSON
function json(res: Response, body: any, status = 200) {
  const replacer = (_k: string, v: any) => (typeof v === "bigint" ? v.toString() : v);
  const payload = JSON.stringify(body, replacer);
  res.status(status);
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.send(payload);
}

function enabled() {
  return process.env.ADMIN_HTTP_ENABLED === "true";
}

function auth(req: Request, res: Response, next: NextFunction) {
  const t = process.env.ADMIN_HTTP_TOKEN ?? "";
  const header =
    (req.headers["x-admin-token"] as string) ||
    (typeof req.query?.token === "string" ? (req.query.token as string) : "");
  if (!t || header !== t) return json(res, { ok: false, error: "unauthorized" }, 401);
  next();
}

/* =============== main =============== */

export async function startExpressAdmin(bot?: Telegraf) {
  if (!enabled()) return;
  if (started) {
    console.log("[admin] express already started — skip");
    return;
  }

  const app = express();

  // панель — без авторизации
//   app.get("/_panel", (req, res) => {
//   const devPath  = path.join(process.cwd(), "src", "admin", "panel.html");
//   const distPath = path.join(__dirname, "panel.html");

//   let filePath = null;
//   if (fs.existsSync(devPath)) filePath = devPath;
//   else if (fs.existsSync(distPath)) filePath = distPath;

//   if (!filePath) {
//     return res
//       .status(500)
//       .type("text/plain; charset=utf-8")
//       .send(
//         "Admin panel HTML not found. Tried:\n" + devPath + "\n" + distPath
//       );
//   }

//   res.sendFile(filePath);
// });

// Статическая HTML-панель, встроенная в код — без __dirname и файлов
app.get("/_panel", (_req, res) => {
  res.type("html").send(`<!DOCTYPE html>
<html lang="ru">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>Admin Panel</title>
<style>
  :root { --bg:#0b1220; --box:#121a2d; --text:#e7eefc; --muted:#93a1bd; --accent:#63b3ed; --ok:#48bb78; --bad:#f56565; --line:#23304a; }
  *{box-sizing:border-box} body{margin:0;padding:24px;background:var(--bg);color:var(--text);font:14px/1.4 system-ui,Segoe UI,Roboto,Arial}
  h1{margin:0 0 12px;font-size:18px} h2{margin:0 0 12px;font-size:16px}
  .row{display:flex;gap:8px;flex-wrap:wrap;align-items:center}
  .box{background:var(--box);border:1px solid var(--line);border-radius:10px;padding:16px;margin:16px 0}
  input,select,button{padding:8px 10px;border-radius:8px;border:1px solid var(--line);background:#0e1628;color:var(--text)}
  input::placeholder{color:var(--muted)} button{cursor:pointer}
  .pill{padding:3px 8px;border-radius:999px;font-size:12px;border:1px solid var(--line);background:#0e1628}
  .ok{color:var(--ok)} .bad{color:var(--bad)} .muted{color:var(--muted)}
  table{width:100%;border-collapse:collapse;margin-top:10px}
  th,td{border-bottom:1px solid var(--line);padding:8px;text-align:left;vertical-align:top}
  th{color:#bcd0ff;font-weight:600}
  .actions button{margin-right:6px}
  .btn{background:#16213a} .btn-primary{background:#1b3a67;border-color:#2a5aa8} .btn-danger{background:#3a1620;border-color:#8a2a3a}
  .btn-ok{background:#153a28;border-color:#226647} .btn-warn{background:#392c15;border-color:#8a6a2a}
  .badge{padding:2px 8px;border-radius:999px;border:1px solid var(--line)}
  .grid{display:grid;grid-template-columns:1fr 1fr;gap:16px}
  @media (max-width:980px){ .grid{grid-template-columns:1fr} }
  pre{background:#0e1628;border:1px solid var(--line);border-radius:8px;padding:12px;overflow:auto;max-height:360px}
</style>
</head>
<body>
  <h1>🛠 Admin</h1>
  <div class="box">
    <div class="row">
      <input id="token" placeholder="ADMIN token" style="min-width:340px" />
      <button class="btn" onclick="saveToken()">Save</button>
      <button class="btn" onclick="checkConn()">Проверить</button>
      <span id="conn" class="pill muted">Not checked</span>
      <span class="muted">Токен хранится в localStorage и уходит в заголовке <code>x-admin-token</code></span>
    </div>
  </div>

  <div class="grid">
    <div class="box">
      <h2>Аккаунты</h2>
      <div class="row" style="margin-bottom:8px">
        <input id="svcSlug" placeholder="serviceSlug (напр. netflix)" style="width:180px" />
        <input id="onePlan" placeholder="plan (premium...)" style="width:140px" />
        <input id="oneDur" placeholder="duration (6M/3M/1M)" style="width:140px" />
        <input id="oneUser" placeholder="username (опц.)" style="width:180px" />
        <input id="onePass" placeholder="password (опц.)" style="width:180px" />
        <input id="oneTok"  placeholder="token (опц.)" style="width:180px" />
        <input id="oneExp"  placeholder="expiresAt ISO (опц.)" style="width:200px" />
        <button class="btn-primary" id="createOne">Создать 1 аккаунт</button>
        <button class="btn" id="btnImportJson">Импорт JSON</button>
        <button class="btn" id="btnImportCsv">Импорт CSV</button>
        <input type="file" id="fileInput" style="display:none" />
        <button class="btn" id="refreshAcc">Обновить список</button>
      </div>

      <table>
        <thead>
          <tr><th>ID</th><th>serviceId</th><th>plan</th><th>duration</th><th>username</th><th>status</th><th>expires</th><th>actions</th></tr>
        </thead>
        <tbody id="accTable"></tbody>
      </table>
      <div class="row muted" style="margin-top:8px">
        <span id="accTotal"></span>
      </div>
    </div>

    <div class="box">
      <h2>Промокоды</h2>
      <div class="row" style="margin-bottom:8px">
        <input id="promoCode" placeholder="code" style="width:160px" />
        <select id="promoAction">
          <option value="once_issue">once_issue</option>
          <option value="unlock_service">unlock_service</option>
          <option value="remove_limit">remove_limit</option>
        </select>
        <input id="promoPayload" placeholder='payload JSON ({"serviceSlug":"netflix"})' style="width:300px" />
        <input id="promoExpires" placeholder="expiresAt ISO (опц.)" style="width:200px" />
        <button class="btn-primary" id="createPromo">Создать</button>
        <button class="btn" id="refreshPromo">Обновить список</button>
      </div>
      <table>
        <thead>
          <tr><th>code</th><th>action</th><th>payload</th><th>expiresAt</th><th>usedBy</th><th>actions</th></tr>
        </thead>
        <tbody id="promoTable"></tbody>
      </table>
    </div>
  </div>

  <div class="box">
    <h2>Метрики</h2>
    <pre id="metrics" class="muted">—</pre>
  </div>

<script>
const base = location.origin;
function token(){ return localStorage.getItem("ADMIN_TOKEN") || ""; }
function setConn(ok, msg){ const el=document.getElementById("conn"); el.textContent = ok ? "Connected ✓" : ("Fail" + (msg?": "+msg:"")); el.className = "pill " + (ok ? "ok" : "bad"); }
function saveToken(){ localStorage.setItem("ADMIN_TOKEN", document.getElementById("token").value); checkConn(); }
async function api(path, opt={}){
  opt.headers = Object.assign({}, opt.headers || {}, {"x-admin-token": token()});
  const r = await fetch(base + path, opt);
  let data = null;
  try { data = await r.json(); } catch(_){}
  return { ok: r.ok && data && data.ok !== false, status: r.status, data };
}

async function checkConn(){
  document.getElementById("token").value = token();
  const r = await api("/health");
  setConn(!!(r.ok && r.data && r.data.ok), r.data && r.data.error);
  loadAccounts(); loadPromos(); loadMetrics();
}

// ===== АККАУНТЫ =====
async function loadAccounts(){
  const out = document.getElementById("accTable");
  out.innerHTML = '<tr><td class="muted" colspan="8">Загрузка…</td></tr>';
  const r = await api("/accounts");
  if(!r.ok){ out.innerHTML='<tr><td class="bad" colspan="8">Ошибка: '+(r.data && r.data.error || ("HTTP "+r.status))+'</td></tr>'; return; }
  const { items, total } = r.data;
  document.getElementById("accTotal").textContent = "Всего: " + total;
  if(!items.length){ out.innerHTML='<tr><td class="muted" colspan="8">Нет данных</td></tr>'; return; }
  out.innerHTML = items.map(a => {
    const uname = a.username || "";
    const exp = a.expiresAt ? new Date(a.expiresAt).toISOString() : "";
    return '<tr>'+
      '<td>'+a.id+'</td>'+
      '<td>'+a.serviceId+'</td>'+
      '<td>'+ (a.plan||"") +'</td>'+
      '<td>'+ (a.duration||"") +'</td>'+
      '<td>'+ uname +'</td>'+
      '<td><span class="badge">'+a.status+'</span></td>'+
      '<td>'+ exp +'</td>'+
      '<td class="actions">'+
        '<button class="btn-ok" data-act="avail" data-id="'+a.id+'">AVAILABLE</button>'+
        '<button class="btn-warn" data-act="expire" data-id="'+a.id+'">EXPIRED</button>'+
        '<button class="btn-danger" data-act="del" data-id="'+a.id+'">DEL</button>'+
      '</td>'+
    '</tr>';
  }).join("");
}

document.getElementById("accTable").addEventListener("click", async (e)=>{
  const t = e.target;
  if(!(t instanceof HTMLButtonElement)) return;
  const id = t.dataset.id, act = t.dataset.act;
  try{
    let resp;
    if(act==="del"){
      if(!confirm("Удалить аккаунт "+id+"?")) return;
      resp = await api("/accounts/"+id, { method:"DELETE" });
    }else{
      const status = act==="avail" ? "AVAILABLE" : "EXPIRED";
      resp = await api("/accounts/"+id, {
        method:"PATCH",
        headers:{ "content-type":"application/json" },
        body: JSON.stringify({ status })
      });
    }
    if(!resp.ok) throw new Error(resp.data && resp.data.error || ("HTTP "+resp.status));
    loadAccounts();
  }catch(err){ alert("Ошибка: " + err.message); }
});

document.getElementById("refreshAcc").onclick = loadAccounts;

document.getElementById("createOne").onclick = async ()=>{
  try{
    const body = {
      serviceSlug: document.getElementById("svcSlug").value.trim(),
      plan:        document.getElementById("onePlan").value.trim() || null,
      duration:    document.getElementById("oneDur").value.trim()  || null,
      username:    document.getElementById("oneUser").value.trim() || null,
      password:    document.getElementById("onePass").value.trim() || null,
      token:       document.getElementById("oneTok").value.trim()  || null,
      expiresAt:   document.getElementById("oneExp").value.trim()  || null
    };
    if(!body.serviceSlug) return alert("Укажи serviceSlug (например: netflix)");
    const r = await api("/account", { method:"POST", headers:{ "content-type":"application/json" }, body: JSON.stringify(body) });
    if(!r.ok) throw new Error(r.data && r.data.error || ("HTTP "+r.status));
    alert("Создан аккаунт: " + (r.data && r.data.account && r.data.account.id));
    loadAccounts();
  }catch(err){ alert("Ошибка: " + err.message); }
};

// Импорт JSON/CSV
const fileInput = document.getElementById("fileInput");
document.getElementById("btnImportJson").onclick = ()=>{ fileInput.accept=".json,application/json"; fileInput.onchange = importJson; fileInput.click(); }
document.getElementById("btnImportCsv").onclick  = ()=>{ fileInput.accept=".csv,text/csv,text/plain"; fileInput.onchange = importCsv; fileInput.click(); }

async function importJson(evt){
  const f = evt.target.files[0]; if(!f) return;
  const text = await f.text();
  let data = null;
  try{ data = JSON.parse(text); }catch(_){ alert("Некорректный JSON"); return; }
  const r = await api("/accounts", { method:"POST", headers:{ "content-type":"application/json" }, body: JSON.stringify(data) });
  if(!r.ok) return alert("Ошибка: " + (r.data && r.data.error || ("HTTP "+r.status)));
  alert("Импортировано: " + r.data.imported + " / " + r.data.total);
  loadAccounts();
}
async function importCsv(evt){
  const f = evt.target.files[0]; if(!f) return;
  const text = await f.text();
  const r = await api("/accounts/csv", { method:"POST", headers:{ "content-type":"text/csv" }, body: text });
  if(!r.ok) return alert("Ошибка: " + (r.data && r.data.error || ("HTTP "+r.status)));
  alert("Импортировано: " + r.data.imported + " / " + r.data.total);
  loadAccounts();
}

// ===== ПРОМОКОДЫ =====
async function loadPromos(){
  const out = document.getElementById("promoTable");
  out.innerHTML = '<tr><td class="muted" colspan="6">Загрузка…</td></tr>';
  const r = await api("/promocodes");
  if(!r.ok){ out.innerHTML='<tr><td class="bad" colspan="6">Ошибка: '+(r.data && r.data.error || ("HTTP "+r.status))+'</td></tr>'; return; }
  const list = r.data.items || [];
  if(!list.length){ out.innerHTML='<tr><td class="muted" colspan="6">Нет данных</td></tr>'; return; }
  out.innerHTML = list.map(p => {
    return '<tr>'+
      '<td>'+p.code+'</td>'+
      '<td>'+p.action+'</td>'+
      '<td>'+ (p.payload||"") +'</td>'+
      '<td>'+ (p.expiresAt||"") +'</td>'+
      '<td>'+ (p.usedBy||"") +'</td>'+
      '<td><button class="btn-danger" data-code="'+p.code+'">DEL</button></td>'+
    '</tr>';
  }).join("");
}
document.getElementById("promoTable").addEventListener("click", async (e)=>{
  const t = e.target; if(!(t instanceof HTMLButtonElement)) return;
  const code = t.dataset.code;
  if(!confirm("Удалить промокод "+code+"?")) return;
  const r = await api("/promocodes/"+code, { method:"DELETE" });
  if(!r.ok) return alert("Ошибка: " + (r.data && r.data.error || ("HTTP "+r.status)));
  loadPromos();
});
document.getElementById("createPromo").onclick = async ()=>{
  try{
    let payload = document.getElementById("promoPayload").value.trim();
    if(payload) { try{ JSON.parse(payload); } catch(_){ return alert("payload — не JSON"); } }
    const body = {
      code: document.getElementById("promoCode").value.trim(),
      action: document.getElementById("promoAction").value,
      payload: payload || null,
      expiresAt: document.getElementById("promoExpires").value.trim() || null
    };
    if(!body.code) return alert("Укажи code");
    const r = await api("/promocodes", { method:"POST", headers:{ "content-type":"application/json" }, body: JSON.stringify(body) });
    if(!r.ok) throw new Error(r.data && r.data.error || ("HTTP "+r.status));
    loadPromos();
  }catch(err){ alert("Ошибка: " + err.message); }
}
document.getElementById("refreshPromo").onclick = loadPromos;

// ===== МЕТРИКИ =====
async function loadMetrics(){
  const r = await api("/metrics");
  document.getElementById("metrics").textContent = JSON.stringify(r.data || r, null, 2);
}

checkConn();
</script>
</body>
</html>`);
});


  // body parsers
  app.use(express.json({ limit: "5mb" }));
  app.use(express.text({ type: ["text/*", "application/csv"], limit: "5mb" }));

  // всё ниже — только по токену
  app.use(auth);

  /* ---- health ---- */
  app.get("/health", (_req, res) => json(res, { ok: true }));

  /* ---- services ---- */
  app.get("/services", async (_req, res) => {
    const services = await prisma.service.findMany({ orderBy: { id: "asc" } });
    json(res, { ok: true, services });
  });

  /* ---- accounts list (filters + pagination) ---- */
  app.get("/accounts", async (req, res) => {
    const { serviceSlug, status, page = "1", pageSize = String(cfg.pageSize) } = req.query as any;

    const where: any = {};
    if (serviceSlug) {
      const svc = await prisma.service.findUnique({ where: { slug: String(serviceSlug) } });
      if (!svc) return json(res, { ok: true, items: [], total: 0, page: 1, pageSize: Number(pageSize) || cfg.pageSize });
      where.serviceId = svc.id;
    }
    if (status) where.status = status as AccountStatus;

    const take = Math.min(Math.max(parseInt(String(pageSize), 10) || cfg.pageSize, 1), 200);
    const p = Math.max(parseInt(String(page), 10) || 1, 1);
    const skip = (p - 1) * take;

    const [items, total] = await Promise.all([
      prisma.account.findMany({ where, skip, take, orderBy: { createdAt: "desc" } }),
      prisma.account.count({ where }),
    ]);
    json(res, { ok: true, items, total, page: p, pageSize: take });
  });

  /* ---- account PATCH ---- */
  app.patch("/accounts/:id", async (req, res) => {
    const { id } = req.params;
    const data: any = {};
    for (const k of ["plan", "duration", "username", "password", "token", "status", "notes", "expiresAt"]) {
      if (k in req.body) data[k] = k === "expiresAt" && req.body[k] ? new Date(req.body[k]) : req.body[k];
    }
    if ("status" in data && !Object.values(AccountStatus).includes(data.status)) {
      return json(res, { ok: false, error: "bad status" }, 400);
    }
    try {
      const updated = await prisma.account.update({ where: { id }, data });
      json(res, { ok: true, account: updated });
    } catch (e: any) {
      json(res, { ok: false, error: e.message }, 404);
    }
  });

  /* ---- account DELETE (with history cleanup) ---- */
  app.delete("/accounts/:id", async (req, res) => {
    const { id } = req.params;
    try {
      await prisma.$transaction([
        prisma.historyIssue.deleteMany({ where: { accountId: id } }),
        prisma.account.delete({ where: { id } }),
      ]);
      json(res, { ok: true });
    } catch (e: any) {
      json(res, { ok: false, error: e.message }, 400);
    }
  });

  /* ---- single account create ---- */
  app.post("/account", async (req, res) => {
    try {
      const r = req.body || {};
      if (!r.serviceSlug) return json(res, { ok: false, error: "serviceSlug required" }, 400);
      const svc = await prisma.service.findUnique({ where: { slug: r.serviceSlug } });
      if (!svc) return json(res, { ok: false, error: "unknown serviceSlug" }, 400);

      const acc = await prisma.account.create({
        data: {
          serviceId: svc.id,
          plan: r.plan ?? null,
          duration: r.duration ?? null,
          username: encryptMaybe(r.username ?? null),
          password: encryptMaybe(r.password ?? null),
          token: encryptMaybe(r.token ?? null),
          source: r.source ?? "http_panel_one",
          expiresAt: r.expiresAt ? new Date(r.expiresAt) : null,
        },
      });
      json(res, { ok: true, account: acc });
    } catch (e: any) {
      json(res, { ok: false, error: e.message }, 400);
    }
  });

  /* ---- bulk import: JSON array ---- */
  app.post("/accounts", async (req, res) => {
    if (!Array.isArray(req.body)) return json(res, { ok: false, error: "expect JSON array" }, 400);
    type Row = {
      serviceSlug: string;
      plan?: string;
      duration?: string;
      username?: string;
      password?: string;
      token?: string;
      source?: string;
      expiresAt?: string;
    };
    const rows = req.body as Row[];

    let ok = 0;
    for (const r of rows) {
      const svc = await prisma.service.findUnique({ where: { slug: r.serviceSlug } });
      if (!svc) continue;
      await prisma.account.create({
        data: {
          serviceId: svc.id,
          plan: r.plan ?? null,
          duration: r.duration ?? null,
          username: encryptMaybe(r.username ?? null),
          password: encryptMaybe(r.password ?? null),
          token: encryptMaybe(r.token ?? null),
          source: r.source ?? "http_import_json",
          expiresAt: r.expiresAt ? new Date(r.expiresAt) : null,
        },
      });
      ok++;
    }
    json(res, { ok: true, imported: ok, total: rows.length });
  });

  /* ---- CSV import ---- */
  // headers: serviceSlug,plan,duration,username,password,token,source,expiresAt(ISO)
  app.post("/accounts/csv", async (req, res) => {
    const text = String(req.body ?? "").trim();
    if (!text) return json(res, { ok: false, error: "empty body" }, 400);
    const records = parseCsv(text, { columns: true, skip_empty_lines: true, trim: true }) as any[];
    let ok = 0;
    for (const r of records) {
      const svc = await prisma.service.findUnique({ where: { slug: r.serviceSlug } });
      if (!svc) continue;
      await prisma.account.create({
        data: {
          serviceId: svc.id,
          plan: r.plan || null,
          duration: r.duration || null,
          username: encryptMaybe(r.username || null),
          password: encryptMaybe(r.password || null),
          token: encryptMaybe(r.token || null),
          source: r.source || "http_import_csv",
          expiresAt: r.expiresAt ? new Date(r.expiresAt) : null,
        },
      });
      ok++;
    }
    json(res, { ok: true, imported: ok, total: records.length });
  });

  /* ---- promocodes ---- */
  app.get("/promocodes", async (_req, res) => {
    const list = await prisma.promocode.findMany({ orderBy: { code: "asc" } });
    json(res, { ok: true, items: list });
  });

  app.post("/promocodes", async (req, res) => {
    try {
      const { code, action, payload, expiresAt } = req.body || {};
      if (!code || !action) return json(res, { ok: false, error: "code/action required" }, 400);
      await prisma.promocode.create({
        data: { code, action, payload: payload ?? null, expiresAt: expiresAt ? new Date(expiresAt) : null },
      });
      json(res, { ok: true });
    } catch (e: any) {
      json(res, { ok: false, error: e.message }, 400);
    }
  });

  app.delete("/promocodes/:code", async (req, res) => {
    const { code } = req.params;
    try {
      await prisma.promocode.delete({ where: { code } });
      json(res, { ok: true });
    } catch (e: any) {
      json(res, { ok: false, error: e.message }, 404);
    }
  });

  /* ---- history export (CSV) ---- */
  app.get("/history/export", async (req, res) => {
    const from = req.query.from ? new Date(String(req.query.from)) : new Date(Date.now() - 30 * 24 * 3600 * 1000);
    const to = req.query.to ? new Date(String(req.query.to)) : new Date();
    const rows = await prisma.historyIssue.findMany({
      where: { issuedAt: { gte: from, lte: to } },
      orderBy: { issuedAt: "desc" },
      include: { service: true, account: true },
    });
    const header = [
      "id",
      "telegram_id",
      "service_slug",
      "service_name",
      "account_id",
      "issued_at",
      "manager_contact",
      "format",
      "expires_at",
    ];
    const csv = [
      header.join(","),
      ...rows.map((r) =>
        [
          r.id,
          String(r.telegramId),
          r.service.slug,
          r.service.name,
          r.accountId,
          r.issuedAt.toISOString(),
          r.managerContact,
          r.format,
          r.account?.expiresAt?.toISOString() ?? "",
        ]
          .map((v) => `"${String(v).replace(/"/g, '""')}"`)
          .join(","),
      ),
    ].join("\n");

    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="history_${from.toISOString()}_${to.toISOString()}.csv"`);
    res.send(csv);
  });

  /* ---- metrics (простые) ---- */
  app.get("/metrics", async (_req, res) => {
    const [users, issues] = await Promise.all([prisma.user.count(), prisma.historyIssue.count()]);
    const last24 = await prisma.historyIssue.count({
      where: { issuedAt: { gte: new Date(Date.now() - 24 * 3600 * 1000) } },
    });
    const byStatus = await prisma.account.groupBy({ by: ["status"], _count: true });
    const byService = await prisma.account.groupBy({ by: ["serviceId", "status"], _count: true });
    json(res, { ok: true, totals: { users, issues, last24h: last24 }, byStatus, byService });
  });

  /* ---- not found ---- */
  app.use((req, res) => json(res, { ok: false, error: "not_found", method: req.method, path: req.path }, 404));

  /* ---- error handler ---- */
  app.use((err: any, _req: Request, res: Response, _next: NextFunction) => {
    console.error("[admin] error", err);
    const admins = (process.env.ADMIN_IDS ?? "").split(",").filter(Boolean);
    if (bot && admins.length) {
      for (const a of admins) bot.telegram.sendMessage(Number(a), `🔥 Admin API error: ${err?.message || err}`).catch(() => {});
    }
    json(res, { ok: false, error: "internal_error" }, 500);
  });

  // автоподбор порта 8787..8796
  const basePort = Number(process.env.ADMIN_HTTP_PORT ?? 8787);
  let port = basePort;
  for (let i = 0; i < 10; i++) {
    try {
      await new Promise<void>((resolve, reject) => {
        const server = app.listen(port, "127.0.0.1", () => resolve());
        const onError = (e: any) => reject(e);
        server.on("error", onError);
      });
      console.log(`[admin] express listening on http://127.0.0.1:${port}`);
      started = true;
      return;
    } catch (e: any) {
      if (e?.code === "EADDRINUSE") {
        console.warn(`[admin] port ${port} in use, trying ${port + 1}`);
        port++;
        continue;
      }
      console.error("[admin] listen error", e);
      return;
    }
  }
  console.error("[admin] no free port in range 8787..8796, giving up");
}
