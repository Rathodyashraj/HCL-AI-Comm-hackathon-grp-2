import { date, inr, randomInt, seededRandom } from './helpers.js';

// All suppliers and products are fictional.
const SUPPLIERS = {
  northstar: {
    name: 'Northstar Office Solutions Pvt Ltd',
    gstin: '36AAHCN7310Q1Z4',
    state: 'Telangana',
    email: 'orders@northstar-office.example',
    leadTimeDays: 3,
  },
  papertrail: {
    name: 'PaperTrail Stationers LLP',
    gstin: '36AAFFP2468M1Z9',
    state: 'Telangana',
    email: 'sales@papertrail.example',
    leadTimeDays: 2,
  },
  netcore: {
    name: 'NetCore Systems Pvt Ltd',
    gstin: '36AAJCN4417R1Z6',
    state: 'Telangana',
    email: 'orders@netcore.example',
    leadTimeDays: 5,
  },
  brightline: {
    name: 'Brightline Electricals Pvt Ltd',
    gstin: '27AADCB5521L1Z7',
    state: 'Maharashtra',
    email: 'sales@brightline.example',
    leadTimeDays: 6,
  },
  cleanspace: {
    name: 'CleanSpace Facility Supplies LLP',
    gstin: '29AAGFC8834H1Z2',
    state: 'Karnataka',
    email: 'orders@cleanspace.example',
    leadTimeDays: 4,
  },
};

// Contract year for all seeded prices.
const VALID_FROM = date('2026-04-01');
const VALID_TO = date('2027-03-31');

// The six brief SKUs with exact tiers (whole rupees), stock and lead times.
// tiers: [minQty, unitPrice] for Meridian. These are the only laptop, monitor, dock,
// chair, headset and paper items, so the AI-A demo answers stay predictable.
const BRIEF_ITEMS = [
  {
    sku: 'VL-14',
    name: 'Vertex Business Laptop 14',
    category: 'Laptops',
    description: '14-inch business laptop with 16 GB RAM and 512 GB SSD.',
    specifications: {
      processor: 'Intel Core i5, 13th gen',
      ram: '16 GB',
      storage: '512 GB SSD',
      display: '14-inch FHD IPS',
      weight: '1.4 kg',
      warranty: '3-year on-site',
    },
    listPrice: 62000,
    stock: 120,
    leadTimeDays: 3,
    supplier: 'northstar',
    tiers: [
      [1, 54900],
      [10, 52700],
      [50, 50500],
    ],
  },
  {
    sku: 'CV-24',
    name: 'ClearView 24 Monitor',
    category: 'Monitors',
    description: '24-inch full HD IPS monitor with height-adjustable stand.',
    specifications: {
      size: '24 inch',
      resolution: '1920 x 1080',
      panel: 'IPS',
      ports: 'HDMI, DisplayPort, USB-C',
      warranty: '3 years',
    },
    listPrice: 10900,
    stock: 85,
    leadTimeDays: 3,
    supplier: 'northstar',
    tiers: [
      [1, 9400],
      [10, 8900],
      [50, 8500],
    ],
  },
  {
    sku: 'DK-C1',
    name: 'DockPro USB-C Dock',
    category: 'Docks',
    description: 'USB-C docking station for one-cable desk setup.',
    specifications: {
      powerDelivery: '100 W',
      video: '2 x HDMI',
      ports: '3 x USB-A, 1 x USB-C, Gigabit Ethernet',
      warranty: '2 years',
    },
    listPrice: 8900,
    stock: 40,
    leadTimeDays: 3,
    supplier: 'northstar',
    tiers: [
      [1, 7900],
      [10, 7500],
      [50, 7200],
    ],
  },
  {
    sku: 'EL-T2',
    name: 'ErgoLite Task Chair',
    category: 'Chairs',
    description: 'Ergonomic mesh-back task chair with adjustable lumbar support.',
    specifications: {
      back: 'Mesh',
      lumbar: 'Adjustable',
      armrests: '3D adjustable',
      maxLoad: '120 kg',
      warranty: '5 years',
    },
    listPrice: 7400,
    stock: 12,
    leadTimeDays: 10,
    supplier: 'northstar',
    tiers: [
      [1, 6600],
      [10, 6200],
      [50, 5900],
    ],
  },
  {
    sku: 'PP-A4',
    name: 'PrintPro A4 Copier Paper',
    category: 'Paper',
    unit: 'box',
    description: 'A4 copier paper, 75 GSM, box of 5 reams (2,500 sheets).',
    specifications: { size: 'A4', weight: '75 GSM', sheetsPerBox: 2500, reamsPerBox: 5 },
    listPrice: 1190,
    stock: 860,
    leadTimeDays: 2,
    supplier: 'papertrail',
    tiers: [
      [1, 1120],
      [50, 1050],
    ],
  },
  {
    sku: 'HS-H200',
    name: 'ClearTalk H200 Headset',
    category: 'Headsets',
    description: 'USB stereo headset with noise-cancelling boom microphone.',
    specifications: {
      connection: 'USB-A',
      microphone: 'Noise-cancelling boom',
      type: 'Stereo, over-ear',
      warranty: '2 years',
    },
    listPrice: 3900,
    stock: 60,
    leadTimeDays: 5,
    supplier: 'northstar',
    tiers: [[1, 3450]],
  },
];

