// npm run demo:check
// Walks through acceptance scenarios 1 to 18 against a RUNNING API, as the demo users, and checks
// every number against the brief. Run it right after `npm run db:reset` with `npm run dev` (or
// `npm start -w backend`) running; it creates requisitions and receipts, so reset again before
// the real demo. Scenario 19 (AI off) needs a restart with AI_ENABLED=false: see the demo script.
//
//   API_URL=http://localhost:4000/api npm run demo:check

const API = process.env.API_URL ?? 'http://localhost:4000/api';
const PASSWORD = 'Demo@1234';
const PUNE = 'Meridian Pune office, Hinjewadi Phase 1, Pune 411057';
const inr = (rupees) => rupees * 100; // API money is integer paise (AI-A replies are whole rupees)

let passed = 0;
let failed = 0;
let warned = 0;
const failures = [];

function check(label, ok, detail = '') {
  if (ok) {
    passed += 1;
    console.log(`  ✓ ${label}`);
  } else {
    failed += 1;
    failures.push(label);
    console.log(`  ✗ ${label}${detail ? `\n      ${detail}` : ''}`);
  }
}
function warn(label) {
  warned += 1;
  console.log(`  ! ${label}`);
}
const scenario = (n, title) => console.log(`\n${n}. ${title}`);

/** A signed-in user: keeps its session cookie. */
async function session(email, password = PASSWORD) {
  const res = await fetch(`${API}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  if (res.status !== 200) throw new Error(`Cannot sign in as ${email} (HTTP ${res.status}).`);
  const cookie = res.headers.get('set-cookie').split(';')[0];
  const { user } = await res.json();
  const call = async (method, path, body) => {
    const r = await fetch(`${API}${path}`, {
      method,
      headers: { Cookie: cookie, ...(body && { 'Content-Type': 'application/json' }) },
      body: body ? JSON.stringify(body) : undefined,
    });
    const text = await r.text();
    return { status: r.status, body: text ? JSON.parse(text) : null };
  };
  return {
    user,
    get: (p) => call('GET', p),
    post: (p, b) => call('POST', p, b ?? {}),
    put: (p, b) => call('PUT', p, b),
    patch: (p, b) => call('PATCH', p, b),
    del: (p) => call('DELETE', p),
  };
}

async function anonymous(method, path, body) {
  const r = await fetch(`${API}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: r.status, body: await r.json().catch(() => null) };
}

const registration = (company, admin) => ({
  company: {
    companyType: 'PRIVATE_LIMITED',
    address: '12 MG Road, Bengaluru 560001',
    paymentTermsDays: 30,
    ...company,
  },
  admin: { name: 'Demo Admin', mobile: '9876543210', password: 'Strong@123', ...admin },
});

async function fillCart(s, items) {
  await s.del('/cart');
  for (const [sku, quantity] of Object.entries(items))
    await s.put(`/cart/items/${sku}`, { quantity });
}

