import crypto from 'crypto';
import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import pool from './db.js';

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  return `${salt}:${crypto.scryptSync(password, salt, 64).toString('hex')}`;
}

dotenv.config();

const app = express();
const PORT = Number(process.env.PORT) || 8000;

app.use(cors());
app.use(express.json({ limit: '10mb' }));

function parseBase64Image(dataUrl) {
  if (!dataUrl || typeof dataUrl !== 'string') return null;
  const match = dataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
  if (!match) return null;
  return {
    mime: match[1],
    buffer: Buffer.from(match[2], 'base64'),
  };
}

function formatProductRow(req, row) {
  const baseUrl = `${req.protocol}://${req.get('host')}`;
  const version = row.updated_at ? new Date(row.updated_at).getTime() : Date.now();
  return {
    id: row.id,
    sku: row.sku,
    barcode: row.barcode || null,
    name: row.name,
    active_ingredient: row.active_ingredient || null,
    drug_class: row.drug_class || null,
    manufacturer: row.manufacturer || null,
    rack_location: row.rack_location || null,
    is_ppn: Boolean(row.is_ppn ?? 1),
    category: row.group_name || row.category,
    group_id: row.group_id || null,
    group_code: row.group_code || null,
    group_name: row.group_name || row.category || null,
    subgroup_id: row.subgroup_id || null,
    subgroup_code: row.subgroup_code || null,
    subgroup_name: row.subgroup_name || null,
    buy_price: Number(row.buy_price ?? 0),
    price: Number(row.price),
    stock: Number(row.stock),
    min_stock: Number(row.min_stock ?? 10),
    max_stock: Number(row.max_stock ?? 100),
    unit_id: row.unit_id || null,
    unit_code: row.unit_code || 'PCS',
    unit_name: row.unit_name || 'Pieces / Buah',
    purchase_unit_id: row.purchase_unit_id || null,
    purchase_unit_code: row.purchase_unit_code || null,
    conversion_qty: Number(row.conversion_qty ?? 1),
    image: row.has_blob
      ? `${baseUrl}/api/v1/products/${row.id}/image?v=${version}`
      : row.image || null,
  };
}

// Health check & test koneksi MySQL Laragon
app.get('/api/v1/health', async (_req, res) => {
  try {
    await pool.query('SELECT 1');
    res.json({ status: 'ok', database: 'connected (MySQL Laragon)' });
  } catch (error) {
    res.status(500).json({ status: 'error', message: error.message });
  }
});

// ==================== PRODUCTS ====================
const PRODUCT_SELECT = `
  SELECT p.id, p.sku, p.barcode, p.name, p.active_ingredient, p.drug_class, p.manufacturer,
         p.rack_location, p.is_ppn, p.category, p.group_id, p.subgroup_id,
         g.code AS group_code, g.name AS group_name,
         sg.code AS subgroup_code, sg.name AS subgroup_name,
         COALESCE(pd.buy_price, 0) AS buy_price,
         COALESCE(pd.price, 0) AS price, COALESCE(pd.stock, 0) AS stock,
         COALESCE(pd.min_stock, 10) AS min_stock, COALESCE(pd.max_stock, 100) AS max_stock,
         p.unit_id, u.code AS unit_code, u.name AS unit_name,
         p.purchase_unit_id, pu.code AS purchase_unit_code, p.conversion_qty,
         p.image, (p.image_blob IS NOT NULL) AS has_blob, p.updated_at
  FROM products p
  LEFT JOIN productsdetail pd ON pd.product_id = p.id
  LEFT JOIN item_groups g ON g.id = p.group_id
  LEFT JOIN item_subgroups sg ON sg.id = p.subgroup_id
  LEFT JOIN units u ON u.id = p.unit_id
  LEFT JOIN units pu ON pu.id = p.purchase_unit_id
`;