// Zenith Textiles has VL-14 on contract only, at its own prices (brief).
const ZENITH_TIERS = {
  'VL-14': [
    [1, 55900],
    [10, 53900],
    [50, 51900],
  ],
};

// 14 categories x 9 items = 126 filler items, so Meridian has 132 contract items in total.
// [name, list price in whole rupees]
const FILLER = [
  {
    prefix: 'KM',
    category: 'Keyboards and Mice',
    supplier: 'northstar',
    items: [
      ['Wired USB Keyboard', 650],
      ['Wireless Keyboard', 1450],
      ['Wireless Mouse', 799],
      ['Ergonomic Vertical Mouse', 2450],
      ['Keyboard and Mouse Combo', 1899],
      ['Compact Bluetooth Keyboard', 2990],
      ['Numeric Keypad', 890],
      ['Silent Click Mouse', 1150],
      ['Mouse Pad with Wrist Rest', 549],
    ],
  },
  {
    prefix: 'WC',
    category: 'Webcams and Conferencing',
    supplier: 'northstar',
    items: [
      ['HD Webcam 1080p', 3490],
      ['4K Webcam', 11900],
      ['Conference Speakerphone', 14500],
      ['Ring Light 18-inch', 2790],
      ['Webcam Privacy Cover (pack of 10)', 490],
      ['Conference Camera 4K', 48900],
      ['Wireless Presenter', 1890],
      ['Document Camera', 13900],
      ['Tripod Stand', 1290],
    ],
  },
  {
    prefix: 'CA',
    category: 'Cables and Adapters',
    supplier: 'northstar',
    items: [
      ['HDMI Cable 2 m', 399],
      ['USB-C to HDMI Adapter', 1490],
      ['USB-C Charging Cable 1 m', 599],
      ['Ethernet Cable Cat6 5 m', 349],
      ['DisplayPort Cable 2 m', 690],
      ['USB Hub 4-port', 1190],
      ['Power Extension Cord 5 m', 890],
      ['VGA to HDMI Converter', 990],
      ['Cable Organiser Kit', 650],
    ],
  },
  {
    prefix: 'NW',
    category: 'Networking',
    supplier: 'netcore',
    items: [
      ['8-port Gigabit Switch', 2490],
      ['24-port Managed Switch', 21900],
      ['Wi-Fi 6 Access Point', 11500],
      ['Wi-Fi 6 Router', 6900],
      ['Network Patch Panel 24-port', 3490],
      ['Rack Cabinet 9U', 12900],
      ['PoE Injector', 1990],
      ['Fibre Patch Cord 3 m', 790],
      ['Network Cable Tester', 1590],
    ],
  },
  {
    prefix: 'ST',
    category: 'Storage',
    supplier: 'northstar',
    items: [
      ['Portable SSD 1 TB', 8490],
      ['External HDD 2 TB', 6290],
      ['USB Flash Drive 64 GB (pack of 5)', 2490],
      ['NAS 2-bay', 24900],
      ['Internal SSD 512 GB', 4290],
      ['microSD Card 128 GB', 1390],
      ['Portable SSD 2 TB', 14900],
      ['External HDD 4 TB', 9890],
      ['USB Flash Drive 128 GB', 1190],
    ],
  },
  {
    prefix: 'PR',
    category: 'Printers and Toner',
    supplier: 'papertrail',
    items: [
      ['Mono Laser Printer', 12900],
      ['Colour Laser Printer', 32900],
      ['Multifunction Laser Printer', 24900],
      ['Black Toner Cartridge', 3890],
      ['Colour Toner Set', 15900],
      ['Label Printer', 8900],
      ['Ink Tank Printer', 13490],
      ['Document Scanner', 28900],
      ['Thermal Receipt Printer', 7490],
    ],
  },
  {
    prefix: 'PW',
    category: 'Power and UPS',
    supplier: 'brightline',
    items: [
      ['UPS 600 VA', 3290],
      ['UPS 1 kVA', 6490],
      ['Surge Protector 6-socket', 1290],
      ['Power Bank 20000 mAh', 2190],
      ['USB-C Charger 65 W', 2890],
      ['Inverter Battery 150 Ah', 15900],
      ['Spike Guard 4-socket', 690],
      ['Online UPS 3 kVA', 42900],
      ['Smart Plug', 1090],
    ],
  },
  {
    prefix: 'OF',
    category: 'Office Furniture',
    supplier: 'northstar',
    items: [
      ['Office Desk 1200 mm', 11900],
      ['Height-Adjustable Desk', 32900],
      ['Filing Cabinet 3-drawer', 13900],
      ['Bookshelf 5-tier', 7900],
      ['Meeting Table 6-seater', 28900],
      ['Mobile Pedestal 3-drawer', 8900],
      ['Visitor Bench 3-seater', 14900],
      ['Whiteboard 4 x 3 ft', 3490],
      ['Single Display Arm', 3990],
    ],
  },
  {
    prefix: 'SN',
    category: 'Stationery',
    supplier: 'papertrail',
    items: [
      ['Ball Pens (box of 50)', 290],
      ['Gel Pens (box of 20)', 340],
      ['Spiral Notebook A5 (pack of 10)', 650],
      ['Sticky Notes (pack of 12)', 480],
      ['Box File (pack of 10)', 1190],
      ['Stapler with Pins', 290],
      ['Whiteboard Markers (pack of 10)', 420],
      ['Highlighters (pack of 5)', 210],
      ['Envelopes A4 (pack of 100)', 690],
    ],
  },
  {
    prefix: 'PT',
    category: 'Pantry',
    supplier: 'cleanspace',
    items: [
      ['Coffee Beans 1 kg', 1490],
      ['Tea Bags (box of 100)', 390],
      ['Disposable Cups (pack of 500)', 690],
      ['Sugar Sachets (box of 500)', 590],
      ['Water Dispenser', 11900],
      ['Electric Kettle 1.5 L', 1590],
      ['Microwave Oven 25 L', 9490],
      ['Coffee Machine', 24900],
      ['Mini Refrigerator', 13900],
    ],
  },
  {
    prefix: 'CL',
    category: 'Cleaning and Hygiene',
    supplier: 'cleanspace',
    items: [
      ['Hand Sanitiser 5 L', 1290],
      ['Floor Cleaner 5 L', 690],
      ['Tissue Boxes (pack of 24)', 1490],
      ['Garbage Bags (pack of 100)', 490],
      ['Microfibre Cloths (pack of 20)', 790],
      ['Liquid Hand Wash 5 L', 990],
      ['Mop with Bucket', 1690],
      ['Dustbin 30 L', 890],
      ['Air Freshener (pack of 6)', 1190],
    ],
  },
  {
    prefix: 'SF',
    category: 'Safety and First Aid',
    supplier: 'cleanspace',
    items: [
      ['First Aid Kit', 1890],
      ['Fire Extinguisher 4 kg', 3490],
      ['Safety Helmet', 490],
      ['High-Visibility Vest (pack of 10)', 1990],
      ['Safety Shoes', 2490],
      ['Emergency Light', 1290],
      ['Smoke Detector', 1490],
      ['Nitrile Gloves (box of 100)', 690],
      ['Face Masks (box of 50)', 390],
    ],
  },
  {
    prefix: 'TP',
    category: 'Tablets and Phones',
    supplier: 'netcore',
    items: [
      ['Android Tablet 10-inch', 21900],
      ['Rugged Tablet Case', 2490],
      ['IP Desk Phone', 6490],
      ['Business Smartphone 128 GB', 24900],
      ['Tablet Stylus', 2990],
      ['Phone Stand', 590],
      ['Screen Protector (pack of 10)', 990],
      ['DECT Cordless Phone', 4290],
      ['Mobile Charger 25 W', 1290],
    ],
  },
  {
    prefix: 'SW',
    category: 'Software Licences',
    supplier: 'netcore',
    digital: true,
    items: [
      ['Antivirus 1-year licence', 1290],
      ['Office Suite 1-year licence', 6990],
      ['PDF Editor licence', 4490],
      ['Password Manager licence', 2190],
      ['Backup Software licence', 5490],
      ['Video Conferencing licence', 9900],
      ['Project Management licence', 7490],
      ['Design Software licence', 18900],
      ['VPN Client licence', 3290],
    ],
  },
];