async function main() {
  const health = await fetch(`${API}/health`).catch(() => null);
  if (!health?.ok) {
    console.error(`The API is not running at ${API}. Start it with "npm run dev" first.`);
    process.exit(2);
  }
  console.log(`ProcureHub demo check against ${API}`);

  // ---------------------------------------------------------------- 1, 2
  scenario(1, 'Registration and duplicate GSTIN');
  const aurora = await anonymous(
    'POST',
    '/organizations/register',
    registration(
      {
        legalName: 'Aurora Components Private Limited',
        gstin: '29AAKCA1234B1Z5',
        pan: 'AAKCA1234B',
        state: 'Karnataka',
      },
      { email: `admin+${Date.now()}@aurora.example` },
    ),
  );
  if (aurora.status === 409)
    warn('Aurora is already registered (run npm run db:reset for a clean demo)');
  else
    check(
      'Aurora registers and is verified by the GST registry (ACTIVE)',
      aurora.status === 201 && aurora.body.organization.status === 'ACTIVE',
      JSON.stringify(aurora.body),
    );
  const dup = await anonymous(
    'POST',
    '/organizations/register',
    registration(
      {
        legalName: 'Meridian Industries Private Limited',
        gstin: '36ABCDE1234F1Z5',
        pan: 'ABCDE1234F',
        state: 'Telangana',
      },
      { email: 'someone@meridian-copy.example' },
    ),
  );
  check(
    'Duplicate GSTIN is refused: "This GSTIN is already registered."',
    dup.status === 409 && dup.body.error.message === 'This GSTIN is already registered.',
  );

  scenario(2, 'GSTIN and PAN validation');
  const short = await anonymous(
    'POST',
    '/organizations/register',
    registration(
      {
        legalName: 'Short Co Private Limited',
        gstin: '29AAKCA1234B1Z',
        pan: 'AAKCA1234B',
        state: 'Karnataka',
      },
      { email: 'x1@short.example' },
    ),
  );
  check(
    '14-character GSTIN: "GSTIN must be 15 characters; you entered 14."',
    short.status === 400 &&
      short.body.error.details.some(
        (d) => d.message === 'GSTIN must be 15 characters; you entered 14.',
      ),
  );
  const pan = await anonymous(
    'POST',
    '/organizations/register',
    registration(
      {
        legalName: 'Pan Co Private Limited',
        gstin: '29AAKCA1234B1Z5',
        pan: 'AAKCA9999B',
        state: 'Karnataka',
      },
      { email: 'x2@pan.example' },
    ),
  );
  check(
    'PAN that does not match the GSTIN is refused',
    pan.status === 400 && pan.body.error.details.some((d) => d.field === 'company.pan'),
  );

  // ---------------------------------------------------------------- 3
  scenario(3, 'Three roles, own homes, buyer blocked from approvals');
  const rohan = await session('rohan.mehta@meridian-ind.example');
  const suresh = await session('suresh.menon@meridian-ind.example');
  const kavita = await session('kavita.rao@meridian-ind.example');
  const neeraj = await session('neeraj.bhat@meridian-ind.example');
  const anand = await session('anand.kulkarni@zenith-tex.example');
  check('Rohan (buyer) lands on /catalog', rohan.user.home === '/catalog');
  check('Suresh (approver) lands on /approvals', suresh.user.home === '/approvals');
  check('Neeraj (finance) lands on /invoices', neeraj.user.home === '/invoices');
  check('Rohan gets 403 on the approvals inbox', (await rohan.get('/approvals')).status === 403);

  // ---------------------------------------------------------------- 4, 5
  scenario(4, 'Each company sees its own VL-14 prices');
  const mTiers = (await rohan.get('/catalog/items/VL-14')).body.item.tiers.map(
    (t) => t.unitPrice / 100,
  );
  const zTiers = (await anand.get('/catalog/items/VL-14')).body.item.tiers.map(
    (t) => t.unitPrice / 100,
  );
  check(
    `Meridian VL-14: ${mTiers.join(' / ')} (54,900 / 52,700 / 50,500)`,
    mTiers.join() === '54900,52700,50500',
  );
  check(
    `Zenith VL-14: ${zTiers.join(' / ')} (55,900 / 53,900 / 51,900)`,
    zTiers.join() === '55900,53900,51900',
  );

  scenario(5, 'Tier prices and cart totals');
  await fillCart(rohan, { 'VL-14': 20, 'CV-24': 20, 'DK-C1': 20, 'EL-T2': 20 });
  const cart = (await rohan.get('/cart')).body;
  check(
    `20 of each: unit prices ${cart.lines.map((l) => l.unitPrice / 100).join(' / ')} (52,700 / 8,900 / 7,500 / 6,200)`,
    cart.lines.map((l) => l.unitPrice).join() === [52700, 8900, 7500, 6200].map(inr).join(),
  );
  check(
    `Subtotal ${cart.subtotal / 100}, GST ${cart.gst / 100}, total ${cart.total / 100} (15,06,000 / 2,71,080 / 17,77,080)`,
    cart.subtotal === inr(1506000) && cart.gst === inr(271080) && cart.total === inr(1777080),
  );
  const fifty = (await rohan.get('/catalog/items/VL-14/price?qty=50')).body;
  check(`50 laptops: ${fifty.unitPrice / 100} each (50,500)`, fifty.unitPrice === inr(50500));

  // ---------------------------------------------------------------- 6
  scenario(6, 'Requisition with budget and approval route');
  const options = (await rohan.get('/requisitions/form-options')).body;
  const header = {
    costCenterId: options.defaultCostCenterId,
    deliveryLocation: PUNE,
    requiredBy: '2026-12-16',
    justification: 'Workstations for 20 new Pune IT hires.',
  };
  const draft = (await rohan.post('/requisitions', header)).body.requisition;
  const preview = (await rohan.get(`/requisitions/${draft.id}/preview`)).body;
  check(
    `Budget CC-PUN-IT: ${preview.budget.remaining / 100} -> ${preview.budget.after / 100} (18,50,000 -> 3,44,000)`,
    preview.budget.remaining === inr(1850000) && preview.budget.after === inr(344000),
  );
  check(
    `Route: ${preview.route.steps.map((s) => s.label).join(' -> ')} (Department head -> Finance controller)`,
    preview.route.steps.map((s) => s.title).join() === 'DEPT_HEAD,FINANCE_CONTROLLER',
  );
  const submitted = (await rohan.post(`/requisitions/${draft.id}/submit`)).body.requisition;
  check(
    `Submitted as ${submitted.reqNo} (REQ-2026-0457 on a fresh database)`,
    submitted.status === 'SUBMITTED' && /^REQ-2026-\d{4}$/.test(submitted.reqNo),
  );
  if (submitted.reqNo !== 'REQ-2026-0457')
    warn('Not REQ-2026-0457: run npm run db:reset before the demo');

  // ---------------------------------------------------------------- 7
  scenario(7, '40 laptops blocked by the budget');
  await fillCart(rohan, { 'VL-14': 40 });
  const big = (await rohan.post('/requisitions', header)).body.requisition;
  const blocked = await rohan.post(`/requisitions/${big.id}/submit`);
  check(
    `Blocked: "${blocked.body.error?.message}"`,
    blocked.status === 422 &&
      blocked.body.error.message ===
        'This order (INR 21,08,000) exceeds the remaining budget of INR 18,50,000 for CC-PUN-IT.',
  );
  await rohan.del(`/requisitions/${big.id}`);

  // ---------------------------------------------------------------- 8
  scenario(8, 'Two approvals in order, then the PO');
  const step1 = submitted.approvalSteps.find((s) => s.stepNo === 1);
  const step2 = submitted.approvalSteps.find((s) => s.stepNo === 2);
  check(
    'Kavita cannot act before step 1',
    (await kavita.post(`/approvals/${step2.id}/decision`, { decision: 'APPROVE' })).status === 409,
  );
  const a1 = (await suresh.post(`/approvals/${step1.id}/decision`, { decision: 'APPROVE' })).body
    .requisition;
  check(
    'Suresh approves step 1: still SUBMITTED, now with the Finance controller',
    a1.status === 'SUBMITTED' && a1.currentStep?.title === 'FINANCE_CONTROLLER',
  );
  const a2 = (await kavita.post(`/approvals/${step2.id}/decision`, { decision: 'APPROVE' })).body
    .requisition;
  const po = a2.purchaseOrders[0];
  check(
    `Kavita approves step 2: ORDERED, ${po?.poNo} issued`,
    a2.status === 'ORDERED' && /^PO-MI-26-\d{5}$/.test(po?.poNo ?? ''),
  );

  // ---------------------------------------------------------------- 9
  scenario(9, 'Reject needs a comment');
  await fillCart(rohan, { 'CV-24': 6 });
  const small = (await rohan.post('/requisitions', header)).body.requisition;
  const smallSubmitted = (await rohan.post(`/requisitions/${small.id}/submit`)).body.requisition;
  const smallStep = smallSubmitted.approvalSteps[0];
  const noComment = await suresh.post(`/approvals/${smallStep.id}/decision`, {
    decision: 'REJECT',
  });
  check(
    'Reject without a comment: 400',
    noComment.status === 400 && noComment.body.error.details[0].field === 'comment',
  );
  const rejected = (
    await suresh.post(`/approvals/${smallStep.id}/decision`, {
      decision: 'REJECT',
      comment: 'We already have spare monitors.',
    })
  ).body.requisition;
  check('Reject with a comment: REJECTED', rejected.status === 'REJECTED');

  // ---------------------------------------------------------------- 10
  scenario(10, '4 chairs auto-approved');
  await fillCart(rohan, { 'EL-T2': 4 });
  const chairs = (await rohan.post('/requisitions', header)).body.requisition;
  check(`Subtotal ${chairs.subtotal / 100} (26,400)`, chairs.subtotal === inr(26400));
  const auto = (await rohan.post(`/requisitions/${chairs.id}/submit`)).body.requisition;
  check(
    `Auto-approved and ordered: ${auto.purchaseOrders[0]?.poNo}`,
    auto.autoApproved && auto.status === 'ORDERED' && auto.purchaseOrders.length === 1,
  );

  // ---------------------------------------------------------------- 11
  scenario(11, 'Goods receipt: 12 of 20 chairs');
  const poDetail = (await rohan.get(`/purchase-orders/${po.id}`)).body.purchaseOrder;
  const chairLine = poDetail.lines.find((l) => l.sku === 'EL-T2');
  const tooMany = await rohan.post(`/purchase-orders/${po.id}/receipts`, {
    lines: [{ poLineId: chairLine.id, qtyReceived: 21 }],
  });
  check('Receiving 21 of 20 is refused (400)', tooMany.status === 400);
  const grn = (
    await rohan.post(`/purchase-orders/${po.id}/receipts`, {
      lines: [{ poLineId: chairLine.id, qtyReceived: 12 }],
    })
  ).body;
  const after = grn.purchaseOrder.lines.find((l) => l.sku === 'EL-T2');
  check(
    `${grn.goodsReceipt.grnNo}: ${grn.purchaseOrder.status}, ${after.backorder} backordered (PARTLY_RECEIVED, 8)`,
    grn.purchaseOrder.status === 'PARTLY_RECEIVED' && after.backorder === 8,
  );

  // ---------------------------------------------------------------- 12
  scenario(12, 'Invoices and three-way match');
  const tiles = (await neeraj.get('/invoices/summary')).body;
  check(
    `Tiles: open ${tiles.open / 100}, ready ${tiles.readyToPay / 100}, on hold ${tiles.onHold / 100}, next due ${tiles.nextDue} (17,22,092 / 15,41,552 / 1,80,540 / 2026-12-23)`,
    tiles.open === inr(1722092) &&
      tiles.readyToPay === inr(1541552) &&
      tiles.onHold === inr(180540) &&
      tiles.nextDue === '2026-12-23',
  );
  const invoices = Object.fromEntries(
    (await neeraj.get('/invoices')).body.items.map((i) => [i.invoiceNo, i]),
  );
  check(
    'INV-26-7731 Matched, 14,53,760, due 23 Dec',
    invoices['INV-26-7731']?.status === 'MATCHED' &&
      invoices['INV-26-7731'].amount === inr(1453760) &&
      invoices['INV-26-7731'].dueDate === '2026-12-23',
  );
  check(
    `INV-26-7742 On hold ${invoices['INV-26-7742']?.varianceText}, 1,80,540, due 24 Dec`,
    invoices['INV-26-7742']?.status === 'ON_HOLD' &&
      invoices['INV-26-7742'].varianceText === '+2.0%' &&
      invoices['INV-26-7742'].amount === inr(180540),
  );
  check(
    'INV-26-7758 Matched partial, 87,792, due 25 Dec',
    invoices['INV-26-7758']?.status === 'MATCHED_PARTIAL' &&
      invoices['INV-26-7758'].amount === inr(87792),
  );
  check(
    'A held invoice cannot be released',
    (await neeraj.post(`/invoices/${invoices['INV-26-7742'].id}/release`)).status === 409,
  );

  // ---------------------------------------------------------------- 13-15 (AI-A)
  scenario('13-15', 'Buying assistant (AI-A)');
  await rohan.del('/cart');
  const pune = (
    await rohan.post('/ai/assistant', {
      message:
        'We are setting up 20 new seats at the Pune office: a laptop, monitor, dock and chair for each. Budget 16 lakh before GST, needed by 16 Dec.',
    })
  ).body;
  if (pune.fallback)
    warn(
      'AI-A answered with its fallback (AI off, no key, model error): scenarios 13-15 not checked',
    );
  else {
    const chair = pune.recommendations.find((r) => r.sku === 'EL-T2');
    check(
      `13: ${pune.recommendations.length} items, ${pune.orderSubtotal}, withinBudget ${pune.withinBudget}, ${pune.budgetDifference} under (4, 1506000, true, 94000)`,
      pune.recommendations.length === 4 &&
        pune.orderSubtotal === 1506000 &&
        pune.withinBudget === true &&
        pune.budgetDifference === 94000,
    );
    check(
      `13: chairs ${chair?.split?.now} now + ${chair?.split?.later} later (12 + 8)`,
      chair?.split?.now === 12 && chair?.split?.later === 8,
    );
    const headsets = (
      await rohan.post('/ai/assistant', { message: 'Add 20 headsets under INR 3,000 each.' })
    ).body;
    const closest = headsets.unmatched?.[0]?.closest;
    check(
      `14: no headset under 3,000; closest ${closest?.sku} at ${closest?.unitPrice}, ${closest?.aboveLimitBy} above (HS-H200, 3450, 450)`,
      closest?.sku === 'HS-H200' && closest.unitPrice === 3450 && closest.aboveLimitBy === 450,
    );
    const paper = (
      await rohan.post('/ai/assistant', { message: 'Order paper for the Pune office.' })
    ).body;
    check(
      `15: clarifying question: "${paper.clarifyingQuestion}"`,
      Boolean(paper.clarifyingQuestion) && paper.recommendations.length === 0,
    );
  }

  // ---------------------------------------------------------------- 16-18 (AI-B)
  scenario('16-18', 'Ask ProcureHub (AI-B)');
  const ask = (s, question, sessionId) =>
    s.post('/ai/knowledge/ask', { question, ...(sessionId && { sessionId }) });
  const q16 = (await ask(rohan, 'Who needs to approve an order of INR 15 lakh?')).body;
  if (q16.fallback) warn('AI-B answered with its fallback: scenario 16 only partly checked');
  check(
    `16: confidence ${q16.confidence}, source version ${q16.sources[0]?.version} (HIGH, 2026.2)`,
    q16.sources[0]?.version === '2026.2' && (q16.fallback || q16.confidence === 'HIGH'),
  );
  check(
    '16: never the expired 2025.3',
    q16.retrieved.every((r) => r.version !== '2025.3'),
  );
  const follow = (await ask(rohan, 'and above 25 lakh?', q16.sessionId)).body;
  check(
    `16: follow-up understood as "${follow.standaloneQuestion}"`,
    follow.isFollowUp && /25/.test(follow.standaloneQuestion),
  );
  const q17 = (await ask(rohan, 'Do you accept a letter of credit?')).body;
  check(
    '17: letter of credit: not found, follow-up offered',
    q17.notFound === true && q17.followUpRequired === true && q17.sources.length === 0,
  );
  const m18 = (await ask(rohan, 'What are our payment terms?')).body;
  const z18 = (await ask(anand, 'What are our payment terms?')).body;
  check(
    `18: Meridian source "${m18.sources[0]?.document}"`,
    m18.sources[0]?.document === 'Meridian Industries Trade Terms' &&
      m18.retrieved.every((r) => !r.document.startsWith('Zenith')),
  );
  check(
    `18: Zenith source "${z18.sources[0]?.document}"`,
    z18.sources[0]?.document === 'Zenith Textiles Trade Terms' &&
      z18.retrieved.every((r) => !r.document.startsWith('Meridian')),
  );
  if (!m18.fallback) check('18: Meridian answer says Net 30', /Net 30|30 days/.test(m18.answer));
  if (!z18.fallback) check('18: Zenith answer says Net 45', /Net 45|45 days/.test(z18.answer));

  console.log(`\n${passed} passed, ${failed} failed, ${warned} warnings.`);
  console.log(
    'Scenario 19 (AI off) is manual: restart the API with AI_ENABLED=false (see docs/demo-script.md).',
  );
  console.log('Run "npm run db:reset" again before the real demo.');
  if (failed) {
    console.log(`Failed: ${failures.join('; ')}`);
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(`\nThe check stopped: ${err.message}`);
  process.exit(1);
});