app.get('/api/v1/products', async (req, res) => {
  try {
    const [rows] = await pool.query(`${PRODUCT_SELECT} ORDER BY p.id DESC`);
    res.json(rows.map((row) => formatProductRow(req, row)));
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

app.get('/api/v1/products/:id/image', async (req, res) => {
  try {
    const [rows] = await pool.query('SELECT image_blob, image_mime FROM products WHERE id = ?', [
      req.params.id,
    ]);
    if (!rows.length || !rows[0].image_blob) {
      return res.status(404).send('Image not found');
    }
    res.setHeader('Content-Type', rows[0].image_mime || 'image/jpeg');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    return res.send(rows[0].image_blob);
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
});

app.post('/api/v1/products', async (req, res) => {
  const {
    sku,
    barcode,
    name,
    category,
    group_id,
    subgroup_id,
    price,
    stock,
    unit_id,
    image,
    image_base64,
  } = req.body;
  const parsed = parseBase64Image(image_base64);
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [result] = await conn.query(
      'INSERT INTO products (sku, barcode, name, category, group_id, subgroup_id, unit_id, image, image_blob, image_mime) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [
        sku,
        barcode ? String(barcode).trim() : null,
        name,
        category || 'Umum',
        group_id ? Number(group_id) : null,
        subgroup_id ? Number(subgroup_id) : null,
        unit_id ? Number(unit_id) : null,
        image || null,
        parsed ? parsed.buffer : null,
        parsed ? parsed.mime : null,
      ]
    );
    await conn.query('INSERT INTO productsdetail (product_id, price, stock) VALUES (?, ?, ?)', [
      result.insertId,
      Number(price) || 0,
      Number(stock) || 0,
    ]);
    await conn.commit();
    const [rows] = await pool.query(`${PRODUCT_SELECT} WHERE p.id = ?`, [result.insertId]);
    res.status(201).json(formatProductRow(req, rows[0]));
  } catch (error) {
    await conn.rollback();
    res.status(400).json({ message: error.message });
  } finally {
    conn.release();
  }
});

app.put('/api/v1/products/:id', async (req, res) => {
  const {
    sku,
    barcode,
    name,
    category,
    group_id,
    subgroup_id,
    price,
    stock,
    unit_id,
    image,
    image_base64,
  } = req.body;
  const parsed = parseBase64Image(image_base64);
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    if (parsed) {
      await conn.query(
        'UPDATE products SET sku = ?, barcode = ?, name = ?, category = ?, group_id = ?, subgroup_id = ?, unit_id = ?, image = ?, image_blob = ?, image_mime = ? WHERE id = ?',
        [
          sku,
          barcode ? String(barcode).trim() : null,
          name,
          category || 'Umum',
          group_id ? Number(group_id) : null,
          subgroup_id ? Number(subgroup_id) : null,
          unit_id ? Number(unit_id) : null,
          image || null,
          parsed.buffer,
          parsed.mime,
          req.params.id,
        ]
      );
    } else {
      await conn.query(
        'UPDATE products SET sku = ?, barcode = ?, name = ?, category = ?, group_id = ?, subgroup_id = ?, unit_id = ?, image = COALESCE(?, image) WHERE id = ?',
        [
          sku,
          barcode ? String(barcode).trim() : null,
          name,
          category || 'Umum',
          group_id ? Number(group_id) : null,
          subgroup_id ? Number(subgroup_id) : null,
          unit_id ? Number(unit_id) : null,
          image || null,
          req.params.id,
        ]
      );
    }
    if (price !== undefined || stock !== undefined) {
      await conn.query(
        `INSERT INTO productsdetail (product_id, price, stock)
         VALUES (?, ?, ?)
         ON DUPLICATE KEY UPDATE
           price = COALESCE(?, price),
           stock = COALESCE(?, stock)`,
        [
          req.params.id,
          price !== undefined ? Number(price) || 0 : 0,
          stock !== undefined ? Number(stock) || 0 : 0,
          price !== undefined ? Number(price) || 0 : null,
          stock !== undefined ? Number(stock) || 0 : null,
        ]
      );
    }
    await conn.commit();
    const [rows] = await pool.query(`${PRODUCT_SELECT} WHERE p.id = ?`, [req.params.id]);
    res.json(formatProductRow(req, rows[0]));
  } catch (error) {
    await conn.rollback();
    res.status(400).json({ message: error.message });
  } finally {
    conn.release();
  }
});

app.put('/api/v1/products/:id/stock-limits', async (req, res) => {
  const minStock = Number(req.body.min_stock);
  const maxStock = Number(req.body.max_stock);
  if (Number.isNaN(minStock) || Number.isNaN(maxStock) || minStock < 0 || maxStock < minStock) {
    return res
      .status(400)
      .json({ message: 'Batas stok tidak valid (Max Stok harus >= Min Stok dan >= 0)' });
  }
  try {
    await pool.query(
      'INSERT INTO productsdetail (product_id, min_stock, max_stock) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE min_stock = VALUES(min_stock), max_stock = VALUES(max_stock)',
      [req.params.id, minStock, maxStock]
    );
    const [rows] = await pool.query(`${PRODUCT_SELECT} WHERE p.id = ?`, [req.params.id]);
    return res.json(formatProductRow(req, rows[0]));
  } catch (error) {
    return res.status(400).json({ message: error.message });
  }
});

app.delete('/api/v1/products/:id', async (req, res) => {
  try {
    await pool.query('DELETE FROM products WHERE id = ?', [req.params.id]);
    res.json({ deleted: true });
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
});

// ==================== CUSTOMERS ====================
app.get('/api/v1/customers', async (_req, res) => {
  try {
    const [rows] = await pool.query('SELECT * FROM customers ORDER BY id DESC');
    res.json(rows);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

app.post('/api/v1/customers', async (req, res) => {
  const { code, name, email, phone, city, segment } = req.body;
  try {
    const [result] = await pool.query(
      'INSERT INTO customers (code, name, email, phone, city, segment) VALUES (?, ?, ?, ?, ?, ?)',
      [code, name, email, phone || '-', city || '-', segment || 'Baru']
    );
    const [rows] = await pool.query('SELECT * FROM customers WHERE id = ?', [result.insertId]);
    res.status(201).json(rows[0]);
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
});

app.put('/api/v1/customers/:id', async (req, res) => {
  const { name, email, phone, city, segment } = req.body;
  try {
    await pool.query(
      'UPDATE customers SET name = ?, email = ?, phone = ?, city = ?, segment = ? WHERE id = ?',
      [name, email, phone || '-', city || '-', segment || 'Baru', req.params.id]
    );
    const [rows] = await pool.query('SELECT * FROM customers WHERE id = ?', [req.params.id]);
    res.json(rows[0]);
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
});

app.delete('/api/v1/customers/:id', async (req, res) => {
  try {
    await pool.query('DELETE FROM customers WHERE id = ?', [req.params.id]);
    res.json({ deleted: true });
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
});

// ==================== WILAYAH INDONESIA (TABEL LOKAL E_COMMERCE) ====================
app.get('/api/v1/wilayah/provinsi', async (_req, res) => {
  try {
    const [rows] = await pool.query('SELECT id, kode, nama FROM wilayah_provinsi ORDER BY nama ASC');
    res.json(rows);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

app.get('/api/v1/wilayah/kabupaten', async (req, res) => {
  const { provinsi_id } = req.query;
  if (!provinsi_id) return res.json([]);
  try {
    const [rows] = await pool.query(
      'SELECT id, provinsi_id, kode, nama, tipe FROM wilayah_kabupaten WHERE provinsi_id = ? ORDER BY nama ASC',
      [Number(provinsi_id)]
    );
    res.json(rows);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

app.get('/api/v1/wilayah/kecamatan', async (req, res) => {
  const { kabupaten_id } = req.query;
  if (!kabupaten_id) return res.json([]);
  try {
    const [rows] = await pool.query(
      'SELECT id, kabupaten_id, kode, nama FROM wilayah_kecamatan WHERE kabupaten_id = ? ORDER BY nama ASC',
      [Number(kabupaten_id)]
    );
    res.json(rows);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

app.get('/api/v1/wilayah/desa', async (req, res) => {
  const { kecamatan_id } = req.query;
  if (!kecamatan_id) return res.json([]);
  try {
    const [rows] = await pool.query(
      'SELECT id, kecamatan_id, kode, nama, tipe, kode_pos FROM wilayah_desa WHERE kecamatan_id = ? ORDER BY nama ASC',
      [Number(kecamatan_id)]
    );
    res.json(rows);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// ==================== MEMBER REGISTRATION, LOGIN & ADMIN VERIFICATION ====================
app.post('/api/v1/member/register', async (req, res) => {
  const { name, phone, email, address, password } = req.body;
  if (!name || !phone || !password) {
    return res.status(400).json({ message: 'Nama, No. HP, dan Password wajib diisi' });
  }
  const cleanPhone = String(phone).trim();
  try {
    const [existing] = await pool.query('SELECT id FROM customers WHERE phone = ? LIMIT 1', [
      cleanPhone,
    ]);
    if (existing.length > 0) {
      return res.status(400).json({ message: 'Nomor HP ini sudah terdaftar sebagai member' });
    }
    const year = new Date().getFullYear();
    const [[cnt]] = await pool.query('SELECT COUNT(*) AS c FROM customers');
    const memberCode = `MBR-${year}-${String(Number(cnt.c) + 1).padStart(4, '0')}`;

    const [result] = await pool.query(
      `INSERT INTO customers (member_code, name, phone, email, address, password_hash, verification_status)
       VALUES (?, ?, ?, ?, ?, ?, 'Pending')`,
      [
        memberCode,
        String(name).trim(),
        cleanPhone,
        email?.trim() || null,
        address?.trim() || null,
        hashPassword(String(password)),
      ]
    );
    return res.status(201).json({
      id: result.insertId,
      member_code: memberCode,
      name: String(name).trim(),
      phone: cleanPhone,
      verification_status: 'Pending',
    });
  } catch (error) {
    return res.status(400).json({ message: error.message });
  }
});

app.post('/api/v1/member/login', async (req, res) => {
  const { phone, password } = req.body;
  if (!phone || !password) {
    return res.status(400).json({ message: 'No. HP dan password wajib diisi' });
  }
  try {
    const [rows] = await pool.query(
      'SELECT id, member_code, name, phone, email, address, password_hash, verification_status FROM customers WHERE phone = ? LIMIT 1',
      [String(phone).trim()]
    );
    if (!rows.length || !verifyPassword(String(password), rows[0].password_hash)) {
      return res.status(401).json({ message: 'No. HP atau password salah' });
    }
    const member = rows[0];
    if (member.verification_status === 'Pending') {
      return res.status(403).json({
        message: 'Akun Anda sedang menunggu verifikasi Admin Apotek. Silakan tunggu konfirmasi.',
      });
    }
    if (member.verification_status === 'Rejected') {
      return res.status(403).json({
        message: 'Maaf, pendaftaran akun member Anda ditolak oleh Admin Apotek.',
      });
    }
    return res.json({
      id: member.id,
      member_code: member.member_code,
      name: member.name,
      phone: member.phone,
      email: member.email,
      address: member.address,
      verification_status: member.verification_status,
    });
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
});

app.put('/api/v1/customers/:id/verify', async (req, res) => {
  const { status } = req.body;
  if (!['Verified', 'Rejected', 'Pending'].includes(status)) {
    return res.status(400).json({ message: 'Status verifikasi tidak valid' });
  }
  try {
    await pool.query(
      'UPDATE customers SET verification_status = ?, verified_at = ? WHERE id = ?',
      [status, status === 'Verified' ? new Date() : null, req.params.id]
    );
    const [rows] = await pool.query('SELECT * FROM customers WHERE id = ?', [req.params.id]);
    res.json(rows[0]);
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
});

// ==================== MEMBER ONLINE ORDERS ====================
app.get('/api/v1/member/orders', async (req, res) => {
  try {
    const { customer_id } = req.query;
    const whereClause = customer_id ? 'WHERE mo.customer_id = ?' : '';
    const params = customer_id ? [Number(customer_id)] : [];

    const [orders] = await pool.query(
      `SELECT mo.*, c.name AS customer_name, c.phone AS customer_phone, c.member_code
       FROM member_orders mo
       JOIN customers c ON c.id = mo.customer_id
       ${whereClause}
       ORDER BY mo.id DESC`,
      params
    );
    const [items] = await pool.query('SELECT * FROM member_order_items ORDER BY id ASC');
    const itemsByOrder = items.reduce((acc, it) => {
      if (!acc[it.order_id]) acc[it.order_id] = [];
      acc[it.order_id].push({
        ...it,
        qty: Number(it.qty),
        price: Number(it.price),
        subtotal: Number(it.subtotal),
      });
      return acc;
    }, {});

    res.json(
      orders.map((o) => ({
        ...o,
        total_amount: Number(o.total_amount),
        items: itemsByOrder[o.id] || [],
      }))
    );
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

app.post('/api/v1/member/orders', async (req, res) => {
  const { customer_id, delivery_method, payment_method, delivery_address, notes, items } = req.body;
  if (!customer_id || !Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ message: 'Data pelanggan dan minimal 1 produk wajib diisi' });
  }

  const conn = await pool.getConnection();
  try {
    const [[cust]] = await conn.query(
      'SELECT id, verification_status FROM customers WHERE id = ? LIMIT 1',
      [Number(customer_id)]
    );
    if (!cust) {
      return res.status(404).json({ message: 'Akun member tidak ditemukan' });
    }
    if (cust.verification_status !== 'Verified') {
      return res.status(403).json({
        message: 'Akun Anda belum terverifikasi Admin Apotek sehingga belum dapat membuat pesanan.',
      });
    }

    await conn.beginTransaction();
    const year = new Date().getFullYear();
    const [[cnt]] = await conn.query('SELECT COUNT(*) AS c FROM member_orders');
    const orderNumber = `ORD-${year}-${String(Number(cnt.c) + 1).padStart(4, '0')}`;

    const totalAmount = items.reduce(
      (sum, it) => sum + (Number(it.qty) || 0) * (Number(it.price) || 0),
      0
    );

    const [orderRes] = await conn.query(
      `INSERT INTO member_orders
        (order_number, customer_id, delivery_method, payment_method, delivery_address, notes, total_amount, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'Menunggu Konfirmasi')`,
      [
        orderNumber,
        Number(customer_id),
        delivery_method || 'Ambil di Apotek',
        payment_method || 'Tunai / COD',
        delivery_address?.trim() || null,
        notes?.trim() || null,
        totalAmount,
      ]
    );
    const orderId = orderRes.insertId;

    for (const it of items) {
      const qty = Math.max(1, Number(it.qty) || 1);
      const price = Number(it.price) || 0;
      await conn.query(
        `INSERT INTO member_order_items
          (order_id, product_id, product_name, unit_code, qty, price, subtotal)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [orderId, Number(it.product_id), it.product_name, it.unit_code || 'PCS', qty, price, qty * price]
      );
    }

    await conn.commit();
    return res.status(201).json({ id: orderId, order_number: orderNumber, total_amount: totalAmount });
  } catch (error) {
    await conn.rollback();
    return res.status(400).json({ message: error.message });
  } finally {
    conn.release();
  }
});

app.put('/api/v1/member/orders/:id/status', async (req, res) => {
  const { status } = req.body;
  if (!['Menunggu Konfirmasi', 'Diproses', 'Selesai', 'Dibatalkan'].includes(status)) {
    return res.status(400).json({ message: 'Status pesanan tidak valid' });
  }

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [[existing]] = await conn.query('SELECT status FROM member_orders WHERE id = ?', [
      req.params.id,
    ]);
    if (!existing) {
      await conn.rollback();
      return res.status(404).json({ message: 'Pesanan tidak ditemukan' });
    }

    await conn.query('UPDATE member_orders SET status = ? WHERE id = ?', [status, req.params.id]);

    // Potong stok saat pesanan berubah menjadi Selesai (hanya sekali)
    if (status === 'Selesai' && existing.status !== 'Selesai') {
      const [items] = await conn.query(
        'SELECT product_id, qty FROM member_order_items WHERE order_id = ?',
        [req.params.id]
      );
      for (const it of items) {
        await conn.query(
          'UPDATE productsdetail SET stock = GREATEST(stock - ?, 0) WHERE product_id = ?',
          [Number(it.qty) || 0, Number(it.product_id)]
        );
      }
    }

    await conn.commit();
    res.json({ id: Number(req.params.id), status });
  } catch (error) {
    await conn.rollback();
    res.status(400).json({ message: error.message });
  } finally {
    conn.release();
  }
});

// ==================== TRANSACTIONS ====================
app.get('/api/v1/transactions', async (_req, res) => {
  try {
    const [transactions] = await pool.query('SELECT * FROM transactions ORDER BY created_at DESC');
    const [items] = await pool.query('SELECT * FROM transaction_items');

    const itemsByTrx = items.reduce((acc, item) => {
      if (!acc[item.transaction_id]) acc[item.transaction_id] = [];
      acc[item.transaction_id].push({
        name: item.product_name,
        qty: item.qty,
        price: Number(item.price),
      });
      return acc;
    }, {});

    const result = transactions.map((trx) => {
      const lineItems = itemsByTrx[trx.id] || [];
      return {
        dbId: trx.id,
        id: trx.invoice_number,
        customer: trx.customer_name,
        date: trx.created_at,
        items: lineItems.reduce((sum, i) => sum + i.qty, 0),
        total: Number(trx.total),
        payment: trx.payment_method,
        status: trx.status,
        lineItems,
      };
    });

    res.json(result);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

app.patch('/api/v1/transactions/:id/status', async (req, res) => {
  const { status } = req.body;
  try {
    await pool.query('UPDATE transactions SET status = ? WHERE invoice_number = ? OR id = ?', [
      status,
      req.params.id,
      req.params.id,
    ]);
    res.json({ updated: true, status });
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
});

app.post('/api/v1/transactions', async (req, res) => {
  const {
    invoice_number,
    customer_name,
    subtotal,
    discount_percent,
    discount_amount,
    tax_amount,
    total,
    payment_method,
    items,
  } = req.body;

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const [trxResult] = await conn.query(
      `INSERT INTO transactions
        (invoice_number, customer_name, subtotal, discount_percent, discount_amount, tax_amount, total, payment_method, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Selesai')`,
      [
        invoice_number,
        customer_name || 'Pelanggan Umum',
        subtotal,
        discount_percent || 0,
        discount_amount || 0,
        tax_amount || 0,
        total,
        payment_method || 'QRIS',
      ]
    );

    const transactionId = trxResult.insertId;

    for (const item of items || []) {
      await conn.query(
        `INSERT INTO transaction_items (transaction_id, product_id, product_name, qty, price, subtotal)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [transactionId, item.product_id || null, item.name, item.qty, item.price, item.qty * item.price]
      );

      if (item.product_id) {
        await conn.query(
          'UPDATE productsdetail SET stock = GREATEST(stock - ?, 0) WHERE product_id = ?',
          [item.qty, item.product_id]
        );
      }
    }

    await conn.commit();
    res.status(201).json({ id: transactionId, invoice_number });
  } catch (error) {
    await conn.rollback();
    res.status(400).json({ message: error.message });
  } finally {
    conn.release();
  }
});

function verifyPassword(password, storedHash) {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, key] = storedHash.split(':');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return crypto.timingSafeEqual(Buffer.from(key, 'hex'), Buffer.from(derived, 'hex'));
}

// ==================== AUTH ====================
app.get('/api/v1/auth/quick-users', async (req, res) => {
  try {
    const [rows] = await pool.query(
      `SELECT id, username, name, role
       FROM users
       WHERE status = 'Aktif' AND username IS NOT NULL AND username != ''
       ORDER BY id ASC`
    );
    return res.json(rows);
  } catch (error) {
    return res.status(500).json({ message: 'Gagal memuat daftar pengguna', error: error.message });
  }
});

app.post('/api/v1/auth/login', async (req, res) => {
  const { username, email, password } = req.body;
  const loginId = String(username || email || '').trim();
  if (!loginId || !password) {
    return res.status(400).json({ message: 'Username dan password wajib diisi' });
  }
  try {
    const [rows] = await pool.query(
      `SELECT u.id, u.username, u.name, u.email, u.password_hash, u.role, u.org_id, u.status,
              o.code AS org_code, o.name AS org_name, o.org_type
       FROM users u
       LEFT JOIN organizations o ON o.id = u.org_id
       WHERE u.username = ? LIMIT 1`,
      [loginId]
    );
    if (!rows.length) {
      return res.status(401).json({ message: 'Username atau password salah' });
    }
    const user = rows[0];
    if (user.status !== 'Aktif') {
      return res.status(403).json({ message: 'Akun Anda sedang nonaktif. Hubungi Administrator.' });
    }
    if (!verifyPassword(String(password), user.password_hash)) {
      return res.status(401).json({ message: 'Username atau password salah' });
    }
    await pool.query('UPDATE users SET last_login = NOW() WHERE id = ?', [user.id]);
    const [accessRows] = await pool.query(
      'SELECT org_id FROM user_org_access WHERE user_id = ?',
      [user.id]
    );
    return res.json({
      id: user.id,
      username: user.username || String(user.email).split('@')[0],
      name: user.name,
      email: user.email,
      role: user.role,
      org_id: user.org_id || null,
      org_code: user.org_code || null,
      org_name: user.org_name || null,
      org_type: user.org_type || null,
      allowed_org_ids: accessRows.map((r) => Number(r.org_id)),
      status: user.status,
    });
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
});

// ==================== ROLE PERMISSIONS (RBAC) ====================
app.get('/api/v1/role-permissions', async (_req, res) => {
  try {
    const [rows] = await pool.query('SELECT role, allowed_paths FROM role_permissions');
    const map = {};
    for (const row of rows) {
      try {
        map[row.role] = JSON.parse(row.allowed_paths);
      } catch {
        map[row.role] = [];
      }
    }
    res.json(map);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

app.put('/api/v1/role-permissions/:role', async (req, res) => {
  const { role } = req.params;
  const { allowed_paths } = req.body;
  if (role === 'Admin') {
    return res.status(400).json({ message: 'Peran Admin secara permanen memiliki akses penuh.' });
  }
  if (!Array.isArray(allowed_paths)) {
    return res.status(400).json({ message: 'allowed_paths harus berupa array' });
  }
  try {
    await pool.query(
      `INSERT INTO role_permissions (role, allowed_paths)
       VALUES (?, ?)
       ON DUPLICATE KEY UPDATE allowed_paths = VALUES(allowed_paths)`,
      [role, JSON.stringify(allowed_paths)]
    );
    res.json({ role, allowed_paths });
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
});

// ==================== ADMIN: BACKUP & RESET DATABASE ====================
const RESET_TARGET_MAP = {
  products: ['productsdetail', 'products'],
  product_price_periods: ['product_price_periods'],
  suppliers: ['suppliers'],
  customers: ['customers'],
  warehouses: ['warehouses'],
  users_non_admin: ['__USERS_NON_ADMIN__'],
  item_groups: ['item_groups'],
  item_subgroups: ['item_subgroups'],
  units: ['units'],
  unit_conversions: ['unit_conversions'],
  purchase_requests: ['purchase_request_items', 'purchase_requests'],
  purchase_orders: ['purchase_order_items', 'purchase_orders'],
  goods_receipts: ['goods_receipt_items', 'goods_receipts'],
  po_returns: ['po_return_items', 'po_returns'],
  stock_mutations: ['stock_mutation_items', 'stock_mutations'],
  transactions: ['transaction_items', 'transactions'],
  petty_cash: ['petty_cash_transactions'],
  ap_bills: ['ap_bills'],
  ap_payments: ['ap_payments'],
};

app.get('/api/v1/admin/backup-database', async (_req, res) => {
  try {
    const [tables] = await pool.query('SHOW TABLES');
    const tableKey = Object.keys(tables[0] || {})[0];
    const backup = {
      exported_at: new Date().toISOString(),
      database: process.env.DB_NAME || 'e_commerce',
      tables: {},
    };
    for (const row of tables) {
      const tableName = row[tableKey];
      const [rows] = await pool.query(`SELECT * FROM \`${tableName}\``);
      backup.tables[tableName] = rows;
    }
    res.setHeader('Content-Type', 'application/json');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="backup_sis_apotek_${new Date().toISOString().slice(0, 10)}.json"`
    );
    res.send(JSON.stringify(backup, null, 2));
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

app.post('/api/v1/admin/reset-database', async (req, res) => {
  const { targets } = req.body;
  if (!Array.isArray(targets) || targets.length === 0) {
    return res.status(400).json({ message: 'Pilih minimal 1 data yang akan di-reset' });
  }

  const conn = await pool.getConnection();
  const cleared = [];
  try {
    await conn.query('SET FOREIGN_KEY_CHECKS = 0');
    for (const targetKey of targets) {
      const sqlTargets = RESET_TARGET_MAP[targetKey];
      if (!sqlTargets) continue;
      for (const tbl of sqlTargets) {
        if (tbl === '__USERS_NON_ADMIN__') {
          await conn.query("DELETE FROM users WHERE role <> 'Admin'");
          cleared.push('users (non-admin)');
        } else {
          const [exists] = await conn.query('SHOW TABLES LIKE ?', [tbl]);
          if (exists.length > 0) {
            await conn.query(`TRUNCATE TABLE \`${tbl}\``);
            cleared.push(tbl);
          }
        }
      }
    }
    await conn.query('SET FOREIGN_KEY_CHECKS = 1');
    res.json({ success: true, cleared });
  } catch (error) {
    await conn.query('SET FOREIGN_KEY_CHECKS = 1').catch(() => {});
    res.status(400).json({ message: error.message });
  } finally {
    conn.release();
  }
});

// ==================== ORGANIZATIONS (SETUP ORGANISASI / CABANG) ====================
app.get('/api/v1/organizations', async (_req, res) => {
  try {
    const [rows] = await pool.query(
      `SELECT o.*, p.code AS parent_code, p.name AS parent_name
       FROM organizations o
       LEFT JOIN organizations p ON p.id = o.parent_id
       ORDER BY (o.parent_id IS NOT NULL) ASC, o.id ASC`
    );
    res.json(rows);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

app.post('/api/v1/organizations', async (req, res) => {
  const { code, name, org_type, parent_id, address, phone, status } = req.body;
  if (!code || !name) {
    return res.status(400).json({ message: 'Kode dan Nama Organisasi wajib diisi' });
  }
  try {
    const [result] = await pool.query(
      `INSERT INTO organizations (code, name, org_type, parent_id, address, phone, status)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        String(code).trim().toUpperCase(),
        String(name).trim(),
        org_type || 'CABANG',
        parent_id ? Number(parent_id) : null,
        address?.trim() || null,
        phone?.trim() || null,
        status || 'Aktif',
      ]
    );
    const [rows] = await pool.query('SELECT * FROM organizations WHERE id = ?', [result.insertId]);
    res.status(201).json(rows[0]);
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
});

app.put('/api/v1/organizations/:id', async (req, res) => {
  const { code, name, org_type, parent_id, address, phone, status } = req.body;
  if (!code || !name) {
    return res.status(400).json({ message: 'Kode dan Nama Organisasi wajib diisi' });
  }
  try {
    await pool.query(
      `UPDATE organizations
       SET code = ?, name = ?, org_type = ?, parent_id = ?, address = ?, phone = ?, status = ?
       WHERE id = ?`,
      [
        String(code).trim().toUpperCase(),
        String(name).trim(),
        org_type || 'CABANG',
        parent_id ? Number(parent_id) : null,
        address?.trim() || null,
        phone?.trim() || null,
        status || 'Aktif',
        req.params.id,
      ]
    );
    const [rows] = await pool.query('SELECT * FROM organizations WHERE id = ?', [req.params.id]);
    res.json(rows[0]);
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
});

app.delete('/api/v1/organizations/:id', async (req, res) => {
  try {
    const [children] = await pool.query(
      'SELECT COUNT(*) AS cnt FROM organizations WHERE parent_id = ?',
      [req.params.id]
    );
    if (Number(children[0].cnt) > 0) {
      return res.status(400).json({
        message: 'Tidak dapat menghapus organisasi yang masih memiliki unit/cabang di bawahnya.',
      });
    }
    await pool.query('UPDATE users SET org_id = NULL WHERE org_id = ?', [req.params.id]);
    await pool.query('DELETE FROM organizations WHERE id = ?', [req.params.id]);
    res.json({ success: true });
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
});

// ==================== USER ORG ACCESS (DETAIL AKSES CABANG) ====================
app.get('/api/v1/users/:id/org-access', async (req, res) => {
  try {
    const [rows] = await pool.query('SELECT org_id FROM user_org_access WHERE user_id = ?', [
      req.params.id,
    ]);
    res.json(rows.map((r) => Number(r.org_id)));
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

app.put('/api/v1/users/:id/org-access', async (req, res) => {
  const { org_ids } = req.body;
  if (!Array.isArray(org_ids)) {
    return res.status(400).json({ message: 'org_ids harus berupa array' });
  }
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    await conn.query('DELETE FROM user_org_access WHERE user_id = ?', [req.params.id]);
    for (const orgId of org_ids) {
      await conn.query('INSERT IGNORE INTO user_org_access (user_id, org_id) VALUES (?, ?)', [
        Number(req.params.id),
        Number(orgId),
      ]);
    }
    await conn.commit();
    res.json({ user_id: Number(req.params.id), org_ids: org_ids.map(Number) });
  } catch (error) {
    await conn.rollback();
    res.status(400).json({ message: error.message });
  } finally {
    conn.release();
  }
});

// ==================== SDM: MASTER REFERENSI (SETUP SDM) ====================
app.get('/api/v1/sdm-masters', async (req, res) => {
  try {
    const { category } = req.query;
    const whereClause = category ? 'WHERE category = ?' : '';
    const params = category ? [String(category)] : [];
    const [rows] = await pool.query(
      `SELECT * FROM sdm_masters ${whereClause} ORDER BY category ASC, id ASC`,
      params
    );
    res.json(rows);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

app.post('/api/v1/sdm-masters', async (req, res) => {
  const { category, code, name, status } = req.body;
  if (!category || !code || !name) {
    return res.status(400).json({ message: 'Kategori, kode, dan nama wajib diisi' });
  }
  try {
    const [result] = await pool.query(
      'INSERT INTO sdm_masters (category, code, name, status) VALUES (?, ?, ?, ?)',
      [String(category), String(code).trim().toUpperCase(), String(name).trim(), status || 'Aktif']
    );
    const [rows] = await pool.query('SELECT * FROM sdm_masters WHERE id = ?', [result.insertId]);
    res.status(201).json(rows[0]);
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
});

app.put('/api/v1/sdm-masters/:id', async (req, res) => {
  const { code, name, status } = req.body;
  if (!code || !name) {
    return res.status(400).json({ message: 'Kode dan nama wajib diisi' });
  }
  try {
    await pool.query('UPDATE sdm_masters SET code = ?, name = ?, status = ? WHERE id = ?', [
      String(code).trim().toUpperCase(),
      String(name).trim(),
      status || 'Aktif',
      req.params.id,
    ]);
    const [rows] = await pool.query('SELECT * FROM sdm_masters WHERE id = ?', [req.params.id]);
    res.json(rows[0]);
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
});

// ==================== SDM: DATA KARYAWAN APOTEK ====================
app.get('/api/v1/employees', async (_req, res) => {
  try {
    const [rows] = await pool.query(
      `SELECT e.*, o.code AS org_code, o.name AS org_name
       FROM employees e
       LEFT JOIN organizations o ON o.id = e.org_id
       ORDER BY e.id DESC`
    );
    res.json(rows);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

app.post('/api/v1/employees', async (req, res) => {
  const {
    nik,
    name,
    position,
    department,
    org_id,
    str_sipa_no,
    phone,
    email,
    join_date,
    employment_type,
    status,
    photo_base64,
    ktp_no,
    birth_place,
    birth_date,
    gender,
    marital_status,
    education,
    provinsi_id,
    kabupaten_id,
    kecamatan_id,
    desa_id,
    address,
    bank_name,
    bank_account,
    bank_holder,
    documents_json,
  } = req.body;
  if (!name || !position) {
    return res.status(400).json({ message: 'Nama lengkap dan jabatan wajib diisi' });
  }
  try {
    let finalNik = nik?.trim().toUpperCase();
    if (!finalNik) {
      const now = new Date();
      const ym = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}`;
      const [[cnt]] = await pool.query('SELECT COUNT(*) AS c FROM employees');
      finalNik = `NF.${ym}.${String(Number(cnt.c) + 1).padStart(4, '0')}`;
    }
    const [result] = await pool.query(
      `INSERT INTO employees
        (nik, name, position, department, org_id, str_sipa_no, phone, email, join_date,
         employment_type, status, photo_base64, ktp_no, birth_place, birth_date, gender,
         marital_status, education, provinsi_id, kabupaten_id, kecamatan_id, desa_id,
         address, bank_name, bank_account, bank_holder, documents_json)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        finalNik,
        name.trim(),
        position.trim(),
        department?.trim() || 'Operasional',
        org_id ? Number(org_id) : null,
        str_sipa_no?.trim() || null,
        phone?.trim() || null,
        email?.trim() || null,
        join_date ? String(join_date).slice(0, 10) : null,
        employment_type || 'Tetap',
        status || 'Aktif',
        photo_base64 || null,
        ktp_no?.trim() || null,
        birth_place?.trim() || null,
        birth_date ? String(birth_date).slice(0, 10) : null,
        gender || 'Laki-laki',
        marital_status || 'Belum Menikah',
        education || null,
        provinsi_id ? Number(provinsi_id) : null,
        kabupaten_id ? Number(kabupaten_id) : null,
        kecamatan_id ? Number(kecamatan_id) : null,
        desa_id ? Number(desa_id) : null,
        address?.trim() || null,
        bank_name?.trim() || null,
        bank_account?.trim() || null,
        bank_holder?.trim() || null,
        documents_json ? (typeof documents_json === 'string' ? documents_json : JSON.stringify(documents_json)) : null,
      ]
    );
    const [rows] = await pool.query(
      `SELECT e.*, o.code AS org_code, o.name AS org_name
       FROM employees e
       LEFT JOIN organizations o ON o.id = e.org_id
       WHERE e.id = ?`,
      [result.insertId]
    );
    res.status(201).json(rows[0]);
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
});

app.put('/api/v1/employees/:id', async (req, res) => {
  const {
    nik,
    name,
    position,
    department,
    org_id,
    str_sipa_no,
    phone,
    email,
    join_date,
    employment_type,
    status,
    photo_base64,
    ktp_no,
    birth_place,
    birth_date,
    gender,
    marital_status,
    education,
    provinsi_id,
    kabupaten_id,
    kecamatan_id,
    desa_id,
    address,
    bank_name,
    bank_account,
    bank_holder,
    documents_json,
  } = req.body;
  try {
    await pool.query(
      `UPDATE employees
       SET nik = ?, name = ?, position = ?, department = ?, org_id = ?, str_sipa_no = ?,
           phone = ?, email = ?, join_date = ?, employment_type = ?, status = ?,
           photo_base64 = ?, ktp_no = ?, birth_place = ?, birth_date = ?, gender = ?,
           marital_status = ?, education = ?, provinsi_id = ?, kabupaten_id = ?,
           kecamatan_id = ?, desa_id = ?, address = ?, bank_name = ?, bank_account = ?,
           bank_holder = ?, documents_json = ?
       WHERE id = ?`,
      [
        nik?.trim().toUpperCase(),
        name?.trim(),
        position?.trim(),
        department?.trim() || 'Operasional',
        org_id ? Number(org_id) : null,
        str_sipa_no?.trim() || null,
        phone?.trim() || null,
        email?.trim() || null,
        join_date ? String(join_date).slice(0, 10) : null,
        employment_type || 'Tetap',
        status || 'Aktif',
        photo_base64 || null,
        ktp_no?.trim() || null,
        birth_place?.trim() || null,
        birth_date ? String(birth_date).slice(0, 10) : null,
        gender || 'Laki-laki',
        marital_status || 'Belum Menikah',
        education || null,
        provinsi_id ? Number(provinsi_id) : null,
        kabupaten_id ? Number(kabupaten_id) : null,
        kecamatan_id ? Number(kecamatan_id) : null,
        desa_id ? Number(desa_id) : null,
        address?.trim() || null,
        bank_name?.trim() || null,
        bank_account?.trim() || null,
        bank_holder?.trim() || null,
        documents_json ? (typeof documents_json === 'string' ? documents_json : JSON.stringify(documents_json)) : null,
        req.params.id,
      ]
    );
    const [rows] = await pool.query(
      `SELECT e.*, o.code AS org_code, o.name AS org_name
       FROM employees e
       LEFT JOIN organizations o ON o.id = e.org_id
       WHERE e.id = ?`,
      [req.params.id]
    );
    res.json(rows[0]);
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
});

// ==================== USERS ====================
app.get('/api/v1/users', async (req, res) => {
  try {
    const { org_id } = req.query;
    const whereClause = org_id ? 'WHERE u.org_id = ?' : '';
    const params = org_id ? [Number(org_id)] : [];
    const [rows] = await pool.query(
      `SELECT u.id, u.username, u.name, u.email, u.role, u.org_id, u.status, u.last_login, u.created_at,
              o.code AS org_code, o.name AS org_name, o.org_type
       FROM users u
       LEFT JOIN organizations o ON o.id = u.org_id
       ${whereClause}
       ORDER BY u.id ASC`,
      params
    );
    res.json(rows);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

app.post('/api/v1/users', async (req, res) => {
  const { username, name, email, password, role, org_id, status } = req.body;
  if (!name || !email || !password) {
    return res.status(400).json({ message: 'Nama, email, dan password wajib diisi' });
  }
  const cleanUsername = (username && String(username).trim()) || String(email).split('@')[0];
  try {
    const [result] = await pool.query(
      'INSERT INTO users (username, name, email, password_hash, role, org_id, status) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [
        cleanUsername,
        name,
        email,
        hashPassword(password),
        role || 'Kasir',
        org_id ? Number(org_id) : null,
        status || 'Aktif',
      ]
    );
    const [rows] = await pool.query(
      `SELECT u.id, u.username, u.name, u.email, u.role, u.org_id, u.status, u.last_login, u.created_at,
              o.code AS org_code, o.name AS org_name, o.org_type
       FROM users u
       LEFT JOIN organizations o ON o.id = u.org_id
       WHERE u.id = ?`,
      [result.insertId]
    );
    return res.status(201).json(rows[0]);
  } catch (error) {
    return res.status(400).json({ message: error.message });
  }
});

app.put('/api/v1/users/:id', async (req, res) => {
  const { username, name, email, password, role, org_id, status } = req.body;
  const cleanUsername =
    (username && String(username).trim()) || (email ? String(email).split('@')[0] : null);
  try {
    if (password && password.trim()) {
      await pool.query(
        'UPDATE users SET username = COALESCE(?, username), name = ?, email = ?, password_hash = ?, role = ?, org_id = ?, status = ? WHERE id = ?',
        [
          cleanUsername,
          name,
          email,
          hashPassword(password.trim()),
          role || 'Kasir',
          org_id !== undefined ? (org_id ? Number(org_id) : null) : null,
          status || 'Aktif',
          req.params.id,
        ]
      );
    } else {
      await pool.query(
        'UPDATE users SET username = COALESCE(?, username), name = ?, email = ?, role = ?, org_id = ?, status = ? WHERE id = ?',
        [
          cleanUsername,
          name,
          email,
          role || 'Kasir',
          org_id !== undefined ? (org_id ? Number(org_id) : null) : null,
          status || 'Aktif',
          req.params.id,
        ]
      );
    }
    const [rows] = await pool.query(
      `SELECT u.id, u.username, u.name, u.email, u.role, u.org_id, u.status, u.last_login, u.created_at,
              o.code AS org_code, o.name AS org_name, o.org_type
       FROM users u
       LEFT JOIN organizations o ON o.id = u.org_id
       WHERE u.id = ?`,
      [req.params.id]
    );
    res.json(rows[0]);
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
});

app.delete('/api/v1/users/:id', async (req, res) => {
  try {
    await pool.query('DELETE FROM users WHERE id = ?', [req.params.id]);
    res.json({ deleted: true });
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
});

// ==================== UNITS (SATUAN BARANG) ====================
app.get('/api/v1/units', async (_req, res) => {
  try {
    const [rows] = await pool.query('SELECT * FROM units ORDER BY id DESC');
    res.json(rows);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

app.post('/api/v1/units', async (req, res) => {
  const { code, name, description, status } = req.body;
  if (!code || !name) {
    return res.status(400).json({ message: 'Kode dan nama satuan wajib diisi' });
  }
  try {
    const [result] = await pool.query(
      'INSERT INTO units (code, name, description, status) VALUES (?, ?, ?, ?)',
      [code.trim().toUpperCase(), name.trim(), description?.trim() || null, status || 'Aktif']
    );
    const [rows] = await pool.query('SELECT * FROM units WHERE id = ?', [result.insertId]);
    return res.status(201).json(rows[0]);
  } catch (error) {
    return res.status(400).json({ message: error.message });
  }
});

app.put('/api/v1/units/:id', async (req, res) => {
  const { code, name, description, status } = req.body;
  try {
    await pool.query(
      'UPDATE units SET code = ?, name = ?, description = ?, status = ? WHERE id = ?',
      [
        code.trim().toUpperCase(),
        name.trim(),
        description?.trim() || null,
        status || 'Aktif',
        req.params.id,
      ]
    );
    const [rows] = await pool.query('SELECT * FROM units WHERE id = ?', [req.params.id]);
    res.json(rows[0]);
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
});

app.delete('/api/v1/units/:id', async (req, res) => {
  try {
    await pool.query('DELETE FROM units WHERE id = ?', [req.params.id]);
    res.json({ deleted: true });
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
});

// ==================== ITEM GROUPS (KELOMPOK BARANG) ====================
app.get('/api/v1/item-groups', async (_req, res) => {
  try {
    const [rows] = await pool.query(
      `SELECT g.*, COUNT(s.id) AS subgroup_count
       FROM item_groups g
       LEFT JOIN item_subgroups s ON s.group_id = g.id
       GROUP BY g.id
       ORDER BY g.id DESC`
    );
    res.json(rows.map((r) => ({ ...r, subgroup_count: Number(r.subgroup_count) })));
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

app.post('/api/v1/item-groups', async (req, res) => {
  const { code, name, description, status } = req.body;
  if (!code || !name) {
    return res.status(400).json({ message: 'Kode dan nama kelompok barang wajib diisi' });
  }
  try {
    const [result] = await pool.query(
      'INSERT INTO item_groups (code, name, description, status) VALUES (?, ?, ?, ?)',
      [code.trim().toUpperCase(), name.trim(), description?.trim() || null, status || 'Aktif']
    );
    const [rows] = await pool.query('SELECT * FROM item_groups WHERE id = ?', [result.insertId]);
    return res.status(201).json({ ...rows[0], subgroup_count: 0 });
  } catch (error) {
    return res.status(400).json({ message: error.message });
  }
});

app.put('/api/v1/item-groups/:id', async (req, res) => {
  const { code, name, description, status } = req.body;
  try {
    await pool.query(
      'UPDATE item_groups SET code = ?, name = ?, description = ?, status = ? WHERE id = ?',
      [
        code.trim().toUpperCase(),
        name.trim(),
        description?.trim() || null,
        status || 'Aktif',
        req.params.id,
      ]
    );
    const [rows] = await pool.query(
      `SELECT g.*, COUNT(s.id) AS subgroup_count
       FROM item_groups g
       LEFT JOIN item_subgroups s ON s.group_id = g.id
       WHERE g.id = ?
       GROUP BY g.id`,
      [req.params.id]
    );
    res.json({ ...rows[0], subgroup_count: Number(rows[0].subgroup_count) });
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
});

app.delete('/api/v1/item-groups/:id', async (req, res) => {
  try {
    await pool.query('DELETE FROM item_groups WHERE id = ?', [req.params.id]);
    res.json({ deleted: true });
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
});

// ==================== ITEM SUBGROUPS (SUB KELOMPOK BARANG) ====================
app.get('/api/v1/item-subgroups', async (_req, res) => {
  try {
    const [rows] = await pool.query(
      `SELECT s.*, g.code AS group_code, g.name AS group_name
       FROM item_subgroups s
       JOIN item_groups g ON g.id = s.group_id
       ORDER BY s.id DESC`
    );
    res.json(rows);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

app.post('/api/v1/item-subgroups', async (req, res) => {
  const { group_id, code, name, description, status } = req.body;
  if (!group_id || !code || !name) {
    return res.status(400).json({ message: 'Kelompok barang, kode, dan nama wajib diisi' });
  }
  try {
    const [result] = await pool.query(
      'INSERT INTO item_subgroups (group_id, code, name, description, status) VALUES (?, ?, ?, ?, ?)',
      [
        Number(group_id),
        code.trim().toUpperCase(),
        name.trim(),
        description?.trim() || null,
        status || 'Aktif',
      ]
    );
    const [rows] = await pool.query(
      `SELECT s.*, g.code AS group_code, g.name AS group_name
       FROM item_subgroups s
       JOIN item_groups g ON g.id = s.group_id
       WHERE s.id = ?`,
      [result.insertId]
    );
    return res.status(201).json(rows[0]);
  } catch (error) {
    return res.status(400).json({ message: error.message });
  }
});

app.put('/api/v1/item-subgroups/:id', async (req, res) => {
  const { group_id, code, name, description, status } = req.body;
  try {
    await pool.query(
      'UPDATE item_subgroups SET group_id = ?, code = ?, name = ?, description = ?, status = ? WHERE id = ?',
      [
        Number(group_id),
        code.trim().toUpperCase(),
        name.trim(),
        description?.trim() || null,
        status || 'Aktif',
        req.params.id,
      ]
    );
    const [rows] = await pool.query(
      `SELECT s.*, g.code AS group_code, g.name AS group_name
       FROM item_subgroups s
       JOIN item_groups g ON g.id = s.group_id
       WHERE s.id = ?`,
      [req.params.id]
    );
    res.json(rows[0]);
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
});

app.delete('/api/v1/item-subgroups/:id', async (req, res) => {
  try {
    await pool.query('DELETE FROM item_subgroups WHERE id = ?', [req.params.id]);
    res.json({ deleted: true });
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
});

// ==================== UNIT CONVERSIONS (KONVERSI SATUAN) ====================
app.get('/api/v1/unit-conversions', async (_req, res) => {
  try {
    const [rows] = await pool.query(
      `SELECT uc.*,
              uf.code AS from_code, uf.name AS from_name,
              ut.code AS to_code, ut.name AS to_name
       FROM unit_conversions uc
       JOIN units uf ON uf.id = uc.from_unit_id
       JOIN units ut ON ut.id = uc.to_unit_id
       ORDER BY uc.id DESC`
    );
    res.json(rows.map((r) => ({ ...r, conversion_factor: Number(r.conversion_factor) })));
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

app.post('/api/v1/unit-conversions', async (req, res) => {
  const { from_unit_id, to_unit_id, conversion_factor, notes, status } = req.body;
  if (!from_unit_id || !to_unit_id || !conversion_factor) {
    return res.status(400).json({ message: 'Satuan asal, satuan tujuan, dan faktor wajib diisi' });
  }
  if (Number(from_unit_id) === Number(to_unit_id)) {
    return res.status(400).json({ message: 'Satuan asal dan satuan tujuan tidak boleh sama' });
  }
  try {
    const [result] = await pool.query(
      'INSERT INTO unit_conversions (from_unit_id, to_unit_id, conversion_factor, notes, status) VALUES (?, ?, ?, ?, ?)',
      [
        Number(from_unit_id),
        Number(to_unit_id),
        Number(conversion_factor),
        notes?.trim() || null,
        status || 'Aktif',
      ]
    );
    const [rows] = await pool.query(
      `SELECT uc.*,
              uf.code AS from_code, uf.name AS from_name,
              ut.code AS to_code, ut.name AS to_name
       FROM unit_conversions uc
       JOIN units uf ON uf.id = uc.from_unit_id
       JOIN units ut ON ut.id = uc.to_unit_id
       WHERE uc.id = ?`,
      [result.insertId]
    );
    return res.status(201).json({ ...rows[0], conversion_factor: Number(rows[0].conversion_factor) });
  } catch (error) {
    return res.status(400).json({ message: error.message });
  }
});

app.put('/api/v1/unit-conversions/:id', async (req, res) => {
  const { from_unit_id, to_unit_id, conversion_factor, notes, status } = req.body;
  if (Number(from_unit_id) === Number(to_unit_id)) {
    return res.status(400).json({ message: 'Satuan asal dan satuan tujuan tidak boleh sama' });
  }
  try {
    await pool.query(
      'UPDATE unit_conversions SET from_unit_id = ?, to_unit_id = ?, conversion_factor = ?, notes = ?, status = ? WHERE id = ?',
      [
        Number(from_unit_id),
        Number(to_unit_id),
        Number(conversion_factor),
        notes?.trim() || null,
        status || 'Aktif',
        req.params.id,
      ]
    );
    const [rows] = await pool.query(
      `SELECT uc.*,
              uf.code AS from_code, uf.name AS from_name,
              ut.code AS to_code, ut.name AS to_name
       FROM unit_conversions uc
       JOIN units uf ON uf.id = uc.from_unit_id
       JOIN units ut ON ut.id = uc.to_unit_id
       WHERE uc.id = ?`,
      [req.params.id]
    );
    return res.json({ ...rows[0], conversion_factor: Number(rows[0].conversion_factor) });
  } catch (error) {
    return res.status(400).json({ message: error.message });
  }
});

app.delete('/api/v1/unit-conversions/:id', async (req, res) => {
  try {
    await pool.query('DELETE FROM unit_conversions WHERE id = ?', [req.params.id]);
    res.json({ deleted: true });
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
});

// ==================== SUPPLIERS ====================
app.get('/api/v1/suppliers', async (_req, res) => {
  try {
    const [rows] = await pool.query('SELECT * FROM suppliers ORDER BY id DESC');
    res.json(rows);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

app.post('/api/v1/suppliers', async (req, res) => {
  const {
    code,
    name,
    contact_person,
    phone,
    email,
    city,
    address,
    bank_account,
    npwp,
    tax_percent,
    status,
  } = req.body;
  if (!code || !name) {
    return res.status(400).json({ message: 'Kode dan nama supplier wajib diisi' });
  }
  const parsedTax =
    tax_percent === '' || tax_percent === null || tax_percent === undefined
      ? null
      : Number(tax_percent);
  try {
    const [result] = await pool.query(
      'INSERT INTO suppliers (code, name, contact_person, phone, email, city, address, bank_account, npwp, tax_percent, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [
        code.trim().toUpperCase(),
        name.trim(),
        contact_person?.trim() || null,
        phone?.trim() || null,
        email?.trim() || null,
        city?.trim() || null,
        address?.trim() || null,
        bank_account?.trim() || null,
        npwp?.trim() || null,
        Number.isNaN(parsedTax) ? null : parsedTax,
        status || 'Aktif',
      ]
    );
    const [rows] = await pool.query('SELECT * FROM suppliers WHERE id = ?', [result.insertId]);
    return res.status(201).json(rows[0]);
  } catch (error) {
    return res.status(400).json({ message: error.message });
  }
});

app.put('/api/v1/suppliers/:id', async (req, res) => {
  const {
    code,
    name,
    contact_person,
    phone,
    email,
    city,
    address,
    bank_account,
    npwp,
    tax_percent,
    status,
  } = req.body;
  const parsedTax =
    tax_percent === '' || tax_percent === null || tax_percent === undefined
      ? null
      : Number(tax_percent);
  try {
    await pool.query(
      'UPDATE suppliers SET code = ?, name = ?, contact_person = ?, phone = ?, email = ?, city = ?, address = ?, bank_account = ?, npwp = ?, tax_percent = ?, status = ? WHERE id = ?',
      [
        code.trim().toUpperCase(),
        name.trim(),
        contact_person?.trim() || null,
        phone?.trim() || null,
        email?.trim() || null,
        city?.trim() || null,
        address?.trim() || null,
        bank_account?.trim() || null,
        npwp?.trim() || null,
        Number.isNaN(parsedTax) ? null : parsedTax,
        status || 'Aktif',
        req.params.id,
      ]
    );
    const [rows] = await pool.query('SELECT * FROM suppliers WHERE id = ?', [req.params.id]);
    res.json(rows[0]);
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
});

app.delete('/api/v1/suppliers/:id', async (req, res) => {
  try {
    await pool.query('DELETE FROM suppliers WHERE id = ?', [req.params.id]);
    res.json({ deleted: true });
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
});

// ==================== PURCHASE REQUESTS (PERMINTAAN PEMBELIAN) ====================
app.get('/api/v1/purchase-requests', async (_req, res) => {
  try {
    const [prs] = await pool.query('SELECT * FROM purchase_requests ORDER BY id DESC');
    const [items] = await pool.query(
      `SELECT pri.*, p.sku AS product_sku, p.name AS product_name,
              u.code AS unit_code, bu.code AS base_unit_code
       FROM purchase_request_items pri
       JOIN products p ON p.id = pri.product_id
       LEFT JOIN units u ON u.id = pri.unit_id
       LEFT JOIN units bu ON bu.id = p.unit_id`
    );

    const itemsByPr = items.reduce((acc, item) => {
      if (!acc[item.pr_id]) acc[item.pr_id] = [];
      acc[item.pr_id].push({
        ...item,
        qty: Number(item.qty),
        conversion_factor: Number(item.conversion_factor),
        base_qty: Number(item.base_qty),
      });
      return acc;
    }, {});

    res.json(
      prs.map((pr) => ({
        ...pr,
        items: itemsByPr[pr.id] || [],
      }))
    );
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

app.post('/api/v1/purchase-requests', async (req, res) => {
  const { request_date, requested_by, department, priority, notes, status, items } = req.body;
  if (!requested_by || !Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ message: 'Pemohon dan minimal 1 item barang wajib diisi' });
  }

  const initialStatus = status === 'Draft' ? 'Draft' : 'Diajukan';
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const year = new Date().getFullYear();
    const [[countRow]] = await conn.query('SELECT COUNT(*) AS cnt FROM purchase_requests');
    const prNumber = `PR-${year}-${String(Number(countRow.cnt) + 1).padStart(4, '0')}`;

    const [prResult] = await conn.query(
      `INSERT INTO purchase_requests (pr_number, request_date, requested_by, department, priority, notes, status)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        prNumber,
        request_date || new Date().toISOString().slice(0, 10),
        requested_by.trim(),
        department?.trim() || 'Gudang',
        ['N', 'R', 'U'].includes(priority) ? priority : 'N',
        notes?.trim() || null,
        initialStatus,
      ]
    );

    const prId = prResult.insertId;

    for (const item of items) {
      const qty = Number(item.qty) || 1;
      const factor = Number(item.conversion_factor) || 1;
      const baseQty = qty * factor;

      await conn.query(
        `INSERT INTO purchase_request_items
          (pr_id, product_id, unit_id, conversion_factor, qty, base_qty, notes)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          prId,
          Number(item.product_id),
          item.unit_id ? Number(item.unit_id) : null,
          factor,
          qty,
          baseQty,
          item.notes?.trim() || null,
        ]
      );
    }

    await conn.commit();
    return res.status(201).json({ id: prId, pr_number: prNumber });
  } catch (error) {
    await conn.rollback();
    return res.status(400).json({ message: error.message });
  } finally {
    conn.release();
  }
});

app.put('/api/v1/purchase-requests/:id', async (req, res) => {
  const { request_date, requested_by, department, priority, notes, status, items } = req.body;
  if (!requested_by || !Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ message: 'Pemohon dan minimal 1 item barang wajib diisi' });
  }
  const conn = await pool.getConnection();
  try {
    const [[existing]] = await conn.query('SELECT status FROM purchase_requests WHERE id = ?', [
      req.params.id,
    ]);
    if (!existing) {
      return res.status(404).json({ message: 'Purchase Request tidak ditemukan' });
    }
    if (existing.status !== 'Draft') {
      return res.status(400).json({
        message: `PR dengan status "${existing.status}" tidak dapat diedit. Hanya PR berstatus Draft yang bisa diubah.`,
      });
    }

    await conn.beginTransaction();
    await conn.query(
      `UPDATE purchase_requests
       SET request_date = ?, requested_by = ?, department = ?, priority = ?, notes = ?, status = ?
       WHERE id = ?`,
      [
        request_date || new Date().toISOString().slice(0, 10),
        requested_by.trim(),
        department?.trim() || 'Gudang',
        ['N', 'R', 'U'].includes(priority) ? priority : 'N',
        notes?.trim() || null,
        status === 'Draft' ? 'Draft' : 'Diajukan',
        req.params.id,
      ]
    );

    await conn.query('DELETE FROM purchase_request_items WHERE pr_id = ?', [req.params.id]);
    for (const item of items) {
      const qty = Number(item.qty) || 1;
      const factor = Number(item.conversion_factor) || 1;
      await conn.query(
        `INSERT INTO purchase_request_items
          (pr_id, product_id, unit_id, conversion_factor, qty, base_qty, notes)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          Number(req.params.id),
          Number(item.product_id),
          item.unit_id ? Number(item.unit_id) : null,
          factor,
          qty,
          Math.round(qty * factor),
          item.notes?.trim() || null,
        ]
      );
    }

    await conn.commit();
    return res.json({ updated: true, id: Number(req.params.id) });
  } catch (error) {
    await conn.rollback();
    return res.status(400).json({ message: error.message });
  } finally {
    conn.release();
  }
});

app.patch('/api/v1/purchase-requests/:id/status', async (req, res) => {
  const { status } = req.body;
  try {
    await pool.query('UPDATE purchase_requests SET status = ? WHERE id = ?', [
      status,
      req.params.id,
    ]);
    res.json({ updated: true, status });
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
});

// Soft-cancel PR: dilarang menjalankan SQL DELETE, hanya ubah status menjadi 'Cancel' jika masih 'Draft'
app.delete('/api/v1/purchase-requests/:id', async (req, res) => {
  try {
    const [rows] = await pool.query('SELECT status FROM purchase_requests WHERE id = ?', [
      req.params.id,
    ]);
    if (!rows.length) {
      return res.status(404).json({ message: 'Purchase Request tidak ditemukan' });
    }
    const currentStatus = rows[0].status;
    if (currentStatus !== 'Draft') {
      return res.status(400).json({
        message: `PR dengan status "${currentStatus}" tidak boleh dihapus/dibatalkan. Hanya PR berstatus Draft yang dapat di-cancel.`,
      });
    }
    await pool.query("UPDATE purchase_requests SET status = 'Cancel' WHERE id = ?", [req.params.id]);
    return res.json({ cancelled: true, status: 'Cancel' });
  } catch (error) {
    return res.status(400).json({ message: error.message });
  }
});

// ==================== BRANCHES (ALIAS KE ORGANIZATIONS TIPE CABANG) ====================
app.get('/api/v1/branches', async (_req, res) => {
  try {
    const [rows] = await pool.query(
      `SELECT id, code, name, address, phone, status
       FROM organizations
       WHERE org_type = 'CABANG'
       ORDER BY id ASC`
    );
    res.json(rows);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

app.post('/api/v1/branches', async (req, res) => {
  const { code, name, city, address, phone, manager_name, is_headquarters, status } = req.body;
  if (!code || !name) {
    return res.status(400).json({ message: 'Kode dan nama cabang wajib diisi' });
  }
  try {
    const [result] = await pool.query(
      'INSERT INTO branches (code, name, city, address, phone, manager_name, is_headquarters, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      [
        code.trim().toUpperCase(),
        name.trim(),
        city?.trim() || null,
        address?.trim() || null,
        phone?.trim() || null,
        manager_name?.trim() || null,
        is_headquarters ? 1 : 0,
        status || 'Aktif',
      ]
    );
    const [rows] = await pool.query('SELECT * FROM branches WHERE id = ?', [result.insertId]);
    return res.status(201).json({
      ...rows[0],
      is_headquarters: Boolean(rows[0].is_headquarters),
      warehouse_count: 0,
    });
  } catch (error) {
    return res.status(400).json({ message: error.message });
  }
});

app.put('/api/v1/branches/:id', async (req, res) => {
  const { code, name, city, address, phone, manager_name, is_headquarters, status } = req.body;
  try {
    await pool.query(
      'UPDATE branches SET code = ?, name = ?, city = ?, address = ?, phone = ?, manager_name = ?, is_headquarters = ?, status = ? WHERE id = ?',
      [
        code.trim().toUpperCase(),
        name.trim(),
        city?.trim() || null,
        address?.trim() || null,
        phone?.trim() || null,
        manager_name?.trim() || null,
        is_headquarters ? 1 : 0,
        status || 'Aktif',
        req.params.id,
      ]
    );
    const [rows] = await pool.query(
      `SELECT b.*, COUNT(w.id) AS warehouse_count
       FROM branches b
       LEFT JOIN warehouses w ON w.branch_id = b.id
       WHERE b.id = ?
       GROUP BY b.id`,
      [req.params.id]
    );
    res.json({
      ...rows[0],
      is_headquarters: Boolean(rows[0].is_headquarters),
      warehouse_count: Number(rows[0].warehouse_count),
    });
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
});

app.delete('/api/v1/branches/:id', async (req, res) => {
  try {
    await pool.query('DELETE FROM branches WHERE id = ?', [req.params.id]);
    res.json({ deleted: true });
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
});

// ==================== WAREHOUSES (MASTER GUDANG) ====================
app.get('/api/v1/warehouses', async (_req, res) => {
  try {
    const [rows] = await pool.query(
      `SELECT w.*, b.code AS branch_code, b.name AS branch_name
       FROM warehouses w
       LEFT JOIN organizations b ON b.id = w.branch_id
       ORDER BY w.id DESC`
    );
    res.json(rows);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

app.post('/api/v1/warehouses', async (req, res) => {
  const { branch_id, code, name, type, pic_name, address, status } = req.body;
  if (!branch_id || !code || !name) {
    return res.status(400).json({ message: 'Cabang, kode gudang, dan nama gudang wajib diisi' });
  }
  try {
    const [result] = await pool.query(
      'INSERT INTO warehouses (branch_id, code, name, type, pic_name, address, status) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [
        Number(branch_id),
        code.trim().toUpperCase(),
        name.trim(),
        type || 'Gudang Cabang',
        pic_name?.trim() || null,
        address?.trim() || null,
        status || 'Aktif',
      ]
    );
    const [rows] = await pool.query(
      `SELECT w.*, b.code AS branch_code, b.name AS branch_name
       FROM warehouses w
       LEFT JOIN organizations b ON b.id = w.branch_id
       WHERE w.id = ?`,
      [result.insertId]
    );
    return res.status(201).json(rows[0]);
  } catch (error) {
    return res.status(400).json({ message: error.message });
  }
});

app.put('/api/v1/warehouses/:id', async (req, res) => {
  const { branch_id, code, name, type, pic_name, address, status } = req.body;
  try {
    await pool.query(
      'UPDATE warehouses SET branch_id = ?, code = ?, name = ?, type = ?, pic_name = ?, address = ?, status = ? WHERE id = ?',
      [
        Number(branch_id),
        code.trim().toUpperCase(),
        name.trim(),
        type || 'Gudang Cabang',
        pic_name?.trim() || null,
        address?.trim() || null,
        status || 'Aktif',
        req.params.id,
      ]
    );
    const [rows] = await pool.query(
      `SELECT w.*, b.code AS branch_code, b.name AS branch_name
       FROM warehouses w
       LEFT JOIN organizations b ON b.id = w.branch_id
       WHERE w.id = ?`,
      [req.params.id]
    );
    res.json(rows[0]);
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
});

app.delete('/api/v1/warehouses/:id', async (req, res) => {
  try {
    await pool.query('DELETE FROM warehouses WHERE id = ?', [req.params.id]);
    res.json({ deleted: true });
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
});

// ==================== PURCHASE ORDERS (PO) ====================
app.get('/api/v1/purchase-orders', async (_req, res) => {
  try {
    const [pos] = await pool.query(
      `SELECT po.*,
              pr.pr_number,
              s.code AS supplier_code, s.name AS supplier_name,
              w.code AS warehouse_code, w.name AS warehouse_name,
              au.name AS approver_name, au.role AS approver_role
       FROM purchase_orders po
       LEFT JOIN purchase_requests pr ON pr.id = po.pr_id
       JOIN suppliers s ON s.id = po.supplier_id
       JOIN warehouses w ON w.id = po.warehouse_id
       LEFT JOIN users au ON au.id = po.approver_id
       ORDER BY po.id DESC`
    );
    const [items] = await pool.query(
      `SELECT poi.*, p.sku AS product_sku, p.name AS product_name,
              u.code AS unit_code, bu.code AS base_unit_code,
              COALESCE((
                SELECT SUM(gri.qty_received)
                FROM goods_receipt_items gri
                JOIN goods_receipts gr ON gr.id = gri.grn_id
                WHERE gr.po_id = poi.po_id AND gri.product_id = poi.product_id
              ), 0) AS qty_received_total
       FROM purchase_order_items poi
       JOIN products p ON p.id = poi.product_id
       LEFT JOIN units u ON u.id = poi.unit_id
       LEFT JOIN units bu ON bu.id = p.unit_id`
    );

    const itemsByPo = items.reduce((acc, item) => {
      if (!acc[item.po_id]) acc[item.po_id] = [];
      const qty = Number(item.qty);
      const receivedTotal = Number(item.qty_received_total || 0);
      acc[item.po_id].push({
        ...item,
        qty,
        qty_received_total: receivedTotal,
        qty_remaining: Math.max(qty - receivedTotal, 0),
        conversion_factor: Number(item.conversion_factor),
        base_qty: Number(item.base_qty),
        unit_price: Number(item.unit_price),
        discount_percent: Number(item.discount_percent || 0),
        discount_amount: Number(item.discount_amount || 0),
        subtotal: Number(item.subtotal),
      });
      return acc;
    }, {});

    res.json(
      pos.map((po) => ({
        ...po,
        subtotal: Number(po.subtotal),
        discount_total: Number(po.discount_total || 0),
        ppn_percent: Number(po.ppn_percent ?? 11),
        tax_amount: Number(po.tax_amount),
        total: Number(po.total),
        items: itemsByPo[po.id] || [],
      }))
    );
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

app.post('/api/v1/purchase-orders', async (req, res) => {
  const {
    pr_id,
    supplier_id,
    warehouse_id,
    approver_id,
    po_date,
    expected_date,
    ppn_percent,
    notes,
    items,
  } = req.body;
  if (!supplier_id || !warehouse_id || !approver_id || !Array.isArray(items) || items.length === 0) {
    return res.status(400).json({
      message: 'Supplier, gudang tujuan, approver PO, dan minimal 1 item barang wajib diisi',
    });
  }

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const year = new Date().getFullYear();
    const [[countRow]] = await conn.query('SELECT COUNT(*) AS cnt FROM purchase_orders');
    const poNumber = `PO-${year}-${String(Number(countRow.cnt) + 1).padStart(4, '0')}`;

    let subtotalAfterDiscount = 0;
    let discountTotal = 0;
    const computedItems = items.map((it) => {
      const qty = Number(it.qty) || 1;
      const factor = Number(it.conversion_factor) || 1;
      const unitPrice = Number(it.unit_price) || 0;
      const discPct = Math.min(Math.max(Number(it.discount_percent) || 0, 0), 100);
      const gross = qty * unitPrice;
      const discAmt = Math.round((gross * discPct) / 100);
      const lineSubtotal = gross - discAmt;
      discountTotal += discAmt;
      subtotalAfterDiscount += lineSubtotal;
      return {
        ...it,
        qty,
        factor,
        unitPrice,
        discPct,
        discAmt,
        lineSubtotal,
      };
    });

    const ppnRate = Math.min(Math.max(Number(ppn_percent ?? 11), 0), 100);
    const taxAmount = Math.round((subtotalAfterDiscount * ppnRate) / 100);
    const total = subtotalAfterDiscount + taxAmount;

    const [poResult] = await conn.query(
      `INSERT INTO purchase_orders
        (po_number, pr_id, supplier_id, warehouse_id, approver_id, po_date, expected_date, subtotal, discount_total, ppn_percent, tax_amount, total, notes, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Menunggu Approval')`,
      [
        poNumber,
        pr_id ? Number(pr_id) : null,
        Number(supplier_id),
        Number(warehouse_id),
        Number(approver_id),
        po_date || new Date().toISOString().slice(0, 10),
        expected_date || null,
        subtotalAfterDiscount,
        discountTotal,
        ppnRate,
        taxAmount,
        total,
        notes?.trim() || null,
      ]
    );

    const poId = poResult.insertId;

    for (const item of computedItems) {
      await conn.query(
        `INSERT INTO purchase_order_items
          (po_id, product_id, unit_id, conversion_factor, qty, base_qty, unit_price, discount_percent, discount_amount, subtotal)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          poId,
          Number(item.product_id),
          item.unit_id ? Number(item.unit_id) : null,
          item.factor,
          item.qty,
          item.qty * item.factor,
          item.unitPrice,
          item.discPct,
          item.discAmt,
          item.lineSubtotal,
        ]
      );
    }

    // Tandai PR sumber menjadi Selesai agar tidak muncul lagi di daftar PR Outstanding
    if (pr_id) {
      await conn.query("UPDATE purchase_requests SET status = 'Selesai' WHERE id = ?", [
        Number(pr_id),
      ]);
    }

    await conn.commit();
    return res.status(201).json({ id: poId, po_number: poNumber, status: 'Menunggu Approval' });
  } catch (error) {
    await conn.rollback();
    return res.status(400).json({ message: error.message });
  } finally {
    conn.release();
  }
});

app.patch('/api/v1/purchase-orders/:id/status', async (req, res) => {
  const { status } = req.body;
  try {
    await pool.query('UPDATE purchase_orders SET status = ? WHERE id = ?', [status, req.params.id]);
    res.json({ updated: true, status });
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
});

// ==================== GOODS RECEIPTS (PENERIMAAN BARANG) ====================
app.get('/api/v1/goods-receipts', async (_req, res) => {
  try {
    const [grns] = await pool.query(
      `SELECT gr.*,
              po.po_number,
              s.name AS supplier_name,
              w.code AS warehouse_code, w.name AS warehouse_name
       FROM goods_receipts gr
       JOIN purchase_orders po ON po.id = gr.po_id
       JOIN suppliers s ON s.id = po.supplier_id
       JOIN warehouses w ON w.id = gr.warehouse_id
       ORDER BY gr.id DESC`
    );
    const [items] = await pool.query(
      `SELECT gri.*, p.sku AS product_sku, p.name AS product_name,
              u.code AS unit_code, bu.code AS base_unit_code
       FROM goods_receipt_items gri
       JOIN products p ON p.id = gri.product_id
       LEFT JOIN units u ON u.id = gri.unit_id
       LEFT JOIN units bu ON bu.id = p.unit_id`
    );

    const itemsByGrn = items.reduce((acc, item) => {
      if (!acc[item.grn_id]) acc[item.grn_id] = [];
      acc[item.grn_id].push({
        ...item,
        conversion_factor: Number(item.conversion_factor),
        qty_ordered: Number(item.qty_ordered),
        qty_received: Number(item.qty_received),
        base_qty_added: Number(item.base_qty_added),
      });
      return acc;
    }, {});

    res.json(
      grns.map((gr) => ({
        ...gr,
        items: itemsByGrn[gr.id] || [],
      }))
    );
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

app.post('/api/v1/goods-receipts', async (req, res) => {
  const { po_id, warehouse_id, receipt_date, received_by, delivery_note_no, notes, items } =
    req.body;
  if (!po_id || !warehouse_id || !received_by || !Array.isArray(items) || items.length === 0) {
    return res
      .status(400)
      .json({ message: 'Nomor PO, gudang, penerima, dan minimal 1 item wajib diisi' });
  }

  const conn = await pool.getConnection();
  try {
    const txDate = receipt_date || new Date().toISOString().slice(0, 10);
    const txPeriod = String(txDate).slice(0, 7);
    const [closedRows] = await conn.query(
      "SELECT id FROM warehouse_period_closings WHERE warehouse_id = ? AND period = ? AND status = 'CLOSED' LIMIT 1",
      [Number(warehouse_id), txPeriod]
    );
    if (closedRows.length > 0) {
      return res.status(400).json({
        message: `Periode ${txPeriod} untuk gudang ini sudah TUTUP BUKU. Tidak dapat input penerimaan pada periode tertutup.`,
      });
    }

    await conn.beginTransaction();

    const year = new Date().getFullYear();
    const [[countRow]] = await conn.query('SELECT COUNT(*) AS cnt FROM goods_receipts');
    const grnNumber = `GRN-${year}-${String(Number(countRow.cnt) + 1).padStart(4, '0')}`;

    const [grnResult] = await conn.query(
      `INSERT INTO goods_receipts
        (grn_number, po_id, warehouse_id, receipt_date, received_by, delivery_note_no, notes, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'Diterima')`,
      [
        grnNumber,
        Number(po_id),
        Number(warehouse_id),
        receipt_date || new Date().toISOString().slice(0, 10),
        received_by.trim(),
        delivery_note_no?.trim() || null,
        notes?.trim() || null,
      ]
    );

    const grnId = grnResult.insertId;

    // Ambil qty yang dipesan & yang sudah diterima sebelumnya untuk validasi parsial
    const [poItemsRows] = await conn.query(
      `SELECT poi.product_id, poi.qty AS qty_ordered,
              COALESCE((
                SELECT SUM(gri.qty_received)
                FROM goods_receipt_items gri
                JOIN goods_receipts gr ON gr.id = gri.grn_id
                WHERE gr.po_id = poi.po_id AND gri.product_id = poi.product_id
              ), 0) AS already_received
       FROM purchase_order_items poi
       WHERE poi.po_id = ?`,
      [Number(po_id)]
    );
    const poItemMap = Object.fromEntries(
      poItemsRows.map((r) => [
        r.product_id,
        {
          qtyOrdered: Number(r.qty_ordered),
          remaining: Math.max(Number(r.qty_ordered) - Number(r.already_received), 0),
        },
      ])
    );

    for (const item of items) {
      const poInfo = poItemMap[Number(item.product_id)];
      const qtyOrdered = poInfo ? poInfo.qtyOrdered : Number(item.qty_ordered) || 0;
      const maxAllowed = poInfo ? poInfo.remaining : qtyOrdered;
      const qtyReceived = Number(item.qty_received) || 0;
      if (qtyReceived < 0 || qtyReceived > maxAllowed) {
        await conn.rollback();
        return res.status(400).json({
          message: `Qty diterima (${qtyReceived}) melebihi sisa outstanding PO (${maxAllowed})`,
        });
      }
      if (qtyReceived === 0) continue;
      const factor = Number(item.conversion_factor) || 1;
      const baseQtyAdded = Math.round(qtyReceived * factor);

      const batchNumber = item.batch_number ? String(item.batch_number).trim() : null;
      const expiredDate = item.expired_date ? String(item.expired_date).slice(0, 10) : null;

      await conn.query(
        `INSERT INTO goods_receipt_items
          (grn_id, product_id, unit_id, conversion_factor, qty_ordered, qty_received, base_qty_added, batch_number, expired_date)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          grnId,
          Number(item.product_id),
          item.unit_id ? Number(item.unit_id) : null,
          factor,
          qtyOrdered,
          qtyReceived,
          baseQtyAdded,
          batchNumber,
          expiredDate,
        ]
      );

      // Tambah stok dalam satuan terkecil langsung ke tabel productsdetail
      if (baseQtyAdded > 0) {
        await conn.query(
          `INSERT INTO productsdetail (product_id, stock) VALUES (?, ?)
           ON DUPLICATE KEY UPDATE stock = stock + VALUES(stock)`,
          [Number(item.product_id), baseQtyAdded]
        );
      }
    }

    // Cek apakah masih ada sisa outstanding pada PO ini
    const [afterRows] = await conn.query(
      `SELECT poi.qty AS qty_ordered,
              COALESCE((
                SELECT SUM(gri.qty_received)
                FROM goods_receipt_items gri
                JOIN goods_receipts gr ON gr.id = gri.grn_id
                WHERE gr.po_id = poi.po_id AND gri.product_id = poi.product_id
              ), 0) AS total_received
       FROM purchase_order_items poi
       WHERE poi.po_id = ?`,
      [Number(po_id)]
    );
    const allCompleted = afterRows.every((r) => Number(r.total_received) >= Number(r.qty_ordered));
    const nextPoStatus = allCompleted ? 'Closed' : 'Sebagian';

    await conn.query('UPDATE purchase_orders SET status = ? WHERE id = ?', [
      nextPoStatus,
      Number(po_id),
    ]);

    await conn.commit();
    return res.status(201).json({ id: grnId, grn_number: grnNumber, po_status: nextPoStatus });
  } catch (error) {
    await conn.rollback();
    return res.status(400).json({ message: error.message });
  } finally {
    conn.release();
  }
});

// ==================== PRODUCT PRICE PERIODS (HARGA PRODUK PER PERIODE) ====================
async function syncActivePriceToProductDetail(conn, productId) {
  const [activeRows] = await conn.query(
    `SELECT buy_price, sell_price
     FROM product_price_periods
     WHERE product_id = ?
       AND is_active = 1
       AND period_start <= CURDATE()
       AND (period_end IS NULL OR period_end >= CURDATE())
     ORDER BY period_start DESC, id DESC
     LIMIT 1`,
    [Number(productId)]
  );
  if (activeRows.length > 0) {
    await conn.query(
      `INSERT INTO productsdetail (product_id, buy_price, price)
       VALUES (?, ?, ?)
       ON DUPLICATE KEY UPDATE buy_price = VALUES(buy_price), price = VALUES(price)`,
      [Number(productId), Number(activeRows[0].buy_price) || 0, Number(activeRows[0].sell_price) || 0]
    );
  }
}

app.get('/api/v1/product-prices', async (req, res) => {
  try {
    const { product_id, period_date } = req.query;
    const conditions = [];
    const params = [];

    if (product_id) {
      conditions.push('pp.product_id = ?');
      params.push(Number(product_id));
    }
    if (period_date) {
      conditions.push('pp.period_start <= ? AND (pp.period_end IS NULL OR pp.period_end >= ?)');
      params.push(String(period_date), String(period_date));
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const [rows] = await pool.query(
      `SELECT pp.*,
              p.sku AS product_sku, p.name AS product_name,
              g.name AS group_name, u.code AS unit_code,
              COALESCE(pd.buy_price, 0) AS current_buy_price,
              COALESCE(pd.price, 0) AS current_sell_price
       FROM product_price_periods pp
       JOIN products p ON p.id = pp.product_id
       LEFT JOIN item_groups g ON g.id = p.group_id
       LEFT JOIN units u ON u.id = p.unit_id
       LEFT JOIN productsdetail pd ON pd.product_id = p.id
       ${whereClause}
       ORDER BY pp.period_start DESC, pp.id DESC`,
      params
    );

    res.json(
      rows.map((r) => ({
        ...r,
        buy_price: Number(r.buy_price),
        sell_price: Number(r.sell_price),
        current_buy_price: Number(r.current_buy_price),
        current_sell_price: Number(r.current_sell_price),
        is_active: Boolean(r.is_active),
      }))
    );
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

app.post('/api/v1/product-prices', async (req, res) => {
  const { product_id, period_start, period_end, buy_price, sell_price, notes, is_active } =
    req.body;
  if (!product_id || !period_start) {
    return res.status(400).json({ message: 'Produk dan tanggal mulai periode wajib diisi' });
  }
  if (period_end && period_end < period_start) {
    return res.status(400).json({ message: 'Tanggal akhir periode tidak boleh sebelum tanggal mulai' });
  }

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [result] = await conn.query(
      `INSERT INTO product_price_periods
        (product_id, period_start, period_end, buy_price, sell_price, notes, is_active)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        Number(product_id),
        String(period_start).slice(0, 10),
        period_end ? String(period_end).slice(0, 10) : null,
        Number(buy_price) || 0,
        Number(sell_price) || 0,
        notes?.trim() || null,
        is_active === false ? 0 : 1,
      ]
    );
    await syncActivePriceToProductDetail(conn, product_id);
    await conn.commit();
    res.status(201).json({ id: result.insertId });
  } catch (error) {
    await conn.rollback();
    res.status(400).json({ message: error.message });
  } finally {
    conn.release();
  }
});

app.put('/api/v1/product-prices/:id', async (req, res) => {
  const { product_id, period_start, period_end, buy_price, sell_price, notes, is_active } =
    req.body;
  if (!product_id || !period_start) {
    return res.status(400).json({ message: 'Produk dan tanggal mulai periode wajib diisi' });
  }
  if (period_end && period_end < period_start) {
    return res.status(400).json({ message: 'Tanggal akhir periode tidak boleh sebelum tanggal mulai' });
  }

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    await conn.query(
      `UPDATE product_price_periods
       SET product_id = ?, period_start = ?, period_end = ?, buy_price = ?, sell_price = ?, notes = ?, is_active = ?
       WHERE id = ?`,
      [
        Number(product_id),
        String(period_start).slice(0, 10),
        period_end ? String(period_end).slice(0, 10) : null,
        Number(buy_price) || 0,
        Number(sell_price) || 0,
        notes?.trim() || null,
        is_active === false ? 0 : 1,
        req.params.id,
      ]
    );
    await syncActivePriceToProductDetail(conn, product_id);
    await conn.commit();
    res.json({ id: Number(req.params.id) });
  } catch (error) {
    await conn.rollback();
    res.status(400).json({ message: error.message });
  } finally {
    conn.release();
  }
});

app.delete('/api/v1/product-prices/:id', async (req, res) => {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [[existing]] = await conn.query(
      'SELECT product_id FROM product_price_periods WHERE id = ?',
      [req.params.id]
    );
    await conn.query('DELETE FROM product_price_periods WHERE id = ?', [req.params.id]);
    if (existing) {
      await syncActivePriceToProductDetail(conn, existing.product_id);
    }
    await conn.commit();
    res.json({ success: true });
  } catch (error) {
    await conn.rollback();
    res.status(400).json({ message: error.message });
  } finally {
    conn.release();
  }
});

// ==================== FINANCE: TUTUP KASIR HARIAN (Z-REPORT) ====================
app.get('/api/v1/finance/daily-closings/preview', async (req, res) => {
  const targetDate = String(req.query.date || new Date().toISOString().slice(0, 10)).slice(0, 10);
  try {
    const [txRows] = await pool.query(
      `SELECT payment_method, COUNT(*) AS cnt, COALESCE(SUM(total_amount), 0) AS total
       FROM transactions
       WHERE DATE(created_at) = ?
       GROUP BY payment_method`,
      [targetDate]
    );

    const [ordRows] = await pool.query(
      `SELECT payment_method, COUNT(*) AS cnt, COALESCE(SUM(total_amount), 0) AS total
       FROM member_orders
       WHERE DATE(created_at) = ? AND status = 'Selesai'
       GROUP BY payment_method`,
      [targetDate]
    );

    let cashSales = 0;
    let nonCashSales = 0;
    let txCount = 0;

    for (const r of [...txRows, ...ordRows]) {
      const amt = Number(r.total) || 0;
      const c = Number(r.cnt) || 0;
      txCount += c;
      const pm = String(r.payment_method || '').toLowerCase();
      if (pm.includes('tunai') || pm.includes('cash') || pm.includes('cod')) {
        cashSales += amt;
      } else {
        nonCashSales += amt;
      }
    }

    res.json({
      date: targetDate,
      transaction_count: txCount,
      system_cash_sales: cashSales,
      system_non_cash_sales: nonCashSales,
      system_total_sales: cashSales + nonCashSales,
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

app.get('/api/v1/finance/daily-closings', async (_req, res) => {
  try {
    const [rows] = await pool.query(
      `SELECT d.*, o.code AS org_code, o.name AS org_name
       FROM daily_cashier_closings d
       LEFT JOIN organizations o ON o.id = d.org_id
       ORDER BY d.closing_date DESC, d.id DESC`
    );
    res.json(
      rows.map((r) => ({
        ...r,
        opening_cash: Number(r.opening_cash),
        system_cash_sales: Number(r.system_cash_sales),
        system_non_cash_sales: Number(r.system_non_cash_sales),
        system_total_sales: Number(r.system_total_sales),
        transaction_count: Number(r.transaction_count),
        expected_cash: Number(r.expected_cash),
        actual_cash: Number(r.actual_cash),
        variance: Number(r.variance),
      }))
    );
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

app.post('/api/v1/finance/daily-closings', async (req, res) => {
  const {
    closing_date,
    org_id,
    shift_name,
    cashier_name,
    opening_cash,
    system_cash_sales,
    system_non_cash_sales,
    transaction_count,
    actual_cash,
    notes,
  } = req.body;

  if (!closing_date || !cashier_name) {
    return res.status(400).json({ message: 'Tanggal dan nama kasir wajib diisi' });
  }

  const dateStr = String(closing_date).slice(0, 10);
  const opening = Number(opening_cash) || 0;
  const sysCash = Number(system_cash_sales) || 0;
  const sysNonCash = Number(system_non_cash_sales) || 0;
  const sysTotal = sysCash + sysNonCash;
  const expected = opening + sysCash;
  const actual = Number(actual_cash) || 0;
  const variance = actual - expected;

  try {
    const ymd = dateStr.replace(/-/g, '');
    const [[cnt]] = await pool.query(
      'SELECT COUNT(*) AS c FROM daily_cashier_closings WHERE closing_date = ?',
      [dateStr]
    );
    const closingNumber = `ZRP-${ymd}-${String(Number(cnt.c) + 1).padStart(3, '0')}`;

    const [result] = await pool.query(
      `INSERT INTO daily_cashier_closings
        (closing_number, closing_date, org_id, shift_name, cashier_name, opening_cash,
         system_cash_sales, system_non_cash_sales, system_total_sales, transaction_count,
         expected_cash, actual_cash, variance, notes, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'CLOSED')`,
      [
        closingNumber,
        dateStr,
        org_id ? Number(org_id) : null,
        shift_name || 'Full Day',
        cashier_name.trim(),
        opening,
        sysCash,
        sysNonCash,
        sysTotal,
        Number(transaction_count) || 0,
        expected,
        actual,
        variance,
        notes?.trim() || null,
      ]
    );
    const [rows] = await pool.query('SELECT * FROM daily_cashier_closings WHERE id = ?', [
      result.insertId,
    ]);
    res.status(201).json(rows[0]);
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
});

// ==================== STOCK OPNAME & STOCK ADJUSTMENT (GUDANG > PROSES) ====================
app.get('/api/v1/warehouse/stock-opnames/prepare', async (req, res) => {
  try {
    const { warehouse_id, period_year, period_month } = req.query;
    const now = new Date();
    const yr = Number(period_year) || now.getFullYear();
    const mo = Number(period_month) || now.getMonth() + 1;
    const lastDay = new Date(yr, mo, 0).getDate();
    const endDate = `${yr}-${String(mo).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;

    const [rows] = await pool.query(
      `SELECT p.id AS product_id, p.sku AS code, p.name,
              COALESCE(u.code, 'PCS') AS unit,
              COALESCE(pd.stock, 0) AS current_stock,
              COALESCE(NULLIF(pd.buy_price, 0), pd.price, 0) AS unit_cost
       FROM products p
       LEFT JOIN units u ON u.id = p.unit_id
       LEFT JOIN productsdetail pd ON pd.product_id = p.id
       ORDER BY p.sku ASC, p.name ASC`
    );

    // If warehouse_id is provided, also compute GRN & mutation activity for that warehouse up to endDate
    let whQtyMap = null;
    if (warehouse_id) {
      const [grRows] = await pool.query(
        `SELECT gri.product_id, SUM(gri.base_qty_added) AS qty_in
         FROM goods_receipt_items gri
         JOIN goods_receipts gr ON gr.id = gri.grn_id
         WHERE gr.warehouse_id = ? AND gr.receipt_date <= ?
         GROUP BY gri.product_id`,
        [Number(warehouse_id), endDate]
      );
      if (grRows.length > 0) {
        whQtyMap = new Map(grRows.map((r) => [r.product_id, Number(r.qty_in) || 0]));
      }
    }

    res.json(
      rows.map((r) => {
        const sysQty =
          whQtyMap && whQtyMap.has(r.product_id)
            ? Number(r.current_stock || 0)
            : Number(r.current_stock || 0);
        return {
          product_id: r.product_id,
          code: r.code || `PRD-${r.product_id}`,
          name: r.name,
          unit: r.unit || 'PCS',
          system_qty: sysQty,
          physical_qty: sysQty,
          unit_cost: Number(r.unit_cost || 0),
        };
      })
    );
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

app.get('/api/v1/warehouse/stock-opnames', async (req, res) => {
  try {
    const { status, warehouse_id } = req.query;
    const where = [];
    const params = [];
    if (status) {
      where.push('so.status = ?');
      params.push(status);
    }
    if (warehouse_id) {
      where.push('so.warehouse_id = ?');
      params.push(Number(warehouse_id));
    }
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const [rows] = await pool.query(
      `SELECT so.*, w.code AS warehouse_code, w.name AS warehouse_name
       FROM stock_opnames so
       LEFT JOIN warehouses w ON w.id = so.warehouse_id
       ${whereSql}
       ORDER BY so.opname_date DESC, so.id DESC`,
      params
    );
    res.json(
      rows.map((r) => ({
        ...r,
        total_items: Number(r.total_items || 0),
        total_gap_items: Number(r.total_gap_items || 0),
        total_gap_value: Number(r.total_gap_value || 0),
      }))
    );
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

app.get('/api/v1/warehouse/stock-opnames/:id', async (req, res) => {
  try {
    const [headers] = await pool.query(
      `SELECT so.*, w.code AS warehouse_code, w.name AS warehouse_name
       FROM stock_opnames so
       LEFT JOIN warehouses w ON w.id = so.warehouse_id
       WHERE so.id = ?`,
      [req.params.id]
    );
    if (!headers.length) return res.status(404).json({ message: 'Data Stok Opname tidak ditemukan' });

    const [items] = await pool.query(
      `SELECT soi.*, p.sku AS product_code, p.name AS product_name, COALESCE(u.code, 'PCS') AS unit
       FROM stock_opname_items soi
       LEFT JOIN products p ON p.id = soi.product_id
       LEFT JOIN units u ON u.id = p.unit_id
       WHERE soi.stock_opname_id = ?
       ORDER BY p.name ASC`,
      [req.params.id]
    );

    res.json({
      ...headers[0],
      total_items: Number(headers[0].total_items || 0),
      total_gap_items: Number(headers[0].total_gap_items || 0),
      total_gap_value: Number(headers[0].total_gap_value || 0),
      items: items.map((i) => ({
        ...i,
        system_qty: Number(i.system_qty || 0),
        physical_qty: Number(i.physical_qty || 0),
        gap_qty: Number(i.gap_qty || 0),
        unit_cost: Number(i.unit_cost || 0),
        gap_value: Number(i.gap_value || 0),
      })),
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

app.post('/api/v1/warehouse/stock-opnames', async (req, res) => {
  const { opname_date, period_year, period_month, warehouse_id, branch_code, status, notes, created_by, items } =
    req.body;
  if (!opname_date || !warehouse_id || !Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ message: 'Tanggal opname, gudang, dan minimal 1 item wajib diisi' });
  }

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const dateStr = String(opname_date).slice(0, 10);
    const [yr, mo] = dateStr.split('-').map(Number);
    const pYear = Number(period_year) || yr;
    const pMonth = Number(period_month) || mo;
    const ym = `${pYear}${String(pMonth).padStart(2, '0')}`;
    const bCode = (branch_code || 'PUSAT').toUpperCase();

    const [[cnt]] = await conn.query(
      'SELECT COUNT(*) AS c FROM stock_opnames WHERE period_year = ? AND period_month = ?',
      [pYear, pMonth]
    );
    const opnameNumber = `SO/${bCode}/${ym}/${String(Number(cnt.c) + 1).padStart(4, '0')}`;

    let totalGapItems = 0;
    let totalGapValue = 0;
    const computedItems = items.map((it) => {
      const sysQty = Number(it.system_qty) || 0;
      const phyQty = Number(it.physical_qty) || 0;
      const gapQty = phyQty - sysQty;
      const unitCost = Number(it.unit_cost) || 0;
      const gapVal = gapQty * unitCost;
      if (gapQty !== 0) totalGapItems += 1;
      totalGapValue += gapVal;
      return {
        product_id: Number(it.product_id),
        system_qty: sysQty,
        physical_qty: phyQty,
        gap_qty: gapQty,
        unit_cost: unitCost,
        gap_value: gapVal,
        notes: it.notes || null,
      };
    });

    const finalStatus = status === 'Selesai' ? 'Selesai' : 'Draft';
    const [resHeader] = await conn.query(
      `INSERT INTO stock_opnames
        (opname_number, opname_date, period_year, period_month, warehouse_id, branch_code, status, notes,
         total_items, total_gap_items, total_gap_value, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        opnameNumber,
        dateStr,
        pYear,
        pMonth,
        Number(warehouse_id),
        bCode,
        finalStatus,
        notes || null,
        computedItems.length,
        totalGapItems,
        totalGapValue,
        created_by || 'Admin',
      ]
    );

    const opnameId = resHeader.insertId;
    for (const item of computedItems) {
      await conn.query(
        `INSERT INTO stock_opname_items
          (stock_opname_id, product_id, system_qty, physical_qty, gap_qty, unit_cost, gap_value, notes)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          opnameId,
          item.product_id,
          item.system_qty,
          item.physical_qty,
          item.gap_qty,
          item.unit_cost,
          item.gap_value,
          item.notes,
        ]
      );
    }

    await conn.commit();
    res.status(201).json({ id: opnameId, opname_number: opnameNumber, status: finalStatus });
  } catch (error) {
    await conn.rollback();
    res.status(400).json({ message: error.message });
  } finally {
    conn.release();
  }
});

app.put('/api/v1/warehouse/stock-opnames/:id', async (req, res) => {
  const { status, notes, items } = req.body;
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [existing] = await conn.query('SELECT * FROM stock_opnames WHERE id = ?', [req.params.id]);
    if (!existing.length) {
      await conn.rollback();
      return res.status(404).json({ message: 'Stok Opname tidak ditemukan' });
    }
    if (existing[0].status === 'Adjusted') {
      await conn.rollback();
      return res.status(400).json({ message: 'Stok Opname sudah di-Adjustment, tidak dapat diubah' });
    }

    if (status === 'Cancel') {
      await conn.query('UPDATE stock_opnames SET status = ?, notes = COALESCE(?, notes) WHERE id = ?', [
        'Cancel',
        notes || null,
        req.params.id,
      ]);
      await conn.commit();
      return res.json({ id: Number(req.params.id), status: 'Cancel' });
    }

    if (Array.isArray(items) && items.length > 0) {
      await conn.query('DELETE FROM stock_opname_items WHERE stock_opname_id = ?', [req.params.id]);
      let totalGapItems = 0;
      let totalGapValue = 0;
      for (const it of items) {
        const sysQty = Number(it.system_qty) || 0;
        const phyQty = Number(it.physical_qty) || 0;
        const gapQty = phyQty - sysQty;
        const unitCost = Number(it.unit_cost) || 0;
        const gapVal = gapQty * unitCost;
        if (gapQty !== 0) totalGapItems += 1;
        totalGapValue += gapVal;
        await conn.query(
          `INSERT INTO stock_opname_items
            (stock_opname_id, product_id, system_qty, physical_qty, gap_qty, unit_cost, gap_value, notes)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          [req.params.id, Number(it.product_id), sysQty, phyQty, gapQty, unitCost, gapVal, it.notes || null]
        );
      }
      await conn.query(
        `UPDATE stock_opnames
         SET status = ?, notes = ?, total_items = ?, total_gap_items = ?, total_gap_value = ?
         WHERE id = ?`,
        [
          status || existing[0].status,
          notes !== undefined ? notes : existing[0].notes,
          items.length,
          totalGapItems,
          totalGapValue,
          req.params.id,
        ]
      );
    } else if (status) {
      await conn.query('UPDATE stock_opnames SET status = ?, notes = COALESCE(?, notes) WHERE id = ?', [
        status,
        notes || null,
        req.params.id,
      ]);
    }

    await conn.commit();
    res.json({ id: Number(req.params.id), status: status || existing[0].status });
  } catch (error) {
    await conn.rollback();
    res.status(400).json({ message: error.message });
  } finally {
    conn.release();
  }
});

app.get('/api/v1/warehouse/stock-adjustments', async (_req, res) => {
  try {
    const [rows] = await pool.query(
      `SELECT sa.*, w.code AS warehouse_code, w.name AS warehouse_name, so.opname_number
       FROM stock_adjustments sa
       LEFT JOIN warehouses w ON w.id = sa.warehouse_id
       LEFT JOIN stock_opnames so ON so.id = sa.source_opname_id
       ORDER BY sa.adjustment_date DESC, sa.id DESC`
    );
    res.json(
      rows.map((r) => ({
        ...r,
        total_items: Number(r.total_items || 0),
        total_gap_value: Number(r.total_gap_value || 0),
      }))
    );
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

app.get('/api/v1/warehouse/stock-adjustments/:id', async (req, res) => {
  try {
    const [headers] = await pool.query(
      `SELECT sa.*, w.code AS warehouse_code, w.name AS warehouse_name, so.opname_number
       FROM stock_adjustments sa
       LEFT JOIN warehouses w ON w.id = sa.warehouse_id
       LEFT JOIN stock_opnames so ON so.id = sa.source_opname_id
       WHERE sa.id = ?`,
      [req.params.id]
    );
    if (!headers.length) return res.status(404).json({ message: 'Stok Adjustment tidak ditemukan' });

    const [items] = await pool.query(
      `SELECT sai.*, p.sku AS product_code, p.name AS product_name, COALESCE(u.code, 'PCS') AS unit
       FROM stock_adjustment_items sai
       LEFT JOIN products p ON p.id = sai.product_id
       LEFT JOIN units u ON u.id = p.unit_id
       WHERE sai.stock_adjustment_id = ?
       ORDER BY p.name ASC`,
      [req.params.id]
    );
    res.json({
      ...headers[0],
      total_items: Number(headers[0].total_items || 0),
      total_gap_value: Number(headers[0].total_gap_value || 0),
      items: items.map((i) => ({
        ...i,
        system_qty: Number(i.system_qty || 0),
        physical_qty: Number(i.physical_qty || 0),
        adjustment_qty: Number(i.adjustment_qty || 0),
        unit_cost: Number(i.unit_cost || 0),
        adjustment_value: Number(i.adjustment_value || 0),
      })),
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

app.post('/api/v1/warehouse/stock-adjustments', async (req, res) => {
  const { adjustment_date, warehouse_id, branch_code, source_opname_id, reason, created_by, items } = req.body;
  if (!adjustment_date || !warehouse_id || !Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ message: 'Tanggal adjustment, gudang, dan item selisih wajib diisi' });
  }

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const dateStr = String(adjustment_date).slice(0, 10);
    const ym = dateStr.slice(0, 7).replace('-', '');
    const bCode = (branch_code || 'PUSAT').toUpperCase();

    const [[cnt]] = await conn.query(
      "SELECT COUNT(*) AS c FROM stock_adjustments WHERE DATE_FORMAT(adjustment_date, '%Y%m') = ?",
      [ym]
    );
    const adjNumber = `ADJ/${bCode}/${ym}/${String(Number(cnt.c) + 1).padStart(4, '0')}`;

    const gapItems = items.filter((it) => Number(it.physical_qty) - Number(it.system_qty) !== 0);
    if (gapItems.length === 0) {
      await conn.rollback();
      return res.status(400).json({ message: 'Tidak ada item yang memiliki selisih (GAP) untuk di-adjust' });
    }

    let totalGapValue = 0;
    const computed = gapItems.map((it) => {
      const sysQty = Number(it.system_qty) || 0;
      const phyQty = Number(it.physical_qty) || 0;
      const adjQty = phyQty - sysQty;
      const unitCost = Number(it.unit_cost) || 0;
      const adjVal = adjQty * unitCost;
      totalGapValue += adjVal;
      return {
        product_id: Number(it.product_id),
        system_qty: sysQty,
        physical_qty: phyQty,
        adjustment_qty: adjQty,
        unit_cost: unitCost,
        adjustment_value: adjVal,
        notes: it.notes || null,
      };
    });

    const [resHeader] = await conn.query(
      `INSERT INTO stock_adjustments
        (adjustment_number, adjustment_date, warehouse_id, branch_code, source_opname_id, reason, status,
         total_items, total_gap_value, created_by)
       VALUES (?, ?, ?, ?, ?, ?, 'Posted', ?, ?, ?)`,
      [
        adjNumber,
        dateStr,
        Number(warehouse_id),
        bCode,
        source_opname_id ? Number(source_opname_id) : null,
        reason || 'Penyesuaian selisih (GAP) Stok Opname',
        computed.length,
        totalGapValue,
        created_by || 'Admin',
      ]
    );

    const adjId = resHeader.insertId;
    for (const item of computed) {
      await conn.query(
        `INSERT INTO stock_adjustment_items
          (stock_adjustment_id, product_id, system_qty, physical_qty, adjustment_qty, unit_cost, adjustment_value, notes)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          adjId,
          item.product_id,
          item.system_qty,
          item.physical_qty,
          item.adjustment_qty,
          item.unit_cost,
          item.adjustment_value,
          item.notes,
        ]
      );
      await conn.query('UPDATE productsdetail SET stock = ? WHERE product_id = ?', [
        item.physical_qty,
        item.product_id,
      ]);
    }

    if (source_opname_id) {
      await conn.query("UPDATE stock_opnames SET status = 'Adjusted' WHERE id = ?", [Number(source_opname_id)]);
    }

    await conn.commit();
    res.status(201).json({ id: adjId, adjustment_number: adjNumber, status: 'Posted' });
  } catch (error) {
    await conn.rollback();
    res.status(400).json({ message: error.message });
  } finally {
    conn.release();
  }
});

// ==================== WAREHOUSE PERIOD CLOSING (TUTUP BUKU GUDANG) ====================
app.get('/api/v1/warehouse-closings', async (_req, res) => {
  try {
    const [rows] = await pool.query(
      `SELECT c.*, w.code AS warehouse_code, w.name AS warehouse_name
       FROM warehouse_period_closings c
       JOIN warehouses w ON w.id = c.warehouse_id
       ORDER BY c.period DESC, c.id DESC`
    );
    res.json(
      rows.map((r) => ({
        ...r,
        total_items: Number(r.total_items),
        total_qty: Number(r.total_qty),
        total_value: Number(r.total_value),
      }))
    );
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

app.post('/api/v1/warehouse-closings/close', async (req, res) => {
  const { warehouse_id, period, closed_by, notes } = req.body;
  if (!warehouse_id || !period || !/^\d{4}-\d{2}$/.test(String(period))) {
    return res.status(400).json({ message: 'Gudang dan Periode (YYYY-MM) wajib diisi' });
  }

  const ym = String(period);
  const [y, m] = ym.split('-').map(Number);
  const lastDay = new Date(y, m, 0).getDate();
  const startDate = `${ym}-01`;
  const endDate = `${ym}-${String(lastDay).padStart(2, '0')}`;

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const [existing] = await conn.query(
      'SELECT id, status FROM warehouse_period_closings WHERE warehouse_id = ? AND period = ? LIMIT 1',
      [Number(warehouse_id), ym]
    );
    if (existing.length > 0 && existing[0].status === 'CLOSED') {
      await conn.rollback();
      return res.status(400).json({ message: `Periode ${ym} untuk gudang ini sudah ditutup.` });
    }

    const [products] = await conn.query(
      `SELECT p.id, p.sku, p.name, COALESCE(u.code, 'PCS') AS unit_code,
              COALESCE(pd.buy_price, 0) AS buy_price,
              COALESCE(pd.price, 0) AS sell_price,
              COALESCE(pd.stock, 0) AS current_stock
       FROM products p
       LEFT JOIN units u ON u.id = p.unit_id
       LEFT JOIN productsdetail pd ON pd.product_id = p.id`
    );

    const [grRows] = await conn.query(
      `SELECT gri.product_id, SUM(gri.base_qty_added) AS qty_in
       FROM goods_receipt_items gri
       JOIN goods_receipts gr ON gr.id = gri.grn_id
       WHERE gr.warehouse_id = ? AND gr.receipt_date BETWEEN ? AND ?
       GROUP BY gri.product_id`,
      [Number(warehouse_id), startDate, endDate]
    );
    const grMap = new Map(grRows.map((r) => [r.product_id, Number(r.qty_in) || 0]));

    const [txRows] = await conn.query(
      `SELECT ti.product_id, SUM(ti.qty) AS qty_out
       FROM transaction_items ti
       JOIN transactions t ON t.id = ti.transaction_id
       WHERE DATE(t.created_at) BETWEEN ? AND ?
       GROUP BY ti.product_id`,
      [startDate, endDate]
    );
    const txMap = new Map(txRows.map((r) => [r.product_id, Number(r.qty_out) || 0]));

    const [retRows] = await conn.query(
      `SELECT pri.product_id, SUM(pri.base_qty_deducted) AS qty_return
       FROM po_return_items pri
       JOIN po_returns pr ON pr.id = pri.return_id
       WHERE pr.warehouse_id = ? AND pr.return_date BETWEEN ? AND ?
       GROUP BY pri.product_id`,
      [Number(warehouse_id), startDate, endDate]
    );
    const retMap = new Map(retRows.map((r) => [r.product_id, Number(r.qty_return) || 0]));

    let totalItems = 0;
    let totalQty = 0;
    let totalValue = 0;
    const snapshots = [];

    for (const p of products) {
      const unitPrice = Number(p.buy_price) > 0 ? Number(p.buy_price) : Number(p.sell_price) || 0;
      const qtyIn = grMap.get(p.id) || 0;
      const qtyOut = txMap.get(p.id) || 0;
      const qtyRet = retMap.get(p.id) || 0;
      const qtyClosing = Number(p.current_stock) || 0;
      const qtyOpening = Math.max(qtyClosing - qtyIn + qtyOut + qtyRet, 0);
      const valClosing = qtyClosing * unitPrice;

      totalItems += 1;
      totalQty += qtyClosing;
      totalValue += valClosing;
      snapshots.push([
        Number(warehouse_id),
        ym,
        p.id,
        p.sku,
        p.name,
        p.unit_code,
        qtyOpening,
        qtyIn,
        qtyOut,
        qtyRet,
        qtyClosing,
        unitPrice,
        valClosing,
      ]);
    }

    let closingId;
    if (existing.length > 0) {
      closingId = existing[0].id;
      await conn.query(
        `UPDATE warehouse_period_closings
         SET status = 'CLOSED', total_items = ?, total_qty = ?, total_value = ?,
             closed_by = ?, closed_at = NOW(), notes = ?
         WHERE id = ?`,
        [totalItems, totalQty, totalValue, closed_by || 'Admin', notes?.trim() || null, closingId]
      );
      await conn.query('DELETE FROM warehouse_closing_snapshots WHERE closing_id = ?', [closingId]);
    } else {
      const [resClose] = await conn.query(
        `INSERT INTO warehouse_period_closings
          (warehouse_id, period, status, total_items, total_qty, total_value, closed_by, closed_at, notes)
         VALUES (?, ?, 'CLOSED', ?, ?, ?, ?, NOW(), ?)`,
        [Number(warehouse_id), ym, totalItems, totalQty, totalValue, closed_by || 'Admin', notes?.trim() || null]
      );
      closingId = resClose.insertId;
    }

    if (snapshots.length > 0) {
      const values = snapshots.map((s) => [closingId, ...s]);
      await conn.query(
        `INSERT INTO warehouse_closing_snapshots
          (closing_id, warehouse_id, period, product_id, sku, product_name, unit_code,
           qty_opening, qty_in, qty_out, qty_return_po, qty_closing, unit_price, val_closing)
         VALUES ?`,
        [values]
      );
    }

    await conn.commit();
    res.status(201).json({
      id: closingId,
      warehouse_id: Number(warehouse_id),
      period: ym,
      total_items: totalItems,
      total_qty: totalQty,
      total_value: totalValue,
    });
  } catch (error) {
    await conn.rollback();
    res.status(400).json({ message: error.message });
  } finally {
    conn.release();
  }
});

app.post('/api/v1/warehouse-closings/:id/reopen', async (req, res) => {
  try {
    await pool.query("UPDATE warehouse_period_closings SET status = 'REOPENED' WHERE id = ?", [
      req.params.id,
    ]);
    res.json({ id: Number(req.params.id), status: 'REOPENED' });
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
});

// ==================== WAREHOUSE STOCKS & BATCHES (STOK GUDANG PER BATCH & PERIODE) ====================
app.get('/api/v1/reports/physical-inventory', async (req, res) => {
  try {
    const mode = String(req.query.mode || 'monthly');
    const rawPeriod = String(req.query.period || new Date().toISOString().slice(0, 7));
    const warehouseId = req.query.warehouse_id ? Number(req.query.warehouse_id) : null;
    const groupId = req.query.group_id ? Number(req.query.group_id) : null;
    const search = String(req.query.search || '').trim().toLowerCase();

    let startDate;
    let endDate;
    let periodLabel = rawPeriod;
    if (mode === 'yearly') {
      const yr = rawPeriod.slice(0, 4);
      startDate = `${yr}-01-01`;
      endDate = `${yr}-12-31`;
      periodLabel = yr;
    } else {
      const ym = rawPeriod.slice(0, 7);
      const [y, m] = ym.split('-').map(Number);
      const lastDay = new Date(y, m, 0).getDate();
      startDate = `${ym}-01`;
      endDate = `${ym}-${String(lastDay).padStart(2, '0')}`;
      periodLabel = ym;
    }

    const [warehouses] = await pool.query('SELECT id, code, name FROM warehouses ORDER BY id ASC');
    const defaultWh = warehouses[0] || { id: 0, code: 'GD-UTAMA', name: 'Gudang Utama' };
    const selectedWh = warehouseId
      ? warehouses.find((w) => w.id === warehouseId) || defaultWh
      : null;

    const prodConds = [];
    const prodParams = [];
    if (groupId) {
      prodConds.push('p.group_id = ?');
      prodParams.push(groupId);
    }
    if (search) {
      prodConds.push('(LOWER(p.name) LIKE ? OR LOWER(p.sku) LIKE ?)');
      prodParams.push(`%${search}%`, `%${search}%`);
    }
    const prodWhere = prodConds.length ? `WHERE ${prodConds.join(' AND ')}` : '';

    const [products] = await pool.query(
      `SELECT p.id, p.sku, p.name, p.group_id, g.name AS group_name,
              COALESCE(u.code, 'PCS') AS unit_code,
              COALESCE(pd.buy_price, 0) AS buy_price,
              COALESCE(pd.price, 0) AS sell_price,
              COALESCE(pd.stock, 0) AS current_stock
       FROM products p
       LEFT JOIN item_groups g ON g.id = p.group_id
       LEFT JOIN units u ON u.id = p.unit_id
       LEFT JOIN productsdetail pd ON pd.product_id = p.id
       ${prodWhere}
       ORDER BY p.sku ASC`,
      prodParams
    );

    // Penerimaan (GRN) pada periode
    const grConds = ['gr.receipt_date BETWEEN ? AND ?'];
    const grParams = [startDate, endDate];
    if (warehouseId) {
      grConds.push('gr.warehouse_id = ?');
      grParams.push(warehouseId);
    }
    const [grRows] = await pool.query(
      `SELECT gri.product_id,
              SUM(gri.base_qty_added) AS qty_in,
              MAX(gr.receipt_date) AS last_receipt_date,
              MAX(gri.batch_number) AS batch_number,
              MIN(gri.expired_date) AS expired_date
       FROM goods_receipt_items gri
       JOIN goods_receipts gr ON gr.id = gri.grn_id
       WHERE ${grConds.join(' AND ')}
       GROUP BY gri.product_id`,
      grParams
    );
    const grMap = new Map(grRows.map((r) => [r.product_id, r]));

    // Pengeluaran (Transaksi POS) pada periode
    const [txRows] = await pool.query(
      `SELECT ti.product_id, SUM(ti.qty) AS qty_out
       FROM transaction_items ti
       JOIN transactions t ON t.id = ti.transaction_id
       WHERE DATE(t.created_at) BETWEEN ? AND ?
       GROUP BY ti.product_id`,
      [startDate, endDate]
    );
    const txMap = new Map(txRows.map((r) => [r.product_id, Number(r.qty_out) || 0]));

    // Retur PO pada periode
    const retConds = ['pr.return_date BETWEEN ? AND ?'];
    const retParams = [startDate, endDate];
    if (warehouseId) {
      retConds.push('pr.warehouse_id = ?');
      retParams.push(warehouseId);
    }
    const [retRows] = await pool.query(
      `SELECT pri.product_id, SUM(pri.base_qty_deducted) AS qty_return
       FROM po_return_items pri
       JOIN po_returns pr ON pr.id = pri.return_id
       WHERE ${retConds.join(' AND ')}
       GROUP BY pri.product_id`,
      retParams
    );
    const retMap = new Map(retRows.map((r) => [r.product_id, Number(r.qty_return) || 0]));

    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const rows = products.map((p) => {
      const unitPrice = Number(p.buy_price) > 0 ? Number(p.buy_price) : Number(p.sell_price) || 0;
      const grInfo = grMap.get(p.id);
      const qtyIn = Number(grInfo?.qty_in || 0);
      const qtyOut = Number(txMap.get(p.id) || 0);
      const qtyReturnPo = Number(retMap.get(p.id) || 0);
      const qtyClosing = Number(p.current_stock) || 0;
      const qtyOpening = Math.max(qtyClosing - qtyIn + qtyOut + qtyReturnPo, 0);

      const lastReceiptDate = grInfo?.last_receipt_date || null;
      const expiredDate = grInfo?.expired_date || null;
      const ageDays = lastReceiptDate
        ? Math.max(0, Math.floor((today - new Date(lastReceiptDate)) / (1000 * 60 * 60 * 24)))
        : null;
      const daysToExpiry = expiredDate
        ? Math.ceil((new Date(expiredDate) - today) / (1000 * 60 * 60 * 24))
        : null;

      return {
        product_id: p.id,
        warehouse_label: selectedWh
          ? `${selectedWh.code} - ${selectedWh.name}`
          : `${defaultWh.code} - ${defaultWh.name}`,
        period: periodLabel,
        sku: p.sku,
        name: p.name,
        group_name: p.group_name || '-',
        unit_code: p.unit_code,
        unit_price: unitPrice,
        qty_opening: qtyOpening,
        val_opening: qtyOpening * unitPrice,
        qty_in: qtyIn,
        val_in: qtyIn * unitPrice,
        qty_out: qtyOut,
        val_out: qtyOut * unitPrice,
        qty_return_po: qtyReturnPo,
        val_return_po: qtyReturnPo * unitPrice,
        qty_closing: qtyClosing,
        val_closing: qtyClosing * unitPrice,
        batch_number: grInfo?.batch_number || '-',
        last_receipt_date: lastReceiptDate,
        age_days: ageDays,
        expired_date: expiredDate,
        days_to_expiry: daysToExpiry,
      };
    });

    res.json({
      period: periodLabel,
      start_date: startDate,
      end_date: endDate,
      rows,
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

app.get('/api/v1/warehouse-stocks', async (req, res) => {
  try {
    const { warehouse_id, start_date, end_date } = req.query;
    const conditions = [];
    const params = [];

    if (warehouse_id) {
      conditions.push('gr.warehouse_id = ?');
      params.push(Number(warehouse_id));
    }
    if (start_date) {
      conditions.push('gr.receipt_date >= ?');
      params.push(String(start_date).slice(0, 10));
    }
    if (end_date) {
      conditions.push('gr.receipt_date <= ?');
      params.push(String(end_date).slice(0, 10));
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const [rows] = await pool.query(
      `SELECT gr.warehouse_id, w.code AS warehouse_code, w.name AS warehouse_name,
              gri.product_id, p.sku AS product_sku, p.name AS product_name,
              g.name AS group_name, bu.code AS base_unit_code,
              COALESCE(gri.batch_number, '-') AS batch_number,
              gri.expired_date,
              MIN(gr.receipt_date) AS first_receipt_date,
              MAX(gr.receipt_date) AS last_receipt_date,
              SUM(gri.base_qty_added) AS qty_in_period,
              COALESCE(pd.stock, 0) AS current_total_stock,
              COALESCE(pd.min_stock, 10) AS min_stock,
              COALESCE(pd.max_stock, 100) AS max_stock
       FROM goods_receipt_items gri
       JOIN goods_receipts gr ON gr.id = gri.grn_id
       JOIN warehouses w ON w.id = gr.warehouse_id
       JOIN products p ON p.id = gri.product_id
       LEFT JOIN item_groups g ON g.id = p.group_id
       LEFT JOIN units bu ON bu.id = p.unit_id
       LEFT JOIN productsdetail pd ON pd.product_id = p.id
       ${whereClause}
       GROUP BY gr.warehouse_id, w.code, w.name, gri.product_id, p.sku, p.name,
                g.name, bu.code, gri.batch_number, gri.expired_date,
                pd.stock, pd.min_stock, pd.max_stock
       ORDER BY (gri.expired_date IS NULL) ASC, gri.expired_date ASC, p.name ASC`,
      params
    );

    res.json(
      rows.map((r) => ({
        ...r,
        qty_in_period: Number(r.qty_in_period),
        current_total_stock: Number(r.current_total_stock),
        min_stock: Number(r.min_stock),
        max_stock: Number(r.max_stock),
      }))
    );
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// ==================== RETURN PO (PENGEMBALIAN BARANG KE SUPPLIER) ====================
app.get('/api/v1/po-returns', async (_req, res) => {
  try {
    const [returns] = await pool.query(
      `SELECT pr.*,
              po.po_number,
              s.name AS supplier_name,
              w.code AS warehouse_code, w.name AS warehouse_name
       FROM po_returns pr
       JOIN purchase_orders po ON po.id = pr.po_id
       JOIN suppliers s ON s.id = po.supplier_id
       JOIN warehouses w ON w.id = pr.warehouse_id
       ORDER BY pr.id DESC`
    );
    const [items] = await pool.query(
      `SELECT pri.*, p.sku AS product_sku, p.name AS product_name,
              u.code AS unit_code, bu.code AS base_unit_code
       FROM po_return_items pri
       JOIN products p ON p.id = pri.product_id
       LEFT JOIN units u ON u.id = pri.unit_id
       LEFT JOIN units bu ON bu.id = p.unit_id`
    );

    const itemsByReturn = items.reduce((acc, item) => {
      if (!acc[item.return_id]) acc[item.return_id] = [];
      acc[item.return_id].push({
        ...item,
        conversion_factor: Number(item.conversion_factor),
        qty_return: Number(item.qty_return),
        base_qty_deducted: Number(item.base_qty_deducted),
        unit_price: Number(item.unit_price),
        subtotal: Number(item.subtotal),
      });
      return acc;
    }, {});

    res.json(
      returns.map((r) => ({
        ...r,
        total_amount: Number(r.total_amount),
        items: itemsByReturn[r.id] || [],
      }))
    );
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

app.post('/api/v1/po-returns', async (req, res) => {
  const { po_id, warehouse_id, return_date, reason, items } = req.body;
  const validItems = (items || []).filter((i) => Number(i.qty_return) > 0);
  if (!po_id || !warehouse_id || !reason || validItems.length === 0) {
    return res.status(400).json({
      message: 'Nomor PO, gudang, alasan retur, dan minimal 1 item dengan qty retur > 0 wajib diisi',
    });
  }

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const year = new Date().getFullYear();
    const [[countRow]] = await conn.query('SELECT COUNT(*) AS cnt FROM po_returns');
    const returnNumber = `RPO-${year}-${String(Number(countRow.cnt) + 1).padStart(4, '0')}`;

    const totalAmount = validItems.reduce(
      (sum, it) => sum + (Number(it.qty_return) || 0) * (Number(it.unit_price) || 0),
      0
    );

    const [retResult] = await conn.query(
      `INSERT INTO po_returns (return_number, po_id, warehouse_id, return_date, reason, total_amount, status)
       VALUES (?, ?, ?, ?, ?, ?, 'Selesai')`,
      [
        returnNumber,
        Number(po_id),
        Number(warehouse_id),
        return_date || new Date().toISOString().slice(0, 10),
        reason.trim(),
        totalAmount,
      ]
    );

    const returnId = retResult.insertId;

    for (const item of validItems) {
      const qtyReturn = Number(item.qty_return) || 0;
      const factor = Number(item.conversion_factor) || 1;
      const baseQtyDeducted = Math.round(qtyReturn * factor);
      const unitPrice = Number(item.unit_price) || 0;

      await conn.query(
        `INSERT INTO po_return_items
          (return_id, product_id, unit_id, conversion_factor, qty_return, base_qty_deducted, unit_price, subtotal)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          returnId,
          Number(item.product_id),
          item.unit_id ? Number(item.unit_id) : null,
          factor,
          qtyReturn,
          baseQtyDeducted,
          unitPrice,
          qtyReturn * unitPrice,
        ]
      );

      // Kurangi stok satuan terkecil di tabel productsdetail
      if (baseQtyDeducted > 0) {
        await conn.query(
          'UPDATE productsdetail SET stock = GREATEST(stock - ?, 0) WHERE product_id = ?',
          [baseQtyDeducted, Number(item.product_id)]
        );
      }
    }

    await conn.commit();
    return res.status(201).json({ id: returnId, return_number: returnNumber });
  } catch (error) {
    await conn.rollback();
    return res.status(400).json({ message: error.message });
  } finally {
    conn.release();
  }
});

// ==================== STOCK MUTATIONS (MUTASI MASUK & KELUAR) ====================
app.get('/api/v1/stock-mutations', async (req, res) => {
  const { type } = req.query;
  try {
    const whereClause = type === 'MASUK' || type === 'KELUAR' ? 'WHERE sm.type = ?' : '';
    const params = type === 'MASUK' || type === 'KELUAR' ? [type] : [];

    const [mutations] = await pool.query(
      `SELECT sm.*,
              wf.code AS from_warehouse_code, wf.name AS from_warehouse_name,
              wt.code AS to_warehouse_code, wt.name AS to_warehouse_name
       FROM stock_mutations sm
       LEFT JOIN warehouses wf ON wf.id = sm.from_warehouse_id
       LEFT JOIN warehouses wt ON wt.id = sm.to_warehouse_id
       ${whereClause}
       ORDER BY sm.id DESC`,
      params
    );

    const [items] = await pool.query(
      `SELECT smi.*, p.sku AS product_sku, p.name AS product_name, u.code AS unit_code
       FROM stock_mutation_items smi
       JOIN products p ON p.id = smi.product_id
       LEFT JOIN units u ON u.id = p.unit_id`
    );

    const itemsByMut = items.reduce((acc, item) => {
      if (!acc[item.mutation_id]) acc[item.mutation_id] = [];
      acc[item.mutation_id].push({ ...item, qty: Number(item.qty) });
      return acc;
    }, {});

    res.json(
      mutations.map((m) => ({
        ...m,
        items: itemsByMut[m.id] || [],
      }))
    );
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

app.post('/api/v1/stock-mutations', async (req, res) => {
  const { type, from_warehouse_id, to_warehouse_id, mutation_date, pic_name, notes, items } =
    req.body;
  if (
    (type !== 'MASUK' && type !== 'KELUAR') ||
    !pic_name ||
    !Array.isArray(items) ||
    items.length === 0
  ) {
    return res
      .status(400)
      .json({ message: 'Tipe mutasi, nama PIC, dan minimal 1 item barang wajib diisi' });
  }

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const year = new Date().getFullYear();
    const prefix = type === 'MASUK' ? 'MTM' : 'MTK';
    const [[countRow]] = await conn.query(
      'SELECT COUNT(*) AS cnt FROM stock_mutations WHERE type = ?',
      [type]
    );
    const mutationNumber = `${prefix}-${year}-${String(Number(countRow.cnt) + 1).padStart(4, '0')}`;

    const [mutResult] = await conn.query(
      `INSERT INTO stock_mutations
        (mutation_number, type, from_warehouse_id, to_warehouse_id, mutation_date, pic_name, notes, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'Selesai')`,
      [
        mutationNumber,
        type,
        from_warehouse_id ? Number(from_warehouse_id) : null,
        to_warehouse_id ? Number(to_warehouse_id) : null,
        mutation_date || new Date().toISOString().slice(0, 10),
        pic_name.trim(),
        notes?.trim() || null,
      ]
    );

    const mutationId = mutResult.insertId;

    for (const item of items) {
      const qty = Math.max(Number(item.qty) || 0, 0);
      if (qty <= 0) continue;

      await conn.query(
        'INSERT INTO stock_mutation_items (mutation_id, product_id, qty, notes) VALUES (?, ?, ?, ?)',
        [mutationId, Number(item.product_id), qty, item.notes?.trim() || null]
      );

      if (type === 'MASUK') {
        await conn.query(
          `INSERT INTO productsdetail (product_id, stock) VALUES (?, ?)
           ON DUPLICATE KEY UPDATE stock = stock + VALUES(stock)`,
          [Number(item.product_id), qty]
        );
      } else {
        await conn.query(
          'UPDATE productsdetail SET stock = GREATEST(stock - ?, 0) WHERE product_id = ?',
          [qty, Number(item.product_id)]
        );
      }
    }

    await conn.commit();
    return res.status(201).json({ id: mutationId, mutation_number: mutationNumber });
  } catch (error) {
    await conn.rollback();
    return res.status(400).json({ message: error.message });
  } finally {
    conn.release();
  }
});

// ==================== NUMBER FORMATS (SETUP FORMAT NOMOR TRANSAKSI) ====================
app.get('/api/v1/number-formats', async (_req, res) => {
  try {
    const [rows] = await pool.query('SELECT * FROM number_formats ORDER BY id ASC');
    res.json(
      rows.map((r) => ({
        ...r,
        include_branch: Boolean(r.include_branch),
        include_year: Boolean(r.include_year),
        include_month: Boolean(r.include_month),
        seq_separator: r.seq_separator ?? r.separator_char ?? '-',
        date_format: r.date_format || (r.include_year ? (r.include_month ? 'YYYY/MM' : 'YYYY') : 'NONE'),
        digit_length: Number(r.digit_length),
      }))
    );
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

app.put('/api/v1/number-formats/:id', async (req, res) => {
  const {
    prefix,
    include_branch,
    separator_char,
    seq_separator,
    date_format,
    include_year,
    include_month,
    digit_length,
    reset_period,
  } = req.body;
  if (!prefix || !prefix.trim()) {
    return res.status(400).json({ message: 'Prefix nomor transaksi wajib diisi' });
  }
  const resolvedDateFmt = date_format || (include_year ? (include_month ? 'YYYY/MM' : 'YYYY') : 'NONE');
  const resolvedIncludeYear = resolvedDateFmt !== 'NONE' ? 1 : 0;
  const resolvedIncludeMonth =
    resolvedDateFmt === 'YYYYMM' || resolvedDateFmt === 'YYYY/MM' ? 1 : 0;

  try {
    await pool.query(
      `UPDATE number_formats
       SET prefix = ?, include_branch = ?, separator_char = ?, seq_separator = ?,
           include_year = ?, include_month = ?, date_format = ?, digit_length = ?, reset_period = ?
       WHERE id = ?`,
      [
        prefix.trim().toUpperCase(),
        include_branch ? 1 : 0,
        separator_char ?? '-',
        seq_separator ?? separator_char ?? '-',
        resolvedIncludeYear,
        resolvedIncludeMonth,
        resolvedDateFmt,
        Math.min(Math.max(Number(digit_length) || 4, 2), 8),
        reset_period || 'Tahunan',
        req.params.id,
      ]
    );
    const [rows] = await pool.query('SELECT * FROM number_formats WHERE id = ?', [req.params.id]);
    return res.json({
      ...rows[0],
      include_branch: Boolean(rows[0].include_branch),
      include_year: Boolean(rows[0].include_year),
      include_month: Boolean(rows[0].include_month),
      seq_separator: rows[0].seq_separator ?? rows[0].separator_char ?? '-',
      date_format: rows[0].date_format || 'YYYY',
      digit_length: Number(rows[0].digit_length),
    });
  } catch (error) {
    return res.status(400).json({ message: error.message });
  }
});

// ==================== PETTY CASH (KAS KECIL) ====================
app.get('/api/v1/petty-cash', async (_req, res) => {
  try {
    const [rows] = await pool.query('SELECT * FROM petty_cash ORDER BY tx_date DESC, id DESC');
    res.json(rows.map((r) => ({ ...r, amount: Number(r.amount) })));
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

app.post('/api/v1/petty-cash', async (req, res) => {
  const { tx_date, type, category, description, amount, pic_name } = req.body;
  if (!type || !description || !amount || !pic_name) {
    return res.status(400).json({ message: 'Tipe, keterangan, nominal, dan PIC wajib diisi' });
  }
  try {
    const year = new Date().getFullYear();
    const [[countRow]] = await pool.query('SELECT COUNT(*) AS cnt FROM petty_cash');
    const voucherNumber = `PC-${year}-${String(Number(countRow.cnt) + 1).padStart(4, '0')}`;

    const [result] = await pool.query(
      'INSERT INTO petty_cash (voucher_number, tx_date, type, category, description, amount, pic_name) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [
        voucherNumber,
        tx_date || new Date().toISOString().slice(0, 10),
        type === 'MASUK' ? 'MASUK' : 'KELUAR',
        category || 'Operasional',
        description.trim(),
        Number(amount),
        pic_name.trim(),
      ]
    );
    const [rows] = await pool.query('SELECT * FROM petty_cash WHERE id = ?', [result.insertId]);
    return res.status(201).json({ ...rows[0], amount: Number(rows[0].amount) });
  } catch (error) {
    return res.status(400).json({ message: error.message });
  }
});

// ==================== AP BILLS (TAGIHAN SUPPLIER) ====================
app.get('/api/v1/ap-bills', async (_req, res) => {
  try {
    const [rows] = await pool.query(
      `SELECT ap.*, po.po_number, s.code AS supplier_code, s.name AS supplier_name, s.bank_account AS supplier_bank
       FROM ap_bills ap
       JOIN purchase_orders po ON po.id = ap.po_id
       JOIN suppliers s ON s.id = ap.supplier_id
       ORDER BY ap.id DESC`
    );
    res.json(
      rows.map((r) => ({
        ...r,
        total_amount: Number(r.total_amount),
        paid_amount: Number(r.paid_amount),
        remaining_amount: Math.max(Number(r.total_amount) - Number(r.paid_amount), 0),
      }))
    );
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

app.post('/api/v1/ap-bills', async (req, res) => {
  const { po_id, supplier_id, bill_date, due_date, total_amount, notes } = req.body;
  if (!po_id || !supplier_id || !due_date || !total_amount) {
    return res.status(400).json({ message: 'PO, supplier, jatuh tempo, dan nominal wajib diisi' });
  }
  try {
    const year = new Date().getFullYear();
    const [[countRow]] = await pool.query('SELECT COUNT(*) AS cnt FROM ap_bills');
    const billNumber = `AP-${year}-${String(Number(countRow.cnt) + 1).padStart(4, '0')}`;

    const [result] = await pool.query(
      `INSERT INTO ap_bills (bill_number, po_id, supplier_id, bill_date, due_date, total_amount, paid_amount, status, notes)
       VALUES (?, ?, ?, ?, ?, ?, 0, 'Belum Lunas', ?)`,
      [
        billNumber,
        Number(po_id),
        Number(supplier_id),
        bill_date || new Date().toISOString().slice(0, 10),
        due_date,
        Number(total_amount),
        notes?.trim() || null,
      ]
    );
    return res.status(201).json({ id: result.insertId, bill_number: billNumber });
  } catch (error) {
    return res.status(400).json({ message: error.message });
  }
});

app.patch('/api/v1/ap-bills/:id/pay', async (req, res) => {
  const payAmount = Number(req.body.amount) || 0;
  const paymentMethod = req.body.payment_method || 'Transfer Bank';
  if (payAmount <= 0) {
    return res.status(400).json({ message: 'Nominal pembayaran harus lebih dari 0' });
  }
  try {
    const [rows] = await pool.query('SELECT * FROM ap_bills WHERE id = ?', [req.params.id]);
    if (!rows.length) return res.status(404).json({ message: 'Tagihan tidak ditemukan' });
    const bill = rows[0];
    const total = Number(bill.total_amount);
    const nextPaid = Math.min(Number(bill.paid_amount) + payAmount, total);
    const nextStatus = nextPaid >= total ? 'Lunas' : 'Sebagian';

    await pool.query(
      'UPDATE ap_bills SET paid_amount = ?, payment_method = ?, status = ? WHERE id = ?',
      [nextPaid, paymentMethod, nextStatus, req.params.id]
    );
    return res.json({ paid_amount: nextPaid, status: nextStatus });
  } catch (error) {
    return res.status(400).json({ message: error.message });
  }
});

// ==================== AP PAYMENTS (KASIR PEMBAYARAN TAGIHAN) ====================
app.get('/api/v1/ap-payments', async (_req, res) => {
  try {
    const [rows] = await pool.query(
      `SELECT p.*, ap.bill_number, po.po_number,
              s.name AS supplier_name, s.bank_account AS supplier_bank
       FROM ap_payments p
       JOIN ap_bills ap ON ap.id = p.bill_id
       JOIN purchase_orders po ON po.id = ap.po_id
       JOIN suppliers s ON s.id = ap.supplier_id
       ORDER BY p.id DESC`
    );
    res.json(rows.map((r) => ({ ...r, amount: Number(r.amount) })));
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

app.post('/api/v1/ap-payments', async (req, res) => {
  const { bill_id, payment_date, amount, payment_method, reference_no, paid_by, notes } = req.body;
  const payAmount = Number(amount) || 0;
  if (!bill_id || payAmount <= 0) {
    return res.status(400).json({ message: 'Tagihan AP dan nominal bayar (> 0) wajib diisi' });
  }

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const [billRows] = await conn.query('SELECT * FROM ap_bills WHERE id = ?', [Number(bill_id)]);
    if (!billRows.length) {
      await conn.rollback();
      return res.status(404).json({ message: 'Tagihan AP tidak ditemukan' });
    }
    const bill = billRows[0];
    const remaining = Math.max(Number(bill.total_amount) - Number(bill.paid_amount), 0);
    if (payAmount > remaining) {
      await conn.rollback();
      return res.status(400).json({
        message: `Nominal bayar melebihi sisa tagihan (${remaining})`,
      });
    }

    const year = new Date().getFullYear();
    const [[countRow]] = await conn.query('SELECT COUNT(*) AS cnt FROM ap_payments');
    const voucherNumber = `PV-${year}-${String(Number(countRow.cnt) + 1).padStart(4, '0')}`;

    const [payRes] = await conn.query(
      `INSERT INTO ap_payments (voucher_number, bill_id, payment_date, amount, payment_method, reference_no, paid_by, notes)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        voucherNumber,
        Number(bill_id),
        payment_date || new Date().toISOString().slice(0, 10),
        payAmount,
        payment_method || 'Transfer Bank',
        reference_no?.trim() || null,
        paid_by?.trim() || 'Kasir Keuangan',
        notes?.trim() || null,
      ]
    );

    const nextPaid = Number(bill.paid_amount) + payAmount;
    const nextStatus = nextPaid >= Number(bill.total_amount) ? 'Lunas' : 'Sebagian';

    await conn.query(
      'UPDATE ap_bills SET paid_amount = ?, payment_method = ?, status = ? WHERE id = ?',
      [nextPaid, payment_method || 'Transfer Bank', nextStatus, Number(bill_id)]
    );

    await conn.commit();
    return res.status(201).json({
      id: payRes.insertId,
      voucher_number: voucherNumber,
      bill_status: nextStatus,
    });
  } catch (error) {
    await conn.rollback();
    return res.status(400).json({ message: error.message });
  } finally {
    conn.release();
  }
});

app.listen(PORT, () => {
  console.log(`Backend API berjalan di http://localhost:${PORT}`);
});