/** list price x pct%, rounded to the nearest 10 rupees (integer maths only). */
const pctRounded10 = (list, pct) => Math.floor((list * pct + 500) / 1000) * 10;

function buildFillerItems() {
  const rand = seededRandom(418);
  const items = [];
  for (const group of FILLER) {
    group.items.forEach(([name, listPrice], i) => {
      const roll = rand();
      let stock;
      if (group.digital) stock = 9999;
      else if (roll < 0.05)
        stock = 0; // out of stock
      else if (roll < 0.15)
        stock = randomInt(rand, 1, 19); // low stock
      else stock = randomInt(rand, 20, 400);
      items.push({
        sku: `${group.prefix}-${101 + i}`,
        name,
        category: group.category,
        description: `${name} for office use.`,
        specifications: { warranty: group.digital ? '1-year subscription' : '1 year' },
        listPrice,
        stock,
        leadTimeDays: group.digital ? 1 : randomInt(rand, 2, 12),
        supplier: group.supplier,
        // Meridian contract: 10% off list, 13% at 10+, 16% at 50+
        tiers: [
          [1, pctRounded10(listPrice, 90)],
          [10, pctRounded10(listPrice, 87)],
          [50, pctRounded10(listPrice, 84)],
        ],
      });
    });
  }
  return items;
}

export async function seedCatalog(db, { orgs }) {
  const suppliers = {};
  for (const [key, s] of Object.entries(SUPPLIERS)) {
    suppliers[key] = await db.supplier.create({ data: s });
  }

  const allItems = [...BRIEF_ITEMS, ...buildFillerItems()];

  await db.catalogItem.createMany({
    data: allItems.map((item) => ({
      sku: item.sku,
      name: item.name,
      category: item.category,
      description: item.description,
      unit: item.unit ?? 'each',
      specifications: item.specifications,
      listPrice: inr(item.listPrice),
      stock: item.stock,
      leadTimeDays: item.leadTimeDays,
      supplierId: suppliers[item.supplier].id,
    })),
  });

  const priceRows = (org, sku, tiers) =>
    tiers.map(([minQty, unitPrice]) => ({
      organizationId: org.id,
      sku,
      minQty,
      unitPrice: inr(unitPrice),
      validFrom: VALID_FROM,
      validTo: VALID_TO,
    }));

  await db.contractPrice.createMany({
    data: [
      ...allItems.flatMap((item) => priceRows(orgs.meridian, item.sku, item.tiers)),
      ...Object.entries(ZENITH_TIERS).flatMap(([sku, tiers]) => priceRows(orgs.zenith, sku, tiers)),
    ],
  });

  return { suppliers };
}
